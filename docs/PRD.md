# PRD: Dashboard BI Inside Airbnb Toronto (Tugas 1 Business Intelligence, Kelas B)

Versi: 2.3 (diperbarui pada 16 Desember 2026: menyelaraskan Bagian 7 dan 10 dengan implementasi aktual hasil audit visual & panduan Tugas Besar — 4 tab `Ringkasan & Tren`, `Host & Hubungan`, `Harga & Ketersediaan`, `Lisensi & Diagnostik`; judul kalimat *insight* dinamis di seluruh panel; V8 batang horizontal 14 kelompok properti; V10 Heatmap Harga × Okupansi aktif; Panel Kualitas Integrasi Level 3; gaya kartu Bento `#F3F4F6` + `#FFFFFF`; tipografi `Plus Jakarta Sans` + `Inter`; toggle lipat KPI; serta tooltip KPI di tab sidebar). Dokumen ini adalah sumber kebenaran spesifikasi. Agen tidak boleh mengubah KPI, rumus, atau ruang lingkup tanpa persetujuan tim.

## 0. Status verifikasi data (baca dulu)

Struktur dan angka data pada dokumen ini telah **diverifikasi dari berkas Kaggle nyata** melalui `scripts/profile.py --input-dir DATA` (`2026-12-10`, detail lengkap pada `docs/data-profile.md` dan `docs/data-profile-vs-prd.md`). Satu-satunya butir yang masih bertanda **[BELUM TERVERIFIKASI]** dan wajib diperiksa langsung oleh manusia dari halaman web adalah **lisensi pada Data Card Kaggle** (untuk disalin ke Template A1).

## 1. Ringkasan

Dashboard statis (Vite + vanilla JS + D3 v7) untuk menganalisis listing sewa jangka pendek Airbnb di Toronto: seberapa besar porsi listing yang berpotensi dioperasikan secara komersial, di wilayah mana terkonsentrasi, bagaimana harga dan ketersediaannya, bagaimana estimasi okupansi dan pendapatannya, serta bagaimana tren aktivitas ulasan dari waktu ke waktu. Data diolah oleh pipeline Python menjadi JSON agregat; browser tidak pernah memuat CSV mentah. Dashboard dibangun lebih dulu dengan data contoh (mock) mengikuti kontrak data di bagian 8, lalu disambungkan ke data nyata.

## 2. Latar belakang dan skenario (ditulis sebagai asumsi, bukan fakta)

Skenario asumsi untuk laporan: sebuah unit analisis kebijakan perumahan di pemerintah kota ingin memahami struktur pasar sewa jangka pendek. Pertanyaan kuncinya adalah apakah sebagian besar listing dikelola oleh pemilik tunggal untuk tambahan penghasilan, atau oleh operator multi-listing yang menjalankan banyak unit sebagai usaha, serta di mana unit rumah utuh yang disewakan terkonsentrasi. Informasi itu dipakai untuk menyusun prioritas pengawasan dan kebijakan. Tim tidak memiliki hubungan nyata dengan pemerintah kota; skenario ini kerangka analisis. Konteks regulasi apa pun (misalnya kewajiban registrasi) hanya boleh ditulis di laporan setelah diverifikasi dari sumber resmi kota, bukan dari dokumen ini.

Aturan bahasa: dashboard menyebut "berpotensi komersial" dan "tidak tercantum nomor lisensi" sebagai **indikator**, bukan penilaian hukum. Jangan memakai kata "ilegal", "pelanggar", atau "tidak berizin" untuk listing atau host.

## 3. Tujuan, pertanyaan, KPI, dan kolom (draf matriks C2)

| Tujuan | Pertanyaan | KPI | Kolom utama |
|---|---|---|---|
| T1 Mengukur skala dan sebaran operasi komersial | Berapa porsi listing rumah utuh yang dikelola host multi-listing, dan di wilayah mana terkonsentrasi? | K1 Proporsi Listing Berpotensi Komersial | `room_type`, `calculated_host_listings_count`, `neighbourhood` |
| T2 Memperkirakan permintaan dan nilai ekonomi | Seberapa terisi listing dan berapa estimasi pendapatannya? | K2 Estimasi Okupansi, K3 Estimasi Pendapatan | `number_of_reviews_ltm`, `minimum_nights`, `price` |
| T3 Memahami penetapan harga | Berapa harga tipikal per malam dan bagaimana bedanya antar tipe dan wilayah? | K4 Median Harga per Malam | `price`, `room_type`, `neighbourhood` |
| T4 Memahami komitmen ketersediaan | Seberapa banyak hari listing dibuka untuk sewa? | K5 Rata-rata Ketersediaan 365 Hari | `availability_365` |
| T5 Menilai kelengkapan registrasi | Berapa porsi listing tanpa nomor lisensi tercantum? | K6 Proporsi Listing Tanpa Nomor Lisensi | `license` |

