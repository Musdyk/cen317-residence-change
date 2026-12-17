// API uçları, doğrulama kuralları ve durum geçişleri için uçtan uca testler.
// Doğrudan çalıştırmayın; `npm test` önce test veritabanını hazırlar.
const { test, describe, before, after } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');

if (!new URL(process.env.DATABASE_URL || 'x://x/x').pathname.endsWith('_test')) {
  throw new Error('Testler yalnızca _test veritabanında çalışır. `npm test` kullanın.');
}

const app = require('../src/app');
const prisma = require('../src/db');
const tc = require('../src/utils/tcKimlik');
const { mesafeMetre, maskeleIsim, maskeleTc } = require('../src/utils/yardimci');

const SIFRE = 'Test1234!';
let sunucu;
let kok;
let admin;
let bolumler; // testlerde kullanılacak daireler
let sayac = 0;
let siradaki = 10; // ilk 10 daire adı verilerek kullanılır, sonrakiler sırayla dağıtılır

const gun = (fark = 0) =>
  new Date(Date.now() + fark * 864e5).toLocaleDateString('sv-SE', { timeZone: 'Europe/Istanbul' });

async function istek(yol, { method = 'GET', govde, token, ham } = {}) {
  const headers = {};
  if (govde !== undefined || ham !== undefined) headers['Content-Type'] = 'application/json';
  if (token) headers.Authorization = `Bearer ${token}`;
  const yanit = await fetch(kok + yol, { method, headers, body: ham ?? (govde === undefined ? undefined : JSON.stringify(govde)) });
  const tampon = Buffer.from(await yanit.arrayBuffer());
  const json = yanit.headers.get('content-type')?.includes('json');
  return { durum: yanit.status, veri: json ? JSON.parse(tampon) : tampon, headers: yanit.headers };
}

// Her test kendi vatandaşını açar; böylece testler birbirini etkilemez.
async function yeniVatandas() {
  const tcNo = tc.uret(String(500000000 + ++sayac));
  const r = await istek('/api/auth/kayit', { method: 'POST', govde: { tcNo, ad: 'Deneme', soyad: 'Şahin', sifre: SIFRE, aydinlatmaOkundu: true } });
  assert.equal(r.durum, 201);
  return r.veri.token;
}

const basvur = (token, ek = {}) =>
  istek('/api/basvurular', { method: 'POST', token, govde: { adresKodu: bolumler[siradaki++].adresKodu, tasinmaTarihi: gun(), ...ek } });
const durumYap = (takipNo, durum, aciklama, token = admin) =>
  istek(`/api/admin/basvurular/${takipNo}/durum`, { method: 'PATCH', token, govde: { durum, aciklama } });

async function onayla(token, adresKodu) {
  const { veri } = await basvur(token, { adresKodu });
  await durumYap(veri.takipNo, 'INCELEMEDE');
  const r = await durumYap(veri.takipNo, 'ONAYLANDI');
  assert.equal(r.durum, 200);
  return r.veri;
}

before(async () => {
  sunucu = app.listen(0);
  await new Promise((r) => sunucu.once('listening', r));
  kok = `http://127.0.0.1:${sunucu.address().port}`;
  admin = (await istek('/api/auth/giris', { method: 'POST', govde: { tcNo: '10000000146', sifre: SIFRE } })).veri.token;
  // Seed bazı dairelere kişi yerleştirir ve başvuru açar; testler yalnızca boş daireleri kullanır.
  bolumler = await prisma.bagimsizBolum.findMany({
    where: { sakinler: { none: {} }, yeniBasvurular: { none: {} } },
    take: 500,
    orderBy: { id: 'asc' },
    include: { bina: true },
  });
});

after(async () => {
  sunucu.closeAllConnections();
  sunucu.close();
  await prisma.$disconnect();
});

describe('yardımcılar', () => {
  test('TC kimlik algoritması', () => {
    assert.ok(tc.gecerliMi('10000000146'));
    for (const t of ['10000000147', '00000000000', '1234567895', '1234567895a', '', null, 12345678950]) assert.ok(!tc.gecerliMi(t), String(t));
  });
  test('mesafe ve maskeleme', () => {
    assert.equal(mesafeMetre(39.9, 32.8, 39.9, 32.8), 0);
    assert.ok(Math.abs(mesafeMetre(39, 32, 40, 32) - 111195) < 10);
    assert.equal(maskeleIsim('Ayşe Yılmaz'), 'A*** Y*****');
    assert.equal(maskeleTc('12345678950'), '123******50');
  });
});

describe('kimlik', () => {
  test('giriş: doğru şifre', async () => {
    const r = await istek('/api/auth/giris', { method: 'POST', govde: { tcNo: '12345678950', sifre: SIFRE } });
    assert.equal(r.durum, 200);
    assert.equal(r.veri.kullanici.rol, 'VATANDAS');
    assert.equal(r.veri.kullanici.sifreHash, undefined);
  });
  test('giriş: yanlış şifre ve olmayan kullanıcı aynı yanıtı verir', async () => {
    const a = await istek('/api/auth/giris', { method: 'POST', govde: { tcNo: '12345678950', sifre: 'yanlis' } });
    const b = await istek('/api/auth/giris', { method: 'POST', govde: { tcNo: '99999999990', sifre: 'yanlis' } });
    assert.equal(a.durum, 401);
    assert.equal(b.durum, 401);
    assert.deepEqual(a.veri, b.veri);
  });
  test('kayıt: geçersiz TC, kısa şifre, boş ad', async () => {
    const gecerli = { tcNo: tc.uret('611111111'), ad: 'Ali', soyad: 'Can', sifre: SIFRE, aydinlatmaOkundu: true };
    for (const ek of [{ tcNo: '12345678951' }, { sifre: 'kisa' }, { ad: '   ' }, { aydinlatmaOkundu: false }, { aydinlatmaOkundu: undefined }]) {
      const r = await istek('/api/auth/kayit', { method: 'POST', govde: { ...gecerli, ...ek } });
      assert.equal(r.durum, 400, JSON.stringify(ek));
    }
  });
  test('kayıt: rol gövdeden yükseltilemez', async () => {
    const r = await istek('/api/auth/kayit', { method: 'POST', govde: { tcNo: tc.uret('622222222'), ad: 'Ali', soyad: 'Can', sifre: SIFRE, aydinlatmaOkundu: true, rol: 'ADMIN' } });
    assert.equal(r.veri.kullanici.rol, 'VATANDAS');
  });
  test('kayıt: aynı TC aynı anda iki kez gönderilirse biri 409 alır', async () => {
    const govde = { tcNo: tc.uret('633333333'), ad: 'Ali', soyad: 'Can', sifre: SIFRE, aydinlatmaOkundu: true };
    const r = await Promise.all([1, 2].map(() => istek('/api/auth/kayit', { method: 'POST', govde })));
    assert.deepEqual(r.map((x) => x.durum).sort(), [201, 409]);
  });
  test('token yok, bozuk veya silinmiş kullanıcıya ait', async () => {
    assert.equal((await istek('/api/auth/ben')).durum, 401);
    assert.equal((await istek('/api/auth/ben', { token: 'bozuk' })).durum, 401);
    const jwt = require('jsonwebtoken');
    const silinmis = jwt.sign({ sub: 2000000000, rol: 'VATANDAS' }, process.env.JWT_SECRET);
    assert.equal((await istek('/api/auth/ben', { token: silinmis })).durum, 401);
  });
});

