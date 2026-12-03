# Qweaz: Eldiru Quiz Capture & List

Ekstensi browser Manifest V3 (Google Chrome, Microsoft Edge, dan Brave) untuk mengambil seluruh halaman soal quiz **Eldiru Unsoed** (Moodle) menjadi satu tampilan gabungan, mengunduh tangkapan layar penuh (PNG) atau PDF, mengekspor daftar soal ke Markdown/JSON/HTML, serta mengisi jawaban secara otomatis melalui tab **Input**.

Dirancang agar Anda tidak perlu membuka halaman dan melakukan screenshot satu per satu, baik pada pengaturan 1 soal per halaman, 10 soal per halaman, maupun mode review.

---

## Tampilan Ekstensi

### Popup Kontrol (Ambil & Input)

| Tab Ambil (Capture & SS) | Tab Input (Auto-Fill Jawaban) |
| :---: | :---: |
| ![Popup Tab Ambil](docs/screenshots/popup-capture.png) | ![Popup Tab Input](docs/screenshots/popup-input.png) |

### Halaman Gabungan (Viewer)

**Mode Penuh** (siap untuk Unduh SS PNG atau Simpan PDF):

![Viewer Mode Penuh](docs/screenshots/viewer-full.png)

**Mode Ringkas** (untuk membaca cepat, mencari soal, atau menyalin per nomor):

![Viewer Mode Ringkas](docs/screenshots/viewer-list.png)

---

## Fitur Utama

- **Ambil Seluruh Halaman Otomatis**
  - Mengumpulkan semua soal pada `attempt.php`, `review.php`, dan `summary.php` lengkap dengan gambar secara offline (Base64 hingga 8 MB per gambar).
  - Mendukung layout 1 soal per halaman, 5/10/N soal per halaman, maupun `showall=1` saat review, serta mendeteksi soal terkunci pada kuis bertipe *Sequential*.
  - Setelah pemindaian selesai, tombol cepat **Copy MD** dan **Lihat Detail** langsung muncul di popup agar Anda bisa langsung menyalin Markdown (+ Prompt AI) ke clipboard tanpa harus membuka halaman detail terlebih dahulu. Jika opsi **Unduh screenshot semua soal (PNG)** dicentang sebelum memindai, halaman detail langsung dibuka untuk mengunduh PNG penuh dan tombol **Unduh SS (PNG)** diaktifkan.
- **Screenshot Penuh PNG & Simpan PDF**
  - **Unduh SS (PNG)** (tampil bila checkbox screenshot dicentang dari popup): auto-scroll seluruh halaman gabungan dan menyusun hasilnya ke file PNG beresolusi tajam (menyesuaikan DPI scaling Windows 100%, 125%, 150%).
  - **Pemecahan Cerdas**: jika total tinggi halaman melebihi batas kanvas browser (14.000 px), hasil otomatis dipecah tepat di batas antar kartu soal sehingga tidak ada soal yang terpotong di tengah.
  - Tersedia juga **Simpan PDF** (`window.print()`) pada topbar dan menu **Ekspor**.
- **Viewer Gabungan & Ekspor 3 Format**
  - Beralih cepat antara mode **Penuh** dan **Ringkas**.
  - Pencarian real-time berdasarkan teks soal, pilihan jawaban, atau nomor soal, plus tombol **Salin** per soal.
  - Menu **Ekspor** menyediakan 3 format utama: **Markdown (+ Prompt AI)** (salin atau unduh `.md`), **Teks Biasa** (salin atau unduh `.txt`), dan **Simpan PDF**.
