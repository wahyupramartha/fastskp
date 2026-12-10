# FASTSKP (Fast Automated SIANITA Tool for SKP)

Aplikasi lokal (CLI + Web UI) untuk mengambil struktur form realisasi SKP dari
SIANITA, membuat template Excel isian, lalu menginput realisasi secara otomatis
melalui browser (Playwright).

> Ambil data dari SIANITA, unggah file bukti kinerja yang sudah diisi, lalu input otomatis.

Merek/branding Web UI: **FASTSKP** &mdash; *Fast Automated SIANITA Tool for SKP*.
Footer: `© 2026 FASTSKP. Created by I Gede Wahyu Pramartha`.

## Persyaratan

- Node.js 18+ (disarankan LTS terbaru)
- Windows (file `install_deps.bat` disiapkan untuk Windows)

Instal dependensi (sekali):

```bat
install_deps.bat
```

atau manual:

```powershell
npm install
npx playwright install chromium
```

Dependensi runtime: `playwright`, `xlsx` (SheetJS 0.20.3 via CDN).
Tidak ada dependensi dev.

## Struktur file

| File | Fungsi |
|---|---|
| `akun.mjs` | Helper penamaan profil & file per akun |
| `login.mjs` | Buka IMISSU, login manual, simpan sesi per akun |
| `modal_dump.mjs` | Baca form "Tambah Realisasi" tiap kegiatan -> `modals[-akun].json` |
| `build_template.mjs` | Buat template Excel + preview HTML dari `modals[-akun].json` |
| `run_all.mjs` | Jalankan `modal_dump` + `build_template` sekaligus |
| `clear_cookies.mjs` | Hapus cookie sesi login akun (logout paksa) |
| `input_realisasi.mjs` | Isi otomatis form Realisasi SKP dari template Excel yang sudah diisi |
| `server.mjs` | Web server lokal (UI + API) |
| `public/index.html` | Tampilan Web UI (branding FASTSKP) |
| `install_deps.bat` | Install dependensi + browser Playwright (Windows) |
| `package.json`, `package-lock.json` | Daftar dependensi (`playwright`, `xlsx`) |
| `.gitignore` | Pengecualian file sensitif/hasil generate dari git |
| `explore.mjs`, `explore_realisasi.mjs` | (debug) dump halaman/menu SIANITA |

## Alur per akun

Akun `default` memakai folder `profile\` dan file tanpa suffix
(`modals.json`, `template_realisasi_skp_<stamp>.xlsx`).
Akun lain memakai `profile-<nama>\` dan file ber-suffix `-<nama>`,
jadi template antar akun tidak saling menimpa.

```powershell
# 1. Login akun (jendela browser terbuka, login manual)
node login.mjs namaakun

# 2. Baca uraian + bukti kinerja akun tersebut
node modal_dump.mjs namaakun

# 3. Buat template Excel
node build_template.mjs namaakun
```

Tanpa nama akun, semua perintah memakai akun `default`.

`node run_all.mjs [namaakun]` menjalankan langkah 2 dan 3 sekaligus
(login tetap ditangani `modal_dump` lewat jendela browser bila sesi invalid).

Nama file template berisi tanggal & waktu generate:
`template_realisasi_skp_<ddMMyyyyHHmm>.xlsx`
(contoh: `template_realisasi_skp_071220261600.xlsx`).

Hapus cookie sesi akun (mis. ganti akun atau sesi bermasalah):

```powershell
node clear_cookies.mjs namaakun
```

Tanpa nama akun = akun `default`. Cookie dihapus, login berikutnya diminta ulang.
Password tersimpan di profil browser tidak ikut dihapus.

## Template Excel

Sheet:
- **Template Isian** - 1 baris = 1x input realisasi
  (Tanggal Realisasi, Kuantitas, BK 1..n). Realisasi 4x dalam sebulan?
  Buat 4 baris dengan tanggal berbeda.
- **Panduan** - aturan pengisian
- **Detail Bukti Kinerja** - daftar BK + field form aslinya
- **Info Kegiatan** - jabatan, target, satuan hasil

Jumlah kolom BK menyesuaikan akun (maksimum BK antar kegiatan).

## Input realisasi otomatis

Setelah sheet **Template Isian** diisi (tanggal, kuantitas, URL BK):

Setiap baris diproses dengan urutan wajib SIANITA:
**Check Realisasi** (verifikasi URL) &rarr; tunggu semua indikator hijau (status 1)
&rarr; baru **Simpan Realisasi**. Jika ada URL tidak valid / dipakai realisasi
lain, proses berhenti dan pesannya ditampilkan.

```powershell
# cek dulu tanpa menyimpan (dry run): tampilkan baris yang akan diinput
node input_realisasi.mjs "data realisasi.xlsx"