K1, K2, K3 adalah KPI **hasil**; K4, K5, K6 adalah KPI **pendorong**. Setiap KPI harus lolos tiga uji template: dapat dihitung dari data, mendukung tujuan, dan mengarah ke tindakan (K1 dan K6 mengarah ke prioritas pengawasan, K2 dan K3 ke estimasi dampak ekonomi, K4 dan K5 ke pemahaman perilaku host).

## 4. Data

### 4.1 Sumber dan lisensi

Sumber asli: Inside Airbnb (insideairbnb.com), data Toronto, snapshot September 2026 (`last_scraped`: `2026-09-17` s.d. `2026-09-18`), diunggah ulang ke Kaggle oleh `vladimirkondratev`. Inside Airbnb menyatakan datanya berlisensi **CC BY 4.0**. Lisensi pada halaman Kaggle **[BELUM TERVERIFIKASI — diperiksa manusia]**: salin langsung dari Data Card Kaggle ke template A1. Kewajiban yang harus dipenuhi: sebut Inside Airbnb sebagai penyedia data, sebut lokasi dan tanggal pengumpulan, tautkan sumber, dan nyatakan bahwa data telah diolah (agregasi). Setiap grafik memuat baris sumber: `"Sumber: Inside Airbnb, Toronto, Sep 2026 (CC BY 4.0), diolah"`. Inside Airbnb juga meminta pengguna **tidak mempublikasikan ulang data** dan mengambil hanya data yang diperlukan. Karena itu: CSV mentah (di `/DATA/` maupun `/data/raw/`) **tidak di-commit** ke GitHub (masuk `.gitignore`), repositori publik hanya berisi JSON agregat dan skrip.

### 4.2 Struktur aktual hasil profiling (`scripts/profile.py`)

Terdapat **7 berkas** pada unggahan Kaggle (`listings.csv`, `listings_summary.csv`, `calendar.csv`, `reviews.csv`, `reviews_summary.csv`, `neighbourhoods.csv`, `neighbourhoods.geojson`), sehingga syarat template "minimal tiga tabel relevan" **terpenuhi** melalui tiga tabel inti yang terhubung kunci (`listings.csv`, `calendar.csv`, `reviews_summary.csv`) plus daftar/geometri wilayah.

**`listings.csv`** (22.050 baris × 90 kolom, 0 duplikat `id`; `listings_summary.csv` 22.050 × 19 kolom identik). Kolom yang benar-benar terisi dan dipakai: `id`, `neighbourhood_cleansed` (140 wilayah unik, 0% kosong — digunakan sebagai dimensi wilayah karena `neighbourhood` dan `neighbourhood_group_cleansed` **kosong 100%**), `room_type` dengan 4 nilai aktual: `Entire home/apt` (14.965), `Private room` (6.997), **`Hotel room`** (60 — bukan `"Hotel"`), dan `Shared room` (28), `property_type` (54 kategori), `accommodates`, `price` (16.760 valid berawalan `$`, 5.290 kosong / 23,99%; label mata uang ditetapkan **`CAD`** atas keputusan tim sesuai lokasi Toronto dan dokumentasi Inside Airbnb), `minimum_nights` (51 baris kosong / 0,23%, median 28 malam, 19 baris `> 365`), `availability_365` (0% kosong, rentang 0–365), `number_of_reviews`, `number_of_reviews_ltm`, `last_review`, `first_review`, `review_scores_rating` (17.764 terisi / 80,56%), `license` (10.222 kosong / 46,36%), `calculated_host_listings_count`, dan `host_is_superhost` (`t`/`f`, 0% kosong). Kolom `instant_bookable` dan `host_since` **kosong 100%** di berkas sumber sehingga tidak dipakai.

**`calendar.csv`** (8.048.251 baris × **5 kolom**, periode ke depan `2026-09-17` s.d. `2027-09-17`, 100% cocok ke `listings.id`): hanya berisi `listing_id`, `date`, `available`, `minimum_nights`, `maximum_nights`. **Tidak memiliki kolom `price` dan `adjusted_price`** pada berkas sumber Kaggle. Ini data **ke depan**, bukan riwayat pemesanan; hari `"tidak tersedia"` (`available = f`, 47,40%) bisa berarti sudah dipesan **atau** diblokir host dan tidak bisa dibedakan.

