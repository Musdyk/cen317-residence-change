// Başvuruya eklenen belgeler (kira sözleşmesi, tapu, fatura). İçerik veritabanında, başvuruyla birlikte silinir.
const prisma = require('../db');
const { HttpError, sha256 } = require('../utils/yardimci');
const { ACIK_DURUMLAR } = require('./basvuruServisi');

const EK_TURLERI = ['KIRA_SOZLESMESI', 'TAPU', 'FATURA', 'DIGER'];
const EN_COK_EK = 5;
const EN_BUYUK_BOYUT = 5 * 1024 * 1024;

// Tür, uzantıdan değil dosyanın ilk baytlarından anlaşılır.
const IMZALAR = [
  { mime: 'application/pdf', uzanti: 'pdf', imza: Buffer.from('%PDF-') },
  { mime: 'image/jpeg', uzanti: 'jpg', imza: Buffer.from([0xff, 0xd8, 0xff]) },
  { mime: 'image/png', uzanti: 'png', imza: Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]) },
];
const turBul = (icerik) => IMZALAR.find((t) => icerik.subarray(0, t.imza.length).equals(t.imza));

function dosyaAdiTemizle(ad, uzanti) {
  const kok = String(ad || 'belge')
    .split(/[\\/]/).pop()
    .replace(/[\u0000-\u001f\u007f"<>|:*?]/g, '')
    .replace(/\.[^.]*$/, '')
    .trim()
    .slice(0, 80) || 'belge';
  return `${kok}.${uzanti}`;
}

const ekCiktisi = (e) => ({ id: e.id, tur: e.tur, dosyaAdi: e.dosyaAdi, mimeTuru: e.mimeTuru, boyut: e.boyut, olusturma: e.olusturma });

// Durum kilit altında okunur; iptal ile aynı anda gelen yükleme sonuçlanmış başvuruya yazılamaz.
async function acikBasvuruyuKilitle(tx, takipNo, kullaniciId) {
  const [b] = await tx.$queryRaw`SELECT id, "kullaniciId", durum FROM "Basvuru" WHERE "takipNo" = ${takipNo} FOR UPDATE`;
  if (!b || b.kullaniciId !== kullaniciId) throw new HttpError(404, 'Başvuru bulunamadı.');
  if (!ACIK_DURUMLAR.includes(b.durum)) throw new HttpError(409, 'Sonuçlanmış başvuruya belge eklenemez veya silinemez.');
  return b;
}

async function ekle({ takipNo, kullaniciId, tur, dosyaAdi, icerik }) {
  if (!EK_TURLERI.includes(tur)) throw new HttpError(400, 'Geçersiz belge türü.');
  if (!Buffer.isBuffer(icerik) || icerik.length === 0) throw new HttpError(400, 'Dosya boş.');
  if (icerik.length > EN_BUYUK_BOYUT) throw new HttpError(413, 'Dosya 5 MB’tan büyük olamaz.');
  const t = turBul(icerik);
  if (!t) throw new HttpError(415, 'Yalnızca PDF, JPG veya PNG dosyası yüklenebilir.');

  return prisma.$transaction(async (tx) => {
    const b = await acikBasvuruyuKilitle(tx, takipNo, kullaniciId);
    if ((await tx.ekBelge.count({ where: { basvuruId: b.id } })) >= EN_COK_EK) {
      throw new HttpError(409, `Bir başvuruya en çok ${EN_COK_EK} belge eklenebilir.`);
    }
    const ek = await tx.ekBelge.create({
      data: { basvuruId: b.id, tur, dosyaAdi: dosyaAdiTemizle(dosyaAdi, t.uzanti), mimeTuru: t.mime, boyut: icerik.length, icerik, sha256: sha256(icerik) },
    });
    return ekCiktisi(ek);
  });
}

async function getir({ takipNo, ekId, kullanici }) {
  const ek = await prisma.ekBelge.findFirst({
    where: { id: ekId, basvuru: { takipNo } },
    include: { basvuru: { select: { kullaniciId: true, takipNo: true } } },
  });
  if (!ek || (kullanici.rol !== 'ADMIN' && ek.basvuru.kullaniciId !== kullanici.id)) throw new HttpError(404, 'Belge bulunamadı.');
  return ek;
}

async function sil({ takipNo, ekId, kullaniciId }) {
  await prisma.$transaction(async (tx) => {
    const b = await acikBasvuruyuKilitle(tx, takipNo, kullaniciId);
    const { count } = await tx.ekBelge.deleteMany({ where: { id: ekId, basvuruId: b.id } });
    if (count === 0) throw new HttpError(404, 'Belge bulunamadı.');
  });
}

module.exports = { EN_BUYUK_BOYUT, ekle, getir, sil };
