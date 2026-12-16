const { ZodError } = require('zod');
const { HttpError } = require('../utils/yardimci');

// Tüm hatalar { hata: "...", detay?: ... } biçiminde döner.
// eslint-disable-next-line no-unused-vars
function hataYakalayici(err, req, res, _next) {
  if (err instanceof ZodError) {
    return res.status(400).json({
      hata: 'Geçersiz istek verisi.',
      detay: err.issues.map((i) => ({ alan: i.path.join('.'), mesaj: i.message })),
    });
  }
  if (err instanceof HttpError) {
    return res.status(err.status).json({ hata: err.message, ...(err.detay && { detay: err.detay }) });
  }
  if (err.type === 'entity.parse.failed') {
    return res.status(400).json({ hata: 'Gövde geçerli bir JSON değil.' });
  }
  if (err.type === 'entity.too.large') {
    return res.status(413).json({ hata: 'Gönderilen veri çok büyük.' });
  }
  // Express'in kendi istemci hataları, ör. adresteki bozuk % kodlaması.
  if (err.status >= 400 && err.status < 500) {
    return res.status(err.status).json({ hata: 'Geçersiz istek.' });
  }
  // Prisma hata metni sorgudaki değerleri (T.C. no, ad) içerebilir; günlüğe yalnızca türü ve yeri yazılır.
  if (err.clientVersion) {
    const yer = err.stack?.split('\n').filter((s) => /^\s+at .*[\\/]src[\\/]/.test(s)).join('\n');
    console.error(req.method, req.baseUrl + (req.route?.path ?? ''), err.name, err.code ?? '', yer ? `\n${yer}` : '');
  } else {
    console.error(err);
  }
  res.status(500).json({ hata: 'Sunucu hatası.' });
}

// PostgreSQL metin alanları NUL karakterini kabul etmez; sorguya ulaşmadan 400 döner.
function nulKarakterEngelle(req, _res, next) {
  const nulVar = (d) =>
    typeof d === 'string' ? d.includes('\0') : d !== null && typeof d === 'object' && Object.values(d).some(nulVar);
  if (req.originalUrl.includes('%00') || nulVar(req.body)) throw new HttpError(400, 'Geçersiz karakter.');
  next();
}

function bulunamadi(_req, res) {
  res.status(404).json({ hata: 'Uç nokta bulunamadı.' });
}

module.exports = { hataYakalayici, nulKarakterEngelle, bulunamadi };
