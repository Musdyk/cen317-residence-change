// Adres verisini veritabanına ekler. Var olan sokaklara, kullanıcılara ve başvurulara dokunmaz;
// yalnızca eksik sokakları binaları ve daireleriyle oluşturur. Tekrar çalıştırmak güvenlidir.
// Kullanım: npm run db:adres-ekle
const { VERI, TIPLER } = require('./adres-verisi');

const BINA_KODU_ILK = 10000000;
const BINA_KODU_ADIM = 37;
const ADRES_KODU_ILK = 1000000000;
const ADRES_KODU_ADIM = 7919;

async function bulVeyaOlustur(model, data) {
  return (await model.findFirst({ where: data })) ?? model.create({ data });
}

async function adresleriEkle(prisma) {
  return prisma.$transaction(async (tx) => {
    // Kodlar, kayıtlı en büyük koddan devam eder.
    const sonBina = (await tx.bina.aggregate({ _max: { binaKodu: true } }))._max.binaKodu;
    const sonBolum = (await tx.bagimsizBolum.aggregate({ _max: { adresKodu: true } }))._max.adresKodu;
    let binaKodu = Number(sonBina ?? BINA_KODU_ILK);
    let adresKodu = Number(sonBolum ?? ADRES_KODU_ILK);
    const eklenen = { sokak: 0, bina: 0, bolum: 0 };

    for (const [ilAd, ilceler] of Object.entries(VERI)) {
      const il = await bulVeyaOlustur(tx.il, { ad: ilAd });
      for (const [ilceAd, mahalleler] of Object.entries(ilceler)) {
        const ilce = await bulVeyaOlustur(tx.ilce, { ad: ilceAd, ilId: il.id });
        for (const [mahalleAd, { merkez, sokaklar, tip = 'standart' }] of Object.entries(mahalleler)) {
          const mahalle = await bulVeyaOlustur(tx.mahalle, { ad: mahalleAd, ilceId: ilce.id });
          const { binalar, daireler } = TIPLER[tip];
          for (const [s, sokakAd] of sokaklar.entries()) {
            if (await tx.sokak.findFirst({ where: { ad: sokakAd, mahalleId: mahalle.id } })) continue;
            const sokak = await tx.sokak.create({ data: { ad: sokakAd, mahalleId: mahalle.id } });
            eklenen.sokak++;
            for (const [b, binaNo] of binalar.entries()) {
              binaKodu += BINA_KODU_ADIM;
              // Binalar mahalle merkezinin etrafına ~100 m aralıklarla yerleştirilir.
              await tx.bina.create({
                data: {
                  binaNo,
                  binaKodu: String(binaKodu),
                  enlem: Number((merkez[0] + (s - 1) * 0.0012).toFixed(6)),
                  boylam: Number((merkez[1] + (b - (binalar.length - 1) / 2) * 0.0011).toFixed(6)),
                  sokakId: sokak.id,
                  bolumler: {
                    create: daireler.map((daireNo) => ({ daireNo, adresKodu: String((adresKodu += ADRES_KODU_ADIM)) })),
                  },
                },
              });
              eklenen.bina++;
              eklenen.bolum += daireler.length;
            }
          }
        }
      }
    }
    return eklenen;
  }, { timeout: 120000 });
}

module.exports = { adresleriEkle };

if (require.main === module) {
  const { PrismaClient } = require('@prisma/client');
  const prisma = new PrismaClient();
  adresleriEkle(prisma)
    .then((e) => console.log(`Eklendi: ${e.sokak} sokak, ${e.bina} bina, ${e.bolum} bağımsız bölüm.`))
    .catch((e) => { console.error(e); process.exitCode = 1; })
    .finally(() => prisma.$disconnect());
}
