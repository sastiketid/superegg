# Buka Titik Jogja — Rencana Implementasi

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Tab "Titik Jogja" di Buka Titik Baru: pilih Pencari Titik, pilih foto Conota dari galeri, server membaca
watermark 3 lapis (Tesseract), sales memeriksa pratinjau + peta, lalu titik tersimpan di Postgres dan sheet TITIK_JOGJA.

**Architecture:** Browser memotong ±40% bawah foto dan mengirimnya ke aksi `bacaWatermarkJogja`. API Node menjalankan
3 lapis ImageMagick→Tesseract (proses anak, antrian serial), mengurai tiap lapis (modul murni `watermark.js`),
menggabungkan secara konsensus, dan menilai lokasi (≥2 lapis sama + Plus Code ≤30 m + kotak DIY). `submitTitikJogja`
menyimpan ke tabel `titik_jogja` dan mengantre outbox `titikJogja`; GAS menulis sheet TITIK_JOGJA + foto Drive.

**Tech Stack:** Node 22 (`pg`, `node:test`), Tesseract + ImageMagick dari apk Alpine, npm `open-location-code`,
HTML/JS polos + Leaflet 1.9.4 (CDN, sudah dipakai di peta-persebaran.html), Google Apps Script via clasp.

**Spec:** `docs/superpowers/specs/2026-12-04-titik-jogja-design.md`

## Global Constraints

- Bukan tujuan: tidak menyentuh MASTER_WARUNG/rute/laporan/peta/hutang; tidak ada titipan awal.
- Repo `sastiketid/superegg` **publik**: foto contoh & data orang sungguhan (nama & nomor dari foto contoh)
  **tidak boleh** di-commit. Fixture uji memakai data rekaan.
- Pencari Titik: tepat `['Guntur', 'Sakha']` — satu konstanta di frontend dan satu di server.
- Kotak DIY: lat −8,25…−7,50; long 110,00…110,85. Plus Code cocok bila jarak ≤ 30 m.
- Status lokasi tersimpan: `'Terverifikasi'` atau `'Dicek manual'`.
- Kontainer API: `mem_limit`/`memswap_limit` 256m, `cpus` 0.5 (boleh 1.0 hanya bila 3 lapis > 10 dtk), heap Node 72 MB,
  `OMP_THREAD_LIMIT=1`. Total OCR per permintaan < 20 dtk (timeout), target < 10 dtk.
- Kolom TITIK_JOGJA A–M: No, Pencari Titik, Waktu Foto, Nama Warung, Pemilik, No WA, Lat Long, Alamat, Keterangan,
  Status Lokasi, Link Foto, Dicatat, ID. No WA & Lat Long berformat teks.
- Setelah terkirim, sheet TITIK_JOGJA = acuan: **jangan** ikutkan ke `selaraskan.js`, cabang `hapus`, atau ekspor ulang.
- Frontend ter-deploy otomatis oleh Vercel saat push ke `main` → push frontend **hanya setelah** API & GAS live,
  dan push butuh persetujuan pengguna.
- Gaya kode: ikuti file yang ada (bahasa Indonesia untuk nama & komentar, tanpa framework baru, tanpa build step).

## Review Focus

1. **Nama warung terpotong 2 baris / baris tergabung oleh OCR** → semua baris di atas baris waktu digabung jadi baris
   pertama. Uji: `urai_namaDuaBaris` (Task 2).
2. **Format nomor beragam** (`+62 813-…`, `62813…`, `0813 9999 0000`, `)` di ujung) → selalu jadi `08…` tanpa pemisah;
   angka pendek di nama ("Warung 99") **bukan** nomor. Uji: `urai_formatNomor`, `urai_angkaDiNamaBukanNomor` (Task 2).
3. **Salah baca koordinat** (koma/titik tertukar, `O`→`0`, tanda minus hilang) → dinormalkan bila jelas; minus hilang
   **tidak** dibetulkan diam-diam → di luar DIY → ragu. Uji: `urai_koordinatBerisik`, `lokasi_minusHilangRagu` (Task 2/3).
