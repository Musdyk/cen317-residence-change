// Tüm sayfaların ortak arayüz parçaları: üst/alt bölüm, mesajlar, pencereler, başvuru görünümü.

const LOGO = `<svg viewBox="0 0 32 32" aria-hidden="true"><rect width="32" height="32" rx="7" fill="#9f1239"/>
  <path d="M16 6 6 14.5V26h7v-7h6v7h7V14.5z" fill="#fff"/></svg>`;

// Üst menüyü ve alt bilgiyi çizer. Giriş yapılmamışsa herkese açık bağlantılar gösterilir.
function cerceveCiz() {
  const k = oturum.token ? oturum.kullanici : null;
  if (k?.tcNo) oturum.kaydet(oturum.token, k); // eski sürümün tarayıcıya yazdığı fazla bilgiyi siler
  const sayfa = location.pathname.split('/').pop() || 'login.html';
  let baglantilar = [['login.html', 'Giriş'], ['verify.html', 'Belge Doğrula']];
  if (k?.rol === 'ADMIN') baglantilar = [['admin.html', 'Başvurular'], ['talepler.html', 'KVKK Talepleri'], ['verify.html', 'Belge Doğrula']];
  else if (k) baglantilar = [['application.html', 'Yeni Başvuru'], ['tracking.html', 'Başvurularım'], ['verilerim.html', 'Verilerim'], ['verify.html', 'Belge Doğrula']];

  const ust = document.querySelector('header');
  ust.className = 'ust';
  ust.innerHTML = `
    <a class="atla" href="#icerik">İçeriğe geç</a>
    <div class="ust-ic">
      <a class="logo" href="${baglantilar[0][0]}">${LOGO}<span>İkametgâh Adres Değişikliği<small>Çevrimiçi adres bildirimi</small></span></a>
      <nav aria-label="Ana menü">${baglantilar
        .map(([href, ad]) => `<a href="${href}"${href === sayfa ? ' aria-current="page"' : ''}>${ad}</a>`).join('')}</nav>
      ${k ? `<div class="kullanici">${k.rol === 'VATANDAS' ? '<button type="button" class="ikincil mini zil" id="zilBtn" aria-label="Bildirimler">Bildirimler</button>' : ''}
        <span>${kacis(k.ad)} ${kacis(k.soyad)}${k.rol === 'ADMIN' ? ' (yönetici)' : ''}</span>
        <button type="button" class="ikincil mini" id="cikisBtn">Çıkış</button></div>` : ''}
    </div>`;
  document.getElementById('cikisBtn')?.addEventListener('click', () => oturum.cikis());
  const zil = document.getElementById('zilBtn');
  if (zil) {
    zil.addEventListener('click', bildirimleriGoster);
    zilGuncelle();
  }

  const alt = document.querySelector('footer');
  alt.className = 'alt';
  alt.innerHTML = '<div class="alt-ic">CEN317 ders projesi, Takım 29. Resmî bir kamu hizmeti değildir; adres kayıtları örnek veridir. <a href="kvkk.html">KVKK aydınlatma metni</a></div>';
}

// ---------- Bildirimler ----------

let sonBildirimler = null;

async function zilGuncelle() {
  const zil = document.getElementById('zilBtn');
  if (!zil) return;
  try { sonBildirimler = await api('/bildirimler'); } catch { return; }
  const n = sonBildirimler.okunmamis;
  zil.innerHTML = `Bildirimler${n ? ` <span class="sayi">${n > 9 ? '9+' : n}</span>` : ''}`;
  zil.setAttribute('aria-label', n ? `Bildirimler, ${n} okunmamış` : 'Bildirimler');
}

async function bildirimleriGoster() {
  if (!sonBildirimler) await zilGuncelle();
  const kayitlar = sonBildirimler?.kayitlar ?? [];
  const d = pencereAc(`
    <h2>Bildirimler</h2>
    ${kayitlar.length ? `<ul class="bildirimler">${kayitlar.map((b) => `
      <li class="${b.okundu ? '' : 'yeni'}">
        ${b.baglanti ? `<a href="${kacis(b.baglanti)}">${kacis(b.metin)}</a>` : kacis(b.metin)}
        <span class="kucuk">${tarihSaat(b.olusturma)}</span></li>`).join('')}</ul>` : '<p>Henüz bildiriminiz yok.</p>'}
    <div class="satir"><button type="button" class="ikincil" data-kapat>Kapat</button></div>`);
  // Bağlantı aynı sayfaya (ör. #sorular) gidiyorsa pencere açık kalmasın.
  d.addEventListener('click', (e) => { if (e.target.closest('a')) d.close(); });
  if (sonBildirimler?.okunmamis) {
    try { await api('/bildirimler/okundu', { method: 'POST' }); } catch { return; }
    await zilGuncelle();
  }
}

