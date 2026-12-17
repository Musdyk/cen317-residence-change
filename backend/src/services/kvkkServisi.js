// 6698 sayılı KVKK kapsamındaki işlemler: erişim kaydı, veri kopyası, hesap silme, süresi dolan verinin imhası.
const bcrypt = require('bcryptjs');
const prisma = require('../db');
const config = require('../config');
const { HttpError } = require('../utils/yardimci');
const { BOLUM_DETAY, adresOzeti } = require('./adresServisi');
const { ACIK_DURUMLAR } = require('./basvuruServisi');

const ERISIM = { BASVURU: 'BASVURU_GORUNTULEME', BELGE: 'BELGE_GORUNTULEME', EK_BELGE: 'EK_BELGE_GORUNTULEME', TC_ARAMA: 'TC_ILE_ARAMA' };

// Yetkili personelin bir vatandaşın verisini her açışı kaydedilir; kişi bunu "Verilerim" sayfasında görür.
function erisimKaydet({ yapan, kullaniciId, islem, takipNo }) {
  if (yapan.rol !== 'ADMIN') return null;
  return prisma.erisimKaydi.create({ data: { yapanId: yapan.id, kullaniciId, islem, takipNo } });
}

// Sistemin kişi hakkında tuttuğu her şey (md. 11: bilgi alma hakkı). Şifre özeti bilgi değeri taşımadığı için verilmez.
async function verileriTopla(kullaniciId) {
  const k = await prisma.kullanici.findUnique({
    where: { id: kullaniciId },
    include: {
      mevcutBolum: { include: BOLUM_DETAY },
      basvurular: {
        orderBy: { olusturma: 'desc' },
        include: {
          eskiBolum: { include: BOLUM_DETAY },
          yeniBolum: { include: BOLUM_DETAY },
          gecmis: { orderBy: { tarih: 'asc' } },
          belge: { select: { belgeNo: true, gecerli: true, olusturma: true } },
          ekler: { orderBy: { id: 'asc' }, select: { tur: true, dosyaAdi: true, boyut: true, olusturma: true } },
        },
      },
      hakkindakiErisimler: { orderBy: { tarih: 'desc' } },
      veriTalepleri: { orderBy: { olusturma: 'desc' } },
      sakinSorulari: { orderBy: { id: 'desc' }, include: { bolum: { include: BOLUM_DETAY } } },
      bildirimler: { orderBy: { id: 'desc' } },
    },
  });
  if (!k) throw new HttpError(401, 'Oturum geçersiz, yeniden giriş yapın.');
  return {
    kimlik: { tcNo: k.tcNo, ad: k.ad, soyad: k.soyad, eposta: k.eposta, kayitTarihi: k.olusturma },
    aydinlatma: { surum: k.aydinlatmaSurumu, tarih: k.aydinlatmaTarihi },
    mevcutAdres: adresOzeti(k.mevcutBolum)?.metin ?? null,
    basvurular: k.basvurular.map((b) => ({
      takipNo: b.takipNo,
      durum: b.durum,
      redGerekcesi: b.redGerekcesi,
      eskiAdres: adresOzeti(b.eskiBolum)?.metin ?? null,
      yeniAdres: adresOzeti(b.yeniBolum).metin,
      tasinmaTarihi: b.tasinmaTarihi,
      olusturma: b.olusturma,
      gecmis: b.gecmis.map((g) => ({ durum: g.yeniDurum, tarih: g.tarih, aciklama: g.aciklama })),
      belge: b.belge,
      belgeIstegi: b.belgeIstegi,
      ekBelgeler: b.ekler,
    })),
    sakinSorulari: k.sakinSorulari.map((s) => ({ adres: adresOzeti(s.bolum).metin, durum: s.durum, tarih: s.olusturma, yanitTarihi: s.yanitTarihi })),
    bildirimler: k.bildirimler.map((b) => ({ metin: b.metin, okundu: b.okundu, tarih: b.olusturma })),
    erisimKayitlari: k.hakkindakiErisimler.map((e) => ({ tarih: e.tarih, islem: e.islem, takipNo: e.takipNo, erisen: 'Yetkili personel' })),
    talepler: k.veriTalepleri.map(talepCiktisi),
  };
}

function talepCiktisi(t) {
  return {
    id: t.id,
    tur: t.tur,
    aciklama: t.aciklama,
    durum: t.yanitTarihi ? 'YANITLANDI' : 'ACIK',
    yanit: t.yanit,
    olusturma: t.olusturma,
    sonTarih: new Date(t.olusturma.getTime() + config.kvkk.talepYanitGun * 864e5),
    yanitTarihi: t.yanitTarihi,
  };
}

