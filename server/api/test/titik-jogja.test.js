const test = require('node:test');
const assert = require('node:assert');
const { validasiTitikJogja, PENCARI_TITIK } = require('../titik-jogja');
const { normalHp } = require('../watermark');

const dasar = () => ({ pencari: 'Guntur', nama: ' Warung Bu Tini ', pemilik: 'Tini', hp: '+62 812-3456-789',
  lat: -7.85393, long: 110.32935, waktuFoto: '04/12/2026 10.00', alamat: 'Jl. A', keterangan: '',
  statusLokasi: 'Terverifikasi', fotoBase64: 'data:image/jpeg;base64,AAAA' });

test('daftar pencari', () => assert.deepStrictEqual(PENCARI_TITIK, ['Guntur', 'Sakha']));
test('pencari tidak dikenal', () => {
  const r = validasiTitikJogja({ ...dasar(), pencari: 'Budi' });
  assert.deepStrictEqual(r, { ok: false, pesan: 'Pencari titik tidak dikenal.' });
});
test('nama kosong', () => assert.strictEqual(validasiTitikJogja({ ...dasar(), nama: '  ' }).pesan, 'Nama warung wajib diisi.'));
test('lokasi tidak valid', () => {
  for (const [lat, long] of [[0, 0], [NaN, 110], ['x', 'y'], [undefined, undefined]])
    assert.strictEqual(validasiTitikJogja({ ...dasar(), lat, long }).pesan, 'Lokasi tidak valid.');
});
test('foto wajib', () => assert.strictEqual(validasiTitikJogja({ ...dasar(), fotoBase64: 'abc' }).pesan, 'Foto wajib ada.'));
test('statusLokasi dipaksa', () => {
  assert.strictEqual(validasiTitikJogja({ ...dasar(), statusLokasi: 'apa saja' }).nilai.statusLokasi, 'Dicek manual');
  assert.strictEqual(validasiTitikJogja({ ...dasar(), statusLokasi: 'Dicek manual' }).nilai.statusLokasi, 'Dicek manual');
  assert.strictEqual(validasiTitikJogja(dasar()).nilai.statusLokasi, 'Terverifikasi');
});
test('nilai valid', () => {
  const r = validasiTitikJogja(dasar());
  assert.strictEqual(r.ok, true);
  assert.strictEqual(r.nilai.latlong, '-7.853930, 110.329350');
  assert.strictEqual(r.nilai.nama, 'Warung Bu Tini');
  assert.strictEqual(r.nilai.hp, normalHp('+62 812-3456-789'));
});

test('validasi_hpRumahDisimpan', () => {
  const r = validasiTitikJogja({ ...dasar(), hp: ' 0274   123456 ' });
  assert.strictEqual(r.ok, true);
  assert.strictEqual(r.nilai.hp, '0274 123456');
});
test('validasi_hpTerlaluPendek', () => {
  assert.deepStrictEqual(validasiTitikJogja({ ...dasar(), hp: '123' }), { ok: false, pesan: 'No WA tidak valid.' });
});
test('validasi_hpKosong', () => assert.strictEqual(validasiTitikJogja({ ...dasar(), hp: '' }).nilai.hp, ''));

test('validasi_statusGpsLangsung', () => {
  assert.strictEqual(validasiTitikJogja({ ...dasar(), statusLokasi: 'GPS langsung' }).nilai.statusLokasi, 'GPS langsung');
});
