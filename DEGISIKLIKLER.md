# Değişiklikler

## 16 Aralık 2026 (dal: `arayuz-harita-kvkk`)

### Kodu alınca yapılacaklar

`backend` klasöründe sırayla:

```
npm install
npm run db:migrate
npm run db:adres-ekle
```

Testler: `npm test` (ayrı bir `_test` veritabanı kullanır, asıl verilere dokunmaz).

### Yapılanlar

1. **Arayüz:** Bütün sayfalar yenilendi, telefonda da kullanılabiliyor.
2. **Etkileşimli harita:** Adres haritadan veya listeden seçilebiliyor (Leaflet, OpenStreetMap). Harita görüntüsü ilk seferde "Harita görüntüsünü aç" düğmesiyle açılıyor.
3. **Sistem testi:** 66 uçtan uca API testi eklendi, hepsi geçiyor. Testlerin bulduğu hatalar düzeltildi.
4. **PDF belgesi:** Görünümü iyileştirildi.
5. **Adres verisi:** 2 ilden 8 ile, 56 binadan 208 binaya, 336 daireden 1618 daireye çıktı.
6. **Bir dairede tek kişi:** Dairede kayıtlı biri veya sonuçlanmamış bir başvuru varsa yeni başvuru alınmıyor. Aynı kontrol onayda da yapılıyor.
7. **KVKK:**
   - Aydınlatma metni (`kvkk.html`)
   - Vatandaş için "Verilerim" sayfası: verileri görme ve indirme, erişim kayıtları, talep gönderme, hesap silme
   - Yönetici için talepler sayfası (`talepler.html`)
   - E-posta artık istenmiyor, yönetici listesinde T.C. no maskeli
   - Saklama süresi dolan veriler otomatik siliniyor
8. **Güvenlik:** 5 hatalı girişten sonra 15 dakika bekleme, güvenlik başlıkları, kaynak kodun siteden okunmasının engellenmesi.

### Bilinenler ve karar bekleyenler

- Tek kişi kuralı, aynı evde yaşayan aile üyelerini de engelliyor. "Hane üyesi" istisnası eklenip eklenmeyeceğine karar verilmeli.
- Kural geriye dönük çalışmıyor: daha önce aynı daireye onaylanmış kişiler varsa kayıtları olduğu gibi duruyor.
- Önceden girilmiş e-postalar veritabanında duruyor.
- Dar ekranda Bursa, Eskişehir ve Ankara etiketleri haritada kısmen üst üste geliyor.
- KVKK çalışması teknik düzeydedir, hukuki onay değildir. Gerçek kullanım için gerekenler `backend/README.md` içinde.