describe('adres', () => {
  test('il → daire zinciri', async () => {
    let [ust] = (await istek('/api/adres/iller')).veri;
    for (const yol of ['iller/:/ilceler', 'ilceler/:/mahalleler', 'mahalleler/:/sokaklar', 'sokaklar/:/binalar', 'binalar/:/bolumler']) {
      const r = await istek(`/api/adres/${yol.replace(':', ust.id)}`);
      assert.equal(r.durum, 200);
      assert.ok(r.veri.length > 0, yol);
      [ust] = r.veri;
    }
    assert.match(ust.adresKodu, /^\d{10}$/);
  });
  test('harita uçları: mahalleler ve binaları', async () => {
    const { veri } = await istek('/api/adres/mahalleler');
    const m = veri.find((x) => x.ad === 'Alsancak');
    assert.equal(m.il, 'İzmir');
    assert.ok(Math.abs(m.enlem - 38.437) < 0.01);
    const binalar = (await istek(`/api/adres/mahalleler/${m.id}/binalar`)).veri;
    assert.equal(binalar.length, m.binaSayisi);
    assert.ok(binalar.every((b) => b.sokak && b.sokakId && b.enlem && b.boylam));
  });
  test('adres ekleme betiği tekrar çalışınca hiçbir şey eklemez', async () => {
    const { adresleriEkle } = require('../prisma/adres-ekle');
    const once = await prisma.bagimsizBolum.count();
    assert.deepEqual(await adresleriEkle(prisma), { sokak: 0, bina: 0, bolum: 0 });
    assert.equal(await prisma.bagimsizBolum.count(), once);
  });
  test('geçersiz id 400 döner', async () => {
    for (const id of ['abc', '-1', '0', '1.5', '99999999999']) {
      assert.equal((await istek(`/api/adres/iller/${id}/ilceler`)).durum, 400, id);
    }
  });
  test('konum denetimi: binanın üstü, sınırın içi ve dışı', async () => {
    const { adresKodu, bina } = bolumler[0];
    const sor = (m) => istek(`/api/adres/dogrula?adresKodu=${adresKodu}&enlem=${bina.enlem + m / 111195}&boylam=${bina.boylam}`);
    assert.equal((await sor(0)).veri.mesafeMetre, 0);
    assert.equal((await sor(149)).durum, 200);
    const uzak = await sor(152);
    assert.equal(uzak.durum, 422);
    assert.equal(uzak.veri.detay.izinVerilenMetre, 150);
  });
  test('enlem ve boylamdan yalnızca biri verilirse denetim atlanmaz, 400 döner', async () => {
    const { adresKodu } = bolumler[0];
    assert.equal((await istek(`/api/adres/dogrula?adresKodu=${adresKodu}&enlem=10`)).durum, 400);
    assert.equal((await basvur(await yeniVatandas(), { boylam: 10 })).durum, 400);
  });
  test('bozuk ve kayıtsız adres kodu', async () => {
    assert.equal((await istek('/api/adres/dogrula?adresKodu=123')).durum, 400);
    assert.equal((await istek('/api/adres/dogrula?adresKodu=9999999999')).durum, 422);
  });
});

