<p align="center"><img src="build/icon.png" width="96" alt="MineGeo"></p>

<h1 align="center">MineGeo</h1>
<p align="center">Aplikasi desktop survey &amp; perencanaan tambang untuk Windows 10/11. Offline — aktivasi lisensi cukup sekali saat online.</p>

![MineGeo](docs/screenshot.png)

## Fitur

| Kategori | Fitur |
|---|---|
| **Jendela grafis** | Plan dan 3D dalam **satu jendela** seperti Surpac. Kamera **ortografik**, jadi tidak ada distorsi perspektif dan jarak di layar selalu proporsional. Preset Plan / Utara / Timur / Selatan / Isometrik, gizmo arah, skala, grid koordinat. |
| **Navigasi** | Roda mouse = zoom di kursor. Tombol tengah = geser. Tombol kanan seret = putar. Alat **Orbit** (O): seret kiri = putar, seret kanan = zoom. Putaran selalu berpusat pada titik data di **tengah layar**, termasuk setelah digeser. Klik ganda tombol tengah = zoom semua. |
| **Gambar** | Titik, garis, polygon. Ketik koordinat (K), tutup string (C), selesai dengan Enter / klik kanan. Garis dengan panjang + azimuth + grade/ΔZ/sudut (LL). |
| **Bentuk ala AutoCAD** | **Persegi panjang** (2 sudut / dari tengah, lebar-tinggi terkunci, azimuth, radius sudut), **lingkaran** (pusat-R, diameter, 2P, 3P), **busur** (3 titik, pusat-awal-akhir, arah), **poligon beraturan** (inscribed, circumscribed, dari sisi), **elips**. Pratinjau mengikuti kursor dengan ukuran & luas di dekat kursor, opsi diketik seperti AutoCAD, parameter di **panel melayang** yang bisa digeser dan tetap terbuka selama menggambar. `REC`, `CI`, `ARC`, `NGON`, `EL`, Alt+1…5. |
| **Dialog melayang** | Dialog pengaturan tidak menutupi layar dan bisa digeser. Selama dialog terbuka tetap bisa zoom, geser, orbit, ganti arah pandang, nyalakan/matikan layer, pilih, identifikasi dan ukur; perintah pengubah data dikunci sampai dialog ditutup. |
| **Kontur** | Dari DTM atau langsung dari layer titik & string (TIN dengan breakline otomatis): interval minor/mayor, rentang elevasi, penghalusan, penyederhanaan, buang kontur pendek, batas polygon, label elevasi sejajar garis, warna/tebal sendiri. Layer kontur bisa diubah ulang dan **diperbarui otomatis** saat DTM berubah. `CONT`, Alt+A. |
| **Panel** | Panel Layer / DTM / Citra / Properti bisa disembunyikan, diciutkan, diubah lebar & tinggi, atau **disembunyikan otomatis (pin)** menjadi tab di tepi layar. Pilih banyak layer / DTM / citra (Ctrl/Shift+klik) lalu hapus / sembunyikan sekaligus. |
| **Modifikasi** | Pindah & salin dengan 2 titik (M, C2), **putar** (RO) searah/berlawanan jarum jam, **skala** (SC, opsional Z), **cermin** (MI), **offset ala Surpac** (O): jarak horizontal + ΔZ / grade % / sudut lereng, sisi dipilih dengan klik, bisa berulang untuk desain jenjang. Titik dasar = klik, titik tengah objek, atau ketik koordinat. |
| **Mode pilih** | Per **objek** (segmen) atau per **string** (semua segmen bernomor sama). Kotak ala AutoCAD: kiri→kanan hanya objek yang seluruhnya di dalam kotak, kanan→kiri objek yang tersentuh. |
| **Snap** | Titik (vertex), **Potong** (perpotongan dua garis), Garis (posisi pada segmen, Z diinterpolasi), Permukaan (Z dari DTM), bisa digabung. |
| **Edit** | Pindah / sisip / hapus titik, **hapus segmen** (seperti GIS), **break** di vertex atau di segmen, **join** (boleh beda nomor string dan beda layer), ganti nomor string (segmen / se-layer / semua layer), tutup/buka, balik arah, garis ↔ titik, offset jenjang, set/drape Z, geser XYZ, **copy–paste** (layer sama atau lain, dengan geser dan nomor baru), pilih kotak / Shift+klik, undo/redo. |
| **Klip** | Dalam / luar batas, baik dengan string tertutup terpilih maupun batas yang didigitize manual. Berlaku untuk layer dan DTM. |
| **Baris perintah** | Klik tombol toolbar atau menu juga tercatat di baris perintah beserta pintasannya. Seperti AutoCAD: `L`, `PL`, `POL`, `PO`, `E`, `M`, `CO`, `O`, `BR`, `J`, `ID`, `DI`, `Z`, `P`/`T` (plan), `PAN`, `3DO`, `U`, `TR`, `EX`, `OS`/F3, dll. Spasi/Enter = jalankan atau ulangi. Koordinat `x,y,z`, `@dx,dy`, `@jarak<sudut`, `@jarak>azimuth`, atau jarak langsung. |
| **Presisi** | Desimal koordinat, jarak, luas dan format sudut (DMS / derajat) bisa diatur (Tampilan → Pengaturan). Readout dinamis di status bar menampilkan Δjarak, azimuth, ΔZ dan kemiringan dari titik terakhir. Koordinat diproses dalam presisi ganda dengan origin lokal, sehingga presisinya sampai milimeter. |
| **Identifikasi** | `ID`: koordinat, layer/string/segmen, panjang datar & miring, luas & keliling, kemiringan segmen dan permukaan DTM dalam **% dan derajat**, arah turun, selisih antar DTM. |
| **Style** | Style per **nomor string** yang berlaku global: warna, tipe garis, marker, ukuran, label nomor string / deskripsi / elevasi. Sekali diterapkan, semua string bernomor sama ikut berubah. Impor `.ssi` Surpac (format HOOPS: warna nama/RGB, pola garis, tebal, simbol marker, ssi_method, rentang mulai-akhir-langkah, default), simpan/muat `.mgs`. |
| **DTM** | Bawaan **padat dan faceted seperti Surpac** (satu warna, shading per segitiga, cahaya mengikuti arah pandang, string di belakang permukaan tertutup). TIN Delaunay dari layer (batas & panjang sisi maks.). Warna **per level elevasi** (interval), gradasi, **kemiringan**, atau satu warna, dengan 7 palet nyaman mata dan legenda. Garis segitiga tegas yang warnanya bisa diatur, plus shading. Kontur minor/mayor, info luas 2D/3D. |
| **DTM lanjutan** | **Hapus segitiga** dengan klik atau kotak (TD), hapus segitiga panjang/tipis dari tepi (LONGTRI). **Simpan / buka DTM Surpac** (.dtm + .str, object 1 trisolation 1, lengkap dengan tetangga segitiga) — DTM punya status belum-disimpan ● seperti layer. **Perpotongan 2 DTM** (DTMX): garis daylight/catch line, polygon cut & fill, batas area tumpang tindih. |
| **Volume** | **Eksak** dengan perpotongan segitiga TIN (metode prisma segitiga, seperti DTM-ke-DTM di Surpac): DTM vs DTM, DTM vs elevasi, stockpile. Batas boleh cekung, dan hasil dilaporkan per segmen batas: cut, fill, bersih, luas, tonase, CSV. |
| **Penampang** | Profil A–B, pembesaran vertikal, tampilan tegak lurus di jendela grafis dengan **irisan ± lebar** (slab). |
| **Data lapangan** | **Data Studio** (TXT): tabel ala Excel dengan struktur yang sama seperti script *Surpac Data Studio*: mapping kolom String/Northing/Easting/Elevasi/Deskripsi, edit sel (klik ganda / langsung ketik, Enter ↓, Tab →), Fill Down, undo/redo, cari, sisip/duplikat/hapus/pindah baris, cut/copy/paste (juga ke Excel), sortir. Validasi langsung dan **Periksa data**: angka tidak valid, koordinat ganda, lonjakan elevasi, no-data (−999), kolom N/E tertukar. Simpan TXT, ekspor STR Surpac/CSV, atau impor langsung ke layer. Bisa juga menjalankan **script Python** (termasuk *Surpac Data Studio Pro v3* bertema MineGeo di folder `tools/`, tombol *Kirim ke MineGeo*). |
| **Foto udara** | Jendela terpisah: desain & situasi tampil di atas foto drone sudut bebas (oblique) dan selalu sinkron dengan jendela desain. Kamera awal dari EXIF/XMP DJI (GPS, ketinggian, gimbal), lalu diselesaikan dari titik kontrol (posisi, heading, pitch, roll, panjang fokus) dengan selisih per titik dalam piksel. Titik kontrol bisa diambil dari jendela desain dengan snap. Ekspor PNG resolusi penuh. |
| **Akses cepat** | Klik kanan di layar = menu cepat sesuai objek. Pintasan: `Alt`+huruf untuk alat (L garis, G polygon, P titik, C lanjutkan garis, M pindah, R putar, S skala, I cermin, O offset, B break, J join, D gandakan titik, X hapus titik, W pindah titik, Y boundary, K klip), `F2` ketik koordinat, `F4` tampil per string, `F5` zoom semua, `F6` plan, `F9` foto udara. Daftar lengkap: Bantuan → Daftar pintasan (`KEYS`). Kolom **Str / deskripsi** di toolbar menentukan nomor string sebelum digitasi. |
| **Cari perintah** | `Ctrl+K`: cari semua perintah berdasarkan nama, menu, atau singkatan. Menu & toolbar dikelompokkan per fungsi. |
| **GIS & citra** | **Overlay** polygon (intersect / union / erase / XOR) dengan elevasi dari string asal, drape DTM, atau tetap, termasuk luas permukaan 3D. **Orthophoto** GeoTIFF / JPG-PNG + world file, citra tanpa georeferensi + **georeferensi 2 titik**, tampil datar atau **drape di DTM**, opasitas. **Citra satelit online** (Esri World Imagery, Google, OSM) sesuai zona UTM proyek. |
| **Impor/Ekspor** | Impor: `.str` & `.dtm` Surpac, **AutoCAD `.dwg`** (R14 s/d 2018+, dibaca LibreDWG bawaan; cadangan ODA File Converter) dan `.dxf` — garis, polyline 2D/3D, busur, lingkaran, elips, spline, titik, teks (bisa jadi titik elevasi), blok, 3DFACE/polyface → DTM; **Shapefile** `.shp+.dbf+.prj` (titik / garis / polygon, 2D atau Z, nomor string / deskripsi / elevasi dari kolom atribut, lintang-bujur → UTM); `.csv/.txt/.xyz`, `.gpx` → UTM. Juga `.kml` Google Earth, `.geojson`, LandXML (TIN). Ekspor layer: STR, DXF, **DWG** (lewat ODA File Converter gratis), Shapefile 3D + `.prj`, GeoJSON, **KML**, **GPX**, CSV, PNG. Ekspor DTM: Surpac `.dtm+.str`, **LandXML 1.2**, DWG/DXF 3DFACE, XYZ, Shapefile, KML. **Konversi format file**: banyak file sekaligus dari format masukan mana pun ke format keluaran mana pun (titik/garis → TIN bila tujuannya DTM). **Simpan sebagai** memindah layer ke file baru (nama layer ikut), file asli tidak diubah. Proyek `.mgp`. |
| **Editing & seleksi (v6.2)** | Titik tengah (MID), daftar pilihan objek / vertex bertumpuk di semua alat edit, seleksi bebas & polygon, balik seleksi, pilih berdasarkan deskripsi, edit banyak titik sekaligus, ganti nomor string hanya objek terpilih, Ctrl+Z saat digitasi mundur satu titik, kunci layer (dijaga terpusat), layer / objek tersembunyi tidak ikut terhapus / terklip, duplikat layer, Cut / Tempel ke layer, konversi ke titik, label vertex per layer, proyek terakhir. |
| **Laporan & plot (v6.2)** | Volume: luas plan & luas miring cut / fill, ketelitian bisa diatur (bawaan 3 desimal), laporan CSV / TXT / PDF. Penampang banyak dari garis terpilih (urutan pilih, gaya, sinkron peta, plot ke layer). Plot cepat PDF A4–A0. |
| **Tata letak peta (v6.2.4)** | Editor layout seperti QGIS (`LAYOUT`, `Ctrl+Shift+P`): beberapa muka peta per halaman (skala, rotasi, grid koordinat, overview / diagram lokasi), label statis & **teks dinamis** (`[%proyek%]`, `[%skala%]`, `[%tanggal%]`, `[%crs%]` …), gambar / logo, legenda otomatis, skala batang, panah utara, tabel tanda tangan, persegi / elips / polyline / polygon / panah. Seret, ubah ukuran, putar, snap ke grid / garis bantu / tepi item lain, edit simpul, ratakan & sebar, kunci / sembunyikan, urutan, undo / redo. Templat standar A3 / A4, simpan / buka templat `.mgl`, impor `.qpt` QGIS, ekspor **PDF / PNG / SVG** vektor. Tersimpan di proyek. |
| **Tampilan (v6.2.4)** | Semua panel termasuk baris perintah di bawah bisa disembunyikan / diciutkan (baris perintah tetap bisa dipakai, muncul sementara saat mengetik). Kecerahan tema gelap & terang bisa diatur (terang bisa diredupkan ke abu-abu lembut agar tidak silau); warna panel / menu / dialog, warna latar peta dan warna aksen bebas per tema, masing-masing dengan penggeser kecerahan dan contoh warna siap pakai; teks panel otomatis terang / gelap; grid, label, skala & kompas menyesuaikan kontras otomatis. Perintah `TAMPILAN` atau klik kanan tombol tema. |
| **GIS (v6.2.4)** | **Tabel atribut** (`ATTR`) seperti GIS: atribut Shapefile (.dbf) tersimpan per objek, edit sel, tambah / ubah / hapus kolom (teks, angka, ya/tidak, tanggal), buat tabel untuk layer mana pun, **kalkulator kolom** (`$area`, `$length`, `$z`, kondisi, teks), pilih dengan ekspresi, statistik, cari, urutkan, hapus baris, sinkron dengan seleksi peta, ekspor CSV; atribut ikut tersimpan di proyek dan ditulis kembali ke .shp. **Overlay interaktif** (`OV`): jendela melayang, A / B dari objek terpilih atau layer, irisan / gabungan / A−B / B−A / XOR dengan pratinjau langsung. Pilih objek di dalam polygon terpilih (`SELIN`, tombol ⊡). Klip bawaan menghapus bagian dalam batas. |
| **Edit presisi (v6.2.4)** | `V` = pilih & seret cepat objek terpilih; `MV` = pindah titik presisi: seret atau klik vertex → klik / ketik tujuan (x,y,z, @dx,dy,dz, kolom X/Y/Z), aturan Z (ikut snap / tetap / dari DTM), vertex bersambung ikut pindah (topologi). `LL`: panjang datar, azimuth dan grade masing-masing **Dinamis** (ikut kursor, nilainya tampil langsung) atau **Tetap**. |
| **Kontur (v6.2.4)** | Kontur dibatasi ke area DTM (segitiga tepi yang terlalu panjang diabaikan otomatis), tebal garis mayor / minor, label mayor / minor bisa dinyalakan / dimatikan, penghalusan diatur **real time** (`CONTS`). Snap ke titik garis yang sedang didigitasi. |
| **Overlay ala QGIS (v6.2.5)** | `OV`: **Intersection**, **Union**, **Clip**, **Difference**, **Symmetrical Difference** per fitur dengan atribut (kolom kembar diberi akhiran `_2`). Layer input & overlay masing-masing bisa "hanya objek terpilih"; Clip / Difference juga untuk garis & titik; pratinjau langsung. |
| **Penampang (v6.2.5)** | Koordinat X / Y dan Z tiap profil di ujung penampang, label elevasi tanpa awalan RL, warna bingkai / grid / teks / titik potong, warna & gaya garis per DTM, rentang elevasi otomatis / sama untuk semua / tetap (profil dipotong), filter nomor string atau pilih string langsung dari peta, elevasi di titik potong. |
| **Panel & atribut (v6.2.5)** | Toolbar tidak bergeser saat memilih objek dan menyesuaikan berbagai resolusi layar. Panel melayang (LL / bentuk, overlay, tabel atribut) bisa diseret ke luar area peta dan diubah ukurannya. Tabel atribut: klik sekali sel untuk edit (Enter turun, Tab kolom berikut). Shapefile: tipe kolom asli tetap, objek baru ikut kolom (ID & STRING otomatis), layer baru bisa ikut struktur kolom, nama file sumber tampil di panel layer. |
| **Aktivasi lisensi (v6.3.0)** | Jendela aktivasi kode `XXXX-XXXX-XXXX-XXXX` saat pertama dibuka; internet hanya perlu sekali, setelah itu offline. Lisensi terikat ke perangkat dan dicek ulang diam-diam tiap 3 hari saat online. |
| **Desain lereng & jalan (v6.3.1)** | `DSG`: offset lereng berjenjang dari garis — tinggi jenjang, sudut lereng & lebar berm bisa diatur per jenjang, sampai elevasi target, keluar / ke dalam, pratinjau langsung, hasil ke layer + DTM desain. `ROAD`: lebar jalan, grade %, kemiringan melintang, lereng samping sampai DTM (daylight). Panel melayang, bisa digeser & diubah ukuran. |
| **Toolbar (v6.3.1)** | Semua tombol berupa ikon sesuai fungsi, dikelompokkan per fungsi. Klik kanan toolbar → tampil / sembunyikan tiap kelompok (tersimpan; klik kiri tidak membuka menu agar tidak terganggu saat salah klik). Kelompok "semua perintah" per menu: setiap perintah punya tombol. Toolbar tidak terpotong di berbagai resolusi. |
| **Penampang & volume (v6.3.1)** | Penampang interaktif (VE dikunci / dinamis, skala horizontal, ukur jarak, kemiringan ° / %, luas, galian / timbunan, pilih garis di peta). Volume cut / fill menghasilkan polygon batas & solid 3D cut / fill. Garis perpotongan 2 DTM. |
| **Edit & tata letak (v6.3.1)** | Digitasi mengikuti garis, pilih objek bertumpuk, hapus / ganti nomor string, legenda per entri, plot 3D di tata letak, urutan layer = urutan gambar, smoothing kontur real-time. |
| **Trim, extend & snap potong (v6.3.3)** | `TR` (Alt+F) / `EX` seperti AutoCAD: klik bagian garis yang dibuang (dipotong pada garis batas terdekat di kiri & kanan; polygon tertutup jadi garis terbuka) atau klik dekat ujung garis untuk memperpanjang searah segmen ujung sampai garis batas. **Elevasi titik potong / perpanjangan**: *ikut kemiringan garis* (Z diinterpolasi / grade diteruskan), *tetap* (Z vertex terdekat / titik ujung), atau *dari garis batas*. Batas = semua garis tampil atau hanya objek terpilih. Seret **garis pagar** = trim / extend banyak garis sekaligus, Shift+klik = kebalikannya, pratinjau merah / hijau sebelum klik, satu langkah undo. **Snap Potong** (intersection): snap ke titik potong dua garis, presisi penuh, Z dari garis terdekat ke kursor. |
| **Pembaruan perangkat lunak (v6.4.0)** | **File → Pengaturan → Software Update Center** (`UPDATE`): versi terpasang & terbaru, status, catatan rilis, waktu cek terakhir, tombol *Periksa Pembaruan*. Unduhan berjalan **di dalam aplikasi** (persen, ukuran, kecepatan, sisa waktu, *Jeda / Lanjutkan / Batal*, *Coba Lagi*, bisa terus bekerja selama mengunduh), dilanjutkan dari titik terputus (HTTP Range). Paket diverifikasi **SHA-256** (+ tanda tangan digital bila ada), lalu *Siap dipasang*. Dengan persetujuan pengguna: pekerjaan ditawarkan untuk disimpan, MineGeo ditutup aman, **updater helper terpisah** mencadangkan pengaturan & program lama, memasang versi baru **di folder instalasi yang sama** (shortcut, Start Menu, registry, data pengguna tetap; tanpa instalasi kedua), meminta UAC resmi Windows hanya bila perlu, memeriksa hasil, **rollback otomatis** bila gagal, lalu membuka MineGeo kembali. Tanpa browser, tanpa token di aplikasi. |
| **Impor terpadu & DXF GIS (v6.4.0)** | `IMPORT`: satu menu impor, pilih format atau *Otomatis* (dikelompokkan per ekstensi). DXF dari QGIS / GDAL, ArcGIS & AutoCAD: HATCH (polyline, busur, elips, spline), atribut XDATA & ATTRIB → tabel atribut, entitas paperspace diabaikan, teks Unicode (`\U+`, `%%d`). Ekspor DXF menyertakan atribut (XDATA) dan `.prj`. `SNR`: pilih string per rentang nomor (`1-10, 15, 20..25`). |
| **Tabel atribut (v6.4.0)** | Mode *Objek* / *Titik (vertex)*, tombol zoom per baris (objek atau vertex ditandai berkedip), pencarian dengan operator: teks, `"persis"`, `> >= < <= = <>`, `a..b`, `kolom:syarat`, spasi = DAN, ` \| ` = ATAU, lalu *Pilih hasil*. |
| **Solid 3D (v6.4.0)** | `SOLID`: buat solid dari polygon terpilih — atas / bawah dari elevasi tetap, offset, polygon kedua, atau DTM — atau *loft* antar beberapa polygon. `SOLIDA`: volume, tonase (densitas / swell), luas permukaan, pusat massa, volume per jenjang, validasi tertutup & arah normal, ekspor CSV. |
| **Penampang (v6.4.0)** | Ukuran judul terpisah dari label koordinat / elevasi, label tetap di dalam bingkai, label arah A–A', B–B' di penampang dan di garis penampang pada peta. |
| **Desain jalan, pit & disposal (v6.4.0)** | `ROAD`: lereng berjenjang cut & fill terpisah per sisi (tinggi, sudut, berm per jenjang), grade maksimum wajib (segmen melebihi grade ditandai merah), neraca cut / fill sepanjang jalan (diagram massa, interval penampang, swell, elevasi awal diseimbangkan otomatis). `ROUTE`: rute jalan otomatis dari titik awal ke akhir di atas DTM mengikuti grade maks & lebar. `TVOL`: pit / disposal dari polygon batas + **target volume** — elevasi lantai / puncak dicari otomatis. `LL`: Z awal ikut snap permukaan / titik. |
| **Perbaikan penampang (v6.4.1)** | Label elevasi grid penampang (mis. per 2 m) muncul di semua garis grid, juga pada penampang yang tinggi; hanya label yang tepat menimpa tepi bingkai / label Z ujung yang dilewati. |
| **Akurasi** | `npm test` menjalankan 378 uji akurasi terhadap nilai teoretis (jarak, luas, volume, DTM, offset, putar, trim / extend, solid, desain jalan / pit, file Surpac / DXF, UTM, pembaruan perangkat lunak, data lapangan). Hasil: [docs/UJI-AKURASI.md](docs/UJI-AKURASI.md). |

