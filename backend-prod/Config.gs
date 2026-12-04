// ==========================================
// KONFIGURASI GLOBAL (SUPEREGG V2 - PRODUCTION)
// ==========================================
// Backend ini untuk spreadsheet PRODUCTION (sudah dikonversi ke skema V2 PRD).
// Folder Drive di bawah dipakai bersama kode V1 lama, supaya foto pengiriman
// baru tetap masuk ke lokasi yang sudah dikenal.
// Sheet dicari lewat NAMA tab (getSheetByName), bukan GID, karena tab-tab ini
// baru dibuat manual sesuai SHEET.md, GID belum tentu sama di tiap salinan.

const SHEET_NAME_MASTER = "MASTER_WARUNG";
const SHEET_NAME_END_CUSTOMER = "END_CUSTOMER";
const SHEET_NAME_WARUNG_STOP = "WARUNG_STOP";

// Kolom MASTER_WARUNG (1-based, sesuai SHEET.md kolom A-Q + 1 kolom ID tersembunyi)
const COL_MASTER_NO = 1;               // A - formula, jangan ditulis backend
const COL_MASTER_NAMA = 2;             // B
const COL_MASTER_PEMILIK = 3;          // C
const COL_MASTER_HP = 4;               // D
const COL_MASTER_LATLONG = 5;          // E - format teks "lat, lng" (desimal titik)
const COL_MASTER_RIWAYAT_TERJUAL = 6;  // F
const COL_MASTER_STOK_SEKARANG = 7;    // G - "Telur di Warung (Saat ini)"
const COL_MASTER_KIRIM_TERAKHIR = 8;   // H
const COL_MASTER_SETORAN_TERAKHIR = 9; // I
const COL_MASTER_RIWAYAT_SETORAN = 10; // J
const COL_MASTER_RIWAYAT_SISA = 11;    // K
const COL_MASTER_SISA_TERAKHIR = 12;   // L
const COL_MASTER_KETERANGAN = 13;      // M
const COL_MASTER_FOTO_TERAKHIR = 14;   // N - link file foto terbaru
const COL_MASTER_FOLDER_FOTO = 15;     // O - link folder Drive toko ini
const COL_MASTER_JADWAL = 16;          // P - tidak disentuh Laporan Satuan
const COL_MASTER_TOTAL_KIRIM = 17;     // Q - counter, sumber "Nomor" nama file foto
const COL_MASTER_ID = 18;              // R - ID unik tersembunyi (UUID), tidak ada di SHEET.md

// Kolom WARUNG_STOP (1-based, A-K -- J & K ditambah manual di spreadsheet, SHEET.md belum diupdate)
const COL_STOP_NO = 1;                 // A - formula
const COL_STOP_NAMA = 2;               // B
const COL_STOP_PEMILIK = 3;            // C
const COL_STOP_HP = 4;                 // D
const COL_STOP_LATLONG = 5;            // E
const COL_STOP_RIWAYAT_TERJUAL = 6;    // F
const COL_STOP_RIWAYAT_SETORAN = 7;    // G
const COL_STOP_RIWAYAT_SISA = 8;       // H
const COL_STOP_FOLDER_FOTO = 9;        // I
const COL_STOP_TOTAL_KIRIM = 10;       // J - Total Pengiriman (dibawa dari MASTER_WARUNG kolom Q)
const COL_STOP_ID = 11;                // K - ID unik tersembunyi (UUID), sama nilainya dgn asal

// Kolom END_CUSTOMER (1-based, sesuai SHEET.md kolom A-F)
const COL_ENDCUST_NO = 1;              // A - formula
const COL_ENDCUST_NAMA = 2;            // B
const COL_ENDCUST_SALES = 3;           // C
const COL_ENDCUST_HP = 4;              // D
const COL_ENDCUST_JUMLAH = 5;          // E
const COL_ENDCUST_FOTO = 6;            // F - opsional, boleh kosong

// Folder Drive induk (tempat subfolder per-toko dibuat) -- folder production yang sama
// yang sudah dipakai kode V1 lama (DriveApp.getFolderById di Code.js), supaya foto baru
// tetap masuk ke lokasi yang sudah dikenal.
const DRIVE_FOLDER_ID_BUKTI_V2 = "1mTW30DulUaMJOXgUzS-RUFJ-vIut71du";

const HARGA_PER_BUTIR = 3500;

// Sejak 14 Okt 2026 database VPS = sumber utama, GAS cuma cermin spreadsheet (SyncService.gs).
// false = aksi aplikasi lama (getDaftarTokoAktif, submitLaporanSatuan, dst.) ditolak, supaya tidak
// ada yang menulis langsung ke sheet dan bikin sheet/DB tidak sinkron. Aksi sinkron tetap jalan.
// ROLLBACK ke GAS: ubah ke true -> clasp push -> redeploy deployment produksi lama -> hapus API_URL di Vercel.
const AKSI_LANGSUNG_AKTIF = false;

// Endpoint API VPS untuk push edit manual MASTER_WARUNG (trigger kirimEditKeApi, SyncService.gs).
const API_PUSH_EDIT_URL = "https://supermuncul-api.imaga.site/sheet-edit";

// Nama hari Indonesia, index sesuai Date.getDay() (0=Minggu ... 6=Sabtu)
const HARI_INDONESIA = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', "Jum'at", 'Sabtu'];

// Sheet TITIK_JOGJA (Buka Titik Jogja): kolom A-M, satu baris per titik, kunci = ID di kolom M.
const SHEET_NAME_TITIK_JOGJA = "TITIK_JOGJA";
const COL_JOGJA_NO = 1;
const COL_JOGJA_PENCARI = 2;
const COL_JOGJA_WAKTU_FOTO = 3;
const COL_JOGJA_NAMA = 4;
const COL_JOGJA_PEMILIK = 5;
const COL_JOGJA_HP = 6;
const COL_JOGJA_LATLONG = 7;
const COL_JOGJA_ALAMAT = 8;
const COL_JOGJA_KETERANGAN = 9;
const COL_JOGJA_STATUS = 10;
const COL_JOGJA_LINK_FOTO = 11;
const COL_JOGJA_DICATAT = 12;
const COL_JOGJA_ID = 13;
const JUDUL_TITIK_JOGJA = ["No", "Pencari Titik", "Waktu Foto", "Nama Warung", "Pemilik", "No WA", "Lat Long", "Alamat", "Keterangan", "Status Lokasi", "Link Foto", "Dicatat", "ID"];