describe('başvuru kuralları', () => {
  test('geçerli başvuru BEKLEMEDE başlar', async () => {
    const r = await basvur(await yeniVatandas());
    assert.equal(r.durum, 201);
    assert.equal(r.veri.durum, 'BEKLEMEDE');
    assert.equal(r.veri.gecmis.length, 1);
  });
  test('taşınma tarihi sınırları', async () => {
    for (const [t, beklenen] of [[gun(1), 400], [gun(-31), 400], [gun(-30), 201], ['16.12.2026', 400], ['', 400]]) {
      assert.equal((await basvur(await yeniVatandas(), { tasinmaTarihi: t })).durum, beklenen, t);
    }
  });
  test('takvimde olmayan tarih reddedilir', async () => {
    // Son 30 günün aralığına düşebilen ama var olmayan günler: "…-11-31", "…-12-00" gibi.
    const [yil, ay] = gun().split('-');
    const token = await yeniVatandas();
    for (const t of [`${yil}-${ay}-00`, `${gun(-30).slice(0, 7)}-32`, `${gun(-30).slice(0, 7)}-31x`]) {
      assert.equal((await basvur(token, { tasinmaTarihi: t })).durum, 400, t);
    }
    const { takvimGunuMu } = require('../src/utils/yardimci');
    assert.ok(takvimGunuMu('2028-02-29'));
    for (const t of ['2026-02-29', '2026-11-31', '2026-13-01', '2026-12-00']) assert.ok(!takvimGunuMu(t), t);
  });
  test('uzak konumla başvuru reddedilir', async () => {
    const { bina } = bolumler[0];
    assert.equal((await basvur(await yeniVatandas(), { enlem: bina.enlem + 0.01, boylam: bina.boylam })).durum, 422);
  });
  test('açık başvuru varken ikincisi 409', async () => {
    const token = await yeniVatandas();
    assert.equal((await basvur(token)).durum, 201);
    assert.equal((await basvur(token)).durum, 409);
  });
  test('aynı anda gönderilen başvurulardan yalnızca biri kabul edilir', async () => {
    const token = await yeniVatandas();
    const r = await Promise.all(Array.from({ length: 5 }, () => basvur(token)));
    assert.equal(r.filter((x) => x.durum === 201).length, 1);
    assert.equal(r.filter((x) => x.durum === 409).length, 4);
  });
  test('mevcut adrese yeniden başvurulamaz', async () => {
    const token = await yeniVatandas();
    await onayla(token, bolumler[1].adresKodu);
    assert.equal((await basvur(token, { adresKodu: bolumler[1].adresKodu })).durum, 422);
  });
  test('dolu daireye başvurulabilir; yönetici uyarı görür ve onaylayamaz', async () => {
    const ev = bolumler[6];
    const sahip = await yeniVatandas();
    await onayla(sahip, ev.adresKodu);
    const yeni = await yeniVatandas();
    const r = await basvur(yeni, { adresKodu: ev.adresKodu });
    assert.equal(r.durum, 201);
    assert.equal(r.veri.daire, undefined, 'vatandaş doluluğu görmemeli');

    // Daire listesinde doluluk kimseye verilmez.
    const yol = `/api/adres/binalar/${ev.binaId}/bolumler`;
    for (const token of [undefined, yeni]) {
      assert.ok((await istek(yol, { token })).veri.every((d) => d.dolu === undefined));
    }
    assert.equal((await istek(`/api/basvurular/${r.veri.takipNo}`, { token: yeni })).veri.daire, undefined);

    // Yönetici: listede, ayrıntıda ve incelemeye alırken uyarı
    const incele = await durumYap(r.veri.takipNo, 'INCELEMEDE');
    assert.equal(incele.durum, 200);
    assert.deepEqual(incele.veri.daire, { dolu: true, digerAcikBasvuru: 0, sakinYaniti: 'BEKLIYOR' });
    const { kayitlar: [k] } = (await istek(`/api/admin/basvurular?ara=${r.veri.takipNo}`, { token: admin })).veri;
    assert.equal(k.daire.dolu, true);
    assert.equal((await istek(`/api/basvurular/${r.veri.takipNo}`, { token: admin })).veri.daire.dolu, true);

    const onay = await durumYap(r.veri.takipNo, 'ONAYLANDI');
    assert.equal(onay.durum, 409);
    assert.match(onay.veri.hata, /kayıtlı başka biri/);
    assert.equal((await durumYap(r.veri.takipNo, 'REDDEDILDI', 'Daire dolu')).durum, 200);
  });
  test('dolu daire boşalınca bekleyen başvuru onaylanabilir', async () => {
    const [ev, baskaEv] = [bolumler[7], bolumler[8]];
    const sahip = await yeniVatandas();
    await onayla(sahip, ev.adresKodu);
    const yeni = await yeniVatandas();
    const { veri } = await basvur(yeni, { adresKodu: ev.adresKodu });
    await durumYap(veri.takipNo, 'INCELEMEDE');
    await onayla(sahip, baskaEv.adresKodu); // eski sakin taşındı
    const { kayitlar: [k] } = (await istek(`/api/admin/basvurular?ara=${veri.takipNo}`, { token: admin })).veri;
    assert.equal(k.daire.dolu, false);
    assert.equal((await durumYap(veri.takipNo, 'ONAYLANDI')).durum, 200);
  });
  test('aynı daireye birden çok başvuru alınır, yalnızca ilk onaylanan geçer', async () => {
    const { adresKodu } = bolumler[9];
    const kisiler = await Promise.all([1, 2, 3].map(yeniVatandas));
    const r = await Promise.all(kisiler.map((k) => basvur(k, { adresKodu })));
    assert.deepEqual(r.map((x) => x.durum), [201, 201, 201]);
    for (const x of r) await durumYap(x.veri.takipNo, 'INCELEMEDE');
    const { kayitlar } = (await istek(`/api/admin/basvurular?ara=${r[0].veri.takipNo}`, { token: admin })).veri;
    assert.deepEqual(kayitlar[0].daire, { dolu: false, digerAcikBasvuru: 2, sakinYaniti: null });

    const onaylar = await Promise.all(r.map((x) => durumYap(x.veri.takipNo, 'ONAYLANDI')));
    assert.deepEqual(onaylar.map((x) => x.durum).sort(), [200, 409, 409]);
    const kalan = r.find((_, i) => onaylar[i].durum === 409).veri.takipNo;
    assert.equal((await istek(`/api/basvurular/${kalan}`, { token: admin })).veri.daire.dolu, true);
  });
  test('kuraldan önce açılmış çakışan başvuruların yalnızca biri onaylanır', async () => {
    const [a, b] = [(await basvur(await yeniVatandas())).veri, (await basvur(await yeniVatandas())).veri];
    const hedef = await prisma.basvuru.findUnique({ where: { takipNo: a.takipNo } });
    await prisma.basvuru.update({ where: { takipNo: b.takipNo }, data: { yeniBolumId: hedef.yeniBolumId } });
    for (const x of [a, b]) await durumYap(x.takipNo, 'INCELEMEDE');
    const r = await Promise.all([a, b].map((x) => durumYap(x.takipNo, 'ONAYLANDI')));
    assert.deepEqual(r.map((x) => x.durum).sort(), [200, 409]);
    assert.equal(await prisma.kullanici.count({ where: { mevcutBolumId: hedef.yeniBolumId } }), 1);
  });
  test('başkasının başvurusu görülemez ve iptal edilemez', async () => {
    const { veri } = await basvur(await yeniVatandas());
    const baska = await yeniVatandas();
    assert.equal((await istek(`/api/basvurular/${veri.takipNo}`, { token: baska })).durum, 404);
    assert.equal((await istek(`/api/basvurular/${veri.takipNo}/iptal`, { method: 'POST', token: baska })).durum, 404);
    assert.equal((await istek(`/api/basvurular/${veri.takipNo}`, { token: admin })).durum, 200);
  });
  test('admin başvuru yapamaz, vatandaş admin uçlarına giremez', async () => {
    assert.equal((await basvur(admin)).durum, 403);
    const token = await yeniVatandas();
    const { veri } = await basvur(token);
    assert.equal((await istek('/api/admin/basvurular', { token })).durum, 403);
    assert.equal((await istek('/api/admin/istatistik', { token })).durum, 403);
    assert.equal((await durumYap(veri.takipNo, 'INCELEMEDE', undefined, token)).durum, 403);
  });
});

describe('durum geçişleri', () => {
  // Başvuruyu istenen duruma getirir.
  async function getir(durum) {
    const token = await yeniVatandas();
    const { veri } = await basvur(token);
    const no = veri.takipNo;
    if (['INCELEMEDE', 'ONAYLANDI'].includes(durum)) await durumYap(no, 'INCELEMEDE');
    if (durum === 'ONAYLANDI') await durumYap(no, 'ONAYLANDI');
    if (durum === 'REDDEDILDI') await durumYap(no, 'REDDEDILDI', 'Eksik bilgi');
    if (durum === 'IPTAL') await istek(`/api/basvurular/${no}/iptal`, { method: 'POST', token });
    return { no, token };
  }
  const IZINLI = { BEKLEMEDE: ['INCELEMEDE', 'REDDEDILDI', 'IPTAL'], INCELEMEDE: ['ONAYLANDI', 'REDDEDILDI'] };

  for (const ilk of ['BEKLEMEDE', 'INCELEMEDE', 'ONAYLANDI', 'REDDEDILDI', 'IPTAL']) {
    for (const son of ['INCELEMEDE', 'ONAYLANDI', 'REDDEDILDI', 'IPTAL']) {
      const izinli = !!IZINLI[ilk]?.includes(son);
      test(`${ilk} → ${son}: ${izinli ? 'izinli' : 'yasak'}`, async () => {
        const { no, token } = await getir(ilk);
        const r = son === 'IPTAL'
          ? await istek(`/api/basvurular/${no}/iptal`, { method: 'POST', token })
          : await durumYap(no, son, 'Gerekçe');
        assert.equal(r.durum, izinli ? 200 : 409);
        const simdi = (await istek(`/api/basvurular/${no}`, { token })).veri;
        assert.equal(simdi.durum, izinli ? son : ilk);
      });
    }
  }
  test('gerekçesiz veya boşluktan ibaret gerekçeyle red 400', async () => {
    const { no } = await getir('BEKLEMEDE');
    assert.equal((await durumYap(no, 'REDDEDILDI')).durum, 400);
    assert.equal((await durumYap(no, 'REDDEDILDI', '   ')).durum, 400);
  });
  test('aynı anda iki onay: tek belge üretilir', async () => {
    const { no } = await getir('INCELEMEDE');
    const r = await Promise.all([durumYap(no, 'ONAYLANDI'), durumYap(no, 'ONAYLANDI')]);
    assert.deepEqual(r.map((x) => x.durum).sort(), [200, 409]);
    assert.equal(await prisma.belge.count({ where: { basvuru: { takipNo: no } } }), 1);
  });
  test('sonuçlanan başvurudan sonra yenisi yapılabilir', async () => {
    const { token } = await getir('REDDEDILDI');
    assert.equal((await basvur(token)).durum, 201);
  });
});

