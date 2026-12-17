const prisma = require('../db');
const { HttpError, rastgeleKod, sha256 } = require('../utils/yardimci');
const { BOLUM_DETAY, adresOzeti, adresDogrula } = require('./adresServisi');
const { belgePdfUret } = require('./belgeServisi');
const { bildir } = require('./bildirimServisi');

const DURUM = {
  BEKLEMEDE: 'BEKLEMEDE',
  INCELEMEDE: 'INCELEMEDE',
  ONAYLANDI: 'ONAYLANDI',
  REDDEDILDI: 'REDDEDILDI',
  IPTAL: 'IPTAL',
};
const ACIK_DURUMLAR = [DURUM.BEKLEMEDE, DURUM.INCELEMEDE];

// Hangi durumdan hangisine, kim geçebilir.
const GECISLER = {
  [DURUM.BEKLEMEDE]: { [DURUM.INCELEMEDE]: 'ADMIN', [DURUM.REDDEDILDI]: 'ADMIN', [DURUM.IPTAL]: 'VATANDAS' },
  [DURUM.INCELEMEDE]: { [DURUM.ONAYLANDI]: 'ADMIN', [DURUM.REDDEDILDI]: 'ADMIN' },
};

const BASVURU_DETAY = {
  kullanici: { select: { id: true, tcNo: true, ad: true, soyad: true } },
  eskiBolum: { include: BOLUM_DETAY },
  yeniBolum: { include: BOLUM_DETAY },
  gecmis: { orderBy: { tarih: 'asc' }, include: { degistiren: { select: { ad: true, soyad: true, rol: true } } } },
  belge: { select: { belgeNo: true, gecerli: true, olusturma: true } },
  // dosya içerikleri (icerik) burada çekilmez
  ekler: { orderBy: { id: 'asc' }, select: { id: true, tur: true, dosyaAdi: true, mimeTuru: true, boyut: true, olusturma: true } },
};

const SORU = { BEKLIYOR: 'BEKLIYOR', TASINDI: 'TASINDI', ITIRAZ: 'ITIRAZ', GECERSIZ: 'GECERSIZ' };
const takipBaglantisi = (takipNo) => `tracking.html?no=${encodeURIComponent(takipNo)}`;

const DURUM_ADI = { BEKLEMEDE: 'beklemedeki', INCELEMEDE: 'incelemedeki', ONAYLANDI: 'onaylanmış', REDDEDILDI: 'reddedilmiş', IPTAL: 'iptal edilmiş' };
const HEDEF_ADI = { INCELEMEDE: 'incelemeye alınamaz', ONAYLANDI: 'onaylanamaz', REDDEDILDI: 'reddedilemez', IPTAL: 'iptal edilemez' };

// Personelin adını yalnızca yönetici görür, vatandaşa "Yetkili personel" gider.
function basvuruCiktisi(b, { yonetici = false } = {}) {
  return {
    takipNo: b.takipNo,
    durum: b.durum,
    redGerekcesi: b.redGerekcesi,
    tasinmaTarihi: b.tasinmaTarihi,
    olusturma: b.olusturma,
    guncelleme: b.guncelleme,
    basvuran: b.kullanici,
    eskiAdres: adresOzeti(b.eskiBolum),
    yeniAdres: adresOzeti(b.yeniBolum),
    gecmis: b.gecmis?.map((g) => ({
      eskiDurum: g.eskiDurum,
      yeniDurum: g.yeniDurum,
      aciklama: g.aciklama,
      tarih: g.tarih,
      degistiren: !g.degistiren ? null
        : { ad: yonetici || g.degistiren.rol !== 'ADMIN' ? `${g.degistiren.ad} ${g.degistiren.soyad}` : 'Yetkili personel', rol: g.degistiren.rol },
    })),
    belge: b.belge,
    belgeIstegi: b.belgeIstegi
      ? { metin: b.belgeIstegi, tarih: b.belgeIstegiTarihi, karsilandi: !!b.ekler?.some((e) => e.olusturma > b.belgeIstegiTarihi) }
      : null,
    ekler: b.ekler,
  };
}

async function basvuruGetir(takipNo) {
  const b = await prisma.basvuru.findUnique({ where: { takipNo }, include: BASVURU_DETAY });
  if (!b) throw new HttpError(404, 'Başvuru bulunamadı.');
  return b;
}

// Daire satırını işlem bitene kadar kilitler: aynı daire için gelen istekler sırayla işlenir.
const bolumKilitle = (tx, bolumId) => tx.$queryRaw`SELECT id FROM "BagimsizBolum" WHERE id = ${bolumId} FOR UPDATE`;

// Bir dairede tek kişi kayıtlı olabilir. Bu kural başvuruda değil, onayda uygulanır.
async function baskaSakinVarMi(tx, bolumId, kullaniciId) {
  return (await tx.kullanici.count({ where: { mevcutBolumId: bolumId, id: { not: kullaniciId } } })) > 0;
}

