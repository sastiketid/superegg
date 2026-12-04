// OCR watermark foto: 3 lapis pra-proses ImageMagick -> Tesseract (TSV).
// Jalan di kontainer api (alpine: tesseract-ocr + imagemagick). Satu OCR pada satu waktu (antreSerial)
// supaya memori kontainer (256m) tidak jebol.
const { spawn } = require('node:child_process');

// Tiap lapis: argumen ImageMagick (setelah `- -colorspace Gray -resize 200%`) + mode segmentasi Tesseract.
const LAPIS = [
  { magick: ['-negate'], psm: 6 },
  { magick: ['-threshold', '75%', '-negate'], psm: 6 },
  { magick: ['-threshold', '60%', '-negate'], psm: 4 },
];

const TIMEOUT_LAPIS_MS = 6000;
const TIMEOUT_TOTAL_MS = 20000;
const BATAS_ANTRE_MS = 35000; // klien menyerah di 40 dtk; job yang menunggu antrean lebih lama dari ini dilewati

// Batas sumber daya ImageMagick (foto tak tepercaya dari endpoint publik). Dipasang lewat env DAN argumen -limit.
const BATAS_MAGICK = { WIDTH: '4000', HEIGHT: '4000', AREA: '16MP', MEMORY: '128MiB', MAP: '128MiB', DISK: '0' };
const ARG_LIMIT = Object.entries(BATAS_MAGICK).flatMap(([k, v]) => ['-limit', k.toLowerCase(), v]);

// Env minimal untuk proses anak: tanpa PGPASSWORD / API_KEY / SYNC_SECRET.
function envAnak(env = process.env) {
  const e = { PATH: env.PATH, OMP_THREAD_LIMIT: env.OMP_THREAD_LIMIT || '1' };
  for (const [k, v] of Object.entries(BATAS_MAGICK)) e['MAGICK_' + k + '_LIMIT'] = v;
  return e;
}

let ekor = Promise.resolve();
function antreSerial(fn) {
  const hasil = ekor.then(() => fn());
  ekor = hasil.catch(() => {});
  return hasil;
}

// Susun ulang teks per baris dari keluaran TSV Tesseract; keyakinan = rata-rata conf kata (>= 0).
function dariTsv(tsv) {
  const baris = new Map();
  let jumlah = 0, n = 0;
  for (const ln of tsv.split('\n').slice(1)) {
    const k = ln.split('\t');
    if (k.length < 12 || k[0] !== '5') continue;
    const teks = k.slice(11).join('\t').trim();
    const conf = parseFloat(k[10]);
    if (!teks || !(conf >= 0)) continue;
    const kunci = `${k[2]}.${k[3]}.${k[4]}`;
    if (!baris.has(kunci)) baris.set(kunci, []);
    baris.get(kunci).push(teks);
    jumlah += conf; n++;
  }
  return { teks: [...baris.values()].map((w) => w.join(' ')).join('\n'), keyakinan: n ? jumlah / n : 0 };
}

function jalankanLapis(jpeg, lapis, batasMs) {
  return new Promise((resolve, reject) => {
    const im = spawn('magick', [...ARG_LIMIT, 'jpeg:-', '-colorspace', 'Gray', '-resize', '200%', ...lapis.magick, 'png:-'],
      { stdio: ['pipe', 'pipe', 'ignore'], env: envAnak() });
    const ts = spawn('tesseract', ['stdin', 'stdout', '-l', 'eng', '--psm', String(lapis.psm), 'tsv'],
      { stdio: ['pipe', 'pipe', 'ignore'], env: envAnak() });
    const potongan = [];
    let selesai = false;
    const akhir = (err, nilai) => {
      if (selesai) return;
      selesai = true;
      clearTimeout(timer);
      im.kill('SIGKILL'); ts.kill('SIGKILL');
      err ? reject(err) : resolve(nilai);
    };
    const timer = setTimeout(() => akhir(new Error('timeout')), batasMs);
    for (const p of [im, ts]) p.on('error', akhir);
    im.stdin.on('error', () => {});
    ts.stdin.on('error', () => {});
    im.stdout.pipe(ts.stdin);
    ts.stdout.on('data', (d) => potongan.push(d));
    ts.on('close', (kode) => kode === 0 ? akhir(null, dariTsv(Buffer.concat(potongan).toString('utf8'))) : akhir(new Error('tesseract ' + kode)));
    im.on('close', (kode) => { if (kode !== 0) akhir(new Error('magick ' + kode)); });
    im.stdin.end(jpeg);
  });
}

// Tidak pernah melempar: lapis gagal -> { teks: '', keyakinan: 0 }.
// opsi (untuk tes): sekarang() = jam, jalankan = pengganti jalankanLapis.
function bacaTigaLapis(jpeg, opsi = {}) {
  const sekarang = opsi.sekarang || Date.now;
  const jalankan = opsi.jalankan || jalankanLapis;
  const masuk = sekarang();
  return antreSerial(async () => {
    const mulai = sekarang();
    if (mulai - masuk > BATAS_ANTRE_MS) return LAPIS.map((_, i) => ({ lapis: i + 1, teks: '', keyakinan: 0 }));
    const hasil = [];
    for (let i = 0; i < LAPIS.length; i++) {
      const sisa = TIMEOUT_TOTAL_MS - (sekarang() - mulai);
      let r = { teks: '', keyakinan: 0 };
      if (sisa > 0) {
        try { r = await jalankan(jpeg, LAPIS[i], Math.min(TIMEOUT_LAPIS_MS, sisa)); } catch { /* biarkan kosong */ }
      }
      hasil.push({ lapis: i + 1, teks: r.teks, keyakinan: r.keyakinan });
    }
    return hasil;
  });
}

module.exports = { bacaTigaLapis, antreSerial, LAPIS, envAnak };