# uji isi form tanpa menyimpan
node input_realisasi.mjs "data realisasi.xlsx" --isi-saja

# benar-benar simpan ke SIANITA (hati-hati: data asli)
node input_realisasi.mjs "data realisasi.xlsx" --submit
```

Tanggal di Excel boleh `YYYY-MM-DD` atau `dd/mm/yyyy` (otomatis dikonversi).
Taruh file template (nama bebas) di folder `input_bukti_kinerja_otomatis\`.
Kalau file tidak disebut, script memakai file terbaru di folder itu; kalau ada
beberapa file, Anda diminta memilih nomornya.

URL bukti kinerja boleh sama dalam satu realisasi, tapi tidak boleh dipakai
di realisasi lain. URL kosong dianggap valid oleh SIANITA.

## Web UI

`node server.mjs` (atau `npm run web`) lalu buka <http://127.0.0.1:3077>.
Halaman memakai judul tab **FASTSKP - Fast Automated SIANITA Tool for SKP**.

Tiga kartu:

1. **1. Ambil Data dari SIANITA** &mdash; tombol **Ambil Data** menjalankan
   `run_all.mjs`; hasil template Excel muncul di bawah tombol dengan tombol
   **Simpan** (pilih lokasi) / **Unduh**. Tombol **Hapus Cookie Akun**
   menghapus cookie sesi login akun `default` (perlu login ulang), berguna
   saat ganti akun atau sesi bermasalah.
2. **2. Unggah File Bukti Kinerja** &mdash; tombol **Unggah** menyimpan file
   `.xlsx` yang sudah diisi ke `input_bukti_kinerja_otomatis\`, lalu data baris
   sheet Template Isian tampil di bawahnya.
3. **3. Input Otomatis Bukti Kinerja** &mdash; tombol **Input Otomatis**
   menjalankan `input_realisasi.mjs` dengan file yang diunggah. Tanpa centang
   "Simpan ke SIANITA" hanya diisi (`--isi-saja`); dengan centang = `--submit`.
   Urutan: isi form &rarr; **Check Realisasi** &rarr; tunggu semua indikator
   hijau &rarr; **Simpan Realisasi**.

Server hanya mendengarkan di `127.0.0.1` (localhost), tidak terbuka ke jaringan.

## Pindah ke laptop lain

1. Copy folder proyek, **tanpa** `node_modules\`, `profile*\`, `uploads\`.
2. Double-click `install_deps.bat` (atau `npm install` + `npx playwright install chromium`).
3. Jalankan `node server.mjs`, buka <http://127.0.0.1:3077>.
4. Login manual di jendela browser saat diminta.

`profile*\` berisi cookie sesi login - jangan dibagikan. File template `xlsx`
berisi data kerja Anda sendiri.

## Keamanan

- Script tidak membaca/menyimpan username atau password; login dilakukan manual
  di browser dan dikirim langsung ke server IMISSU/SIANITA via HTTPS.
- Tidak ada pengiriman data ke server pihak ketiga.
- URL jaringan yang dipakai hanya `imissu.unud.ac.id` dan `sianita.unud.ac.id`.