**`reviews_summary.csv` dan `reviews.csv`** (729.202 baris, periode `2010-06-07` s.d. `2026-09-18`, mencakup 17.764 `listing_id` unik, 0 tanggal rusak/masa depan). Keduanya identik secara jumlah dan tanggal; pipeline langsung membaca **`reviews_summary.csv`** (2 kolom: `listing_id`, `date`) agar tidak pernah menyentuh kolom sensitif (`reviewer_id`, `reviewer_name`, `comments`) di `reviews.csv`. Ini satu-satunya sumber **riwayat waktu** (tahun ke tahun) dalam dataset.

### 4.3 Keterbatasan data yang wajib dicatat (A6 template)

Data adalah potret satu waktu dari informasi publik Airbnb; listing yang sudah dihapus tidak ada di dalamnya (bias penyintas untuk analisis tren dari ulasan). Lokasi dianonimkan Airbnb sekitar 150 meter. Kalender tidak membedakan malam terpesan dan terblokir. Okupansi dan pendapatan **tidak diamati**, hanya diestimasi dari jumlah ulasan memakai model asumsi Inside Airbnb (bagian 5). Host dapat tidak memperbarui kalender. Inside Airbnb membersihkan dan mengagregasi data tetapi tidak menjamin akurasinya. Harga adalah harga tayang, bukan harga transaksi.

### 4.4 Privasi (aturan keras)

Data memuat kolom yang berisi nama orang dan teks bebas: `host_name`, `host_about`, `reviewer_name`, `reviewer_id`, `comments`, serta `host_id` dan URL gambar. Pipeline **tidak boleh** mengeluarkan satu pun kolom itu ke JSON, log, atau dokumen. Bacalah CSV dengan daftar kolom eksplisit (`usecols`) yang **tidak** menyertakan kolom nama dan teks bebas. Tidak ada panel yang memperlihatkan peringkat host individual, nama host, atau koordinat listing individual. Konsentrasi host hanya ditampilkan sebagai pita ukuran (misalnya 1, 2 sampai 3, 4 sampai 9, 10 atau lebih listing). Sel agregat dengan kurang dari 5 listing disembunyikan di tingkat wilayah dan diberi label "n < 5, disembunyikan".

### 4.5 Fakta data terverifikasi hasil profiling (`docs/data-profile.md`)

- **Ukuran berkas sumber (lokal, tidak di-commit)**: `listings.csv` 60,04 MB (22.050 × 90), `listings_summary.csv` 4,00 MB (22.050 × 19), `calendar.csv` 278,20 MB (8.048.251 × 5), `reviews.csv` 197,90 MB (729.202 × 6), `reviews_summary.csv` 17,39 MB (729.202 × 2), `neighbourhoods.csv` (140 × 2), `neighbourhoods.geojson` 0,97 MB (140 fitur poligon; cocok 140/140 dengan `neighbourhood_cleansed`, disederhanakan menjadi 818,6 KB di `public/data/` untuk Peta Choropleth V2).
- **Rentang tanggal**: snapshot listing `2026-09-17` s.d. `2026-09-18`; ulasan `2010-06-07` s.d. `2026-09-18` (196 bulan); kalender ke depan `2026-09-17` s.d. `2027-09-17` (366 hari).
- **Wilayah (`neighbourhood_cleansed`)**: 140 wilayah unik (0% kosong; min 12, median 78,5, maks 3.776 di `Waterfront Communities-The Island`; 0 wilayah `< 5` tanpa filter).
- **Proporsi kosong kolom kunci**: `price` 23,99% (5.290), `license` 46,36% (10.222), `review_scores_rating` 19,44% (4.286), `minimum_nights` 0,23% (51), `availability_365` 0,00% (0); `neighbourhood`, `neighbourhood_group_cleansed`, `instant_bookable`, `host_since` kosong 100%.
- **Sebaran `room_type`**: `Entire home/apt` 14.965 (67,87%), `Private room` 6.997 (31,73%), `Hotel room` 60 (0,27%), `Shared room` 28 (0,13%).
- **Sebaran pita `calculated_host_listings_count`**: `1` = 11.732 (53,21%), `2-3` = 4.985 (22,61%), `4-9` = 2.861 (12,98%), `10+` = 2.472 (11,21%).
- **Sebaran `price` valid (`n = 16.760`, simbol `$`, label `CAD`)**: min 17,31; median 161,00; p95 = 599,52; p99 = 1.148,10; p99,5 = 1.630,54 (`PRICE_CAP`); maks 9.049,10. Setelah batas `PRICE_CAP`: 16.676 listing valid (84 outlier di atas cap).
- **Kategori struktural `license`**: format `STR-XXXX-XXXXXX` = 11.715 (53,13%), kosong = 10.222 (46,36%), `Exempt` = 103 (0,47%), kategori/kode lain = 10 (0,05%).
- **Distribusi `minimum_nights` (`n = 21.999`)**: median 28 malam; 13.445 listing (61,1%) bernilai `>= 28` malam (kategori sewa jangka menengah/panjang).

