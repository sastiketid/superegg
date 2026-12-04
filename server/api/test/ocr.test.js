const test = require('node:test');
const assert = require('node:assert/strict');
const { antreSerial } = require('../ocr');

const tunda = (ms) => new Promise((r) => setTimeout(r, ms));

test('antreSerial: tugas jalan satu per satu tanpa tumpang tindih', async () => {
  const mulai = [], selesai = [];
  await Promise.all([0, 1, 2].map((i) => antreSerial(async () => {
    mulai[i] = Date.now();
    await tunda(50);
    selesai[i] = Date.now();
  })));
  assert.ok(mulai[1] >= selesai[0]);
  assert.ok(mulai[2] >= selesai[1]);
});

test('antreSerial: fn yang melempar tidak menghentikan antrian', async () => {
  const gagal = antreSerial(async () => { throw new Error('boom'); });
  const ok = antreSerial(async () => 'lanjut');
  await assert.rejects(gagal, /boom/);
  assert.equal(await ok, 'lanjut');
});
