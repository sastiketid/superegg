# Rancangan: Buka Titik Jogja (rekap titik dari foto galeri + baca watermark)

Tanggal: 2026-12-04 · Status: draf, menunggu persetujuan

## Maksud & alasan

Di Jogja sudah ada warung-warung yang **didatangi lebih dulu dan difoto** pakai aplikasi kamera ber-watermark
(contoh: Conota — teks putih di kiri bawah foto). Foto-foto itu dikirim lewat WhatsApp. Sekarang titik-titik itu
perlu **direkap** ke sistem: sales memilih foto dari galeri, aplikasi membaca watermark-nya (nama warung,
pemilik, no WA, lat/long), sales memeriksa/membetulkan, lalu data tersimpan ke sheet baru **TITIK_JOGJA**.

Karena perekapan dilakukan *bukan* di lokasi warung, lokasi **tidak boleh** diambil dari GPS HP — sumbernya
koordinat di watermark foto. Foto dari WhatsApp **tidak punya EXIF GPS** (sudah dicek, dibuang WhatsApp), jadi
satu-satunya sumber adalah teks di gambar (OCR).

Contoh watermark (foto contoh `WhatsApp Image 2026-12-02 at 20.27.46.jpeg`):

```
Warung Contoh ( Bu Rina 0812-3456-7890      ← Nama Warung ( Pemilik NoWA
02.12.2026 16:56                                    ← waktu foto (DD.MM.YYYY HH:MM)
-7.85393, 110.32935                                 ← lat, long
48WH+CQG, Area Sawah, Kec. Sewon, 55186             ← Plus Code (pendek), alamat
```

## Tujuan

1. Tombol/tab ketiga **"Titik Jogja"** di halaman Buka Titik Baru (`web-prod/titik-baru.html`).
2. Foto dipilih dari **galeri** (kamera tetap boleh dipilih oleh sistem HP, tapi alurnya dirancang untuk galeri).
3. Server membaca watermark dengan **Tesseract (di VPS), berlapis 3 kali** dan mengisi otomatis: Nama Warung,
   Pemilik, No WA, Lat, Long, Waktu Foto, Alamat. **Semua isian bisa diubah manual.**
4. **Pratinjau** dulu: foto + isian + pin di peta kecil, sebelum dikirim.
5. Lat/long **harus benar**: bila tidak terbaca atau meragukan, sales **wajib mengonfirmasi** lokasinya secara
   eksplisit sebelum bisa mengirim.
6. Data + foto tersimpan di Postgres dan dicerminkan ke sheet **TITIK_JOGJA** (+ foto ke Drive).

## Bukan tujuan (untuk sementara)

- **Tidak** masuk MASTER_WARUNG, Rute, Laporan Satuan, Peta Persebaran, atau Hutang.
- **Tidak ada** isian Titipan Awal / drop / setoran.
- Edit manual di sheet TITIK_JOGJA **tidak** ditarik balik ke DB (beda dengan MASTER_WARUNG).
- Tidak ada fitur "pindahkan titik Jogja jadi toko biasa" — nanti, kalau dibutuhkan.
- Tidak mengganti watermark foto (foto asli disimpan apa adanya, hanya dikompres).

## Anti-tujuan (gagal walau "jalan")

- Koordinat salah tersimpan **diam-diam** (tanpa sales sempat melihat/menyetujui).
- Mengganggu produksi naraya di VPS yang sama (memori/CPU).
- Merusak alur Toko Baru / Aktifkan Toko Stop yang sudah ada.
- Foto contoh (berisi nomor HP orang sungguhan) ikut ter-commit — **repo `sastiketid/superegg` publik**.

## Batasan yang ada

- Arsitektur: HP → Vercel `/api/proxy` (body maks ±4,5 MB, timeout 45 dtk) → API Node di VPS naraya
  (kontrak `POST {action, data}`) → Postgres; sheet diisi lewat **outbox → GAS** (`SyncService.gs`).