## 5. Definisi KPI dan parameter

Semua parameter berada di `config.json` (satu tempat) dan dicetak ke `meta.json`, sehingga ambang bisa diubah tim tanpa mengubah kode.

| Kode | KPI | Jenis | Rumus |
|---|---|---|---|
| K1 | Proporsi Listing Berpotensi Komersial | Hasil | listing dengan `room_type` = Entire home/apt **dan** `calculated_host_listings_count` >= `HOST_MULTI_THRESHOLD` (default 2), dibagi seluruh listing dalam filter, dikali 100 |
| K2 | Estimasi Tingkat Okupansi | Hasil | per listing: `est_bookings = number_of_reviews_ltm / REVIEW_RATE`; `stay = max(DEFAULT_STAY, minimum_nights)`; `okupansi = min(est_bookings x stay / 365, OCC_CAP)`. KPI = rata-rata okupansi listing dalam filter |
| K3 | Estimasi Pendapatan Tahunan | Hasil | per listing: `okupansi x 365 x price`. Ditampilkan sebagai total dan median per listing, hanya untuk listing dengan 0 < price <= `PRICE_CAP` |
| K4 | Median Harga per Malam | Pendorong | median `price` (0 < price <= `PRICE_CAP`) dalam filter |
| K5 | Rata-rata Ketersediaan 365 Hari | Pendorong | rata-rata `availability_365` dalam filter, hari per tahun |
| K6 | Proporsi Listing Tanpa Nomor Lisensi | Pendorong | listing dengan `license` kosong dibagi seluruh listing dalam filter, dikali 100 (kategori nilai lain seperti pengecualian dicatat setelah profiling) |

Kamus ringkas untuk C1 (template mensyaratkan definisi, rumus, satuan, sumber, dimensi, target): K1 satuan persen, sumber listings, dimensi tipe kamar, wilayah, segmen host. K2 satuan persen, sumber listings (`number_of_reviews_ltm`, `minimum_nights`), dimensi tipe kamar, wilayah, segmen host, tahun (dari reviews). K3 satuan unit mata uang dataset per tahun, sumber listings, dimensi sama dengan K2. K4 satuan unit mata uang dataset per malam, sumber listings (`price`), dimensi tipe kamar, wilayah, segmen host. K5 satuan hari per tahun, sumber listings (`availability_365`), dimensi sama. K6 satuan persen, sumber listings (`license`), dimensi tipe kamar, wilayah, segmen host. Kolom target diisi setelah keputusan C3 di bawah.

Parameter disetujui (`config.json`): `HOST_MULTI_THRESHOLD = 2`, `REVIEW_RATE = 0.5` (sensitivitas `[0.3, 0.72]`), `DEFAULT_STAY = 3` malam (juga digunakan untuk mengisi 51 baris `minimum_nights` kosong khusus pada rumus K2), `OCC_CAP = 0.70`, `PRICE_CAP = 1630.54` CAD (persentil 99,5 dari 16.760 harga valid hasil profiling, memotong 84 listing outlier; dicatat di `docs/cleaning-log.md`), `PRICE_BIN_WIDTH = 20`, `AVAIL_BIN_WIDTH = 30`, `PRIVACY_MIN_CELL_N = 5`. Nilai `REVIEW_RATE`, `DEFAULT_STAY`, dan `OCC_CAP` mengikuti model yang dijelaskan di halaman asumsi Inside Airbnb; tim wajib menyebutnya sebagai asumsi model, bukan fakta. K2 dan K3 **selalu berlabel "Estimasi"** di UI dan di template, dengan tooltip "i" yang menjelaskan model. Sensitivitas: sediakan catatan/toggle yang menunjukkan K2 untuk `REVIEW_RATE` 0,3 dan 0,72 sebagai rentang.

