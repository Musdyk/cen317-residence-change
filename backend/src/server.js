const config = require('./config');
const app = require('./app');
const { suresiDolanlariImhaEt } = require('./services/kvkkServisi');

// Saklama süresi dolan kişisel veriler açılışta ve günde bir kez silinir.
async function imha() {
  try {
    const silinen = await suresiDolanlariImhaEt();
    if (Object.values(silinen).some((n) => n > 0)) console.log('Süresi dolan veriler silindi:', silinen);
  } catch (err) {
    console.error('Süresi dolan veriler silinemedi:', err.name, err.code ?? '');
  }
}

app.listen(config.port, () => {
  imha();
  setInterval(imha, 24 * 60 * 60 * 1000);
  console.log(`Sunucu çalışıyor: http://localhost:${config.port}`);
});
