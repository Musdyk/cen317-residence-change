const { Router } = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { z } = require('zod');
const prisma = require('../db');
const config = require('../config');
const tc = require('../utils/tcKimlik');
const { HttpError } = require('../utils/yardimci');
const { girisGerekli } = require('../middleware/auth');
const { girisDenemesi } = require('../middleware/guvenlik');
const { BOLUM_DETAY, adresOzeti } = require('../services/adresServisi');

const router = Router();

const tcAlani = z.string().refine(tc.gecerliMi, 'Geçersiz T.C. Kimlik No.');
// Kayıtsız T.C.'de de bcrypt çalışsın, yanıt süresinden hesabın varlığı anlaşılmasın.
const SAHTE_OZET = bcrypt.hashSync('kullanilmayan-sifre', 10);

function tokenUret(kullanici) {
  return jwt.sign({ sub: kullanici.id, rol: kullanici.rol }, config.jwtSecret, {
    expiresIn: config.jwtExpiresIn,
  });
}

function kullaniciCiktisi(k) {
  return {
    id: k.id,
    tcNo: k.tcNo,
    ad: k.ad,
    soyad: k.soyad,
    rol: k.rol,
    // Aydınlatma metninin güncel sürümü bu kişiye henüz gösterilmedi mi?
    aydinlatmaGerekli: k.rol === 'VATANDAS' && k.aydinlatmaSurumu !== config.kvkk.aydinlatmaSurumu,
    mevcutAdres: adresOzeti(k.mevcutBolum),
  };
}

router.post('/giris', async (req, res) => {
  const { tcNo, sifre } = z.object({ tcNo: z.string(), sifre: z.string() }).parse(req.body);
  girisDenemesi.denetle(req.ip, tcNo);
  const kullanici = await prisma.kullanici.findUnique({ where: { tcNo }, include: { mevcutBolum: { include: BOLUM_DETAY } } });
  const sifreDogru = await bcrypt.compare(sifre, kullanici?.sifreHash ?? SAHTE_OZET);
  if (!kullanici || !sifreDogru) {
    girisDenemesi.hatali(req.ip, tcNo);
    throw new HttpError(401, 'T.C. Kimlik No veya şifre hatalı.');
  }
  girisDenemesi.basarili(req.ip, tcNo);
  res.json({ token: tokenUret(kullanici), kullanici: kullaniciCiktisi(kullanici) });
});

router.post('/kayit', async (req, res) => {
  const veri = z
    .object({
      tcNo: tcAlani,
      ad: z.string().trim().min(2, 'Ad en az 2 karakter olmalı.').max(60, 'Ad en çok 60 karakter olabilir.'),
      soyad: z.string().trim().min(2, 'Soyad en az 2 karakter olmalı.').max(60, 'Soyad en çok 60 karakter olabilir.'),
      sifre: z.string().min(8, 'Şifre en az 8 karakter olmalı.'),
      aydinlatmaOkundu: z.literal(true, { errorMap: () => ({ message: 'Kayıt için aydınlatma metnini okuduğunuzu belirtin.' }) }),
    })
    .parse(req.body);

  if (await prisma.kullanici.findUnique({ where: { tcNo: veri.tcNo } })) {
    throw new HttpError(409, 'Bu T.C. Kimlik No ile kayıtlı bir kullanıcı var.');
  }
  const kullanici = await prisma.kullanici.create({
    data: {
      tcNo: veri.tcNo,
      ad: veri.ad,
      soyad: veri.soyad,
      aydinlatmaSurumu: config.kvkk.aydinlatmaSurumu,
      aydinlatmaTarihi: new Date(),
      sifreHash: await bcrypt.hash(veri.sifre, 10),
    },
  }).catch((err) => {
    // Aynı TC ile iki kayıt aynı anda gelirse ikincisini veritabanının tekillik kuralı durdurur.
    if (err.code === 'P2002') throw new HttpError(409, 'Bu T.C. Kimlik No ile kayıtlı bir kullanıcı var.');
    throw err;
  });
  res.status(201).json({ token: tokenUret(kullanici), kullanici: kullaniciCiktisi(kullanici) });
});

router.get('/ben', girisGerekli, async (req, res) => {
  const kullanici = await prisma.kullanici.findUnique({
    where: { id: req.kullanici.id },
    include: { mevcutBolum: { include: BOLUM_DETAY } },
  });
  // 401: ön yüz geçersiz oturumu kapatıp giriş sayfasına döner.
  if (!kullanici) throw new HttpError(401, 'Oturum geçersiz, yeniden giriş yapın.');
  res.json(kullaniciCiktisi(kullanici));
});

module.exports = router;