**Keputusan Target C3 (disetujui tim: Opsi B — menunggu konfirmasi asdos).** Template C3 dan butir D1 mensyaratkan target **setiap** KPI diturunkan dari data historis di dalam dataset (metode M1 sampai M4) atau dari benchmark bersumber (M5), dan melarang target karangan; rubrik E1 butir 5 juga meminta tujuan SMART dengan baseline dan target. Dataset ini hanya punya riwayat waktu pada tanggal ulasan; `listings` adalah potret satu waktu (`Sep 2026`) dan `calendar` adalah data ke depan. Akibatnya, K1, K4, K5, dan K6 tidak punya periode historis untuk M1/M2. Dari tiga opsi yang dibahas (A: geser sebagian KPI ke seri waktu ulasan; B: pertahankan K1–K6 dan ajukan acuan antarwilayah M3 / benchmark bersumber M5 ke asdos; C: ganti dataset), **tim memutuskan memilih Opsi B**:
- Seluruh 6 KPI (K1–K6) dan rumusnya **dipertahankan**.
- Untuk KPI potret (K1, K4, K5, K6) serta K2–K3, tim menyiapkan acuan antarwilayah (**M3**, misalnya persentil distribusi 140 wilayah Toronto) dan/atau benchmark bersumber (**M5**) dan mengonfirmasinya kepada asdos sebelum mengisi angka target di Template C3.
- Acuan target M3 (`targets` di `public/data/meta.json`) dihitung otomatis oleh `scripts/build_data.py` dari persentil distribusi 140 wilayah Toronto (3 target pengawasan batas maksimum: K1 P50, K5 P25, K6 P25; 3 indikator pantauan ekonomi rentang P50–P75: K2, K3 per listing, K4) dan ditampilkan sebagai status acuan sementara sambil menunggu konfirmasi akhir asdos.

## 6. Lingkup dan filter

| Prioritas | Fitur | Panel |
|---|---|---|
| Must | Enam kartu KPI | V0 |
| Must | Tren aktivitas ulasan | V1 |
| Must | Sebaran & peringkat antarwilayah | V2, V3 |
| Must | Konsentrasi host | V4 |
| Must | Filter global | tipe kamar, segmen host, wilayah, rentang tahun |
| Should | Harga, ketersediaan, lisensi, komposisi | V5, V6, V7, V8 |
| Could | Kalender ke depan, harga x okupansi, skor ulasan | V9, V10, V11 |

Filter global: **Tipe kamar** (`room_type`: `Entire home/apt`, `Private room`, `Hotel room`, `Shared room`), **Segmen host** (pita ukuran host: `1`, `2-3`, `4-9`, `10+` listing), dan **Wilayah** (`neighbourhood_cleansed`, 140 wilayah *cascading* terhadap filter tipe/host — bisa dipilih lewat klik di Peta Choropleth V2, daftar peringkat V3, atau dropdown filter). **Rentang tahun ulasan** ditempatkan sebagai filter lokal di dalam panel V1 agar tidak membingungkan panel potret Sep 2026, namun tetap tersinkron ke URL (`?dari=&sampai=`) dan tombol `Reset`. Semua panel membaca satu state filter yang sama dan angka antarpanel konsisten. Panel yang tidak bisa mematuhi suatu filter menyatakannya terang-terangan di UI.

## 7. Spesifikasi panel

