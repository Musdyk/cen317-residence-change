const jwt = require('jsonwebtoken');
const prisma = require('../db');
const config = require('../config');
const { HttpError } = require('../utils/yardimci');

// "Authorization: Bearer <token>" başlığını doğrular, req.kullanici = { id, rol } yapar.
// Kullanıcı her istekte veritabanından okunur: silinmiş hesabın token'ı hemen geçersiz olur.
async function girisGerekli(req, _res, next) {
  const [tur, token] = (req.headers.authorization || '').split(' ');
  if (tur !== 'Bearer' || !token) throw new HttpError(401, 'Giriş yapmanız gerekiyor.');
  let payload;
  try {
    payload = jwt.verify(token, config.jwtSecret);
  } catch {
    throw new HttpError(401, 'Oturum geçersiz veya süresi dolmuş.');
  }
  req.kullanici = await prisma.kullanici.findUnique({ where: { id: payload.sub }, select: { id: true, rol: true } });
  if (!req.kullanici) throw new HttpError(401, 'Oturum geçersiz, yeniden giriş yapın.');
  next();
}

// Herkese açık uçlarda: geçerli bir oturum varsa true. Oturumsuz isteği reddetmez.
function girisVarMi(req) {
  try {
    jwt.verify((req.headers.authorization || '').replace(/^Bearer /, ''), config.jwtSecret);
    return true;
  } catch {
    return false;
  }
}

function rolGerekli(...roller) {
  return (req, _res, next) => {
    if (!roller.includes(req.kullanici?.rol)) throw new HttpError(403, 'Bu işlem için yetkiniz yok.');
    next();
  };
}

module.exports = { girisGerekli, girisVarMi, rolGerekli };