// Yönetici ekranındaki daire bilgisi (açık başvurular için). Dairede kimin oturduğu verilmez.
async function daireDurumlari(basvurular) {
  const acik = basvurular.filter((b) => ACIK_DURUMLAR.includes(b.durum));
  const bolumIdler = [...new Set(acik.map((b) => b.yeniBolumId))];
  const [sakinler, acikBasvurular, sorular] = bolumIdler.length
    ? await Promise.all([
        prisma.kullanici.findMany({ where: { mevcutBolumId: { in: bolumIdler } }, select: { id: true, mevcutBolumId: true } }),
        prisma.basvuru.findMany({ where: { yeniBolumId: { in: bolumIdler }, durum: { in: ACIK_DURUMLAR } }, select: { id: true, yeniBolumId: true } }),
        prisma.sakinSorusu.findMany({ where: { basvuruId: { in: acik.map((b) => b.id) } }, orderBy: { id: 'desc' }, select: { basvuruId: true, sakinId: true, durum: true } }),
      ])
    : [[], [], []];
  return new Map(basvurular.map((b) => {
    if (!ACIK_DURUMLAR.includes(b.durum)) return [b.id, null];
    const daireSakinleri = sakinler.filter((k) => k.mevcutBolumId === b.yeniBolumId && k.id !== b.kullaniciId).map((k) => k.id);
    const dolu = daireSakinleri.length > 0;
    // Daireye sonradan başka biri yerleştiyse eski sakinin yanıtı artık bir şey ifade etmez.
    const soru = sorular.find((x) => x.basvuruId === b.id && x.durum !== SORU.GECERSIZ);
    const gecerli = soru && (daireSakinleri.includes(soru.sakinId) || (!dolu && soru.durum === SORU.TASINDI));
    return [b.id, {
      dolu,
      digerAcikBasvuru: acikBasvurular.filter((x) => x.yeniBolumId === b.yeniBolumId && x.id !== b.id).length,
      sakinYaniti: gecerli ? soru.durum : null,
    }];
  }));
}

async function daireDurumu(basvuru) {
  return (await daireDurumlari([basvuru])).get(basvuru.id);
}

async function basvuruOlustur(kullaniciId, { adresKodu, enlem, boylam, tasinmaTarihi }) {
  const kullanici = await prisma.kullanici.findUnique({ where: { id: kullaniciId } });
  if (!kullanici) throw new HttpError(404, 'Kullanıcı bulunamadı.');

  const { bolum } = await adresDogrula({ adresKodu, enlem, boylam });
  if (bolum.id === kullanici.mevcutBolumId) {
    throw new HttpError(422, 'Yeni adres mevcut adresinizle aynı.');
  }

  const basvuru = await prisma.$transaction(async (tx) => {
    // iki paralel istek "açık başvuru yok" kontrolünü birlikte geçmesin
    await tx.$queryRaw`SELECT id FROM "Kullanici" WHERE id = ${kullaniciId} FOR UPDATE`;
    const acik = await tx.basvuru.findFirst({ where: { kullaniciId, durum: { in: ACIK_DURUMLAR } } });
    if (acik) throw new HttpError(409, `Sonuçlanmamış bir başvurunuz var (${acik.takipNo}).`);

    // daire dolu olsa da başvuru alınır, doluluk onayda denetlenir
    return tx.basvuru.create({
      data: {
        takipNo: `AD-${rastgeleKod(10)}`,
        kullaniciId,
        eskiBolumId: kullanici.mevcutBolumId,
        yeniBolumId: bolum.id,
        tasinmaTarihi,
        gecmis: { create: { yeniDurum: DURUM.BEKLEMEDE, degistirenId: kullaniciId, aciklama: 'Başvuru oluşturuldu.' } },
      },
    });
  });
  return basvuruGetir(basvuru.takipNo);
}

