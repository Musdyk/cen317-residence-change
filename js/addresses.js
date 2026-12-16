// Adres seçimi: il → ilçe → mahalle → sokak → bina → daire listeleri ile harita birlikte çalışır.
// Haritadan mahalle veya bina seçmek listeleri doldurur, listeden seçmek haritayı taşır.
//
// const secici = adresSecici({ onDegisim, onBilgi });
// secici.secim()                        → { adresKodu, enlem, boylam } | null (daire seçilmeden null)
// secici.sonuc({ uygun, sinirMetre })   → konum denetiminin sonucunu haritada gösterir
// secici.goruntuyuAc()                  → OpenStreetMap görüntülerini yükler (kullanıcı izin verdiyse çağrılır)
// secici.enYakinBinayiSec()             → iğnenin bulunduğu yere en yakın binayı seçer

const RENK_UYGUN = '#166534';
const RENK_UZAK = '#a41818';
const EN_YAKIN_SINIRI_M = 1000; // tıklanan noktaya bundan uzak binalar otomatik seçilmez

function adresSecici({ onDegisim = () => {}, onBilgi = () => {} } = {}) {
  const el = (id) => document.getElementById(id);
  const SEVIYE = { il: 0, ilce: 1, mahalle: 2, sokak: 3, bina: 4, bolum: 5 };
  const seviyeler = [
    { id: 'il', yol: () => '/adres/iller', ad: (x) => x.ad },
    { id: 'ilce', yol: (u) => `/adres/iller/${u}/ilceler`, ad: (x) => x.ad },
    { id: 'mahalle', yol: (u) => `/adres/ilceler/${u}/mahalleler`, ad: (x) => x.ad },
    { id: 'sokak', yol: (u) => `/adres/mahalleler/${u}/sokaklar`, ad: (x) => x.ad },
    { id: 'bina', yol: (u) => `/adres/sokaklar/${u}/binalar`, ad: (x) => `No: ${x.binaNo}` },
    { id: 'bolum', yol: (u) => `/adres/binalar/${u}/bolumler`, ad: (x) => (/^\d/.test(x.daireNo) ? `Daire ${x.daireNo}` : x.daireNo) + (x.dolu ? ' (dolu)' : '') },
  ];
  const secili = (id) => Number(el(id).value) || null;

  let mahalleler = []; // haritadaki tüm mahalleler
  let binalar = [];    // seçili mahallenin binaları
  let bolumler = [];   // seçili binanın daireleri
  let islemNo = 0;     // hızlı art arda seçimlerde eski yanıtları yok saymak için

  // ---------- Harita ----------
  const harita = L.map('harita', { maxZoom: 19 }).setView([39, 35], 5);
  let karoHatasi = false;
  const goruntu = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 19,
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
  }).on('tileerror', () => {
    if (!karoHatasi) onBilgi('Harita görüntüsü yüklenemedi. Adresi listelerden seçerek devam edebilirsiniz.');
    karoHatasi = true;
  });
  L.control.scale({ imperial: false }).addTo(harita);

  const ilKatmani = L.layerGroup();
  const mahalleKatmani = L.layerGroup();
  const binaKatmani = L.layerGroup().addTo(harita);
  let igne = null;  // vatandaşın işaretlediği konum
  let daire = null; // izin verilen en büyük mesafe
  let cizgi = null; // iğne ile bina arası

  const sinirlar = (noktalar) => L.latLngBounds(noktalar.map((n) => [n.enlem, n.boylam]));
  const seciliBina = () => binalar.find((b) => b.id === secili('bina'));

  function etiketliIsaret({ enlem, boylam }, sinif, yazi, aciklama, tikla) {
    const genislik = Math.max(28, yazi.length * 7.5 + 16);
    return L.marker([enlem, boylam], {
      icon: L.divIcon({ className: `im ${sinif}`, html: kacis(yazi), iconSize: [genislik, 26] }),
      title: aciklama,
      alt: aciklama,
    }).on('click', tikla);
  }

  // Uzaktan bakınca iller, yaklaşınca mahalleler görünür.
  function katmanlariAyarla() {
    const yakin = harita.getZoom() >= 10;
    harita.removeLayer(yakin ? ilKatmani : mahalleKatmani);
    harita.addLayer(yakin ? mahalleKatmani : ilKatmani);
  }
  harita.on('zoomend', katmanlariAyarla);

  function illeriCiz() {
    for (const ilId of new Set(mahalleler.map((m) => m.ilId))) {
      const grup = mahalleler.filter((m) => m.ilId === ilId);
      const orta = sinirlar(grup).getCenter();
      etiketliIsaret({ enlem: orta.lat, boylam: orta.lng }, 'il', grup[0].il, `${grup[0].il} iline yaklaş`,
        () => calistir(() => sec('il', ilId))).addTo(ilKatmani);
    }
  }

  function mahalleleriCiz() {
    mahalleKatmani.clearLayers();
    for (const m of mahalleler) {
      if (m.id === secili('mahalle')) continue; // seçili mahallenin binaları zaten çiziliyor
      etiketliIsaret(m, 'mahalle', m.ad, `${m.ad} Mahallesi, ${m.ilce}/${m.il}`, () => calistir(() => mahalleSec(m)))
        .addTo(mahalleKatmani);
    }
  }

  function binalariCiz() {
    binaKatmani.clearLayers();
    for (const b of binalar) {
      const buBina = b.id === secili('bina');
      const sinif = buBina ? 'secili' : b.sokakId === secili('sokak') ? 'sokakta' : '';
      etiketliIsaret(b, `bina ${sinif}`, b.binaNo, `${b.sokak} No: ${b.binaNo}${buBina ? ' (seçili bina)' : ''}`,
        () => calistir(() => binaSec(b))).addTo(binaKatmani);
    }
  }

  function igneKoy(enlem, boylam) {
    if (igne) igne.setLatLng([enlem, boylam]);
    else {
      igne = L.marker([enlem, boylam], {
        draggable: true,
        autoPan: true,
        zIndexOffset: 1000,
        title: 'Konumunuz (sürükleyebilirsiniz)',
        alt: 'İşaretlediğiniz konum',
        icon: L.divIcon({
          className: 'igne',
          iconSize: [30, 42],
          iconAnchor: [15, 41],
          html: `<svg width="30" height="42" viewBox="0 0 30 42"><path d="M15 1C7 1 1 7 1 15c0 10 14 26 14 26s14-16 14-26C29 7 23 1 15 1z"
            fill="#9f1239" stroke="#fff" stroke-width="2"/><circle cx="15" cy="15" r="5" fill="#fff"/></svg>`,
        }),
      }).on('drag', cizgiyiCiz).on('dragend', onDegisim).addTo(harita);
    }
    cizgiyiCiz();
  }

  function igneKaldir() {
    for (const katman of [igne, daire, cizgi]) katman?.remove();
    igne = daire = cizgi = null;
  }

  function cizgiyiCiz() {
    const b = seciliBina();
    const uclar = [[b.enlem, b.boylam], igne.getLatLng()];
    if (cizgi) cizgi.setLatLngs(uclar);
    else cizgi = L.polyline(uclar, { color: RENK_UYGUN, weight: 3, dashArray: '6 6', interactive: false }).addTo(harita);
  }

  // Boş bir noktaya tıklama: bina seçiliyse iğneyi taşır, değilse en yakın binayı seçer.
  harita.on('click', ({ latlng }) => {
    if (seciliBina()) {
      igneKoy(latlng.lat, latlng.lng);
      onDegisim();
    } else if (binalar.length) {
      calistir(() => enYakiniSec(latlng));
    } else {
      onBilgi('Önce haritadaki bir mahalleye tıklayın veya listeden il, ilçe ve mahalle seçin.');
    }
  });

  async function enYakiniSec(nokta) {
    const uzaklik = (b) => harita.distance(nokta, [b.enlem, b.boylam]);
    const yakin = binalar.reduce((a, b) => (uzaklik(b) < uzaklik(a) ? b : a));
    if (uzaklik(yakin) > EN_YAKIN_SINIRI_M) {
      throw new Error('Bu noktanın yakınında kayıtlı bina yok. Seçili mahallenin binalarından birine tıklayın.');
    }
    if (await binaSec(yakin)) igneKoy(nokta.lat, nokta.lng);
  }

  // ---------- Listeler ----------
  function temizle(baslangic) {
    for (const { id } of seviyeler.slice(baslangic)) {
      el(id).innerHTML = '<option value="">Seçiniz</option>';
      el(id).disabled = true;
    }
    if (baslangic <= SEVIYE.bolum) { bolumler = []; igneKaldir(); }
    if (baslangic <= SEVIYE.sokak) binalar = [];
  }

  async function yukle(i, ustId, no) {
    const s = seviyeler[i];
    const kayitlar = await api(s.yol(ustId));
    if (no !== islemNo) return false;
    if (s.id === 'bolum') bolumler = kayitlar;
    el(s.id).innerHTML = '<option value="">Seçiniz</option>' +
      kayitlar.map((x) => `<option value="${x.id}"${x.dolu ? ' disabled' : ''}>${kacis(s.ad(x))}</option>`).join('');
    el(s.id).disabled = false;
    return true;
  }

  // Bir seviyeyi seçer, altındakileri yeniler ve haritayı günceller. Araya yeni bir seçim girerse false döner.
  async function sec(id, kayitId, no = ++islemNo) {
    const i = SEVIYE[id];
    el(id).value = kayitId ?? '';
    temizle(i + 1);
    if (kayitId && id === 'mahalle') {
      const yeni = await api(`/adres/mahalleler/${kayitId}/binalar`);
      if (no !== islemNo) return false;
      binalar = yeni;
    }
    if (kayitId && i + 1 < seviyeler.length && !(await yukle(i + 1, kayitId, no))) return false;
    if (id !== 'bolum') haritayiTasi(id, kayitId);
    return true;
  }

  // Geçişler animasyonsuz: Leaflet, süren bir yakınlaştırma varken gelen ikinci geçişi yok sayar.
  function haritayiTasi(id, kayitId) {
    mahalleleriCiz();
    binalariCiz();
    if (!kayitId) return;
    if (id === 'bina') {
      const b = seciliBina();
      igneKoy(b.enlem, b.boylam);
      harita.setView([b.enlem, b.boylam], 17, { animate: false });
      return;
    }
    const [hedef, maxZoom] = {
      il: () => [mahalleler.filter((m) => m.ilId === kayitId), 13],
      ilce: () => [mahalleler.filter((m) => m.ilceId === kayitId), 14],
      mahalle: () => [binalar, 17],
      sokak: () => [binalar.filter((b) => b.sokakId === kayitId), 17],
    }[id]();
    harita.fitBounds(sinirlar(hedef), { padding: [50, 50], maxZoom, animate: false });
  }

  async function mahalleSec(m) {
    const no = ++islemNo;
    if (secili('il') !== m.ilId && !(await sec('il', m.ilId, no))) return false;
    if (secili('ilce') !== m.ilceId && !(await sec('ilce', m.ilceId, no))) return false;
    return sec('mahalle', m.id, no);
  }

  async function binaSec(b) {
    const no = ++islemNo;
    if (secili('sokak') !== b.sokakId && !(await sec('sokak', b.sokakId, no))) return false;
    return sec('bina', b.id, no);
  }

  // Seçim işlemini yürütür, hatayı bildirir ve sayfaya değişikliği haber verir.
  async function calistir(is) {
    onBilgi('');
    try { await is(); } catch (err) { onBilgi(err.message); }
    onDegisim();
  }

  for (const { id } of seviyeler) {
    el(id).addEventListener('change', () => calistir(() => sec(id, secili(id))));
  }

  const tumunuGoster = () => harita.fitBounds(sinirlar(mahalleler), { padding: [15, 20], animate: false });

  temizle(0);
  calistir(async () => {
    const no = ++islemNo;
    [mahalleler] = await Promise.all([api('/adres/mahalleler'), yukle(0, null, no)]);
    illeriCiz();
    mahalleleriCiz();
    tumunuGoster();
    katmanlariAyarla();
  });

  return {
    secim() {
      const bolum = bolumler.find((x) => x.id === secili('bolum'));
      if (!bolum || !igne) return null;
      const { lat, lng } = igne.getLatLng();
      return { adresKodu: bolum.adresKodu, enlem: lat, boylam: lng };
    },
    sonuc({ uygun, sinirMetre }) {
      const b = seciliBina();
      if (!b || !igne) return;
      const renk = uygun ? RENK_UYGUN : RENK_UZAK;
      daire ??= L.circle([b.enlem, b.boylam], { radius: sinirMetre, weight: 2, fillOpacity: 0.08, interactive: false }).addTo(harita);
      daire.setStyle({ color: renk, fillColor: renk });
      cizgi.setStyle({ color: renk });
    },
    goruntuyuAc: () => goruntu.addTo(harita),
    enYakinBinayiSec: () => igne && calistir(() => enYakiniSec(igne.getLatLng())),
    bastanBasla: () => calistir(async () => { await sec('il', null); tumunuGoster(); }),
  };
}