// Başvuruları geçmişi ve belgesiyle birlikte kalıcı olarak siler.
async function basvurulariSil(tx, where) {
  const belge = await tx.belge.deleteMany({ where: { basvuru: where } });
  const ekBelge = await tx.ekBelge.deleteMany({ where: { basvuru: where } });
  // sakin soruları sakinin verisi; burada silinmez, kendi süresi dolunca gider
  await tx.basvuruGecmisi.deleteMany({ where: { basvuru: where } });
  const basvuru = await tx.basvuru.deleteMany({ where });
  return { basvuru: basvuru.count, belge: belge.count, ekBelge: ekBelge.count };
}

// Kişinin bütün verisini kalıcı olarak siler. Geriye yalnızca kimliksiz bir imha kaydı kalır.
async function hesapSil(kullaniciId, sifre) {
  const k = await prisma.kullanici.findUnique({ where: { id: kullaniciId } });
  if (!k) throw new HttpError(401, 'Oturum geçersiz, yeniden giriş yapın.');
  // 401 değil: ön yüz 401'de oturumu kapatır, burada yalnızca şifre yanlış yazılmıştır.
  if (!(await bcrypt.compare(sifre, k.sifreHash))) throw new HttpError(403, 'Şifre hatalı.');

  await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "Kullanici" WHERE id = ${kullaniciId} FOR UPDATE`;
    const acik = await tx.basvuru.findFirst({ where: { kullaniciId, durum: { in: ACIK_DURUMLAR } } });
    if (acik) {
      throw new HttpError(409, `Sonuçlanmamış başvurunuz (${acik.takipNo}) varken hesabınız silinemez. Önce iptal edin veya sonucu bekleyin.`);
    }
    const silinen = await basvurulariSil(tx, { kullaniciId });
    // cascade'e bırakılmıyor ki imha kaydındaki adetler doğru olsun
    const { count: erisimKaydi } = await tx.erisimKaydi.deleteMany({ where: { kullaniciId } });
    const { count: talep } = await tx.veriTalebi.deleteMany({ where: { kullaniciId } });
    const { count: bildirim } = await tx.bildirim.deleteMany({ where: { kullaniciId } });
    const { count: sakinSorusu } = await tx.sakinSorusu.deleteMany({ where: { sakinId: kullaniciId } });
    await tx.kullanici.delete({ where: { id: kullaniciId } });
    await tx.imhaKaydi.create({ data: { neden: 'HESAP_SILME', hesap: 1, ...silinen, erisimKaydi, talep, bildirim, sakinSorusu } });
  });
}

// Saklama süresi dolan verileri siler. Sunucu açılışında ve günde bir kez çalışır.
async function suresiDolanlariImhaEt(simdi = new Date()) {
  const once = (gun) => new Date(simdi.getTime() - gun * 864e5);
  const { basvuruGun, erisimKaydiGun, talepGun, bildirimGun, ekBelgeGun, sakinSorusuGun } = config.kvkk.saklama;
  return prisma.$transaction(async (tx) => {
    const silinen = await basvurulariSil(tx, {
      durum: { in: ['REDDEDILDI', 'IPTAL'] },
      guncelleme: { lt: once(basvuruGun) },
    });
    const { count: erisimKaydi } = await tx.erisimKaydi.deleteMany({ where: { tarih: { lt: once(erisimKaydiGun) } } });
    const { count: talep } = await tx.veriTalebi.deleteMany({ where: { yanitTarihi: { lt: once(talepGun) } } });
    const { count: bildirim } = await tx.bildirim.deleteMany({ where: { olusturma: { lt: once(bildirimGun) } } });
    // sonuçlanan başvurunun ek belgeleri artık gerekmez, başvurunun kendisi kalır
    const { count: ekler } = await tx.ekBelge.deleteMany({
      where: { basvuru: { durum: { notIn: ACIK_DURUMLAR }, guncelleme: { lt: once(ekBelgeGun) } } },
    });
    const { count: sakinSorusu } = await tx.sakinSorusu.deleteMany({
      where: { durum: { not: 'BEKLIYOR' }, olusturma: { lt: once(sakinSorusuGun) } },
    });
    const sonuc = { ...silinen, ekBelge: silinen.ekBelge + ekler, erisimKaydi, talep, bildirim, sakinSorusu };
    if (Object.values(sonuc).some((n) => n > 0)) {
      await tx.imhaKaydi.create({ data: { neden: 'SURE_DOLUMU', ...sonuc } });
    }
    return sonuc;
  });
}

module.exports = { ERISIM, erisimKaydet, verileriTopla, talepCiktisi, hesapSil, suresiDolanlariImhaEt };
