'use strict';
// Pengurai teks OCR watermark kamera Conota (Titik Jogja). Fungsi murni, tanpa I/O.

const { OpenLocationCode } = require('open-location-code');

const RE_WAKTU = /(\d{1,2})\s*[./-]\s*(\d{1,2})\s*[./-]\s*(\d{4})\s+(\d{1,2})\s*[:.]\s*(\d{2})/;
// Token mirip angka: O->0, S->5, l/I->1 diperbaiki setelah cocok.
const D = '[0-9OoSsIl|]';
const RE_KOORD = new RegExp(
  `([-−–]?)\\s*(${D}{1,2})\\s*[.,]\\s*(${D}{3,7})\\s*[,;.]\\s*(${D}{2,3})\\s*[.,]\\s*(${D}{3,7})`);
const PC = '[23456789CFGHJMPQRVWX]';
const RE_PLUS = new RegExp(`(?<![A-Z0-9])${PC}{4}\\+${PC}{2,3}(?![A-Z0-9])`);
const RE_HP = /(?<!\d)(?:\+\s*62|62|0)[\s.-]*8(?:[\s.-]*\d){7,11}(?!\d)/;
const RE_JUNK_UJUNG = /^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu;

// Buang tanda baca/derau di awal & akhir (tanda baca di tengah dipertahankan).
const bersihkan = s => rapikan(s).replace(RE_JUNK_UJUNG, '');
// Baris berderau: tak punya satu pun deret huruf/angka >= 3 karakter.
const barisBerisi = b => /[\p{L}\p{N}]{3,}/u.test(b);

const KOSONG = () => ({ nama: '', pemilik: '', hp: '', lat: null, long: null, waktuFoto: '', alamat: '', plusCode: '' });

const rapikan = s => String(s || '').replace(/\s+/g, ' ').trim();

// Nomor HP -> "08…" (digit saja) atau '' bila bukan nomor ponsel Indonesia yang masuk akal.
function normalHp(s) {
  let d = String(s || '').replace(/\D/g, '');
  if (d.startsWith('628')) d = '0' + d.slice(2);
  return /^08\d{7,12}$/.test(d) ? d : '';
}

function perbaikiAngka(t) {
  return t.replace(/[Oo]/g, '0').replace(/[Ss]/g, '5').replace(/[lI|]/g, '1');
}

function uraiKoordinat(teks) {
  const m = teks.match(RE_KOORD);
  if (!m) return { lat: null, long: null };
  const neg = m[1] ? '-' : '';
  const lat = parseFloat(`${neg}${perbaikiAngka(m[2])}.${perbaikiAngka(m[3])}`);
  const long = parseFloat(`${perbaikiAngka(m[4])}.${perbaikiAngka(m[5])}`);
  return isNaN(lat) || isNaN(long) ? { lat: null, long: null } : { lat, long };
}

// Baris pertama -> { nama, pemilik, hp } menurut tabel 4 pola (spek §2).
function uraiBarisPertama(baris) {
  const out = { nama: '', pemilik: '', hp: '' };
  let s = rapikan(baris);
  if (!s) return out;
  const mh = s.match(RE_HP);
  if (mh) {
    out.hp = normalHp(mh[0]);
    if (out.hp) s = s.slice(0, mh.index) + ' ' + s.slice(mh.index + mh[0].length);
  }
  s = rapikan(s.replace(/\)\s*$/, '').replace(/\)\s*$/, ''));
  const k = s.indexOf('(');
  if (k >= 0) {
    out.nama = bersihkan(s.slice(0, k));
    out.pemilik = bersihkan(s.slice(k + 1).replace(/\)/g, ''));
  } else {
    out.nama = bersihkan(s);
    if (out.hp) out.pemilik = out.nama; // pola "nama + nomor": tak bisa dibedakan, diisi sama
  }
  return out;
}

// Teks OCR satu lapis -> isian. Kosong = '' (lat/long: null).
function uraiLapis(teks) {
  const out = KOSONG();
  const baris = String(teks || '').split(/\r?\n/).map(b => b.trim()).filter(Boolean);
  if (!baris.length) return out;

  const iWaktu = baris.findIndex(b => RE_WAKTU.test(b));
  if (iWaktu >= 0) {
    const m = baris[iWaktu].match(RE_WAKTU);
    out.waktuFoto = `${m[1].padStart(2, '0')}.${m[2].padStart(2, '0')}.${m[3]} ${m[4].padStart(2, '0')}:${m[5]}`;
  }

  // Koordinat: cari di baris selain baris waktu.
  let iKoord = -1;
  for (let i = 0; i < baris.length; i++) {
    if (i === iWaktu) continue;
    const k = uraiKoordinat(baris[i]);
    if (k.lat !== null) { out.lat = k.lat; out.long = k.long; iKoord = i; break; }
  }

  // Plus Code + alamat (sisa baris itu dan baris-baris sesudahnya).
  const iPlus = baris.findIndex(b => RE_PLUS.test(b));
  if (iPlus >= 0) {
    const m = baris[iPlus].match(RE_PLUS);
    out.plusCode = m[0];
    // Alamat = sisa baris Plus Code saja (baris sesudahnya biasanya derau).
    out.alamat = bersihkan(baris[iPlus].slice(0, m.index) + ' ' + baris[iPlus].slice(m.index + m[0].length));
  }

  // Baris pertama = semua baris di atas jangkar (waktu, atau koordinat/Plus Code bila waktu tak terbaca).
  const jangkar = [iWaktu, iKoord, iPlus].filter(i => i >= 0);
  if (jangkar.length) {
    const semua = baris.slice(0, Math.min(...jangkar));
    const berisi = semua.filter(barisBerisi);
    const atas = (berisi.length ? berisi : semua).join(' ');
    Object.assign(out, uraiBarisPertama(atas));
  }
  return out;
}