| ID | Panel | Sumber JSON | Catatan |
|---|---|---|---|
| V0 | Enam kartu KPI (K1 sampai K6), tanda Hasil/Pendorong, K2 dan K3 berlabel Estimasi | `cube_listings.json` | Selisih terhadap seluruh Toronto (nilai tanpa filter); berubah sesuai filter; tombol `i` model & sensitivitas K2; menyembunyikan angka bila `1 <= n < 5` |
| V1 | Garis aktivitas ulasan per bulan, satu garis per tipe kamar | `monthly_reviews.json` | Proxy permintaan, bukan pemesanan; tooltip jumlah ulasan; catatan bias penyintas; toggle `"Tumpuk per tahun"`; menyatakan `"tidak terpengaruh filter wilayah"` |
| V2 | Peta Choropleth kartografis 140 wilayah resmi Toronto (`neighbourhoods.geojson`) dengan zoom/pan (`d3.zoom`), kontur Danau Ontario, dan pemilih metrik (`K1`, `K4`, `K6`, `K2 Estimasi`, `Volume`) | `cube_listings.json`, `neighbourhoods.geojson` | **Keputusan revisi 11 Des (masukan asdos)**: mengganti diagram pencar ke peta choropleth 140 wilayah agar konsentrasi spasial langsung terbaca; wilayah `n < 5` disembunyikan; klik poligon untuk filter wilayah |
| V3 | Batang horizontal peringkat *scrollable* seluruh 140 wilayah dengan garis acuan kota | `cube_listings.json` | Label `n` di tiap batang; urut menurun; sinkron dengan metrik V2; wilayah `n < 5` disembunyikan; klik baris untuk filter wilayah |
| V4 | Konsentrasi host: dua batang per pita ukuran host, porsi listing dan porsi estimasi pendapatan | `cube_listings.json` *(ringkasan cadangan: `host_segments.json`)* | Tanpa nama atau ID host; mengikuti filter tipe kamar & wilayah; teks anotasi menjelaskan indikator bukan penilaian hukum |
| V5 | Distribusi harga per tipe kamar (histogram + garis median & pita IQR P25–P75, terpotong di `PRICE_CAP = 1630.54`) | `cube_listings.json` (`price_bins`) *(cadangan: `hist_price.json`)* | Median dari histogram bin 20 agar konsisten 100% dengan K4 lintas semua filter; catat galat maks 1 bin dan jumlah listing ekor |
| V6 | Histogram `availability_365` per tipe kamar dengan penanda 90 dan 180 hari | `hist_availability.json` | Catatan: kalender tidak membedakan terpesan dan terblokir |
| V7 | Status lisensi per tipe kamar atau segmen host (batang bertumpuk 100%) | `license_summary.json` | Bahasa netral (`Tercantum (STR)`, `Tidak tercantum`, `Dikecualikan (Exempt)`, `Lainnya`) |
| V8 | Diagram batang horizontal terurut komposisi tipe kamar & kelompok properti (14 kelompok termasuk `"Lainnya"` per tipe kamar) | `property_composition.json` | Menggantikan treemap agar seluruh kategori termasuk `Hotel room` & `Shared room` terbaca utuh tanpa terpotong |
| V9 | *(Could — belum dibangun di UI)* Kurva ke depan: persentase hari tersedia dan rata-rata `minimum_nights` per tanggal untuk 366 hari | `calendar_forward.json` | **Revisi hasil profiling**: `calendar.csv` tidak memuat kolom `price`/`adjusted_price`, sehingga tidak menampilkan kurva harga harian ke depan; catat bahwa ini potret ke depan |
| V10 | Heatmap hubungan harga tayang (bin 50 CAD) x estimasi okupansi (pita 10 poin), warna biru-teal = jumlah listing | `price_occupancy_grid.json` | Dibangun di Tab 2 (`Host & Hubungan`) untuk memenuhi jenis visual *hubungan*; agregat bukan titik; sel `n < 5` disembunyikan |
| V11 | *(Could — belum dibangun di UI)* Skor ulasan rata-rata per wilayah atau tipe kamar | `review_scores.json` | `review_scores_rating` terisi 80,56% (17.764 listing berulasan); wilayah `n < 5` disembunyikan |
| DQ | Panel Kualitas Integrasi Data (Level 3): ringkasan 4 sumber heterogen (`3 CSV + 1 GeoJSON`), *match rate* 100%, kelengkapan harga, dan audit 0 PII | `meta.json`, `cube_listings.json`, `neighbourhoods.geojson` | Ditempatkan di Tab 4 (`Lisensi & Diagnostik`) sebagai bukti transparansi integrasi Level 3 |

Setiap panel punya judul, satuan, keterangan cakupan filter, tombol `"Lihat data"` (tabel aksesibel), keterangan sumber wajib, dan teks alternatif ringkas.

## 8. Arsitektur dan kontrak data

Pipeline: `scripts/build_data.py` membaca CSV di `DATA/` (atau `data/raw/`) dengan daftar kolom *allowlist* eksplisit dan pemrosesan streaming baris per baris memakai pustaka standar Python (`calendar.csv` berisi **8.048.251 baris** / 278,20 MB; alasan arsitektur dicatat di `docs/cleaning-log.md`). Keluarannya JSON ke `public/data/`. Dashboard (Vite + vanilla JS + D3 v7) hanya memuat JSON, menghitung ulang KPI di klien dari kubus agregat sesuai filter, dan siap dihosting di GitHub Pages. Tidak ada pengambilan sampel: seluruh baris diagregasi, sehingga tidak ada skala N/n.

Prinsip kubus: simpan **penjumlahan dan hitungan**, bukan rasio, agar KPI dapat dihitung ulang untuk kombinasi filter apa pun. Untuk satu sel (tipe kamar x segmen host x wilayah) simpan: `n_listing`, `n_komersial`, `n_tanpa_lisensi`, `sum_availability`, `n_price`, `sum_price`, `sum_occ` (plus `sum_occ_rr_030` dan `sum_occ_rr_072`), `n_occ`, `sum_revenue`, `n_revenue`, dan histogram harga bin tetap (`price_bins`, lebar 20). Median K4 untuk gabungan sel dihitung dari penjumlahan histogram (aproksimasi dengan galat paling banyak satu bin; sebut di tooltip). Untuk tren V1 kubus berdimensi bulan x tipe kamar x segmen host (192,5 KB) sehingga V1 menyatakan `"tidak terpengaruh filter wilayah"` di UI agar ukuran berkas tetap ringkas. Rancangan akhir tertulis di `docs/DATA_CONTRACT.md` dan menjadi acuan data contoh (`scripts/make_mock_data.py`).

