# İkametgâh Adres Değişikliği Sistemi

CEN317 ders projesi, Takım 29. Vatandaşların adres değişikliği bildirimini çevrimiçi yapıp onay sürecini
takip ettiği e-Devlet tarzı bir modül.

- Yeni adres, veritabanındaki il / ilçe / mahalle / sokak / bina / daire kayıtları ve harita konumu üzerinden doğrulanır.
- Başvuru onaylandığında barkodlu ve QR kodlu, benzersiz numaralı bir PDF belge üretilir.
- Belge, numarası girilerek veya QR kodu okutularak herkese açık sayfadan doğrulanabilir.
- Bir dairede tek kişi kayıtlı olabilir. Dolu daireye başvuru gelirse yönetici uyarılır ve dairedeki kişiye taşınıp taşınmadığı sorulur.
- Vatandaş başvurusuna belge (kira sözleşmesi, tapu, fatura) ekleyebilir; gelişmeleri sistem içi bildirimlerle takip eder.
- KVKK: aydınlatma metni, kişinin verilerini görmesi/indirmesi/silmesi, talep yönetimi, erişim kaydı ve süresi dolan verinin
  otomatik silinmesi. Ayrıntılar: [backend/README.md](backend/README.md#kvkk)

## Yapı

| Klasör / dosya | İçerik |
|---|---|
| `backend/` | Node.js + Express + Prisma + PostgreSQL API. Kurulum ve API listesi: [backend/README.md](backend/README.md) |
| `*.html`, `css/`, `js/` | Ön yüz: giriş, haritalı başvuru, başvuru takibi, yönetim, belge doğrulama (backend tarafından `http://localhost:3000` adresinde sunulur) |
| `js/vendor/leaflet/` | Harita kütüphanesi (Leaflet 1.9.4). Harita görüntüleri OpenStreetMap'ten gelir, internet bağlantısı gerekir |

## Kurulum (bir kez)

Docker Desktop kuruluysa repo kökünde:

```bash
docker compose up --build
```

Docker olmadan (Node.js 20+ ve PostgreSQL gerekir):

```bash
cd backend
npm install
cp .env.example .env   # DATABASE_URL içindeki şifreyi düzenleyin
npm run setup          # veritabanını kurar ve örnek veriyi yükler
```

## Sunucuyu açma ve kapatma

| | Docker ile (repo kökünde) | Docker olmadan (`backend` klasöründe) |
|---|---|---|
| Aç | `docker compose up -d` | `npm run dev` |
| Kapat | `docker compose down` | Terminalde `Ctrl+C` |
| Örnek veriye dön | `docker compose down -v` ve yeniden aç | `npm run db:reset` |
| Kodu güncelledikten sonra | `docker compose up -d --build` | `npm install` ve `npm run db:migrate`, sonra `npm run dev` |

Sunucu açılınca tarayıcıda `http://localhost:3000` adresine gidin. Yönetici girişi: T.C. `10000000146`, şifre `Test1234!`.
Diğer test hesapları ve komutlar [backend/README.md](backend/README.md) içinde.
