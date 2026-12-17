// adres-osm.json'u OpenStreetMap'ten yeniden üretir. Dosya repoda olduğu için kurulumda gerekmez.
//   node prisma/osm-indir.js                      internetten indirir (Overpass sunucusu yoğunsa uzun sürer)
//   node prisma/osm-indir.js --yalnizca-onbellek  yalnızca daha önce inenlerle dosyayı yazar
// Bina konumu ve sokak adı gerçek. Kapı numarası OSM'de yoksa sokak boyunca verilir (bir taraf tek, karşısı çift),
// daire sayısı kat/taban alanından tahmin edilir. İnmeyen mahalleler adres-verisi.js'teki yapay veriyle kalır.
// Veri: © OpenStreetMap katkıda bulunanlar, ODbL 1.0
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { VERI, SINIR } = require('./adres-verisi');

const MAHALLELER = Object.entries(VERI).flatMap(([il, ilceler]) =>
  Object.entries(ilceler).flatMap(([ilce, mahalleler]) => Object.keys(mahalleler).map((m) => [il, ilce, m])));
const YALNIZCA_ONBELLEK = process.argv.includes('--yalnizca-onbellek');

const SUNUCULAR = ['https://overpass-api.de/api/interpreter', 'https://maps.mail.ru/osm/tools/overpass/api/interpreter'];
// yarıda kalırsa kaldığı yerden devam etsin diye
const ONBELLEK = path.join(os.tmpdir(), 'cen317-osm');
const CIKTI = path.join(__dirname, 'adres-osm.json');
const SOKAK_MESAFE_M = 45; // binanın bağlanacağı sokağa en çok uzaklığı
const EN_KUCUK_TABAN_M2 = 50; // daha küçük yapılar (depo, trafo vb.) alınmaz

const bekle = (ms) => new Promise((r) => setTimeout(r, ms));
const kacis = (s) => s.replace(/[\\"]/g, '\\$&');

function sorgu(il, ilce, mahalle) {
  return `[out:json][timeout:120];
area["boundary"="administrative"]["admin_level"="4"]["name"="${kacis(il)}"]->.il;
rel(area.il)["boundary"="administrative"]["admin_level"="6"]["name"="${kacis(ilce)}"];
map_to_area->.ilce;
rel(area.ilce)["boundary"="administrative"]["admin_level"="8"]["name"~"^${kacis(mahalle)}( Mahallesi)?$"];
out tags;
map_to_area->.m;
way(area.m)["highway"~"^(primary|secondary|tertiary|residential|living_street|unclassified)$"]["name"];
out geom;
way(area.m)["building"~"^(apartments|residential|house|detached|semidetached_house|terrace|yes)$"][!"amenity"][!"shop"][!"office"][!"tourism"][!"name"]->.b;
(
  nwr(area.m)["amenity"~"^(university|college|school|kindergarten|hospital|clinic|place_of_worship|police|fire_station)$"];
  nwr(area.m)["landuse"~"^(commercial|industrial|retail|military|cemetery|religious|construction|railway)$"];
  nwr(area.m)["leisure"~"^(park|stadium|sports_centre)$"];
)->.x;
.x map_to_area->.xa;
way.b(area.xa)->.disari;
(.b; - .disari;);
out bb tags;`;
}

async function sunucudanIndir(sunucu, q) {
  const r = await fetch(sunucu, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'User-Agent': 'cen317-adres-ornek/1.0' },
    body: new URLSearchParams({ data: q }),
    signal: AbortSignal.timeout(180000),
  });
  const metin = await r.text();
  if (r.ok && metin.startsWith('{')) return JSON.parse(metin);
  throw new Error(`HTTP ${r.status} ${metin.slice(0, 80).replace(/\s+/g, ' ')}`);
}

async function indir(q) {
  const dosya = path.join(ONBELLEK, `${crypto.createHash('sha1').update(q).digest('hex')}.json`);
  if (fs.existsSync(dosya)) return JSON.parse(fs.readFileSync(dosya, 'utf8'));
  if (YALNIZCA_ONBELLEK) return null;
  let bekleme = 15000;
  for (let tur = 1; ; tur++) {
    for (const sunucu of SUNUCULAR) {
      try {
        const veri = await sunucudanIndir(sunucu, q);
        fs.mkdirSync(ONBELLEK, { recursive: true });
        fs.writeFileSync(dosya, JSON.stringify(veri));
        return veri;
      } catch (e) {
        if (tur >= 6 && sunucu === SUNUCULAR.at(-1)) throw new Error(`Overpass'tan veri alınamadı: ${e.message}`);
      }
    }
    process.stdout.write(` (sunucular meşgul, ${bekleme / 1000} sn) `);
    await bekle(bekleme);
    bekleme = Math.min(bekleme * 2, 240000);
  }
}

