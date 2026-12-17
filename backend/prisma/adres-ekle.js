// Eksik sokakları binaları ve daireleriyle ekler, var olan veriye dokunmaz (npm run db:adres-ekle).
// Gerçek binalar adres-osm.json'dan (© OpenStreetMap, ODbL), kalan mahalleler adres-verisi.js'ten gelir.
const { VERI, TIPLER } = require('./adres-verisi');
const { mahalleler: osmMahalleler } = require('./adres-osm.json');

const osmAnahtar = (il, ilce, mahalle) => `${il}|${ilce}|${mahalle}`;
const OSM = new Map(osmMahalleler.map((m) => [osmAnahtar(m.il, m.ilce, m.mahalle), m]));

// Yapay mahalle: binalar merkezin etrafına ~100 m aralıklarla yerleştirilir.
function yapaySokaklar({ merkez, sokaklar, tip = 'standart' }) {
  const { binalar, daireler } = TIPLER[tip];
  return sokaklar.map((ad, s) => ({
    ad,
    binalar: binalar.map((no, b) => ({
      no,
      enlem: Number((merkez[0] + (s - 1) * 0.0012).toFixed(6)),
      boylam: Number((merkez[1] + (b - (binalar.length - 1) / 2) * 0.0011).toFixed(6)),
      daireler,
    })),
  }));
}

// Gerçek bina: daire numaraları 1'den daire sayısına kadar.
function osmSokaklar(m) {
  return m.sokaklar.map((s) => ({
    ad: s.ad,
    binalar: s.binalar.map((b) => ({ ...b, daireler: Array.from({ length: b.daire }, (_, i) => String(i + 1)) })),
  }));
}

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
        for (const [mahalleAd, tanim] of Object.entries(mahalleler)) {
          const mahalle = await bulVeyaOlustur(tx.mahalle, { ad: mahalleAd, ilceId: ilce.id });
          const osm = OSM.get(osmAnahtar(ilAd, ilceAd, mahalleAd));
          for (const s of osm ? osmSokaklar(osm) : yapaySokaklar(tanim)) {
            if (await tx.sokak.findFirst({ where: { ad: s.ad, mahalleId: mahalle.id } })) continue;
            const sokak = await tx.sokak.create({ data: { ad: s.ad, mahalleId: mahalle.id } });
            eklenen.sokak++;
            for (const b of s.binalar) {
              binaKodu += BINA_KODU_ADIM;
              await tx.bina.create({
                data: {
                  binaNo: b.no,
                  binaKodu: String(binaKodu),
                  enlem: b.enlem,
                  boylam: b.boylam,
                  sokakId: sokak.id,
                  bolumler: { create: b.daireler.map((daireNo) => ({ daireNo, adresKodu: String((adresKodu += ADRES_KODU_ADIM)) })) },
                },
              });
              eklenen.bina++;
              eklenen.bolum += b.daireler.length;
            }
          }
        }
      }
    }
    return eklenen;
  }, { timeout: 300000 });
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