4. **Foto tanpa watermark / Tesseract gagal / timeout** → `success:true`, isian kosong, `lokasi.yakin=false`
   alasan `'tidak terbaca'`; alur manual tetap jalan. Uji: `gabung_semuaKosong` (Task 3) + langkah verifikasi Task 4.
5. **Dua sales membaca bersamaan** → antrian serial, permintaan kedua menunggu (tidak gagal, tidak paralel). Uji:
   `antre_serial` (Task 1).

---

## File Structure

| File | Tanggung jawab |
|---|---|
| `server/api/ocr.js` (baru) | Jalankan 3 lapis ImageMagick→Tesseract pada buffer JPEG; antrian serial; timeout |
| `server/api/watermark.js` (baru) | Murni: urai teks 1 lapis, gabung 3 lapis, Plus Code, nilai lokasi |
| `server/api/titik-jogja.js` (baru) | Murni: `PENCARI_TITIK`, validasi & normalisasi payload submit |
| `server/api/test/*.test.js` (baru) | Uji `node --test` untuk tiga modul di atas |
| `server/api/cek-ocr.js` (baru) | Alat manual: `node cek-ocr.js foto.jpg` → cetak teks 3 lapis + hasil gabungan |
| `server/api/server.js` | Aksi `bacaWatermarkJogja`, `submitTitikJogja` |
| `server/api/schema.sql` | Tabel `titik_jogja` |
| `server/api/Dockerfile`, `server/docker-compose.yml` | apk tesseract/imagemagick, memori 256m, env |
| `backend-prod/Config.gs`, `backend-prod/SyncService.gs` | Sheet & cabang sinkron `titikJogja` |
| `web-prod/titik-baru.html` | Tab ketiga + markup mode Jogja + Leaflet |
| `web-prod/shared/titik-jogja.js` (baru) | Logika mode Jogja (pilih pencari, potong foto, pratinjau, peta, konfirmasi, kirim) |
| `server/README.md` | Catatan OCR, memori, hasil pengukuran |

---

### Task 1: Runner OCR di kontainer + spike teks nyata

**Files:**
- Create: `server/api/ocr.js`, `server/api/cek-ocr.js`, `server/api/test/ocr.test.js`
- Modify: `server/api/Dockerfile`, `server/docker-compose.yml`, `server/api/package.json` (script `test`)

**Interfaces:**
- Produces: `bacaTigaLapis(jpegBuffer: Buffer) -> Promise<Array<{lapis: 1|2|3, teks: string, keyakinan: number}>>`
  (lapis gagal → `teks: ''`, `keyakinan: 0`; tidak pernah melempar). `antreSerial(fn: () => Promise<T>) -> Promise<T>`
  (diekspor untuk uji). Konstanta `LAPIS` berisi argumen ImageMagick + `psm` tiap lapis.

- [ ] **Step 1: Tulis uji `antre_serial`** di `test/ocr.test.js`: tiga `antreSerial(() => tunda(50))` dipanggil
  serentak mencatat waktu mulai/selesai; assert tidak ada yang tumpang tindih (mulai[i+1] ≥ selesai[i]), dan
  `antreSerial` yang fn-nya melempar tidak menghentikan antrian berikutnya.
- [ ] **Step 2:** `cd server/api && node --test test/` → FAIL (`ocr.js` belum ada).
- [ ] **Step 3: Implementasi `ocr.js`.** Tiap lapis = `magick - -colorspace Gray -resize 200% <arg lapis> png:-` dipipe ke
  `tesseract stdin stdout -l eng --psm <n> tsv`; teks disusun ulang per baris dari TSV, `keyakinan` = rata-rata `conf`
  kata (≥0). Awal LAPIS: (1) `-negate`, psm 6; (2) `-threshold 75% -negate`, psm 6; (3) `-threshold 60% -negate`, psm 4.
  Lapis jalan berurutan di dalam satu `antreSerial`; timeout per lapis 6 dtk (kill proses), total ≤ 20 dtk.