describe('belge', () => {
  test('onay adresi günceller, PDF özeti tutar, yeni onay eski belgeyi geçersiz kılar', async () => {
    const token = await yeniVatandas();
    const ilk = await onayla(token, bolumler[2].adresKodu);
    assert.equal((await istek('/api/auth/ben', { token })).veri.mevcutAdres.adresKodu, bolumler[2].adresKodu);

    const pdf = await istek(`/api/belgeler/${ilk.belge.belgeNo}/pdf`, { token });
    assert.equal(pdf.veri.subarray(0, 5).toString(), '%PDF-');
    const d1 = (await istek(`/api/dogrula/${ilk.belge.belgeNo.toLowerCase()}`)).veri;
    assert.equal(d1.gecerli, true);
    assert.equal(d1.sha256, crypto.createHash('sha256').update(pdf.veri).digest('hex'));
    assert.equal(d1.kisi.adSoyad, 'D***** Ş****');
    assert.ok(!JSON.stringify(d1).includes('Deneme'));

    await onayla(token, bolumler[3].adresKodu);
    assert.equal((await istek(`/api/dogrula/${ilk.belge.belgeNo}`)).veri.gecerli, false);
  });
  test('belge tek sayfadır', async () => {
    const b = await onayla(await yeniVatandas(), bolumler[4].adresKodu);
    const { veri } = await istek(`/api/belgeler/${b.belge.belgeNo}/pdf`, { token: admin });
    assert.equal(veri.toString('latin1').match(/\/Type \/Page\b/g).length, 1);
  });
  test('başkasının PDF’i ve olmayan belge 404', async () => {
    const b = await onayla(await yeniVatandas(), bolumler[5].adresKodu);
    assert.equal((await istek(`/api/belgeler/${b.belge.belgeNo}/pdf`, { token: await yeniVatandas() })).durum, 404);
    assert.equal((await istek(`/api/belgeler/${b.belge.belgeNo}/pdf`)).durum, 401);
    assert.equal((await istek('/api/dogrula/YRL-2026-YOKYOKYO')).durum, 404);
  });
});

describe('admin listesi', () => {
  test('filtre, arama ve sayfalama', async () => {
    const { veri } = await basvur(await yeniVatandas());
    const ara = await istek(`/api/admin/basvurular?ara=${veri.takipNo.toLowerCase()}`, { token: admin });
    assert.equal(ara.veri.toplam, 1);
    const sayfa = await istek('/api/admin/basvurular?durum=BEKLEMEDE&boyut=2', { token: admin });
    assert.equal(sayfa.veri.kayitlar.length, 2);
    assert.ok(sayfa.veri.kayitlar.every((k) => k.durum === 'BEKLEMEDE'));
    for (const q of ['durum=YOK', 'sayfa=0', 'boyut=1000', 'sayfa=x', 'sayfa=999999999999']) {
      assert.equal((await istek(`/api/admin/basvurular?${q}`, { token: admin })).durum, 400, q);
    }
  });
});

