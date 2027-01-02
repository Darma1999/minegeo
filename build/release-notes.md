## MineGeo 6.23.0

Survey sekarang bisa mengolah banyak poligon sekaligus dan menggabungkan project dari beberapa sesi pengukuran.

- **Gabung project.** Tombol *Gabung…* menyatukan beberapa project sekaligus. Titik irisan (titik yang diukur di lebih dari satu sesi) ditemukan sendiri, lengkap dengan selisihnya antarsesi. Tiap titik bisa *Dihitung ulang* bersama semua ukuran, *Tetap*, atau *Tetap dengan toleransi*, dan pilihannya masih bisa diganti sesudah digabung. Berkas aslinya tidak diubah.
- **Diperiksa sebelum digabung:** patok yang bergeser, nama sama di tempat berbeda, bacaan yang sama di dua project, sistem koordinat yang berbeda, dan sesi yang hanya tersambung lewat satu titik. Laporan menampilkan pergeseran tiap titik dari hasil lamanya.
- **Jaringan poligon.** Beberapa poligon yang menempel, cabang, dan jalur antar-BM dikoreksi bersama dengan least square, dan titik detail ikut dikoreksi. Penutup sudut, jarak, dan tinggi ditampilkan per poligon, jadi terlihat poligon mana yang salah.
- **Contoh siap coba:** *Jaringan poligon* (juga sebagai Excel berumus) dan *Contoh gabung 3 sesi*.

## MineGeo 6.22.2

Selisih sudut biasa (B) dan luar biasa (LB) sekarang bisa diperiksa sejak data mentah, dan semua angka selalu memakai titik.

- **Cek B / LB di langkah Data mentah.** Tiap pasang bacaan dinilai terhadap toleransi sebelum dihitung: selisihnya, bagian yang tetap karena alat (kolimasi dan kesalahan indeks), sisanya, dan pengaruhnya dalam mm di titik yang dibidik. Yang di luar toleransi diberi tahu saat impor dan di daftar periksa, lengkap dengan hal yang perlu dicocokkan dengan buku ukur.
- **Langsung ditindaklanjuti dari sana:** betulkan angkanya di tabel, tandai *Sudah dicek, benar*, atau tolak bacaan B atau LB lewat persetujuan. Toleransinya bisa diubah di tempat. Hasilnya ikut di laporan PDF dan Excel. Cara menghitung koordinat tidak berubah.
- **Diperbaiki:** koordinat dan angka lain di kotak isian tampil dengan koma (539870,916) di Windows berbahasa Indonesia. Sekarang selalu titik di semua jendela, juga bila yang diketik atau ditempel memakai koma.
- **Diperbaiki:** berkas CSV / TXT yang memakai koma desimal terbaca tanpa angka di belakang koma. Bila Anda pernah mengimpor berkas seperti itu, periksa kembali koordinatnya dan impor ulang.

## MineGeo 6.22.1

Hitungan dan laporan Survey sekarang mengikuti metode yang dipilih.

- **Least square dipilih, rinciannya juga least square.** "Langkah hitungan lengkap", PDF, dan Excel menampilkan koreksi tiap sudut dan jarak, koordinat akhir, uji hasil, serta jumlah iterasi. Sebelumnya bagian itu selalu menampilkan formulir Bowditch, walaupun koordinat akhirnya sudah least square. Cara menghitung koordinatnya tidak berubah.
- **Lembar "Matriks least square" di laporan Excel** berisi matriks A, P, L, N, N⁻¹, x, dan V dengan rumus hidup, jadi bisa diperiksa sendiri. Jaringan yang sangat besar hanya diberi keterangan.
- **Bowditch tetap ada** di Perbandingan metode dan di tab Poligon (Bowditch), dengan keterangan bahwa itu pembanding. Kalau Bowditch yang dipilih, formulirnya tetap seperti sebelumnya.
- **Diperbaiki:** garis pemisah antar panel di jendela utama (Layer, DTM, Solid, Citra) sekarang benar-benar bisa digeser, juga saat panelnya kosong. Klik dua kali mengembalikan tinggi otomatis.
- **Diperbaiki:** "Langkah hitungan lengkap" tidak lagi tertutup sendiri saat metode diganti.

## MineGeo 6.22.0

Mesin aplikasi (Electron) diperbarui dari versi 33 ke 45, sehingga MineGeo kembali mendapat perbaikan keamanan. Semua menu, alat, dan berkas proyek tetap sama.

- **Ukuran unduhan lebih besar:** sekitar 121 MB, sebelumnya 88 MB. Pembaruan tetap dari dalam MineGeo seperti biasa.
- **Jendela Buka dan Simpan mengingat folder terakhir**, juga setelah MineGeo ditutup.
- **PC tanpa kartu grafis yang didukung** (misalnya lewat remote desktop): MineGeo tetap terbuka, hanya lebih lambat.
- **Diperbaiki:** di jendela foto udara, tulisan "memuat detail…" pada ortofoto kadang hilang sebelum gambarnya benar-benar tajam.

## MineGeo 6.21.0

Citra yang disimpan langsung tampil di tempat yang benar di QGIS, ArcGIS, Global Mapper, dan Civil 3D.

- **Sistem koordinat ikut tersimpan**, baik dari jendela utama maupun hasil ODM. GeoTIFF membawa kode EPSG di dalamnya. JPG dan PNG membawa world file, `.prj`, dan `.aux.xml`.
- **Sistem koordinat diambil dari citranya sendiri** (UTM, TM-3, atau TM lokal tambang). Sebelumnya selalu memakai sistem proyek, atau kosong bila proyek belum punya. Di Edit citra ada pilihan **Sistem koordinat hasil**, lintang / bujur titik tengah untuk diperiksa, dan peringatan bila zona tidak cocok.
- **Gambar tampilan Plan dan tata letak PNG** ikut bergeoreferensi. Tampilan 3D dan PDF tidak.
- **Diperbaiki: letak bergeser.** GeoTIFF yang terputar atau titik ikatnya bukan di pojok bisa meleset beberapa meter, dan jenis PixelIsPoint meleset setengah piksel. Citra yang dimuat di proyek tanpa data lain bisa tergambar bergeser sampai setengah meter. Simpan ulang citra jenis ini bila hasil lamanya dipakai.
- **Diperbaiki:** bagian transparan citra menjadi hitam saat disimpan sebagai JPG; sekarang putih.
- **Ruang kerja per pekerjaan:** tombol **Ruang kerja** di bilah atas menampilkan alat untuk Survey, DTM & Volume, Desain, Underground, Foto & GIS, atau Cetak saja. Susunan Anda sendiri tetap tersimpan, dan **Bawaan** menampilkan semua alat lagi.
- **Menu lebih pendek:** perintah yang jarang dipakai masuk anak menu. Tidak ada perintah yang dihapus.
- **Desain jalan per langkah**, dari garis sampai hasil, dengan ringkasan volume yang selalu terlihat. **Semua bagian** mengembalikan tampilan lama.

## MineGeo 6.20.0

Data di panel kiri lebih mudah dicari dan tidak mudah tertukar.

- **Nama tidak kembar:** DTM, solid, atau layer baru yang namanya sudah dipakai diberi nomor, misalnya `DTM Topo (2)`. DTM dan solid yang kembar di proyek lama diberi nomor saat proyek dibuka; nama layer lama tidak diubah.
- **Cari layer** (`LF` atau ikon kaca pembesar): tulis sebagian nama layer, grup, atau berkas. Enter menjadikan hasil pertama layer aktif, Ctrl+A memilih semua hasil.
- **Grup layer** (`LG` atau klik kanan): lipat, sembunyikan, kunci, seret, ganti nama, atau bubarkan bersama. Grup tersimpan di proyek. Impor berisi banyak layer masuk sebagai satu grup bernama berkasnya.
- **Baris ringkas** aktif sendiri bila ada lebih dari 8 layer, sehingga lebih banyak layer terlihat di layar laptop. Baris lengkap bisa dipilih kembali.
- **Panel Solid** terpisah dari panel DTM dan muncul begitu ada solid.
- **Berkas Survey** disimpan sebagai `.mgsv`, karena `.mgs` juga dipakai berkas style. Proyek Survey `.mgs` lama tetap bisa dibuka dan disimpan. Berkas `.mgsv` tidak bisa dibuka di versi sebelum 6.20.0.
- **Tema terang:** teks redup dan warna peringatan lebih jelas.

## MineGeo 6.19.0

Semua perubahan ada di jendela **Survey**.

- **Saran penolakan ukuran:** bila hasil belum memenuhi syarat, langkah **Hitung & periksa** menampilkan kotak **Keputusan**. MineGeo mencoba menolak tiap ukuran yang dicurigai (sudut, bacaan Hz/V, jarak, beda tinggi, koordinat BM), menghitung ulang semuanya, lalu menunjukkan akibatnya sebelum Anda menyetujui.
  - **Disarankan** hanya muncul bila tepat satu penolakan yang membuat semuanya cocok. Bila beberapa sama baiknya, semuanya tampil sebagai **Mungkin** dan perlu dicocokkan dengan buku ukur.
  - Setelah disetujui dengan alasan, hitungan berlanjut sampai laporan, ekspor, dan kirim ke peta. Bila rantai poligonnya terputus, hitungan dilanjutkan dengan least square.
  - Hasil juga bisa **disetujui apa adanya** dengan alasan yang tercetak di laporan.
