// Validasi aksi "Buka Titik Jogja" (murni, tanpa DB).
const { koordinatValid, teksLatLong, fotoValid } = require('./lib');
const { normalHp } = require('./watermark');

const PENCARI_TITIK = ['Guntur', 'Sakha'];
const STATUS_LOKASI = ['Terverifikasi', 'Dicek manual'];

function validasiTitikJogja(d) {
  d = d || {};
  const gagal = pesan => ({ ok: false, pesan });
  if (!PENCARI_TITIK.includes(d.pencari)) return gagal('Pencari titik tidak dikenal.');
  const nama = String(d.nama || '').trim();
  if (!nama) return gagal('Nama warung wajib diisi.');
  const lat = typeof d.lat === 'number' ? d.lat : parseFloat(d.lat);
  const lng = typeof d.long === 'number' ? d.long : parseFloat(d.long);
  if (!koordinatValid(lat, lng)) return gagal('Lokasi tidak valid.');
  if (!fotoValid(d.fotoBase64)) return gagal('Foto wajib ada.');
  return { ok: true, nilai: {
    pencari: d.pencari, nama,
    pemilik: String(d.pemilik || '').trim(),
    hp: normalHp(String(d.hp || '')),
    lat, long: lng, latlong: teksLatLong(lat, lng),
    waktuFoto: String(d.waktuFoto || '').trim(),
    alamat: String(d.alamat || '').trim(),
    keterangan: String(d.keterangan || '').trim(),
    statusLokasi: STATUS_LOKASI.includes(d.statusLokasi) ? d.statusLokasi : 'Dicek manual',
    fotoBase64: d.fotoBase64,
  } };
}

module.exports = { PENCARI_TITIK, STATUS_LOKASI, validasiTitikJogja };