describe('KVKK', () => {
  const sil = (token, sifre) => istek('/api/kvkk/hesap', { method: 'DELETE', token, govde: { sifre } });
  const talepAc = (token, tur = 'BILGI') => istek('/api/kvkk/talepler', { method: 'POST', token, govde: { tur, aciklama: 'Verilerimle ilgili talep' } });

  test('aydınlatma: eski kullanıcıdan istenir, okununca kaydedilir', async () => {
    const giris = () => istek('/api/auth/giris', { method: 'POST', govde: { tcNo: '23456789060', sifre: SIFRE } });
    const { veri } = await giris();
    assert.equal(veri.kullanici.aydinlatmaGerekli, true);
    await istek('/api/kvkk/aydinlatma', { method: 'POST', token: veri.token });
    assert.equal((await giris()).veri.kullanici.aydinlatmaGerekli, false);
  });
  test('admin listesi veriyi kısar; ayrıntı ve belge erişimi kişiye gösterilir', async () => {
    const token = await yeniVatandas();
    const b = await onayla(token, bolumler[siradaki++].adresKodu);
    const { kayitlar: [k] } = (await istek(`/api/admin/basvurular?ara=${b.takipNo}`, { token: admin })).veri;
    assert.match(k.basvuran.tcNo, /^\d{3}\*{6}\d{2}$/);
    assert.equal(k.gecmis, undefined);
    assert.equal(k.eskiAdres, undefined);

    await istek(`/api/basvurular/${b.takipNo}`, { token: admin });
    await istek(`/api/belgeler/${b.belge.belgeNo}/pdf`, { token: admin });
    await istek(`/api/basvurular/${b.takipNo}`, { token }); // kişinin kendi erişimi kaydedilmez
    const v = (await istek('/api/kvkk/verilerim', { token })).veri;
    assert.deepEqual(v.erisimKayitlari.map((e) => e.islem).sort(), ['BASVURU_GORUNTULEME', 'BELGE_GORUNTULEME']);
    assert.equal(v.basvurular.length, 1);
    assert.ok(v.aydinlatma.tarih);
    assert.ok(!/sifre/i.test(JSON.stringify(v)));
  });
  test('hesap silme: yanlış şifre ve açık başvuru engeller, sonra her şey silinir ve daire boşalır', async () => {
    const token = await yeniVatandas();
    const { adresKodu } = bolumler[siradaki++];
    const b = await onayla(token, adresKodu);
    await talepAc(token);
    await istek(`/api/basvurular/${b.takipNo}`, { token: admin });
    const kisi = await prisma.basvuru.findUnique({ where: { takipNo: b.takipNo } });
    assert.equal((await sil(token, 'yanlis')).durum, 403);

    const acik = (await basvur(token)).veri;
    assert.equal((await sil(token, SIFRE)).durum, 409);
    await istek(`/api/basvurular/${acik.takipNo}/iptal`, { method: 'POST', token });
    assert.equal((await sil(token, SIFRE)).durum, 204);

    const where = { kullaniciId: kisi.kullaniciId };
    const kalan = await Promise.all([prisma.kullanici.count({ where: { id: kisi.kullaniciId } }), prisma.basvuru.count({ where }),
      prisma.belge.count({ where }), prisma.erisimKaydi.count({ where }), prisma.veriTalebi.count({ where })]);
    assert.deepEqual(kalan, [0, 0, 0, 0, 0]);
    const imha = await prisma.imhaKaydi.findFirst({ orderBy: { id: 'desc' } });
    assert.deepEqual([imha.neden, imha.hesap, imha.basvuru, imha.belge], ['HESAP_SILME', 1, 2, 1]);
    assert.equal((await istek('/api/auth/ben', { token })).durum, 401);
    assert.equal((await istek(`/api/dogrula/${b.belge.belgeNo}`)).durum, 404);
    assert.equal((await basvur(await yeniVatandas(), { adresKodu })).durum, 201);
  });
  test('silinmiş hesabın tokenı ile talep açılamaz, admin kendini silemez', async () => {
    const token = await yeniVatandas();
    await sil(token, SIFRE);
    assert.equal((await talepAc(token)).durum, 401);
    assert.equal((await basvur(token)).durum, 401);
    assert.equal((await sil(admin, SIFRE)).durum, 403);
  });
  test('talep: yanıtlanır, düzeltme adı değiştirir, ikinci yanıt ve yetkisiz erişim engellenir', async () => {
    const token = await yeniVatandas();
    assert.equal((await istek('/api/kvkk/talepler', { method: 'POST', token, govde: { tur: 'YOK', aciklama: 'x' } })).durum, 400);
    const bilgi = (await talepAc(token)).veri;
    const duzeltme = (await talepAc(token, 'DUZELTME')).veri;
    assert.equal(Math.round((new Date(duzeltme.sonTarih) - new Date(duzeltme.olusturma)) / 864e5), 30);
    const yanitla = (id, govde, t = admin) => istek(`/api/kvkk/admin/talepler/${id}`, { method: 'PATCH', token: t, govde });
    const ad = { ad: 'Yeni', soyad: 'İsim' };
    assert.equal((await yanitla(bilgi.id, { yanit: 'x' }, token)).durum, 403);
    assert.equal((await istek('/api/kvkk/admin/talepler', { token })).durum, 403);
    assert.equal((await yanitla(bilgi.id, { yanit: 'x', duzeltme: ad })).durum, 400);
    assert.equal((await yanitla(duzeltme.id, { yanit: 'Düzeltildi.', duzeltme: ad })).durum, 200);
    assert.equal((await yanitla(duzeltme.id, { yanit: 'Tekrar' })).durum, 409);
    assert.equal((await yanitla(999999999, { yanit: 'x' })).durum, 404);
    const v = (await istek('/api/kvkk/verilerim', { token })).veri;
    assert.equal(v.kimlik.ad, 'Yeni');
    assert.equal(v.talepler.find((t) => t.id === duzeltme.id).durum, 'YANITLANDI');
    assert.equal(v.talepler.find((t) => t.id === bilgi.id).durum, 'ACIK');
    assert.equal((await istek('/api/kvkk/admin/talepler', { token: admin })).veri[0].durum, 'ACIK');
  });
  test('saklama süresi dolan kayıtlar silinir, dolmayanlar ve onaylılar kalır', async () => {
    const { suresiDolanlariImhaEt } = require('../src/services/kvkkServisi');
    const ac = async () => (await basvur(await yeniVatandas())).veri.takipNo;
    const [eski, yeni, acik] = [await ac(), await ac(), await ac()];
    await durumYap(eski, 'REDDEDILDI', 'x');
    await durumYap(yeni, 'REDDEDILDI', 'x');
    const onayli = (await onayla(await yeniVatandas(), bolumler[siradaki++].adresKodu)).takipNo;
    const eskiTarih = new Date(Date.now() - 731 * 864e5);
    await prisma.basvuru.updateMany({ where: { takipNo: { in: [eski, acik, onayli] } }, data: { guncelleme: eskiTarih } });
    assert.equal((await suresiDolanlariImhaEt()).basvuru, 1);
    const kalan = await prisma.basvuru.findMany({ where: { takipNo: { in: [eski, yeni, acik, onayli] } } });
    assert.deepEqual(kalan.map((k) => k.takipNo).sort(), [yeni, acik, onayli].sort());
  });
  test('art arda hatalı şifre geçici olarak engellenir', async () => {
    const dene = (sifre) => istek('/api/auth/giris', { method: 'POST', govde: { tcNo: '34567890170', sifre } });
    for (let i = 0; i < 5; i++) assert.equal((await dene('yanlis')).durum, 401);
    assert.equal((await dene(SIFRE)).durum, 429);
  });
  test('güvenlik başlıkları', async () => {
    const { headers } = await istek('/api/saglik');
    assert.equal(headers.get('cache-control'), 'no-store');
    assert.equal(headers.get('access-control-allow-origin'), null);
    assert.match(headers.get('content-security-policy'), /frame-ancestors 'none'/);
  });
});