- **Data asli tidak dihapus:** bacaan yang ditolak dicoret di tabel, tercatat di laporan, dan bisa dipakai lagi. Lewat klik kanan di tabel, sudut, jarak, atau beda tinggi saja bisa ditolak.
- **Pilih titik dan baseline di peta:** klik titik untuk melihat koordinat, elevasi, dan deskripsinya. Klik titik berikutnya untuk panjang baseline, azimut, ΔE, ΔN, ΔZ, kemiringan, dan selisihnya terhadap hasil ukur. **Shift + seret** memilih banyak titik, dan **Salin untuk Excel** menyalin semuanya.
- **Diperbaiki:** tombol Esc kadang tidak berfungsi setelah menu klik kanan dipakai.

## MineGeo 6.18.0

Semua perubahan ada di jendela **Survey**.

- **Diperbaiki: skala UTM otomatis pada poligon.** Sebelumnya semua sisi memakai skala dan tinggi titik awal, sehingga poligon panjang atau decline yang jauh turun bisa meleset beberapa sentimeter (76 mm pada 3.2 km dalam uji). Sekarang tiap sisi memakai skalanya sendiri, dengan koreksi arah t − T dan isian undulasi geoid di Pengaturan. Proyek lama yang memakai **Otomatis UTM** akan menampilkan koordinat yang sedikit berbeda saat dibuka. Proyek **Tanpa skala** praktis tidak berubah.
- **Jarak datar pada bidikan curam** ikut koreksi kelengkungan bumi dan refraksi.
- **Kembali ke 2 BM awal:** kartu baru untuk poligon yang mulai dengan BM1 ← BM2 → P1 dan ditutup lagi di BM2 → BM1.
- **Poligon tertutup dengan 2 BM:** pilih **Tahan kedua BM** atau **Untuk azimut saja**. Proyek lama yang poligonnya melewati BM kedua sekarang memakai *Tahan kedua BM*; ubah pilihannya bila BM kedua hanya untuk azimut.
- **Pemeriksaan BM dua tahap:** ukurannya diuji dulu dengan satu BM, lalu semua BM dipakai. Hasilnya menyebut apakah BM cocok, perlu diberi ketelitian (σ), atau koordinatnya perlu diperiksa. σ BM yang diisi ikut melonggarkan batas selisih BM.
- **Sudut atau jarak yang salah ditunjuk** dari salah penutup poligon, sebelum hasilnya dipakai.
- **Koreksi sudut menurut jarak** tersedia sebagai pilihan, selain dibagi rata dan berbobot.
- **Poligon bercabang:** rute utama tidak lagi tersesat ke cabang, dan urutan titik mengikuti rute.
- **Tiga Excel contoh baru** yang hitungannya berupa rumus.
- Hitungannya diuji dengan contoh soal dari buku geodesi (Ghilani, Wolf, Niemeier, Baumann, dan lain-lain) dan dengan geometri bumi tanpa pendekatan.

## MineGeo 6.17.0

- **Survey lebih sederhana, 4 langkah:** Data mentah → Titik ikat → Hitung & periksa → Laporan. Satu data mentah untuk semua jenis pengukuran; jenisnya tinggal dipilih. Tab rinci tetap ada di **Lanjutan**.
- **Poligon terbuka yang terikat di awal saja** dihitung maju tanpa koreksi, lengkap dengan perkiraan ketelitian tiap titik. Hasilnya ditandai tidak punya pemeriksa di ujung.
- **Salah tulis di data mentah ditunjukkan beserta nomor barisnya:** bacaan B dan LB, jarak dan beda tinggi maju–balik, nama titik yang hampir sama, dan tinggi alat yang kosong. Bila angka yang benar bisa diduga, satu klik memperbaikinya; angka semula tetap tersimpan.
- **Diperbaiki:** nama titik alat yang ditulis ulang di setiap sasaran tidak lagi dibaca sebagai alat yang didirikan berkali-kali, sehingga titik berikutnya terhitung. Proyek lama bisa diperbaiki dengan tombol **Gabungkan semua**.
- **Contoh ▾** di jendela Survey: buka data contoh, atau simpan Excel contoh yang hitungannya berupa rumus (terbuka, tertutup, terikat sempurna, pergi–pulang, resection, waterpass).
- **Underground (menu Solid → Underground):** solid terowongan dari centerline, dari titik atau garis Total Station, dari penampang, dan dari point cloud scanner (LAS, LAZ, E57, PLY, PTS, PTX, XYZ), serta perbandingan desain dengan aktual dan kemajuan.
- **Format angka** memakai titik desimal tanpa pemisah ribuan, di bahasa Indonesia maupun Inggris.

## MineGeo 6.16.0

Menu baru **Survey** membuka jendela terpisah untuk menghitung hasil ukur lapangan. Gambar dan hitungan di jendela utama tidak tersentuh sampai Anda menekan *Kirim ke peta…*.

- **Data mentah dari alat:** Leica GSI, Trimble JobXML (.jxl), DiNi, CSV, Excel, atau diketik manual. Bidikan kontrol dan situasi dipilah otomatis. Setiap bidikan bisa diubah atau dimatikan dengan alasan; nilai aslinya tetap tersimpan.
- **Poligon tertutup, terikat, dan terbuka:** Bowditch, Bowditch dengan koreksi sudut berbobot, atau Transit. Elevasi ikut diratakan.
- **Kontrol 4 BM** (BM1 → BM2 … BM3 → BM4) dan **poligon pergi–pulang** ke BM awal. Jarak dan beda tinggi antar-BM dicocokkan dengan koordinatnya; ukuran pergi dan pulang dibandingkan per titik. Saat pulang, alat harus didirikan dan dibidik ulang; tanpa itu hasilnya tidak dianggap terkontrol.
- **Least square 3D,** termasuk alat bebas / resection ke prisma dinding untuk underground, azimut gyro, dan pencarian ukuran yang salah.
- **Waterpass** menurut jarak atau jumlah slag.
- **Kalibrasi titik:** data yang hanya berupa koordinat (Excel, CSV, TXT, STR) disesuaikan ke BM yang benar sebelum masuk ke MineGeo. BM yang salah ditunjuk bila ada 3 BM atau lebih. Data asli tidak diubah.
- **Simulasi ketelitian** sebelum mengukur, dan **laporan** PDF, Excel, serta CSV: formulir hitungan, circular error, elips galat, dan status tiap titik.
- **Format Excel bisa diunduh** dari menu **Survey** (waterpass, poligon, kalibrasi titik) untuk alat yang tidak menyimpan data.
- **Kirim ke peta** selalu membuat layer baru dan bisa dibatalkan dengan satu Ctrl+Z.
- **Citra dan ortofoto tidak dimuat ulang terus saat di-zoom atau digeser.** Bagian yang sudah pernah tampil pada resolusi tinggi disimpan di memori, di jendela utama dan di tab *Ortho* jendela ODM.

## MineGeo 6.15.0

Semua perubahan ada di jendela Pengolah Foto Udara (ODM), kecuali yang disebut lain.

- **Ortofoto selalu tampil,** juga pada proyek *Ortofoto saja*. Sebelumnya tab *Ortho* bisa kosong bila proyek lain terakhir menampilkan DSM, atau bila ODM selesai cepat.
- **Ortofoto resolusi asli:** saat diperbesar, yang tampil adalah piksel asli berkas, bukan gambar pratinjau. Ukuran piksel berkas tertulis di pojok.
- **Ortofoto lebih tajam sesudah resolusi diubah:** bila resolusi diperhalus pada proyek yang sudah diproses, foto disiapkan ulang lebih tajam, lalu hanya tekstur dan ortofoto yang dibuat lagi. Awan titik, DSM, dan DTM tidak berubah. Pilihan baru **Sedetail foto** dan tombol **Perjelas ortofoto…**.
- **Versi utuh & versi potong** (tab *Ortho* → **✂ Potong hasil**) untuk ortofoto, DSM, DTM, dan awan titik. Hasil ODM tidak diubah; versi potong disimpan terpisah. Pilih versinya di atas gambar, saat **Masukkan ke MineGeo**, dan saat **Ekspor hasil** (utuh, terpotong, atau keduanya).
- **Selaraskan foto dulu, lalu tandai GCP,** seperti di Metashape. Sesudah GCP ditandai di 2 foto, letaknya di foto lain diperkirakan otomatis. Ketik koordinat hasil ukur, lalu klik **Optimalkan dengan GCP…**: posisi kamera dihitung ulang tanpa mengulang pencarian dan pencocokan titik foto.
- **GCP dengan koordinat perkiraan tidak dipakai ODM** sampai hasil ukurnya diketik, dan ditandai jelas di tab *Referensi*.
- **Halaman Proyek baru** bisa digulir sampai bawah. Peta dan daftar foto lebih besar dan bisa layar penuh; foto dikeluarkan dengan kotak seleksi, dan foto dari lokasi lain dikenali otomatis.
- **Jendela utama:** citra GeoTIFF yang berkasnya diproses atau dipotong ulang tampil di posisi yang benar saat proyek dibuka lagi.
- Catatan: proyek yang ortofotonya sudah dipotong di v6.14.0 dipisah otomatis menjadi dua versi saat dibuka di jendela ODM. Ortofoto yang sudah dimasukkan ke MineGeo dari proyek itu akan tampil utuh; untuk memakai versi potong, klik *Masukkan ke MineGeo* pada baris versi potong. Model 3D (OBJ) belum ikut dipotong.

## MineGeo 6.14.0

