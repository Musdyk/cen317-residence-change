const path = require('node:path');
const express = require('express');
const { hataYakalayici, nulKarakterEngelle, bulunamadi } = require('./middleware/hata');
const { guvenlikBasliklari } = require('./middleware/guvenlik');

const app = express();

app.use(guvenlikBasliklari);
app.use(express.json({ limit: '100kb' }));
app.use(nulKarakterEngelle);

app.get('/api/saglik', (_req, res) => res.json({ durum: 'ok' }));
app.use('/api/auth', require('./routes/auth'));
app.use('/api/adres', require('./routes/adres'));
app.use('/api/basvurular', require('./routes/basvuru'));
app.use('/api/admin', require('./routes/admin'));
app.use('/api/kvkk', require('./routes/kvkk'));
app.use('/api', require('./routes/bildirim'));
app.use('/api', require('./routes/belge'));
app.use('/api', bulunamadi);

// Ön yüz dosyaları (login.html, verify.html ...) aynı sunucudan servis edilir;
// böylece QR koddaki bağlantı doğrudan çalışır ve CORS ayarı gerekmez.
const ON_YUZ = path.join(__dirname, '..', '..');
// backend/ klasörü de aynı dizinde olduğu için tüm dizin açılmaz, yalnızca aşağıdakiler sunulur.
const SAYFALAR = ['login', 'application', 'tracking', 'admin', 'verify', 'verilerim', 'talepler', 'kvkk'];
app.use('/css', express.static(path.join(ON_YUZ, 'css')));
app.use('/js', express.static(path.join(ON_YUZ, 'js')));
app.get('/', (_req, res) => res.sendFile('login.html', { root: ON_YUZ }));
for (const sayfa of SAYFALAR) {
  app.get(`/${sayfa}.html`, (_req, res) => res.sendFile(`${sayfa}.html`, { root: ON_YUZ }));
}
app.use((_req, res) => res.status(404).type('text').send('Sayfa bulunamadı.'));

app.use(hataYakalayici);

module.exports = app;