- **Mode Input (Auto-Fill Jawaban)**
  - Hasil ekspor **Markdown (+ Prompt AI)** menyertakan contoh blok JSON agar AI dapat menuliskan rangkuman jawaban yang siap ditempel kembali ke tab **Input**.
  - Menerima input berupa seluruh teks respons AI (otomatis mengekstrak blok kode ```` ```json ````) maupun daftar teks baris seperti `1. a`, `2. b`.
  - Mendukung pengisian otomatis lintas halaman dengan menekan tombol *Next page* resmi Moodle agar jawaban tersimpan, dan **selalu berhenti aman sebelum tombol Finish attempt** agar Anda dapat memeriksa ulang sebelum mengirim.
- **Aturan Humanize Esai Otomatis**
  - Apabila kuis yang diekspor mengandung minimal satu soal bertipe `essay`, prompt Markdown otomatis menambahkan panduan penulisan esai natural (melarang tanda hubung panjang/em dash, klise AI, pembuka basa-basi, dan penutup gaya chatbot).

---

## Tipe Soal Moodle / Eldiru yang Didukung

| Tipe Soal Moodle | Ekspor Markdown | Format JSON di Mode Input |
| :--- | :--- | :--- |
| Pilihan Ganda (`multichoice`, `calculatedmulti`, `oumultiresponse`) | Teks soal + seluruh opsi & tanda pilihan | `"1": "a"` atau `["a", "c"]` (multi jawaban) |
| Benar / Salah (`truefalse`) | Teks soal + opsi True/False | `"2": "True"` atau `"False"` |
| Isian Singkat (`shortanswer`) | Teks soal + isian saat ini | `"3": "jawaban singkat"` |
| Numerik & Hitungan (`numerical`, `calculated`, `calculatedsimple`) | Teks soal + pilihan satuan (jika ada) | `"4": "42"` atau `{"value": "42", "unit": "cm"}` |
| Esai (`essay`) | Teks soal + panduan penulisan natural | `"5": "Paragraf 1.\n\nParagraf 2."` |
| Menjodohkan (`match`, `randomsamatch`) | Teks soal + daftar pilihan dropdown tersedia | `"6": {"Pernyataan A": "Pilihan 1"}` |
| Pilih Kata (`gapselect`) | Kalimat dengan `[Slot 1]`, `[Slot 2]` + daftar opsi | `"7": ["kata 1", "kata 2"]` |
| Seret Kata (`ddwtos`) | Kalimat dengan `[Slot 1]` + daftar kata tersedia | `"8": ["kata 1", "kata 2"]` |
| Cloze / Terpadu (`multianswer`) | Kalimat dengan `[Sub 1]`, `[Sub 2]` + opsi tiap sub | `"9": ["opsi 1", "42"]` |
| Mengurutkan (`ordering`) | Daftar item acak | `"10": ["Item pertama", "Item kedua"]` |
| Kode / Pemrograman (`coderunner`) | Teks soal + kode awal | `"11": "def sqr(x):\n    return x * x"` |
| Deskripsi (`description`) | Teks informasi (ditandai non-soal) | Dilewati otomatis saat Mode Input |
| Drag-and-Drop Gambar (`ddimageortext`, `ddmarker`) | Teks soal + catatan manual | Dikerjakan manual di halaman Eldiru |

---

## Cara Instalasi (Chrome / Edge / Brave)

Ekstensi ini dipasang menggunakan mode pengembang (*Load unpacked*):

### 1. Unduh Kode Proyek

**Opsi A (Git Clone):**
```bash
git clone https://github.com/cattlevya/qweaz.git
```

**Opsi B (Download ZIP):**
1. Klik tombol **Code** > **Download ZIP** di halaman repositori GitHub ini.
2. Ekstrak file ZIP ke folder permanen di komputer Anda (misalnya `Documents\qweaz`).

### 2. Pasang di Browser

1. Buka halaman ekstensi browser:
   - **Google Chrome:** `chrome://extensions`
   - **Microsoft Edge:** `edge://extensions`
   - **Brave:** `brave://extensions`
2. Aktifkan sakelar **Developer mode** (Mode pengembang) di pojok kanan atas.
3. Klik tombol **Load unpacked** (Muat yang belum dibuka).
4. Pilih folder hasil clone atau ekstrak (`qweaz`) yang berisi file `manifest.json`.
5. Pin ikon **Qweaz** di toolbar browser agar mudah diakses.

> **Memperbarui Ekstensi:** Jika Anda menarik pembaruan terbaru (`git pull`), buka kembali `chrome://extensions` lalu klik ikon **Reload (↻)** pada kartu ekstensi.

---

## Cara Penggunaan

### A. Ambil Semua Soal, Screenshot PNG, atau Simpan PDF
1. Buka halaman quiz di Eldiru (`attempt.php`, `review.php`, atau `summary.php`).
2. Klik ikon **Qweaz** di toolbar browser.
3. Centang **Unduh screenshot semua soal (PNG)** bila ingin mengunduh gambar PNG penuh setelah pemindaian, atau biarkan tidak dicentang untuk membuka viewer secara manual lewat tombol.
4. Klik **Ambil Semua Soal**. Setelah selesai, klik **Copy MD** untuk langsung menyalin Markdown, atau klik **Lihat Detail** untuk masuk ke tampilan gabungan.

### B. Alur Ekspor Markdown ke AI lalu Mode Input
1. Setelah pemindaian selesai di popup, klik **Copy MD** (atau buka **Lihat Detail** lalu pilih menu **Ekspor** > **Salin Markdown (+ Prompt AI)**).
2. Tempelkan hasil Markdown ke AI pilihan Anda. AI akan menjawab soal dan menyertakan blok ```` ```json ```` di bagian akhir.
3. Kembali ke tab halaman pengerjaan quiz Eldiru (`attempt.php`), buka ikon **Qweaz**, lalu pindah ke tab **Input**.
4. Tempel seluruh respons AI (atau hanya blok JSON / daftar nomor) ke kotak teks, lalu klik **Isi Jawaban**.
5. Periksa kembali semua jawaban yang sudah terisi sebelum menekan tombol *Finish attempt* di Eldiru.

---

## Struktur Proyek & Pengujian

```text
qweaz/
├── manifest.json         # Konfigurasi Manifest V3
├── background.js         # Service worker: orkestrasi scan, auto-fill, dan captureVisibleTab
├── content.js            # Content script: ekstraksi halaman quiz, inlining gambar, pengisian form
├── popup.html/css/js     # Antarmuka popup (tab Ambil & Input)
├── viewer.html/css/js    # Halaman gabungan soal, filter, ekspor, dan mesin stitching PNG
├── lib/
│   └── parser-utils.js   # Parser halaman Moodle, sanitasi HTML, formatter ekspor, auto-fill DOM
├── icons/                # Ikon ekstensi (16px, 48px, 128px)
├── docs/screenshots/     # Cuplikan antarmuka untuk dokumentasi
└── tests/
    └── test-parser.mjs   # Unit test berbasis Node.js test runner
```

Menjalankan unit test (membutuhkan Node.js 20+ tanpa dependensi eksternal):

```bash
node --test tests/test-parser.mjs
```

---

## Privasi & Catatan Penting

- **Berjalan 100% Lokal:** Seluruh pemrosesan soal, penyimpanan sementara (`chrome.storage.local`), dan pembuatan gambar/ekspor dilakukan di browser Anda sendiri tanpa mengirim data ke server pihak ketiga.
- **Tidak Pernah Submit Otomatis:** Mode Input selalu berhenti sebelum tombol *Finish attempt* agar kendali akhir pengiriman ujian tetap berada di tangan Anda.
- **Kuis Sequential:** Pada pengaturan kuis Moodle yang mengunci navigasi ke halaman berikutnya (*Sequential*), browser hanya dapat memindai halaman yang sedang atau sudah terbuka.