- [ ] **Step 4:** `node --test test/` → PASS.
- [ ] **Step 5: Dockerfile & compose.** `RUN apk add --no-cache tesseract-ocr tesseract-ocr-data-eng imagemagick`
  sebelum `npm ci`; compose `api`: `mem_limit: 256m`, `memswap_limit: 256m`, env `OMP_THREAD_LIMIT: "1"`,
  `pids_limit` 50 dipertahankan kecuali spike menunjukkan kurang. Tambah `open-location-code` ke dependencies
  (dipakai Task 3) dan script `"test": "node --test test/"`.
- [ ] **Step 6: Spike di VPS tanpa menyentuh kontainer produksi.** Salin `server/api` ke `~/supermuncul-uji/api` di
  VPS (tar|ssh, lihat `server/README.md`), `docker build -t supermuncul-api:uji ~/supermuncul-uji/api`, salin foto contoh
  ke `~/supermuncul-uji/foto.jpg`, lalu potong 40% bawah dan jalankan:
  `docker run --rm --memory 256m --cpus 0.5 -e OMP_THREAD_LIMIT=1 -v ~/supermuncul-uji:/x supermuncul-api:uji node cek-ocr.js /x/foto.jpg`
  (`cek-ocr.js` sendiri yang memotong 40% bawah dengan `magick -gravity South -crop 100%x40%+0+0`).
  Expected: ketiga lapis memuat `-7.85393, 110.32935` dan `48WH+CQG`; catat durasi total dan memori puncak
  (`docker stats` di terminal kedua). Bila lapis tidak terbaca, setel `LAPIS` sampai ≥ 2 lapis benar. Catat teks
  mentah tiap lapis **hanya di scratchpad**, lalu buat fixture rekaan `test/fixtures/lapis-{1,2,3}.txt` dengan
  struktur & jenis derau yang sama tetapi nama `Warung Contoh ( Bu Rina`, nomor `0812-3456-7890`, koordinat dan
  Plus Code **tetap** `-7.85393, 110.32935` / `48WH+CQG, Area Sawah, Kec. Sewon, 55186`.
- [ ] **Step 7:** Hapus `~/supermuncul-uji` dan image `supermuncul-api:uji` di VPS. Commit:
  `git add server/api/ocr.js server/api/cek-ocr.js server/api/test server/api/Dockerfile server/api/package*.json server/docker-compose.yml`
  → `git commit -m "OCR watermark 3 lapis (Tesseract) + antrian serial"`

### Task 2: Pengurai satu lapis

**Files:**
- Create: `server/api/watermark.js`, `server/api/test/watermark.test.js`

**Interfaces:**
- Produces: `uraiLapis(teks: string) -> { nama, pemilik, hp, lat: number|null, long: number|null, waktuFoto, alamat,
  plusCode }` (string kosong bila tak ada). `normalHp(s) -> string` (`08…` digit saja, atau `''`).

- [ ] **Step 1: Tulis uji** (nama uji = nama `test(...)`):
  - `urai_contohConota`: teks fixture lapis-1 → `nama 'Warung Contoh'`, `pemilik 'Bu Rina'`, `hp '081234567890'`,
    `lat -7.85393`, `long 110.32935`, `waktuFoto '02.12.2026 16:56'`, `plusCode '48WH+CQG'`,
    `alamat 'Area Sawah, Kec. Sewon, 55186'`.
  - `urai_hanyaNama`: baris pertama `Warung Bu Sri` → nama `'Warung Bu Sri'`, pemilik `''`, hp `''`.
  - `urai_namaPlusNomor`: `Bu Sri 0813-1111-2222` → nama `'Bu Sri'`, pemilik `'Bu Sri'`, hp `'081311112222'`.
  - `urai_namaDuaBaris`: `Angkringan Pak Kumis Jalan` + baris `Parangtritis ( Pak Ali 0812...` di atas waktu → nama
    `'Angkringan Pak Kumis Jalan Parangtritis'`, pemilik `'Pak Ali'`.
  - `urai_formatNomor`: `+62 813-9999-0000`, `62813 9999 0000`, `0813 9999 0000)` → semuanya `'081399990000'`.
  - `urai_angkaDiNamaBukanNomor`: `Warung 99` → nama `'Warung 99'`, hp `''`.
  - `urai_koordinatBerisik`: `-7,85393. 110.32935`, `-7.8S393, 11O.32935` (S→5, O→0) → `-7.85393`, `110.32935`;
    `7.85393, 110.32935` (minus hilang) → lat `7.85393` (tidak dibetulkan).
  - `urai_kosong`: `''` dan teks acak → semua isian kosong/null.