async function durumDegistir({ takipNo, yeniDurum, aciklama, yapan }) {
  const basvuru = await basvuruGetir(takipNo);

  if (yapan.rol === 'VATANDAS' && basvuru.kullaniciId !== yapan.id) {
    throw new HttpError(404, 'Başvuru bulunamadı.');
  }
  const gerekenRol = GECISLER[basvuru.durum]?.[yeniDurum];
  if (!gerekenRol) {
    throw new HttpError(409, `${DURUM_ADI[basvuru.durum] ?? basvuru.durum} başvuru ${HEDEF_ADI[yeniDurum] ?? 'değiştirilemez'}. Sayfayı yenileyin.`);
  }
  if (gerekenRol !== yapan.rol) throw new HttpError(403, 'Bu işlem için yetkiniz yok.');
  if (yeniDurum === DURUM.REDDEDILDI && !aciklama) {
    throw new HttpError(400, 'Reddetmek için gerekçe yazılmalı.');
  }

  // PDF transaction'dan önce üretilir ki işlem kısa sürsün
  let belgeVerisi = null;
  if (yeniDurum === DURUM.ONAYLANDI) {
    const belgeNo = `YRL-${new Date().getFullYear()}-${rastgeleKod(8)}`;
    const tarih = new Date();
    const pdf = await belgePdfUret({
      belgeNo,
      tarih,
      kullanici: basvuru.kullanici,
      yeniAdres: adresOzeti(basvuru.yeniBolum),
      eskiAdres: adresOzeti(basvuru.eskiBolum),
      basvuru,
    });
    belgeVerisi = { belgeNo, pdf, sha256: sha256(pdf), olusturma: tarih };
  }

  // durum, geçmiş, adres ve belge birlikte kaydedilir: ya hepsi ya hiçbiri
  await prisma.$transaction(async (tx) => {
    if (yeniDurum === DURUM.ONAYLANDI) {
      // kilit sırası her yerde aynı (kullanıcı → daire), deadlock olmasın
      await tx.$queryRaw`SELECT id FROM "Kullanici" WHERE id = ${basvuru.kullaniciId} FOR UPDATE`;
      await bolumKilitle(tx, basvuru.yeniBolumId);
      if (await baskaSakinVarMi(tx, basvuru.yeniBolumId, basvuru.kullaniciId)) {
        throw new HttpError(409, 'Bu dairede kayıtlı başka biri var, başvuru onaylanamaz. Gerekçe yazarak reddedebilirsiniz.');
      }
    }

    // aynı başvuruya eşzamanlı iki işlemden yalnızca biri geçer
    const { count } = await tx.basvuru.updateMany({
      where: { id: basvuru.id, durum: basvuru.durum },
      data: { durum: yeniDurum, ...(yeniDurum === DURUM.REDDEDILDI && { redGerekcesi: aciklama }) },
    });
    if (count === 0) throw new HttpError(409, 'Başvuru bu sırada başka biri tarafından güncellendi, sayfayı yenileyin.');

    await tx.basvuruGecmisi.create({
      data: { basvuruId: basvuru.id, eskiDurum: basvuru.durum, yeniDurum, degistirenId: yapan.id, aciklama },
    });

    if (yeniDurum === DURUM.ONAYLANDI) {
      const { mevcutBolumId: ayrilan } = await tx.kullanici.findUnique({ where: { id: basvuru.kullaniciId }, select: { mevcutBolumId: true } });
      if (ayrilan) await ayrilanDaireSorulariniKapat(tx, basvuru.kullaniciId, ayrilan);
      await tx.kullanici.update({ where: { id: basvuru.kullaniciId }, data: { mevcutBolumId: basvuru.yeniBolumId } });
      await tx.belge.updateMany({ where: { kullaniciId: basvuru.kullaniciId, gecerli: true }, data: { gecerli: false } });
      await tx.belge.create({ data: { ...belgeVerisi, basvuruId: basvuru.id, kullaniciId: basvuru.kullaniciId } });
    }

    if (yeniDurum === DURUM.INCELEMEDE) await sakinlereSor(tx, basvuru);
    if (!ACIK_DURUMLAR.includes(yeniDurum)) {
      await tx.sakinSorusu.updateMany({ where: { basvuruId: basvuru.id, durum: SORU.BEKLIYOR }, data: { durum: SORU.GECERSIZ } });
    }
    const mesaj = {
      [DURUM.INCELEMEDE]: `${takipNo} numaralı başvurunuz incelemeye alındı.`,
      [DURUM.ONAYLANDI]: `${takipNo} numaralı başvurunuz onaylandı. Adres belgenizi başvuru sayfasından indirebilirsiniz.`,
      [DURUM.REDDEDILDI]: `${takipNo} numaralı başvurunuz reddedildi. Gerekçeyi başvuru sayfasında görebilirsiniz.`,
    }[yeniDurum];
    if (mesaj && yapan.rol === 'ADMIN') await bildir(tx, basvuru.kullaniciId, mesaj, takipBaglantisi(takipNo));
  });

  return basvuruGetir(takipNo);
}

// Başvurulan dairede başka biri kayıtlıysa ona "Bu adresten taşındınız mı?" diye sorulur.
async function sakinlereSor(tx, basvuru) {
  const sakinler = await tx.kullanici.findMany({
    where: { mevcutBolumId: basvuru.yeniBolumId, id: { not: basvuru.kullaniciId } },
    select: { id: true },
  });
  for (const { id } of sakinler) {
    const bekleyenVar = await tx.sakinSorusu.count({ where: { sakinId: id, bolumId: basvuru.yeniBolumId, durum: SORU.BEKLIYOR } });
    await tx.sakinSorusu.create({ data: { basvuruId: basvuru.id, sakinId: id, bolumId: basvuru.yeniBolumId } });
    // aynı daire için bekleyen soru varsa tekrar bildirim gönderme
    if (!bekleyenVar) {
      await bildir(tx, id, 'Kayıtlı adresiniz için başka bir kişi adres değişikliği başvurusu yaptı. Bu adreste hâlâ oturuyor musunuz? Lütfen yanıtlayın.', 'tracking.html#sorular');
    }
  }
}

