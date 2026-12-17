// Veritabanındaki HER ŞEYİ silip örnek veriyi yükler. Hesap listesi backend/README.md'de.
// Örnek başvurular servis üzerinden açılır, böylece geçmişleri ve PDF belgeleri de gerçek akıştan oluşur.
const bcrypt = require('bcryptjs');
const prisma = require('../src/db');
const config = require('../src/config');
const tc = require('../src/utils/tcKimlik');
const { adresleriEkle } = require('./adres-ekle');
const PDFDocument = require('pdfkit');
const { basvuruOlustur, durumDegistir, belgeIste } = require('../src/services/basvuruServisi');
const ekBelge = require('../src/services/ekBelgeServisi');
const { BOLUM_DETAY, adresOzeti } = require('../src/services/adresServisi');

const SIFRE = 'Test1234!';

// README ve testler bu T.C. numaralarını kullanıyor, değiştirmeyin.
const SABIT = {
  admin: { tcNo: tc.uret('100000001'), ad: 'Sistem', soyad: 'Yöneticisi', rol: 'ADMIN' },
  ayse: { tcNo: tc.uret('123456789'), ad: 'Ayşe', soyad: 'Yılmaz' },
  mehmet: { tcNo: tc.uret('234567890'), ad: 'Mehmet', soyad: 'Demir' },
  zeynep: { tcNo: tc.uret('345678901'), ad: 'Zeynep', soyad: 'Kaya' },
};

const DIGER = [
  ['Ali', 'Öztürk'], ['Fatma', 'Çelik'], ['Mustafa', 'Şahin'], ['Emine', 'Yıldız'], ['Hüseyin', 'Aydın'],
  ['Hatice', 'Arslan'], ['İbrahim', 'Doğan'], ['Elif', 'Kılıç'], ['Murat', 'Aslan'], ['Merve', 'Çetin'],
  ['Hasan', 'Kara'], ['Esra', 'Koç'], ['Osman', 'Kurt'], ['Büşra', 'Özdemir'], ['Yusuf', 'Polat'],
  ['Selin', 'Erdoğan'], ['Emre', 'Güneş'], ['Derya', 'Akın'], ['Burak', 'Bulut'], ['Gizem', 'Turan'],
  ['Kemal', 'Yavuz'], ['Ceren', 'Ekinci'], ['Serkan', 'Tekin'], ['Nur', 'Sarı'],
];

const gunOnce = (n) => new Date(new Date(Date.now() - n * 864e5).toISOString().slice(0, 10));

function ornekPdf(satirlar) {
  return new Promise((coz) => {
    const d = new PDFDocument({ size: 'A5' });
    const parcalar = [];
    d.on('data', (p) => parcalar.push(p));
    d.on('end', () => coz(Buffer.concat(parcalar)));
    d.fontSize(16).text(satirlar[0]).moveDown().fontSize(11);
    for (const s of satirlar.slice(1)) d.text(s);
    d.end();
  });
}

async function sifirla() {
  // önce bağımlı tablolar
  await prisma.belge.deleteMany();
  await prisma.ekBelge.deleteMany();
  await prisma.sakinSorusu.deleteMany();
  await prisma.bildirim.deleteMany();
  await prisma.basvuruGecmisi.deleteMany();
  await prisma.basvuru.deleteMany();
  await prisma.erisimKaydi.deleteMany();
  await prisma.veriTalebi.deleteMany();
  await prisma.imhaKaydi.deleteMany();
  await prisma.kullanici.deleteMany();
  await prisma.bagimsizBolum.deleteMany();
  await prisma.bina.deleteMany();
  await prisma.sokak.deleteMany();
  await prisma.mahalle.deleteMany();
  await prisma.ilce.deleteMany();
  await prisma.il.deleteMany();
}