- [ ] **Step 2:** `node --test test/` → FAIL.
- [ ] **Step 3: Implementasi `uraiLapis`** sesuai spek §2: cari baris waktu (`DD[./-]MM[./-]YYYY HH[:.]MM`); semua baris
  di atasnya digabung = baris pertama; koordinat & Plus Code dicari di seluruh teks setelah normalisasi salah baca
  hanya di token yang mirip angka (O→0, S→5, l/I→1, koma desimal→titik); nomor = deret ≥ 9 digit berawalan
  `08`/`628`/`+628`; pemecahan baris pertama mengikuti tabel 4 pola di spek (pola tanpa `(` + nomor → pemilik = nama).
- [ ] **Step 4:** `node --test test/` → PASS.
- [ ] **Step 5:** Commit `"Pengurai watermark Conota (4 pola baris pertama)"`.

### Task 3: Gabung 3 lapis + penilaian lokasi

**Files:**
- Modify: `server/api/watermark.js`, `server/api/test/watermark.test.js`

**Interfaces:**
- Consumes: `uraiLapis` (Task 2); `bacaTigaLapis` hasil (Task 1).
- Produces: `gabungLapis(lapis: Array<{teks, keyakinan}>) -> { isian: {nama, pemilik, hp, lat, long, waktuFoto, alamat,
  plusCode}, ragu: string[], setujuKoordinat: number }`; `nilaiLokasi(isian, setujuKoordinat) -> { yakin: boolean,
  alasan: string }`; `jarakMeter(lat1, lng1, lat2, lng2) -> number`.

- [ ] **Step 1: Tulis uji:**
  - `gabung_mayoritas`: dua lapis koordinat `-7.85393, 110.32935`, satu `-7.85398, 110.32935` → isian koordinat
    mayoritas, `setujuKoordinat 2`, `'lat'` tidak di `ragu`.
  - `gabung_semuaBeda`: tiga koordinat berbeda → ambil lapis `keyakinan` tertinggi, `ragu` memuat `'lat'`,`'long'`,
    `setujuKoordinat 1`.
  - `gabung_polaNamaSamaDenganPemilik`: hasil pola "nama + nomor" → `ragu` memuat `'nama'` dan `'pemilik'`.
  - `gabung_semuaKosong`: tiga teks `''` → isian kosong, `nilaiLokasi` → `{yakin:false, alasan:'tidak terbaca'}`.
  - `lokasi_terverifikasi`: `-7.85393, 110.32935` + `48WH+CQG`, setuju 2 → `yakin true`.
  - `lokasi_plusCodeTidakCocok`: `-7.85393, 110.32985` + `48WH+CQG` → `yakin false`, alasan `'kode lokasi tidak cocok'`.
  - `lokasi_tanpaPlusCode` → alasan `'kode lokasi tidak terbaca'`; `lokasi_satuLapis` (setuju 1) → alasan
    `'hanya 1 dari 3 pembacaan sama'`; `lokasi_minusHilangRagu` (`7.85393, 110.32935`) → alasan `'di luar wilayah DIY'`.
  - `jarak_plusCodeContoh`: titik pusat dari `recoverNearest('48WH+CQG', -7.85393, 110.32935)` berjarak < 30 m
    (nilai sebenarnya ±11 m) dari `-7.85393, 110.32935`.