- **ODM tidak lagi gagal karena RAM penuh.** Jumlah thread dihitung ulang di setiap tahap dari RAM yang sedang bebas. Bila RAM tetap habis, tahap itu diulang otomatis dengan beban lebih ringan: lebih lama, tetapi pengolahan berlanjut. Ortofoto besar dibuat dengan cara hemat RAM (tekstur dibaca satu per satu, kanvas di disk).
- **Lanjutkan sesudah gagal** kini meneruskan data yang setengah jadi. Sebelumnya hal ini berujung pesan keliru "pertampalan foto kurang".
- **Sebab gagal jelas:** bila RAM yang kurang, pesannya menyebut RAM. RAM dan thread yang dipakai tampil selama proses.
- **Pilih proses seperti Agisoft:** penyelarasan saja, sampai awan titik, ortofoto saja, atau pilihan sendiri (awan titik, DSM, DTM, ortofoto, model 3D). Untuk proyek lama lewat tombol **Atur proses…**, termasuk mengulang mulai dari tahap tertentu.
- **Ketelitian per tahap:** penyelarasan dan awan titik masing-masing dari *Sangat rendah / Rendah* sampai *Sangat tinggi*, ditambah **Beban komputer** (Hemat / Seimbang / Penuh) dan batas thread.
- **Impor per foto:** *Tambah foto…* atau *Tambah folder…*, boleh dari beberapa folder. Pilih foto yang diproses lewat gambar kecil atau peta sebelum proyek dibuat.
- **Hapus, tambah, dan kembalikan foto** di proyek yang sudah ada (tombol atau **Del**). Foto asli di folder sumber tidak pernah disentuh.
- **Urung / Ulangi (Ctrl+Z / Ctrl+Y)** untuk semua suntingan proyek ODM: foto, GCP dan penanda, pengaturan referensi, dan awan titik.
- **Potong ortofoto** (tab *Ortho* → **✂ Potong ortofoto**): gambar persegi atau poligon, pilih *Sisakan di dalam* atau *Buang di dalam*, lalu terapkan. Ketajaman dan ukuran piksel tidak berubah. Ortofoto utuh tetap disimpan, jadi batas bisa diubah lagi atau dikembalikan utuh.
- **Urutan citra bisa diatur seperti layer** di jendela utama: tombol ▲ ▼, seret baris, Alt+↑/↓, atau klik kanan → *Pindah ke paling atas / bawah*. Paling atas di daftar sekarang selalu paling atas di peta, tata letak, dan mosaik. Citra yang baru dimuat muncul di paling atas daftar.
- **STR & DTM biner Surpac** terbaca benar; susunan yang belum dikenal ditolak dengan pesan jelas, tidak lagi tampil kotak-kotak.

## MineGeo 6.13.0

- **Filter awan titik otomatis (seperti RiSCAN PRO), di jendela Pengolah Foto Udara (ODM).** *✂ Sunting awan titik* → tab **Otomatis** → **Analisa otomatis**: setiap titik diberi kelas — **Tanah** (termasuk bench, stockpile, tanggul), **Alat & bangunan**, **Vegetasi**, **Di bawah permukaan**, **Jauh / melayang**, atau **Belum pasti**. Preset *Tambang / bench terjal*, *Landai*, *Vegetasi rapat*; batasnya bisa diatur. Tidak ada titik yang dihapus sebelum Anda memilihnya.
- **Buka awan titik dari luar:** tombol **Buka awan titik…** untuk LAS / LAZ dari pemindai laser, drone lain, atau perangkat lunak lain. Berkas asli tidak diubah. Hasilnya bisa dibuat **DSM / DTM**, diekspor (LAZ, LAS, STR, GeoTIFF, …), dan dimasukkan ke MineGeo.
- **Klik satu objek** (tab **Pilih** → *Objek*): seluruh titik alat / pohon itu terpilih. Persegi dan laso tetap ada.
- **Filter manual:** warna, kehijauan, ketinggian, tinggi di atas tanah, bidang dari 3 titik, intensitas / reflectance, dan penipisan (oktree, terendah / tertinggi per sel).
- **Daftar kelas:** tampilkan / sembunyikan, jumlah titik, pilih satu kelas dengan sekali klik, ubah kelas, dan pewarnaan titik (asli, kelas, ketinggian, tinggi di atas tanah, intensitas).
- Awan titik asli selalu dicadangkan; **Kembalikan asli** kapan saja.
- Catatan: komponen ODM harus terpasang. Data sangat jarang (di bawah ±6 titik/m²) membuat alat sering masuk *Belum pasti*. Data RIEGL diekspor dulu ke LAS / LAZ.

## MineGeo 6.12.1

Versi perbaikan (hasil pemeriksaan menyeluruh). Tidak ada fitur yang diubah atau dihapus.

- **ODM lebih teliti dengan drone RTK:**
  - Ketelitian RTK foto dari drone selain DJI (mis. Autel) sekarang dibaca dan diteruskan ke ODM. Sebelumnya ODM menganggapnya GPS biasa.
  - Pengaturan Referensi tidak lagi membuang ketelitian RTK foto bila kolom ketelitian dikosongkan (termasuk DJI). Ketelitian yang terbaca ditampilkan di jendela itu.
  - Bila foto RTK dan GCP dipakai bersama, MineGeo mengingatkan untuk mencentang *Posisi foto ikut perataan walau ada GCP*; koordinat foto dari berkas tanpa ketelitian juga diberi peringatan.
  - Proyek lama yang sudah selesai tidak berubah; ketelitian baru dipakai saat diproses ulang dari awal.
- **Saran saat ODM gagal** hanya diambil dari proses terakhir, jadi tidak lagi menyebut penyebab yang keliru.
- **Data lebih aman:** file disimpan secara utuh (tidak rusak bila komputer mati saat menyimpan), galat saat menyimpan atau menjalankan perintah selalu tampil, dan perubahan tabel atribut ditandai belum disimpan.
- **Layer terkunci:** memindah, menggabung, atau menempel objek tidak lagi membuat objek hilang.
- **Data besar:** identifikasi, tabel, tata letak, volume, dan DXF gabungan tidak lagi gagal pada ratusan ribu titik.
- **Citra & foto:** *Batal* saat memuat citra benar-benar membatalkan; overlay foto benar di zona UTM selatan.
- **Tampilan:** dialog dan panel tidak keluar dari layar kecil, tautan terbaca di tema gelap, teks bahasa Inggris dilengkapi, jendela yang macet bisa ditutup.
- **Pembaruan:** unduhan yang macet diputus dan bisa dicoba lagi, tidak menggantung.
- **Proyek ODM** yang foldernya dipindah tetap bisa diproses.

## MineGeo 6.12.0

- **Sunting awan titik di Pengolah Foto Udara (ODM), seperti seleksi awan titik Agisoft Metashape.** Tab **Model** → *✂ Sunting awan titik*:
  - Pilih titik dengan **persegi** atau **laso** (seret kiri). **Shift** = tambah ke pilihan, **Ctrl** = kurangi; seret kanan = putar, roda = zoom. Tombol **Atas / Depan / Samping** memudahkan memilih noise yang melayang di atas tanah. Titik terpilih tampil merah.
  - **Hapus terpilih** (tombol Del), **Potong ke pilihan** (hapus semua di luar pilihan), **Batal pilih** (Esc), **Urungkan** (Ctrl+Z). Daftar suntingan tersimpan di proyek.
  - **Terapkan ke awan titik:** titik yang sama dihapus dari awan titik LAZ ODM (semua titik, bukan hanya yang tampil); awan titik asli disimpan sebagai cadangan. **Bangun ulang DSM/DTM:** ODM mengulang mulai tahap DEM memakai awan titik yang sudah bersih, jadi noise hilang dari DSM, DTM dan ortofoto. **Kembalikan asli** kapan saja.
  - Catatan: *Proses ulang dari awal* membuat awan titik baru — suntingan perlu diterapkan lagi (aplikasi mengingatkan).
- **Awan titik ke MineGeo sebagai titik STR.** Baris *Awan titik (LAZ)* di kartu Hasil → **Masukkan ke MineGeo…**: jarak grid (semua titik, 0,25 – 10 m), titik per sel (terendah / tertinggi / rata-rata / terdekat ke pusat sel), kelas (semua / tanah / selain tanah); nomor string = kelas LAS. Masuk sebagai layer titik baru (bisa di-undo).
- **Ekspor awan titik sebagai Surpac STR** (*Ekspor hasil…* → Awan titik → *Surpac STR titik*), dengan pengaturan penipisan yang sama.
- **Kartu identifikasi titik ditata ulang:** ringkas dan tidak meluber — ketinggian titik (sistem tinggi), Z DSM / DTM / tinggi objek, koordinat (E, N, lintang, bujur) dan sistem tinggi (h, N, H).

## MineGeo 6.11.0

- **Penanda GCP seperti Agisoft Metashape** (tab Foto di ruang kerja ODM):
  - **Bendera penanda bisa diseret** untuk membetulkan posisinya di foto (ketelitian 0,01 piksel). Koordinat GCP yang diketik di tab Referensi tetap — aplikasi tidak pernah mengubahnya.
  - **Lingkaran perkiraan bisa diseret** ke tengah tanda GCP → langsung menjadi penanda (seperti bendera biru Metashape). Biru = perkiraan dari hasil penyelarasan foto; **ungu = perkiraan dari EXIF / XMP sebelum diproses** (posisi GPS, tinggi absolut, arah & kemiringan gimbal DJI, fokus 35 mm), jadi GCP bisa ditandai sebelum pengolahan pertama.
  - **Klik kanan di foto:** pasang penanda GCP mana pun di titik itu, hapus penanda, jadikan GCP aktif, atau **GCP baru di sini** (koordinat awal dari perpotongan sinar foto dengan DSM; ketik koordinat ukurnya di tab Referensi).
  - **Galat penanda seperti panel Reference Metashape:** posisi penanda dihitung dari penandaan di foto selaras (triangulasi + galat reproyeksi minimum) lalu dibandingkan dengan koordinat GCP → kolom *Galat X / Y / Z (m)*, *Galat (m)*, *Galat (px)* dan RMSE titik kontrol / titik cek. GCP tanpa centang = titik cek (tidak dipakai ODM, galat tetap dihitung).