## Cara install di Windows

1. Buka tab **Releases** di repo ini (atau **Actions** → build terbaru → *Artifacts*).
2. Unduh **`MineGeo-Setup-x.x.x.exe`**.
3. Jalankan installer. Jika muncul *"Windows protected your PC"*, klik **More info** → **Run anyway**. Peringatan ini muncul karena installer belum ditandatangani sertifikat berbayar; aplikasinya aman.
4. MineGeo muncul di Desktop dan Start Menu.
5. Versi berikutnya tidak perlu diunduh manual: buka **File → Pengaturan → Software Update Center** (atau tunggu notifikasi), klik **Unduh Sekarang**, lalu **Pasang & Mulai Ulang**.

## Mulai cepat

1. **Impor → String Surpac** → pilih `contoh/topo_contoh.str` dan `contoh/desain_pit_contoh.str`.
2. **DTM → Buat DTM**: centang layer *topo_contoh*, beri nama "Topo". Ulangi untuk desain pit.
3. **Analisis → Volume cut/fill**: Permukaan 1 = Topo, Permukaan 2 = Desain.
4. Tekan **S**, lalu klik titik A dan B untuk membuat penampang. Klik **Lihat di jendela** untuk melihat irisannya.
5. Seret dengan tombol kanan untuk memutar ke 3D, dan tekan **Home** untuk kembali ke plan. Simpan proyek dengan **Ctrl+S**.