- [ ] **Step 2:** `node --test test/` → FAIL.
- [ ] **Step 3: Implementasi.** Konsensus per isian: nilai yang muncul di ≥ 2 lapis menang; kalau tidak, lapis keyakinan
  tertinggi + masuk `ragu`. Pola "nama + nomor tanpa `(`" selalu menandai `nama` & `pemilik` ragu. Plus Code via
  `OpenLocationCode.recoverNearest` + `decode` (npm `open-location-code`). Urutan cek `nilaiLokasi`: tidak terbaca →
  di luar wilayah DIY → hanya 1 dari 3 → kode lokasi tidak terbaca → kode lokasi tidak cocok → yakin.
- [ ] **Step 4:** `node --test test/` → PASS.
- [ ] **Step 5:** Commit `"Konsensus 3 lapis + verifikasi Plus Code & wilayah DIY"`.

### Task 4: Aksi API + tabel

**Files:**
- Create: `server/api/titik-jogja.js`, `server/api/test/titik-jogja.test.js`
- Modify: `server/api/server.js` (objek `aksi`), `server/api/schema.sql`

**Interfaces:**
- Consumes: `bacaTigaLapis`, `gabungLapis`, `nilaiLokasi`, `jarakMeter`.
- Produces (kontrak frontend, Task 6):
  - `bacaWatermarkJogja({ potongan: dataUrlJpeg })` → `{ success, isian, ragu, lokasi: {yakin, alasan},
    duplikat: [{nama, dicatat}] }`
  - `submitTitikJogja({ pencari, nama, pemilik, hp, lat, long, waktuFoto, alamat, keterangan, statusLokasi, fotoBase64 })`
    → `{ success, message, id }`
  - `titik-jogja.js`: `PENCARI_TITIK = ['Guntur','Sakha']`; `validasiTitikJogja(d) -> { ok: true, nilai } | { ok:false, pesan }`.
  - Outbox `jenis:'titikJogja'`, `isi: { id, pencari, waktuFoto, nama, pemilik, hp, latlong, alamat, keterangan,
    statusLokasi, dicatat: ISO }`, nama file `${safeTs(waktuFoto)} - ${nama}.jpg`.

- [ ] **Step 1: Tulis uji `titik-jogja.test.js`:** pencari `'Budi'` → `pesan 'Pencari titik tidak dikenal.'`; nama kosong →
  `'Nama warung wajib diisi.'`; lat/long `0,0` atau NaN → `'Lokasi tidak valid.'`; foto bukan data URL →
  `'Foto wajib ada.'`; `statusLokasi` selain dua nilai → dipaksa `'Dicek manual'`; nilai valid → `latlong`
  `'-7.853930, 110.329350'` (format `teksLatLong` yang ada), `hp` dinormalkan `normalHp`.
- [ ] **Step 2:** `node --test test/` → FAIL. **Step 3:** implementasi `titik-jogja.js` (pindahkan/ekspor ulang
  `koordinatValid`, `teksLatLong`, `fotoValid` dari server.js ke modul ini atau lib.js agar tidak terduplikasi).
  **Step 4:** PASS.
- [ ] **Step 5: `schema.sql`:** tabel `titik_jogja` seperti spek §5 **dengan** kolom `pencari`, tanpa kolom `sales`.
- [ ] **Step 6: `server.js`:** `bacaWatermarkJogja` — tolak `potongan` bukan data URL gambar atau > 2 MB
  (`'Potongan foto tidak valid.'`); jalankan `bacaTigaLapis` → `gabungLapis` → `nilaiLokasi`; duplikat = baris
  `titik_jogja` dengan `lower(trim(nama))` sama **atau** `jarakMeter` < 30 m (ambil semua baris, hitung di JS —
  datanya ratusan). Galat apa pun dari OCR → tetap `success:true` dengan isian kosong & alasan `'tidak terbaca'`.
  `submitTitikJogja` — `validasiTitikJogja`, insert + `antre(c, 'titikJogja', isi, foto, namaFile)` dalam `tx`.
  Pemicu sinkron sudah tercakup awalan `submit`.
