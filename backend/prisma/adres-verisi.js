// Örnek adres verisi: il → ilçe → mahalle → { merkez: [enlem, boylam], sokaklar, tip }.
// Mahalle merkezleri yaklaşıktır; binalar merkezin etrafına üretilir, gerçek bina kayıtları değildir.
// tip verilmezse her sokakta 4 bina (1, 3, 5, 7), her binada 6 daire olur. Diğer tipler:
const TIPLER = {
  standart: { binalar: ['1', '3', '5', '7'], daireler: ['1', '2', '3', '4', '5', '6'] },
  // Harfli kapı numaraları ve zemin kat
  karma: { binalar: ['2', '2/A', '4', '6/B', '8'], daireler: ['Zemin', '1', '2', '3', '4'] },
  // Yüksek bloklar: çok sayıda daire
  site: { binalar: ['A Blok', 'B Blok', 'C Blok'], daireler: Array.from({ length: 24 }, (_, i) => String(i + 1)) },
  // Müstakil evler: tek daire
  mustakil: { binalar: ['1', '2', '3', '4', '5', '6'], daireler: ['1'] },
};

const VERI = {
  Ankara: {
    'Çankaya': {
      'Kızılay': { merkez: [39.9208, 32.8541], sokaklar: ['Atatürk Bulvarı', 'Meşrutiyet Caddesi', 'Sakarya Caddesi'] },
      'Bahçelievler': { merkez: [39.9235, 32.8236], sokaklar: ['7. Cadde', 'Aşkabat Caddesi', '1. Cadde'] },
      'Ayrancı': { merkez: [39.9010, 32.8560], sokaklar: ['Hoşdere Caddesi', 'Güvenlik Caddesi', 'Kuzgun Sokak'], tip: 'karma' },
    },
    'Keçiören': {
      'Etlik': { merkez: [39.9690, 32.8410], sokaklar: ['Yunus Emre Caddesi', 'Halil Sezai Erkut Caddesi'] },
      'Kalaba': { merkez: [39.9650, 32.8560], sokaklar: ['Kızlarpınarı Caddesi', 'Ahmet Andiçen Sokak'] },
    },
    'Yenimahalle': {
      'Demetevler': { merkez: [39.9670, 32.7990], sokaklar: ['İvedik Caddesi', '402. Cadde'] },
      'Batıkent': { merkez: [39.9690, 32.7300], sokaklar: ['Başkent Bulvarı', '1905. Cadde'], tip: 'site' },
    },
    'Etimesgut': {
      'Eryaman': { merkez: [39.9770, 32.6410], sokaklar: ['Dumlupınar Caddesi', '310. Sokak'], tip: 'site' },
    },
  },
  'İstanbul': {
    'Kadıköy': {
      'Moda': { merkez: [40.9840, 29.0260], sokaklar: ['Moda Caddesi', 'Bahariye Caddesi'] },
      'Göztepe': { merkez: [40.9770, 29.0620], sokaklar: ['Tütüncü Mehmet Efendi Caddesi', 'Fahrettin Kerim Gökay Caddesi'], tip: 'karma' },
    },
    'Beşiktaş': {
      'Levent': { merkez: [41.0800, 29.0150], sokaklar: ['Çarşı Caddesi', 'Karanfil Sokak'], tip: 'mustakil' },
    },
    'Üsküdar': {
      'Acıbadem': { merkez: [41.0050, 29.0440], sokaklar: ['Acıbadem Caddesi', 'Tekin Sokak'] },
    },
  },
  'İzmir': {
    'Konak': {
      'Alsancak': { merkez: [38.4370, 27.1430], sokaklar: ['Kıbrıs Şehitleri Caddesi', 'Talatpaşa Bulvarı', '1453. Sokak'], tip: 'karma' },
    },
    'Karşıyaka': {
      'Bostanlı': { merkez: [38.4570, 27.0990], sokaklar: ['Cemal Gürsel Caddesi', 'Cengiz Topel Caddesi'] },
    },
    'Bornova': {
      'Kazımdirik': { merkez: [38.4600, 27.2100], sokaklar: ['Üniversite Caddesi', '372. Sokak'], tip: 'site' },
    },
  },
  Bursa: {
    'Nilüfer': {
      'Görükle': { merkez: [40.2260, 28.8420], sokaklar: ['Atatürk Caddesi', 'Üniversite-1 Caddesi'], tip: 'site' },
    },
    'Osmangazi': {
      'Çekirge': { merkez: [40.2010, 29.0250], sokaklar: ['Çekirge Caddesi', 'Selvinaz Sokak'] },
    },
  },
  Antalya: {
    'Muratpaşa': {
      'Lara': { merkez: [36.8560, 30.7900], sokaklar: ['Lara Caddesi', 'Özgürlük Bulvarı'] },
    },
    'Alanya': {
      'Saray': { merkez: [36.5480, 31.9900], sokaklar: ['Atatürk Bulvarı', 'Yunus Emre Caddesi'], tip: 'karma' },
    },
  },
  'Eskişehir': {
    'Odunpazarı': {
      'Akarbaşı': { merkez: [39.7640, 30.5200], sokaklar: ['Atatürk Bulvarı', 'Yunus Emre Caddesi'], tip: 'mustakil' },
    },
    'Tepebaşı': {
      'Bahçelievler': { merkez: [39.7850, 30.5050], sokaklar: ['Üniversite Caddesi', 'Uluönder Sokak'] },
    },
  },
  Trabzon: {
    'Ortahisar': {
      'Kalkınma': { merkez: [40.9930, 39.7690], sokaklar: ['Farabi Caddesi', 'Adnan Kahveci Bulvarı'] },
    },
  },
  Gaziantep: {
    'Şehitkamil': {
      'İbrahimli': { merkez: [37.0850, 37.3450], sokaklar: ['Üniversite Bulvarı', 'Muammer Aksoy Bulvarı'], tip: 'site' },
    },
  },
};

module.exports = { VERI, TIPLER };
