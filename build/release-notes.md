## MineGeo 6.6.0

- **Desain jalan baru** (`ROAD`): pilih kendaraan rencana dan kecepatan maksimum, lalu lebar jalan, jari-jari tikungan minimum, superelevasi, crossfall dan tinggi tanggul terisi otomatis (tetap bisa diubah manual). Tikungan dibuat busur yang halus, ada superelevasi dengan transisi, pelebaran di tikungan, tanggul pengaman, parit, serta lereng berjenjang galian / timbunan yang crest dan toe-nya ikut menjadi string. Profil bisa mengikuti garis, dioptimalkan (galian/timbunan paling kecil) atau diseimbangkan. Ada laporan per stasiun dengan penampang, dan DTM desain dibuat otomatis.
- **Rute jalan otomatis baru** (`ROUTE`): cukup klik titik awal dan akhir (boleh tambah titik lewat). Rute berkelok sendiri bila beda tinggi besar, dan titik akhir beserta elevasinya pasti tercapai. Klik ujung jalan lama untuk menyambung (elevasi dan arah meneruskan), atau gabungkan menjadi satu string.
- Jalan sederhana versi lama tetap tersedia lewat `ROADS`.

## MineGeo 6.5.0

- **Offset / Expand string baru** (`O`): bar melayang dengan mode Jenjang, Berm, Jarak, Ke elevasi, dan Ke DTM. Kemiringan lereng dikunci dalam derajat, persen, atau H:V (otomatis dikonversi). Klik sisi string untuk membuat, Enter untuk mengulang, jenjang dan berm bisa selang-seling otomatis, deskripsi toe / crest otomatis, dan preset bisa disimpan.
- **Grade terkunci saat menggambar**: pilih "Grade terkunci" di kelompok Elevasi Z; Z titik berikutnya mengikuti grade dari titik sebelumnya.
- **Style per layer**: tiap layer bisa ikut style project, memakai style sendiri (diedit tanpa mengubah style project), atau warna layer polos.

## MineGeo 6.4.1

- **Perbaikan penampang**: label elevasi grid (mis. per 2 m) pada penampang yang di-plot ke layer kini muncul di semua garis. Sebelumnya label di bagian bawah penampang yang tinggi hilang karena batas lewatinya dihitung sebagai persentase tinggi penampang; sekarang hanya label yang tepat menimpa tepi bingkai atau label Z ujung yang dilewati.
