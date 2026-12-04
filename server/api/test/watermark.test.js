'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { uraiLapis, normalHp } = require('../watermark');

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