Berkas keluaran aktual (**12 berkas di `public/data/`, total 1.609,0 KB / 1,57 MB** — jauh di bawah target 3 MB dan batas 10 MB): `meta.json`, `cube_listings.json`, `neighbourhoods.geojson` (818,6 KB), `monthly_reviews.json`, `host_segments.json`, `hist_price.json`, `hist_availability.json`, `license_summary.json`, `property_composition.json`, `calendar_forward.json`, `price_occupancy_grid.json`, dan `review_scores.json`. Berkas spesifik tab dimuat secara malas (*lazy-load*) saat tab terkait dibuka.

Validasi: `scripts/validate.py` (`npm run validate`) menghitung ulang semua KPI secara terpisah memakai SQLite in-memory langsung dari `DATA/listings.csv` untuk kondisi tanpa filter dan 5 kombinasi filter acak bersemai tetap (`seed = 42`), lalu membandingkan dengan nilai yang dihitung dari JSON (toleransi nol untuk hitungan, satu bin untuk median). Cek invarian: jumlah sel sama dengan total listing (22.050); jumlah per segmen host sama dengan total; tidak ada nilai negatif; ukuran total JSON di bawah batas 10 MB; tidak ada kolom terlarang (bagian 4.4) maupun nomor lisensi `STR-XXXX-XXXXXX` di JSON mana pun.

## 9. Aturan cleaning (terkonfirmasi setelah profiling)

`price` dibersihkan dari simbol mata uang (`$`) dan pemisah ribuan lalu diubah ke angka; nilai kosong (5.290 baris), `<= 0` (0 baris), atau di atas `PRICE_CAP = 1630.54` (84 baris) dikeluarkan dari K3, K4, V5, dan V10 tetapi tetap dihitung dalam K1, K5, dan K6. `minimum_nights` yang kosong (51 baris) diisi `DEFAULT_STAY = 3` malam khusus pada rumus K2 agar listing tetap terhitung tanpa membuang baris. `license` yang kosong atau hanya spasi (10.222 baris) dihitung `"Tidak tercantum"`; nilai lain dikelompokkan ke kategori netral (`Tercantum (STR)`, `Dikecualikan (Exempt)`, `Lainnya`) tanpa mengekspor nomor lisensi. `availability_365` di luar 0 sampai 365 dikeluarkan (0 baris). `number_of_reviews_ltm` kosong dianggap 0 (0 baris). Listing dengan `room_type = "Hotel room"` (60 baris) dipertahankan sebagai kategori tersendiri. Ulasan dengan tanggal di masa depan atau tidak terbaca dibuang dan dicatat (0 baris). Duplikat `id` listing diperiksa dan dilaporkan (0 duplikat). Setiap aturan dan dampaknya tercatat di `docs/cleaning-log.md`.

## 10. Kebutuhan non-fungsional

Desktop 1280 px ke atas, tetap terbaca di 768 px. Warna aman buta warna (palet Okabe-Ito terpisah dari coral peringatan target KPI); kontras memadai; simbol status KPI berbeda bentuk (`▲`/`✓`/`↑`/`↓`); tooltip dan filter dapat dioperasikan dengan keyboard. Tidak ada angka yang ditulis tangan di kode. Selama data nyata belum tersambung, tampilkan banner `"DATA CONTOH (MOCK)"`. Waktu muat wajar di koneksi biasa (diukur dengan Lighthouse, target internal tim). Gaya visual sobar dan modern bergaya *Bento surface separation*: latar kanvas abu-abu lembut (`#f3f4f6`), kartu modul putih bersih 1 lapis (`#ffffff`, radius `12px`, border tipis `#e5e7eb`, tanpa kartu-dalam-kartu), pasangan tipografi **`Plus Jakarta Sans`** (judul & angka KPI) dan **`Inter`** (teks UI & data dengan angka tabular, *fallback* lokal `IBM Plex Sans`), judul grafik berupa kalimat *insight* dinamis + subjudul metrik, tombol lipat sidebar & KPI persisten (`localStorage`), tooltip pemetaan KPI pada tiap tab sidebar, serta transisi halus ramah `prefers-reduced-motion`.

## 11. Risiko