// Kişi daireden ayrılınca o daire için bekleyen soruları kapanır.
function ayrilanDaireSorulariniKapat(tx, kullaniciId, bolumId) {
  return tx.sakinSorusu.updateMany({ where: { sakinId: kullaniciId, bolumId, durum: SORU.BEKLIYOR }, data: { durum: SORU.GECERSIZ } });
}

// Sakinin yanıt bekleyen soruları, daire başına bir tane. Başvuran hakkında bilgi verilmez.
async function sakinSorulari(kullaniciId) {
  const k = await prisma.kullanici.findUnique({ where: { id: kullaniciId }, select: { mevcutBolumId: true } });
  if (!k?.mevcutBolumId) return [];
  const sorular = await prisma.sakinSorusu.findMany({
    where: { sakinId: kullaniciId, bolumId: k.mevcutBolumId, durum: SORU.BEKLIYOR },
    orderBy: { id: 'asc' },
    include: { bolum: { include: BOLUM_DETAY } },
  });
  const bolumBasina = new Map();
  for (const s of sorular) if (!bolumBasina.has(s.bolumId)) bolumBasina.set(s.bolumId, s);
  return [...bolumBasina.values()].map((s) => ({ id: s.id, adres: adresOzeti(s.bolum).metin, olusturma: s.olusturma }));
}

// "Taşındım": adres kaydı boşalır, belgeleri geçersiz olur. "Hâlâ oturuyorum": itiraz olarak kaydedilir.
async function sakinYanitla(kullaniciId, soruId, tasindi) {
  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "Kullanici" WHERE id = ${kullaniciId} FOR UPDATE`;
    const soru = await tx.sakinSorusu.findFirst({ where: { id: soruId, sakinId: kullaniciId } });
    if (!soru) throw new HttpError(404, 'Soru bulunamadı.');
    if (soru.durum !== SORU.BEKLIYOR) throw new HttpError(409, 'Bu soru daha önce yanıtlanmış.');
    await bolumKilitle(tx, soru.bolumId);

    const ayniDaire = { sakinId: kullaniciId, bolumId: soru.bolumId, durum: SORU.BEKLIYOR };
    const simdi = new Date();
    const { mevcutBolumId } = await tx.kullanici.findUnique({ where: { id: kullaniciId }, select: { mevcutBolumId: true } });
    if (mevcutBolumId !== soru.bolumId) {
      // bu arada başka adrese taşınmış
      await tx.sakinSorusu.updateMany({ where: ayniDaire, data: { durum: SORU.GECERSIZ, yanitTarihi: simdi } });
      return { durum: SORU.GECERSIZ };
    }
    if (tasindi) {
      await tx.kullanici.update({ where: { id: kullaniciId }, data: { mevcutBolumId: null } });
      await tx.belge.updateMany({ where: { kullaniciId, gecerli: true }, data: { gecerli: false } });
    }
    const durum = tasindi ? SORU.TASINDI : SORU.ITIRAZ;
    await tx.sakinSorusu.updateMany({ where: ayniDaire, data: { durum, yanitTarihi: simdi } });
    return { durum };
  });
}

async function belgeIste({ takipNo, aciklama }) {
  await prisma.$transaction(async (tx) => {
    const b = await tx.basvuru.findUnique({ where: { takipNo }, select: { kullaniciId: true } });
    if (!b) throw new HttpError(404, 'Başvuru bulunamadı.');
    const { count } = await tx.basvuru.updateMany({
      where: { takipNo, durum: { in: ACIK_DURUMLAR } },
      data: { belgeIstegi: aciklama, belgeIstegiTarihi: new Date() },
    });
    if (count === 0) throw new HttpError(409, 'Sonuçlanmış başvuru için belge istenemez.');
    await bildir(tx, b.kullaniciId, `${takipNo} numaralı başvurunuz için ek belge istendi. Ayrıntıyı başvuru sayfasında görebilirsiniz.`, takipBaglantisi(takipNo));
  });
  return basvuruGetir(takipNo);
}

module.exports = { DURUM, ACIK_DURUMLAR, basvuruCiktisi, daireDurumlari, daireDurumu, sakinSorulari, sakinYanitla, belgeIste, basvuruGetir, basvuruOlustur, durumDegistir, BASVURU_DETAY };
