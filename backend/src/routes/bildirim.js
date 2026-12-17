const { Router } = require('express');
const { z } = require('zod');
const prisma = require('../db');
const { girisGerekli, rolGerekli } = require('../middleware/auth');
const { bildirimCiktisi } = require('../services/bildirimServisi');
const { sakinSorulari, sakinYanitla } = require('../services/basvuruServisi');

const router = Router();

// son 30 bildirim ve okunmamış sayısı
router.get('/bildirimler', girisGerekli, async (req, res) => {
  const where = { kullaniciId: req.kullanici.id };
  const [okunmamis, kayitlar] = await Promise.all([
    prisma.bildirim.count({ where: { ...where, okundu: false } }),
    prisma.bildirim.findMany({ where, orderBy: { id: 'desc' }, take: 30 }),
  ]);
  res.json({ okunmamis, kayitlar: kayitlar.map(bildirimCiktisi) });
});

router.post('/bildirimler/okundu', girisGerekli, async (req, res) => {
  await prisma.bildirim.updateMany({ where: { kullaniciId: req.kullanici.id, okundu: false }, data: { okundu: true } });
  res.status(204).end();
});

// "Bu adresten taşındınız mı?" soruları
router.get('/sakin-sorulari', girisGerekli, rolGerekli('VATANDAS'), async (req, res) => {
  res.json(await sakinSorulari(req.kullanici.id));
});

router.post('/sakin-sorulari/:id/yanit', girisGerekli, rolGerekli('VATANDAS'), async (req, res) => {
  const id = z.coerce.number().int().positive().max(2147483647).parse(req.params.id);
  const { tasindi } = z.object({ tasindi: z.boolean() }).parse(req.body);
  res.json(await sakinYanitla(req.kullanici.id, id, tasindi));
});

module.exports = router;