- Kontainer `supermuncul-api`: `node:22-alpine`, `mem_limit 128m`, `cpus 0.5`, heap Node 72 MB. Pemakaian
  sekarang ±39 MB. VPS: 2 CPU, ±2,3 GB memori tersedia, dipakai bersama produksi naraya.
- Deploy API: `tar | ssh naraya-vps` lalu `docker compose up -d --build` (lihat `server/README.md`).
  GAS: `clasp push`. Frontend: Vercel.

## Pendekatan yang dipertimbangkan

| | Cara | Untung | Rugi |
|---|---|---|---|
| **A (dipilih)** | **Tesseract di VPS** | Gratis, cepat (±1–3 dtk/lapis), tidak bergantung pihak luar, HP tetap ringan | Ketelitian di bawah AI/Google → ditutup dengan 3 lapis + cek Plus Code + konfirmasi |
| B | OCR Google Drive lewat Apps Script | Lebih teliti, gratis | Lambat (5–10 dtk), bergantung GAS yang perannya cuma cermin; kuota |
| C | AI vision (Claude/Gemini) | Paling teliti & tahan foto jelek | Berbayar, butuh API key, foto keluar ke layanan luar |

Pengguna memilih **A**, dengan permintaan **pembacaan berlapis 2–3 kali**.

## Rancangan

### 1. Tampilan & alur (titik-baru.html)

- `.mode-tabs` jadi 3 kolom: **Toko Baru · Aktifkan Toko Stop · Titik Jogja**. Tab Titik Jogja
  **disembunyikan bila halaman dibuka dari Manajemen Rute** (`dibukaDariRute()`), karena titik Jogja tidak
  masuk rute.