describe('mevcut sakin onayı', () => {
  // Sahibi oturan bir daireye yeni kişi başvurur ve başvuru incelemeye alınır.
  async function doluDaireBasvurusu() {
    const ev = bolumler[siradaki++];
    const sakin = await yeniVatandas();
    await onayla(sakin, ev.adresKodu);
    const yeni = await yeniVatandas();
    const { veri } = await basvur(yeni, { adresKodu: ev.adresKodu });
    await durumYap(veri.takipNo, 'INCELEMEDE');
    const sorular = (await istek('/api/sakin-sorulari', { token: sakin })).veri;
    return { ev, sakin, yeni, takipNo: veri.takipNo, sorular };
  }
  const yanitla = (token, id, tasindi) => istek(`/api/sakin-sorulari/${id}/yanit`, { method: 'POST', token, govde: { tasindi } });

  test('incelemeye alınınca sakine soru ve bildirim gider; başvuranın kimliği gösterilmez', async () => {
    const { sakin, yeni, sorular } = await doluDaireBasvurusu();
    assert.equal(sorular.length, 1);
    assert.deepEqual(Object.keys(sorular[0]).sort(), ['adres', 'id', 'olusturma']);
    const b = (await istek('/api/bildirimler', { token: sakin })).veri;
    assert.match(b.kayitlar[0].metin, /hâlâ oturuyor musunuz/);
    assert.deepEqual((await istek('/api/sakin-sorulari', { token: yeni })).veri, []);
    assert.equal((await yanitla(yeni, sorular[0].id, true)).durum, 404, 'başkasının sorusu yanıtlanamaz');
    assert.equal((await istek('/api/sakin-sorulari', { token: admin })).durum, 403);
  });
  test('"taşındım" yanıtı adresi boşaltır, belgeyi geçersiz yapar ve onaya izin verir', async () => {
    const { sakin, takipNo, sorular } = await doluDaireBasvurusu();
    const r = await yanitla(sakin, sorular[0].id, true);
    assert.deepEqual(r.veri, { durum: 'TASINDI' });
    assert.equal((await yanitla(sakin, sorular[0].id, false)).durum, 409, 'ikinci yanıt');
    assert.equal((await istek('/api/auth/ben', { token: sakin })).veri.mevcutAdres, null);
    const eskiBelge = (await istek('/api/basvurular/benim', { token: sakin })).veri[0].belge;
    assert.equal(eskiBelge.gecerli, false);
    const d = (await istek(`/api/basvurular/${takipNo}`, { token: admin })).veri.daire;
    assert.deepEqual(d, { dolu: false, digerAcikBasvuru: 0, sakinYaniti: 'TASINDI' });
    assert.equal((await durumYap(takipNo, 'ONAYLANDI')).durum, 200);
  });
  test('itiraz edilirse yönetici görür ve onaylayamaz; red sonrası soru kapanır', async () => {
    const { sakin, takipNo, sorular } = await doluDaireBasvurusu();
    assert.deepEqual((await yanitla(sakin, sorular[0].id, false)).veri, { durum: 'ITIRAZ' });
    const d = (await istek(`/api/basvurular/${takipNo}`, { token: admin })).veri.daire;
    assert.deepEqual(d, { dolu: true, digerAcikBasvuru: 0, sakinYaniti: 'ITIRAZ' });
    assert.equal((await durumYap(takipNo, 'ONAYLANDI')).durum, 409);

    const ikinci = await doluDaireBasvurusu();
    await durumYap(ikinci.takipNo, 'REDDEDILDI', 'Daire dolu');
    assert.deepEqual((await istek('/api/sakin-sorulari', { token: ikinci.sakin })).veri, []);
    assert.equal((await yanitla(ikinci.sakin, ikinci.sorular[0].id, true)).durum, 409);
  });
  test('sakin bu arada başka adrese taşındıysa soru kapanır, yöneticiye bayat yanıt gösterilmez', async () => {
    const { sakin, takipNo, sorular } = await doluDaireBasvurusu();
    await onayla(sakin, bolumler[siradaki++].adresKodu);
    assert.deepEqual((await istek('/api/sakin-sorulari', { token: sakin })).veri, []);
    assert.equal((await yanitla(sakin, sorular[0].id, true)).durum, 409);
    assert.notEqual((await istek('/api/auth/ben', { token: sakin })).veri.mevcutAdres, null);
    const d = (await istek(`/api/basvurular/${takipNo}`, { token: admin })).veri.daire;
    assert.deepEqual(d, { dolu: false, digerAcikBasvuru: 0, sakinYaniti: null });
  });
  test('eski sakin taşındıktan sonra daireye başkası yerleşirse "taşındı" yanıtı gösterilmez', async () => {
    const { ev, sakin, takipNo: a, sorular } = await doluDaireBasvurusu();
    const b = (await basvur(await yeniVatandas(), { adresKodu: ev.adresKodu })).veri.takipNo;
    await durumYap(b, 'INCELEMEDE');
    await yanitla(sakin, sorular[0].id, true);
    assert.equal((await istek(`/api/basvurular/${b}`, { token: admin })).veri.daire.sakinYaniti, 'TASINDI');
    assert.equal((await durumYap(a, 'ONAYLANDI')).durum, 200);
    const d = (await istek(`/api/basvurular/${b}`, { token: admin })).veri.daire;
    assert.deepEqual([d.dolu, d.sakinYaniti], [true, null]);
  });
  test('aynı daireye iki başvuru incelemeye alınınca sakine tek bildirim gider', async () => {
    const { ev, sakin } = await doluDaireBasvurusu();
    const b = (await basvur(await yeniVatandas(), { adresKodu: ev.adresKodu })).veri.takipNo;
    await durumYap(b, 'INCELEMEDE');
    const bildirimler = (await istek('/api/bildirimler', { token: sakin })).veri.kayitlar;
    assert.equal(bildirimler.filter((x) => /hâlâ oturuyor/.test(x.metin)).length, 1);
    assert.equal((await istek('/api/sakin-sorulari', { token: sakin })).veri.length, 1);
  });
  test('başvuranın hesabı silinse de sakinin yanıtı sakinin verisinde kalır', async () => {
    const ev = bolumler[siradaki++];
    const sakin = await yeniVatandas();
    await onayla(sakin, ev.adresKodu);
    const yeni = await yeniVatandas();
    const { veri } = await basvur(yeni, { adresKodu: ev.adresKodu });
    await durumYap(veri.takipNo, 'INCELEMEDE');
    const [soru] = (await istek('/api/sakin-sorulari', { token: sakin })).veri;
    await yanitla(sakin, soru.id, false);
    await durumYap(veri.takipNo, 'REDDEDILDI', 'Daire dolu');
    assert.equal((await istek('/api/kvkk/hesap', { method: 'DELETE', token: yeni, govde: { sifre: SIFRE } })).durum, 204);
    const v = (await istek('/api/kvkk/verilerim', { token: sakin })).veri;
    assert.deepEqual(v.sakinSorulari.map((x) => x.durum), ['ITIRAZ']);
    const imha = await prisma.imhaKaydi.findFirst({ orderBy: { id: 'desc' } });
    assert.ok(imha.bildirim >= 2, 'başvuranın bildirimleri imha kaydında sayılır');
  });
});

describe('bildirimler', () => {
  test('durum değişince başvurana bildirim gider, okundu yapılabilir', async () => {
    const token = await yeniVatandas();
    const { veri } = await basvur(token);
    assert.equal((await istek('/api/bildirimler', { token })).veri.okunmamis, 0, 'kendi işlemi bildirim üretmez');
    await durumYap(veri.takipNo, 'INCELEMEDE');
    await durumYap(veri.takipNo, 'REDDEDILDI', 'Eksik bilgi');
    const b = (await istek('/api/bildirimler', { token })).veri;
    assert.equal(b.okunmamis, 2);
    assert.match(b.kayitlar[0].metin, /reddedildi/);
    assert.equal(b.kayitlar[0].baglanti, `tracking.html?no=${veri.takipNo}`);
    assert.equal((await istek('/api/bildirimler/okundu', { method: 'POST', token })).durum, 204);
    assert.equal((await istek('/api/bildirimler', { token })).veri.okunmamis, 0);
    assert.equal((await istek('/api/bildirimler')).durum, 401);
  });
  test('KVKK talebi yanıtlanınca bildirim gider', async () => {
    const token = await yeniVatandas();
    const t = (await istek('/api/kvkk/talepler', { method: 'POST', token, govde: { tur: 'BILGI', aciklama: 'Verilerimle ilgili talep' } })).veri;
    await istek(`/api/kvkk/admin/talepler/${t.id}`, { method: 'PATCH', token: admin, govde: { yanit: 'Yanıtlandı.' } });
    assert.equal((await istek('/api/bildirimler', { token })).veri.kayitlar[0].baglanti, 'verilerim.html');
  });
});

