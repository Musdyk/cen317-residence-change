// KVKK md. 12 (veri güvenliği) kapsamındaki HTTP düzeyi önlemler.
const { HttpError } = require('../utils/yardimci');

const CSP = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline'", // sayfaların kendi <script> blokları için
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: https://tile.openstreetmap.org",
  "object-src 'self' blob:", // PDF görüntüleyici
  "frame-src 'self' blob:",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join('; ');

function guvenlikBasliklari(req, res, next) {
  res.set({
    'Content-Security-Policy': CSP,
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    // Belge ve takip numaraları adres çubuğunda yer alır; başka sitelere yalnızca alan adı gitsin.
    'Referrer-Policy': 'strict-origin-when-cross-origin',
  });
  // Kişisel veri içeren yanıtlar ortak bilgisayarların önbelleğinde kalmasın.
  if (req.path.startsWith('/api/')) res.set('Cache-Control', 'no-store');
  next();
}

// Şifre denemesini sınırlar: aynı IP'den aynı T.C. için 5, farklı T.C.'ler için toplam 30 hatalı deneme.
const SURE_MS = 15 * 60 * 1000;
const hatalar = new Map(); // anahtar → { sayi, bitis }

function sayiGetir(anahtar) {
  const h = hatalar.get(anahtar);
  if (h && h.bitis > Date.now()) return h.sayi;
  hatalar.delete(anahtar);
  return 0;
}

const girisDenemesi = {
  denetle(ip, tcNo) {
    if (sayiGetir(`${ip}|${tcNo}`) >= 5 || sayiGetir(ip) >= 30) {
      throw new HttpError(429, 'Çok fazla hatalı deneme yapıldı. 15 dakika sonra yeniden deneyin.');
    }
  },
  hatali(ip, tcNo) {
    if (hatalar.size > 10000) for (const anahtar of hatalar.keys()) sayiGetir(anahtar); // süresi dolanları temizle
    for (const anahtar of [`${ip}|${tcNo}`, ip]) {
      const sayi = sayiGetir(anahtar) + 1;
      hatalar.set(anahtar, { sayi, bitis: Date.now() + SURE_MS });
    }
  },
  basarili(ip, tcNo) {
    hatalar.delete(`${ip}|${tcNo}`);
  },
};

module.exports = { guvenlikBasliklari, girisDenemesi };