// ---- Gabung 3 lapis (konsensus) ----

const OLC = new OpenLocationCode();
const BATAS_DIY = { latMin: -8.25, latMax: -7.50, longMin: 110.00, longMax: 110.85 };
const JARAK_PLUS_CODE_MAKS = 30; // meter

// Nilai yang sama di >= 2 kandidat menang; bila tidak ada, kandidat keyakinan tertinggi + ragu.
// kandidat: [{nilai, keyakinan}] (sudah tanpa yang kosong).
function konsensus(kandidat, kunci = x => String(x)) {
  if (!kandidat.length) return { nilai: null, jumlah: 0, ragu: false };
  const grup = new Map();
  for (const k of kandidat) {
    const g = grup.get(kunci(k.nilai)) || { nilai: k.nilai, jumlah: 0, yakin: -1 };
    g.jumlah++;
    g.yakin = Math.max(g.yakin, k.keyakinan);
    grup.set(kunci(k.nilai), g);
  }
  const urut = [...grup.values()].sort((a, b) => b.jumlah - a.jumlah || b.yakin - a.yakin);
  if (urut[0].jumlah >= 2) return { nilai: urut[0].nilai, jumlah: urut[0].jumlah, ragu: false };
  const terbaik = kandidat.reduce((a, b) => (b.keyakinan > a.keyakinan ? b : a));
  return { nilai: terbaik.nilai, jumlah: 1, ragu: true };
}

// lapis: [{lapis, teks, keyakinan}] -> { isian, ragu: [namaIsian], setujuKoordinat }
function gabungLapis(lapisan) {
  const hasil = (lapisan || []).map(l => ({ r: uraiLapis(l.teks), keyakinan: Number(l.keyakinan) || 0 }));
  const isian = KOSONG();
  const ragu = [];

  for (const f of ['nama', 'pemilik', 'hp', 'waktuFoto', 'alamat', 'plusCode']) {
    const kand = hasil.filter(h => h.r[f]).map(h => ({ nilai: h.r[f], keyakinan: h.keyakinan }));
    const k = konsensus(kand, v => v.toLowerCase());
    if (k.nilai !== null) isian[f] = k.nilai;
    if (k.ragu) ragu.push(f);
  }

  // Lat/long dihitung sebagai satu pasangan.
  const kandK = hasil.filter(h => h.r.lat !== null && h.r.long !== null)
    .map(h => ({ nilai: { lat: h.r.lat, long: h.r.long }, keyakinan: h.keyakinan }));
  const kk = konsensus(kandK, v => `${v.lat},${v.long}`);
  if (kk.nilai) { isian.lat = kk.nilai.lat; isian.long = kk.nilai.long; }
  if (kk.ragu) ragu.push('lat', 'long');

  // Pola "nama + nomor tanpa (" (nama = pemilik, ada nomor) tak bisa dibedakan -> sales perlu cek.
  if (isian.nama && isian.pemilik === isian.nama && isian.hp) {
    for (const f of ['nama', 'pemilik']) if (!ragu.includes(f)) ragu.push(f);
  }
  return { isian, ragu, setujuKoordinat: kk.jumlah };
}

// Jarak antartitik (meter), haversine.
function jarakMeter(lat1, lng1, lat2, lng2) {
  const rad = x => x * Math.PI / 180;
  const a = Math.sin(rad(lat2 - lat1) / 2) ** 2
    + Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(rad(lng2 - lng1) / 2) ** 2;
  return 2 * 6371008.8 * Math.asin(Math.sqrt(a));
}

// Aturan "lokasi yakin" (spek §3). Urutan cek menentukan alasan yang ditampilkan.
function nilaiLokasi(isian, setujuKoordinat) {
  const { lat, long, plusCode } = isian || {};
  if (typeof lat !== 'number' || typeof long !== 'number') return { yakin: false, alasan: 'tidak terbaca' };
  if (lat < BATAS_DIY.latMin || lat > BATAS_DIY.latMax || long < BATAS_DIY.longMin || long > BATAS_DIY.longMax) {
    return { yakin: false, alasan: 'di luar wilayah DIY' };
  }
  if (!(setujuKoordinat >= 2)) return { yakin: false, alasan: 'hanya 1 dari 3 pembacaan sama' };
  if (!plusCode) return { yakin: false, alasan: 'kode lokasi tidak terbaca' };
  let pusat;
  try {
    const a = OLC.decode(OLC.recoverNearest(plusCode, lat, long));
    pusat = { lat: a.latitudeCenter, long: a.longitudeCenter };
  } catch (e) {
    return { yakin: false, alasan: 'kode lokasi tidak terbaca' };
  }
  if (jarakMeter(pusat.lat, pusat.long, lat, long) > JARAK_PLUS_CODE_MAKS) {
    return { yakin: false, alasan: 'kode lokasi tidak cocok' };
  }
  return { yakin: true, alasan: '' };
}

module.exports = { uraiLapis, normalHp, gabungLapis, nilaiLokasi, jarakMeter };
