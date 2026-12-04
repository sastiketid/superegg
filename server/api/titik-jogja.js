// Validasi aksi "Buka Titik Jogja" (murni, tanpa DB).
const { koordinatValid, teksLatLong, fotoValid } = require('./lib');
const { normalHp } = require('./watermark');

const PENCARI_TITIK = ['Guntur', 'Sakha'];
const STATUS_LOKASI = ['Terverifikasi', 'Dicek manual', 'GPS langsung'];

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
  // Nomor seluler dinormalkan; selain itu (mis. telepon rumah) disimpan apa adanya, bukan dibuang.
  const hpMentah = String(d.hp || '').trim().replace(/\s+/g, ' ');
  let hp = normalHp(hpMentah);
  if (!hp && hpMentah) {
    if (hpMentah.replace(/\D/g, '').length < 6) return gagal('No WA tidak valid.');
    hp = hpMentah;
  }
  return { ok: true, nilai: {
    pencari: d.pencari, nama,
    pemilik: String(d.pemilik || '').trim(),
    hp,
    lat, long: lng, latlong: teksLatLong(lat, lng),
    waktuFoto: String(d.waktuFoto || '').trim(),
    alamat: String(d.alamat || '').trim(),
    keterangan: String(d.keterangan || '').trim(),
    statusLokasi: STATUS_LOKASI.includes(d.statusLokasi) ? d.statusLokasi : 'Dicek manual',
    fotoBase64: d.fotoBase64,
  } };
}

// Potongan foto dari klien harus JPEG sungguhan (FF D8 FF) sebelum menyentuh ImageMagick.
function potonganJpegValid(buf) {
  return Buffer.isBuffer(buf) && buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
}

module.exports = { PENCARI_TITIK, STATUS_LOKASI, validasiTitikJogja, potonganJpegValid };