- [ ] **Step 7: Verifikasi lokal tanpa DB:** `node -e "require('./server.js')"` tidak bisa jalan tanpa PG — cukup
  `node --check server.js` dan `node --test test/` → PASS. Uji ujung-ke-ujung dilakukan di Task 7.
- [ ] **Step 8:** Commit `"Aksi bacaWatermarkJogja & submitTitikJogja + tabel titik_jogja"`.

### Task 5: Apps Script — sheet TITIK_JOGJA

**Files:**
- Modify: `backend-prod/Config.gs`, `backend-prod/SyncService.gs`
- Create (lokal, gitignored): `backend-prod/Secret.gs`

**Interfaces:**
- Consumes: outbox `titikJogja` (Task 4). Produces: respons `{ success: true, foto: urlDrive }`.

- [ ] **Step 1: Akses clasp.** `npm i -g @google/clasp`; minta pengguna menjalankan `! clasp login` (akun Google pemilik
  spreadsheet). `clasp pull` ke folder scratchpad dengan `.clasp.json` yang sama (scriptId dari
  `backend-prod/.clasp.json`), lalu `diff -r` dengan `backend-prod/`. `clasp deployments` + `clasp versions`: catat
  ID deployment sinkron (sama dengan ID di `GAS_SYNC_URL` VPS) dan **nomor versi yang sedang dipakai** = titik rollback.
- [ ] **Step 1b: Baca SEMUA skrip GAS live sebelum mengubah apa pun** (permintaan pengguna: perbaikan sebelumnya sempat
  membuat aplikasi macet). Baca utuh setiap file hasil pull (`Gateway.gs`, `SyncService.gs`, `Config.gs`, `Utils.gs`,
  semua `*Service.gs`, `DevTools.gs`, `appsscript.json`, `Secret.gs` tanpa mencetak nilainya). Tulis catatan singkat di
  scratchpad: alur `doPost` → aksi sinkron, cek `SYNC_SECRET`, trigger `onEdit`/`kirimEditKeApi`, sheet antrian `_SINKRON`,
  nama fungsi global yang dipakai (hindari bentrok nama — semua `.gs` berbagi satu namespace global), dan scope di
  `appsscript.json`. Bila kode live beda dari repo, **kode live yang jadi dasar** perubahan (salin ke `backend-prod/`,
  commit terpisah "Samakan backend-prod dengan GAS live") dan laporkan bedanya ke pengguna sebelum lanjut.
  Perubahan Task 5 harus **murni tambahan**: tidak mengubah fungsi/konstanta yang sudah ada, tidak menambah scope OAuth
  baru (DriveApp & SpreadsheetApp sudah dipakai), tidak mengubah `appsscript.json`.
- [ ] **Step 2:** Salin `Secret.gs` hasil pull ke `backend-prod/Secret.gs`; pastikan `SYNC_SECRET` di dalamnya sama dengan
  `SYNC_SECRET` di `~/supermuncul/.env` VPS (bandingkan hash `sha256`, jangan cetak nilainya). `git status` tidak
  menampilkan `Secret.gs`.
- [ ] **Step 3: `Config.gs`:** `SHEET_NAME_TITIK_JOGJA = "TITIK_JOGJA"`, `COL_JOGJA_*` untuk kolom A–M (spek §6),
  `JUDUL_TITIK_JOGJA` = 13 judul kolom persis seperti Global Constraints.
