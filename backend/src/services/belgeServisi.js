const path = require('node:path');
const PDFDocument = require('pdfkit');
const bwipjs = require('bwip-js');
const config = require('../config');
const { maskeleTc } = require('../utils/yardimci');

// Standart PDF fontları Türkçe karakterleri (ş, ğ, ı, İ) içermediği için DejaVu kullanılır.
const FONT_DIZINI = path.dirname(require.resolve('dejavu-fonts-ttf/ttf/DejaVuSans.ttf'));
const FONT = path.join(FONT_DIZINI, 'DejaVuSans.ttf');
const FONT_KALIN = path.join(FONT_DIZINI, 'DejaVuSans-Bold.ttf');

function dogrulamaAdresi(belgeNo) {
  return `${config.publicUrl}/verify.html?no=${encodeURIComponent(belgeNo)}`;
}

function tarihMetni(tarih) {
  return new Date(tarih).toLocaleDateString('tr-TR', { day: '2-digit', month: '2-digit', year: 'numeric' });
}

const RENK = { ana: '#9f1239', koyu: '#1f2937', gri: '#6b7280', cizgi: '#d1d5db', zemin: '#f3f4f6' };
const SOL = 50;
const GENISLIK = 495; // A4 genişliği (595) - iki kenar boşluğu

