## MineGeo 6.4.0

- **Pembaruan perangkat lunak di dalam aplikasi**: Pengaturan → Pembaruan Perangkat Lunak. Periksa versi baru, unduh di dalam MineGeo (progres, kecepatan, sisa waktu, jeda / lanjut / batal), verifikasi SHA-256, lalu pasang & mulai ulang otomatis di folder yang sama. Pengaturan dicadangkan dulu; bila gagal, versi lama dipulihkan.
- **Impor terpadu**: satu menu Impor dengan pilihan format atau deteksi otomatis. DXF dari QGIS / ArcGIS / AutoCAD lebih lengkap (HATCH, atribut XDATA, Unicode, paperspace diabaikan). Ekspor DXF menyertakan .prj.
- **Pilih rentang nomor string** (SNR), mis. `1-10, 15, 20..25`.
- **Tabel atribut**: mode per titik (vertex), zoom ke baris, pencarian dengan operator (`>`, `<`, `a..b`, `kolom:nilai`, `|`).
- **Solid 3D**: buat solid dari polygon (atas / bawah / offset / DTM) atau loft, analisa volume, tonase, per jenjang, dan validasi.
- **Penampang**: ukuran judul terpisah dari label koordinat, label tetap di dalam bingkai, label arah A–A' di penampang dan di peta.
- **Desain jalan**: lereng berjenjang cut / fill per sisi, grade maksimum, neraca cut / fill sepanjang jalan, dan rute otomatis dari titik awal ke akhir.
- **Pit / disposal dari target volume**: cukup gambar batas dan isi volume yang diinginkan.
- **LL**: Z awal ikut snap ke permukaan / titik.
