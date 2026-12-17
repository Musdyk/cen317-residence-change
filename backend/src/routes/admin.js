const { Router } = require('express');
const { z } = require('zod');
const prisma = require('../db');
const { girisGerekli, rolGerekli } = require('../middleware/auth');
const { maskeleTc } = require('../utils/yardimci');
const { ERISIM, erisimKaydet } = require('../services/kvkkServisi');
const { DURUM, BASVURU_DETAY, basvuruCiktisi, durumDegistir, daireDurumlari, daireDurumu, belgeIste } = require('../services/basvuruServisi');

const router = Router();
router.use(girisGerekli, rolGerekli('ADMIN'));

// Liste ve işlem yanıtları maskeli. Tam bilgi GET /api/basvurular/:takipNo ile açılır ve erişim kaydedilir.
function kisaKayit(b, daire) {
  const { eskiAdres, gecmis, ekler, basvuran, ...k } = basvuruCiktisi(b, { yonetici: true });
  return {
    ...k,
    basvuran: { ad: basvuran.ad, soyad: basvuran.soyad, tcNo: maskeleTc(basvuran.tcNo) },
    ekSayisi: ekler.length,
    daire,
  };
}

// ara: takip no / soyad parçası ya da 11 haneli T.C. no (tam eşleşme, erişim kaydına yazılır)
router.get('/basvurular', async (req, res) => {
  const { durum, sayfa, boyut, ara } = z
    .object({
      durum: z.nativeEnum(DURUM).optional(),
      sayfa: z.coerce.number().int().min(1).max(1000000).default(1),
      boyut: z.coerce.number().int().min(1).max(100).default(20),
      ara: z.string().trim().max(60).optional(),
    })
    .parse(req.query);

  const tcAramasi = /^\d{11}$/.test(ara ?? '');
  const where = {
    ...(durum && { durum }),
    ...(ara && (tcAramasi
      ? { kullanici: { tcNo: ara } }
      : { OR: [{ takipNo: { contains: ara, mode: 'insensitive' } }, { kullanici: { soyad: { contains: ara, mode: 'insensitive' } } }] })),
  };
  const [toplam, basvurular] = await Promise.all([
    prisma.basvuru.count({ where }),
    prisma.basvuru.findMany({
      where,
      include: BASVURU_DETAY,
      orderBy: { olusturma: 'asc' }, // en eski başvuru önce incelenir
      skip: (sayfa - 1) * boyut,
      take: boyut,
    }),
  ]);
  if (tcAramasi && basvurular.length) {
    await erisimKaydet({ yapan: req.kullanici, kullaniciId: basvurular[0].kullaniciId, islem: ERISIM.TC_ARAMA, takipNo: null });
  }
  const daireler = await daireDurumlari(basvurular);
  res.json({ toplam, sayfa, boyut, kayitlar: basvurular.map((b) => kisaKayit(b, daireler.get(b.id))) });
});

// Panelin üstündeki sayaçlar için.
router.get('/istatistik', async (_req, res) => {
  const gruplar = await prisma.basvuru.groupBy({ by: ['durum'], _count: { _all: true } });
  const sonuc = Object.fromEntries(Object.values(DURUM).map((d) => [d, 0]));
  for (const g of gruplar) sonuc[g.durum] = g._count._all;
  res.json(sonuc);
});

// PATCH /api/admin/basvurular/:takipNo/durum  { durum: "INCELEMEDE" | "ONAYLANDI" | "REDDEDILDI", aciklama? }
router.patch('/basvurular/:takipNo/durum', async (req, res) => {
  const { durum, aciklama } = z
    .object({
      durum: z.enum([DURUM.INCELEMEDE, DURUM.ONAYLANDI, DURUM.REDDEDILDI]),
      aciklama: z.string().trim().max(500).optional(),
    })
    .parse(req.body);

  const basvuru = await durumDegistir({ takipNo: req.params.takipNo, yeniDurum: durum, aciklama, yapan: req.kullanici });
  res.json(kisaKayit(basvuru, await daireDurumu(basvuru)));
});

router.post('/basvurular/:takipNo/belge-iste', async (req, res) => {
  const { aciklama } = z.object({ aciklama: z.string().trim().min(5, 'Hangi belgenin istendiğini yazın.').max(500) }).parse(req.body);
  const basvuru = await belgeIste({ takipNo: req.params.takipNo, aciklama });
  res.json(kisaKayit(basvuru, await daireDurumu(basvuru)));
});

module.exports = router;
