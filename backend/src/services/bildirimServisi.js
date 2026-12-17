// Uygulama içi bildirimler (e-posta/SMS yok).
const prisma = require('../db');

// tx verilirse bildirim o transaction'la birlikte kaydedilir.
function bildir(tx, kullaniciId, metin, baglanti = null) {
  return (tx ?? prisma).bildirim.create({ data: { kullaniciId, metin, baglanti } });
}

const bildirimCiktisi = (b) => ({ id: b.id, metin: b.metin, baglanti: b.baglanti, okundu: b.okundu, olusturma: b.olusturma });

module.exports = { bildir, bildirimCiktisi };
