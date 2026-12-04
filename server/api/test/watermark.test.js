'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { OpenLocationCode } = require('open-location-code');
const { uraiLapis, normalHp, gabungLapis, nilaiLokasi, jarakMeter } = require('../watermark');

// Watermark sintetis (BUKAN data sungguhan).
const CONTOH = [
  'Warung Contoh ( Bu Rina 0812-3456-7890',
  '02.12.2026 16:56',
  '-7.85393, 110.32935',
  '48WH+CQG, Area Sawah, Kec. Sewon, 55186',
].join('\n');

const dgn = (baris1, koord = '-7.85393, 110.32935') =>
  [baris1, '02.12.2026 16:56', koord, '48WH+CQG, Area Sawah, Kec. Sewon, 55186'].join('\n');

test('urai_contohConota', () => {
  assert.deepEqual(uraiLapis(CONTOH), {
    nama: 'Warung Contoh', pemilik: 'Bu Rina', hp: '081234567890',
    lat: -7.85393, long: 110.32935, waktuFoto: '02.12.2026 16:56',
    alamat: 'Area Sawah, Kec. Sewon, 55186', plusCode: '48WH+CQG',
  });
});

test('urai_hanyaNama', () => {
  const r = uraiLapis(dgn('Warung Bu Sri'));
  assert.equal(r.nama, 'Warung Bu Sri');
  assert.equal(r.pemilik, '');
  assert.equal(r.hp, '');
});

test('urai_namaPlusNomor', () => {
  const r = uraiLapis(dgn('Bu Sri 0813-1111-2222'));
  assert.equal(r.nama, 'Bu Sri');
  assert.equal(r.pemilik, 'Bu Sri');
  assert.equal(r.hp, '081311112222');
});

test('urai_namaDuaBaris', () => {
  const t = ['Angkringan Pak Kumis Jalan', 'Parangtritis ( Pak Ali 0812-0000-1111',
    '02.12.2026 16:56', '-7.85393, 110.32935', '48WH+CQG, Area Sawah'].join('\n');
  const r = uraiLapis(t);
  assert.equal(r.nama, 'Angkringan Pak Kumis Jalan Parangtritis');
  assert.equal(r.pemilik, 'Pak Ali');
  assert.equal(r.hp, '081200001111');
});

test('urai_formatNomor', () => {
  for (const n of ['+62 813-9999-0000', '62813 9999 0000', '0813 9999 0000)']) {
    assert.equal(uraiLapis(dgn('Warung Anu ( Pak Budi ' + n)).hp, '081399990000', n);
  }
  assert.equal(normalHp('+62 813-9999-0000'), '081399990000');
  assert.equal(normalHp('12345'), '');
  assert.equal(normalHp(''), '');
});

test('urai_angkaDiNamaBukanNomor', () => {
  const r = uraiLapis(dgn('Warung 99'));
  assert.equal(r.nama, 'Warung 99');
  assert.equal(r.hp, '');
});

test('urai_koordinatBerisik', () => {
  for (const k of ['-7,85393. 110.32935', '-7.8S393, 11O.32935']) {
    const r = uraiLapis(dgn('Warung A', k));
    assert.equal(r.lat, -7.85393, k);
    assert.equal(r.long, 110.32935, k);
  }
  const r = uraiLapis(dgn('Warung A', '7.85393, 110.32935'));
  assert.equal(r.lat, 7.85393); // minus hilang: tidak dibetulkan
});

test('urai_kosong', () => {
  const kosong = { nama: '', pemilik: '', hp: '', lat: null, long: null, waktuFoto: '', alamat: '', plusCode: '' };
  assert.deepEqual(uraiLapis(''), kosong);
  assert.deepEqual(uraiLapis('asdf qwer\nzxcv lorem ipsum'), kosong);
});

// ---- Gabung 3 lapis + penilaian lokasi ----
const lapis = (n, teks, keyakinan = 80) => ({ lapis: n, teks, keyakinan });

test('gabung_mayoritas', () => {
  const g = gabungLapis([
    lapis(1, CONTOH),
    lapis(2, CONTOH),
    lapis(3, CONTOH.replace('-7.85393', '-7.85398')),
  ]);
  assert.equal(g.isian.lat, -7.85393);
  assert.equal(g.isian.long, 110.32935);
  assert.equal(g.setujuKoordinat, 2);
  assert.ok(!g.ragu.includes('lat'));
  assert.ok(!g.ragu.includes('long'));
});