### Pintasan & perintah

Ketik perintah di mana saja (seperti AutoCAD), lalu Enter/Spasi. Daftar lengkap ada di **Bantuan → Panduan** (F1).


| Kategori | Perintah |
|---|---|
| Gambar | `L`/`PL` garis • `POL` polygon • `PO` titik • `LL` garis panjang, azimuth & grade interaktif (ikuti kursor, kunci panjang / azimuth, ketik `50>135`) • `LJ` lanjutkan garis / cabang dari vertex • `REC` persegi • `CI` lingkaran • `ARC` busur • `NGON` poligon beraturan • `EL` elips • `K` ketik koordinat |
| Modifikasi | `M` pindah 2 titik • `C2` salin 2 titik • `MXYZ` geser ΔXYZ • `RO` putar • `SC` skala • `MI` cermin • `O` offset • `BR` break (`BRP` di titik, `BRE` antar 2 vertex, `BRSEG` segmen → titik mandiri, `BRSTR` string → titik mandiri) • `DPT` gandakan titik di tempat (opsi alat `LJ`; `DUP` = `LJ`) • `J` join ujung garis / titik mandiri berantai (`JS` string sama, `JD` antar string) • `TR` trim / `EX` extend ala AutoCAD (seret = pagar, Shift = kebalikannya, `Z` = aturan elevasi, `B` = sumber batas) • `MV`/`IV`/`DV` titik • `DS` hapus segmen • `SN` nomor string • `CLIP` klip |
| Boundary | `BND` boundary otomatis dari titik terluar objek (concave / convex, opsi perlebar) atau tepi DTM • `CLIPB` klip dengan batas terpilih (juga tombol di toolbar) |
| Pilih & hapus | `SM1` per objek • `SM2` per string • kotak kiri→kanan = window, kanan→kiri = crossing • `E` / Delete hapus. Pindah/putar/skala/cermin/offset hanya untuk objek terpilih (tanpa seleksi → diminta memilih dulu) |
| DTM | `DTM` buat • `TD` hapus segitiga • `LONGTRI` • `DTMSAVE` / `DTMOPEN` Surpac • `DTMX` perpotongan • `CONT` kontur • `CONTS` gaya & label kontur • `VOL` volume |
| GIS & citra | `OV` overlay • `ORTHO` orthophoto • `GEOREF` • `SAT` satelit • `CRS` zona UTM |
| Data | `TXT` Data Studio • `PY` script Python • `PYDS` Surpac Data Studio (Python) |
| Plot | `LAYOUT` tata letak peta (seperti QGIS) • `PLOT` plot cepat PDF |
| File | `Ctrl+S`/`LS` simpan layer • `Ctrl+Shift+S`/`LSA` simpan sebagai • `SAVEALL` • `PSAVE` proyek |
| Desain & solid | `DSG` lereng berjenjang • `ROAD` jalan • `ROUTE` rute otomatis • `TVOL` pit / disposal dari target volume • `SOLID` buat solid • `SOLIDA` analisa solid |
| Aplikasi | `UPDATE` Software Update Center (periksa, unduh, verifikasi, pasang & mulai ulang) • `IMPORT` impor terpadu • `SNR` pilih rentang nomor string |
| Tampilan | `Z` zoom semua • `P` / `T` plan (top) • `PAN` pan • `3DO` orbit • `ISO` • `Ctrl+H` sembunyikan • `Ctrl+Shift+H` isolasi • `Ctrl+G` tampilkan semua • `Ctrl+Shift+G` pergi ke koordinat • `ID` identifikasi • `DI` ukur • `SEC` penampang |