- **Koordinat & tinggi foto:** tabel kamera bisa menampilkan posisi dalam **UTM (E / N)**, lintang / bujur, atau CRS hasil; kolom **h (elipsoid), N (geoid), H (ortometrik)** dan **tinggi kamera di atas DSM** (permukaan ortofoto) beserta Z DSM di bawah kamera.
- **Identifikasi koordinat & ketinggian untuk pengecekan cepat:**
  - Tab **Ortho**: klik peta → E, N, lintang / bujur, **Z DSM, Z DTM, DSM − DTM** (dibaca dari resolusi penuh), plus h / H / N dan koordinat CRS hasil bila pengaturan referensi aktif. Kursor juga menampilkan Z DSM / DTM.
  - Tab **Model (3D)**: pilihan **Permukaan DSM / DTM** (bertekstur ortofoto atau warna ketinggian) yang bisa diputar; klik permukaan atau awan titik → koordinat dan ketinggian titik itu.
- **Tab Ortho bisa diputar:** tombol ⟲ / ⟳ (15°), *Utara ↑*, atau klik kanan + seret; panah utara selalu tampil.
- **Skala tidak lagi menutupi koordinat kursor:** skala & rentang Z pindah ke kanan-bawah.

## MineGeo 6.10.1

- **Pembaruan in-app terpasang di folder yang benar.** Bila MineGeo dipasang di folder selain bawaan (mis. `D:\Aplikasi\MineGeo`) atau dijalankan dari salinan sisa pembaruan gagal versi lama (`C:\Program`), installer dulu mengabaikan folder tujuan dan memasang ke `AppData\Local\Programs\MineGeo`, lalu pembaruan dibatalkan dengan pesan "versi terpasang (…) bukan …". Sekarang pembaruan selalu terpasang di folder tempat MineGeo berjalan — juga saat memperbarui dari versi lama.
- Semua fitur 6.10.0 (pengaturan referensi CRS & geoid ODM, ekspor hasil ke folder pilihan, installer lebih andal) ikut di versi ini.

## MineGeo 6.10.0

- **Pengaturan referensi di Pengolah Foto Udara (ODM), seperti *Reference Settings* di Agisoft Metashape.** Tab Referensi → *⚙ Pengaturan referensi…*:
  - **Foto (kamera):** sumber posisi dari EXIF (WGS 84) atau berkas CSV / TXT hasil PPK / RTK dalam sistem koordinat apa pun; **jenis tinggi foto** (elipsoid / MSL-EGM96 — umumnya drone tanpa RTK / ortometrik); ketelitian posisi; pilihan *posisi foto ikut perataan walau ada GCP* (drone RTK / PPK).
  - **GCP / BM:** sistem koordinat GCP (WGS84 UTM, SRGI2013 / DGN95 UTM, TM-3, ID74, EPSG, proj4 / WKT / berkas `.prj`) dan jenis tinggi — **tinggi ortometrik BM / waterpass bisa langsung dipakai**. Kolom *Z lain* untuk BM yang punya tinggi GNSS (h) dan tinggi BM (H).
  - **Sistem tinggi & geoid:** hasil **ortometrik (H = h − N)** atau elipsoid. Geoid bawaan EGM2008 Indonesia dan EGM96 global; **impor geoid dari berkas apa pun** — GTX, NGS BIN / ASCII, Surfer GRD (DSAA / DSBB / DSRB), ESRI ASC, ISG (mis. INAGEOID2020), NGA GRD, XYZ / CSV, GeoTIFF — dengan pratinjau nilai N di proyek. **Koreksi geoid lokal dari BM** (konstan atau bidang miring) bila BM punya dua tinggi.
  - **Sistem koordinat hasil:** WGS84 UTM, SRGI2013 / DGN95 UTM, **DGN95 TM-3** (46.2 – 54.1), ID74 UTM, atau CRS kustom (proj4 / WKT / `.prj`).
- **Cara kerjanya:** ODM selalu mengolah dalam WGS84 UTM. Sebelum ODM berjalan MineGeo mengubah semua koordinat foto dan GCP ke WGS84 UTM dengan tinggi sistem yang dipilih (`geo.txt` dan `gcp_list.txt`), sehingga model 3D langsung terbentuk dalam tinggi ortometrik. Sesudah ODM selesai, ortofoto, DSM, DTM dan awan titik **diproyeksikan ulang otomatis** ke CRS hasil dengan GDAL / PDAL bawaan ODM (folder `minegeo-crs`); berkas asli ODM tetap ada.
- **Ekspor hasil ke folder pilihan** (seperti *File → Export* di Metashape), selain *Masukkan ke MineGeo*. Kartu Hasil → **Ekspor hasil…**: pilih folder tujuan, awalan nama berkas, hasil yang diekspor dan formatnya:
  - Ortofoto: GeoTIFF, JPEG + world file (`.jgw` + `.prj`), Google Earth (`.kmz`).
  - DSM / DTM: GeoTIFF, ESRI ASCII Grid (`.asc`), titik XYZ / CSV — dengan jarak titik yang bisa diatur (mis. 1 m untuk Surpac / CAD).
  - Awan titik: LAZ, LAS, teks XYZ RGB / CSV. Laporan kualitas (PDF) dan model 3D OBJ + tekstur.
  - Sumber: hasil dalam CRS hasil / tinggi ortometrik, atau hasil asli ODM (WGS84 UTM). Pilihan world file `.tfw` + `.prj` untuk GeoTIFF, dan berkas info (sistem koordinat, sistem tinggi, geoid) untuk penerima data. Berkas yang sudah ada tidak ditimpa tanpa konfirmasi.
- **Hasil yang sudah ada tanpa proses ulang:** *Koreksi sekarang* mengubah tinggi DSM / DTM elipsoid ↔ ortometrik, *Proyeksikan ulang* mengubah CRS-nya.
- Tabel Referensi menampilkan h (elipsoid), N (geoid), H (ortometrik) dan nilai yang dikirim ke ODM untuk setiap foto dan GCP; peringatan bila jenis tinggi foto tampak keliru (dibanding ketinggian relatif DJI) atau proyek di luar cakupan geoid.
- Catatan: bila ada GCP, ODM memakai GCP untuk georeferensi dan **mengabaikan GPS foto** saat perataan — kecuali opsi *posisi foto ikut perataan* dinyalakan (hanya untuk drone RTK / PPK). BM hanya bisa dipakai sebagai GCP bila tandanya terlihat jelas di foto (pasang premark di atas BM sebelum terbang).
- **Installer lebih andal:** pemasangan baru per pengguna kadang langsung berhenti tanpa pesan (crash di `System.dll`, acak per komputer) karena installer membaca folder *Programs* melewati batas memori. Sudah diperbaiki; pembaruan in-app dari versi lama tidak terkena masalah ini.

## MineGeo 6.9.2

- **Ruang kerja proyek di Pengolah Foto Udara (ODM), tampilan seperti Agisoft Metashape.** Pilih proyek → layar terbagi seperti Metashape:
  - **Kiri — Ruang kerja proyek:** Kamera (aktif / selaras / buram), Penanda (GCP), Titik ikat, Awan titik rapat, DSM, DTM, Ortofoto, Laporan — masing-masing dengan status *menunggu / sedang dibuat / ada*, plus tombol *Masukkan ke MineGeo*.
  - **Tengah — tab Model / Ortho / Foto:** *Model* = tampilan 3D posisi & arah kamera (persegi biru = foto selaras, abu-abu = belum / tidak selaras, oranye = terpilih), jalur terbang, titik ikat dan awan titik rapat berwarna; *Ortho* = ortofoto / DSM / DTM dengan posisi foto dan GCP di atasnya; *Foto* = foto ukuran penuh (zoom, geser, ← / → pindah foto).
  - **Bawah — tab Foto / Referensi / Konsol:** thumbnail semua foto dengan nilai kualitas (0–1, < 0,5 = buram), titik status (selaras / tidak selaras / sedang dicocokkan), saringan & urutan, *Pilih foto buram*, *Nonaktifkan / Aktifkan*; tabel kamera dengan galat posisi terhadap GPS (RMSE); tabel GCP; log ODM.
- **Hasil terlihat selama proses berjalan, bukan hanya progres:** setelah tahap penyelarasan foto (OpenSfM) posisi kamera hasil hitungan dan titik ikat langsung tampil; lalu awan titik rapat, DSM, DTM dan ortofoto muncul begitu berkasnya ditulis ODM.
- **Evaluasi foto sebelum diproses:** foto buram / terlalu gelap / terlalu terang / tanpa GPS ditandai otomatis; foto yang dinonaktifkan dipindah ke folder `images-nonaktif` dan tidak ikut diproses (minimal 3 foto aktif).
- **Pemasangan GCP seperti Metashape:** impor koordinat GCP (CSV / TXT dari alat ukur: nama, X, Y, Z — juga urutan P,N,E,Z, pemisah `;` dan koma desimal) atau `gcp_list.txt`; pilih GCP → foto yang kemungkinan memuatnya dibuka satu per satu → klik di tengah tanda GCP. Setelah foto diselaraskan, **perkiraan posisi GCP tampil sebagai lingkaran biru** di setiap foto. Pemeriksaan sebelum diproses (sistem koordinat, ≥ 3 foto per GCP, ≥ 3 GCP). `gcp_list.txt` ditulis otomatis dan dipakai ODM (`--gcp`).
- Perubahan foto / GCP sesudah diproses ditandai, dengan tombol **Proses ulang dengan perubahan**.
- **Pembaruan aplikasi tetap aman:** rilis dan feed pembaruan sekarang hanya diterbitkan bila uji pembaruan sungguhan di Windows (per pengguna, per mesin di `C:\Program Files`, ruang disk, rollback) lulus.