describe('ek belgeler', () => {
  const PDF = Buffer.from('%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF');
  const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(20)]);
  async function yukle(token, takipNo, icerik, { tur = 'KIRA_SOZLESMESI', ad = 'sözleşme.pdf' } = {}) {
    const q = new URLSearchParams({ tur, ad });
    const y = await fetch(`${kok}/api/basvurular/${takipNo}/ekler?${q}`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/octet-stream' },
      body: icerik,
    });
    return { durum: y.status, veri: await y.json().catch(() => null) };
  }

  test('yüklenir, sahibi ve yönetici indirir, başkası indiremez; yönetici erişimi kaydedilir', async () => {
    const token = await yeniVatandas();
    const { veri: b } = await basvur(token);
    const r = await yukle(token, b.takipNo, PDF, { ad: '../../etc/gizli.exe' });
    assert.equal(r.durum, 201);
    assert.deepEqual([r.veri.dosyaAdi, r.veri.mimeTuru, r.veri.boyut], ['gizli.pdf', 'application/pdf', PDF.length]);
    const yol = `/api/basvurular/${b.takipNo}/ekler/${r.veri.id}`;
    const indir = await istek(yol, { token });
    assert.equal(indir.durum, 200);
    assert.ok(indir.veri.equals(PDF));
    assert.match(indir.headers.get('content-security-policy'), /sandbox/);
    assert.equal((await istek(yol, { token: await yeniVatandas() })).durum, 404);
    assert.equal((await istek(yol, { token: admin })).durum, 200);
    const v = (await istek('/api/kvkk/verilerim', { token })).veri;
    assert.ok(v.erisimKayitlari.some((e) => e.islem === 'EK_BELGE_GORUNTULEME'));
    assert.equal(v.basvurular[0].ekBelgeler[0].dosyaAdi, 'gizli.pdf');
    assert.equal((await istek(`/api/basvurular/${b.takipNo}`, { token })).veri.ekler.length, 1);
    const { kayitlar: [k] } = (await istek(`/api/admin/basvurular?ara=${b.takipNo}`, { token: admin })).veri;
    assert.deepEqual([k.ekSayisi, k.ekler], [1, undefined]);
  });
  test('tür, boyut ve adet sınırları', async () => {
    const token = await yeniVatandas();
    const { veri: b } = await basvur(token);
    assert.equal((await yukle(token, b.takipNo, Buffer.from('<script>alert(1)</script>'))).durum, 415);
    assert.equal((await yukle(token, b.takipNo, Buffer.alloc(0))).durum, 400);
    assert.equal((await yukle(token, b.takipNo, PDF, { tur: 'YOK' })).durum, 400);
    assert.equal((await yukle(token, b.takipNo, Buffer.concat([PDF, Buffer.alloc(5 * 1024 * 1024)]))).durum, 413);
    const r = await Promise.all(Array.from({ length: 7 }, () => yukle(token, b.takipNo, PNG, { tur: 'FATURA', ad: 'fatura.png' })));
    assert.deepEqual(r.map((x) => x.durum).sort(), [201, 201, 201, 201, 201, 409, 409]);
    assert.equal(await prisma.ekBelge.count({ where: { basvuru: { takipNo: b.takipNo } } }), 5);
  });
  test('başkası yükleyemez ve silemez; sahibi siler; sonuçlanınca değiştirilemez', async () => {
    const token = await yeniVatandas();
    const { veri: b } = await basvur(token);
    const baska = await yeniVatandas();
    assert.equal((await yukle(baska, b.takipNo, PDF)).durum, 404);
    assert.equal((await yukle(admin, b.takipNo, PDF)).durum, 403);
    const ek = (await yukle(token, b.takipNo, PDF)).veri;
    const yol = `/api/basvurular/${b.takipNo}/ekler/${ek.id}`;
    assert.equal((await istek(yol, { method: 'DELETE', token: baska })).durum, 404);
    assert.equal((await istek(yol, { method: 'DELETE', token })).durum, 204);
    const ek2 = (await yukle(token, b.takipNo, PDF)).veri;
    await istek(`/api/basvurular/${b.takipNo}/iptal`, { method: 'POST', token });
    assert.equal((await yukle(token, b.takipNo, PDF)).durum, 409);
    assert.equal((await istek(`/api/basvurular/${b.takipNo}/ekler/${ek2.id}`, { method: 'DELETE', token })).durum, 409);
  });
  test('yönetici belge ister: vatandaş görür ve bildirim alır', async () => {
    const token = await yeniVatandas();
    const { veri: b } = await basvur(token);
    const iste = (govde, t = admin) => istek(`/api/admin/basvurular/${b.takipNo}/belge-iste`, { method: 'POST', token: t, govde });
    assert.equal((await iste({ aciklama: 'x' })).durum, 400);
    assert.equal((await iste({ aciklama: 'Kira sözleşmenizi yükleyin.' }, token)).durum, 403);
    assert.equal((await iste({ aciklama: 'Kira sözleşmenizi yükleyin.' })).durum, 200);
    const v = (await istek(`/api/basvurular/${b.takipNo}`, { token })).veri;
    assert.equal(v.belgeIstegi.metin, 'Kira sözleşmenizi yükleyin.');
    assert.match((await istek('/api/bildirimler', { token })).veri.kayitlar[0].metin, /ek belge istendi/);
    await durumYap(b.takipNo, 'REDDEDILDI', 'Belge yok');
    assert.equal((await iste({ aciklama: 'Tapu fotokopisi' })).durum, 409);
  });
  test('saklama: sonuçlanan başvurunun ek belgesi 90 gün, bildirim 180 gün sonra silinir', async () => {
    const { suresiDolanlariImhaEt } = require('../src/services/kvkkServisi');
    const token = await yeniVatandas();
    const { veri: b } = await basvur(token);
    await yukle(token, b.takipNo, PDF);
    const acik = (await basvur(await yeniVatandas())).veri;
    await durumYap(b.takipNo, 'REDDEDILDI', 'Eksik');
    const eski = new Date(Date.now() - 91 * 864e5);
    await prisma.basvuru.updateMany({ where: { takipNo: { in: [b.takipNo, acik.takipNo] } }, data: { guncelleme: eski } });
    const kisi = await prisma.basvuru.findUnique({ where: { takipNo: b.takipNo } });
    await prisma.bildirim.updateMany({ where: { kullaniciId: kisi.kullaniciId }, data: { olusturma: new Date(Date.now() - 181 * 864e5) } });
    const sonuc = await suresiDolanlariImhaEt();
    assert.ok(sonuc.ekBelge >= 1 && sonuc.bildirim >= 1);
    assert.equal(await prisma.ekBelge.count({ where: { basvuru: { takipNo: b.takipNo } } }), 0);
    assert.equal(await prisma.basvuru.count({ where: { takipNo: b.takipNo } }), 1, 'başvurunun kendisi kalır');
    assert.equal(await prisma.bildirim.count({ where: { kullaniciId: kisi.kullaniciId } }), 0);
  });
});

