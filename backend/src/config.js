require('dotenv').config();

const config = {
  port: Number(process.env.PORT) || 3000,
  jwtSecret: process.env.JWT_SECRET,
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '8h',
  publicUrl: (process.env.PUBLIC_URL || 'http://localhost:3000').replace(/\/$/, ''),
  maxKonumSapmasiM: Number(process.env.MAX_KONUM_SAPMASI_M) || 150,
  kvkk: {
    // kvkk.html değiştiğinde artırın: kullanıcılara yeni metin bir kez daha gösterilir.
    aydinlatmaSurumu: '1.1',
    talepYanitGun: 30, // KVKK md. 13
    // Saklama süreleri (gün). Değişirse kvkk.html'deki tablo da güncellenmeli.
    saklama: { basvuruGun: 730, erisimKaydiGun: 730, talepGun: 1095, bildirimGun: 180, ekBelgeGun: 90, sakinSorusuGun: 730 },
  },
};

if (!config.jwtSecret) {
  throw new Error('JWT_SECRET tanımlı değil. .env.example dosyasını .env olarak kopyalayın.');
}

module.exports = config;