| Risiko | Dampak | Penanganan |
|---|---|---|
| Isi berkas Kaggle berbeda dari kamus data (kolom hilang, hanya versi ringkas) | Panel dan KPI harus disesuaikan | Profiling dulu; revisi PRD dan matriks C2 sebelum membangun |
| Berkas calendar sangat besar | Memori habis, build lambat | Baca per potongan atau DuckDB, `usecols`, tipe ringkas |
| Okupansi dan pendapatan hanya estimasi | Angka disalahartikan sebagai fakta | Label Estimasi, tooltip model, rentang sensitivitas, catatan di A6 |
| Bias penyintas pada tren ulasan | Tren tampak lebih rendah di masa lalu | Catatan wajib di V1 |
| Ambang "komersial" bersifat asumsi | Hasil K1 sensitif | Ambang di config, panel sensitivitas atau catatan, jelaskan di laporan |
| Data pribadi: berkas sumber **memang memuat** nama host, nama reviewer, dan teks ulasan, padahal checklist A4 butir 5 dan skor A5 butir 8 mensyaratkan tidak ada data pribadi sensitif (contohnya nama) | Jawaban jujur di template adalah "Sebagian", bukan "Ya"; asdos bisa menolak (rubrik E1 butir 3) | Kolom itu dibuang di pipeline dan tidak pernah sampai ke dashboard atau repo; tulis itu di bukti A4 dan tanyakan ke asdos apakah dapat diterima. Cek `validate.py` memastikan tidak ada kolom terlarang di JSON |
| Lisensi Kaggle belum diverifikasi, Inside Airbnb melarang publikasi ulang data | Masalah lisensi | CSV tidak di-commit, hanya agregat, atribusi lengkap, catat lisensi Data Card |
| Dataset mungkin sudah dipakai kelompok lain | Melanggar syarat unik | Konfirmasi ke asdos sebelum terlalu jauh |
| Domain dataset | Ringan: daftar domain template menyebut pariwisata dan layanan publik serta "dll." | Tulis domain "Pariwisata / layanan publik (kebijakan perumahan kota)" di A1 dan konfirmasi asdos |

## 12. Peran dan alur GitHub

Anggota 1 (BA, ketua): template, lisensi, matriks C2, koordinasi asdos. Anggota 2 (Data Engineer): profiling, cleaning log, pipeline, validasi. Anggota 3 (Dashboard Developer): panel D3. Anggota 4 (UX Designer): tata letak, palet, anotasi. Cabang `main` dilindungi; satu issue per panel (V0 sampai V11) berlabel Must/Should/Could; satu pekerjaan, satu cabang, satu pull request ditinjau minimal satu anggota lain. Repo publik tidak memuat CSV mentah.

## 13. Milestone

M0 setup dan profiling. M1 cleaning log, kontrak data, data contoh. M2 kartu KPI, V1, V2, V3, V4, filter global dengan data contoh. M3 pipeline nyata dan validasi, sambung data nyata, lalu Should (V5 sampai V8). M4 Could bila waktu ada, polesan, audit aksesibilitas dan performa. Tenggat dashboard belum diketahui.

## 14. Kriteria penerimaan

Enam KPI di dashboard sama dengan hasil hitung independen `validate.py` untuk tanpa filter dan semua kombinasi uji. Tidak ada panel yang menampilkan angka berbeda untuk metrik yang sama. Total JSON di bawah 10 MB. Panel Must berfungsi di Chrome dan Firefox terbaru. Setiap grafik punya judul, satuan, dan sumber dengan atribusi Inside Airbnb. K2 dan K3 berlabel Estimasi dengan penjelasan model. Tidak ada kolom terlarang, nama, atau koordinat listing individual di JSON atau repo. Banner mock hilang hanya setelah data nyata tersambung dan `validate.py` lulus.

## 15. Pertanyaan terbuka & status keputusan

**Sudah terjawab / diputuskan tim:**
- Dataset belum dipakai kelompok lain (terkonfirmasi tim).
- Berkas Kaggle lengkap (7 berkas, syarat minimal 3 tabel terpenuhi; `calendar.csv` tanpa kolom harga; `room_type` memakai `"Hotel room"`).
- Pilihan Target C3: **Opsi B** (pertahankan K1–K6, ajukan acuan antarwilayah M3 / M5 ke asdos).
- Panel V2 memakai diagram pencar wilayah; parameter `PRICE_CAP = 1630.54`, 51 baris `minimum_nights` kosong → `DEFAULT_STAY = 3` untuk K2, dan mata uang `CAD` disetujui.

**Masih menunggu konfirmasi manusia / asdos:**
- Apakah asdos menerima dataset yang memuat nama host dan reviewer di berkas sumber bila kolom itu dibuang dari pipeline (jawaban A4 butir 5 `"Sebagian"`)?
- Apakah asdos menyetujui metode target C3 **M3 antarwilayah** dan/atau **M5** untuk KPI potret (K1, K4, K5, K6) sesuai Opsi B?
- Apa lisensi persis yang tercantum pada Data Card halaman Kaggle (untuk disalin ke Template A1)?
- Apakah ambang `HOST_MULTI_THRESHOLD = 2` dan parameter model estimasi diterima asdos?
- Kapan tenggat pengumpulan dashboard?
