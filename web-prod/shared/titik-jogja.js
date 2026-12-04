// Mode "Titik Jogja" di titik-baru.html: foto warung dari galeri (watermark GPS Camera) -> server baca
// watermark -> sales cek isian + pin peta -> kirim. Dipanggil dari setMode() lewat mulaiModeJogja()/tutupModeJogja().

const PENCARI_TITIK = ['Guntur', 'Sakha'];
const KEY_PENCARI_TITIK = 'superEggoV2_pencariTitik';
const PUSAT_JOGJA = [-7.80, 110.37];
const ISIAN_JOGJA = ['nama', 'pemilik', 'hp', 'lat', 'long', 'waktu'];
// nama field dari server (ragu[]) -> id isian
const JG_ID_RAGU = { nama: 'nama', pemilik: 'pemilik', hp: 'hp', lat: 'lat', long: 'long', waktuFoto: 'waktu' };

let jgSiap = false;
let jgPeta = null;
let jgPin = null;
let jgFotoBase64 = '';
let jgYakinServer = false;     // hasil baca server: lokasi.yakin
let jgLatLongManual = false;   // lat/long diubah sales (ketik / ketuk peta)
let jgPerluKonfirmasi = true;
let jgSedangBaca = false;
let jgAlamatOcr = '';          // alamat hasil OCR galeri: tidak tampil/tidak bisa diedit, dikirim diam-diam
let jgAktif = false;           // true selama mode Jogja sedang dibuka
let jgPetaTersedia = true;

let jgLeafletJanji = null;     // Promise muat Leaflet (di-cache; di-reset bila gagal supaya bisa dicoba lagi)
let jgTokenReview = 0;         // penanda review aktif: hasil muat Leaflet yang basi diabaikan
const JG_LEAFLET_CSS = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.css';
const JG_LEAFLET_JS = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.js';

const jgEl = id => document.getElementById('jg-' + id);

// Leaflet dimuat hanya saat mode Jogja dibuka (tidak menahan render halaman / mode lain).
function jgMuatLeaflet() {
  if (typeof L !== 'undefined') return Promise.resolve();
  if (jgLeafletJanji) return jgLeafletJanji;
  jgLeafletJanji = new Promise((resolve, reject) => {
    const css = document.createElement('link');
    css.rel = 'stylesheet'; css.href = JG_LEAFLET_CSS; css.crossOrigin = '';
    document.head.appendChild(css);
    const js = document.createElement('script');
    js.src = JG_LEAFLET_JS; js.crossOrigin = '';
    js.onload = () => typeof L !== 'undefined' ? resolve() : reject(new Error('Leaflet tidak tersedia'));
    js.onerror = () => reject(new Error('Leaflet gagal dimuat'));
    document.head.appendChild(js);
  });
  jgLeafletJanji.catch(() => { jgLeafletJanji = null; });
  return jgLeafletJanji;
}

function mulaiModeJogja() {
  jgAktif = true;
  jgMuatLeaflet().catch(() => {}); // mulai muat di latar belakang
  if (!jgSiap) {
    jgSiap = true;
    // Dropdown pencari memakai komponen custom-select yang sama dengan dropdown lain (initCustomDropdown, app.js).
    dropdownData['jg-pencari'] = PENCARI_TITIK.map(p => ({ label: p, value: p }));
    initCustomDropdown('jg-pencari', nilai => localStorage.setItem(KEY_PENCARI_TITIK, nilai));
    const tersimpan = localStorage.getItem(KEY_PENCARI_TITIK);
    if (PENCARI_TITIK.includes(tersimpan)) { jgEl('pencari-input').value = tersimpan; jgEl('pencari-val').value = tersimpan; }
    ['lat', 'long'].forEach(k => jgEl(k).addEventListener('input', () => { jgTandaiManual(); jgPindahkanPin(true); jgPerbaruiCentang(); }));
    ISIAN_JOGJA.forEach(k => jgEl(k).addEventListener('input', () => jgEl(k).classList.remove('isian-cek')));
    jgEl('file').addEventListener('change', jgPilihFile);
    jgEl('kamera').addEventListener('change', jgLangsungFile);
  }
  jgKeLangkah('foto');
}

