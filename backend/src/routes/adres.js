const { Router } = require('express');
const { z } = require('zod');
const prisma = require('../db');
const config = require('../config');
const { adresDogrula, adresOzeti } = require('../services/adresServisi');
const { girisVarMi } = require('../middleware/auth');
const { ACIK_DURUMLAR } = require('../services/basvuruServisi');

// Ön yüzdeki ardışık açılır listeler için: il → ilçe → mahalle → sokak → bina → daire.
const router = Router();

const id = z.coerce.number().int().positive().max(2147483647);
const adSirali = { orderBy: { ad: 'asc' }, select: { id: true, ad: true } };

router.get('/iller', async (_req, res) => {
  res.json(await prisma.il.findMany(adSirali));
});

router.get('/iller/:id/ilceler', async (req, res) => {
  res.json(await prisma.ilce.findMany({ where: { ilId: id.parse(req.params.id) }, ...adSirali }));
});

router.get('/ilceler/:id/mahalleler', async (req, res) => {
  res.json(await prisma.mahalle.findMany({ where: { ilceId: id.parse(req.params.id) }, ...adSirali }));
});

// Haritanın ilk görünümü için: tüm mahalleler, üst kayıtları ve binalarının orta noktası.
router.get('/mahalleler', async (_req, res) => {
  res.json(await prisma.$queryRaw`
    SELECT m.id, m.ad, i.id AS "ilceId", i.ad AS ilce, il.id AS "ilId", il.ad AS il,
           AVG(b.enlem) AS enlem, AVG(b.boylam) AS boylam, COUNT(b.id)::int AS "binaSayisi"
    FROM "Mahalle" m
    JOIN "Ilce" i ON i.id = m."ilceId"
    JOIN "Il" il ON il.id = i."ilId"
    JOIN "Sokak" s ON s."mahalleId" = m.id
    JOIN "Bina" b ON b."sokakId" = s.id
    GROUP BY m.id, i.id, il.id
    ORDER BY m.id`);
});

// Haritadan bina seçebilmek için mahalledeki tüm binalar.
router.get('/mahalleler/:id/binalar', async (req, res) => {
  const binalar = await prisma.bina.findMany({
    where: { sokak: { mahalleId: id.parse(req.params.id) } },
    select: { id: true, binaNo: true, enlem: true, boylam: true, sokakId: true, sokak: { select: { ad: true } } },
    orderBy: { id: 'asc' },
  });
  res.json(binalar.map(({ sokak, ...b }) => ({ ...b, sokak: sokak.ad })));
});

router.get('/mahalleler/:id/sokaklar', async (req, res) => {
  res.json(await prisma.sokak.findMany({ where: { mahalleId: id.parse(req.params.id) }, ...adSirali }));
});

// Haritada işaretlemek için koordinatlar da döner.
router.get('/sokaklar/:id/binalar', async (req, res) => {
  const binalar = await prisma.bina.findMany({
    where: { sokakId: id.parse(req.params.id) },
    select: { id: true, binaNo: true, binaKodu: true, enlem: true, boylam: true },
    orderBy: { id: 'asc' },
  });
  res.json(binalar);
});

// `dolu`: dairede kayıtlı biri veya sonuçlanmamış bir başvuru var, yeni başvuru yapılamaz.
// Bir evde oturan olup olmadığı herkese açık edilmez: yalnızca giriş yapmış kullanıcıya gönderilir.
router.get('/binalar/:id/bolumler', async (req, res) => {
  const bolumler = await prisma.bagimsizBolum.findMany({
    where: { binaId: id.parse(req.params.id) },
    select: {
      id: true,
      daireNo: true,
      adresKodu: true,
      _count: { select: { sakinler: true, yeniBasvurular: { where: { durum: { in: ACIK_DURUMLAR } } } } },
    },
    orderBy: { id: 'asc' },
  });
  const giris = girisVarMi(req);
  res.json(bolumler.map(({ _count, ...b }) => ({
    ...b,
    ...(giris && { dolu: _count.sakinler + _count.yeniBasvurular > 0 }),
  })));
});

// GET /api/adres/dogrula?adresKodu=...&enlem=...&boylam=...
router.get('/dogrula', async (req, res) => {
  const sorgu = z
    .object({
      adresKodu: z.string().regex(/^\d{10}$/, 'Adres kodu 10 haneli olmalı.'),
      enlem: z.coerce.number().min(-90).max(90).optional(),
      boylam: z.coerce.number().min(-180).max(180).optional(),
    })
    .parse(req.query);
  const { bolum, mesafe } = await adresDogrula(sorgu);
  res.json({ gecerli: true, adres: adresOzeti(bolum), mesafeMetre: mesafe, izinVerilenMetre: config.maxKonumSapmasiM });
});

module.exports = router;
