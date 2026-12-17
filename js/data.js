// Ekranda gösterilecek sabit metinler.
const DURUM_ETIKET = {
  BEKLEMEDE: 'Beklemede',
  INCELEMEDE: 'İncelemede',
  ONAYLANDI: 'Onaylandı',
  REDDEDILDI: 'Reddedildi',
  IPTAL: 'İptal Edildi',
};

const TALEP_TURU = {
  BILGI: 'Verilerim hakkında bilgi istiyorum',
  DUZELTME: 'Yanlış bilginin düzeltilmesini istiyorum',
  SILME: 'Bir verinin silinmesini istiyorum',
  ITIRAZ: 'Verimin işlenmesine itiraz ediyorum',
  DIGER: 'Diğer',
};

const EK_TURU = {
  KIRA_SOZLESMESI: 'Kira sözleşmesi',
  TAPU: 'Tapu',
  FATURA: 'Fatura (elektrik, su, doğalgaz)',
  DIGER: 'Diğer',
};

function boyutYaz(bayt) {
  return bayt < 1024 * 1024 ? `${Math.max(1, Math.round(bayt / 1024))} KB` : `${(bayt / 1024 / 1024).toFixed(1)} MB`;
}

function durumRozeti(durum) {
  return `<span class="rozet ${durum}">${DURUM_ETIKET[durum] || durum}</span>`;
}

function tarihSaat(iso) {
  return new Date(iso).toLocaleString('tr-TR', { dateStyle: 'short', timeStyle: 'short' });
}

function tarih(iso) {
  return new Date(iso).toLocaleDateString('tr-TR');
}

// Kullanıcıdan gelen metni HTML'e güvenle yazmak için.
function kacis(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
}