function tutupModeJogja() {
  jgAktif = false;
  jgLangsungSedangGps = false;
  jgEl('bar').classList.add('hidden');
  jgTutupFotoPenuh();
}

// Langkah: 'foto' (pilih pencari + foto), 'review' (cek isian + peta), 'konfirmasi' (ringkasan),
// 'langsung' (formulir foto langsung), 'langsung-konfirmasi' (watermark + ringkasan foto langsung).
function jgKeLangkah(langkah) {
  jgEl('langkah-langsung').classList.toggle('hidden', langkah !== 'langsung');
  jgEl('langkah-langsung-konfirmasi').classList.toggle('hidden', langkah !== 'langsung-konfirmasi');
  jgEl('btn-l-group').classList.toggle('hidden', langkah !== 'langsung-konfirmasi');
  jgEl('langkah-foto').classList.toggle('hidden', langkah !== 'foto');
  jgEl('langkah-review').classList.toggle('hidden', langkah !== 'review');
  jgEl('langkah-konfirmasi').classList.toggle('hidden', langkah !== 'konfirmasi');
  jgEl('bar').classList.toggle('hidden', langkah === 'foto' || langkah === 'langsung');
  jgEl('btn-review').classList.toggle('hidden', langkah !== 'review');
  jgEl('btn-konfirmasi-group').classList.toggle('hidden', langkah !== 'konfirmasi');
  if (langkah === 'review') setTimeout(() => { if (jgPeta) jgPeta.invalidateSize(); }, 50);
  window.scrollTo(0, 0);
  const area = document.querySelector('.scroll-area'); if (area) area.scrollTop = 0;
}

function jgBukaGaleri() {
  if (jgSedangBaca) return;
  if (!jgEl('pencari-val').value) return tampilAlert('warning', 'Pilih Pencari', 'Pilih nama pencari titik dulu sebelum memilih foto.');
  jgEl('file').value = '';
  jgEl('file').click();
}

function jgMuatGambar(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => resolve({ img, url });
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('Foto tidak bisa dibuka.')); };
    img.src = url;
  });
}

async function jgPilihFile(e) {
  const file = e.target.files[0];
  if (!file || jgSedangBaca) return;
  jgSedangBaca = true;
  const btnGaleri = jgEl('btn-galeri');
  tampilLoadingTombol(btnGaleri);
  jgEl('status').classList.remove('hidden');
  let dibaca = null;
  try {
    const { img, url } = await jgMuatGambar(file);
    const w = img.naturalWidth, h = img.naturalHeight;
    // Foto utuh (lebar maks 1280) untuk disimpan
    const cFull = document.createElement('canvas');
    const skala = Math.min(1, 1280 / w);
    cFull.width = Math.round(w * skala); cFull.height = Math.round(h * skala);
    cFull.getContext('2d').drawImage(img, 0, 0, cFull.width, cFull.height);
    jgFotoBase64 = kompresCanvasKeDataUrl(cFull, 400);
    // Potongan 40% bawah resolusi asli (area watermark) untuk dibaca server
    // (lebar dikecilkan ke maks 1600 px, tidak pernah diperbesar; JPEG diturunkan sampai < 600 KB, batas bawah 0.6)
    const tinggiPotong = Math.round(h * 0.4);
    const skalaP = Math.min(1, 1600 / w);
    const cPotong = document.createElement('canvas');
    cPotong.width = Math.round(w * skalaP); cPotong.height = Math.round(tinggiPotong * skalaP);
    cPotong.getContext('2d').drawImage(img, 0, h - tinggiPotong, w, tinggiPotong, 0, 0, cPotong.width, cPotong.height);
    const potongan = kompresCanvasKeDataUrl(cPotong, 600, 0.92, 0.6);
    jgEl('pratinjau').src = jgFotoBase64;
    jgEl('potongan-img').src = potongan; // area watermark, untuk dicocokkan dengan isian
    URL.revokeObjectURL(url);
    try {
      const res = await jalankanFetchAPI('bacaWatermarkJogja', { potongan }, 40000);
      if (res && res.success) dibaca = res;
      else if (jgAktif) tampilAlert('warning', 'Watermark Gagal Dibaca', (res && res.message) || 'Isi data secara manual.');
    } catch (err) {
      if (jgAktif) tampilAlert('error', 'Koneksi Gagal', (err.message || 'Gagal membaca watermark.') + ' Data bisa diisi manual.');
    }
  } catch (err) {
    jgSedangBaca = false;
    sembunyikanLoadingTombol(btnGaleri);
    jgEl('status').classList.add('hidden');
    if (!jgAktif) return;
    return tampilAlert('error', 'Foto Bermasalah', err.message || 'Foto tidak bisa diproses.');
  }
  jgSedangBaca = false;
  sembunyikanLoadingTombol(btnGaleri);
  jgEl('status').classList.add('hidden');
  if (!jgAktif) return; // sales sudah pindah mode saat foto dibaca: buang hasilnya
  jgTampilReview(dibaca);
}

