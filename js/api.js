// Backend ile konuşan ortak yardımcılar. Tüm sayfalar bu dosyayı yükler.
const API = '/api';

const oturum = {
  get token() { return localStorage.getItem('token'); },
  get kullanici() {
    try { return JSON.parse(localStorage.getItem('kullanici')); } catch { return null; }
  },
  // Tarayıcıda yalnızca arayüzün kullandığı alanlar tutulur; T.C. no ve adres yazılmaz.
  kaydet(token, { ad, soyad, rol, aydinlatmaGerekli }) {
    localStorage.setItem('token', token);
    localStorage.setItem('kullanici', JSON.stringify({ ad, soyad, rol, aydinlatmaGerekli }));
  },
  cikis(hedef = 'login.html') {
    localStorage.removeItem('token');
    localStorage.removeItem('kullanici');
    location.href = hedef;
  },
};

// Harita görüntüleri yurt dışındaki OpenStreetMap sunucularından geldiği için yalnızca izinle yüklenir.
const haritaIzni = {
  get var() { return localStorage.getItem('haritaIzni') === '1'; },
  ver() { localStorage.setItem('haritaIzni', '1'); },
  kaldir() { localStorage.removeItem('haritaIzni'); },
};

async function sunucuyaGit(yol, secenekler) {
  try {
    return await fetch(API + yol, secenekler);
  } catch {
    throw new Error('Sunucuya ulaşılamıyor. Bağlantınızı kontrol edip yeniden deneyin.');
  }
}

// fetch sarmalayıcı: JSON gövde gönderir, token ekler. Hatada err.detay sunucunun ek bilgisini taşır.
async function api(yol, { method = 'GET', govde } = {}) {
  const headers = {};
  if (govde !== undefined) headers['Content-Type'] = 'application/json';
  if (oturum.token) headers.Authorization = `Bearer ${oturum.token}`;

  const yanit = await sunucuyaGit(yol, { method, headers, body: govde === undefined ? undefined : JSON.stringify(govde) });
  const veri = yanit.headers.get('content-type')?.includes('json') ? await yanit.json() : null;

  // Süresi dolmuş oturumda giriş sayfasına dön; giriş isteğinin kendi 401'i ise ekranda hata olarak gösterilir.
  if (yanit.status === 401 && oturum.token && !yol.startsWith('/auth/giris')) oturum.cikis();
  if (!yanit.ok) {
    const alanlar = Array.isArray(veri?.detay) ? veri.detay.map((d) => d.mesaj).join(' ') : '';
    const err = new Error(alanlar || veri?.hata || `İstek başarısız (${yanit.status}).`);
    err.detay = veri?.detay;
    throw err;
  }
  return veri;
}

// Token gerektirdiği için dosyalar doğrudan bağlantıyla açılamaz; blob olarak alıp yeni sekmede açılır.
async function dosyaAc(yol) {
  const sekme = window.open('', '_blank');
  try {
    const yanit = await sunucuyaGit(yol, { headers: { Authorization: `Bearer ${oturum.token}` } });
    if (!yanit.ok) throw new Error('Belge açılamadı.');
    const url = URL.createObjectURL(await yanit.blob());
    if (sekme) sekme.location.href = url; else location.href = url;
  } catch (err) {
    sekme?.close();
    throw err;
  }
}

const pdfAc = (belgeNo) => dosyaAc(`/belgeler/${encodeURIComponent(belgeNo)}/pdf`);
const ekAc = (takipNo, id) => dosyaAc(`/basvurular/${encodeURIComponent(takipNo)}/ekler/${id}`);

// Dosyayı ham olarak gönderir (ek belge yükleme).
async function dosyaYukle(yol, dosya) {
  const yanit = await sunucuyaGit(yol, {
    method: 'POST',
    headers: { Authorization: `Bearer ${oturum.token}`, 'Content-Type': 'application/octet-stream' },
    body: dosya,
  });
  const veri = yanit.headers.get('content-type')?.includes('json') ? await yanit.json() : null;
  if (yanit.status === 401) oturum.cikis();
  if (!yanit.ok) throw new Error(veri?.hata || `Yükleme başarısız (${yanit.status}).`);
  return veri;
}