// Giriş yapılmamışsa veya rol uymuyorsa yönlendirir.
function sayfaHazirla({ rol } = {}) {
  const k = oturum.kullanici;
  if (!oturum.token || !k) { location.replace('login.html'); return null; }
  if (rol && k.rol !== rol) { location.replace(k.rol === 'ADMIN' ? 'admin.html' : 'tracking.html'); return null; }
  cerceveCiz();
  if (k.aydinlatmaGerekli) aydinlatmaGoster(k);
  return k;
}

// Güncel aydınlatma metni henüz gösterilmemiş kullanıcılara bir kez sunulur. Rıza istenmez, yalnızca bilgilendirilir.
function aydinlatmaGoster(k) {
  const d = pencereAc(`
    <h2>Kişisel verileriniz hakkında</h2>
    <p>Adres değişikliği başvurunuz için kimlik ve adres bilgilerinizi işliyoruz. Hangi verinin neden kullanıldığını, ne kadar
      saklandığını ve haklarınızı <a href="kvkk.html" target="_blank">KVKK aydınlatma metninde</a> bulabilirsiniz.</p>
    <div class="satir"><button type="button" id="aydinlatmaBtn">Okudum, devam et</button></div>`);
  d.querySelector('#aydinlatmaBtn').onclick = async () => {
    d.close();
    try {
      await api('/kvkk/aydinlatma', { method: 'POST' });
      oturum.kaydet(oturum.token, { ...k, aydinlatmaGerekli: false });
    } catch { /* kaydedilemezse bir sonraki sayfada yeniden gösterilir */ }
  };
}

function mesajGoster(el, metin, tur = 'hata') {
  el.setAttribute('role', tur === 'hata' ? 'alert' : 'status');
  el.className = `mesaj ${tur} goster`;
  el.textContent = metin;
}

function mesajGizle(el) {
  el.className = 'mesaj';
  el.textContent = '';
}

// İstek sürerken düğmeyi kapatır; çift tıklamayla iki istek gitmesini önler.
async function mesgul(dugme, is) {
  dugme.disabled = true;
  try { return await is(); } finally { dugme.disabled = false; }
}

// İçeriği verilen bir pencere açar. Kapanınca sayfadan kaldırılır.
function pencereAc(icerik, sinif = '') {
  const d = document.createElement('dialog');
  d.className = sinif;
  d.innerHTML = icerik;
  d.querySelector('h2').id = 'pencereBaslik';
  d.setAttribute('aria-labelledby', 'pencereBaslik');
  document.body.append(d);
  d.addEventListener('close', () => d.remove());
  d.querySelectorAll('[data-kapat]').forEach((b) => b.addEventListener('click', () => d.close()));
  d.showModal();
  return d;
}

// Onay penceresi. Vazgeçilirse null; onaylanırsa true, alan istenmişse yazılan metin döner.
// tur: 'password' verilirse çok satırlı metin yerine şifre alanı gösterilir.
function onayIste({ baslik, metin, onay, alan, tur, sinif = '' }) {
  return new Promise((coz) => {
    const d = pencereAc(`
      <form>
        <h2>${kacis(baslik)}</h2>
        <p>${kacis(metin)}</p>
        ${alan ? `<label for="pencereAlan">${kacis(alan)}</label>${tur ? `<input id="pencereAlan" type="${tur}" autocomplete="current-password" required>` : '<textarea id="pencereAlan" rows="4" maxlength="500" required></textarea>'}` : ''}
        <div class="satir"><button type="button" class="ikincil" data-kapat>Vazgeç</button><button type="submit" class="${sinif}">${kacis(onay)}</button></div>
      </form>`);
    const yazi = d.querySelector('#pencereAlan');
    yazi?.focus();
    let sonuc = null;
    d.querySelector('form').addEventListener('submit', (e) => {
      e.preventDefault();
      if (yazi && !yazi.value.trim()) {
        yazi.value = ''; // yalnızca boşluk yazılmışsa tarayıcının "zorunlu alan" uyarısı çıksın
        yazi.reportValidity();
        return;
      }
      sonuc = !yazi ? true : tur === 'password' ? yazi.value : yazi.value.trim();
      d.close();
    });
    d.addEventListener('close', () => coz(sonuc));
  });
}