## MineGeo 6.9.1

- **Perbaikan pembaruan in-app untuk MineGeo yang terpasang di "C:\Program Files\MineGeo"** (galat *"MineGeo.exe tidak ditemukan setelah pemasangan - versi lama dipulihkan"*). Penyebabnya: installer bawaan memotong folder tujuan di spasi pertama, sehingga pembaruan dipasang ke `C:\Program` dan bukan ke `C:\Program Files\MineGeo`; updater lalu memulihkan versi lama. Sekarang installer membaca folder tujuan utuh. Perbaikan ini ada di installer baru, jadi pembaruan dari versi lama (6.7.0 – 6.9.0) langsung ke 6.9.1 ikut berhasil.
  - Pertanyaan Windows *"Izinkan aplikasi ini (Windows PowerShell) membuat perubahan?"* setelah unduhan selesai adalah izin administrator yang memang diperlukan untuk memasang ke Program Files — pilih **Ya**.
  - Sisa folder `C:\Program` dari percobaan pembaruan yang gagal (berisi berkas MineGeo) boleh dihapus.

## MineGeo 6.9.0

- **Pengolah foto udara (ODM) di jendela terpisah.** Menu GIS & Citra → *Pengolah foto udara (ODM)* atau perintah `ODM`. Foto drone (JPG dengan GPS) diolah dengan OpenDroneMap menjadi ortofoto, DSM (permukaan), DTM (tanah), awan titik (LAZ) dan laporan kualitas (PDF).
  - Komponen ODM 3.6.2 dipasang sekali dari dalam aplikasi: diunduh dari rilis resmi OpenDroneMap, diperiksa SHA-256, dipasang senyap untuk pengguna ini (tanpa hak admin) di folder terpisah dari MineGeo — pembaruan MineGeo tidak menyentuhnya. Butuh ±3,5 GB disk.
  - Proyek baru: pilih folder foto (ringkasan jumlah foto, GPS, ketinggian, luas cakupan, zona UTM, peta sebaran), folder hasil, preset Cepat / Standar / Tinggi, DSM/DTM, resolusi, thread CPU, GCP opsional; perkiraan RAM & disk dengan peringatan.
  - Progres per tahap, log ODM, saran perbaikan bila gagal (RAM / disk habis, foto tidak bertampalan, GCP, akses berkas), **Hentikan** dan **Lanjutkan dari tahap terakhir**.
  - Hasil **dimasukkan ke jendela utama** dengan satu klik: ortofoto sebagai citra bergeoreferensi, DSM / DTM sebagai DTM (jarak grid bisa dipilih, bisa di-undo). Peringatan bila sistem koordinat hasil berbeda dengan proyek.
- **Tidak saling mengganggu.** ODM berjalan sebagai proses sistem terpisah dengan prioritas di bawah normal:
  - MineGeo tetap lancar dipakai selama pengolahan.
  - Jendela Pengolah Foto Udara crash → dibuka ulang otomatis, ODM dan jendela utama tidak terpengaruh.
  - Jendela utama MineGeo crash → ditawarkan muat ulang, ODM tetap berjalan.
  - MineGeo ditutup saat ODM berjalan → ditanya: *biarkan berjalan di latar belakang* (ODM selesai sendiri, hasilnya tampil saat dibuka lagi) atau *hentikan pengolahan*.
  - MineGeo mati mendadak → ODM tetap berjalan dan dipantau lagi saat MineGeo dibuka.
  - ODM gagal / dihentikan paksa / PC mati → status *Gagal* / *Terputus* dengan tombol Lanjutkan; tahap yang sudah selesai tidak diulang.
  - ODM berhenti dengan galat hanya di tahap laporan PDF (sesudah ortofoto, DSM/DTM dan awan titik selesai ditulis) → status *Selesai* dengan peringatan, hasil tetap bisa dipakai.

## MineGeo 6.8.2

- **Perbaikan pembaruan in-app: "cadangan registry gagal (): Invalid key name".** Bila Windows tidak punya entri uninstall MineGeo untuk folder yang sedang dipakai (mis. setelah pasang ulang / pindah folder), updater dulu membatalkan pembaruan. Sekarang updater mencatat peringatan dan tetap memasang; installer menulis entri uninstall baru untuk folder itu. Bila pembaruan gagal dan dipulihkan, registry dikembalikan seperti semula.
- Folder dibandingkan dalam bentuk lengkap (tidak gagal karena penulisan path yang berbeda), dan cadangan registry yang gagal tidak lagi membatalkan pembaruan.
- **Pasang Manual** membuka wizard installer langsung di folder MineGeo yang sedang dipakai, sehingga tidak terpasang dua kali.

## MineGeo 6.8.1

- **Pembaruan in-app lebih andal.** Perbaikan untuk galat *"MineGeo.exe tidak ditemukan setelah pemasangan — versi lama dipulihkan"*. Penyebabnya: installer bawaan menyalin berkas lewat folder TEMP, dan bila penyalinan terganggu (berkas sedang dipindai antivirus, disk TEMP penuh) installer tetap melapor berhasil walau MineGeo.exe tidak terpasang.
  - Installer kini memeriksa berkas inti setelah memasang dan, bila ada yang hilang, mengekstrak ulang langsung ke folder program (sampai 6 kali, dengan jeda) sebelum menyatakan selesai. Perbaikan ini ikut berlaku saat memperbarui dari versi lama (6.7.0 / 6.8.0).
  - Updater memasang ulang otomatis (sampai 3 kali) sebelum memulihkan versi lama.
  - Ruang disk diperiksa per drive (folder program, TEMP, folder updater) sebelum MineGeo ditutup; sisa cadangan dari percobaan yang gagal dibersihkan dulu.
  - Log lebih lengkap untuk kasus gagal: berkas yang hilang, ruang disk, catatan installer, deteksi Windows Defender.

## MineGeo 6.8.0

- **Toolbar bisa diatur sendiri.** Menu Tampilan → *Atur tampilan — toolbar & panel*, perintah `CUI`, atau klik kanan toolbar → *Atur toolbar (seret & lepas)*. Saat jendela Atur tampilan terbuka: seret tombol untuk mengubah urutan atau memindahnya ke kelompok lain, seret ⋮⋮ di depan kelompok untuk memindah kelompok, klik tombol untuk memilihnya (geser, pindah kelompok, buang dari toolbar). Tool tidak ada yang hilang: tombol yang dibuang tetap ada di menu dan bisa dikembalikan.
- **Kelompok sendiri (mis. Favorit).** Buat kelompok baru lalu seret perintah dari daftar ±250 perintah menu (dengan pencarian) atau klik ＋. Bisa ditambah pemisah, diganti nama dan dihapus.
- **Posisi toolbar: atas, kiri, kanan, bawah atau melayang.** Seret kelompok ke tepi kiri / kanan / bawah, atau lepas di area gambar untuk toolbar melayang (bisa digeser, tegak / mendatar, ditempel kembali ke tepi).
- **Rapi di layar kecil.** Opsi *Toolbar satu baris*: tombol yang tidak muat masuk ke tombol » (di laptop 1366 px toolbar dari 3 baris / 115 px menjadi 1 baris / 44 px, area gambar +71 px). Ukuran ikon kecil / sedang / besar, pilihan ikon + tulisan.
- **Panel bisa dipindah.** Seret judul panel Layer, Permukaan (DTM), Citra atau Properti untuk mengubah urutan atau memindahnya ke sisi kiri / kanan (juga lewat tab *Panel*). Sembunyi otomatis, tutup / tampilkan lagi, ciutkan dan ubah ukuran tetap seperti biasa.
- **Ruang kerja.** Simpan susunan toolbar + panel dengan nama (mis. Survey, Desain, Layout cetak), pakai kembali kapan saja, ekspor / impor ke file .json untuk PC lain. Bawaan: *Bawaan* dan *Ringkas (laptop)*. Perintah `WS`.
- **Kunci tata letak** (`TBLOCK`, atau tab Opsi): tombol dan panel tidak bisa tergeser tanpa sengaja.
- Semua pengaturan disimpan di komputer ini (tidak masuk file proyek). Tampilan saat pertama dibuka sama seperti versi sebelumnya.

## MineGeo 6.7.0

