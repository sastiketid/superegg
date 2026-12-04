'use strict';
// Pengurai teks OCR watermark kamera Conota (Titik Jogja). Fungsi murni, tanpa I/O.

const RE_WAKTU = /(\d{1,2})\s*[./-]\s*(\d{1,2})\s*[./-]\s*(\d{4})\s+(\d{1,2})\s*[:.]\s*(\d{2})/;
// Token mirip angka: O->0, S->5, l/I->1 diperbaiki setelah cocok.
const D = '[0-9OoSsIl|]';
const RE_KOORD = new RegExp(
  `([-−–]?)\\s*(${D}{1,2})\\s*[.,]\\s*(${D}{3,7})\\s*[,;.]\\s*(${D}{2,3})\\s*[.,]\\s*(${D}{3,7})`);
const PC = '[23456789CFGHJMPQRVWX]';
const RE_PLUS = new RegExp(`(?<![A-Z0-9])${PC}{4}\\+${PC}{2,3}(?![A-Z0-9])`);
const RE_HP = /(?<!\d)(?:\+\s*62|62|0)[\s-]*8(?:[\s-]?\d){7,11}(?!\d)/;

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
    out.nama = rapikan(s.slice(0, k));
    out.pemilik = rapikan(s.slice(k + 1).replace(/\)/g, ''));
  } else {
    out.nama = s;
    if (out.hp) out.pemilik = s; // pola "nama + nomor": tak bisa dibedakan, diisi sama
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
    const sisa = (baris[iPlus].slice(0, m.index) + ' ' + baris[iPlus].slice(m.index + m[0].length))
      .replace(/^[\s,;:.-]+|[\s,;:.-]+$/g, '');
    out.alamat = rapikan([sisa, ...baris.slice(iPlus + 1)].join(' '));
  } else if (iKoord >= 0) {
    out.alamat = rapikan(baris.slice(iKoord + 1).join(' '));
  }

  // Baris pertama = semua baris di atas jangkar (waktu, atau koordinat/Plus Code bila waktu tak terbaca).
  const jangkar = [iWaktu, iKoord, iPlus].filter(i => i >= 0);
  if (jangkar.length) {
    const atas = baris.slice(0, Math.min(...jangkar)).join(' ');
    Object.assign(out, uraiBarisPertama(atas));
  }
  return out;
}

module.exports = { uraiLapis, normalHp };