function jgTanggalId(iso) {
  const t = new Date(iso);
  return isNaN(t.getTime()) ? String(iso) : t.toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' });
}

function jgTampilReview(res) {
  const isian = (res && res.isian) || {};
  const ragu = (res && res.ragu) || [];
  const lokasi = (res && res.lokasi) || { yakin: false, alasan: 'Watermark tidak terbaca' };
  const nilai = {
    nama: isian.nama, pemilik: isian.pemilik, hp: isian.hp, waktu: isian.waktuFoto,
    lat: isian.lat, long: isian.long
  };
  ISIAN_JOGJA.forEach(k => {
    const el = jgEl(k);
    el.value = nilai[k] === null || nilai[k] === undefined ? '' : nilai[k];
    el.classList.remove('isian-cek');
  });
  jgAlamatOcr = isian.alamat === null || isian.alamat === undefined ? '' : String(isian.alamat).trim();
  jgEl('keterangan').value = '';
  Object.keys(JG_ID_RAGU).forEach(kunci => {
    const k = JG_ID_RAGU[kunci];
    const el = jgEl(k), info = jgEl('info-' + k);
    info.textContent = '';
    info.className = 'jg-info';
    if (String(el.value).trim() === '') {
      el.classList.add('isian-cek');
      info.textContent = 'tidak terbaca, isi manual';
      info.className = 'jg-info jg-info-kosong';
    } else if (ragu.includes(kunci)) {
      el.classList.add('isian-cek');
      info.textContent = 'cek, mungkin salah baca';
      info.className = 'jg-info jg-info-cek';
    }
  });
  jgYakinServer = !!lokasi.yakin;
  jgLatLongManual = false;
  jgEl('yakin').checked = false;
  const lencana = jgEl('lencana');
  lencana.className = 'jg-lencana ' + (jgYakinServer ? 'jg-lencana-ok' : 'jg-lencana-cek');
  lencana.textContent = jgYakinServer ? 'Lokasi terverifikasi' : 'Lokasi perlu dicek: ' + (lokasi.alasan || 'tidak diketahui');
  // Kemungkinan duplikat
  const dup = (res && res.duplikat) || [];
  const boxDup = jgEl('duplikat');
  boxDup.classList.toggle('hidden', !dup.length);
  boxDup.innerHTML = '';
  if (dup.length) {
    const t = document.createElement('b');
    t.textContent = 'Mungkin sudah pernah dicatat:';
    boxDup.appendChild(t);
    dup.forEach(d => {
      const p = document.createElement('div');
      p.textContent = d.nama + (d.dicatat ? ' (dicatat ' + jgTanggalId(d.dicatat) + ')' : '');
      boxDup.appendChild(p);
    });
  }
  jgKeLangkah('review');
  // Peta menyusul setelah Leaflet termuat; selama itu (atau bila gagal) lokasi wajib dikonfirmasi manual.
  const token = ++jgTokenReview;
  jgPetaTersedia = false;
  jgEl('peta').classList.add('hidden');
  const info = jgEl('peta-gagal');
  info.textContent = 'Memuat peta…';
  info.classList.remove('hidden');
  jgPerbaruiCentang();
  jgMuatLeaflet().then(() => {
    if (token !== jgTokenReview || !jgAktif) return;
    jgSiapkanPeta();
    jgPetaTersedia = true;
    jgEl('peta').classList.remove('hidden');
    info.classList.add('hidden');
    jgPeta.invalidateSize();
    jgPindahkanPin(false);
    jgPerbaruiCentang();
  }).catch(() => {
    if (token !== jgTokenReview || !jgAktif) return;
    jgPetaTersedia = false;
    jgEl('peta').classList.add('hidden');
    info.textContent = 'Peta tidak bisa dimuat, cek koordinat manual.';
    info.classList.remove('hidden');
    jgPerbaruiCentang();
  });
}

