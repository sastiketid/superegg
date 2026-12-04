// Alat cek manual OCR: node cek-ocr.js foto.jpg [--payload]
// Memotong 40% bawah foto, lalu OCR 3 lapis (atau --payload: cetak JSON aksi bacaWatermarkJogja).
const { execFileSync } = require('node:child_process');

const args = process.argv.slice(2);
const payload = args.includes('--payload');
const berkas = args.find((a) => !a.startsWith('--'));
if (!berkas) { console.error('pakai: node cek-ocr.js foto.jpg [--payload]'); process.exit(1); }

const potong = execFileSync('magick', [berkas, '-gravity', 'South', '-crop', '100%x40%+0+0', '+repage', 'jpeg:-'],
  { maxBuffer: 64 * 1024 * 1024 });

if (payload) {
  console.log(JSON.stringify({ action: 'bacaWatermarkJogja', data: { potongan: 'data:image/jpeg;base64,' + potong.toString('base64') } }));
} else {
  const { bacaTigaLapis } = require('./ocr');
  const t0 = Date.now();
  bacaTigaLapis(potong).then((hasil) => {
    const ms = Date.now() - t0;
    for (const l of hasil) console.log(`--- lapis ${l.lapis} (keyakinan ${l.keyakinan.toFixed(1)}) ---\n${l.teks}\n`);
    console.log(`total ${ms} ms`);
  });
}