- **Perbaikan DTM akhir (topo + desain jalan): garis situasi tidak lagi hilang.** Dulu hanya titik topo yang diambil lalu ditriangulasi ulang bersama desain, sehingga garis situasi (kontur, crest / toe tambang lama, jalan lama, breakline) terbaca sebagai titik lepas dan permukaan di luar desain bergeser (pada uji jenjang tambang lama sampai ±1,7 m). Sekarang seperti "paste surface": segitiga topo asli di luar desain dipakai apa adanya, segitiga desain dipakai persis, dan hanya celah di antaranya yang ditriangulasi — garis situasi yang terpotong desain dipertahankan sampai tepat di daylight (Z tanah asli). Tanpa galat breakline, tanpa segitiga tumpang-tindih atau lubang.
- **Desain jalan: stasiun penampang ala Civil 3D.** Selain stasiun interval, penampang kini dibuat juga di awal / akhir tikungan (PC / PT), awal / akhir lengkung vertikal (PVC / PVT), puncak & lembah profil, dan tepat di peralihan galian ↔ timbunan. Stasiun ini diberi tanda di laporan penampang.
- **Navigasi penampang yang lebih mudah.** Tombol pertama / sebelumnya / berikutnya / terakhir, ketik Sta lalu Enter, PageUp / PageDown, pilihan *Lompat ke* (semua, bermasalah, lengkung vertikal, tikungan, peralihan galian-timbunan), dan **Daftar masalah** yang bisa diklik untuk melompat ke penampang terparah (lereng tidak bertemu tanah, dinding penahan, lereng tanpa berm, zona tidak sesuai).
- **Lereng bersyarat kedalaman** (seperti Conditional Cut/Fill Civil 3D): galian dangkal ≤ x m atau timbunan rendah ≤ y m memakai satu sudut lereng tanpa jenjang (mis. timbunan 4 : 1 yang landai dan aman).
- **DTM batuan.** Pilih permukaan atas batuan: di bawahnya lereng galian memakai sudut muka batuan (baris jenjang sendiri), dengan berm di batas batuan–tanah. Volume galian batuan dan galian tanah dilaporkan terpisah; garis batuan tampil di penampang.
- **Lapisan perkerasan (jalan terbatu).** Tabel lapisan (nama, tebal padat, faktor lepas): galian / timbunan badan jalan dihitung sampai dasar perkerasan, volume tiap lapisan (padat & lepas) dilaporkan, dan string SUBGRADE (tepi kiri, as, tepi kanan) dibuat saat Terapkan.
- **Edit citra / raster** (menu GIS & Citra, perintah `RASTER`, tombol di daftar citra): potong dengan kotak di layar, poligon terpilih (bisa dibalik: hapus bagian dalam), tampilan layar atau koordinat X / Y; atur kecerahan, kontras, gamma, saturasi, hitam-putih, negatif; jadikan warna transparan (mis. bingkai hitam nodata, hanya yang tersambung ke tepi); ubah ukuran piksel dan luruskan citra yang diputar ke utara; **gabung beberapa citra menjadi satu mosaik**. Pratinjau langsung. Hasil disimpan sebagai GeoTIFF, PNG atau JPEG dengan world file dan .prj, lalu langsung masuk daftar citra.
- **Laporan grade jalan** (panel Desain jalan → *Laporan grade…*, perintah `GRADEJALAN`): panjang per kelas grade terhadap batas perusahaan & regulasi, grade maks / rata-rata, naik / turun, tanjakan menerus terpanjang, sebaran grade, ruas tangen & lengkung, PVI & lengkung vertikal, tabel per interval; ekspor CSV / PDF.
- **Tampilkan di Layout** dari laporan grade: grafik profil memanjang berwarna per kelas grade (dengan tanah asli, PVI, label grade dan pita grade), tabel ruas dan ringkasan, di tata letak baru A3 atau yang sudah ada.
- **Teks proporsional di tata letak.** Item grafik grade, label, tabel, legenda dan skala punya pilihan *Teks proporsional*: perbesar / perkecil kotak, tulisan ikut membesar / mengecil. Ukuran dasar huruf (pt) tetap diatur di properti item; tombol *Jadikan ukuran sekarang acuan* mengunci skala ×1.

## MineGeo 6.6.0

- **Profil jalan tidak lagi bergelombang.** Setiap lengkung vertikal kini wajib sepanjang K × perubahan grade (jarak pandang henti), seperti batasan K minimum di Softree / Civil 3D. PVI yang terlalu rapat digabung di perpotongan tangennya — dulu lengkung dipendekkan agar muat sehingga profil naik-turun pendek. Berlaku di semua mode profil (bisa dimatikan: *Lengkung vertikal wajib memenuhi K*).
- **Profil baru: Utamakan tanah asli — timbunan hanya dari galian jalan.**
  - Full bench: di lereng samping lebih curam dari batas (default 55 %), tepi luar jalan (termasuk kaki tanggul) di sisi turun harus di tanah asli, bukan timbunan.
  - Timbunan lebih mahal dari galian, dan hanya boleh diambil dari galian jalan terdekat (≤ jarak angkut maks, default 250 m). Bagian timbunan yang tidak punya sumber galian diturunkan ke tanah asli dan dioptimasi ulang.
  - Laporan earthwork memuat **tabel alokasi**: setiap bagian timbunan, dari galian sta berapa, volume, jarak rata-rata, dan timbunan yang tetap tanpa sumber.
- **Geser ke arah bukit di tebing curam** (Alinemen, maks m). Di tempat tepi jalan masih di atas tanah pada lereng curam, as jalan digeser masuk ke bukit sampai tepi luarnya di tanah asli. Geseran dihaluskan, alinemen dirapikan ulang dengan jari-jari minimum, ujung tetap, lalu profil dihitung ulang.
- **Tanggul pengaman trapesium**: tinggi, lebar atas, lebar bawah atau kemiringan sisi (nilai turunannya ditampilkan). Lebar atas 0 = tanggul segitiga seperti sebelumnya. Puncak luar tanggul dibuat sebagai string tersendiri.
- **Rute otomatis** kini memakai sudut lereng dari templat panel (bukan 60° / 37° tetap), profil *Utamakan tanah asli* dan lengkung K, dan menawarkan *Geser ke arah bukit*.

## MineGeo 6.5.9

- **Tampilan bahasa Inggris dirapikan lagi.** Seluruh perintah, menu dan dialog diperiksa otomatis dalam bahasa Inggris, dan teks Indonesia yang masih tersisa kini diterjemahkan:
  - petunjuk pilih objek pada Pindah, Salin, Putar, Skala, Cermin, Offset, Sembunyikan, Klip dan Ubah titik ("klik objek atau seret kotak, lalu Enter / klik kanan");
  - pesan galat dengan rincian (mis. "Gagal membuat boundary: …", "Gagal membuka: …", "Pratinjau: …") — awalan dan rinciannya kini sama-sama diterjemahkan;
  - pesan & dialog Solid (solid dibuat, belah solid, solid satu bagian), petunjuk Penampang dari garis, pilih nomor string / deskripsi ("Ada: …"), simpan & ekspor, overlay GIS, pratinjau plot (lanskap / potret), tingkat penghalusan kontur dan beberapa kata dalam teks bantuan.
  - Nama solid hasil buatan (mis. "P1 di atas P2", "elevasi 100", "bagian 2") kini dibuat dalam bahasa yang sedang dipakai, tidak lagi campur.
- Perbaikan: tooltip tombol label No. / Desk / Z di toolbar tidak lagi memanjang terus setiap kali pilihan berubah (bahasa Inggris).

## MineGeo 6.5.8

- **Garis jenjang menyerong terhadap jalan: pengaruh ke kestabilan & pilihan garis sejajar jalan.**
  - Dengan *Elevasi tetap* (jenjang datar), garis jenjang mengikuti kontur: berkelok bila jalan naik-turun, menyerong bila jalan menanjak.
  - Panel Desain jalan kini mengukur serong garis crest / toe terhadap jalan dan menampilkan akibatnya: di tempat garis menyerong, muka lereng sebenarnya lebih curam dan berm lebih sempit (mis. serong 20°: timbunan 34° → ±35,7°, berm 3 m → ±2,8 m). Bila timbunan jadi melewati φ, ditandai tidak stabil.
  - Tinjauan desain ikut memuat temuan ini.
  - Tombol **Pakai Ikut elevasi jalan — garis sejajar jalan**: garis crest / toe sejajar jalan dengan jarak tetap, sudut muka & berm persis sesuai parameter; berm ikut kelandaian jalan. Parameter Anda tidak diubah tanpa menekan tombol ini.
- **Perbaikan tampilan bahasa Inggris.** Teks yang masih campur Indonesia–Inggris dirapikan: ringkasan & laporan desain jalan, temuan analisa earthwork, daftar DTM (jumlah segitiga, status simpan), menu klik kanan layer / DTM, label string, pesan panel, Data Studio, pesan Software Update Center dan pembaca DWG.

## MineGeo 6.5.7

- **Desain jalan otomatis: garis lereng lebih rapi dan spike DTM jauh berkurang.**
  - Garis daylight tidak lagi memotong tepi jalan atau kaki tanggul.
  - Garis crest / toe berakhir tepat di daylight (titik bersama), tidak ada lagi ujung yang menggantung.
  - Berm yang berhenti di tengah lereng ditutup garis penutup.
  - Breakline yang bersilangan di DTM desain jauh berkurang, sehingga lonjakan (spike) di DTM desain dan DTM akhir berkurang.
  - Bila memakai **jenjang elevasi tetap** pada jalan menanjak, panel menampilkan peringatan: garis jenjang datar pasti menyerong terhadap jalan. Untuk jalan di lereng bukit pilih **Ikut elevasi jalan** agar garis jenjang sejajar jalan.
- **Jenjang elevasi tetap (berm datar) yang rapi pada jalan menanjak.**
  - Berm pertama meruncing: mulai dari lebar 0 tepat di titik tepi jalan memotong elevasi jenjang, lalu melebar halus sampai lebar penuh. Tidak ada lagi berm yang muncul mendadak atau garis yang patah.
  - Garis jenjang dengan elevasi sama dari dua ruas jalan yang berdekatan (sisi dalam tikungan, serpentin) disambung menjadi satu garis kontur yang halus.
  - Pengaturan baru *Peralihan berm — tinggi (m)*; kosong = ½ interval, 0 = cara lama.
