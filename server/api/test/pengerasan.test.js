const test = require('node:test');
const assert = require('node:assert/strict');
const { potonganJpegValid } = require('../titik-jogja');
const { envAnak, bacaTigaLapis } = require('../ocr');

test('potongan_bukanJpegDitolak', () => {
  assert.equal(potonganJpegValid(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a])), false);
  assert.equal(potonganJpegValid(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>')), false);
  assert.equal(potonganJpegValid(Buffer.from('text:/etc/passwd')), false);
  assert.equal(potonganJpegValid(Buffer.from([0xff, 0xd8])), false);
  assert.equal(potonganJpegValid(Buffer.alloc(0)), false);
  assert.equal(potonganJpegValid('bukan buffer'), false);
  assert.equal(potonganJpegValid(Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00])), true);
});

test('envAnak: tanpa rahasia, hanya PATH + OMP + MAGICK_*', () => {
  const e = envAnak({ PATH: '/usr/bin', OMP_THREAD_LIMIT: '1', PGPASSWORD: 'x', API_KEY: 'y', SYNC_SECRET: 'z', MAGICK_WIDTH_LIMIT: '9999' });
  assert.equal(e.PGPASSWORD, undefined);
  assert.equal(e.API_KEY, undefined);
  assert.equal(e.SYNC_SECRET, undefined);
  assert.equal(e.PATH, '/usr/bin');
  assert.equal(e.OMP_THREAD_LIMIT, '1');
  assert.equal(e.MAGICK_WIDTH_LIMIT, '4000'); // batas tetap, tidak bisa dilonggarkan dari env induk
  assert.equal(e.MAGICK_DISK_LIMIT, '0');
  assert.deepEqual(Object.keys(e).filter((k) => !['PATH', 'OMP_THREAD_LIMIT'].includes(k) && !k.startsWith('MAGICK_')), []);
});

test('antre_kadaluarsaDilewati', async () => {
  let t = 1000, dipanggil = 0;
  const jalankan = async () => { dipanggil++; return { teks: 'x', keyakinan: 50 }; };
  const buf = Buffer.from([0xff, 0xd8, 0xff]);
  const p1 = bacaTigaLapis(buf, { sekarang: () => t, jalankan: async () => { t += 36000; return { teks: 'a', keyakinan: 1 }; } });
  const p2 = bacaTigaLapis(buf, { sekarang: () => t, jalankan });
  assert.equal((await p1)[0].teks, 'a'); // job pertama jalan normal lewat stub
  const h2 = await p2;
  assert.equal(dipanggil, 0);
  assert.equal(h2.length, 3);
  assert.ok(h2.every((x) => x.teks === '' && x.keyakinan === 0));
});