async function main() {
  await sifirla();
  const { bina, bolum } = await adresleriEkle(prisma);

  // kişiler illere yayılsın diye daireler eşit aralıkla seçilir, her daireye tek kişi
  const daireler = await prisma.bagimsizBolum.findMany({ orderBy: { id: 'asc' }, include: BOLUM_DETAY });
  const adim = Math.floor(daireler.length / (DIGER.length + 12));
  let sira = 1;
  const bosDaire = () => daireler[sira++ * adim];

  const sifreHash = await bcrypt.hash(SIFRE, 10);
  const olustur = (k, daire, aydinlatma = true) =>
    prisma.kullanici.create({
      data: {
        ...k,
        sifreHash,
        mevcutBolumId: daire?.id ?? null,
        ...(aydinlatma && { aydinlatmaSurumu: config.kvkk.aydinlatmaSurumu, aydinlatmaTarihi: new Date() }),
      },
    });

  const admin = await olustur(SABIT.admin);
  const ayse = await olustur(SABIT.ayse, daireler[0]);
  const mehmet = await olustur(SABIT.mehmet, bosDaire(), false); // aydınlatma metni henüz gösterilmemiş (testler bunu kullanır)
  const zeynep = await olustur(SABIT.zeynep, null);
  const digerleri = [];
  for (const [i, [ad, soyad]] of DIGER.entries()) {
    digerleri.push(await olustur({ tcNo: tc.uret(String(200000000 + (i + 1) * 1117)), ad, soyad }, bosDaire()));
  }

  const basvur = (k, daire, gun) => basvuruOlustur(k.id, { adresKodu: daire.adresKodu, tasinmaTarihi: gunOnce(gun) });
  const durum = (b, yeniDurum, aciklama, yapan = admin) => durumDegistir({ takipNo: b.takipNo, yeniDurum, aciklama, yapan });
  const [ali, fatma, mustafa, emine, huseyin, hatice] = digerleri;

  // sonuçlanmış başvurular
  for (const k of [ali, fatma]) {
    const b = await basvur(k, bosDaire(), 20);
    await durum(b, 'INCELEMEDE');
    await durum(b, 'ONAYLANDI');
  }
  await durum(await basvur(mustafa, bosDaire(), 15), 'REDDEDILDI', 'Kira sözleşmesindeki adres ile başvurudaki adres uyuşmuyor.');
  await durum(await basvur(emine, bosDaire(), 10), 'IPTAL', undefined, emine);

  // açık başvurular
  await basvur(ayse, bosDaire(), 3);
  // Mehmet, Hüseyin'in oturduğu daireye başvuruyor; incelemeye alınınca Hüseyin'e soru gider
  const dolu = await basvur(mehmet, daireler.find((d) => d.id === huseyin.mevcutBolumId), 2);
  await durum(dolu, 'INCELEMEDE');
  const pdf = await ornekPdf(['ORNEK KIRA SOZLESMESI', 'Bu dosya deneme amaclidir.', `Kiraci: Mehmet Demir`, `Takip no: ${dolu.takipNo}`]);
  await ekBelge.ekle({ takipNo: dolu.takipNo, kullaniciId: mehmet.id, tur: 'KIRA_SOZLESMESI', dosyaAdi: 'kira-sozlesmesi.pdf', icerik: pdf });
  // Zeynep ve Hatice aynı boş daireye başvuruyor
  const ortak = bosDaire();
  const zb = await basvur(zeynep, ortak, 4);
  await durum(zb, 'INCELEMEDE');
  await belgeIste({ takipNo: zb.takipNo, aciklama: 'Yeni adresinizde oturduğunuzu gösteren kira sözleşmesi veya bir fatura yükleyin.' });
  await basvur(hatice, ortak, 1);

  const kullanicilar = await prisma.kullanici.findMany({ orderBy: { id: 'asc' }, include: { mevcutBolum: { include: BOLUM_DETAY } } });
  console.log(`Seed tamam: ${bina} bina, ${bolum} bağımsız bölüm, ${kullanicilar.length} kullanıcı.`);
  console.log(`Kullanıcılar (şifre: ${SIFRE}):`);
  for (const k of kullanicilar) {
    const adres = adresOzeti(k.mevcutBolum)?.metin ?? (k.rol === 'ADMIN' ? '' : '(kayıtlı adres yok)');
    console.log(`  ${k.rol.padEnd(8)} ${k.tcNo}  ${`${k.ad} ${k.soyad}`.padEnd(18)} ${adres}`);
  }
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