// Yerleşim yeri (ikametgâh) belgesini üretir ve PDF'i Buffer olarak döner.
async function belgePdfUret({ belgeNo, tarih, kullanici, yeniAdres, eskiAdres, basvuru }) {
  const adres = dogrulamaAdresi(belgeNo);
  const [barkod, qr] = await Promise.all([
    bwipjs.toBuffer({ bcid: 'code128', text: belgeNo, scale: 4, height: 11 }),
    bwipjs.toBuffer({ bcid: 'qrcode', text: adres, scale: 6 }),
  ]);

  const doc = new PDFDocument({
    size: 'A4',
    margins: { top: 40, bottom: 30, left: SOL, right: SOL },
    lang: 'tr-TR',
    info: { Title: `Yerleşim Yeri Belgesi ${belgeNo}`, Author: 'İkametgâh Adres Değişikliği Sistemi', CreationDate: tarih },
  });
  const parcalar = [];
  doc.on('data', (p) => parcalar.push(p));
  const bitti = new Promise((resolve, reject) => {
    doc.on('end', () => resolve(Buffer.concat(parcalar)));
    doc.on('error', reject);
  });

  doc.registerFont('normal', FONT);
  doc.registerFont('kalin', FONT_KALIN);

  // Gerçek bir resmî belgeyle karışmaması için arka plana soluk "ÖRNEKTİR" yazılır.
  doc.save().rotate(-40, { origin: [297, 421] }).font('kalin').fontSize(88).fillColor(RENK.koyu).fillOpacity(0.05)
    .text('ÖRNEKTİR', 0, 370, { width: 595, align: 'center', lineBreak: false }).restore();

  // Başlık
  doc.rect(0, 0, 595, 8).fill(RENK.ana);
  doc.font('kalin').fontSize(15).fillColor(RENK.koyu)
    .text('YERLEŞİM YERİ VE DİĞER ADRES BELGESİ', SOL, 38, { width: GENISLIK, align: 'center' });
  doc.font('normal').fontSize(9).fillColor(RENK.gri)
    .text('İkametgâh Adres Değişikliği Sistemi', { width: GENISLIK, align: 'center' })
    .text('CEN317 ders projesi kapsamında üretilmiş örnek belgedir, resmî geçerliliği yoktur.', { width: GENISLIK, align: 'center' });

  // Belge no / tarih / takip no kutusu
  let y = 100;
  doc.roundedRect(SOL, y, GENISLIK, 46, 4).fill(RENK.zemin);
  [['BELGE NO', belgeNo], ['DÜZENLENME TARİHİ', tarihMetni(tarih)], ['BAŞVURU TAKİP NO', basvuru.takipNo]].forEach(([etiket, deger], i) => {
    const x = SOL + 14 + i * 163;
    doc.font('normal').fontSize(7.5).fillColor(RENK.gri).text(etiket, x, y + 10, { width: 150 });
    doc.font('kalin').fontSize(10.5).fillColor(RENK.koyu).text(deger, x, y + 23, { width: 155 });
  });
  y += 66;

  // Başlıklı tablo. Satır yüksekliği metne göre hesaplanır, uzun adresler alt satıra iner.
  const tablo = (baslik, satirlar) => {
    doc.font('kalin').fontSize(10.5).fillColor(RENK.ana).text(baslik, SOL, y, { width: GENISLIK });
    y = doc.y + 5;
    for (const [etiket, deger] of satirlar) {
      doc.font('normal').fontSize(10);
      const yukseklik = Math.max(24, doc.heightOfString(deger, { width: 325 }) + 11);
      doc.lineWidth(0.5).strokeColor(RENK.cizgi).moveTo(SOL, y).lineTo(SOL + GENISLIK, y).stroke();
      doc.fillColor(RENK.gri).text(etiket, SOL + 4, y + 6, { width: 150 });
      doc.fillColor(RENK.koyu).text(deger, SOL + 165, y + 6, { width: 325 });
      y += yukseklik;
    }
    doc.moveTo(SOL, y).lineTo(SOL + GENISLIK, y).stroke();
    y += 18;
  };

  tablo('Kişi Bilgileri', [
    ['T.C. Kimlik No', maskeleTc(kullanici.tcNo)],
    ['Adı Soyadı', `${kullanici.ad} ${kullanici.soyad}`],
  ]);
  tablo('Yerleşim Yeri Adresi', [
    ['İl / İlçe', `${yeniAdres.il} / ${yeniAdres.ilce}`],
    ['Mahalle', yeniAdres.mahalle],
    ['Cadde / Sokak', yeniAdres.sokak],
    ['Bina No / Daire No', `${yeniAdres.binaNo} / ${yeniAdres.daireNo}`],
    ['Adres Kodu', yeniAdres.adresKodu],
    ['Bina Kodu', yeniAdres.binaKodu],
    ['Taşınma Tarihi', tarihMetni(basvuru.tasinmaTarihi)],
  ]);
  tablo('Önceki Adres', [['Adres', eskiAdres ? eskiAdres.metin : 'Yok (ilk adres kaydı)']]);

  // Doğrulama bölümü sayfanın altında sabit durur.
  y = 640;
  doc.roundedRect(SOL, y, GENISLIK, 130, 4).lineWidth(0.8).strokeColor(RENK.cizgi).stroke();
  doc.image(qr, SOL + 377, y + 13, { width: 104 });
  doc.font('kalin').fontSize(10.5).fillColor(RENK.koyu).text('Belge Doğrulama', SOL + 14, y + 12, { width: 340 });
  doc.font('normal').fontSize(8.5).fillColor(RENK.gri)
    .text('QR kodu okutun veya aşağıdaki adreste belge numarasını girin:', { width: 345 });
  doc.fillColor(RENK.ana).fontSize(8).text(adres, { width: 345, link: adres, underline: true });
  doc.image(barkod, SOL + 14, y + 68, { width: 230, height: 34 });
  doc.font('normal').fontSize(9).fillColor(RENK.koyu)
    .text(belgeNo, SOL + 14, y + 107, { width: 230, align: 'center', characterSpacing: 1.5 });

  doc.font('normal').fontSize(7.5).fillColor(RENK.gri)
    .text('Belge sahibi yeni bir adres değişikliği yaptığında bu belge geçerliliğini yitirir. Güncel durumu doğrulama sayfasından kontrol edin.',
      SOL, 784, { width: GENISLIK, align: 'center' });

  doc.end();
  return bitti;
}

module.exports = { belgePdfUret, dogrulamaAdresi };
