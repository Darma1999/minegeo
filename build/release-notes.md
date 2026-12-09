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