- [ ] **Step 4: `SyncService.gs`:** fungsi `ambilSheetTitikJogja()` (buat sheet + baris judul tebal + freeze baris 1 bila
  belum ada); cabang `if (data.jenis === 'titikJogja')`: upload foto ke `ambilOrBuatFolderBersama(DRIVE_FOLDER_ID_BUKTI_V2,
  "TITIK_JOGJA")` bila `data.foto`, lalu `tulisBarisById(sheet, COL_JOGJA_ID, isi.id, COL_JOGJA_PENCARI, [...11 nilai B–L],
  [COL_JOGJA_HP, COL_JOGJA_LATLONG])`; kolom A diisi nomor urut (`row - 1`) bila kosong; `Dicatat` = `new Date(isi.dicatat)`.
  Kembalikan `{ success: true, foto }`. Tidak menyentuh `eksporSemuaInternal` / `hapus`.
- [ ] **Step 5: Uji di editor GAS** (setelah push di Task 7, bukan sekarang): tidak ada. Commit perubahan `.gs`:
  `"Sinkron titik Jogja ke sheet TITIK_JOGJA"`.

### Task 6: Frontend mode Titik Jogja

**Files:**
- Create: `web-prod/shared/titik-jogja.js`
- Modify: `web-prod/titik-baru.html`

**Interfaces:**
- Consumes: kontrak Task 4; dari `app.js`: `jalankanFetchAPI`, `tampilAlert`, `tampilLoadingTombol`,
  `sembunyikanLoadingTombol`, `kompresCanvasKeDataUrl`, `dibukaDariRute`.
- Produces: `setMode('jogja')` di titik-baru.html memanggil `mulaiModeJogja()` dari `titik-jogja.js`; mode lain memanggil
  `tutupModeJogja()`.

- [ ] **Step 1: Markup.** `.mode-tabs` jadi `repeat(3, 1fr)`, tombol ketiga `id="mode-jogja"` label `Titik Jogja`,
  disembunyikan bila `dibukaDariRute()`. Section `#jogja-section` (tersembunyi di mode lain) berisi: `<select id="jg-pencari">`
  (opsi kosong "Pilih pencari titik…" + `PENCARI_TITIK`), tombol `Pilih Foto dari Galeri` + `<input type=file accept="image/*"
  id="jg-file">` **tanpa** `capture`, area status "Membaca watermark…", pratinjau `<img>` (ketuk = buka ukuran penuh),
  isian `jg-nama, jg-pemilik, jg-hp, jg-lat, jg-long, jg-waktu, jg-alamat, jg-keterangan`, lencana `#jg-lencana`, peta
  `#jg-peta` (tinggi 220px), kotak duplikat, centang `#jg-yakin` "Saya sudah memastikan titik di peta sesuai lokasi warung",
  ringkasan konfirmasi. Muat Leaflet CSS/JS 1.9.4 dari unpkg seperti `peta-persebaran.html`, lalu
  `shared/titik-jogja.js` setelah `app.js`.
- [ ] **Step 2: `titik-jogja.js` — alur.** Pencari tersimpan di `localStorage['superEggoV2_pencariTitik']`
  (pakai prefiks kunci yang sudah ada), wajib dipilih sebelum file dibuka. Setelah file dipilih: gambar ke canvas,
  `potongan` = 40% bawah pada resolusi asli, JPEG 0.92; `fotoBase64` = foto utuh lebar maks 1280 via
  `kompresCanvasKeDataUrl(canvas, 400)`. Panggil `jalankanFetchAPI('bacaWatermarkJogja', {potongan}, 40000)`; isi
  isian; isian di `ragu` diberi kelas `.isian-cek` (border kuning + teks "cek, mungkin salah baca") dan isian kosong
  "tidak terbaca, isi manual". Lencana hijau "Lokasi terverifikasi" / kuning "Lokasi perlu dicek: <alasan>".
  Peta: pusat pin di lat/long (atau pusat Jogja `-7.80, 110.37` zoom 11 bila kosong), ubah isian → pin pindah,
  ketuk peta → isi lat/long 6 desimal.