test('gabung_semuaBeda', () => {
  const g = gabungLapis([
    lapis(1, dgn('Warung A', '-7.85393, 110.32935'), 60),
    lapis(2, dgn('Warung A', '-7.85111, 110.32222'), 90),
    lapis(3, dgn('Warung A', '-7.85777, 110.32999'), 70),
  ]);
  assert.equal(g.isian.lat, -7.85111);
  assert.equal(g.isian.long, 110.32222);
  assert.ok(g.ragu.includes('lat') && g.ragu.includes('long'));
  assert.equal(g.setujuKoordinat, 1);
});

test('gabung_polaNamaSamaDenganPemilik', () => {
  const t = dgn('Bu Sri 0813-1111-2222');
  const g = gabungLapis([lapis(1, t), lapis(2, t), lapis(3, t)]);
  assert.equal(g.isian.nama, 'Bu Sri');
  assert.ok(g.ragu.includes('nama') && g.ragu.includes('pemilik'));
});

test('gabung_semuaKosong', () => {
  const g = gabungLapis([lapis(1, '', 0), lapis(2, '', 0), lapis(3, '', 0)]);
  assert.equal(g.isian.nama, '');
  assert.equal(g.isian.lat, null);
  assert.equal(g.setujuKoordinat, 0);
  assert.deepEqual(g.ragu, []);
  assert.deepEqual(nilaiLokasi(g.isian, g.setujuKoordinat), { yakin: false, alasan: 'tidak terbaca' });
});

const isianLok = (lat, long, plusCode) => ({ lat, long, plusCode });

test('lokasi_terverifikasi', () => {
  assert.equal(nilaiLokasi(isianLok(-7.85393, 110.32935, '48WH+CQG'), 2).yakin, true);
});

test('lokasi_plusCodeTidakCocok', () => {
  assert.deepEqual(nilaiLokasi(isianLok(-7.85393, 110.32985, '48WH+CQG'), 2),
    { yakin: false, alasan: 'kode lokasi tidak cocok' });
});

test('lokasi_tanpaPlusCode', () => {
  assert.equal(nilaiLokasi(isianLok(-7.85393, 110.32935, ''), 2).alasan, 'kode lokasi tidak terbaca');
});

test('lokasi_satuLapis', () => {
  assert.equal(nilaiLokasi(isianLok(-7.85393, 110.32935, '48WH+CQG'), 1).alasan,
    'hanya 1 dari 3 pembacaan sama');
});

test('lokasi_minusHilangRagu', () => {
  assert.equal(nilaiLokasi(isianLok(7.85393, 110.32935, '48WH+CQG'), 3).alasan, 'di luar wilayah DIY');
});

test('jarak_plusCodeContoh', () => {
  const olc = new OpenLocationCode();
  const a = olc.decode(olc.recoverNearest('48WH+CQG', -7.85393, 110.32935));
  const d = jarakMeter(a.latitudeCenter, a.longitudeCenter, -7.85393, 110.32935);
  assert.ok(d > 0 && d < 30, 'jarak ' + d);
});

// ---- Derau OCR nyata (fixture dari spike Tesseract; sintetis, bukan data sungguhan) ----
const fs = require('node:fs');
const path = require('node:path');
const baca = n => fs.readFileSync(path.join(__dirname, 'fixtures', `lapis-${n}.txt`), 'utf8');
const SEMESTINYA = {
  nama: 'Warung Contoh', pemilik: 'Bu Rina', hp: '081234567890',
  lat: -7.85393, long: 110.32935, waktuFoto: '02.12.2026 16:56',
  alamat: 'Area Sawah, Kec. Sewon, 55186', plusCode: '48WH+CQG',
};

test('urai_fixtureLapis1', () => {
  const r = uraiLapis(baca(1));
  assert.equal(r.lat, null);
  assert.equal(r.long, null);
});

test('urai_fixtureLapis2', () => {
  assert.deepEqual(uraiLapis(baca(2)), SEMESTINYA);
});

test('urai_fixtureLapis3', () => {
  assert.deepEqual(uraiLapis(baca(3)), SEMESTINYA);
});

test('gabung_fixtureSpike', () => {
  const g = gabungLapis([lapis(1, baca(1), 33.1), lapis(2, baca(2), 64.5), lapis(3, baca(3), 61.4)]);
  assert.deepEqual(g.isian, SEMESTINYA);
  for (const f of ['nama', 'pemilik', 'hp', 'alamat', 'lat', 'long']) assert.ok(!g.ragu.includes(f), f);
  assert.equal(nilaiLokasi(g.isian, g.setujuKoordinat).yakin, true);
});