- Mode `jogja`:
  1. Layar awal: dropdown **"Titik siapa?"** (Pencari Titik — orang yang mencari/memotret titik ini),
     opsi untuk sekarang: **Guntur**, **Sakha** (daftar ditulis di satu konstanta frontend agar mudah ditambah).
     Wajib dipilih sebelum memilih foto; pilihan terakhir diingat di `localStorage` supaya rekap banyak foto
     dari orang yang sama tidak perlu memilih ulang. Lalu tombol **"Pilih Foto dari Galeri"** (`<input type=file accept=image/*>`
     **tanpa** `capture`). Tidak meminta GPS.
  2. Setelah foto dipilih → status "Membaca watermark…" (spinner). Browser menyiapkan potongan gambar (lihat §2)
     dan memanggil aksi `bacaWatermarkJogja`.
  3. **Pratinjau**: foto penuh (bisa diperbesar), lalu formulir terisi otomatis:
     Nama Warung, Pemilik, No WA, Latitude, Longitude, Waktu Foto, Alamat, Keterangan (opsional, kosong).
     Isian yang **tidak terbaca** ditandai (border kuning + "tidak terbaca, isi manual").
  4. **Peta kecil (Leaflet, sudah dipakai di app)** dengan pin di lat/long. Pin ikut pindah bila lat/long diubah.
  5. **Lencana status lokasi** di atas peta:
     - Hijau **"Lokasi terverifikasi"** — bila memenuhi aturan *yakin* (§3).
     - Kuning **"Lokasi perlu dicek"** + alasan singkat (mis. "kode lokasi tidak cocok", "hanya 1 dari 3
       pembacaan", "di luar wilayah DIY", "tidak terbaca").
  6. Tombol **Kirim**. Bila status kuning, atau sales **mengubah lat/long secara manual**, muncul konfirmasi
     wajib: "Saya sudah memastikan titik di peta sesuai lokasi warung" (centang) sebelum Kirim aktif.
  7. Ringkasan "Cek Kembali Data!" (pola yang sama dengan mode lain) → **Kirim Final** → aksi `submitTitikJogja`.
  8. Sukses → alert, halaman kembali ke awal mode Jogja (siap rekap foto berikutnya; tidak reload ke Toko Baru).
- Validasi kirim: Pencari Titik wajib (Guntur/Sakha); Nama Warung wajib; lat/long wajib & valid (`koordinatValid`); foto wajib. Pemilik/No WA boleh
  kosong (watermark bisa tidak memuatnya).
- **Peringatan duplikat** (tidak memblokir): bila sudah ada titik Jogja dengan nama sama (abaikan besar-kecil
  huruf) atau berjarak < 30 m, pratinjau menampilkan "Mungkin sudah pernah direkap: <nama>, <tanggal>".
  Dikembalikan oleh `bacaWatermarkJogja`.

### 2. Pembacaan watermark berlapis (server, Tesseract)

**Pembagian kerja:**
- **Browser** (canvas, tanpa pustaka baru): ambil foto asli; buat **potongan bagian bawah ±40% tinggi foto,
  lebar penuh**, diskalakan agar lebar ±1600 px, dikirim sebagai JPEG/PNG kecil (target < 600 KB). Foto penuh
  untuk disimpan dikompres terpisah dengan `kompresCanvasKeDataUrl` (seperti mode lain, maks lebar 1280 px —
  lebih besar dari 800 px mode lain karena watermark perlu tetap terbaca di Drive).
- **Server**: menjalankan **3 lapis** pembacaan pada potongan itu, berurutan, satu permintaan OCR dalam satu
  waktu (antrian sederhana di proses Node agar memori tidak melonjak bila 2 sales bersamaan).

**Tiga lapis** (praproses berbeda supaya kesalahannya tidak sama):
1. Skala abu-abu, diperbesar 2×, teks putih → hitam di atas putih (invert), Tesseract `--psm 6`.
2. Ambang hitam-putih tegas (threshold tinggi, memisahkan teks putih dari latar), `--psm 6`.
3. Ambang lebih rendah / `--psm 4` (blok kolom) sebagai variasi.

Praproses gambar di server memakai pustaka gambar yang ringan (pilihan builder: `sharp` atau ImageMagick dari
apk Alpine) — atau, bila lebih hemat memori, browser yang membuat 3 varian lalu server tinggal menjalankan
Tesseract. Tesseract dipasang dari apk Alpine (`tesseract-ocr` + data bahasa `eng`; angka & huruf Latin cukup).

**Penguraian tiap lapis** (regex, toleran terhadap salah baca umum O↔0, l/I↔1, koma↔titik):
- Lat/long: pola `-?\d{1,2}[.,]\d{3,7}\s*[,;]\s*\d{2,3}[.,]\d{3,7}`.
- Plus Code: pola `[23456789CFGHJMPQRVWX]{4}\+[23456789CFGHJMPQRVWX]{2,3}`; sisa baris = alamat.
- Waktu foto: `DD.MM.YYYY HH:MM` (juga `/` atau `-`).
- Baris pertama = baris di atas waktu foto (bisa terpotong jadi 2 baris bila panjang — gabungkan semua baris di
  atas waktu foto). No WA: deret angka `08…`/`+62…`/`62…` (boleh berstrip/spasi), dinormalkan ke `08…`.
  **Semua foto dari Conota** (dikonfirmasi pengguna), tetapi isi baris pertama ada 4 kemungkinan:

  | Isi baris pertama | Nama Warung | Pemilik | No WA |
  |---|---|---|---|
  | `Warung Contoh ( Bu Rina 0812-…` | teks sebelum `(` | teks sesudah `(` sebelum nomor | nomor |
  | `Warung Bu Sri` (tanpa nomor) | seluruh teks | kosong | kosong |
  | `Bu Sri 0812-…` (nama warung = nama pemilik) | teks sebelum nomor | **sama dengan Nama Warung** | nomor |
  | `Bu Rina 0812-…` (nama pemilik + nomor) | teks sebelum nomor | **sama dengan Nama Warung** | nomor |

  Dua pola terakhir tidak bisa dibedakan dari teksnya, jadi diperlakukan sama: teks diisikan ke Nama Warung
  **dan** Pemilik, keduanya ditandai *cek* agar sales membetulkan bila teks itu sebenarnya nama pemilik saja.
  Tanda kurung tutup `)` (bila ada) dibuang.

**Penggabungan (konsensus):** untuk tiap isian, ambil nilai yang **sama di ≥ 2 dari 3 lapis**; bila tak ada
yang sama, ambil nilai dari lapis dengan keyakinan Tesseract tertinggi dan tandai isian itu *ragu*.

### 3. Aturan "lokasi yakin"

Status **terverifikasi** hanya bila **semua** terpenuhi:
1. Lat/long sama persis di **≥ 2 lapis**;
2. **Plus Code** terbaca, dan setelah dipulihkan (kode pendek + titik referensi = lat/long terbaca, algoritma
   Open Location Code) titiknya berjarak **≤ 30 m** dari lat/long;
3. Titik berada di **kotak wilayah DIY** (lat −8,25…−7,50; long 110,00…110,85).

Selain itu → **perlu dicek** (konfirmasi wajib, §1.6), dengan alasan yang ditampilkan. Bila lat/long tidak
terbaca sama sekali, isian kosong dan peta menampilkan wilayah Jogja; sales bisa mengetik koordinat atau
mengetuk peta untuk menaruh pin.

### 4. API (server/api/server.js)

- `bacaWatermarkJogja({ potongan })` → `{ success, isian: {nama, pemilik, hp, lat, long, waktuFoto, alamat,
  plusCode}, ragu: [namaIsian…], lokasi: { yakin: bool, alasan }, duplikat: [{nama, dicatat}] }`.
  Tidak menulis DB. Batas waktu total ±20 dtk; bila Tesseract gagal/timeout → `success:true` dengan isian kosong
  dan `lokasi.yakin=false, alasan:"tidak terbaca"` (alur manual tetap jalan).
- `submitTitikJogja({ nama, pemilik, hp, lat, long, waktuFoto, alamat, keterangan, pencari, statusLokasi,
  fotoBase64 })` → validasi (nama, foto, `koordinatValid`), insert ke tabel `titik_jogja`, antre outbox
  `jenis:'titikJogja'` dengan foto, nama file `${safeTs(waktuFoto)} - ${nama}.jpg`. `statusLokasi` =
  `'Terverifikasi'` atau `'Dicek manual'`. `pencari` wajib salah satu dari daftar yang diizinkan (server memegang daftar yang sama:
  `['Guntur','Sakha']`).
  (Tidak ada kolom sales/perekap: aplikasi belum punya login — `KEY_NAMA_SALES_LOGIN` tidak pernah diisi —
  dan siapa pemilik titik sudah tercatat di Pencari Titik.)
- Tambahkan `submitTitikJogja` ke pemicu `setImmediate(siklusSinkron)` (sudah otomatis karena awalan `submit`).

### 5. Database (schema.sql, idempoten)

```sql
create table if not exists titik_jogja (
  id            text primary key,
  nama          text not null,
  pemilik       text not null default '',
  hp            text not null default '',
  latlong       text not null,
  alamat        text not null default '',
  waktu_foto    text not null default '',   -- teks dari watermark, apa adanya setelah dicek sales
  keterangan    text not null default '',
  pencari       text not null default '',   -- orang yang mencari titik (Guntur / Sakha)
  status_lokasi text not null default '',
  foto          text not null default '',   -- URL Drive, diisi balik setelah sinkron bila mudah; boleh kosong
  dibuat        timestamptz not null default now()
);
```

### 6. Spreadsheet & Drive (GAS)

- `Config.gs`: `SHEET_NAME_TITIK_JOGJA = "TITIK_JOGJA"` + konstanta kolom.
- `SyncService.gs` cabang `jenis === 'titikJogja'`: ambil sheet; **buat otomatis bila belum ada** (dengan baris
  judul); upload foto ke folder Drive **`TITIK_JOGJA`** di dalam `DRIVE_FOLDER_ID_BUKTI_V2`
  (`ambilOrBuatFolderBersama`); tulis baris via `tulisBarisById` (No WA format teks agar nol depan tidak hilang).
- Kolom TITIK_JOGJA:

| Kol | Isi |
|---|---|
| A | No (urut) |
| B | Pencari Titik (Guntur / Sakha) |
| C | Waktu Foto (dari watermark) |
| D | Nama Warung |
| E | Pemilik |
| F | No WA |
| G | Lat, Long (teks `lat, lng`, format sama dengan MASTER_WARUNG) |
| H | Alamat (dari watermark) |
| I | Keterangan |
| J | Status Lokasi (Terverifikasi / Dicek manual) |
| K | Link Foto (Drive) |
| L | Dicatat (waktu rekap) |
| M | ID (tersembunyi) |

- **Acuan setelah terkirim = sheet TITIK_JOGJA.** Koreksi/hapus baris dilakukan manual di sheet (aplikasi tidak
  punya fitur edit/hapus titik Jogja). Karena itu TITIK_JOGJA **tidak** diikutkan ke `selaraskan.js`, cabang
  `hapus`, maupun ekspor ulang dari DB — supaya koreksi manual di sheet tidak tertimpa. DB `titik_jogja` hanya
  catatan masuk (dan sumber peringatan duplikat; peringatan untuk baris yang sudah dihapus di sheet bisa tetap
  muncul — diterima, karena tidak memblokir).

### 7. Infrastruktur (docker-compose.yml, Dockerfile)

- Dockerfile: `apk add --no-cache tesseract-ocr tesseract-ocr-data-eng` (+ pustaka gambar yang dipilih).
- `mem_limit`/`memswap_limit` API **128m → 256m** (Tesseract jalan sebagai proses anak dan dihitung dalam batas
  kontainer). `cpus` tetap 0.5 kecuali pengukuran menunjukkan 3 lapis > 10 dtk; maksimal dinaikkan ke 1.0.
  Heap Node tetap 72 MB.
- Ukur di VPS: memori puncak & lama 3 lapis dengan foto contoh; catat di `server/README.md`.

### 8. Pengujian

- Skrip uji Node (tanpa framework baru) untuk: penguraian teks watermark (dari teks OCR contoh, **bukan** foto),
  pemulihan & pencocokan Plus Code (`48WH+CQG` + `-7.85393, 110.32935` → cocok), konsensus 3 lapis, aturan
  yakin/ragu (koordinat beda satu digit → ragu; di luar DIY → ragu).
- Uji ujung-ke-ujung di VPS dengan foto contoh **lokal** (tidak di-commit; tambahkan pola foto contoh ke
  `.gitignore`): hasil harus nama "Warung Contoh", pemilik "Bu Rina", WA "081234567890",
  lat/long `-7.85393, 110.32935`, status terverifikasi.
- Uji manual di HP: Toko Baru & Aktifkan Toko Stop tetap berjalan seperti sebelumnya.

## Keputusan pengguna

- Ada tombol "Buka Titik Jogja" di dalam Buka Titik; formulir mirip, **tanpa titipan awal**.
- Foto dari galeri; nama warung, pemilik/no WA, lat/long dibaca dari watermark, **terisi otomatis, bisa diubah**,
  dengan **pratinjau** foto lebih dulu.
- Lat/long harus benar; bila ragu/tidak ditemukan → **konfirmasi**.
- Untuk sementara cukup tercatat di sheet **TITIK_JOGJA**.
- Sebelum mengisi ada dropdown **Pencari Titik** (opsi: Guntur, Sakha), ikut tercatat di spreadsheet.
- OCR: **Tesseract di VPS (A)**, **berlapis 2–3 kali**.

## Keputusan saya (bisa dikoreksi)

- 3 lapis dengan praproses berbeda + konsensus ≥ 2; cek silang **Plus Code** + kotak wilayah DIY.
- Konfirmasi wajib juga bila lat/long **diubah manual**.
- Peta kecil dengan pin di pratinjau; ketuk peta untuk menaruh pin bila tidak terbaca.
- Pencari Titik wajib, diingat untuk rekap berikutnya. Tidak ada kolom Sales/perekap (belum ada login).
- Setelah terkirim, sheet TITIK_JOGJA jadi acuan; koreksi manual di sheet tidak akan ditimpa dari DB.
- Kolom tambahan: Waktu Foto, Alamat, Status Lokasi.
- Tab Jogja disembunyikan bila dibuka dari Manajemen Rute.
- Peringatan duplikat (nama sama / < 30 m), tidak memblokir.
- Foto disimpan tanpa watermark tambahan, lebar maks 1280 px; folder Drive `TITIK_JOGJA`.
- Memori kontainer API dinaikkan ke 256 MB.

## Diserahkan ke builder

- Pilihan pustaka praproses gambar (sharp vs ImageMagick vs varian dibuat di browser) — kriteria: memori puncak
  kontainer < 256 MB, total 3 lapis < 10 dtk di VPS.
- Akses clasp: di Mac belum ada `clasp` & login. Langkah: pasang `@google/clasp`, pengguna menjalankan
  `clasp login` sendiri (OAuth di browser), **`clasp pull` dulu** ke folder terpisah untuk membandingkan kode GAS
  live dengan repo (mungkin ada edit langsung di editor GAS), buat ulang `backend-prod/Secret.gs` (gitignored,
  tidak ada di hasil clone) dengan `SYNC_SECRET` dari `.env` VPS — **tanpa Secret.gs, `clasp push` akan
  menghapusnya dari proyek GAS dan sinkron berhenti**. Lalu `clasp push -f` + `clasp deploy -i <ID deployment
  sinkron>` (lihat `server/README.md`).
- Detail regex & normalisasi salah baca, berdasarkan keluaran Tesseract nyata dari foto contoh.
- Implementasi Open Location Code (pustaka npm kecil atau ±60 baris sendiri).
- Penyesuaian ekspor/penyelarasan sheet untuk jenis baru.

## Tambahan 4 Des 2026 (disetujui pengguna setelah rilis pertama)

**1. Mode "Ambil Foto Langsung" di Titik Jogja** — untuk titik yang didatangi langsung (bukan rekap foto lama).
- Layar awal mode Jogja: "Titik siapa?" lalu dua tombol: **Ambil Foto Langsung** dan **Pilih Foto dari Galeri** (alur lama, tidak berubah).
- Alur langsung = alur Buka Titik biasa: isi formulir dulu (Nama Warung, Pemilik, No WA, Catatan/Keterangan; tanpa titipan awal) → **Ambil Foto** (ambil GPS HP, buka kamera `capture=environment`) → watermark otomatis tercetak di foto (WAKTU, TITIK JOGJA: nama, PENCARI, LATITUDE, LONGITUDE) → "Cek Kembali Data!" → Kirim Final → `submitTitikJogja`.
- Lat/long dari GPS (tanpa OCR, tanpa konfirmasi lokasi). Waktu Foto = waktu foto diambil. Alamat kosong.
- `statusLokasi` = `'GPS langsung'` (nilai ketiga yang diterima server; hanya di DB).

**2. Sheet TITIK_JOGJA dirampingkan** menjadi 10 kolom A–J: No, Pencari Titik, Waktu Foto, Nama Warung, Pemilik, No WA, Lat Long, Keterangan, Link Foto, ID. Alamat, Status Lokasi, Dicatat **tidak** ditulis ke sheet (tetap disimpan di Postgres `titik_jogja`). Tab TITIK_JOGJA lama (hanya baris UJI) dihapus pengguna; GAS membuatnya ulang dengan judul baru.
**3. Isian Alamat dihapus dari formulir frontend** (galeri & langsung) — lokasi cukup lat/long + peta. Alamat hasil OCR tetap dikirim diam-diam ke DB (tidak tampil, tidak bisa diedit); foto langsung mengirim alamat kosong.