// Mahalle merkezine göre metre cinsinden düzlem koordinatı
function duzlem(merkez) {
  const kx = 111320 * Math.cos((merkez.lat * Math.PI) / 180);
  return (lat, lon) => ({ x: (lon - merkez.lon) * kx, y: (lat - merkez.lat) * 110574 });
}

// p noktasının ab doğru parçasına en yakın noktası
function enYakin(p, a, b) {
  const dx = b.x - a.x, dy = b.y - a.y;
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy || 1)));
  const q = { x: a.x + t * dx, y: a.y + t * dy };
  return { q, d: Math.hypot(p.x - q.x, p.y - q.y), dx, dy };
}

const sade = (s) => s.toLocaleLowerCase('tr').replace(/\s+/g, ' ').replace(/\bsk\.?$/, 'sokak').replace(/\bcd\.?$/, 'caddesi').trim();

function daireSayisi(t, tabanM2) {
  const kat = parseInt(t['building:levels'], 10);
  const daire = parseInt(t['building:flats'], 10);
  if (daire > 0) return Math.min(daire, 40);
  if (['house', 'detached', 'semidetached_house', 'terrace'].includes(t.building)) return 1;
  if (kat > 0) return kat <= 1 ? 1 : Math.min(kat * 2, 40);
  const tahmin = tabanM2 < 110 ? 1 : tabanM2 < 250 ? 4 : tabanM2 < 500 ? 8 : 12;
  return t.building === 'apartments' ? Math.max(tahmin, 6) : tahmin;
}

function isle(veri) {
  const mahalleKaydi = veri.elements.find((e) => e.type === 'relation');
  const yollar = veri.elements.filter((e) => e.type === 'way' && e.tags?.highway && e.geometry);
  const binalar = veri.elements.filter((e) => e.tags?.building && e.bounds);
  if (!mahalleKaydi) return null;

  const tumNoktalar = yollar.flatMap((y) => y.geometry);
  const merkez = tumNoktalar.length
    ? { lat: tumNoktalar.reduce((s, p) => s + p.lat, 0) / tumNoktalar.length, lon: tumNoktalar.reduce((s, p) => s + p.lon, 0) / tumNoktalar.length }
    : { lat: 0, lon: 0 };
  const xy = duzlem(merkez);

  // Sokaklar: aynı adlı yol parçaları birleştirilir, sokağın ana doğrultusu bulunur.
  const sokaklar = new Map();
  for (const y of yollar) {
    const s = sokaklar.get(y.tags.name) ?? { ad: y.tags.name, parcalar: [], adaylar: [] };
    s.parcalar.push(y.geometry.map((p) => xy(p.lat, p.lon)));
    sokaklar.set(y.tags.name, s);
  }
  for (const s of sokaklar.values()) {
    const n = s.parcalar.flat();
    const o = { x: n.reduce((a, p) => a + p.x, 0) / n.length, y: n.reduce((a, p) => a + p.y, 0) / n.length };
    // En uzak iki nokta arası doğrultu, basit ve yeterli
    let yon = { x: 1, y: 0 }, enUzun = 0;
    for (const p of n) {
      const d = Math.hypot(p.x - o.x, p.y - o.y);
      if (d > enUzun) { enUzun = d; yon = { x: (p.x - o.x) / d, y: (p.y - o.y) / d }; }
    }
    Object.assign(s, { o, yon });
  }

  // Her bina en yakın sokağa bağlanır.
  for (const b of binalar) {
    const { minlat, maxlat, minlon, maxlon } = b.bounds;
    const lat = (minlat + maxlat) / 2, lon = (minlon + maxlon) / 2;
    const a = xy(minlat, minlon), c = xy(maxlat, maxlon);
    const taban = Math.abs(c.x - a.x) * Math.abs(c.y - a.y) * 0.7; // sınır kutusu alanı, binadan biraz büyüktür
    if (taban < EN_KUCUK_TABAN_M2) continue;
    const p = xy(lat, lon);
    let en = null;
    for (const s of sokaklar.values()) {
      for (const parca of s.parcalar) {
        for (let i = 1; i < parca.length; i++) {
          const r = enYakin(p, parca[i - 1], parca[i]);
          if (!en || r.d < en.d) en = { ...r, s };
        }
      }
    }
    if (!en || en.d > SOKAK_MESAFE_M) continue;
    // Parça yönü sokağın ana doğrultusuna çevrilir; binanın hangi tarafta olduğu çapraz çarpımla bulunur.
    const isaret = en.dx * en.s.yon.x + en.dy * en.s.yon.y < 0 ? -1 : 1;
    const taraf = isaret * (en.dx * (p.y - en.q.y) - en.dy * (p.x - en.q.x)) >= 0 ? 'sol' : 'sag';
    const t = (p.x - en.s.o.x) * en.s.yon.x + (p.y - en.s.o.y) * en.s.yon.y;
    const osmNo = b.tags['addr:housenumber'] && b.tags['addr:street'] && sade(b.tags['addr:street']) === sade(en.s.ad)
      ? b.tags['addr:housenumber'].trim() : null;
    en.s.adaylar.push({ id: b.id, enlem: +lat.toFixed(6), boylam: +lon.toFixed(6), t, taraf, osmNo, daire: daireSayisi(b.tags, taban) });
  }

  // Numaralar: OSM'deki korunur, diğerleri sokak boyunca sol taraf tek, sağ taraf çift.
  for (const s of sokaklar.values()) {
    const kullanilan = new Set(s.adaylar.filter((a) => a.osmNo).map((a) => a.osmNo));
    for (const [taraf, ilk] of [['sol', 1], ['sag', 2]]) {
      let no = ilk;
      for (const a of s.adaylar.filter((x) => x.taraf === taraf).sort((x, y) => x.t - y.t)) {
        if (a.osmNo) continue;
        while (kullanilan.has(String(no))) no += 2;
        a.no = String(no);
        no += 2;
      }
    }
    for (const a of s.adaylar) if (a.osmNo) a.no = a.osmNo;
  }

  // En çok binası olan sokaklar alınır; her sokaktan binalar sokak boyunca eşit aralıklarla seçilir.
  const secilen = [...sokaklar.values()]
    .filter((s) => s.adaylar.length >= 3)
    .sort((a, b) => b.adaylar.length - a.adaylar.length || a.ad.localeCompare(b.ad, 'tr'))
    .slice(0, SINIR.sokak)
    .map((s) => {
      const sirali = [...s.adaylar].sort((a, b) => a.t - b.t);
      const adet = Math.min(SINIR.sokakBasinaBina, sirali.length);
      const alinan = Array.from({ length: adet }, (_, i) => sirali[Math.floor((i * sirali.length) / adet)]);
      return {
        ad: s.ad,
        binalar: alinan
          .sort((a, b) => parseInt(a.no, 10) - parseInt(b.no, 10) || a.no.localeCompare(b.no, 'tr'))
          .map(({ no, enlem, boylam, daire, osmNo, id }) => ({ no, enlem, boylam, daire, osm: id, ...(osmNo && { osmNo: true }) })),
      };
    });

  return { osmId: mahalleKaydi.id, osmAd: mahalleKaydi.tags.name, sokaklar: secilen };
}

