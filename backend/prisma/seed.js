// Örnek adres verisi ve test kullanıcıları. DİKKAT: önce tüm kayıtları (başvurular dahil) siler.
// Var olan veriyi silmeden yalnızca eksik adresleri eklemek için: npm run db:adres-ekle
// Test hesapları (hepsinin şifresi: Test1234!):
//   Admin     -> TC: 10000000146
//   Vatandaş  -> TC: 12345678950  (Ayşe Yılmaz, mevcut adresi var)
//   Vatandaş  -> TC: 23456789060  (Mehmet Demir, mevcut adresi var)
//   Vatandaş  -> TC: 34567890170  (Zeynep Kaya, henüz kayıtlı adresi yok)
const { PrismaClient } = require('@prisma/client');
const bcrypt = require('bcryptjs');
const tc = require('../src/utils/tcKimlik');
const { adresleriEkle } = require('./adres-ekle');

const prisma = new PrismaClient();

async function main() {
  // Sıra önemli: önce bağımlı tablolar silinir.
  await prisma.belge.deleteMany();
  await prisma.basvuruGecmisi.deleteMany();
  await prisma.basvuru.deleteMany();
  await prisma.kullanici.deleteMany();
  await prisma.bagimsizBolum.deleteMany();
  await prisma.bina.deleteMany();
  await prisma.sokak.deleteMany();
  await prisma.mahalle.deleteMany();
  await prisma.ilce.deleteMany();
  await prisma.il.deleteMany();

  const { bina, bolum } = await adresleriEkle(prisma);

  const bolumler = await prisma.bagimsizBolum.findMany({ orderBy: { id: 'asc' }, take: 20 });
  const sifreHash = await bcrypt.hash('Test1234!', 10);

  const kullanicilar = [
    { tcNo: tc.uret('100000001'), ad: 'Sistem', soyad: 'Yöneticisi', rol: 'ADMIN' },
    { tcNo: tc.uret('123456789'), ad: 'Ayşe', soyad: 'Yılmaz', mevcutBolumId: bolumler[0].id },
    { tcNo: tc.uret('234567890'), ad: 'Mehmet', soyad: 'Demir', mevcutBolumId: bolumler[7].id },
    { tcNo: tc.uret('345678901'), ad: 'Zeynep', soyad: 'Kaya' },
  ];
  for (const k of kullanicilar) {
    await prisma.kullanici.create({ data: { ...k, sifreHash } });
  }

  console.log(`Seed tamam: ${bina} bina, ${bolum} bağımsız bölüm.`);
  console.log('Test kullanıcıları (şifre: Test1234!):');
  for (const k of kullanicilar) console.log(`  ${k.rol || 'VATANDAS'}  ${k.tcNo}  ${k.ad} ${k.soyad}`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
