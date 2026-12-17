// Docker konteynerinin açılışı: tabloları kur (migrate deploy), veritabanı boşsa örnek veriyi yükle, sunucuyu başlat.
// Var olan veriye dokunmaz; sıfırlamak için: docker compose down -v
const { spawnSync } = require('node:child_process');
const path = require('node:path');

const kok = path.join(__dirname, '..');
function calistir(...args) {
  const { status } = spawnSync(process.execPath, args, { cwd: kok, stdio: 'inherit' });
  if (status !== 0) process.exit(status ?? 1);
}

calistir(require.resolve('prisma/build/index.js'), 'migrate', 'deploy');

(async () => {
  const prisma = require('../src/db');
  const bos = (await prisma.kullanici.count()) === 0;
  await prisma.$disconnect();
  if (bos) {
    console.log('Veritabanı boş, örnek veri yükleniyor...');
    calistir('prisma/seed.js');
  }
  require('../src/server');
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
