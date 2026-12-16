# İkametgâh Adres Değişikliği Sistemi

CEN317 ders projesi, Takım 29. Vatandaşların adres değişikliği bildirimini çevrimiçi yapıp onay sürecini
takip ettiği e-Devlet tarzı bir modül.

- Yeni adres, veritabanındaki il / ilçe / mahalle / sokak / bina / daire kayıtları ve harita konumu üzerinden doğrulanır.
- Başvuru onaylandığında barkodlu ve QR kodlu, benzersiz numaralı bir PDF belge üretilir.
- Belge, numarası girilerek veya QR kodu okutularak herkese açık sayfadan doğrulanabilir.

- KVKK: aydınlatma metni, kişinin verilerini görmesi/indirmesi/silmesi, talep yönetimi, erişim kaydı ve süresi dolan verinin
  otomatik imhası. Ayrıntılar: [backend/README.md](backend/README.md#kvkk)

## Yapı

| Klasör / dosya | İçerik |
|---|---|
| `backend/` | Node.js + Express + Prisma + PostgreSQL API. Kurulum ve API listesi: [backend/README.md](backend/README.md) |
| `*.html`, `css/`, `js/` | Ön yüz: giriş, haritalı başvuru, başvuru takibi, yönetim, belge doğrulama (backend tarafından `http://localhost:3000` adresinde sunulur) |
| `js/vendor/leaflet/` | Harita kütüphanesi (Leaflet 1.9.4). Harita görüntüleri OpenStreetMap'ten gelir, internet bağlantısı gerekir |

## Hızlı başlangıç

```bash
cd backend
npm install
cp .env.example .env   # DATABASE_URL içindeki şifreyi düzenleyin
npm run setup
npm run dev
```

Testler: `cd backend && npm test` (ayrı bir `_test` veritabanı kullanır, verilerinize dokunmaz).

Ardından tarayıcıda `http://localhost:3000` adresini açın. Test hesapları `backend/README.md` içinde.
