const express = require('express');
const { Router } = express;
const { z } = require('zod');
const prisma = require('../db');
const { HttpError, takvimGunuMu } = require('../utils/yardimci');
const { girisGerekli, rolGerekli } = require('../middleware/auth');
const {
  DURUM,
  BASVURU_DETAY,
  basvuruCiktisi,
  basvuruGetir,
  basvuruOlustur,
  durumDegistir,
  daireDurumu,
} = require('../services/basvuruServisi');

const { ERISIM, erisimKaydet } = require('../services/kvkkServisi');
const ekBelge = require('../services/ekBelgeServisi');

const router = Router();
router.use(girisGerekli);

const GUN_MS = 24 * 60 * 60 * 1000;

// Türkiye saatine göre "YYYY-MM-DD". Sunucu UTC'de çalışsa bile gece 00:00-03:00 arası
// girilen bugünün tarihi "ileri tarih" sayılmasın diye karşılaştırma gün bazında yapılır.
const gunTR = (zaman) => new Date(zaman).toLocaleDateString('sv-SE', { timeZone: 'Europe/Istanbul' });

router.post('/', rolGerekli('VATANDAS'), async (req, res) => {
  const veri = z
    .object({
      adresKodu: z.string().regex(/^\d{10}$/, 'Adres kodu 10 haneli olmalı.'),
      tasinmaTarihi: z
        .string()
        .regex(/^\d{4}-\d{2}-\d{2}$/, 'Tarih YYYY-AA-GG biçiminde olmalı.')
        .refine(takvimGunuMu, 'Takvimde böyle bir gün yok.')
        .refine((t) => t <= gunTR(Date.now()), 'Taşınma tarihi ileri bir tarih olamaz.')
        .refine((t) => t >= gunTR(Date.now() - 30 * GUN_MS), 'Taşınma tarihi 30 günden eski olamaz.')
        .transform((t) => new Date(t)),
      enlem: z.number().min(-90).max(90).optional(),
      boylam: z.number().min(-180).max(180).optional(),
    })
    .parse(req.body);

  const basvuru = await basvuruOlustur(req.kullanici.id, veri);
  res.status(201).json(basvuruCiktisi(basvuru));
});

router.get('/benim', async (req, res) => {
  const basvurular = await prisma.basvuru.findMany({
    where: { kullaniciId: req.kullanici.id },
    orderBy: { olusturma: 'desc' },
    include: BASVURU_DETAY,
  });
  res.json(basvurular.map(basvuruCiktisi));
});

// Vatandaş yalnızca kendi başvurusunu, admin hepsini görebilir.
router.get('/:takipNo', async (req, res) => {
  const basvuru = await basvuruGetir(req.params.takipNo);
  if (req.kullanici.rol !== 'ADMIN' && basvuru.kullaniciId !== req.kullanici.id) {
    throw new HttpError(404, 'Başvuru bulunamadı.');
  }
  await erisimKaydet({ yapan: req.kullanici, kullaniciId: basvuru.kullaniciId, islem: ERISIM.BASVURU, takipNo: basvuru.takipNo });
  // Daire doluluğu yalnızca yöneticiye gösterilir.
  const daire = req.kullanici.rol === 'ADMIN' ? await daireDurumu(basvuru) : undefined;
  res.json({ ...basvuruCiktisi(basvuru, { yonetici: req.kullanici.rol === 'ADMIN' }), ...(daire !== undefined && { daire }) });
});

router.post('/:takipNo/iptal', rolGerekli('VATANDAS'), async (req, res) => {
  const basvuru = await durumDegistir({
    takipNo: req.params.takipNo,
    yeniDurum: DURUM.IPTAL,
    aciklama: 'Başvuru sahibi tarafından iptal edildi.',
    yapan: req.kullanici,
  });
  res.json(basvuruCiktisi(basvuru));
});

// Ek belgeler. Dosya gövdede ham gelir: POST /:takipNo/ekler?tur=KIRA_SOZLESMESI&ad=sozlesme.pdf
const hamGovde = express.raw({ type: () => true, limit: ekBelge.EN_BUYUK_BOYUT });
const ekId = z.coerce.number().int().positive().max(2147483647);

router.post('/:takipNo/ekler', rolGerekli('VATANDAS'), hamGovde, async (req, res) => {
  const { tur, ad } = z.object({ tur: z.string(), ad: z.string().max(200).optional() }).parse(req.query);
  const ek = await ekBelge.ekle({ takipNo: req.params.takipNo, kullaniciId: req.kullanici.id, tur, dosyaAdi: ad, icerik: req.body });
  res.status(201).json(ek);
});

router.get('/:takipNo/ekler/:id', async (req, res) => {
  const ek = await ekBelge.getir({ takipNo: req.params.takipNo, ekId: ekId.parse(req.params.id), kullanici: req.kullanici });
  await erisimKaydet({ yapan: req.kullanici, kullaniciId: ek.basvuru.kullaniciId, islem: ERISIM.EK_BELGE, takipNo: ek.basvuru.takipNo });
  res
    .type(ek.mimeTuru)
    // tarayıcıda açılsa bile içindeki betik çalışmasın
    .set('Content-Security-Policy', "sandbox; default-src 'none'; img-src 'self'; style-src 'unsafe-inline'")
    .set('Content-Disposition', `inline; filename*=UTF-8''${encodeURIComponent(ek.dosyaAdi)}`)
    .send(Buffer.from(ek.icerik));
});

router.delete('/:takipNo/ekler/:id', rolGerekli('VATANDAS'), async (req, res) => {
  await ekBelge.sil({ takipNo: req.params.takipNo, ekId: ekId.parse(req.params.id), kullaniciId: req.kullanici.id });
  res.status(204).end();
});

module.exports = router;