describe('gizlilik ve tutarlılık', () => {
  test('yönetici işlem yanıtları maskeli; tam veri yalnızca kayıtlı ayrıntıdan', async () => {
    const token = await yeniVatandas();
    const { veri: b } = await basvur(token);
    for (const r of [await durumYap(b.takipNo, 'INCELEMEDE'),
      await istek(`/api/admin/basvurular/${b.takipNo}/belge-iste`, { method: 'POST', token: admin, govde: { aciklama: 'Kira sözleşmesi' } })]) {
      assert.equal(r.durum, 200);
      assert.match(r.veri.basvuran.tcNo, /^\d{3}\*{6}\d{2}$/);
      assert.deepEqual([r.veri.gecmis, r.veri.eskiAdres, r.veri.ekler, r.veri.basvuran.id], [undefined, undefined, undefined, undefined]);
    }
    assert.equal((await istek('/api/kvkk/verilerim', { token })).veri.erisimKayitlari.length, 0);
  });
  test('T.C. ile arama yalnızca tam eşleşmeyle çalışır ve erişim kaydına yazılır', async () => {
    const tcNo = tc.uret(String(500000000 + ++sayac));
    const token = (await istek('/api/auth/kayit', { method: 'POST', govde: { tcNo, ad: 'Arama', soyad: 'Deneme', sifre: SIFRE, aydinlatmaOkundu: true } })).veri.token;
    await basvur(token);
    const ara = (q) => istek(`/api/admin/basvurular?ara=${q}`, { token: admin });
    assert.equal((await ara(tcNo.slice(0, 9))).veri.toplam, 0, 'kısmi T.C. eşleşmez');
    assert.equal((await istek('/api/kvkk/verilerim', { token })).veri.erisimKayitlari.length, 0);
    assert.equal((await ara(tcNo)).veri.toplam, 1);
    assert.deepEqual((await istek('/api/kvkk/verilerim', { token })).veri.erisimKayitlari.map((e) => e.islem), ['TC_ILE_ARAMA']);
  });
  test('iptal ile aynı anda gelen belge yüklemesi sonuçlanmış başvuruya eklenmez', async () => {
    const PDF = Buffer.from('%PDF-1.4\n%%EOF');
    for (let i = 0; i < 3; i++) {
      const token = await yeniVatandas();
      const { veri: b } = await basvur(token);
      const yukle = () => fetch(`${kok}/api/basvurular/${b.takipNo}/ekler?tur=DIGER&ad=a.pdf`, {
        method: 'POST', headers: { Authorization: `Bearer ${token}` }, body: PDF });
      await Promise.all([yukle(), istek(`/api/basvurular/${b.takipNo}/iptal`, { method: 'POST', token }), yukle()]);
      const ekler = await prisma.ekBelge.findMany({ where: { basvuru: { takipNo: b.takipNo } }, include: { basvuru: true } });
      const iptal = await prisma.basvuruGecmisi.findFirst({ where: { basvuru: { takipNo: b.takipNo }, yeniDurum: 'IPTAL' } });
      assert.ok(ekler.every((e) => e.olusturma <= iptal.tarih), 'iptalden sonra eklenen belge olmamalı');
    }
  });
  test('vatandaş işlemi yapan personelin adını görmez, yönetici görür', async () => {
    const token = await yeniVatandas();
    const { veri: b } = await basvur(token);
    await durumYap(b.takipNo, 'INCELEMEDE');
    const vat = (await istek(`/api/basvurular/${b.takipNo}`, { token })).veri.gecmis.at(-1).degistiren;
    const yon = (await istek(`/api/basvurular/${b.takipNo}`, { token: admin })).veri.gecmis.at(-1).degistiren;
    assert.deepEqual(vat, { ad: 'Yetkili personel', rol: 'ADMIN' });
    assert.equal(yon.ad, 'Sistem Yöneticisi');
  });
  test('belge isteği, sonradan belge yüklenince karşılandı görünür', async () => {
    const token = await yeniVatandas();
    const { veri: b } = await basvur(token);
    await istek(`/api/admin/basvurular/${b.takipNo}/belge-iste`, { method: 'POST', token: admin, govde: { aciklama: 'Fatura yükleyin.' } });
    assert.equal((await istek(`/api/basvurular/${b.takipNo}`, { token })).veri.belgeIstegi.karsilandi, false);
    await fetch(`${kok}/api/basvurular/${b.takipNo}/ekler?tur=FATURA&ad=f.pdf`, { method: 'POST', headers: { Authorization: `Bearer ${token}` }, body: Buffer.from('%PDF-1.4') });
    assert.equal((await istek(`/api/basvurular/${b.takipNo}`, { token })).veri.belgeIstegi.karsilandi, true);
    const { kayitlar: [k] } = (await istek(`/api/admin/basvurular?ara=${b.takipNo}`, { token: admin })).veri;
    assert.equal(k.belgeIstegi.karsilandi, true);
  });
  test('Türkçe hata mesajları: geçersiz geçiş ve kısa ad', async () => {
    const token = await yeniVatandas();
    const { veri: b } = await basvur(token);
    await durumYap(b.takipNo, 'INCELEMEDE');
    const r = await istek(`/api/basvurular/${b.takipNo}/iptal`, { method: 'POST', token });
    assert.equal(r.veri.hata, 'incelemedeki başvuru iptal edilemez. Sayfayı yenileyin.');
    const k = await istek('/api/auth/kayit', { method: 'POST', govde: { tcNo: tc.uret('644444444'), ad: 'A', soyad: 'Can', sifre: SIFRE, aydinlatmaOkundu: true } });
    assert.equal(k.veri.detay[0].mesaj, 'Ad en az 2 karakter olmalı.');
  });
});

describe('beklenmeyen girdiler 500 üretmez', () => {
  test('bozuk JSON, çok büyük gövde, bozuk URL kodlaması', async () => {
    assert.equal((await istek('/api/auth/giris', { method: 'POST', ham: '{bozuk' })).durum, 400);
    assert.equal((await istek('/api/auth/giris', { method: 'POST', govde: { tcNo: 'x'.repeat(200000), sifre: 'x' } })).durum, 413);
    assert.equal((await istek('/api/dogrula/%E0%A4%A')).durum, 400);
  });
  test('NUL karakteri', async () => {
    assert.equal((await istek('/api/auth/giris', { method: 'POST', govde: { tcNo: 'a\u0000', sifre: 'x' } })).durum, 400);
    assert.equal((await istek('/api/dogrula/a%00')).durum, 400);
    assert.equal((await istek('/api/admin/basvurular?ara=%00', { token: admin })).durum, 400);
  });
  test('gövdesiz istek ve olmayan uç', async () => {
    assert.equal((await istek('/api/auth/giris', { method: 'POST' })).durum, 400);
    assert.equal((await istek('/api/yok')).durum, 404);
  });
});

describe('statik dosyalar', () => {
  test('sayfalar açılır, kaynak kod ve gizli dosyalar açılmaz', async () => {
    for (const y of ['/', '/login.html', '/kvkk.html', '/verilerim.html', '/talepler.html', '/css/style.css', '/js/api.js']) assert.equal((await istek(y)).durum, 200, y);
    for (const y of ['/backend/src/app.js', '/%62ackend/src/app.js', '/Backend/package.json', '//backend/src/app.js',
      '/js/..%2fbackend/src/app.js', '/%62ackend/.env', '/.git/config', '/README.md']) {
      assert.equal((await istek(y)).durum, 404, y);
    }
  });
});