function jgSiapkanPeta() {
  if (jgPeta) return;
  jgPeta = L.map('jg-peta').setView(PUSAT_JOGJA, 11);
  L.tileLayer('https://mt1.google.com/vt/lyrs=m&x={x}&y={y}&z={z}', { attribution: '© Google Maps', maxZoom: 20 }).addTo(jgPeta);
  jgPeta.on('click', ev => {
    jgEl('lat').value = ev.latlng.lat.toFixed(6);
    jgEl('long').value = ev.latlng.lng.toFixed(6);
    jgTandaiManual();
    jgEl('lat').classList.remove('isian-cek'); jgEl('long').classList.remove('isian-cek');
    jgPindahkanPin(false, true);
    jgPerbaruiCentang();
  });
}

function jgLatLongValid() {
  const teksLat = String(jgEl('lat').value).trim().replace(',', '.');
  const teksLng = String(jgEl('long').value).trim().replace(',', '.');
  if (teksLat === '' || teksLng === '') return null;
  const lat = Number(teksLat), lng = Number(teksLng);
  if (!isFinite(lat) || !isFinite(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180) return null;
  return { lat, lng };
}

function jgPindahkanPin(dariKetik, dariKetukPeta) {
  if (!jgPeta) return;
  const ll = jgLatLongValid();
  if (!ll) {
    if (jgPin) { jgPeta.removeLayer(jgPin); jgPin = null; }
    if (!dariKetik) jgPeta.setView(PUSAT_JOGJA, 11);
    return;
  }
  if (!jgPin) jgPin = L.marker([ll.lat, ll.lng]).addTo(jgPeta);
  else jgPin.setLatLng([ll.lat, ll.lng]);
  if (dariKetukPeta) return; // jangan geser peta saat sales mengetuk
  jgPeta.setView([ll.lat, ll.lng], Math.max(jgPeta.getZoom(), 17));
}

// Lat/long diubah sales: centang konfirmasi dicabut, lencana jadi kuning.
function jgTandaiManual() {
  jgLatLongManual = true;
  jgEl('yakin').checked = false;
  const lencana = jgEl('lencana');
  lencana.className = 'jg-lencana jg-lencana-cek';
  lencana.textContent = 'Lokasi diubah manual — pastikan titik di peta benar';
}

function jgPerbaruiCentang() {
  jgPerluKonfirmasi = !jgYakinServer || jgLatLongManual || !jgPetaTersedia;
  jgEl('kotak-yakin').classList.toggle('hidden', !jgPerluKonfirmasi);
}

function jgAmbilData() {
  const ll = jgLatLongValid();
  return {
    pencari: jgEl('pencari-val').value,
    nama: jgEl('nama').value.trim(),
    pemilik: jgEl('pemilik').value.trim(),
    hp: jgEl('hp').value.trim(),
    lat: ll ? ll.lat : null,
    long: ll ? ll.lng : null,
    waktuFoto: jgEl('waktu').value.trim(),
    alamat: jgAlamatOcr,
    keterangan: jgEl('keterangan').value.trim(),
    statusLokasi: jgPerluKonfirmasi ? 'Dicek manual' : 'Terverifikasi',
    fotoBase64: jgFotoBase64
  };
}

function jgPeriksa() {
  jgPerbaruiCentang();
  const d = jgAmbilData();
  if (!d.pencari) return tampilAlert('warning', 'Pilih Pencari', 'Pilih nama pencari titik dulu.');
  if (!d.nama) return tampilAlert('warning', 'Nama Kosong', 'Isi nama warung dulu.');
  if (d.lat === null || d.long === null) return tampilAlert('warning', 'Lokasi Belum Valid', 'Isi lat/long dengan angka yang benar, atau ketuk peta untuk menaruh pin.');
  if (jgPerluKonfirmasi && !jgEl('yakin').checked) return tampilAlert('warning', 'Konfirmasi Lokasi', 'Centang dulu bahwa titik di peta sudah sesuai lokasi warung.');
  const baris = [
    ['Pencari', d.pencari], ['Nama Warung', d.nama], ['Pemilik', d.pemilik || '-'], ['No HP', d.hp || '-'],
    ['Lat/Long', d.lat.toFixed(6) + ', ' + d.long.toFixed(6)], ['Waktu Foto', d.waktuFoto || '-'],
    ['Keterangan', d.keterangan || '-'], ['Status Lokasi', d.statusLokasi]
  ];
  const box = jgEl('ringkasan');
  box.innerHTML = '';
  baris.forEach(([k, v]) => {
    const p = document.createElement('p');
    const b = document.createElement('strong'); b.textContent = k + ': ';
    p.appendChild(b); p.appendChild(document.createTextNode(v));
    box.appendChild(p);
  });
  jgKeLangkah('konfirmasi');
}

function jgKembaliEdit() { jgKeLangkah('review'); }

function jgGantiFoto() { jgKeLangkah('foto'); }

// Foto penuh dalam lapisan layar penuh di halaman (tanpa jendela baru, aman di PWA); gulir untuk melihat detail.
function jgBukaFotoPenuh() {
  if (!jgFotoBase64) return;
  jgEl('penuh-img').src = jgFotoBase64;
  jgEl('penuh').classList.remove('hidden');
  jgEl('penuh').scrollTop = 0; jgEl('penuh').scrollLeft = 0;
}

function jgTutupFotoPenuh() {
  jgEl('penuh').classList.add('hidden');
  jgEl('penuh-img').removeAttribute('src');
}

function jgKirimFinal() {
  const btn = jgEl('btn-kirim');
  const d = jgAmbilData();
  tampilLoadingTombol(btn);
  jalankanFetchAPI('submitTitikJogja', d).then(res => {
    sembunyikanLoadingTombol(btn);
    if (res && res.success) {
      tampilAlert('success', 'Berhasil', res.message || 'Titik Jogja tersimpan.');
      jgBersihkan();
    } else tampilAlert('error', 'Gagal', (res && res.message) || 'Terjadi kesalahan.');
  }).catch(err => {
    sembunyikanLoadingTombol(btn);
    tampilAlert('error', 'Koneksi Gagal', err.message || 'Gagal mengirim data ke server.');
  });
}

function jgBersihkan() {
  ISIAN_JOGJA.concat(['keterangan']).forEach(k => { jgEl(k).value = ''; jgEl(k).classList.remove('isian-cek'); });
  jgEl('yakin').checked = false;
  jgEl('pratinjau').removeAttribute('src');
  jgEl('potongan-img').removeAttribute('src');
  jgAlamatOcr = '';
  jgFotoBase64 = ''; jgLatLongManual = false; jgYakinServer = false;
  if (jgPin && jgPeta) { jgPeta.removeLayer(jgPin); jgPin = null; }
  jgKeLangkah('foto');
}


// ---------- Ambil Foto Langsung: formulir -> GPS -> kamera -> watermark -> konfirmasi -> kirim ----------
let jgLangsungImg = null;       // foto kamera terakhir (Image)
let jgLangsungData = null;      // data yang dicetak ke watermark & dikirim: { nama, pemilik, hp, keterangan, lat, long, waktu }
let jgLangsungSedangGps = false;
let jgLangsungSedangFoto = false;

function jgBukaLangsung() {
  if (!jgEl('pencari-val').value) return tampilAlert('warning', 'Pilih Pencari', 'Pilih nama pencari titik dulu sebelum mengambil foto.');
  jgKeLangkah('langsung');
}

function jgLangsungAmbilFoto() {
  if (jgLangsungSedangGps) return;
  const nama = jgEl('l-nama').value.trim();
  if (!nama) return tampilAlert('warning', 'Nama Kosong', 'Isi nama warung dulu.');
  if (!jgEl('pencari-val').value) return tampilAlert('warning', 'Pilih Pencari', 'Pilih nama pencari titik dulu.');
  const btn = jgEl('l-ambil');
  tampilLoadingTombol(btn);
  jgLangsungSedangGps = true;
  if (navigator.geolocation) {
    navigator.geolocation.getCurrentPosition(
      function(position) {
        sembunyikanLoadingTombol(btn);
        if (!jgLangsungSedangGps || !jgAktif) return; // sales sudah pindah mode: jangan buka kamera
        jgLangsungSedangGps = false;
        jgLangsungData = { lat: position.coords.latitude, long: position.coords.longitude };
        jgEl('kamera').value = '';
        jgEl('kamera').click();
      },
      function(error) {
        sembunyikanLoadingTombol(btn);
        jgLangsungSedangGps = false;
        if (!jgAktif) return;
        tampilAlert('warning', 'GPS Ditolak', 'Pastikan Izin Lokasi aktif.');
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  } else {
    sembunyikanLoadingTombol(btn);
    jgLangsungSedangGps = false;
    tampilAlert('error', 'Tidak Mendukung', 'Browser Anda tidak mendukung GPS.');
  }
}

// Ulangi foto dari layar konfirmasi: GPS dari pengambilan sebelumnya dipakai lagi, foto & waktu diganti.
function jgLangsungUlangiFoto() {
  jgEl('kamera').value = '';
  jgEl('kamera').click();
}

async function jgLangsungFile(e) {
  const file = e.target.files[0];
  if (!file || jgLangsungSedangFoto) return; // kamera dibatalkan: tetap di layar sekarang
  jgLangsungSedangFoto = true;
  try {
    const { img, url } = await jgMuatGambar(file);
    URL.revokeObjectURL(url);
    if (!jgAktif) return;
    jgLangsungImg = img;
    const g = jgLangsungData || {};
    jgLangsungData = {
      nama: jgEl('l-nama').value.trim(), pemilik: jgEl('l-pemilik').value.trim(), hp: jgEl('l-hp').value.trim(),
      keterangan: jgEl('l-keterangan').value.trim(), lat: g.lat, long: g.long,
      waktu: new Date().toLocaleString('id-ID')
    };
    jgLangsungCetak();
    jgLangsungRingkasan();
    jgKeLangkah('langsung-konfirmasi');
  } catch (err) {
    if (jgAktif) tampilAlert('error', 'Foto Bermasalah', err.message || 'Foto tidak bisa diproses.');
  } finally {
    jgLangsungSedangFoto = false;
  }
}

// Foto digambar lebar 800 + kotak watermark gelap di bawah (gaya sama dengan cetakWatermark Toko Baru).
function jgLangsungCetak() {
  const canvas = jgEl('canvas'); const ctx = canvas.getContext('2d');
  const d = jgLangsungData;
  const maxWidth = 800; const skala = maxWidth / jgLangsungImg.naturalWidth;
  canvas.width = maxWidth; canvas.height = Math.round(jgLangsungImg.naturalHeight * skala);
  ctx.drawImage(jgLangsungImg, 0, 0, canvas.width, canvas.height);
  ctx.fillStyle = 'rgba(0, 0, 0, 0.6)'; const rectHeight = 150; ctx.fillRect(0, canvas.height - rectHeight, canvas.width, rectHeight);
  ctx.font = 'bold 16px sans-serif'; ctx.fillStyle = '#FFD700'; const startY = canvas.height - 125; const lineGap = 22;
  ctx.fillText('WAKTU : ' + d.waktu, 15, startY);
  ctx.fillText('TITIK JOGJA : ' + d.nama, 15, startY + lineGap);
  ctx.fillText('PENCARI : ' + jgEl('pencari-val').value, 15, startY + (lineGap * 2));
  ctx.fillText('LATITUDE : ' + d.lat, 15, startY + (lineGap * 3));
  ctx.fillText('LONGITUDE : ' + d.long, 15, startY + (lineGap * 4));
}

function jgLangsungRingkasan() {
  const d = jgLangsungData;
  const baris = [
    ['Pencari', jgEl('pencari-val').value], ['Waktu', d.waktu], ['Nama Warung', d.nama], ['Pemilik', d.pemilik || '-'],
    ['No WA', d.hp || '-'], ['Lat/Long', d.lat.toFixed(5) + ', ' + d.long.toFixed(5)], ['Keterangan', d.keterangan || '-']
  ];
  const box = jgEl('ringkasan-l');
  box.innerHTML = '';
  baris.forEach(([k, v]) => {
    const p = document.createElement('p');
    const b = document.createElement('strong'); b.textContent = k + ': ';
    p.appendChild(b); p.appendChild(document.createTextNode(v));
    box.appendChild(p);
  });
}

function jgLangsungEdit() { jgKeLangkah('langsung'); }

function jgLangsungKirim() {
  const btn = jgEl('btn-l-kirim');
  const d = jgLangsungData;
  if (!d || !jgLangsungImg) return;
  tampilLoadingTombol(btn);
  setTimeout(() => {
    let payload;
    try {
      payload = {
        pencari: jgEl('pencari-val').value, nama: d.nama, pemilik: d.pemilik, hp: d.hp, lat: d.lat, long: d.long,
        waktuFoto: d.waktu, alamat: '', keterangan: d.keterangan, statusLokasi: 'GPS langsung',
        fotoBase64: kompresCanvasKeDataUrl(jgEl('canvas'))
      };
    } catch (err) {
      sembunyikanLoadingTombol(btn);
      return tampilAlert('error', 'Gagal Memproses', err.message || 'Terjadi kesalahan saat menyiapkan data.');
    }
    jalankanFetchAPI('submitTitikJogja', payload).then(res => {
      sembunyikanLoadingTombol(btn);
      if (res && res.success) {
        tampilAlert('success', 'Berhasil', res.message || 'Titik Jogja tersimpan.');
        jgLangsungBersihkan();
      } else tampilAlert('error', 'Gagal', (res && res.message) || 'Terjadi kesalahan.');
    }).catch(err => {
      sembunyikanLoadingTombol(btn);
      tampilAlert('error', 'Koneksi Gagal', err.message || 'Gagal mengirim data ke server.');
    });
  }, 50);
}

function jgLangsungBersihkan() {
  ['l-nama', 'l-pemilik', 'l-hp', 'l-keterangan'].forEach(k => { jgEl(k).value = ''; });
  jgEl('ringkasan-l').innerHTML = '';
  const c = jgEl('canvas'); c.width = 1; c.height = 1;
  jgLangsungImg = null; jgLangsungData = null;
  if (jgAktif) jgKeLangkah('foto');
}