## Build otomatis

Setiap push ke `main` menjalankan GitHub Actions (`.github/workflows/build-windows.yml`) di Windows. Hasilnya berupa installer `.exe` di Artifacts dan di Releases.

Untuk build manual di komputer sendiri (perlu Node.js 20):

```bash
npm install
npm start        # jalankan aplikasi
npm run dist     # buat installer di folder release/
```

## Pembaruan otomatis (Software Update Center)

Arsitektur: Electron + installer NSIS (electron-builder, `appId` tetap `com.darmasetiawan.minegeo`).

- **Sumber**: GitHub Release stabil terbaru dari repo rilis **publik** `minegeoUpdate.repo` di `package.json` (default `Darma1999/minegeo-releases`), berkas `minegeo-update.json` (versi, ukuran, SHA-256 / SHA-512, catatan rilis) + `MineGeo-Setup-<versi>.exe`. Bukan ZIP kode sumber. Aplikasi tidak menyimpan token apa pun.
- **Kenapa repo terpisah**: repo `minegeo` privat, sehingga berkas rilisnya tidak bisa diunduh tanpa token. Workflow menerbitkan installer + manifest juga ke repo rilis publik (hanya berisi installer).
- **Menyiapkan sekali**:
  1. Buat repo publik kosong `Darma1999/minegeo-releases` (boleh nama lain, lalu ubah `minegeoUpdate.repo`).
  2. Buat *fine-grained personal access token* dengan akses **hanya** ke repo itu, izin *Contents: Read and write*.
  3. Simpan token itu sebagai secret Actions **`RELEASES_TOKEN`** di repo `minegeo` (Settings → Secrets and variables → Actions). Token hanya dipakai GitHub Actions, tidak pernah masuk ke aplikasi.
  4. (Opsional) tanda tangan manifest: `node scripts/update-keygen.cjs` di komputer sendiri → commit `updater/update-pubkey.pem`, simpan kunci privat sebagai secret **`UPDATE_SIGNING_KEY`**. Mulai versi yang memuat kunci publik, manifest tanpa tanda tangan sah ditolak.
