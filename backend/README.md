# İkametgâh Adres Değişikliği Sistemi — Backend

CEN317 Takım 29. Node.js + Express 5 + Prisma + PostgreSQL 17.

## Docker ile kurulum

[Docker Desktop](https://www.docker.com/products/docker-desktop/) kuruluysa repo kökünde:

```bash
docker compose up --build
```

İlk açılış birkaç dakika sürer; veritabanı kurulur ve örnek veri yüklenir. Sonraki açılışlarda veri korunur.
Uygulama `http://localhost:3000` adresinde, yalnızca bu bilgisayardan açılır. Durdurmak için `docker compose down`,
veritabanını da silmek için `docker compose down -v`.

## Kurulum (Docker olmadan)

Gerekenler: **Node.js 20+** ve **PostgreSQL** (sürüm 17 önerilir).

**1. PostgreSQL** (kuruluysa atlayın)

- Windows: `backend` klasöründe şunu çalıştırın. Türkçe Windows'ta resmi kurulum programı
  "locale name contains non-ASCII characters" hatasıyla yarıda kalıyor; betik bunu da düzeltir.
  ```powershell
  powershell -ExecutionPolicy Bypass -File scripts\postgres-kurulum.ps1 -Sifre "kendi-sifreniz"
  ```
- macOS: `brew install postgresql@17 && brew services start postgresql@17`
  (kullanıcı adı genelde Mac kullanıcı adınızdır ve şifre gerekmez).

**2. Proje**

```bash
cd backend
npm install
cp .env.example .env        # Windows: copy .env.example .env
```

`.env` içindeki `DATABASE_URL` satırında `SIFRENIZ` yerine PostgreSQL şifrenizi yazın. Sonra:

```bash
npm run setup               # ikametgah veritabanını oluşturur, tabloları kurar, örnek veriyi yükler
npm run dev                 # http://localhost:3000
```

Ön yüz de aynı sunucudan açılır.

| Komut | Ne yapar |
|---|---|
| `npm test` | Testleri ayrı bir `_test` veritabanında çalıştırır, asıl verilere dokunmaz |
| `npm run db:migrate` | Yeni migration'ları uygular (kodu güncelledikten sonra) |
| `npm run db:reset` | Veritabanını sıfırlar ve örnek veriyi yeniden yükler |
| `npm run db:adres-ekle` | Var olan veriyi silmeden eksik adresleri ekler |
| `npm run db:studio` | Tabloları tarayıcıda gösterir |

### Test hesapları (şifre: `Test1234!`)

Seed'in kurduğu başlangıç durumu. Panelde işlem yaptıkça adresler ve başvuru durumları değişir; başa dönmek için `npm run db:reset`.
Her dairede en fazla bir kişi kayıtlıdır. Adreslerin çoğu gerçek binalardır (OpenStreetMap), kapı ve daire numaraları örnektir.

**Senaryo hesapları**

| Rol | T.C. Kimlik No | Ad | Kayıtlı adres | Ne denenir |
|---|---|---|---|---|
| ADMIN | 10000000146 | Sistem Yöneticisi | | Başvuru yönetimi, KVKK talepleri |
| VATANDAS | 12345678950 | Ayşe Yılmaz | Kızılay Mah. Sümer 2. Caddesi No:2 D:1 Çankaya/Ankara | Boş daireye bekleyen başvuru |
| VATANDAS | 23456789060 | Mehmet Demir | Kızılay Mah. Fevzi Çakmak 2. Sokağı No:2 D:4 Çankaya/Ankara | Hüseyin'in oturduğu daireye başvurmuş (incelemede, "Daire dolu" uyarısı); kira sözleşmesi ekli |
| VATANDAS | 34567890170 | Zeynep Kaya | (yok) | Başvurusu incelemede, kendisinden belge istenmiş; aynı daireye Hatice de başvurmuş |
| VATANDAS | 20000558516 | Hüseyin Aydın | Ayrancı Mah. Reşat Nuri Sokak No:25 D:7 Çankaya/Ankara | "Bu adresten taşındınız mı?" sorusu ve bildirimi bekliyor |
| VATANDAS | 20000670218 | Hatice Arslan | Ayrancı Mah. Kuzgun Caddesi No:2 D:6 Çankaya/Ankara | Zeynep ile aynı daireye bekleyen başvuru |
| VATANDAS | 20000111780 | Ali Öztürk | Alsancak Mah. 1453. Sokak No:2 D:1 Konak/İzmir | Onaylanmış başvuru, PDF belge |
| VATANDAS | 20000223414 | Fatma Çelik | Kazımdirik Mah. Üniversite Caddesi B Blok D:16 Bornova/İzmir | Onaylanmış başvuru, PDF belge |
| VATANDAS | 20000335148 | Mustafa Şahin | Bahçelievler Mah. Prof. Muammer Aksoy Caddesi No:24 D:1 Çankaya/Ankara | Reddedilmiş başvuru (gerekçeli) |
| VATANDAS | 20000446882 | Emine Yıldız | Bahçelievler Mah. 53. Sokak No:37 D:8 Çankaya/Ankara | Kendi iptal ettiği başvuru |

**Diğer sakinler** (başvurusu yok; dolu daire denemeleri için)

| T.C. Kimlik No | Ad | Kayıtlı adres |
|---|---|---|
| 20000781952 | İbrahim Doğan | Etlik Mah. Ayvalı Caddesi No:39 D:11 Keçiören/Ankara |
| 20000893686 | Elif Kılıç | Etlik Mah. İncili Sokak No:2 D:6 Keçiören/Ankara |
| 20001005378 | Murat Aslan | Etlik Mah. Adnan Yüksel Caddesi No:2 D:1 Keçiören/Ankara |
| 20001117002 | Merve Çetin | Etlik Mah. Mehterler Sokak No:22 D:4 Keçiören/Ankara |
| 20001228746 | Hasan Kara | Kalaba Mah. Beyşehir Sokak No:35 D:7 Keçiören/Ankara |
| 20001340448 | Esra Koç | Kalaba Mah. Hüzün Sokak No:4 D:10 Keçiören/Ankara |
| 20001452172 | Osman Kurt | Demetevler Mah. 359. Cadde No:36 D:5 Yenimahalle/Ankara |
| 20001563816 | Büşra Özdemir | Demetevler Mah. 357. Cadde No:2 D:12 Yenimahalle/Ankara |
| 20001675540 | Yusuf Polat | Demetevler Mah. 369. Cadde No:24 D:7 Yenimahalle/Ankara |
| 20001787274 | Selin Erdoğan | Batıkent Mah. Başkent Bulvarı B Blok D:18 Yenimahalle/Ankara |
| 20001898918 | Emre Güneş | Eryaman Mah. Akıncı Caddesi No:2 D:1 Etimesgut/Ankara |
| 20002010678 | Derya Akın | Eryaman Mah. 2. Cadde No:10 D:4 Etimesgut/Ankara |
| 20002122302 | Burak Bulut | Eryaman Mah. Emiryaman Caddesi No:2 D:1 Etimesgut/Ankara |
| 20002234036 | Gizem Turan | Göztepe Mah. Tütüncü Mehmet Efendi Caddesi No:2 D:16 Kadıköy/İstanbul |
| 20002345770 | Kemal Yavuz | Göztepe Mah. Tanzimat Sokağı No:5 D:7 Kadıköy/İstanbul |
| 20002457404 | Ceren Ekinci | Göztepe Mah. Fahrettin Kerim Gökay Caddesi No:7 D:8 Kadıköy/İstanbul |
| 20002569138 | Serkan Tekin | Göztepe Mah. Tepegöz Sokağı No:40 D:2 Kadıköy/İstanbul |
| 20002680840 | Nur Sarı | Levent Mah. Bambu Sokağı No:1 D:4 Beşiktaş/İstanbul |

**Seed bütün veriyi siler**; var olan veritabanını sıfırlamak için `npm run db:reset` kullanın.
Adres verisi değişirse (`adres-verisi.js`, `adres-osm.json`) yukarıdaki adresler de değişebilir; güncel liste `npm run db:seed` çıktısında yazar.

## İş akışı

```
BEKLEMEDE ──(admin)──> INCELEMEDE ──(admin)──> ONAYLANDI  → belge (PDF) üretilir, kullanıcının adresi güncellenir
    │                       └──────(admin)──> REDDEDILDI (gerekçe zorunlu)
    ├──(admin)──> REDDEDILDI
    └──(vatandaş)─> IPTAL
```

Onay işlemi tek bir transaction içindedir: durum güncellemesi, geçmiş kaydı, kullanıcının
mevcut adresinin değişmesi, eski belgelerin geçersiz sayılması ve yeni belgenin kaydı birlikte yapılır.

## API

Tüm yanıtlar JSON. Hatalar `{ "hata": "...", "detay"?: ... }` biçimindedir.
🔒 = `Authorization: Bearer <token>` başlığı gerekir.

### Kimlik

| Metot | Yol | Gövde / Açıklama |
|---|---|---|
| POST | `/api/auth/giris` | `{ tcNo, sifre }` → `{ token, kullanici }` |
| POST | `/api/auth/kayit` | `{ tcNo, ad, soyad, sifre, aydinlatmaOkundu: true }` → `{ token, kullanici }` |
| GET 🔒 | `/api/auth/ben` | Giriş yapan kullanıcı ve `mevcutAdres` |

### Adres (herkese açık)

| Metot | Yol | Açıklama |
|---|---|---|
| GET | `/api/adres/iller` | `[{ id, ad }]` |
| GET | `/api/adres/iller/:id/ilceler` | |
| GET | `/api/adres/ilceler/:id/mahalleler` | |
| GET | `/api/adres/mahalleler` | Harita için tüm mahalleler: `[{ id, ad, ilceId, ilce, ilId, il, enlem, boylam, binaSayisi }]` |
| GET | `/api/adres/mahalleler/:id/binalar` | Harita için mahalledeki binalar: `[{ id, binaNo, enlem, boylam, sokakId, sokak }]` |
| GET | `/api/adres/mahalleler/:id/sokaklar` | |
| GET | `/api/adres/sokaklar/:id/binalar` | `[{ id, binaNo, binaKodu, enlem, boylam }]`, harita için |
| GET | `/api/adres/binalar/:id/bolumler` | `[{ id, daireNo, adresKodu }]`. Dairenin dolu olup olmadığı vatandaşa gösterilmez |
| GET | `/api/adres/dogrula?adresKodu=&enlem=&boylam=` | Adres kodu var mı, işaretlenen nokta binaya yakın mı (varsayılan en çok 150 m). `enlem` ve `boylam` birlikte verilmeli |

### Başvuru

| Metot | Yol | Açıklama |
|---|---|---|
| POST 🔒 | `/api/basvurular` | Vatandaş. `{ adresKodu, tasinmaTarihi: "YYYY-MM-DD", enlem?, boylam? }` |
| GET 🔒 | `/api/basvurular/benim` | Kendi başvuruları |
| GET 🔒 | `/api/basvurular/:takipNo` | Detay + `gecmis` (zaman çizelgesi) + `belge`. Yöneticiye ayrıca `daire` (aşağıya bakın) |
| POST 🔒 | `/api/basvurular/:takipNo/iptal` | Yalnızca BEKLEMEDE iken |
| POST 🔒 | `/api/basvurular/:takipNo/ekler?tur=&ad=` | Vatandaş, açık başvurusuna belge ekler. Gövde: dosyanın kendisi (ham). `tur`: KIRA_SOZLESMESI \| TAPU \| FATURA \| DIGER. PDF/JPG/PNG (ilk baytlardan denetlenir), en çok 5 MB, başvuru başına en çok 5 dosya |
| GET 🔒 | `/api/basvurular/:takipNo/ekler/:id` | Dosyayı indirir (sahibi veya admin; admin erişimi kaydedilir) |
| DELETE 🔒 | `/api/basvurular/:takipNo/ekler/:id` | Vatandaş, açık başvurusundan belge siler |

Başvuru kuralları: adres kodu kayıtlı olmalı, yeni adres mevcut adresle aynı olamaz, aynı anda tek açık
başvuru olabilir, taşınma tarihi ileri bir tarih olamaz ve 30 günden eski olamaz.

**Bir dairede tek kişi:** Vatandaş dolu bir daireye de başvurabilir. Yönetici sonuçlanmamış her başvuruda
`daire: { dolu, digerAcikBasvuru, sakinYaniti }` bilgisini görür.
Dairede başka biri kayıtlıysa başvuru **onaylanamaz** (409); yönetici gerekçe yazarak reddeder. Aynı daireye birden çok
başvuru varsa ilk onaylanan daireyi doldurur, diğerleri o andan itibaren "dolu" görünür. Dairede kimin oturduğu gösterilmez.

**Mevcut sakinin onayı:** Dolu daireye yapılan başvuru incelemeye alınınca dairede kayıtlı kişiye "Bu adresten taşındınız mı?"
diye sorulur (bildirim + "Başvurularım" sayfasında soru). "Taşındım" derse adres kaydı boşalır, adres belgesi geçersiz olur ve başvuru
onaylanabilir; "hâlâ oturuyorum" derse yönetici `daire.sakinYaniti: "ITIRAZ"` görür. Başvuru reddedilir veya iptal edilirse
soru kapanır. Başvuranın kimliği sakine, sakinin kimliği başvurana gösterilmez.

### Bildirimler ve sakin soruları 🔒

| Metot | Yol | Açıklama |
|---|---|---|
| GET | `/api/bildirimler` | `{ okunmamis, kayitlar }` (son 30). Durum değişikliği, belge isteği, sakin sorusu, KVKK yanıtı |
| POST | `/api/bildirimler/okundu` | Tümünü okundu yapar |
| GET | `/api/sakin-sorulari` | Vatandaş. Yanıt bekleyen "bu adresten taşındınız mı?" soruları |
| POST | `/api/sakin-sorulari/:id/yanit` | Vatandaş. `{ tasindi: true \| false }` → `{ durum: TASINDI \| ITIRAZ \| GECERSIZ }` |

### Admin 🔒 (rol: ADMIN)

| Metot | Yol | Açıklama |
|---|---|---|
| GET | `/api/admin/basvurular?durum=&ara=&sayfa=&boyut=` | `{ toplam, sayfa, boyut, kayitlar }`. T.C. no maskeli; tam bilgi `/api/basvurular/:takipNo` ile açılır ve erişim kaydedilir. `ara`: takip no, soyad ya da 11 haneli T.C. no (tam eşleşme, erişim kaydına yazılır) |
| GET | `/api/admin/istatistik` | Duruma göre başvuru sayıları |
| PATCH | `/api/admin/basvurular/:takipNo/durum` | `{ durum: "INCELEMEDE" \| "ONAYLANDI" \| "REDDEDILDI", aciklama? }`. Yanıt listedeki gibi maskeli |
| POST | `/api/admin/basvurular/:takipNo/belge-iste` | `{ aciklama }`. Açık başvuruda vatandaştan ek belge ister; vatandaşa bildirim gider |

### Belge

| Metot | Yol | Açıklama |
|---|---|---|
| GET 🔒 | `/api/belgeler/:belgeNo/pdf` | PDF (sahibi veya admin) |
| GET | `/api/dogrula/:belgeNo` | Herkese açık. `{ bulundu, gecerli, durumMesaji, kisi (maskeli), adres, sha256, ... }` |

PDF'teki QR kod `PUBLIC_URL/verify.html?no=<belgeNo>` adresine gider. Doğrulama sayfasına PDF dosyası da yüklenebilir;
dosyanın SHA-256 özeti tarayıcıda hesaplanıp kayıttakiyle karşılaştırılır, böylece belgenin değiştirilmediği görülür.

### KVKK 🔒

| Metot | Yol | Açıklama |
|---|---|---|
| POST | `/api/kvkk/aydinlatma` | Güncel aydınlatma metninin okunduğunu kaydeder |
| GET | `/api/kvkk/verilerim` | Kişi hakkında tutulan her şey |
| POST | `/api/kvkk/talepler` | `{ tur: BILGI \| DUZELTME \| SILME \| ITIRAZ \| DIGER, aciklama }` |
| DELETE | `/api/kvkk/hesap` | `{ sifre }`. Açık başvuru yoksa kişinin tüm verisini siler |
| GET | `/api/kvkk/admin/talepler` | Admin. Yanıt bekleyenler önce |
| PATCH | `/api/kvkk/admin/talepler/:id` | Admin. `{ yanit, duzeltme?: { ad, soyad } }` |

## KVKK

| İlke / madde | Sistemdeki karşılığı |
|---|---|
| Aydınlatma (md. 10) | `kvkk.html`; gösterilen sürüm ve zamanı kullanıcı kaydında tutulur |
| Ölçülülük (md. 4) | E-posta toplanmaz, işaretlenen konum saklanmaz, yönetici listesi ve herkese açık doğrulama maskelidir |
| Haklar (md. 11, 13) | `verilerim.html`: görme, indirme, silme, talep. `talepler.html`: 30 gün süreli yanıt |
| Silme ve saklama (md. 7) | Süreler `src/config.js` içinde (başvuru 2 yıl, ek belge 90 gün, bildirim 180 gün...). Süresi dolanlar her gün silinir, `ImhaKaydi` yalnızca adet tutar |
| Yurt dışına aktarım (md. 9) | OpenStreetMap görüntüleri yalnızca kullanıcı isterse yüklenir |
| Veri güvenliği (md. 12) | bcrypt, erişim kaydı, giriş denemesi sınırı, güvenlik başlıkları, kişisel veri içermeyen hata günlüğü |

Gerçek kullanımdan önce ayrıca gerekenler: HTTPS, veritabanı ve yedeklerin şifrelenmesi, gerçek veri sorumlusu bilgileri,
VERBİS yükümlülüğünün değerlendirilmesi ve metinlerin bir hukukçu tarafından incelenmesi.

## Klasörler

```
prisma/schema.prisma    veritabanı şeması
prisma/adres-verisi.js  il/ilçe/mahalle listesi; yapay mahallelerin sokakları ve bina tipleri
prisma/adres-osm.json   gerçek bina konumları ve sokak adları (OpenStreetMap, ODbL)
prisma/osm-indir.js     adres-osm.json'u OpenStreetMap'ten yeniden indirir (kurulumda gerekmez)
prisma/adres-ekle.js    bu listedeki eksik adresleri veritabanına ekler
prisma/seed.js          her şeyi silip örnek adresleri ve test kullanıcılarını yükler
scripts/                Docker açılış betiği, Windows için PostgreSQL kurulumu
tests/                  uçtan uca API testleri
src/routes/             HTTP uçları
src/services/           iş kuralları (adres doğrulama, durum geçişleri, PDF)
src/middleware/         JWT doğrulama, rol kontrolü, güvenlik başlıkları, hata yakalama
src/utils/              TC kimlik algoritması, Haversine mesafe, maskeleme
```