- **Jenjang elevasi tetap di tikungan: tanpa kait, ujung lancip dan spike.** Garis jenjang datar kini diambil sebagai kontur dari satu permukaan desain gabungan (galian = permukaan terendah, timbunan = tertinggi dari semua penampang). Di sisi dalam tikungan, jenjang berelevasi sama dari arah datang dan arah pergi bertemu sendiri dan membelok halus, tidak lagi dipotong garis bagi lalu disambung paksa. Garis jenjang tidak bisa saling memotong, dan daylight ikut menyesuaikan. Di ruas lurus hasilnya sama dengan sebelumnya.
- **Semua ujung garis crest & toe tersambung, DTM desain tanpa galat breakline** (semua mode jenjang). Setelah garis dibuat, MineGeo memeriksa setiap ujung crest / toe: ujung yang hampir menyentuh ditempelkan, ujung berm yang berhenti di tengah lereng ditutup garis penutup ke pasangannya, ujung lain diperpanjang sampai daylight, dan potongan kecil yang melayang dibuang. Garis yang bersilangan (crest × toe, jenjang × tepi jalan, daylight × jenjang, tepi tanggul di peralihan galian-timbunan) dirapikan, dan daylight yang berjalan berimpit garis jenjang ditempelkan ke garis itu sehingga tidak ada segitiga tegak (spike). Pada proyek uji 5 km: galat DTM 64 → 0 (elevasi tetap) dan 28 → 0 (ikut jalan), ujung menggantung 116 → 0–1.
- **Profil jalan bisa dihaluskan** (*Profil memanjang → Haluskan naik-turun — panjang (m)*). Naik-turun pendek pada profil dihapus; ujung jalan tetap dan grade tidak melebihi batas. Dengan profil halus, jenjang elevasi tetap di jalan lurus ikut lurus dan sejajar jalan. Bila profil naik-turun dalam jarak pendek, panel desain jalan memberi tahu dan menyediakan tombol *Haluskan profil 150 m*. Bawaan 0 (tidak dihaluskan), jadi desain lama tidak berubah sendiri.
- **Deskripsi titik dengan ekspresi.** Di *Ubah titik dengan ekspresi*, pilih *Ekspresi (rumus)*, atau tulis templat `{…}` di teks Ganti / Awalan / Akhiran, mis. `TOE_{pad(no,3)}` atau `STA {jarak:1}`. Ada variabel dan fungsi teks baru, dan contoh hasil deskripsi tampil di dialog.
  - **Nomor urut (increment):** variabel `no` dengan nilai *Mulai* dan *Langkah* yang bisa diatur, berlanjut antar string (urut nomor string atau urutan pilih) atau mulai ulang di tiap string. Hanya titik yang memenuhi kondisi yang diberi nomor.
  - Fungsi `incnum(d, k)` menambah angka terakhir di deskripsi: P009 → P010, BM-001 → BM-006.
- Teks bantuan alat di status bar dan panel Properti dipersingkat.
- **Buka folder file di Explorer** dari menu klik kanan layer dan DTM.
- DTM yang layer sumbernya sudah dihapus tidak lagi memunculkan pesan galat "Minimal 3 titik" setiap kali data berubah; DTM tetap dipertahankan.

- **Bahasa tampilan: Indonesia / English — seluruh aplikasi.** Pilih lewat menu Tampilan → Bahasa / Language, lewat Pengaturan, atau ketik `LANG`. Bahasa langsung berganti tanpa memulai ulang aplikasi.
  - Semua bagian sudah diterjemahkan: menu, toolbar, panel, status bar, baris perintah, semua alat, semua dialog dan pesan — termasuk desain jalan / pit / lereng, analisa earthwork, tinjauan desain, rekomendasi lereng, Offset / Expand, Solid, Hapus duplikat, penampang, tata letak peta, tabel atribut, Data Studio, jendela foto udara, overlay vektor, konversi file, style dan Software Update Center.
  - Teks yang digambar di layar (label ukur, grafik penampang, diagram mass haul) dan laporan cetak (laporan volume PDF / TXT / CSV, plot dan tata letak PDF) ikut bahasa yang dipilih.
  - Format angka dan tanggal ikut bahasa: Indonesia `1.234,5`, English `1,234.5`.
  - Nama layer, string, DTM, solid dan teks tata letak buatan Anda tidak pernah diterjemahkan. Alias perintah sama di kedua bahasa.
  - Jendela aktivasi lisensi tetap berbahasa Indonesia.
  - README tersedia juga dalam bahasa Inggris (README.en.md).

## MineGeo 6.5.6

- Nomor WhatsApp bantuan dan lisensi diganti menjadi **085706760859** (layar lisensi dan menu Tentang).

## MineGeo 6.5.5

- **Operasi boolean solid** (menu Solid → Boolean), seperti di Surpac / Vulcan / Deswik:
  - **Irisan A ∩ B**: bagian yang ada di kedua solid, mis. bijih yang tertambang oleh desain pit.
  - **Kurangi A − B**: mis. bijih dikurangi yang sudah ditambang = sisa cadangan, atau desain disposal dikurangi timbunan yang ada = sisa kapasitas.
  - **Gabung A ∪ B**: dua solid jadi satu, dan bagian yang tumpang dihitung sekali.
  - **Belah solid dengan permukaan DTM atau elevasi**: bagian di atas dan di bawah, mis. bijih di atas / di bawah topo terbaru.
- Dihitung dengan mesin **Manifold** (dipakai juga oleh OpenSCAD dan Blender). Hasilnya selalu solid tertutup rapat, dan sisi yang berimpit persis ditangani tanpa toleransi.
- Setiap hasil boolean disertai **uji volume otomatis**: V(A) + V(B) = V(A ∪ B) + V(A ∩ B). Hasil belah dicek jumlahnya sama dengan solid asal.
- **Penampang menampilkan irisan solid**: polygon berwarna beserta luas irisannya (m²), juga untuk penampang berbelok dan penampang yang mulai atau berakhir di dalam solid.

## MineGeo 6.5.4

- **Rekomendasi geometri lereng sebelum generate** (tombol **Rekomendasi lereng…** di bagian Penampang panel desain jalan):
  - pilih material galian dan timbunan dari daftar tipikal, atau isi sendiri hasil uji lab (kohesi, sudut geser dalam, berat isi);
  - atur kondisi air dan FK target (default 1,1 lereng tunggal dan 1,3 keseluruhan);
  - MineGeo menghitung sudut batter, lebar berm dan sudut keseluruhan yang ideal untuk lereng galian dan timbunan, lalu membandingkannya dengan parameter Anda beserta nilai FK masing-masing;
  - ada pilihan tinggi jenjang 5–15 m, dan peringatan bila rute saat ini melewati tanah yang terlalu curam untuk timbunan yang stabil;
  - rekomendasi hanya dipakai setelah Anda menyetujui daftar perubahannya.
- **Tinjauan desain jalan tambang** (tombol **Tinjauan desain…**, ringkasannya selalu tampil di panel). Desain diperiksa terhadap kaidah jalan tambang:
  - kelandaian maksimal 12 % (Kepmen ESDM 1827) dan batas perusahaan (default 10 %), termasuk landai curam yang terlalu panjang;
  - jari-jari tikungan dan tikungan balik sesuai kendaraan rencana;
  - lebar jalan lurus dan di tikungan, crossfall, superelevasi, dan tinggi tanggul pengaman;
  - jarak antar kaki tikungan balik, supaya lereng dan batu runtuh dari jalan atas tidak menimpa jalan bawah;
  - jarak pandang henti di tikungan yang terhalang lereng galian;
  - galian tinggi dan galian yang menembus punggungan.

  Temuan diurutkan dari yang paling penting dan ditandai di peta. Tersedia dua perbaikan, keduanya dijalankan hanya setelah Anda setuju: **Buat rute ulang sesuai rekomendasi** (rute lama tetap ada dan hasilnya dibandingkan berdampingan) dan **Pakai nilai otomatis kendaraan**.
- **Perbaikan luas pada laporan volume DTM vs DTM.** Area yang tidak berubah di antara dua survei (segitiga yang sama di kedua DTM) sebelumnya ikut dihitung ke luas cut **dan** luas fill sekaligus, sehingga luas cut + fill lebih besar dari luas total. Volume tidak terpengaruh. Kini area itu dilaporkan sendiri sebagai **luas tidak berubah (Z1 = Z2)**, dan luas cut + fill + tidak berubah = luas total.
- **Info selisih hasil dengan Surpac**: tombol baru di dialog dan jendela hasil volume yang menjelaskan kenapa luas MineGeo bisa sedikit berbeda dengan Surpac (aturan internal Surpac), plus catatan kecil di kaki laporan CSV / TXT / PDF.
- **Menu Solid baru** — semua fitur solid dikelompokkan dalam satu menu (dan kelompok toolbar *Solid*):
  - **Solid di antara 2 permukaan / 2 situasi**: topo lama vs topo baru, topo vs desain, stockpile vs dasar, atau satu DTM ke elevasi datar. Bagian "P1 di atas P2" dan "P1 di bawah P2" bisa dibuat terpisah. Volume solid sama persis dengan volume eksak, dan solid tertutup rapat.
  - **Edit segitiga**: tambah segitiga dengan klik 3 titik (lanjut berurutan di sekeliling lubang untuk menutupnya), balik arah segitiga, hapus segitiga.
  - **Periksa & perbaiki**: cek solid tertutup rapat, tandai sisi terbuka / bercabang di peta, perbaikan otomatis (titik kembar, segitiga rusak, arah normal, tutup lubang).
  - **Gabung & pisah solid**, **laporan volume** (volume, tonase, luas, per jenjang, CSV), dan **identifikasi**: klik solid untuk melihat volume, tonase, luas dan statusnya.
  - **Tampilan lebih jelas**: solid kini padat, sisi atas, samping dan bawah beda nada warna, dengan garis tepi. Tersedia juga pilihan tembus pandang (x-ray).