- **Merilis versi baru**: naikkan `version` (`package.json` + `package-lock.json`), tulis catatan di `build/release-notes.md`, push ke `main`. Aplikasi hanya menawarkan versi yang **lebih tinggi** dari versi terpasang.
- **Folder terpisah**: program = folder instalasi (diganti di tempat) • updater = `%LOCALAPPDATA%\MineGeo-Updater` (unduhan, helper, cadangan rollback, cadangan pengaturan, `updater.log`) • data pengguna = `%APPDATA%\MineGeo` (lisensi, pengaturan; tidak disentuh installer, dicadangkan sebelum memasang, 3 cadangan terakhir disimpan). Proyek, layer, DTM, string dan file kerja ada di folder pilihan pengguna dan tidak pernah disentuh.
- **Pemasangan**: `updater/update-helper.ps1` (proses terpisah) menunggu MineGeo tertutup → cadangan pengaturan → cadangan folder program + kunci registry uninstall → installer NSIS `/S --updated` ke folder yang sama (UAC resmi Windows hanya bila folder tidak bisa ditulis, mis. Program Files) → cek kode keluar & versi `MineGeo.exe` → jalankan MineGeo baru dan tunggu tanda "berhasil berjalan". Gagal di langkah mana pun → folder program & registry dipulihkan, versi lama dijalankan, dan alasan ditampilkan.
- **Uji nyata di Windows**: `.github/workflows/update-e2e.yml` membangun 1.0.0 & 1.0.1, memasang 1.0.0, lalu updater in-app memperbarui ke 1.0.1 (cek → unduh dengan jeda & lanjut → verifikasi → helper → installer → jalankan ulang) dan menguji rollback.
- **Keterbatasan**: installer belum ditandatangani sertifikat code-signing, jadi verifikasi keaslian memakai SHA-256 dari manifest rilis resmi (HTTPS GitHub), plus tanda tangan Ed25519 bila diaktifkan. Kebijakan perusahaan yang memblokir PowerShell / AppLocker dapat menghentikan helper; aplikasi mendeteksinya (helper tidak merespons) dan membatalkan tanpa mengubah apa pun.

## Teknologi

Electron, Three.js (3D), Delaunator + Constrainautor (TIN dengan breakline), polygon-clipping (overlay), geotiff.js (orthophoto), Canvas 2D. Semua kode MineGeo ditulis dari nol. Aplikasi ini tidak memakai atau menyalin kode Surpac. MineGeo hanya membaca dan menulis format teks `.str` yang terbuka.

---
Author: Darma Setiawan • WA 081249272083 • darma.setiawan@gorontalominerals.com

## Lisensi

MineGeo dirilis di bawah **GNU GPL v3.0** (lihat [LICENSE](LICENSE)) — gratis dipakai, disalin dan diubah; kode sumber hasil perubahan yang dibagikan wajib tetap terbuka. Pembaca DWG memakai [LibreDWG](https://www.gnu.org/software/libredwg/) (GPL-3.0) melalui [libredwg-web](https://github.com/mlightcad/libredwg-web).
