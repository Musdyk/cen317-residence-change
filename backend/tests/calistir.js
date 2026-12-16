// Testleri ayrı bir veritabanında çalıştırır: .env'deki veritabanı adının sonuna "_test" eklenir.
// Geliştirme veritabanına hiç dokunulmaz. Kullanım: npm test
require('dotenv').config({ quiet: true });
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const kok = path.join(__dirname, '..');
const url = new URL(process.env.DATABASE_URL);
if (!url.pathname.endsWith('_test')) url.pathname += '_test';

const env = {
  ...process.env,
  DATABASE_URL: url.toString(),
  JWT_SECRET: 'yalnizca-testler-icin',
  PUBLIC_URL: 'http://localhost:3000',
  MAX_KONUM_SAPMASI_M: '150',
};

function calistir(...args) {
  const { status } = spawnSync(process.execPath, args, { cwd: kok, env, stdio: 'inherit' });
  if (status !== 0) process.exit(status ?? 1);
}

calistir(require.resolve('prisma/build/index.js'), 'migrate', 'deploy');
calistir('prisma/seed.js');
calistir('--test', '--test-concurrency=1', 'tests/api.test.js');
