const { Router } = require('express');
const { z } = require('zod');
const prisma = require('../db');
const config = require('../config');
const { HttpError, maskeleTc } = require('../utils/yardimci');
const { girisGerekli, rolGerekli } = require('../middleware/auth');
const { verileriTopla, talepCiktisi, hesapSil } = require('../services/kvkkServisi');
const { bildir } = require('../services/bildirimServisi');

const router = Router();
router.use(girisGerekli);

const TALEP_TURLERI = ['BILGI', 'DUZELTME', 'SILME', 'ITIRAZ', 'DIGER'];
const EN_COK_ACIK_TALEP = 5;

// ---------- Vatandaş ----------

// Aydınlatma metninin gösterildiğinin kaydı. Bu bir açık rıza değildir.
router.post('/aydinlatma', async (req, res) => {
  await prisma.kullanici.updateMany({
    where: { id: req.kullanici.id },
    data: { aydinlatmaSurumu: config.kvkk.aydinlatmaSurumu, aydinlatmaTarihi: new Date() },
  });
  res.json({ surum: config.kvkk.aydinlatmaSurumu });
});

router.get('/verilerim', rolGerekli('VATANDAS'), async (req, res) => {
  res.json(await verileriTopla(req.kullanici.id));
});

router.post('/talepler', rolGerekli('VATANDAS'), async (req, res) => {
  const veri = z
    .object({
      tur: z.enum(TALEP_TURLERI),
      aciklama: z.string().trim().min(10, 'Talebinizi en az 10 karakterle açıklayın.').max(1000),
    })
    .parse(req.body);
  const acik = await prisma.veriTalebi.count({ where: { kullaniciId: req.kullanici.id, yanitTarihi: null } });
  if (acik >= EN_COK_ACIK_TALEP) throw new HttpError(409, 'Yanıt bekleyen çok sayıda talebiniz var. Önce bunların yanıtlanmasını bekleyin.');
  const talep = await prisma.veriTalebi.create({ data: { ...veri, kullaniciId: req.kullanici.id } });
  res.status(201).json(talepCiktisi(talep));
});

router.delete('/hesap', rolGerekli('VATANDAS'), async (req, res) => {
  const { sifre } = z.object({ sifre: z.string() }).parse(req.body);
  await hesapSil(req.kullanici.id, sifre);
  res.status(204).end();
});

// ---------- Yönetici ----------

router.get('/admin/talepler', rolGerekli('ADMIN'), async (_req, res) => {
  const talepler = await prisma.veriTalebi.findMany({
    orderBy: [{ yanitTarihi: { sort: 'desc', nulls: 'first' } }, { olusturma: 'asc' }], // yanıt bekleyenler önce, en eski üstte
    take: 200,
    include: { kullanici: { select: { tcNo: true, ad: true, soyad: true } } },
  });
  res.json(talepler.map((t) => ({
    ...talepCiktisi(t),
    kisi: { ad: t.kullanici.ad, soyad: t.kullanici.soyad, tcNo: maskeleTc(t.kullanici.tcNo) },
  })));
});

// Düzeltme talebinde ad ve soyad yanıtla birlikte güncellenebilir.
router.patch('/admin/talepler/:id', rolGerekli('ADMIN'), async (req, res) => {
  const id = z.coerce.number().int().positive().max(2147483647).parse(req.params.id);
  const { yanit, duzeltme } = z
    .object({
      yanit: z.string().trim().min(1, 'Yanıt yazılmalı.').max(1000),
      duzeltme: z.object({ ad: z.string().trim().min(2).max(60), soyad: z.string().trim().min(2).max(60) }).optional(),
    })
    .parse(req.body);

  const talep = await prisma.$transaction(async (tx) => {
    const { count } = await tx.veriTalebi.updateMany({
      where: { id, yanitTarihi: null },
      data: { yanit, yanitTarihi: new Date(), yanitlayanId: req.kullanici.id },
    });
    const t = await tx.veriTalebi.findUnique({ where: { id } });
    if (!t) throw new HttpError(404, 'Talep bulunamadı.');
    if (count === 0) throw new HttpError(409, 'Bu talep daha önce yanıtlanmış.');
    if (duzeltme) {
      if (t.tur !== 'DUZELTME') throw new HttpError(400, 'Ad ve soyad yalnızca düzeltme talebinde değiştirilebilir.');
      await tx.kullanici.update({ where: { id: t.kullaniciId }, data: duzeltme });
    }
    await bildir(tx, t.kullaniciId, 'KVKK talebiniz yanıtlandı. Yanıtı Verilerim sayfasında görebilirsiniz.', 'verilerim.html');
    return t;
  });
  res.json(talepCiktisi(talep));
});

module.exports = router;