- **Hapus objek duplikat / titik bertumpuk** (Titik & String → Bersihkan, perintah `OVERKILL`): titik mandiri yang menumpuk di vertex string, titik kembar, string kembar dan titik dobel. Jumlahnya ditampilkan dulu sebelum dihapus, dan bisa dibatalkan dengan Ctrl+Z.
- Metode: lereng galian dicek dengan bidang runtuh lingkaran (Bishop disederhanakan) dan planar (Culmann); timbunan dengan lereng tak hingga. Lebar berm batuan minimal mengikuti Modified Ritchie (0,2 × tinggi jenjang + 4,5 m). Hasilnya perkiraan awal dan tidak menggantikan kajian geoteknik.

## MineGeo 6.5.3

**Pengguna MineGeo 6.4.0:** pembaruan otomatis dari 6.4.0 tidak bisa berjalan karena bug updater di versi itu. Unduh MineGeo-Setup-6.5.3.exe dari github.com/Darma1999/minegeo-releases/releases/latest lalu pasang di folder yang sama (proyek, pengaturan dan lisensi tetap aman). Setelah itu pembaruan berikutnya otomatis.

- **Desain jalan lebih rapi**: rute otomatis dirapikan menjadi tikungan busur yang halus (tidak lagi patah-patah), garis lereng di sisi dalam tikungan tajam dan di antara kaki serpentin tidak lagi saling silang, superelevasi dan pelebaran berubah mulus. Garis crest / toe kini menerus dan halus (sudut dalam dibulatkan), dan garis daylight menjadi satu garis tertutup yang menerus.
- **DTM akhir (topo + desain)**: selain DTM desain, kini dibuat juga DTM gabungan topo dan desain, sehingga permukaan utuh tanpa lubang (bisa dimatikan di bagian Hasil).
- **Profil & rute memperhitungkan kemiringan melintang tanah**, sehingga timbunan yang tidak bertemu tanah jauh berkurang.
- **Parit trapesium**: atur kedalaman, lebar atas dan **lebar dasar** parit (isi 0 untuk parit bentuk V).
- **Rute otomatis dari garis yang sudah ada**: pilih garis lalu jalankan `ROUTE`. Titik awal dan akhir diambil dari ujung garis, dan garis bisa dipakai sebagai panduan jalur (longgar / sedang / ketat).
- **Luruskan lekukan kecil**: belokan-belokan kecil pada rute (yang sulit dibentuk di lapangan) diganti garis lurus dengan tikungan busur hanya di belokan yang benar-benar perlu. Rute otomatis memakai tingkat *Kuat* (bisa dipilih di dialog rute), dan di panel desain jalan ada pilihan Tidak / Sedikit / Sedang / Kuat. Pada data uji 3,6 km jumlah tikungan turun dari 137 menjadi 36.
- **Parit dan tanggul menerus**: di peralihan galian ↔ timbunan parit / tanggul tidak lagi berhenti mendadak; ujungnya meruncing dan menyambung ke tepi jalan. Bagian lereng yang pendek-pendek (berkedip galian/timbunan) disatukan, dan lubang kecil di permukaan desain ditutup.
- **Analisa earthwork & geoteknik** (bagian baru di panel desain jalan, tombol **Analisa earthwork…**). Analisa ini tidak mengubah desain dan parameter Anda; hasilnya:
  - **putusan bisa / tidak bisa** dikerjakan, dengan alasan dan rentang stasiun;
  - **metode kerja per kemiringan tanah**: seimbang (< 40 %), galian penuh (40–55 %), galian penuh + wajib angkut (> 55 %);
  - **faktor keamanan timbunan**: lereng tunggal, keseluruhan, dan alas timbunan di atas tanah asli, berdasarkan sudut geser dalam material dan kondisi air;
  - **neraca material**. *Tanpa alat angkut*: berapa yang dipakai di tempat, yang didorong dozer ke timbunan terdekat, dan yang dibuang ke tempat stabil terdekat (beserta yang tidak punya tempat). *Dengan alat angkut*: diagram mass haul, jarak angkut rata-rata, dan buangan / borrow;
  - **zona tidak sesuai**, ditandai warna di pratinjau dan dibuat sebagai string di layer analisa terpisah, beserta titik tempat buang.
- **Alternatif desain**: tanpa timbunan, ikut tanah asli, optimal seimbang, dan perbaikan otomatis dihitung berdampingan. Alternatif hanya dipakai lewat konfirmasi yang mendaftar perubahannya.
- **Profil baru**: *Ikut tanah asli* dan *Tanpa timbunan (galian penuh)*. Titik yang tidak bisa dipenuhi karena kelandaian dilaporkan.
- **Perbaikan otomatis sekarang perlu izin**: lereng tanpa berm, dinding penahan, dan tinggi timbunan maks mati secara bawaan. Parameter lereng Anda dipakai persis, dan lereng yang tidak bertemu tanah hanya ditandai.
- **Persetujuan sebelum membuat jalan**: bila analisa menemukan masalah, muncul dialog yang merangkum temuannya sebelum jalan dibuat.
- Perhitungan desain jalan panjang sekitar 3× lebih cepat.

## MineGeo 6.5.2

- **Desain jalan — jenjang datar di elevasi tetap**: di bagian Penampang ada pilihan **Elevasi jenjang**. *Ikut elevasi jalan* = tinggi jenjang dihitung dari tepi jalan (crest / toe sejajar ramp). *Elevasi tetap* = crest dan berm datar tepat di elevasi acuan ± kelipatan interval (mis. 100, 110, 120 m) di sepanjang ramp; lereng pertama dari tepi jalan setinggi sisa ke elevasi jenjang terdekat. Garis jenjang berhenti di tempat ramp memotong elevasinya, dan deskripsinya berisi elevasi (mis. "crest 110").

## MineGeo 6.5.1

**Penting untuk pengguna MineGeo 6.4.0:** pembaruan otomatis dari versi 6.4.0 selalu gagal ("Updater helper tidak merespons") karena bug pada updater bawaan versi 6.4.0 itu sendiri. Bug ini sudah diperbaiki sejak 6.4.1, tetapi versi 6.4.0 tetap memakai updater lamanya. Solusinya, pasang versi baru **sekali secara manual**: unduh MineGeo-Setup-6.5.1.exe dari github.com/Darma1999/minegeo-releases/releases/latest (atau jalankan installer yang sudah terunduh di folder %LOCALAPPDATA%\MineGeo-Updater\downloads), lalu pasang di folder yang sama. Proyek, pengaturan dan lisensi tetap aman. Setelah itu pembaruan berikutnya berjalan otomatis.

- **Jalur cadangan pembaruan**: bila pemasangan otomatis gagal, Software Update Center kini menawarkan **Pasang Manual** (installer yang sudah terverifikasi dijalankan seperti biasa), **Unduh Manual** dan **Buka Log**.
- **Desain jalan baru** (`ROAD`): pilih kendaraan rencana dan kecepatan maksimum, lalu lebar jalan, jari-jari tikungan minimum, superelevasi, crossfall dan tinggi tanggul terisi otomatis (tetap bisa diubah manual). Tikungan dibuat busur yang halus, ada superelevasi dengan transisi, pelebaran di tikungan, tanggul pengaman, parit, serta lereng berjenjang galian / timbunan yang crest dan toe-nya ikut menjadi string. Profil bisa mengikuti garis, dioptimalkan (galian/timbunan paling kecil) atau diseimbangkan. Ada laporan per stasiun dengan penampang, dan DTM desain dibuat otomatis.
- **Rute jalan otomatis baru** (`ROUTE`): cukup klik titik awal dan akhir (boleh tambah titik lewat). Rute berkelok sendiri bila beda tinggi besar, dan titik akhir beserta elevasinya pasti tercapai. Klik ujung jalan lama untuk menyambung (elevasi dan arah meneruskan), atau gabungkan menjadi satu string.
- Jalan sederhana versi lama tetap tersedia lewat `ROADS`.

## MineGeo 6.5.0

- **Offset / Expand string baru** (`O`): bar melayang dengan mode Jenjang, Berm, Jarak, Ke elevasi, dan Ke DTM. Kemiringan lereng dikunci dalam derajat, persen, atau H:V (otomatis dikonversi). Klik sisi string untuk membuat, Enter untuk mengulang, jenjang dan berm bisa selang-seling otomatis, deskripsi toe / crest otomatis, dan preset bisa disimpan.
- **Grade terkunci saat menggambar**: pilih "Grade terkunci" di kelompok Elevasi Z; Z titik berikutnya mengikuti grade dari titik sebelumnya.
- **Style per layer**: tiap layer bisa ikut style project, memakai style sendiri (diedit tanpa mengubah style project), atau warna layer polos.

## MineGeo 6.4.1

- **Perbaikan penampang**: label elevasi grid (mis. per 2 m) pada penampang yang di-plot ke layer kini muncul di semua garis. Sebelumnya label di bagian bawah penampang yang tinggi hilang karena batas lewatinya dihitung sebagai persentase tinggi penampang; sekarang hanya label yang tepat menimpa tepi bingkai atau label Z ujung yang dilewati.