async function main() {
  const sonuc = [];
  const sorunlu = [];
  for (const [il, ilce, mahalle] of MAHALLELER) {
    process.stdout.write(`${il} / ${ilce} / ${mahalle} ...`);
    const veri = await indir(sorgu(il, ilce, mahalle));
    if (!veri) {
      console.log(' inmemiş, yapay veriyle kalır');
      continue;
    }
    const m = isle(veri);
    if (!m) {
      sorunlu.push(`${il}/${ilce}/${mahalle}: OSM'de bu adla mahalle bulunamadı, yapay veriyle kalır`);
      console.log(' BULUNAMADI');
    } else {
      const bina = m.sokaklar.reduce((n, s) => n + s.binalar.length, 0);
      const daire = m.sokaklar.reduce((n, s) => n + s.binalar.reduce((k, b) => k + b.daire, 0), 0);
      console.log(` ${m.osmAd}: ${m.sokaklar.length} sokak, ${bina} bina, ${daire} daire`);
      if (bina < 10) sorunlu.push(`${il}/${ilce}/${mahalle}: yalnızca ${bina} bina`);
      sonuc.push({ il, ilce, mahalle, ...m });
    }
    if (!YALNIZCA_ONBELLEK) await bekle(3000); // ortak sunucuya yük bindirmemek için
  }
  fs.writeFileSync(CIKTI, `${JSON.stringify({
    kaynak: '© OpenStreetMap katkıda bulunanlar, ODbL 1.0. Kapı numaraları OSM\'de yoksa, daire sayıları her zaman üretilmiştir.',
    indirme: new Date().toISOString().slice(0, 10),
    mahalleler: sonuc,
  }, null, 1)}\n`);
  console.log(`\nYazıldı: ${path.relative(process.cwd(), CIKTI)}`);
  if (sorunlu.length) {
    console.log('\nDikkat:');
    for (const s of sorunlu) console.log(`  - ${s}`);
    process.exitCode = 2;
  }
}

main().catch((e) => { console.error(e); process.exit(1); });