// KVKK talebi: vatandaşın "Verilerim" ve yöneticinin "KVKK Talepleri" sayfasında ortak.
function talepHtml(t, islem = '') {
  const acik = t.durum === 'ACIK';
  return `<article class="talep">
    <div class="satir" style="margin-top:0"><strong>${TALEP_TURU[t.tur]}</strong>
      <span class="rozet ${acik ? 'BEKLEMEDE' : 'ONAYLANDI'}">${acik ? 'Yanıt bekliyor' : 'Yanıtlandı'}</span><span class="sag">${islem}</span></div>
    <p class="kucuk">${t.kisi ? `${kacis(t.kisi.ad)} ${kacis(t.kisi.soyad)} (${kacis(t.kisi.tcNo)}), ` : ''}${tarih(t.olusturma)}${acik ? `, son yanıt tarihi ${tarih(t.sonTarih)}` : ''}</p>
    <p>${kacis(t.aciklama)}</p>
    ${t.yanit ? `<p class="yanit"><strong>Yanıt (${tarih(t.yanitTarihi)}):</strong> ${kacis(t.yanit)}</p>` : ''}
  </article>`;
}

// ---------- Başvuru ayrıntısı (vatandaş ve yönetici ekranlarında ortak) ----------

function asamalarHtml(b) {
  const sonuc = { ONAYLANDI: 'Onaylandı', REDDEDILDI: 'Reddedildi', IPTAL: 'İptal edildi' }[b.durum];
  const incelendi = b.gecmis.some((g) => g.yeniDurum === 'INCELEMEDE');
  const adimlar = [['Başvuru alındı', 'tamam']];
  // İncelemeye alınmadan sonuçlanan başvuruda bu aşama hiç yaşanmamıştır, gösterilmez.
  if (!sonuc || incelendi) adimlar.push(['İnceleme', sonuc ? 'tamam' : b.durum === 'INCELEMEDE' ? 'simdi' : '']);
  adimlar.push([sonuc || 'Sonuç', b.durum === 'ONAYLANDI' ? 'tamam' : sonuc ? 'simdi olumsuz' : '']);
  return `<ol class="asamalar">${adimlar.map(([ad, sinif], i) =>
    `<li class="${sinif}" data-no="${i + 1}"${sinif.startsWith('simdi') ? ' aria-current="step"' : ''}>${ad}</li>`).join('')}</ol>`;
}

function basvuruBilgileriHtml(b) {
  return `
    ${b.redGerekcesi ? `<div class="mesaj hata goster"><strong>Red gerekçesi:</strong> ${kacis(b.redGerekcesi)}</div>` : ''}
    <dl class="bilgiler">
      <div><dt>Önceki adres</dt><dd>${kacis(b.eskiAdres?.metin || 'Yok (ilk adres kaydı)')}</dd></div>
      <div><dt>Yeni adres</dt><dd>${kacis(b.yeniAdres.metin)}</dd></div>
      <div><dt>Adres kodu / bina kodu</dt><dd>${kacis(b.yeniAdres.adresKodu)} / ${kacis(b.yeniAdres.binaKodu)}</dd></div>
      <div><dt>Taşınma tarihi</dt><dd>${tarih(b.tasinmaTarihi)}</dd></div>
    </dl>`;
}

// silinebilir: vatandaşın kendi açık başvurusu
function eklerHtml(b, { silinebilir = false } = {}) {
  if (!b.ekler?.length) return '<p class="kucuk">Eklenmiş belge yok.</p>';
  return `<ul class="ekler">${b.ekler.map((e) => `
    <li><span><strong>${kacis(EK_TURU[e.tur] || e.tur)}</strong> ${kacis(e.dosyaAdi)} <span class="kucuk">(${boyutYaz(e.boyut)}, ${tarihSaat(e.olusturma)})</span></span>
      <span class="islem"><button type="button" class="ikincil mini" data-ek="${e.id}" data-no="${kacis(b.takipNo)}" aria-label="${kacis(e.dosyaAdi)} dosyasını aç">Aç</button>
      ${silinebilir ? `<button type="button" class="ikincil mini" data-ek-sil="${e.id}" data-no="${kacis(b.takipNo)}" aria-label="${kacis(e.dosyaAdi)} dosyasını sil">Sil</button>` : ''}</span></li>`).join('')}</ul>`;
}

function gecmisHtml(b) {
  return `<ul class="zaman">${b.gecmis.map((g) => `
    <li>${durumRozeti(g.yeniDurum)} <span class="kucuk">${tarihSaat(g.tarih)}</span>
      ${g.aciklama ? `<p>${kacis(g.aciklama)}</p>` : ''}
      ${g.degistiren?.rol === 'ADMIN' ? `<p class="kucuk">İşlemi yapan: ${kacis(g.degistiren.ad)}</p>` : ''}</li>`).join('')}</ul>`;
}