- [ ] **Step 3: Aturan kirim.** `perluKonfirmasi = !lokasi.yakin || latLongDiubahManual`; bila true, centang `#jg-yakin`
  wajib. Validasi sebelum ringkasan: pencari, nama, lat/long angka valid. Ringkasan "Cek Kembali Data!" → **Kirim
  Final** → `submitTitikJogja` dengan `statusLokasi = perluKonfirmasi ? 'Dicek manual' : 'Terverifikasi'`. Sukses →
  `tampilAlert('success', …)`, bersihkan isian kecuali pencari, kembali ke langkah pilih foto (tetap di mode Jogja).
- [ ] **Step 4: Verifikasi lokal.** `npx serve web-prod` (atau `python3 -m http.server`) lalu buka
  `/titik-baru.html` di Chrome: tab ketiga muncul, Toko Baru & Aktifkan Toko Stop tetap sama, mode Jogja menampilkan
  dropdown & tombol galeri, memilih foto contoh memotong & memanggil `/api/proxy` (gagal 404 lokal → alert koneksi,
  alur manual dengan peta tetap bisa diisi dan centang muncul). Tidak ada error di konsol selain 404 proxy.
- [ ] **Step 5:** Commit `"Tab Titik Jogja di Buka Titik Baru"` (**belum** push).

### Task 7: Deploy & uji ujung-ke-ujung

**Files:**
- Modify: `server/README.md` (bagian OCR: paket, memori, hasil ukur Task 1, cara `cek-ocr.js`, TITIK_JOGJA = acuan sheet)

- [ ] **Step 1: API.** Ikuti `server/README.md` (tar `server/` → VPS, `docker compose up -d --build`). Expected:
  `curl -s 127.0.0.1:8082/health` → `ok:true`; `docker stats` API < 256 MiB; tabel `titik_jogja` ada
  (`docker compose exec db psql -U supermuncul -c '\d titik_jogja'`).
- [ ] **Step 2: GAS.** Sebelum push: `curl /health` → `outboxAntre 0, outboxGagal 0` (jangan deploy saat ada antrian).
  `cd backend-prod && clasp push -f && clasp deploy -i <ID deployment sinkron dari GAS_SYNC_URL> -d "Titik Jogja"`.
  Hanya deployment sinkron yang diperbarui; deployment "Produksi lama" tidak disentuh. Sesudahnya cek alur lama tetap
  jalan: tunggu tarikan edit berkala (≤ 20 dtk) → `/health` `tarikEditTerakhir` baru & `outboxGagal 0`; log API
  (`docker compose logs --since 5m api`) tanpa error sinkron. **Bila ada error:** rollback segera
  `clasp deploy -V <versi lama dari Step 1> -i <ID deployment sinkron>`, lalu laporkan.
- [ ] **Step 3: Uji API langsung di VPS** dengan potongan foto contoh (lewat `curl` + `x-api-key` dari `.env`, payload
  dibuat dengan `cek-ocr.js --payload`): `bacaWatermarkJogja` → nama `Warung Contoh`, pemilik `Bu Rina`,
  hp `081234567890`, `-7.85393, 110.32935`, `lokasi.yakin true`, durasi < 10 dtk. `submitTitikJogja` dengan
  `keterangan 'UJI - hapus'` → baris muncul di TITIK_JOGJA ≤ 1 menit, foto di folder Drive `TITIK_JOGJA`, No WA tetap
  berawalan 0. Lalu hapus baris uji di sheet (sheet = acuan) dan `delete from titik_jogja where keterangan='UJI - hapus'`.
- [ ] **Step 4: Frontend.** Minta persetujuan pengguna, lalu `git push origin main` (Vercel deploy otomatis). Uji di
  `supermuncul.suksesalamsemesta.my.id/titik-baru.html` dengan foto contoh; minta pengguna mencoba di HP (galeri
  Android + 1 foto Conota lain). Toko Baru & Aktifkan Toko Stop dibuka saja (tanpa kirim) untuk cek tidak rusak.
- [ ] **Step 5:** Commit README `"Catat OCR titik Jogja di README"` dan push bersama Step 4.
