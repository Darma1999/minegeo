# Laporan uji akurasi MineGeo

Tanggal: 2027-01-02 • 1857/1857 uji lulus

Setiap uji membandingkan hasil MineGeo dengan nilai teoretis yang diketahui pasti (rumus geometri, bidang analitik, nilai referensi UTM). Koordinat uji memakai angka UTM besar (E 538.000, N 9.935.000) untuk memastikan tidak ada kehilangan presisi.


## 1. Ukur jarak, azimuth, kemiringan

| Uji | Nilai seharusnya | Hasil MineGeo | Deviasi | Toleransi | Status |
|---|---|---|---|---|---|
| Jarak datar 3-4-5 | 5 m | 5 m | 0.0e+0 | 1e-9 | ✅ lulus |
| Jarak miring (3,4,12) | 13 m | 13 m | 0.0e+0 | 1e-9 | ✅ lulus |
| Azimuth ke Utara | 0 ° | 0 ° | 0.0e+0 | 1e-9 | ✅ lulus |
| Azimuth ke Timur | 90 ° | 90 ° | 0.0e+0 | 1e-9 | ✅ lulus |
| Azimuth ke Selatan | 180 ° | 180 ° | 0.0e+0 | 1e-9 | ✅ lulus |
| Azimuth ke Barat | 270 ° | 270 ° | 0.0e+0 | 1e-9 | ✅ lulus |
| Azimuth 30° (sin/cos) | 30 ° | 30.0000000003 ° | 2.6e-10 | 1e-9 | ✅ lulus |
| Format DMS 45°12'30" | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Slope bidang 30% (persen) | 30 % | 30 % | 0.0e+0 | 1e-9 | ✅ lulus |
| Slope bidang 30% (derajat) | 16.699244234 ° | 16.699244234 ° | 0.0e+0 | 1e-9 | ✅ lulus |
| Arah turun (dip direction) | 270 ° | 270 ° | 0.0e+0 | 1e-9 | ✅ lulus |
| Slope 1:1 = 45° | 45 ° | 45 ° | 0.0e+0 | 1e-9 | ✅ lulus |

## 2. Luas & panjang

| Uji | Nilai seharusnya | Hasil MineGeo | Deviasi | Toleransi | Status |
|---|---|---|---|---|---|
| Luas bujur sangkar 100×100 (koordinat UTM besar) | 10000 m² | 10000 m² | 0.0e+0 | 0.000001 | ✅ lulus |
| Keliling | 400 m | 400 m | 0.0e+0 | 1e-9 | ✅ lulus |
| Luas polygon L (cekung) | 7500 m² | 7500 m² | 0.0e+0 | 0.000001 | ✅ lulus |
| Luas lingkaran r=10 (3600 sisi) | 314.159265359 m² | 314.159105861 m² | 1.6e-4 | 0.01 | ✅ lulus |

## 3. DTM / TIN

| Uji | Nilai seharusnya | Hasil MineGeo | Deviasi | Toleransi | Status |
|---|---|---|---|---|---|
| Interpolasi Z pada bidang (200 titik acak, deviasi maks) | 0 m | 5.68434188608e-13 m | 5.7e-13 | 0.000001 | ✅ lulus |
| Z sepanjang breakline crest (deviasi maks) | 0 m | 0 m | 0.0e+0 | 0.000001 | ✅ lulus |
| Sisi segitiga yang memotong breakline | 0 buah | 0 buah | 0.0e+0 | 0 | ✅ lulus |
| Persilangan breakline beda Z terdeteksi sebagai error | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Posisi kontur pada bidang (deviasi Z maks) | 0 m | 0 m | 0.0e+0 | 0.000001 | ✅ lulus |
| Jumlah level kontur pada Z 101..121 interval 5 (105,110,115,120) | 4 level | 4 level | 0.0e+0 | 0 | ✅ lulus |
| Kontur 110 tepat di X = 45 m | 538045 m | 538045 m | 0.0e+0 | 1e-9 | ✅ lulus |
| Rentang elevasi 185–195 → 11 level, tiap level 1 garis tertutup | benar [[185,true],[186,true],[187,true],[188,true],[189,true],[190,true],[191,true],[192,true],[193,true],[194,true],[195,true]] | benar [[185,true],[186,true],[187,true],[188,true],[189,true],[190,true],[191,true],[192,true],[193,true],[194,true],[195,true]] | 0.0e+0 | 0 | ✅ lulus |
| Kontur 190 pada kerucut: jari-jari 20 m (maks deviasi linear TIN) | 20 m | 20 m | 0.0e+0 | 0.15 | ✅ lulus |
| Penghalusan: Z tetap 190 & garis tetap tertutup di sekitar jari-jari 20 m | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Penyederhanaan 5 cm: vertex berkurang, bentuk menyimpang < 5 cm | benar 208 → 64 | benar 208 → 64 | 0.0e+0 | 0 | ✅ lulus |
| Batas polygon: kontur tertutup terpotong jadi 1 busur di dalam batas | benar 1 | benar 1 | 0.0e+0 | 0 | ✅ lulus |
| Panjang busur setengah lingkaran r 20 m | 62.8318530718 m | 62.8224029779 m | 9.5e-3 | 0.5 | ✅ lulus |
| Kontur 500 rb segitiga, 99 level < 4 dtk (0.32 dtk) | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |

## 4. Volume (metode eksak segitiga TIN)

| Uji | Nilai seharusnya | Hasil MineGeo | Deviasi | Toleransi | Status |
|---|---|---|---|---|---|
| Prisma 100×100×10 | 100000 m³ | 100000 m³ | 0.0e+0 | 0.000001 | ✅ lulus |
| Luas prisma | 10000 m² | 10000 m² | 0.0e+0 | 0.000001 | ✅ lulus |
| Piramida (1/3·A·h) | 100000 m³ | 100000 m³ | 2.9e-11 | 0.000001 | ✅ lulus |
| DTM vs DTM beda triangulasi (bidang) | 800000 m³ | 800000 m³ | 9.4e-9 | 0.0001 | ✅ lulus |
| Cut (bidang miring vs datar) | 12500 m³ | 12500 m³ | 5.5e-12 | 0.000001 | ✅ lulus |
| Fill (bidang miring vs datar) | 12500 m³ | 12500 m³ | 1.8e-12 | 0.000001 | ✅ lulus |
| Luas cut | 5000 m² | 5000 m² | 0.0e+0 | 0.000001 | ✅ lulus |
| Volume dengan batas cekung (L) | 75000 m³ | 75000 m³ | 0.0e+0 | 0.000001 | ✅ lulus |

## 5. Potong DTM, perpotongan DTM, overlay

| Uji | Nilai seharusnya | Hasil MineGeo | Deviasi | Toleransi | Status |
|---|---|---|---|---|---|
| Luas DTM terpotong polygon L | 3000 m² | 3000 m² | 0.0e+0 | 0.000001 | ✅ lulus |
| Volume terpotong = volume dengan batas | 160227.132255 m³ | 160227.132255 m³ | 1.2e-10 | 0.000001 | ✅ lulus |
| Luas bagian luar + dalam = total | 10000 m² | 10000 m² | 0.0e+0 | 0.000001 | ✅ lulus |
| Garis perpotongan 2 DTM: posisi X (deviasi maks) | 0 m | 0 m | 0.0e+0 | 0.000001 | ✅ lulus |
| Garis perpotongan 2 DTM: Z (deviasi maks) | 0 m | 0 m | 0.0e+0 | 0.000001 | ✅ lulus |
| Luas area cut (A di atas B) | 4985 m² | 4984.99999996 m² | 3.7e-8 | 0.0001 | ✅ lulus |
| Luas area tumpang tindih | 9920.15 m² | 9920.14999992 m² | 7.6e-8 | 0.0001 | ✅ lulus |
| Overlay irisan (intersection) | 2500 m² | 2500 m² | 0.0e+0 | 0.000001 | ✅ lulus |
| Overlay gabungan (union) | 17500 m² | 17500 m² | 0.0e+0 | 0.000001 | ✅ lulus |
| Overlay selisih (difference) | 7500 m² | 7500 m² | 0.0e+0 | 0.000001 | ✅ lulus |
| Overlay: Z vertex asal dipertahankan | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Luas permukaan 3D di lereng 45° (= 2D × √2) | 3535.53390593 m² | 3535.53390593 m² | 3.6e-12 | 0.000001 | ✅ lulus |

## 6. Edit & modifikasi

| Uji | Nilai seharusnya | Hasil MineGeo | Deviasi | Toleransi | Status |
|---|---|---|---|---|---|
| Offset 5 m keluar: luas (110×70) | 7700 m² | 7700 m² | 0.0e+0 | 0.000001 | ✅ lulus |
| Offset 5 m ke dalam: luas (90×50) | 4500 m² | 4500 m² | 0.0e+0 | 0.000001 | ✅ lulus |
| Offset dengan grade 50%: ΔZ | 2.5 m | 2.5 m | 0.0e+0 | 1e-9 | ✅ lulus |
| Offset dengan sudut 45°: ΔZ = jarak | 10 m | 10 m | 0.0e+0 | 1e-9 | ✅ lulus |
| Offset sisi kanan (+1) berada di kanan arah string | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| sideOfPoint: klik di kanan → +1 | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Offset garis miring: jarak tegak lurus | 7 m | 6.99999999953 m | 4.7e-10 | 1e-9 | ✅ lulus |
| Putar 90° (berlawanan jarum jam): X | 538000 m | 538000 m | 0.0e+0 | 1e-9 | ✅ lulus |
| Putar 90°: Y | 9935010.000 m | 9935010.000 m | 0.0e+0 | 1e-9 | ✅ lulus |
| Skala 2,5×: panjang 10 → 25 | 25 m | 25 m | 0.0e+0 | 1e-9 | ✅ lulus |
| Cermin terhadap garis y=x: X | 538007 m | 538007 m | 0.0e+0 | 1e-9 | ✅ lulus |
| Cermin: Y | 9935003.000 m | 9935003.000 m | 0.0e+0 | 1e-9 | ✅ lulus |
| Garis panjang 50 m az 30°: X akhir | 538025 m | 538025 m | 0.0e+0 | 1e-9 | ✅ lulus |
| Garis: Y akhir | 9935043.301 m | 9935043.301 m | 0.0e+0 | 1e-9 | ✅ lulus |
| Garis grade -8%: Z akhir | 96 m | 96 m | 0.0e+0 | 1e-9 | ✅ lulus |
| Persegi 40×25 berotasi: luas | 1000 m² | 1000.00000002 m² | 2.4e-8 | 0.000001 | ✅ lulus |
| Segi enam r=10: luas (3√3/2·r²) | 259.807621135 m² | 259.807621137 m² | 1.9e-9 | 0.000001 | ✅ lulus |
| Break di tengah segmen: 2 string, titik potong sama | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Klip: Z interpolasi di batas (x=-1) | 4 m | 4 m | 0.0e+0 | 1e-9 | ✅ lulus |

## 7. Format file (bolak-balik tanpa kehilangan presisi)

| Uji | Nilai seharusnya | Hasil MineGeo | Deviasi | Toleransi | Status |
|---|---|---|---|---|---|
| STR Surpac: deviasi koordinat (3 desimal = mm) | 0 m | 0 m | 0.0e+0 | 0.0005 | ✅ lulus |
| STR: nomor string & deskripsi | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| DXF: deviasi koordinat | 0 m | 0 m | 0.0e+0 | 1e-9 | ✅ lulus |
| DTM Surpac: jumlah segitiga sama | 200 buah | 200 buah | 0.0e+0 | 0 | ✅ lulus |
| DTM Surpac: luas sama | 900 m² | 900 m² | 0.0e+0 | 0.001 | ✅ lulus |
| DTM Surpac: volume sama (vs 90) | 11025 m³ | 11025 m³ | 0.0e+0 | 0.05 | ✅ lulus |
| DTM Surpac: tetangga segitiga salah | 0 buah | 0 buah | 0.0e+0 | 0 | ✅ lulus |
| SHP PolyLineZ: X (presisi double) | 538000.123456 m | 538000.123456 m | 0.0e+0 | 1e-9 | ✅ lulus |
| SHP: Y | 9935000.654 m | 9935000.654 m | 0.0e+0 | 1e-9 | ✅ lulus |
| SHP: Z | 50.125 m | 50.125 m | 0.0e+0 | 1e-9 | ✅ lulus |
| CSV/TXT lapangan (N,E urutan tertukar): X | 538000.456 m | 538000.456 m | 0.0e+0 | 1e-9 | ✅ lulus |
| CSV: Y | 9935000.123 m | 9935000.123 m | 0.0e+0 | 1e-9 | ✅ lulus |

## 8. Sistem koordinat

| Uji | Nilai seharusnya | Hasil MineGeo | Deviasi | Toleransi | Status |
|---|---|---|---|---|---|
| UTM 31N (0°,0°): Easting referensi 166021,443 | 166021.443 m | 166021.443179 m | 1.8e-4 | 0.01 | ✅ lulus |
| UTM (0°,0°): Northing | 0 m | 0 m | 0.0e+0 | 0.001 | ✅ lulus |
| Meridian tengah zona 51: Easting 500000 | 500000 m | 500000 m | 0.0e+0 | 0.000001 | ✅ lulus |
| UTM → lat/lon → UTM (bolak-balik, deviasi maks) | 0 m | 0.0000194201361732 m | 1.9e-5 | 0.001 | ✅ lulus |

## 9. Impor data lapangan (Data Studio)

| Uji | Nilai seharusnya | Hasil MineGeo | Deviasi | Toleransi | Status |
|---|---|---|---|---|---|
| Mapping otomatis = String, Northing, Easting, Elevasi, Deskripsi | benar {"n":1,"e":2,"z":3,"sn":0,"d":4} | benar {"n":1,"e":2,"z":3,"sn":0,"d":4} | 0.0e+0 | 0 | ✅ lulus |
| Pengelompokan string seperti Surpac (string 0 = pemisah) | benar [[1,"line",3],[2,"points",1],[3,"line",2]] | benar [[1,"line",3],[2,"points",1],[3,"line",2]] | 0.0e+0 | 0 | ✅ lulus |
| Titik awal = akhir → string tertutup | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Easting tersimpan sebagai X (tanpa pembulatan) | 538210.5 m | 538210.5 m | 0.0e+0 | 1e-9 | ✅ lulus |
| Northing tersimpan sebagai Y | 9935110.375 m | 9935110.375 m | 0.0e+0 | 1e-9 | ✅ lulus |
| Elevasi dengan koma desimal ("105,320") | 105.32 m | 105.32 m | 0.0e+0 | 1e-9 | ✅ lulus |
| Kode teks (TL) → nomor string baru + deskripsi | benar [{"code":"TL","sn":3}] | benar [{"code":"TL","sn":3}] | 0.0e+0 | 0 | ✅ lulus |
| Data lapangan → STR Surpac → baca ulang (deviasi maks) | 0 m | 0 m | 0.0e+0 | 0.0005 | ✅ lulus |
| Ekspor CSV sama dengan format script Python | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Deteksi: elevasi bukan angka, lonjakan Z, koordinat ganda, no-data | benar invalid@2 spike@4 dup@6 z@7 | benar invalid@2 spike@4 dup@6 z@7 | 0.0e+0 | 0 | ✅ lulus |
| Deteksi: kolom Northing/Easting tertukar | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Format spasi + mode titik (spot height) | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |

## 10. Break & join (titik mandiri, seperti Surpac)

| Uji | Nilai seharusnya | Hasil MineGeo | Deviasi | Toleransi | Status |
|---|---|---|---|---|---|
| Break antar 2 vertex: garis 2 titik → 2 titik mandiri | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Break antar vertex di ujung: 1 titik mandiri + garis sisa | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Break antar vertex di tengah: 2 garis tanpa titik ganda | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Break string → titik mandiri (semua segmen string 3) | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Break segmen → titik mandiri (string lain tidak ikut) | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Join titik mandiri + titik mandiri → garis string sama | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Join berantai ujung garis + titik mandiri | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Join antar string: titik string 8 + garis string 9 → string 8 | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Join ujung akhir + ujung akhir → urutan titik benar | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Titik mandiri → STR → baca ulang tetap titik mandiri | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |

## 11. Boundary otomatis

| Uji | Nilai seharusnya | Hasil MineGeo | Deviasi | Toleransi | Status |
|---|---|---|---|---|---|
| Convex hull bentuk L (luas) | 8500 m² | 8500 m² | 0.0e+0 | 0.000001 | ✅ lulus |
| Jarak antar titik median grid | 10 m | 10 m | 0.0e+0 | 1e-9 | ✅ lulus |
| Concave (sisi maks 11 m) tepat mengikuti titik terluar bentuk L (luas) | 7000 m² | 7000 m² | 0.0e+0 | 0.000001 | ✅ lulus |
| Concave otomatis (3× jarak) di antara bentuk asli dan convex | benar luas 7200 | benar luas 7200 | 0.0e+0 | 0 | ✅ lulus |
| Concave: satu poligon, semua titik batas adalah titik asli (Z asli) | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Tepi DTM: 1 batas luar + 1 lubang | benar [[false,900],[true,100]] | benar [[false,900],[true,100]] | 0.0e+0 | 0 | ✅ lulus |
| Tepi DTM: luas batas luar | 900 m² | 900 m² | 0.0e+0 | 1e-9 | ✅ lulus |
| Tepi DTM: luas lubang | 100 m² | 100 m² | 0.0e+0 | 1e-9 | ✅ lulus |
| Hapus titik dari garis 2 titik → sisa jadi titik mandiri (tidak ikut hilang) | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |

## 12. Foto udara: kamera & titik kontrol

| Uji | Nilai seharusnya | Hasil MineGeo | Deviasi | Toleransi | Status |
|---|---|---|---|---|---|
| Titik di sumbu kamera → pusat foto (u) | 2736 px | 2736.00000001 px | 7.9e-9 | 0.000001 | ✅ lulus |
| Titik di sumbu kamera → pusat foto (v) | 1824 px | 1824.00000001 px | 6.9e-9 | 0.000001 | ✅ lulus |
| Pose dari 8 titik kontrol, tebakan awal buruk: posisi | 0 m | 1.70530256582e-13 m | 1.7e-13 | 0.0001 | ✅ lulus |
| Pose: heading | 37.5 ° | 37.5 ° | 0.0e+0 | 0.000001 | ✅ lulus |
| Pose: pitch | -38 ° | -38 ° | 1.4e-14 | 0.000001 | ✅ lulus |
| Pose: roll | 1.2 ° | 1.2 ° | 2.4e-15 | 0.000001 | ✅ lulus |
| Pose: panjang fokus | 3650 px | 3650 px | 4.5e-12 | 0.001 | ✅ lulus |
| RMS reproyeksi (data tanpa galat) | 0 px | 2.9054161104e-12 px | 2.9e-12 | 0.000001 | ✅ lulus |
| Galat klik ±0,5 px → RMS < 1 px, posisi kamera < 1 m | benar RMS 0.268 px | benar RMS 0.268 px | 0.0e+0 | 0 | ✅ lulus |
| Garis yang melewati belakang kamera dipotong (tidak tergambar terbalik) | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| EXIF GPS lintang (0°54′27″ S) | -0.9075 ° | -0.9075 ° | 0.0e+0 | 1e-9 | ✅ lulus |
| EXIF GPS bujur (123°12′36″ E) | 123.21 ° | 123.21 ° | 0.0e+0 | 1e-9 | ✅ lulus |
| EXIF ketinggian | 312.5 m | 312.5 m | 0.0e+0 | 1e-9 | ✅ lulus |
| XMP DJI: yaw/pitch gimbal, ketinggian absolut & relatif, fokus 35 mm | benar {"GimbalYawDegree":-63.4,"GimbalPitchDegree":-35.2,"GimbalRollDegree":0,"AbsoluteAltitude":412.53,"RelativeAltitude":120.1,"focal35":24,"lat":-0.9075,"lon":123.21000000000001,"alt":312.5} | benar {"GimbalYawDegree":-63.4,"GimbalPitchDegree":-35.2,"GimbalRollDegree":0,"AbsoluteAltitude":412.53,"RelativeAltitude":120.1,"focal35":24,"lat":-0.9075,"lon":123.21000000000001,"alt":312.5} | 0.0e+0 | 0 | ✅ lulus |
| Ketelitian RTK foto: Autel & DJI terbaca (2 × simpangan baku), tanpa RTK kosong | benar {"lat":-0.9075,"lon":123.21000000000001,"alt":312.5,"dji":false,"hacc":0.0274,"vacc":0.06} | benar {"lat":-0.9075,"lon":123.21000000000001,"alt":312.5,"dji":false,"hacc":0.0274,"vacc":0.06} | 0.0e+0 | 0 | ✅ lulus |
| Posisi foto di proses utama = pembaca EXIF; tinggi mengikuti ODM | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| geo.txt otomatis hanya untuk RTK selain DJI (DJI sudah dibaca ODM) | benar EPSG:4326
a.jpg 123.210000000 -0.907500000 312.5000 nan nan nan 0.027 0.060
 | benar EPSG:4326
a.jpg 123.210000000 -0.907500000 312.5000 nan nan nan 0.027 0.060
 | 0.0e+0 | 0 | ✅ lulus |
| Fokus piksel dari 24 mm ekuivalen (foto 5472×3648) | 3648.00129048 px | 3648.00129048 px | 0.0e+0 | 1e-9 | ✅ lulus |

## 14. Bentuk ala AutoCAD (persegi, lingkaran, busur, poligon, elips)

| Uji | Nilai seharusnya | Hasil MineGeo | Deviasi | Toleransi | Status |
|---|---|---|---|---|---|
| Persegi 2 sudut: 4 titik, Z = titik pertama | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Persegi 2 sudut: luas 30 × 20 | 600 m² | 600 m² | 0.0e+0 | 1e-9 | ✅ lulus |
| Persegi dari tengah, ukuran dikunci 12 × 6 | 72 m² | 72 m² | 0.0e+0 | 1e-9 | ✅ lulus |
| Persegi dari tengah: titik berat = pusat | 0 m | 0 m | 0.0e+0 | 1e-9 | ✅ lulus |
| Persegi azimuth 30°: arah sisi lebar | 30 ° | 30 ° | 0.0e+0 | 1e-9 | ✅ lulus |
| Persegi radius sudut 2 m: luas = 72 − (4−π)·r² | 68.5663706144 m² | 68.5651090037 m² | 1.3e-3 | 0.01 | ✅ lulus |
| Lingkaran 3 titik: pusat (0,0) R 10 | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Lingkaran 360 segmen: luas ≈ π·r² | 50.2654824574 m² | 50.2629305394 m² | 2.6e-3 | 0.01 | ✅ lulus |
| Busur 3 titik: lewat titik tengah, setengah lingkaran (180°) | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Panjang busur setengah lingkaran R 10 | 31.4159265359 m | 31.4155277941 m | 4.0e-4 | 0.01 | ✅ lulus |
| Busur 3 titik arah sebaliknya: lewat bawah | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Heksagon inscribed R 10: sisi = R | 10 m | 10 m | 1.8e-15 | 1e-9 | ✅ lulus |
| Bujur sangkar circumscribed apotema 10: luas 400 | 400 m² | 400 m² | 5.7e-14 | 1e-9 | ✅ lulus |
| Poligon dari sisi: semua sisi 10 m, di kiri arah | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Elips a 20 b 8: luas ≈ π·a·b | 502.654824574 m² | 502.648444706 m² | 6.4e-3 | 0.1 | ✅ lulus |

## 15. Impor CAD (DXF / DWG) & Shapefile

| Uji | Nilai seharusnya | Hasil MineGeo | Deviasi | Toleransi | Status |
|---|---|---|---|---|---|
| DXF ARC 0°→90° R 10: panjang = π·R/2 | 15.7079632679 m | 15.7077638971 m | 2.0e-4 | 0.001 | ✅ lulus |
| DXF ARC: Z dari pusat (50) | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| DXF CIRCLE R 2: luas ≈ π·r² | 12.5663706144 m² | 12.5657326348 m² | 6.4e-4 | 0.001 | ✅ lulus |
| LWPOLYLINE bulge 1 (setengah lingkaran) pada elevasi 38: panjang π·5 | 15.7079632679 m | 15.7077638971 m | 2.0e-4 | 0.001 | ✅ lulus |
| POLYLINE 3D tertutup: 3 vertex dengan Z masing-masing | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| TEXT angka → titik elevasi Z = 123,45 | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| INSERT dipecah: skala 2, rotasi 90° → garis (50,60)→(50,62) | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Shapefile PolyLineZ / PointZ: tulis → baca kembali sama | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Shapefile: kolom atribut pengguna (teks, angka, ya/tidak) tulis → baca kembali per objek | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Shapefile dari GDAL (poly.shp): 10 polygon + atribut EAS_ID | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| DWG AutoCAD 2000 dibaca LibreDWG: 2 layer berisi garis + DTM dari 3DFACE | benar [["dwg : Tavolo 3",25],["dwg : Tavolo 2",6]] | benar [["dwg : Tavolo 3",25],["dwg : Tavolo 2",6]] | 0.0e+0 | 0 | ✅ lulus |

## 13. Citra besar & satelit

| Uji | Nilai seharusnya | Hasil MineGeo | Deviasi | Toleransi | Status |
|---|---|---|---|---|---|
| Tanda tangan layer sama setelah 1 titik mandiri dipisah jadi item sendiri | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Tanda tangan layer berubah bila titik mandiri digeser 1 cm | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| STR: polygon tertutup (ujung = awal, selisih Z 0,4 mm) → tertutup, tanpa titik ganda | benar [["line",true,3]] | benar [["line",true,3]] | 0.0e+0 | 0 | ✅ lulus |
| Ukuran PNG dari header IHDR (46000×38250) | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Ukuran JPEG dari header SOF0 (40000×30000) | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Satelit z19: UTM → piksel tile → UTM (E) | 538000 m | 538000 m | 4.4e-9 | 0.001 | ✅ lulus |
| Satelit z19: UTM → piksel tile → UTM (N) | 9935000.000 m | 9935000.000 m | 1.4e-6 | 0.001 | ✅ lulus |
| Orthophoto 5 cm: kolom piksel dari koordinat | 20006 px | 20006 px | 2.4e-10 | 0.000001 | ✅ lulus |
| Orthophoto 5 cm: baris piksel dari koordinat | 16014 px | 16014 px | 1.5e-8 | 0.000001 | ✅ lulus |

## 16. Ekspor & konversi antar format

| Uji | Nilai seharusnya | Hasil MineGeo | Deviasi | Toleransi | Status |
|---|---|---|---|---|---|
| KML: berkas valid (LineString, Polygon, Point, warna) | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| KML bolak-balik: deviasi posisi / Z | 0 m | 0.0000640048999684 m | 6.4e-5 | 0.002 | ✅ lulus |
| KML bolak-balik: nomor string & polygon tertutup dipertahankan | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| GPX: jumlah waypoint (titik) | 2  | 2  | 0.0e+0 | 0 | ✅ lulus |
| GPX bolak-balik: deviasi track | 0 m | 0.0000540662746335 m | 5.4e-5 | 0.002 | ✅ lulus |
| GPX: polygon kembali tertutup | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| GPX: terbaca pembaca GPX lama (semua titik) | 10  | 10  | 0.0e+0 | 0 | ✅ lulus |
| GeoJSON bolak-balik: deviasi | 0 m | 0 m | 0.0e+0 | 1e-9 | ✅ lulus |
| GeoJSON: koordinat UTM tidak dianggap geografis | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| DXF: memiliki TABLES/LAYER dengan warna ACI merah muda (11) | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| DXF bolak-balik: jumlah titik | 9  | 9  | 0.0e+0 | 0 | ✅ lulus |
| DXF bolak-balik: deviasi | 0 m | 0 m | 0.0e+0 | 1e-9 | ✅ lulus |
| DXF: warna #ff5252 → ACI 11 (merah muda) | 11  | 11  | 0.0e+0 | 0 | ✅ lulus |
| DXF: warna #00ff00 → ACI 3 (hijau) | 3  | 3  | 0.0e+0 | 0 | ✅ lulus |
| DWG: DXF antara siap untuk ODA File Converter | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| SHP: 3 kelompok (_line/_poly/_point) masing-masing dengan .prj UTM 51S | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| SHP bolak-balik: deviasi garis 3D | 0 m | 0 m | 0.0e+0 | 1e-9 | ✅ lulus |
| CSV MineGeo dikenali & string dipertahankan | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| CSV bolak-balik: deviasi | 0 m | 0 m | 0.0e+0 | 0.001 | ✅ lulus |
| STR bolak-balik: deviasi | 0 m | 0 m | 0.0e+0 | 0.001 | ✅ lulus |
| LandXML: Surface TIN + EPSG 32751 | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| LandXML bolak-balik: jumlah segitiga | 4  | 4  | 0.0e+0 | 0 | ✅ lulus |
| LandXML bolak-balik: urutan N E Z benar (deviasi) | 0 m | 0 m | 0.0e+0 | 0.0001 | ✅ lulus |
| LandXML: volume di atas 100 m dipertahankan | 100000 m³ | 100000 m³ | 0.0e+0 | 0.001 | ✅ lulus |
| XYZ: jumlah baris titik | 5  | 5  | 0.0e+0 | 0 | ✅ lulus |
| Surpac DTM lewat penulis gabungan: nama .str & segitiga | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| DTM → Shapefile: satu PolygonZ per segitiga | 4  | 4  | 0.0e+0 | 0 | ✅ lulus |
| DTM → KML: satu polygon per segitiga | 4  | 4  | 0.0e+0 | 0 | ✅ lulus |
| DTM → DXF: 3DFACE | 4  | 4  | 0.0e+0 | 0 | ✅ lulus |
| KML Google Earth: folder → layer, polygon + lubang + titik | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| KML: zona otomatis 51 (utara) | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |

## 17. Volume: luas cut / fill (plan & miring), zero crossing, batas, ketelitian

| Uji | Nilai seharusnya | Hasil MineGeo | Deviasi | Toleransi | Status |
|---|---|---|---|---|---|
| Zero crossing: luas plan CUT (x 4..10) | 60 m² | 60 m² | 0.0e+0 | 1e-9 | ✅ lulus |
| Zero crossing: luas plan FILL (x 0..4) | 40 m² | 40 m² | 0.0e+0 | 1e-9 | ✅ lulus |
| Luas cut + fill = luas total | 100 m² | 100 m² | 0.0e+0 | 1e-9 | ✅ lulus |
| Volume CUT ∫(0.5x−2)·10 dx, x 4..10 | 90 m³ | 90 m³ | 2.8e-14 | 1e-9 | ✅ lulus |
| Volume FILL ∫(2−0.5x)·10 dx, x 0..4 | 40 m³ | 40 m³ | 7.1e-15 | 1e-9 | ✅ lulus |
| Luas miring CUT pada P1 = 60·√1.25 | 67.082039325 m² | 67.082039325 m² | 8.5e-14 | 1e-9 | ✅ lulus |
| Luas miring FILL pada P1 = 40·√1.25 | 44.72135955 m² | 44.72135955 m² | 2.1e-14 | 1e-9 | ✅ lulus |
| Luas miring pada acuan datar = luas plan | 60 m² | 60 m² | 0.0e+0 | 1e-9 | ✅ lulus |
| Kondisi CUT saja: fill = 0, luas fill = 0 | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Kondisi FILL saja: cut = 0, luas cut = 0 | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| DTM–DTM + BDY (segitiga terpotong): volume cut vs integrasi halus | 3.36968875 m³ | 3.36980022165 m³ | 1.1e-4 | 0.002 | ✅ lulus |
| DTM–DTM + BDY: volume fill vs integrasi halus | 25.9821535 m³ | 25.981783555 m³ | 3.7e-4 | 0.002 | ✅ lulus |
| DTM–DTM + BDY: luas cut vs integrasi halus | 13.9505 m² | 13.9506245795 m² | 1.2e-4 | 0.005 | ✅ lulus |
| DTM–DTM + BDY: luas fill vs integrasi halus | 42.5750000003 m² | 42.5743754205 m² | 6.2e-4 | 0.005 | ✅ lulus |
| Hasil internal tidak dibulatkan (presisi penuh) | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |

## 18. DTM Surpac mempertahankan struktur string

| Uji | Nilai seharusnya | Hasil MineGeo | Deviasi | Toleransi | Status |
|---|---|---|---|---|---|
| Jumlah segitiga terbaca kembali | 12  | 12  | 0.0e+0 | 0 | ✅ lulus |
| Permukaan identik (volume terhadap Z=0) | 88150 m³ | 88150 m³ | 0.0e+0 | 0.000001 | ✅ lulus |
| Nomor string asli dipertahankan (5, 12, 30) + 32000 untuk titik tambahan | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| String polygon tetap satu string berurutan & deskripsi ada | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Titik mandiri tetap per titik dengan deskripsi | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Tanpa string sumber: format lama tetap valid | 12  | 12  | 0.0e+0 | 0 | ✅ lulus |

## 19. Penampang banyak dari garis

| Uji | Nilai seharusnya | Hasil MineGeo | Deviasi | Toleransi | Status |
|---|---|---|---|---|---|
| Profil sepanjang polyline berbelok: Z tepat pada bidang | 0 m | 0 m | 0.0e+0 | 1e-9 | ✅ lulus |
| Panjang chainage polyline | 180 m | 180 m | 0.0e+0 | 1e-12 | ✅ lulus |
| Z pada chainage 120 (sudut + 30 m) | 125 m | 125 m | 0.0e+0 | 1e-9 | ✅ lulus |
| Titik potong string: CH 45, Z interpolasi 11 | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Urutan penampang mengikuti urutan pilih (B, A, C — tidak diurutkan otomatis) | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Tata letak bertumpuk: tidak ada tumpang tindih & berurutan ke bawah | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Plot ke layer: skala horizontal | 1000 m | 1000 m | 0.0e+0 | 1e-9 | ✅ lulus |
| Plot ke layer: skala vertikal (VE 2×) | 1940 m | 1940 m | 0.0e+0 | 1e-9 | ✅ lulus |
| Plot: bingkai, grid (label CH / elevasi tanpa RL), profil, judul | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Plot: label ujung penampang — koordinat X / Y + Z profil di CH 0 & CH L | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Label ujung kanan rata kanan & kiri rata kiri (teks tidak keluar bingkai) | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Koordinat ujung di dalam bingkai (di atas garis dasar) | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Judul: ukuran sendiri (titleSize), tidak ikut ukuran label koordinat | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Huruf arah A / A' di gambar + B / B' di penampang kedua + di ujung garis peta | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Huruf arah ke-27 = AA | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Plot: warna bingkai / grid / profil per objek | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Rentang elevasi tetap: kotak 96–110, profil dipotong di batas | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Rentang elevasi sama untuk semua penampang | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Filter nomor string 1,3,5-9 | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |

## 20. Plot peta PDF: skala, grid, skala batang

| Uji | Nilai seharusnya | Hasil MineGeo | Deviasi | Toleransi | Status |
|---|---|---|---|---|---|
| Skala: 1 m dunia = 1 mm kertas pada 1:1000 | 1 mm/m | 1 mm/m | 0.0e+0 | 1e-12 | ✅ lulus |
| 100 m dunia = 100 mm di kertas (1:1000) | 100 mm | 100 mm | 0.0e+0 | 1e-9 | ✅ lulus |
| Pusat peta di tengah bingkai (X) | 170.5 mm | 170.5 mm | 0.0e+0 | 1e-9 | ✅ lulus |
| Utara ke atas (Y kertas mengecil saat Northing bertambah) | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| SVG: grid label koordinat pada kelipatan interval & posisi tepat | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| SVG: legenda, skala, panah utara, objek tergambar | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Skala batang: panjang mm = meter × skala | 50 mm | 50 mm | 0.0e+0 | 1e-9 | ✅ lulus |
| Template QGIS (.qpt) dibaca sebagian: A3 lanskap, judul, sub judul, skala | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |

## 21. Overlay vektor ala QGIS (atribut ikut)

| Uji | Nilai seharusnya | Hasil MineGeo | Deviasi | Toleransi | Status |
|---|---|---|---|---|---|
| Intersection: luas irisan | 800 m² | 800 m² | 0.0e+0 | 0.000001 | ✅ lulus |
| Intersection: atribut kedua layer, kolom sama → ID_2 | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Union: luas gabungan | 2400 m² | 2400 m² | 0.0e+0 | 0.000001 | ✅ lulus |
| Union: 3 bagian (irisan + sisa A + sisa B) dengan atribut masing-masing | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Clip: luas polygon terpotong | 800 m² | 800 m² | 0.0e+0 | 0.000001 | ✅ lulus |
| Clip: tanpa atribut overlay; garis dipotong x 20..60; titik di dalam saja | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Difference: luas sisa input | 800 m² | 800 m² | 0.0e+0 | 0.000001 | ✅ lulus |
| Difference: garis x -10..20, titik di luar overlay | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Symmetrical Difference: luas bagian tidak beririsan | 1600 m² | 1600 m² | 0.0e+0 | 0.000001 | ✅ lulus |
| Garis terpotong mempertahankan interpolasi Z | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |

## 22. Penghalusan kontur pecahan (penggeser halus)

| Uji | Nilai seharusnya | Hasil MineGeo | Deviasi | Toleransi | Status |
|---|---|---|---|---|---|
| Penghalusan 0,999 ≈ 1 (tanpa lompatan) | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Penghalusan 2,999 ≈ 3 | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Penghalusan 0 = garis asli; Z tetap | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Ujung garis terbuka tetap di tempat (penghalusan 1,7) | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |

## 23. Analisa penampang (galian/timbunan, jarak & slope, luas)

| Uji | Nilai seharusnya | Hasil MineGeo | Deviasi | Toleransi | Status |
|---|---|---|---|---|---|
| Luas galian penampang (A di atas B) | 125 m² | 124.999999997 m² | 2.5e-9 | 0.000001 | ✅ lulus |
| Luas timbunan penampang (A di bawah B) | 125 m² | 124.999999997 m² | 2.5e-9 | 0.000001 | ✅ lulus |
| Slope derajat 10 % | 5.7105931375 ° | 5.7105931375 ° | 0.0e+0 | 1e-9 | ✅ lulus |
| Slope persen | 10 % | 10 % | 0.0e+0 | 1e-9 | ✅ lulus |
| Jarak miring | 50.2493781056 m | 50.2493781056 m | 0.0e+0 | 1e-9 | ✅ lulus |
| Rasio 1:n | 10  | 10  | 0.0e+0 | 1e-9 | ✅ lulus |
| Luas poligon penampang | 50 m² | 50 m² | 0.0e+0 | 1e-9 | ✅ lulus |

## 24. Batas polygon & solid area cut / fill

| Uji | Nilai seharusnya | Hasil MineGeo | Deviasi | Toleransi | Status |
|---|---|---|---|---|---|
| Polygon batas CUT: luas = luas cut volume | 2240 m² | 2240 m² | 0.0e+0 | 0.000001 | ✅ lulus |
| Solid CUT: volume mesh = volume cut | 4949.33333333 m³ | 4949.33333333 m³ | 1.8e-12 | 0.0001 | ✅ lulus |
| Batas CUT di garis nol cut/fill: Z permukaan 1 = permukaan 2 | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Polygon batas FILL: luas = luas fill volume | 2560 m² | 2560 m² | 0.0e+0 | 0.000001 | ✅ lulus |
| Solid FILL: volume mesh = volume fill | 5802.66666667 m³ | 5802.66666667 m³ | 3.5e-11 | 0.0001 | ✅ lulus |
| Batas FILL di garis nol cut/fill: Z permukaan 1 = permukaan 2 | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |

## 25. Desain lereng berjenjang & jalan (DSG / ROAD)

| Uji | Nilai seharusnya | Hasil MineGeo | Deviasi | Toleransi | Status |
|---|---|---|---|---|---|
| Jenjang 3 (per baris h/sudut/berm berbeda): offset crest akhir | -30.685264566 m | -30.685264566 m | 3.6e-15 | 1e-9 | ✅ lulus |
| Elevasi crest akhir = 100 + 10 + 12 + 8 | 130 m | 130 m | 0.0e+0 | 1e-9 | ✅ lulus |
| Sudut keseluruhan = atan(H / datar) | 44.353037363 ° | 44.353037363 ° | 7.1e-15 | 1e-9 | ✅ lulus |
| Berhenti di elevasi target 127 (jenjang terakhir 7 m) | 127 m | 127 m | 0.0e+0 | 1e-9 | ✅ lulus |
| Ke dalam: luas toe = (100 − 2·10)² | 6400 m² | 6400 m² | 0.0e+0 | 0.000001 | ✅ lulus |
| Jalan grade −6 %: Z ujung = 200 − 0,06·110 | 193.4 m | 193.4 m | 0.0e+0 | 1e-9 | ✅ lulus |
| Jalan: lebar tepi-ke-tepi = 12 m (segmen akhir) | 12 m | 12 m | 0.0e+0 | 1e-9 | ✅ lulus |
| Kemiringan melintang 3 % → tepi 0,18 m di bawah as | 196.82 m | 196.82 m | 0.0e+0 | 1e-9 | ✅ lulus |

## 26. Trim & extend ala AutoCAD (Z ikut kemiringan / tetap / dari batas)

| Uji | Nilai seharusnya | Hasil MineGeo | Deviasi | Toleransi | Status |
|---|---|---|---|---|---|
| Trim tengah: X ujung potongan kiri = batas x=30 | 538030 m | 538030 m | 0.0e+0 | 1e-9 | ✅ lulus |
| Trim tengah: X awal potongan kanan = batas x=70 | 538070 m | 538070 m | 0.0e+0 | 1e-9 | ✅ lulus |
| Trim, Z ikut kemiringan: Z di x=30 = 100 + 0,2·30 | 106 m | 106 m | 0.0e+0 | 1e-9 | ✅ lulus |
| Trim, Z ikut kemiringan: Z di x=70 = 100 + 0,2·70 | 114 m | 114 m | 0.0e+0 | 1e-9 | ✅ lulus |
| Trim: panjang yang dibuang = 40 m | 40 m | 40 m | 0.0e+0 | 1e-9 | ✅ lulus |
| Trim, Z tetap: Z di x=30 = Z vertex kiri (100) | 100 m | 100 m | 0.0e+0 | 1e-12 | ✅ lulus |
| Trim, Z tetap: Z di x=70 = Z vertex kanan (120) | 120 m | 120 m | 0.0e+0 | 1e-12 | ✅ lulus |
| Trim, Z dari batas: Z di x=30 = 500 | 500 m | 500 m | 0.0e+0 | 1e-12 | ✅ lulus |
| Trim ujung: tersisa 1 potongan 0–70 m | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Trim tanpa batas memotong → tidak ada perubahan (null) | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Trim silang 45°: titik potong X = 40 | 538040 m | 538040 m | 0.0e+0 | 1e-9 | ✅ lulus |
| Trim silang 45°: Z dari batas = 30 (tengah 50→10) | 30 m | 30 m | 0.0e+0 | 1e-9 | ✅ lulus |
| Trim polygon: hasil 1 garis terbuka | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Trim polygon: panjang tersisa = 280 − 40 | 240 m | 240 m | 0.0e+0 | 1e-9 | ✅ lulus |
| Extend ke batas terdekat: jarak 10 m | 10 m | 10 m | 0.0e+0 | 1e-9 | ✅ lulus |
| Extend, Z ikut kemiringan: 52 + 0,1·10 | 53 m | 53 m | 0.0e+0 | 1e-9 | ✅ lulus |
| Extend ikut kemiringan: titik ujung dipindah (tanpa vertex baru) | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Extend, Z tetap: Z = Z ujung (52) | 52 m | 52 m | 0.0e+0 | 1e-12 | ✅ lulus |
| Extend Z tetap: vertex baru ditambahkan | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Extend, Z dari batas: 500 | 500 m | 500 m | 0.0e+0 | 1e-12 | ✅ lulus |
| Extend diterapkan: 3 titik, ujung di x = 30 | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Extend ujung awal (arah barat) tidak menemukan batas → null | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Extend diagonal 45° ke x = 30: jarak = 20·√2 | 28.2842712475 m | 28.2842712475 m | 3.6e-15 | 1e-9 | ✅ lulus |
| Ujung terdekat dari klik | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Snap perpotongan: parameter t = 0,5 | 0.5  | 0.5  | 0.0e+0 | 1e-12 | ✅ lulus |

## 27. Pencarian tabel atribut (teks, angka, rentang, kolom:syarat)

| Uji | Nilai seharusnya | Hasil MineGeo | Deviasi | Toleransi | Status |
|---|---|---|---|---|---|
| Teks mengandung (abaikan besar/kecil) → 1 | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Kolom:teks → 1,2 | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Teks persis "PIT A" → 1 | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Angka > pada kolom → 2 | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Rentang sn:5..10 → 1,3 | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Koma desimal z:<=552,3 → 1 | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| DAN (spasi) → 2 | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| ATAU ( | ) → 1,3 | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Nilai kosong tidak lolos banding angka → 1,2 | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Kueri kosong = semua → 1,2,3 | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Tidak sama <> → 1,3 | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Rentang nomor string "1-3, 8, 10..15, >100" | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Rentang nomor string pakai spasi "1 - 3 20 > 100" | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Rentang nomor string negatif & tidak valid | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |

## 28. DXF dari QGIS / GDAL & AutoCAD / ArcGIS (HATCH, XDATA, paperspace, Unicode) + ekspor DXF

| Uji | Nilai seharusnya | Hasil MineGeo | Deviasi | Toleransi | Status |
|---|---|---|---|---|---|
| GDAL (QGIS) DXF: polygon tertulis sebagai HATCH → 2 cincin tertutup (luar + lubang) | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| GDAL HATCH: luas cincin luar 100×100 | 10000 m² | 10000 m² | 0.0e+0 | 0.000001 | ✅ lulus |
| GDAL DXF: garis 3D (POLYLINE) Z per vertex | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| AutoCAD R2013: entitas paperspace (Layout1) tidak ikut diimpor | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| XDATA ala ArcGIS → atribut objek (NAMA teks, LUAS angka) | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Atribut blok (ATTRIB ELEV) → atribut titik | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| MTEXT: kode format dibuang & \U+00B0 → ° | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| TEXT rata tengah: posisi dari titik perataan (11/21) | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| HATCH jalur polyline dengan bulge 0,5: luas | 11747.2469453 m² | 11742.9575195 m² | 4.3e+0 | 15 | ✅ lulus |
| HATCH jalur tepi (garis + busur 180° R 50): luas = 100² + π·50²/2 | 13926.990817 m² | 13922.0097656 m² | 5.0e+0 | 10 | ✅ lulus |
| HATCH busur searah jarum jam (sudut komplementer DXF): menonjol ke x = 150 | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| HATCH tepi spline kuadrat (0,0)(50,100)(100,0): luas = 2/3·100·50 | 3333.33333333 m² | 3332.69032922 m² | 6.4e-1 | 2 | ✅ lulus |
| Ekspor DXF: $DWGCODEPAGE + APPID MINEGEO + teks hanya ASCII (%%d %%p \U+2192) | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Ekspor DXF: .prj pendamping UTM 50S untuk ArcGIS | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Ekspor → impor DXF: atribut, Z & teks kembali utuh | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |

## 29. Solid 3D: ekstrusi, loft, volume, per jenjang, validasi

| Uji | Nilai seharusnya | Hasil MineGeo | Deviasi | Toleransi | Status |
|---|---|---|---|---|---|
| Ekstrusi kotak 10×10 dari Z 5 ke elevasi 0: volume | 500 m³ | 500 m³ | 5.7e-14 | 1e-9 | ✅ lulus |
| Ekstrusi kotak: luas permukaan 2·100 + 4·50 | 400 m² | 400 m² | 0.0e+0 | 1e-9 | ✅ lulus |
| Ekstrusi kotak: tertutup rapat, normal ke luar, pusat massa (5, 5, 2,5) | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Ekstrusi polygon searah jarum jam, bawah = Z polygon − 3 | 300 m³ | 300 m³ | 0.0e+0 | 1e-9 | ✅ lulus |
| Ekstrusi atas = DTM miring z = 10 + 0,1x: volume ∫∫ (eksak untuk bidang) | 1050 m³ | 1050 m³ | 0.0e+0 | 0.000001 | ✅ lulus |
| Ekstrusi DTM: tertutup rapat | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Bawah DTM melewati atas → dijepit (hanya bagian atas > bawah): ∫ max(0, 2 − 0,4x) | 50 m³ | 50.4955922865 m³ | 5.0e-1 | 0.6 | ✅ lulus |
| Penjepitan dilaporkan | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Loft kotak 10×10 (Z 0) ke 4×4 (Z 6): volume frustum h/3·(A1+A2+√A1A2) | 312 m³ | 312 m³ | 2.3e-13 | 0.000001 | ✅ lulus |
| Loft: tertutup & urutan polygon otomatis menurut elevasi | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Volume di bawah Z 3 (potong bidang, eksak) | 219 m³ | 219 m³ | 0.0e+0 | 0.000001 | ✅ lulus |
| Per jenjang 2 m: 162,667 / 98,667 / 50,667 m³, total = volume | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Tonase total (ρ 2,5) | 780 t | 780 t | 0.0e+0 | 0.000001 | ✅ lulus |
| Normal terbalik terdeteksi & volume mutlak tetap | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Solid berlubang (1 segitiga dihapus) → tidak tertutup, 3 sisi terbuka | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Loft lingkaran R5 → R3 (jumlah titik beda): ≈ kerucut terpancung π·h/3·(R²+r²+Rr) | 205.250720035 m³ | 205.10435256 m³ | 1.5e-1 | 0.5 | ✅ lulus |

## 30. Desain jalan lanjutan (lereng berjenjang cut/fill, grade, neraca, rute otomatis) & pit/disposal dari target volume

| Uji | Nilai seharusnya | Hasil MineGeo | Deviasi | Toleransi | Status |
|---|---|---|---|---|---|
| Lereng berjenjang: naik 5 m, berm datar 2 m, jenjang berikut diulang | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Neraca: jalan lebar 10 m, galian 2 m, lereng 45° → (10·2 + 2·2) × 100 | 2400 m³ | 2400 m³ | 4.5e-13 | 0.5 | ✅ lulus |
| Neraca: timbunan 3 m dengan lereng berjenjang (2 m, berm 1 m) → (30 + 2·5,5) × 100 | 4100 m³ | 4100.03968133 m³ | 4.0e-2 | 1 | ✅ lulus |
| Seimbangkan Z awal: cut ≈ fill (selisih < 0,5 m³) | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Cek grade maks 10 %: segmen 12 % ditandai | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Profil memanjang dibatasi grade 10 % | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Rute otomatis naik bukit 15 %: berkelok (lebih panjang dari garis lurus), mencapai titik akhir, grade ≤ 8 % | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Rute otomatis: galian maks kecil (< 1 m) karena mengikuti tanah | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Pit dari target 500.000 m³: volume desain | 500000 m³ | 500021.943357 m³ | 2.2e+1 | 1000 | ✅ lulus |
| Pit: lantai sesuai rumus frustum (lereng 45°, tanpa berm) | 500021.943357 m³ | 500021.943357 m³ | 9.9e-10 | 1 | ✅ lulus |
| Disposal dari target 300.000 m³: volume desain | 300000 m³ | 299705.926829 m³ | 2.9e+2 | 600 | ✅ lulus |
| Target melebihi kapasitas batas → dilaporkan (volume maksimum) | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Pit di lereng: galian di atas crest > target → elevasi dasar dinaikkan, volume = target | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |

## 31. Pembaruan perangkat lunak: versi, manifest, unduh lanjut (Range), jeda, verifikasi SHA-256 & tanda tangan

| Uji | Nilai seharusnya | Hasil MineGeo | Deviasi | Toleransi | Status |
|---|---|---|---|---|---|
| Versi 6.4.0 > 6.3.3, 6.10.0 > 6.9.9, 1.0.1 > 1.0.0 | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Versi sama = 0, pra-rilis 1.2.0-beta < 1.2.0, tidak turun versi | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Manifest valid: paket x64 terpilih; Windows ARM64 memakai paket x64 | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Manifest ditolak: aplikasi lain, nama berkas berbahaya, SHA-256 salah, kanal beta | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Jeda: unduhan berhenti, berkas sebagian disimpan (bukan berkas jadi) | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Lanjut: diminta dari byte terakhir (HTTP 206, ikut pengalihan), hasil utuh & SHA-256 cocok | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Server tanpa dukungan Range: unduh ulang dari awal (HTTP 200), hasil tetap utuh | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Sisa unduhan milik paket lain diabaikan (mulai dari 0) | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Ukuran paket di server ≠ manifest → ditolak | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Kecepatan unduh (5 MB dalam 2 dtk) | 2621440.000 B/dtk | 2621440.000 B/dtk | 0.0e+0 | 1 | ✅ lulus |
| Sisa waktu (10 MB pada 2,5 MB/dtk) | 4 dtk | 4 dtk | 0.0e+0 | 0 | ✅ lulus |
| Tanda tangan manifest sah diterima; manifest diubah 1 karakter ditolak | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| URL rilis GitHub dipatok ke tag yang sama dengan manifest | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |

## 32. Penampang: label elevasi grid per interval tidak hilang pada penampang tinggi

| Uji | Nilai seharusnya | Hasil MineGeo | Deviasi | Toleransi | Status |
|---|---|---|---|---|---|
| Grid elevasi per 2 m: semua garis berlabel kecuali tepi bingkai & tepat di Z ujung (470, 600) | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Label grid elevasi bawah (472–532 m) tetap ada | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |

## 33. Offset / Expand string (jenjang, berm, jarak, ke elevasi, ke DTM) & konversi kemiringan

| Uji | Nilai seharusnya | Hasil MineGeo | Deviasi | Toleransi | Status |
|---|---|---|---|---|---|
| Jenjang H 10 m, lereng 60°: jarak datar = H / tan 60° | 5.7735026919 m | 5.7735026919 m | 0.0e+0 | 1e-9 | ✅ lulus |
| Jenjang naik: Z crest = 110 | 110 m | 110 m | 0.0e+0 | 1e-9 | ✅ lulus |
| Jenjang naik → deskripsi otomatis "crest" | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Berm 6 m: geser 6 m, Z tetap | 6 m | 6 m | 0.0e+0 | 1e-9 | ✅ lulus |
| Berm (naik) → deskripsi "toe" | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Jenjang turun ke dalam: luas toe = 80² | 6400 m² | 6400 m² | 0.0e+0 | 0.000001 | ✅ lulus |
| Jenjang turun: Z toe = 90 | 90 m | 90 m | 0.0e+0 | 1e-9 | ✅ lulus |
| Rasio 1,5H:1V: jarak datar = 15 m | 15 m | 15 m | 0.0e+0 | 1e-9 | ✅ lulus |
| Jarak 10 m, Z ikut grade 8 % turun: ΔZ = −0,8 | 99.2 m | 99.2 m | 0.0e+0 | 1e-9 | ✅ lulus |
| Ke elevasi 120 (lereng 45°): titik Z 100 bergeser 20 m | -20 m | -20 m | 3.6e-15 | 1e-9 | ✅ lulus |
| Ke elevasi 120: titik Z 110 bergeser 10 m | -10 m | -10 m | 1.8e-15 | 1e-9 | ✅ lulus |
| Ke elevasi: semua titik hasil di Z 120 | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Ke DTM (lereng 45° naik): jarak = 10 / (1 − 0,2) = 12,5 m | -12.5 m | -12.5 m | 1.8e-14 | 0.000001 | ✅ lulus |
| Ke DTM: Z hasil tepat di permukaan | 102.5 m | 102.5 m | 1.4e-14 | 0.000001 | ✅ lulus |
| Ke DTM turun (string di atas DTM): Z hasil di permukaan | 101.666666667 m | 101.666666667 m | 0.0e+0 | 0.000001 | ✅ lulus |
| Garis terbuka: lipatan di sudut cekung dibuang | benar [[0,3,0,""],[7,3,0,""],[7,10,0,""]] | benar [[0,3,0,""],[7,3,0,""],[7,10,0,""]] | 0.0e+0 | 0 | ✅ lulus |
| Konversi 65° → % (tan 65° × 100) | 214.450692051 % | 214.450692051 % | 0.0e+0 | 1e-9 | ✅ lulus |
| Konversi 1,5H:1V → derajat | 33.690067526 ° | 33.690067526 ° | 0.0e+0 | 1e-9 | ✅ lulus |
| Ketik di baris perintah: h12 → jenjang 12, 8% → grade, 1.5h → H:V | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Selang-seling jenjang ⇄ berm | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |

## 34. Style per layer (ikut project / style layer sendiri / warna polos)

| Uji | Nilai seharusnya | Hasil MineGeo | Deviasi | Toleransi | Status |
|---|---|---|---|---|---|
| Ikut project: warna dari style project | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Style layer sendiri: edit hanya mengubah layer itu | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Style project tidak berubah oleh edit style layer | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Edit style project tidak mengubah layer dengan style sendiri | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Warna layer polos: style diabaikan | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Mode warna global "layer" hanya untuk layer ikut project; style layer tetap dipakai | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |

## 35. Desain jalan lengkap: parameter kendaraan & kecepatan, alinemen busur, superelevasi, penampang berjenjang, koridor, profil

| Uji | Nilai seharusnya | Hasil MineGeo | Deviasi | Toleransi | Status |
|---|---|---|---|---|---|
| Lebar jalan 2 lajur = 3,5 × lebar HD785 (5,53 m) | 19.36 m | 19.36 m | 0.0e+0 | 0.006 | ✅ lulus |
| R min memenuhi V = √(127 R (e + f)) ≥ kecepatan rencana | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Tinggi tanggul = ½ diameter ban (2,7 m) | 1.35 m | 1.35 m | 0.0e+0 | 1e-9 | ✅ lulus |
| Nilai manual menimpa otomatis (lebar 25, R min 60) & otomatis tetap tersimpan | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Kecepatan lebih tinggi → R min lebih besar | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| SSD = 0,278·V·t + V²/(254(f+G)) (V 40, t 2,5, f 0,3, G 0) | 48.7973753281 m | 48.7973753281 m | 0.0e+0 | 1e-9 | ✅ lulus |
| Panjang alinemen 90° (2 tangen 150 + busur π/2·50) | 378.53981634 m | 378.53981634 m | 0.0e+0 | 0.000001 | ✅ lulus |
| Titik tengah busur X | 185.355339059 m | 185.355339059 m | 0.0e+0 | 0.000001 | ✅ lulus |
| Titik tengah busur Y | 14.6446609407 m | 14.6446609407 m | 7.1e-15 | 0.000001 | ✅ lulus |
| Alinemen kontinu & halus (tanpa patahan: Δarah per 0,5 m ≤ 0,5/R) | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Superelevasi transisi: 2/3 di tangen | 25.8133333333 m | 25.8133333333 m | 0.0e+0 | 0.000001 | ✅ lulus |
| Superelevasi transisi: 1/3 di busur | 12.9066666667 m | 12.9066666667 m | 0.0e+0 | 0.000001 | ✅ lulus |
| Di tengah tikungan penampang miring satu bidang (gL = −gR, |g| = e) | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Di tangen jauh: crossfall normal punggung (kedua sisi turun nc) | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Laju superelevasi: R = R min → e maks; R besar → crossfall normal | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Penampang punya parit (sisi galian), tanggul (sisi timbunan), crest/toe jenjang & daylight | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Tinggi jenjang galian pertama | 10 m | 10 m | 0.0e+0 | 1e-9 | ✅ lulus |
| Kemiringan lereng galian = tan 60° | 1.73205080757  | 1.73205080757  | 4.4e-16 | 1e-9 | ✅ lulus |
| Lebar berm galian | 5 m | 5 m | 0.0e+0 | 1e-9 | ✅ lulus |
| Daylight kanan tepat di tanah | 139.653929614 m | 139.653929614 m | 5.7e-14 | 0.000001 | ✅ lulus |
| Daylight kiri tepat di tanah | 91.2017207643 m | 91.2017207643 m | 5.7e-14 | 0.000001 | ✅ lulus |
| Tinggi tanggul pengaman | 1.35 m | 1.35 m | 5.8e-15 | 1e-9 | ✅ lulus |
| Luas galian & timbunan > 0, tidak ada miss | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Daylight tidak ketemu: berhenti di titik terakhir (tanpa spike) & ditandai | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Elevasi tetap (galian): crest tepat di 110, 120 … (kelipatan interval, bukan tepi jalan + 10) | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Elevasi tetap (timbunan): toe / crest tepat di kelipatan 5 m di bawah jalan | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Lereng pertama < tinggi min (110 − 109,2 = 0,8 m < 1 m) → langsung ke elevasi 120 | 120 m | 120 m | 0.0e+0 | 1e-9 | ✅ lulus |
| Ramp 8 %: garis crest jenjang datar (Z konstan) di tiap elevasi (25 garis) | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Garis jenjang berhenti di tempat ramp memotong elevasinya | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Mode ikut jalan: crest 1 naik sejajar ramp (ΔZ ujung = 8 % × 400 m) | 32 m | 32 m | 1.4e-14 | 0.000001 | ✅ lulus |
| Feature line: CL, EOP kiri/kanan, CREST/TOE jenjang & daylight tersambung antar stasiun | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Tanpa spike: jarak titik berurutan feature line ≤ 40 m (maks 10.0 m) | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Volume kumulatif = total galian | 118674.987268 m³ | 118674.987268 m³ | 0.0e+0 | 1e-9 | ✅ lulus |
| DTM desain dari feature line (CDT) terbentuk | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Profil optimal: grade ≤ 8 % (maks 8.000 %) & ujung tetap | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Profil optimal lebih dekat ke tanah dari grade tetap | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Lengkung vertikal cembung: L = K·A = 100 m, elevasi di PVI = 110 − A·L/800 | 108.75 m | 108.75 m | 0.0e+0 | 1e-9 | ✅ lulus |
| Lengkung vertikal menyinggung tangen di PVC | 107.5 m | 107.5 m | 0.0e+0 | 1e-9 | ✅ lulus |

## 36. Rute jalan otomatis (Hybrid A*): titik akhir tercapai, grade, jari-jari, kontinu

| Uji | Nilai seharusnya | Hasil MineGeo | Deviasi | Toleransi | Status |
|---|---|---|---|---|---|
| Rute sampai titik akhir (X) | 400 m | 400 m | 5.7e-14 | 0.000001 | ✅ lulus |
| Rute sampai titik akhir (Y) | 700 m | 700 m | 0.0e+0 | 0.000001 | ✅ lulus |
| Z akhir = Z target | 771.494147519 m | 771.494147519 m | 0.0e+0 | 0.000001 | ✅ lulus |
| Panjang ≥ panjang minimum untuk grade (1433 ≥ 1429 m) → serpentin otomatis | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Grade maks ≤ 12 % (11.97 %) | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Jari-jari terkecil ≥ R switchback 15 m (15.0 m) | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Elemen rute (garis + busur) tersambung kontinu | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Menyambung ujung jalan lama: arah awal mengikuti jalan (90°) | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Titik awal = akhir → pesan galat jelas | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |

## 37. Desain jalan: perapian alinemen rute, penampang tanpa silang, DTM tanpa lubang, parit trapesium, profil lereng melintang, garis panduan

| Uji | Nilai seharusnya | Hasil MineGeo | Deviasi | Toleransi | Status |
|---|---|---|---|---|---|
| Jalur berliku kecil → tikungan semua ≥ R min 30 m (R terkecil 30.0 m, 22 tikungan) | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Ujung awal & akhir tetap di titik semula | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Alinemen halus tetap dekat jalur asli (simpangan maks 2.95 m ≤ 15 m) | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Pelurusan "kuat": lekukan kecil diganti garis lurus (5 → 0 tikungan), geser maks 11.9 m ≤ 1 lebar jalan | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Pelurusan: ujung awal & akhir tetap | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Pelurusan "tidak": alinemen tetap mengikuti lekukan | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Kemiringan melintang & pelebaran berubah mulus di tikungan berbalik (lompatan maks 1.4e-4 per 5 cm) | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Setiap titik lereng milik as jalan terdekatnya — tidak menyeberang ke kaki serpentin / pusat tikungan (0 dari 1578 melanggar) | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Feature line tanpa lipatan / silang diri (0) | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Garis daylight menyambung utuh (1 garis tertutup mengelilingi koridor) | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Titik daylight tepat di tanah (selisih maks 0.000 m; 96 titik di garis engsel memakai Z desain, 32 titik bersama / menempel garis jenjang) | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Garis jenjang halus — tidak ada patahan tajam (belokan maks 4.7° per titik) | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| DTM desain menutup koridor tanpa lubang (600/600 titik acak di dalam penampang tertutup segitiga) | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Lebar dasar parit | 1 m | 1 m | 0.0e+0 | 1e-9 | ✅ lulus |
| Kedalaman parit | 1 m | 1 m | 0.0e+0 | 1e-9 | ✅ lulus |
| Lebar atas parit | 3 m | 3 m | 0.0e+0 | 1e-9 | ✅ lulus |
| Lebar dasar 0 → parit bentuk V (tanpa titik dasar kedua) | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Kemiringan melintang tanah terbaca (kiri naik 0,9, kanan turun 0,9) | 0.9  | 0.9  | 0.0e+0 | 1e-9 | ✅ lulus |
| Lereng curam: profil sadar-lereng menurunkan jalan sehingga timbunan menggantung hilang (31 → 0 stasiun tanpa daylight) | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Rute dengan garis panduan mengikuti garis (jarak maks 12.4 m vs tanpa panduan 166.4 m) | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Rute hasil Hybrid A* dirapikan (alinemen PI, busur ≥ R min) | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |

## 38. Desain jalan: perbaikan otomatis (hanya bila diizinkan) — lereng tanpa berm / dinding penahan pada tanah curam

| Uji | Nilai seharusnya | Hasil MineGeo | Deviasi | Toleransi | Status |
|---|---|---|---|---|---|
| Tanah 33°: lereng berjenjang tidak bertemu tanah (tanpa cadangan → ditandai miss) | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Tanah 33°: cadangan lereng tanpa berm 37° menyentuh tanah (flat, daylight 33.6 m) | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Tanah 33°: kemiringan lereng tanpa berm = tan 37° | 0.753554050103  | 0.753554050103  | 1.1e-16 | 0.000001 | ✅ lulus |
| Tanah 50°: dinding penahan sampai tanah (wall, tinggi 25.5 m) | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Tanah 50°: kemiringan dinding = tan 70° | 2.74747741945  | 2.74747741945  | 4.4e-16 | 0.000001 | ✅ lulus |
| Sudut dinding 0 → tidak ada dinding, lereng tetap ditandai tidak bertemu tanah | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Tinggi timbunan maks 30 m: timbunan 109 m (tanpa batas) → 12.1 m (wall), tetap menyentuh tanah | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Lereng curam bergelombang: 81 penampang dinding, 0 tanpa daylight, 0 deretan pendek terapit dinding | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Peringatan dinding penahan menyebut stasiun | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Garis puncak dinding penahan dibuat (1 string) | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| DTM desain dengan dinding penahan terbentuk, tanpa breakline bersilangan di sisi dinding (2132 segitiga) | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Daerah desain berhenti di dekat daylight (0 titik di luar jangkauan masih di dalam) | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Lereng 40°: profil memilih jalan masuk penuh ke bukit (0 penampang perlu dinding / tanpa berm) | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |

## 39. Analisa earthwork & geoteknik jalan: kelas lereng, FK timbunan, neraca tanpa alat angkut, tempat buang, mass haul

| Uji | Nilai seharusnya | Hasil MineGeo | Deviasi | Toleransi | Status |
|---|---|---|---|---|---|
| FK lereng tak hingga φ35° / β37° (kering) | 0.929206787641  | 0.929206787641  | 0.0e+0 | 1e-12 | ✅ lulus |
| Sudut aman maks φ35° FK 1,3 | 28.3078462946 ° | 28.3078462946 ° | 3.6e-15 | 1e-9 | ✅ lulus |
| Faktor jenuh γ'/γsat | 0.5095  | 0.5095  | 0.0e+0 | 1e-12 | ✅ lulus |
| Sudut keseluruhan jenjang = overallAngle mesin jalan | 28.693296342 ° | 28.693296342 ° | 0.0e+0 | 1e-9 | ✅ lulus |
| Rentang stasiun: celah ≤ 2 digabung | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Lereng 20 %: semua kelas "seimbang" (300 m), tanpa zona galat, putusan bisa | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Neraca lokal: dipakai + dibuang + tanpa tempat = galian × faktor | 8659.25125206 m³ | 8659.25125206 m³ | 1.5e-11 | 0.00866025125205618 | ✅ lulus |
| Neraca lokal: dipakai + kurang = timbunan yang bisa dibangun | 7634.34724158 m³ | 7634.34724158 m³ | 0.0e+0 | 0.007635347241584724 | ✅ lulus |
| Mass haul: ordinat akhir = galian × faktor − timbunan | 1024.90401047 m³ | 1024.90401047 m³ | 1.4e-11 | 0.00866025125205618 | ✅ lulus |
| Jarak dorong 10 m → 300 m: galian terpakai naik (236 → 14208 m³) | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Dengan alat angkut: jarak angkut rata-rata mass haul > 0 (83 m) | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Lereng 70 %: kelas wajib angkut 300 m, putusan "TIDAK BISA" tanpa alat angkut | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Lereng 50°: zona menggantung 300 m, 2694949 m³ timbunan tidak dihitung, temuan galat | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| FK alas timbunan di tanah 33° | 1.07822505549  | 1.07822505549  | 6.7e-16 | 0.03 | ✅ lulus |
| Tanah 33°: zona "alas timbunan tidak stabil" + temuan undakan kunci | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Batter 37° dengan φ35° → peringatan FK lereng tunggal < 1,1 | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| φ 40° → batter 37° aman | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Tempat buang stabil ditemukan di sisi bawah (61 stasiun, jarak 36–36 m) | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Jarak dorong 20 m: tempat buang di 45 m tidak terjangkau → zona "tanpa tempat buang" | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Profil tanpa timbunan: tidak layak hanya dekat ujung terkunci (27 stasiun, sta 35 / 210), luas timbunan sta 100–200 0.00 m² | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Kelandaian maks terlalu kecil → stasiun tidak layak dilaporkan (61) | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |

## 40. Rekomendasi geometri lereng galian & timbunan (Bishop disederhanakan, lereng tak hingga, Modified Ritchie)

| Uji | Nilai seharusnya | Hasil MineGeo | Deviasi | Toleransi | Status |
|---|---|---|---|---|---|
| Bishop: c = 0, φ 35°, lereng 2H:1V ≈ lereng tak hingga tan35/tan26,57 | 1.40041507642  | 1.41366318702  | 1.3e-2 | 0.05 | ✅ lulus |
| Bishop: φ = 0, β 60°, c 20 kPa, γ 18, H 10 m vs grafik Taylor (Ns 0,191) | 0.581733566027  | 0.54794448952  | 3.4e-2 | 0.06 | ✅ lulus |
| Timbunan φ35°: batter 32° (FK 1.12 ≥ 1,1), berm 3 m, keseluruhan 27.8° (FK 1.33 ≥ 1,3) | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Timbunan jenuh lebih landai (17.5° < 32°) | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Galian 5 material, jenjang 10 m, tinggi 40 m: FK tunggal ≥ 1,1, keseluruhan ≥ 1,3, berm ≥ minimum (softsoil 35°/17.5 m/17.5°; hardsoil 55°/10.5 m/29.7°; xw 60°/6.5 m/39.2°; mw 70°/6.5 m/44.6°; fresh 80°/6.5 m/50.4°) | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Berm minimum batuan = Modified Ritchie 0,2·H + 4,5 | 7.5 m | 7.5 m | 0.0e+0 | 1e-12 | ✅ lulus |
| Galian makin tinggi → sudut keseluruhan tidak makin curam (40 m 29.7° → 100 m 24.4°) | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Galian jenuh lebih landai (keseluruhan 14.9° < 29.7°) | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Material sangat lemah → tidak ada rekomendasi, pesan alasan | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Parameter galian 60°/5 m di tanah lunak dinilai tidak aman (FK tunggal 0.74) | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |

## 41. Tinjauan desain jalan tambang: kelandaian, jari-jari, lebar, tanggul, jarak antar kaki, jarak pandang

| Uji | Nilai seharusnya | Hasil MineGeo | Deviasi | Toleransi | Status |
|---|---|---|---|---|---|
| Kelandaian 15 % sepanjang 100 m → zona > 12 % (95 m), temuan galat + rekomendasi rute ulang | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Kelandaian maks terbaca | 15 % | 15 % | 0.0e+0 | 0.1 | ✅ lulus |
| Kelandaian 11 % → hanya peringatan batas perusahaan (10 %), bukan pelanggaran 12 % | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Landai 11 % menerus 700 m → saran bagian landai pemulihan | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Tikungan R 12 m < R min HD785 24 m → galat jari-jari | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Tikungan R = R min kendaraan → memenuhi | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Lebar 15.36 m < 3,5 × lebar truk & tanggul 0,5 m < ½ ban → galat + rekomendasi nilai otomatis | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Tanpa tanggul → galat | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Nilai otomatis kendaraan → lebar & tanggul memenuhi | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Kaki tikungan balik terpisah 45 m → zona "kaki terlalu dekat" (37 pasangan) | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Kaki terpisah 250 m → tidak ada temuan jarak antar kaki | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Tikungan R 40 m dengan galian sisi dalam, 50 km/jam (SSD 98 m) → peringatan jarak pandang | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Putusan: ada pelanggaran → tidak ok | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |

## 42. Luas tidak berubah (Z1 = Z2) pada volume DTM vs DTM: tidak dihitung ganda ke cut & fill

| Uji | Nilai seharusnya | Hasil MineGeo | Deviasi | Toleransi | Status |
|---|---|---|---|---|---|
| Luas tidak berubah (x 30–60 m) | 3000 m² | 3000 m² | 0.0e+0 | 0.000001 | ✅ lulus |
| Luas CUT (x 60–100 m) | 4000 m² | 4000 m² | 0.0e+0 | 0.000001 | ✅ lulus |
| Luas FILL (x 0–30 m) | 3000 m² | 3000 m² | 0.0e+0 | 0.000001 | ✅ lulus |
| Cut + fill + tidak berubah = luas total | 10000 m² | 10000 m² | 0.0e+0 | 0.000001 | ✅ lulus |
| Volume cut tidak berubah oleh pemisahan luas | 7000 m³ | 7000 m³ | 1.8e-12 | 0.000001 | ✅ lulus |
| Volume fill tidak berubah oleh pemisahan luas | 2500 m³ | 2500 m³ | 0.0e+0 | 0.000001 | ✅ lulus |
| Luas miring tidak berubah (P1 = P2) | 3002.71377257 m² | 3002.71377257 m² | 0.0e+0 | 0.000001 | ✅ lulus |
| Dengan batas: luas tidak berubah | 2700 m² | 2700 m² | 0.0e+0 | 0.000001 | ✅ lulus |
| Dengan batas: cut + fill + tidak berubah = luas | 8100 m² | 8100 m² | 0.0e+0 | 0.000001 | ✅ lulus |
| DTM identik: semua luas tidak berubah | 10000 m² | 10000 m² | 0.0e+0 | 0.000001 | ✅ lulus |
| DTM identik: luas cut = fill = 0, volume 0 | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Metode grid: cut + fill + tidak berubah = luas | 10000 m² | 10000 m² | 0.0e+0 | 0.000001 | ✅ lulus |

## 43. Solid: perbaikan (titik kembar, arah normal, lubang), pisah / gabung, solid di antara 2 permukaan

| Uji | Nilai seharusnya | Hasil MineGeo | Deviasi | Toleransi | Status |
|---|---|---|---|---|---|
| Kubus "sup segitiga" (titik tidak dibagi) terdeteksi tidak tertutup | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Weld: 36 titik → 8 titik | 8 titik | 8 titik | 0.0e+0 | 0 | ✅ lulus |
| Weld: kubus tertutup rapat | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Perbaiki: tertutup rapat kembali | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Perbaiki: volume kubus | 1000 m³ | 1000 m³ | 1.1e-13 | 1e-9 | ✅ lulus |
| Perbaiki: 1 lubang ditutup | 1 lubang | 1 lubang | 0.0e+0 | 0 | ✅ lulus |
| Perbaiki: volume bertanda positif (normal ke luar) | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Solid terbalik dibalik otomatis | 1000 m³ | 1000 m³ | 1.1e-13 | 1e-9 | ✅ lulus |
| Segitiga kembar dibuang | 12 segitiga | 12 segitiga | 0.0e+0 | 0 | ✅ lulus |
| Gabung 2 kubus lalu pisah: 2 bagian | 2 bagian | 2 bagian | 0.0e+0 | 0 | ✅ lulus |
| Gabung: volume total | 2000 m³ | 2000 m³ | 6.8e-13 | 1e-9 | ✅ lulus |
| Tepi terbuka: 1 cincin 4 titik | 4 titik | 4 titik | 0.0e+0 | 0 | ✅ lulus |
| Solid antara 2 DTM: bagian A di atas B | 7000 m³ | 7000 m³ | 2.7e-12 | 0.000001 | ✅ lulus |
| Solid antara 2 DTM: bagian B di atas A | 2500 m³ | 2500 m³ | 4.5e-13 | 0.000001 | ✅ lulus |
| Solid antara 2 DTM: keduanya tertutup rapat | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Dengan batas: volume atas = volume eksak | 5400 m³ | 5400 m³ | 3.6e-12 | 0.000001 | ✅ lulus |
| Solid DTM ke elevasi 90 (prisma miring) | 115000 m³ | 115000 m³ | 1.6e-10 | 0.000001 | ✅ lulus |
| Solid DTM ke elevasi: tertutup, tidak ada bagian bawah | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |

## 44. Hapus objek duplikat / bertumpuk pada layer

| Uji | Nilai seharusnya | Hasil MineGeo | Deviasi | Toleransi | Status |
|---|---|---|---|---|---|
| Garis kembar (terbalik & polygon diputar) ditemukan | 2 objek | 2 objek | 0.0e+0 | 0 | ✅ lulus |
| Titik mandiri di vertex garis | 4 titik | 4 titik | 0.0e+0 | 0 | ✅ lulus |
| Titik mandiri kembar | 1 titik | 1 titik | 0.0e+0 | 0 | ✅ lulus |
| Vertex berurutan kembar | 1 titik | 1 titik | 0.0e+0 | 0 | ✅ lulus |
| Objek terhapus seluruhnya (2 garis + 2 objek titik) | 4 objek | 4 objek | 0.0e+0 | 0 | ✅ lulus |
| Sisa objek di layer | 5 objek | 5 objek | 0.0e+0 | 0 | ✅ lulus |
| Garis beda Z (10,5) tidak dianggap kembar | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Titik unik (60,60) tetap ada | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Vertex dobel dibuang (4 → 3 titik) | 3 titik | 3 titik | 0.0e+0 | 0 | ✅ lulus |
| Dijalankan ulang: tidak ada duplikat tersisa | 0 item | 0 item | 0.0e+0 | 0 | ✅ lulus |
| Opsi Z: beda Z 0,5 m bukan duplikat | 0 titik | 0 titik | 0.0e+0 | 0 | ✅ lulus |
| Opsi tanpa Z: dianggap duplikat | 1 titik | 1 titik | 0.0e+0 | 0 | ✅ lulus |
| Opsi nomor string sama: beda nomor tidak dihapus | 0 objek | 0 objek | 0.0e+0 | 0 | ✅ lulus |
| Per layer: antar layer tidak dibandingkan | 0 objek | 0 objek | 0.0e+0 | 0 | ✅ lulus |
| Antar layer: ditemukan | 1 objek | 1 objek | 0.0e+0 | 0 | ✅ lulus |

## 45. Solid boolean (irisan, kurangi, gabung), belah dengan elevasi / DTM, irisan solid pada penampang

| Uji | Nilai seharusnya | Hasil MineGeo | Deviasi | Toleransi | Status |
|---|---|---|---|---|---|
| Irisan 2 kubus bergeser (5,5,5) | 125 m³ | 125 m³ | 1.4e-14 | 1e-9 | ✅ lulus |
| A − B | 875 m³ | 875 m³ | 2.3e-13 | 1e-9 | ✅ lulus |
| A ∪ B | 1875 m³ | 1875 m³ | 0.0e+0 | 1e-9 | ✅ lulus |
| Hasil boolean tertutup rapat & normal ke luar | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Uji volume V(A)+V(B) = V(A∪B)+V(A∩B) | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Sisi berimpit persis: irisan | 500 m³ | 500 m³ | 5.7e-14 | 1e-9 | ✅ lulus |
| Sisi berimpit persis: kurangi | 500 m³ | 500 m³ | 5.7e-14 | 1e-9 | ✅ lulus |
| Sisi berimpit persis: gabung | 1500 m³ | 1500 m³ | 0.0e+0 | 1e-9 | ✅ lulus |
| Tidak beririsan: hasil kosong | 0 m³ | 0 m³ | 0.0e+0 | 1e-9 | ✅ lulus |
| Belah dengan elevasi: bagian atas | 670 m³ | 670 m³ | 1.1e-12 | 1e-9 | ✅ lulus |
| Belah dengan elevasi: bagian bawah | 330 m³ | 330 m³ | 1.1e-12 | 1e-9 | ✅ lulus |
| Belah dengan DTM miring: di atas | 450 m³ | 450 m³ | 5.7e-14 | 1e-9 | ✅ lulus |
| Belah dengan DTM miring: di bawah | 550 m³ | 550 m³ | 0.0e+0 | 1e-9 | ✅ lulus |
| Solid dengan sisi bersinggungan disiapkan menjadi manifold | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Irisan solid bersinggungan = volume eksak di batas yang sama | 800 m³ | 800 m³ | 2.3e-13 | 0.000001 | ✅ lulus |
| Penampang lurus melalui kubus: luas irisan | 100 m² | 100 m² | 0.0e+0 | 1e-9 | ✅ lulus |
| Penampang mulai di dalam solid: irisan ditutup di ujung | 50 m² | 50 m² | 0.0e+0 | 1e-9 | ✅ lulus |
| Penampang diagonal: luas irisan = 10·√200 | 141.421356237 m² | 141.421356237 m² | 0.0e+0 | 1e-9 | ✅ lulus |
| Penampang polyline berbelok di dalam solid | 100 m² | 100 m² | 0.0e+0 | 1e-9 | ✅ lulus |
| Kubus berongga (A − kubus dalam): volume | 784 m³ | 784 m³ | 1.1e-13 | 1e-9 | ✅ lulus |
| Penampang kubus berongga: rongga dikurangkan | 64 m² | 64 m² | 0.0e+0 | 1e-9 | ✅ lulus |
| Irisan penampang pada hasil gabung A ∪ B (100 + 100 − 25) | 175 m² | 175 m² | 0.0e+0 | 0.000001 | ✅ lulus |

## 46. Bahasa tampilan (i18n tahap 1): kamus Inggris lengkap untuk menu & toolbar, fallback Indonesia

| Uji | Nilai seharusnya | Hasil MineGeo | Deviasi | Toleransi | Status |
|---|---|---|---|---|---|
| Teks menu, toolbar & t() literal yang belum ada di kamus Inggris | 0 teks | 0 teks | 0.0e+0 | 0 | ✅ lulus |
| Jumlah teks UI tahap 1 terdeteksi (≥ 370) | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Tidak ada terjemahan kosong | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Bahasa Indonesia: teks tetap | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Bahasa Inggris: teks diterjemahkan | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Bahasa Inggris: teks yang belum ada di kamus tampil apa adanya (fallback) | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Isian {nama} diganti | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Teks layar: pola angka (12 segmen • 340 titik) | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Teks layar: akhiran titik dua ikut | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Teks layar: deskripsi alat & prompt baris perintah diterjemahkan | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Kamus tahap 2 (≥ 900 teks) | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Kamus tahap 3 (≥ 2000 teks, dialog actions.js) | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Teks layar: pola toast dengan nilai (DTM dibuat …) | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Teks layar: isi grup yang ada di kamus ikut diterjemahkan | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Semua pola valid (berjangkar, $n ≤ jumlah grup, pola tahap 3 punya literal saringan) | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Awalan kamus + pesan galat: keduanya diterjemahkan | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Awalan kamus + pesan sistem asing: awalan diterjemahkan, pesan apa adanya | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Awalan bukan kunci kamus (data pengguna): tidak disentuh | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Petunjuk pilih objek per potongan | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Pola baru: pratinjau galat, "Ada:" kosong, string tampil, elevasi | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Kode bahasa tidak dikenal → Indonesia | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |

## 47. Desain jalan: sambungan garis lereng (daylight menempel tepi jalan, jenjang berakhir di daylight, sejajar jalan)

| Uji | Nilai seharusnya | Hasil MineGeo | Deviasi | Toleransi | Status |
|---|---|---|---|---|---|
| [ikut jalan] daylight tidak memotong tepi jalan / tanggul / parit (0 perpotongan) | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| [ikut jalan] garis jenjang tidak menembus daylight (0 perpotongan) | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| [ikut jalan] ujung garis jenjang menyambung ke daylight / tepi jalan / garis jenjang lain (0 dari 48 ujung menggantung) | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| [ikut jalan] ujung jenjang di daylight = titik bersama (44 titik, 0 beda Z) | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| [ikut jalan] DTM desain tanpa breakline bersilangan (0 galat) | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| [ikut jalan] garis jenjang sejajar jalan lurus (simpang maks 1.86°) | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| [elevasi tetap] daylight tidak memotong tepi jalan / tanggul / parit (0 perpotongan) | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| [elevasi tetap] garis jenjang tidak menembus daylight (0 perpotongan) | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| [elevasi tetap] ujung garis jenjang menyambung ke daylight / tepi jalan / garis jenjang lain (0 dari 66 ujung menggantung) | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| [elevasi tetap] ujung jenjang di daylight = titik bersama (45 titik, 0 beda Z) | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| [elevasi tetap] DTM desain tanpa breakline bersilangan (0 galat) | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| [elevasi tetap, berm meruncing] daylight tidak memotong tepi jalan / tanggul / parit (0 perpotongan) | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| [elevasi tetap, berm meruncing] garis jenjang tidak menembus daylight (0 perpotongan) | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| [elevasi tetap, berm meruncing] ujung garis jenjang menyambung ke daylight / tepi jalan / garis jenjang lain (0 dari 72 ujung menggantung) | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| [elevasi tetap, berm meruncing] ujung jenjang di daylight = titik bersama (51 titik, 0 beda Z) | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| [elevasi tetap, berm meruncing] DTM desain tanpa breakline bersilangan (0 galat) | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| [elevasi tetap, berm meruncing] tiap garis jenjang datar (beda Z maks 0.0000 m) | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| [elevasi tetap, berm meruncing] berm meruncing menyatu ke tepi jalan (12 ujung garis jenjang tepat di tepi jalan) | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| [elevasi tetap, berm meruncing] volume wajar dibanding cara lama (97.5 %) | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |

## 48. Ekspresi titik: deskripsi dengan rumus & templat {…}

| Uji | Nilai seharusnya | Hasil MineGeo | Deviasi | Toleransi | Status |
|---|---|---|---|---|---|
| Variabel jarak kumulatif (titik 3) | 15 m | 15 m | 0.0e+0 | 1e-9 | ✅ lulus |
| Variabel grade dari titik sebelumnya (titik 2) | 20 % | 20 % | 0.0e+0 | 1e-9 | ✅ lulus |
| Variabel az ke titik berikut (titik 2, arah utara) | 0 ° | 0 ° | 0.0e+0 | 1e-9 | ✅ lulus |
| Variabel layer, sn, xp/zn | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Deskripsi rumus: "TOE_" + pad(i,3) | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Deskripsi rumus: d + "_" + fmt(z,1) | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Deskripsi rumus bersyarat: z > 100 ? "ATAS" : "BAWAH" / if() | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Fungsi teks left/right/mid/len/contains/concat | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Templat {…}: TOE_{pad(i,3)} STA {jarak:1} {layer} | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Templat: teks biasa tanpa {} tetap | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Templat: {{ }} = kurung kurawal biasa, kondisi berisi ":" tidak dianggap desimal | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Templat salah memberi pesan jelas ("{z +}: ekspresi belum lengkap") | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Ekspresi tetap aman: akses ".nama" ditolak (angka tidak valid di ".length") | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Increment lintas string menurut nomor string (mulai 10, langkah 5): 1:P010,P015 | 2:P020,P025,P030 | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Increment hanya titik yang memenuhi kondisi, urutan pilih, mulai ulang per objek: 2:T1,CREST,T2 | 1:T1,T2 | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| incnum: P009+1 → P010, BM-001+5 → BM-006, BM+1 → BM1 | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Nomor urut dipakai di rumus Z (z + no, langkah 0,5) | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |

## 49. Profil dihaluskan: naik-turun pendek hilang, jenjang elevasi tetap lurus di jalan lurus

| Uji | Nilai seharusnya | Hasil MineGeo | Deviasi | Toleransi | Status |
|---|---|---|---|---|---|
| Naik-turun hilang di luar 300 m ujung (8 → 0 pembalikan grade) | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Ujung awal tetap | 100 m | 100.000000309 m | 3.1e-7 | 0.000001 | ✅ lulus |
| Ujung akhir tetap | 140.939496501 m | 140.939496834 m | 3.3e-7 | 0.000001 | ✅ lulus |
| Grade tidak melebihi batas (3.38 % ≤ 14,6 %) | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Kecenderungan panjang (grade 3 %) tetap (simpangan 0.37 m < 1,5 m) | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Garis jenjang dengan profil gigi gergaji berkelok (simpangan 7.82 m) | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Garis jenjang dengan profil dihaluskan lurus (simpangan 0.10 m, 29 garis) | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |

## 50. Jenjang elevasi tetap di tikungan tajam: kontur permukaan gabungan (tanpa kait, tanpa garis bersilang)

| Uji | Nilai seharusnya | Hasil MineGeo | Deviasi | Toleransi | Status |
|---|---|---|---|---|---|
| Garis jenjang tidak saling memotong (0 perpotongan, 22 garis) | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Tanpa kait / ujung lancip (belokan > 150° dalam 12 m: 0) | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Garis jenjang tetap datar (beda Z maks 0.0000 m) | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| DTM desain tanpa breakline bersilangan (0 galat) | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Setiap ujung crest / toe tersambung tepat (≤ 1 mm) ke daylight / tepi jalan / garis jenjang (0 dari 72 ujung lepas) | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Di ruas lurus kontur berimpit garis templat (median 2.7 cm, persentil 90 8.7 cm, 210 titik) | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |

## 51. Garis jenjang menyerong terhadap jalan: ukur serong & pengaruh ke sudut muka / berm

| Uji | Nilai seharusnya | Hasil MineGeo | Deviasi | Toleransi | Status |
|---|---|---|---|---|---|
| Ikut elevasi jalan: garis jenjang sejajar jalan (serong persentil 95: galian 0.0°, timbunan 0.0°) | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Elevasi tetap pada jalan naik-turun: garis jenjang menyerong terukur (46 % panjang timbunan > 10°, persentil 95 27.4°) | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Serong 30°: muka timbunan 34° sebenarnya | 37.9134324606 ° | 37.9134324606 ° | 0.0e+0 | 1e-9 | ✅ lulus |
| Serong 30°: berm 3 m sebenarnya | 2.59807621135 m | 2.59807621135 m | 0.0e+0 | 1e-9 | ✅ lulus |

## 52. Desain jalan: profil K wajib, utamakan tanah asli (full bench, timbunan dari galian terdekat), geser ke bukit, tanggul trapesium

| Uji | Nilai seharusnya | Hasil MineGeo | Deviasi | Toleransi | Status |
|---|---|---|---|---|---|
| Sebelum: lengkung dipendekkan (29 dari 29 PVI) | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Sesudah fitVerticalK: semua lengkung memenuhi K (0 dipendekkan, 29 → 7 PVI) | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Ujung awal profil tetap | 100 m | 100 m | 0.0e+0 | 1e-9 | ✅ lulus |
| Ujung akhir profil tetap | 148 m | 148 m | 0.0e+0 | 1e-9 | ✅ lulus |
| Grade tidak naik karena penggabungan (20.0 % → 14.0 %) | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Profil hasil tanpa naik-turun pendek (0 pembalikan grade) | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Galian sta 100 dipakai di penampang sama dulu | 10 m³ | 10 m³ | 0.0e+0 | 1e-9 | ✅ lulus |
| Timbunan sta 50 dari galian terdekat (sta 100 sisa 20 + sta 0 40) | 60 m³ | 60 m³ | 0.0e+0 | 1e-9 | ✅ lulus |
| Timbunan sta 400 di luar 250 m dari sisa galian → borrow | 60 m³ | 60 m³ | 0.0e+0 | 1e-9 | ✅ lulus |
| Sisa galian (buangan) | 60 m³ | 60 m³ | 0.0e+0 | 1e-9 | ✅ lulus |
| Full bench: tepi luar di atas tanah pada lereng 70 % berkurang (940 m → 255 m) | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Timbunan berkurang (241405 → 153423 m³) | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Alokasi terdekat ada (88 pemindahan, borrow 14586 m³, iterasi 7) | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Grade ≤ 10 % (9.57 %) | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Geser ke arah bukit (kiri, +) sejauh yang dibutuhkan (15.0 m ≥ 14,6 m) | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Ujung awal & akhir tidak bergeser | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Batas geser dipatuhi & stasiun yang belum cukup dilaporkan (maks 10.0 m, 121 stasiun) | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Jalan di galian penuh (tepi bawah di tanah): tidak digeser | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Lebar bawah dari kemiringan (1 + 2·2/tan 33,69°) | 7 m | 7.00001532119 m | 1.5e-5 | 0.01 | ✅ lulus |
| Kemiringan dari lebar bawah (atan(2/2)) | 45 ° | 45 ° | 0.0e+0 | 0.000001 | ✅ lulus |
| Lebar bawah ≤ lebar atas → ditandai, pakai kemiringan | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Default (tanpa lebar atas) = tanggul segitiga lama 1 : 1,5 | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Penampang: EOP → BUND → BUNDT → BUNDO | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Lebar atas tanggul | 1.5 m | 1.5 m | 0.0e+0 | 1e-9 | ✅ lulus |
| Lebar bawah tanggul | 6.26701437038 m | 6.26701437038 m | 1.8e-15 | 1e-9 | ✅ lulus |
| Tinggi tanggul | 2 m | 2 m | 0.0e+0 | 1e-9 | ✅ lulus |
| String puncak luar tanggul (BUNDT) dibuat | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| DTM desain dengan tanggul trapesium tanpa breakline bersilangan (0 galat) | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |

## 53. Desain jalan ala Civil 3D: stasiun PVC/PVT/puncak/lembah & peralihan galian-timbunan, lereng bersyarat kedalaman, DTM batuan, lapisan perkerasan, navigasi stasiun bermasalah

| Uji | Nilai seharusnya | Hasil MineGeo | Deviasi | Toleransi | Status |
|---|---|---|---|---|---|
| PVC lengkung 1 di PVI − L/2 | 150 m | 150 m | 0.0e+0 | 1e-9 | ✅ lulus |
| Titik lembah lengkung 2 (x = −g1·L/(g2−g1)) | 415 m | 415 m | 0.0e+0 | 1e-9 | ✅ lulus |
| Daftar PVI untuk laporan grade | 4  | 4  | 0.0e+0 | 0 | ✅ lulus |
| Stasiun tepat di semua PVC / PVT / puncak / lembah | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Di lengkung vertikal stasiun lebih rapat (½ interval): 9 stasiun dalam 100 m | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Stasiun peralihan galian ↔ timbunan berpasangan (4) | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Pasangan peralihan berjarak 1 m dengan status galian/timbunan berbeda | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| DTM desain dengan stasiun tambahan tanpa breakline bersilangan (0 galat) | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Opsi mati: tanpa stasiun tambahan (31 < 49) | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Tanda stasiun geometri vertikal (PVC/PVT/puncak/lembah) | 6  | 6  | 0.0e+0 | 0 | ✅ lulus |
| Tanda G↔T di stasiun peralihan | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Daftar stasiun bermasalah: zona error masuk, info tidak; lompat ke stasiun terparah di rentang | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Titik batas batuan (CREST, rock) di sisi galian | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Muka batuan 75° | 75 ° | 75 ° | 1.4e-14 | 0.000001 | ✅ lulus |
| Titik batas tepat di permukaan batuan | 96.4248559619 m | 96.4248559619 m | 1.1e-13 | 0.001 | ✅ lulus |
| Berm di batas batuan 2 m (datar) | 2 m | 2 m | 0.0e+0 | 1e-9 | ✅ lulus |
| Di atas batuan lereng tanah 45° | 45 ° | 45 ° | 0.0e+0 | 0.000001 | ✅ lulus |
| Volume galian batuan dilaporkan (2827 m³ dari 42686 m³) | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| DTM desain dengan lereng batuan tanpa breakline bersilangan (0 galat) | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Lereng bersyarat dipakai di stasiun timbunan rendah (22/31), yang lebih tinggi pakai templat biasa | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Setiap stasiun: aturan kedalaman ⇔ timbunan 14° setinggi ≤ 1,5 m | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Galian dangkal memakai 34° | 31  | 31  | 0.0e+0 | 0 | ✅ lulus |
| Timbunan rendah memakai 14° | 14 ° | 14 ° | 5.3e-15 | 0.000001 | ✅ lulus |
| … dan tingginya ≤ 1,5 m | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Volume lapisan 1 = lebar × panjang × tebal | 1800 m³ | 1800 m³ | 0.0e+0 | 0.000001 | ✅ lulus |
| Volume lepas = padat × faktor | 2250 m³ | 2250 m³ | 0.0e+0 | 1e-9 | ✅ lulus |
| Tebal perkerasan total | 0.5 m | 0.5 m | 0.0e+0 | 1e-12 | ✅ lulus |
| Galian badan jalan bertambah sampai dasar perkerasan (jalan seluruhnya di galian: +lebar × panjang × tebal) | 3000 m³ | 2919.25619303 m³ | 8.1e+1 | 240 | ✅ lulus |

## 54. Edit citra / raster: potong, klip poligon, warna, transparansi tepi, gabung (mosaik), GeoTIFF / world file / .prj

| Uji | Nilai seharusnya | Hasil MineGeo | Deviasi | Toleransi | Status |
|---|---|---|---|---|---|
| GeoTIFF (deflate) dibaca ulang: selisih piksel | 0  | 0  | 0.0e+0 | 0 | ✅ lulus |
| GeoTIFF (deflate) pojok kiri-atas X | 500000 m | 500000 m | 0.0e+0 | 1e-9 | ✅ lulus |
| GeoTIFF (deflate) ukuran piksel | 0.5 m | 0.5 m | 0.0e+0 | 1e-12 | ✅ lulus |
| GeoTIFF (deflate) EPSG UTM 50S | 32750  | 32750  | 0.0e+0 | 0 | ✅ lulus |
| GeoTIFF (none) dibaca ulang: selisih piksel | 0  | 0  | 0.0e+0 | 0 | ✅ lulus |
| GeoTIFF (none) pojok kiri-atas X | 500000 m | 500000 m | 0.0e+0 | 1e-9 | ✅ lulus |
| GeoTIFF (none) ukuran piksel | 0.5 m | 0.5 m | 0.0e+0 | 1e-12 | ✅ lulus |
| GeoTIFF (none) EPSG UTM 50S | 32750  | 32750  | 0.0e+0 | 0 | ✅ lulus |
| World file ditulis → dibaca kembali (affine sama) | 0  | 0  | 0.0e+0 | 1e-9 | ✅ lulus |
| File .prj WGS 84 / UTM 50S (meridian 117°, false northing 10.000.000) | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Jendela piksel kotak potong | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Potong: piksel pertama = piksel (20,20) asli | 20  | 20  | 0.0e+0 | 0 | ✅ lulus |
| Potong: affine baru X0 | 500010 m | 500010 m | 0.0e+0 | 1e-9 | ✅ lulus |
| Klip poligon segitiga: piksel tersisa = luas / piksel² | 20800 px | 20800 px | 0.0e+0 | 1 | ✅ lulus |
| Pangkas tepi transparan setelah klip | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Bingkai hitam dibuat transparan (hanya dari tepi, hitam di tengah tetap) | 40000 px | 40000 px | 0.0e+0 | 0 | ✅ lulus |
| Semua hitam dibuat transparan | 40400 px | 40400 px | 0.0e+0 | 0 | ✅ lulus |
| Hitam-putih + negatif | 114  | 114  | 0.0e+0 | 1 | ✅ lulus |
| … tiga kanal sama | 114  | 114  | 0.0e+0 | 0 | ✅ lulus |
| Gabung 2 citra berdampingan: 300 × 100 px tanpa celah (0 piksel transparan) | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Gabung: nilai piksel ikut citra kedua di x = 500.200 | 100  | 100  | 0.0e+0 | 2 | ✅ lulus |
| Grid keluaran diperkecil bila melebihi batas piksel | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| GeoTIFF menolak citra berputar (harus diluruskan ke utara) | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |

## 55. Laporan grade jalan & tata letak: ruas grade, panjang per kelas, tanjakan menerus, CSV, teks proporsional

| Uji | Nilai seharusnya | Hasil MineGeo | Deviasi | Toleransi | Status |
|---|---|---|---|---|---|
| Ruas tangen 1: grade 5 % | 5 % | 5 % | 0.0e+0 | 0.000001 | ✅ lulus |
| Ruas tangen 2: grade 10 % | 10 % | 10 % | 0.0e+0 | 0.000001 | ✅ lulus |
| Ruas tangen 3: datar | 0 % | 0 % | 0.0e+0 | 0.000001 | ✅ lulus |
| Jumlah ruas (3 tangen + 2 lengkung) | 5  | 5  | 0.0e+0 | 0 | ✅ lulus |
| Panjang total semua kelas = panjang jalan | 900 m | 900 m | 0.0e+0 | 0.000001 | ✅ lulus |
| Panjang di atas batas perusahaan (8–12 %) ≈ tangen 10 % + bagian lengkung | 300 m | 265 m | 3.5e+1 | 40 | ✅ lulus |
| Grade maks | 10 % | 10 % | 2.3e-12 | 0.05 | ✅ lulus |
| Tanjakan menerus > 8 % (grade 8 % di lengkung sag sta 305 s.d. lengkung crest sta 570) | 265 m | 265 m | 0.0e+0 | 2 | ✅ lulus |
| Naik total | 45 m | 45 m | 0.0e+0 | 0.000001 | ✅ lulus |
| Tabel per 100 m: 10 baris (0 … 900) | 10  | 10  | 0.0e+0 | 0 | ✅ lulus |
| ΔZ terhadap tanah di sta 600 (PVI crest: Z = 145 − A·L/800) | 13.75 m | 13.75 m | 0.0e+0 | 0.000001 | ✅ lulus |
| Kelas: 9 % di atas batas perusahaan, 13 % di atas regulasi | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| CSV: tabel interval + ruas | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Data grafik ringkas ≤ 601 titik | 1  | 1  | 0.0e+0 | 0 | ✅ lulus |
| Profil tanpa PVI: satu ruas 7 % | 7 % | 7 % | 8.9e-16 | 0.000001 | ✅ lulus |
| Teks proporsional: ukuran awal ×1 | 1  | 1  | 0.0e+0 | 1e-12 | ✅ lulus |
| Kotak 2× lebih besar → teks 2× | 2  | 2  | 0.0e+0 | 1e-12 | ✅ lulus |
| Teks proporsional mati → ×1 | 1  | 1  | 0.0e+0 | 0 | ✅ lulus |
| Label lama tanpa opsi → tetap ×1 | 1  | 1  | 0.0e+0 | 0 | ✅ lulus |

## 56. DTM akhir (topo + desain jalan): garis situasi topo tetap utuh, desain persis, jaring valid

| Uji | Nilai seharusnya | Hasil MineGeo | Deviasi | Toleransi | Status |
|---|---|---|---|---|---|
| DTM akhir tanpa galat breakline (0) | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Segitiga topo asli di luar desain dipakai apa adanya (1704 dari 1991) | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Ruas garis situasi di luar desain yang hilang (dari 891) | 0  | 0  | 0.0e+0 | 0 | ✅ lulus |
| Z di luar desain (≥ 20 m dari tepi, 5872 titik) = topo asli | 0 m | 1.42108547152e-14 m | 1.4e-14 | 1e-9 | ✅ lulus |
| Z 3–20 m dari tepi desain sama dengan topo (≤ 1 cm) pada 606/612 titik (sisa: titik desain yang tidak tepat di tanah, mis. ujung jalan) | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Z di dalam desain (segitiga yang tidak menempel tepi, 627 titik) = DTM desain | 0 m | 0 m | 0.0e+0 | 1e-9 | ✅ lulus |
| Jaring valid: 0 segitiga gepeng, 0 sisi dipakai > 2 segitiga | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Luas DTM akhir = luas topo + desain di luar topo (tanpa tumpang-tindih / lubang) | 299799.190928 m² | 299799.190928 m² | 9.9e-10 | 0.5 | ✅ lulus |

## 57. Pengolah foto udara (ODM): argumen preset, skrip job, log & progres, status, diagnosa, GCP, CRS, DEM → TIN

| Uji | Nilai seharusnya | Hasil MineGeo | Deviasi | Toleransi | Status |
|---|---|---|---|---|---|
| Argumen standar: --project-path tanpa \ di akhir, --dsm --dtm, nama di akhir | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Argumen standar: --max-concurrency 7, resolusi 5 cm | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Preset cepat: --fast-orthophoto, tanpa DEM / dem-resolution | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Preset tinggi: pc-quality high, DTM bisa dimatikan, resolusi dibatasi ≥ 0,5 cm, --gcp | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Nama proyek berspasi ditolak (safeName menyarankan a_b) | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Argumen cmd: kutip untuk spasi, % digandakan, \ akhir digandakan | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Argumen dengan tanda kutip ditolak | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Skrip job Windows: win32env, prioritas di bawah normal, kode keluar lewat berkas sementara, tanpa run.bat | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Skrip job: matplotlib tanpa layar (MPLBACKEND=Agg) agar statistik & laporan PDF ODM dapat dibuat di proses latar | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Skrip job sh: argumen dikutip tunggal (termasuk kutip di dalam) | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Log: tahap berjalan opensfm, 3 tahap selesai, 87 foto, 1 peringatan | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Progres saat opensfm (bobot tahap 1–3 + 40 % opensfm) | 15.1 % | 15.1 % | 0.0e+0 | 0.05 | ✅ lulus |
| Progres naik terus (opensfm → openmvs) | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Galat terkumpul + saran (memori) | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Lanjutan: galat lama dibuang, selesai = 100 % | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Status: kode 0 selesai, kode 1 gagal, batal, pid hidup berjalan, pid mati terputus, belum mulai siap | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Galat hanya di tahap laporan PDF sesudah ortofoto → selesai (dengan peringatan), bukan gagal | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Galat di tahap ortofoto / DSM / OpenSfM tetap gagal | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Kode keluar dibaca dari "0\r\n" / "-1073741819 " | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Diagnosa: disk penuh & foto kurang | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Diagnosa log asli: hanya saran yang sesuai galat, hanya proses terakhir | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Hasil: ortofoto, DSM, DTM, laporan ditemukan; LAZ tidak | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| CRS: WGS84 UTM 50S, EPSG:32651, +proj=utm +zone=49 +south | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| GCP: 3 baris sah, 2 titik GCP, galat foto hilang & angka salah | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| GCP tanpa baris CRS ditandai | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Ringkasan foto: 61 foto, 60 GPS, zona 51 S, 20 MP, peringatan 1 foto tanpa GPS | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Ringkasan foto: luas cakupan (cembung) | 18000 m² | 18007.4465332 m² | 7.4e+0 | 180 | ✅ lulus |
| Perkiraan kebutuhan: RAM & disk masuk akal (300 foto 20 MP) | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| DEM → TIN: jumlah titik = piksel bernilai | 1980 titik | 1980 titik | 0.0e+0 | 0 | ✅ lulus |
| DEM → TIN: semua segitiga berlawanan jarum jam | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| DEM → TIN: Z bidang analitik di pusat segitiga | 0 m | 0.00000162760959199 m | 1.6e-6 | 0.0001 | ✅ lulus |
| DEM → TIN: lubang nodata tidak ditutup (luas < penuh) | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| DEM → TIN langkah 4: tepi kanan/bawah tetap ikut, jarak grid 2 m | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Langkah sampel untuk 25 juta piksel, maks 1 juta titik | 5  | 5  | 0.0e+0 | 0 | ✅ lulus |
| DEM utara-di-bawah (sy > 0): segitiga tetap berlawanan jarum jam | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Paket ODM dipatok: versi, ukuran, SHA-256 64 hex, URL rilis resmi OpenDroneMap | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |

## 58. Ruang kerja ODM: geodesi ENU, kamera OpenSfM & proyeksi titik ke foto, PLY, kualitas foto, GCP (impor, gcp_list.txt, pemeriksaan)

| Uji | Nilai seharusnya | Hasil MineGeo | Deviasi | Toleransi | Status |
|---|---|---|---|---|---|
| LLA → ECEF di (0°, 0°, 0): X = a WGS84 | 6378137.000 m | 6378137.000 m | 0.0e+0 | 0.000001 | ✅ lulus |
| ECEF → LLA bolak-balik: lintang | -0.5 ° | -0.5 ° | 1.1e-16 | 1e-10 | ✅ lulus |
| ECEF → LLA bolak-balik: tinggi | 150 m | 150 m | 0.0e+0 | 0.0001 | ✅ lulus |
| ENU: 1" ke utara di lintang -0,5°, tinggi 100 m = (M + h)·Δφ | 30.7155849183 m | 30.7155849052 m | 1.3e-8 | 0.0001 | ✅ lulus |
| ENU: titik di atas referensi → U = selisih tinggi | 50 m | 50.000000001 m | 1.0e-9 | 0.000001 | ✅ lulus |
| ENU → LLA bolak-balik (±230 m): bujur | 121.0021 ° | 121.0021 ° | 1.4e-14 | 1e-10 | ✅ lulus |
| ENU → LLA bolak-balik: tinggi | 137.5 m | 137.500000001 m | 9.3e-10 | 0.0001 | ✅ lulus |
| Vektor rotasi [π,0,0] → diag(1,-1,-1) (kamera tegak ke bawah) | 0  | 1.22464679915e-16  | 1.2e-16 | 1e-12 | ✅ lulus |
| Vektor rotasi 90° sumbu Z | 0  | 6.12323399574e-17  | 6.1e-17 | 1e-12 | ✅ lulus |
| Matriks rotasi ortonormal (R·Rᵀ = I) | 0  | 4.4408920985e-16  | 4.4e-16 | 1e-12 | ✅ lulus |
| Pusat kamera C = −Rᵀt | 0 m | 4.67286527267e-14 m | 4.7e-14 | 1e-9 | ✅ lulus |
| Proyeksi titik nadir → pusat foto (x) | 1999.5 px | 1999.5 px | 0.0e+0 | 1e-9 | ✅ lulus |
| Proyeksi titik nadir → pusat foto (y) | 1499.5 px | 1499.5 px | 4.5e-13 | 1e-9 | ✅ lulus |
| Proyeksi 10 m ke timur (tinggi 100 m, f 0,85) → +340 px ke kanan | 2339.5 px | 2339.5 px | 0.0e+0 | 1e-9 | ✅ lulus |
| Proyeksi 10 m ke utara → 340 px ke atas | 1159.5 px | 1159.5 px | 4.5e-13 | 1e-9 | ✅ lulus |
| Titik di belakang kamera → tidak diproyeksikan; di luar bingkai → ditandai | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Kamera brown: distorsi radial k1 & titik utama c_x | 2379.16 px | 2379.16 px | 0.0e+0 | 1e-9 | ✅ lulus |
| Kamera fisheye: r = f·θ | 2198.83730498 px | 2198.83730498 px | 0.0e+0 | 1e-9 | ✅ lulus |
| reconstruction.json: 2 kamera, 5 titik (2 dimuat), referensi dari reference_lla | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| reconstruction.json: pusat kamera B | 30 m | 30 m | 0.0e+0 | 1e-9 | ✅ lulus |
| PLY: kepala dibaca (3 titik, langkah 23 byte, elemen face diabaikan) | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| PLY: koordinat Z titik ke-3 | 102 m | 102 m | 0.0e+0 | 0.000001 | ✅ lulus |
| PLY: warna terbaca & pengambilan sampel (maks 2 → titik 1 dan 3) | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Ketajaman: pola tajam > pola halus > bidang rata (0) | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Foto gelap: fraksi piksel gelap | 1  | 1  | 0.0e+0 | 1e-9 | ✅ lulus |
| Nilai kualitas relatif (acuan persentil 80 = 12): 2 → 0,17 (buram), 12 → 1; tanpa data → null | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Catatan foto: buram, terlalu gelap, tanpa GPS | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Impor GCP CSV Excel (;) dengan koma desimal, spasi di nama → _ | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Impor GCP P,N,E,Z (urutan utara dulu) dikenali otomatis | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Impor GCP: baris sistem koordinat + judul N,E; nama ganda & baris rusak dilaporkan | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| gcp_list.txt: baris 1 sistem koordinat, GCP nonaktif tidak ditulis, piksel dibulatkan 0,01 | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| gcp_list.txt → dibaca kembali: titik & penanda sama | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Pemeriksaan GCP: sistem koordinat kosong, G2 kurang foto, kurang dari 3 GCP siap | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Foto kandidat GCP: jejak foto ±38 m (tinggi 50 m, 24 mm) → yang dekat saja | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |

## 59. Sistem koordinat & geoid ODM: CRS Indonesia (UTM / SRGI2013 / DGN95 / TM-3 / ID74) vs pyproj, format geoid, EGM2008 / EGM96 bawaan, koreksi BM, geo.txt & gcp_list.txt ortometrik

| Uji | Nilai seharusnya | Hasil MineGeo | Deviasi | Toleransi | Status |
|---|---|---|---|---|---|
| WGS 84 / UTM 51S: Easting | 277412.9863 m | 277412.986275 m | 2.5e-5 | 0.001 | ✅ lulus |
| WGS 84 / UTM 51S: Northing | 9944701.051 m | 9944701.051 m | 4.7e-5 | 0.001 | ✅ lulus |
| WGS 84 / UTM 51S (jauh dari meridian): Easting | -185504.4947 m | -185504.494748 m | 4.8e-5 | 0.001 | ✅ lulus |
| WGS 84 / UTM 51S (jauh dari meridian): Northing | 9861032.290 m | 9861032.290 m | 4.5e-6 | 0.001 | ✅ lulus |
| DGN95 / UTM 51S: Easting | 277412.9863 m | 277412.986275 m | 2.5e-5 | 0.001 | ✅ lulus |
| DGN95 / UTM 51S: Northing | 9944701.051 m | 9944701.051 m | 4.7e-5 | 0.001 | ✅ lulus |
| DGN95 / TM-3 zona 51.1: Easting | 144347.2145 m | 144347.214509 m | 9.1e-6 | 0.001 | ✅ lulus |
| DGN95 / TM-3 zona 51.1: Northing | 1444716.258 m | 1444716.258 m | 3.3e-6 | 0.001 | ✅ lulus |
| DGN95 / TM-3 zona 49.1: Easting | -98895.199 m | -98895.1989925 m | 7.5e-6 | 0.001 | ✅ lulus |
| DGN95 / TM-3 zona 49.1: Northing | 813720.2232 m | 813720.223222 m | 2.2e-5 | 0.001 | ✅ lulus |
| DGN95 / UTM 49N: Easting | 1618438.136 m | 1618438.136 m | 1.0e-5 | 0.001 | ✅ lulus |
| DGN95 / UTM 49N: Northing | -56123.4256 m | -56123.4255567 m | 4.3e-5 | 0.001 | ✅ lulus |
| WGS84 UTM 47N (header ODM): Easting | 500000 m | 500000 m | 0.0e+0 | 0.001 | ✅ lulus |
| WGS84 UTM 47N (header ODM): Northing | 221060.9936 m | 221060.993591 m | 9.2e-6 | 0.001 | ✅ lulus |
| Nama zona TM-3: EPSG:23830 = 46.2, 23831 = 47.1, 23839 = 51.1, 23845 = 54.1; zona dari bujur | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| ID74 / UTM 51S (7 parameter, ±3 m): Easting | 277382.4446 m | 277382.444634 m | 3.4e-5 | 0.01 | ✅ lulus |
| ID74 / UTM 51S: Northing | 9944697.229 m | 9944697.229 m | 3.9e-5 | 0.01 | ✅ lulus |
| SRGI2013 / UTM 51S = WGS84 UTM 51S secara numerik (konvensi transformasi nol) | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| TM-3 → lintang / bujur (bolak-balik): lintang | -0.5 ° | -0.49999999997 ° | 3.0e-11 | 1e-8 | ✅ lulus |
| TM-3 → lintang / bujur (bolak-balik): bujur | 121 ° | 121 ° | 8.2e-11 | 1e-8 | ✅ lulus |
| TM-3 → WGS84 UTM 51S langsung: Easting | 277412.9863 m | 277412.986266 m | 3.4e-5 | 0.001 | ✅ lulus |
| CRS dari string proj4 (TM-3 51.1) | 144347.2145 m | 144347.214509 m | 9.1e-6 | 0.001 | ✅ lulus |
| CRS dari WKT (isi berkas .prj): nama terbaca, hasil = TM-3 51.1 | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| EPSG di luar katalog → pesan minta proj4 / WKT | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Saran CRS di (-0,5; 121): WGS84 UTM 51S, SRGI2013, DGN95, ID74, TM-3 51.1 | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| SRGI2013 / DGN95 UTM zona proses dikenali sama dengan WGS84 UTM (tanpa proyeksi ulang), TM-3 / zona lain tidak | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| EGM2008 bawaan (Int16, 5 mm): N Jakarta | 17.8259 m | 17.8250004578 m | 9.0e-4 | 0.003 | ✅ lulus |
| EGM96 bawaan: N Jakarta | 18.0758 m | 18.0769998169 m | 1.2e-3 | 0.003 | ✅ lulus |
| EGM2008 bawaan (Int16, 5 mm): N Balikpapan | 52.6004 m | 52.6000007629 m | 4.0e-4 | 0.003 | ✅ lulus |
| EGM96 bawaan: N Balikpapan | 53.3048 m | 53.3049987793 m | 2.0e-4 | 0.003 | ✅ lulus |
| EGM2008 bawaan (Int16, 5 mm): N Timika | 71.3373 m | 71.3371969604 m | 1.0e-4 | 0.003 | ✅ lulus |
| EGM96 bawaan: N Timika | 72.4138 m | 72.4144012451 m | 6.0e-4 | 0.003 | ✅ lulus |
| EGM2008 bawaan (Int16, 5 mm): N Morowali | 60.2351 m | 60.2338000488 m | 1.3e-3 | 0.003 | ✅ lulus |
| EGM96 bawaan: N Morowali | 60.4217 m | 60.4220007324 m | 3.0e-4 | 0.003 | ✅ lulus |
| EGM2008 bawaan (Int16, 5 mm): N Banda Aceh | -35.4375 m | -35.4370397644 m | 4.6e-4 | 0.003 | ✅ lulus |
| EGM96 bawaan: N Banda Aceh | -36.1321 m | -36.1322799683 m | 1.8e-4 | 0.003 | ✅ lulus |
| EGM2008 Indonesia: di luar cakupan → NaN; EGM96 global menyambung di bujur ±180° | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Format geoid GTX (INAGEOID2020.gtx): N bilinear vs fungsi uji (maks 3 titik) | 0 m | 0.00000146484374852 m | 1.5e-6 | 0.0001 | ✅ lulus |
| Format geoid NGS .bin: N bilinear vs fungsi uji (maks 3 titik) | 0 m | 0.00000146484374852 m | 1.5e-6 | 0.0001 | ✅ lulus |
| Format geoid Surfer ASCII (DSAA): N bilinear vs fungsi uji (maks 3 titik) | 0 m | 0.00000146484374852 m | 1.5e-6 | 0.0001 | ✅ lulus |
| Format geoid Surfer 6 biner (DSBB): N bilinear vs fungsi uji (maks 3 titik) | 0 m | 0.00000146484374852 m | 1.5e-6 | 0.0001 | ✅ lulus |
| Format geoid Surfer 7 (DSRB): N bilinear vs fungsi uji (maks 3 titik) | 0 m | 0.00000146484374852 m | 1.5e-6 | 0.0001 | ✅ lulus |
| Format geoid ESRI ASCII grid (.asc): N bilinear vs fungsi uji (maks 3 titik) | 0 m | 0.00000146484374852 m | 1.5e-6 | 0.0001 | ✅ lulus |
| Format geoid ISG 2.0 (ISGeoid): N bilinear vs fungsi uji (maks 3 titik) | 0 m | 0.00000146484374852 m | 1.5e-6 | 0.0001 | ✅ lulus |
| Format geoid ISG 1.0 (DMS): N bilinear vs fungsi uji (maks 3 titik) | 0 m | 0.00000146484374852 m | 1.5e-6 | 0.0001 | ✅ lulus |
| Format geoid NGA .GRD (WW15MGH): N bilinear vs fungsi uji (maks 3 titik) | 0 m | 0.00000146484374852 m | 1.5e-6 | 0.0001 | ✅ lulus |
| Format geoid NGS ASCII: N bilinear vs fungsi uji (maks 3 titik) | 0 m | 0.00000146484374852 m | 1.5e-6 | 0.0001 | ✅ lulus |
| Format geoid CSV (judul kolom, ; koma desimal): N bilinear vs fungsi uji (maks 3 titik) | 0 m | 0.00000146484374852 m | 1.5e-6 | 0.0001 | ✅ lulus |
| Format geoid XYZ lintang bujur N: N bilinear vs fungsi uji (maks 3 titik) | 0 m | 0.00000146484374852 m | 1.5e-6 | 0.0001 | ✅ lulus |
| GTX: simpul nodata −88,8888 diabaikan (N dari simpul lain; tepat di simpul kosong / di luar grid → NaN) | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Simpan ke pustaka (.mgeoid float32) → dibaca kembali identik | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Potongan geoid → GTX (untuk skrip koreksi DEM): N sama dengan grid asal | 61.2700004578 m | 61.2700004578 m | 0.0e+0 | 0.00001 | ✅ lulus |
| GeoTIFF PixelIsArea (pojok sel) & PixelIsPoint (simpul) → N sama | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| GeoTIFF dikenali (diserahkan ke pembaca GeoTIFF) | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Koreksi BM konstan: rata-rata selisih N(BM) − N(EGM2008) | 1.15 m | 1.15 m | 4.4e-16 | 1e-9 | ✅ lulus |
| Koreksi BM bidang (tanpa grid, 4 BM tepat di bidang): N di titik baru | 51.444922 m | 51.444922 m | 1.0e-12 | 0.002 | ✅ lulus |
| Koreksi BM bidang: sisa 0, kemiringan ±2,2 m/km terdeteksi | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Koreksi bidang dengan 2 BM → turun ke konstan | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Zona proses dari GCP (TM-3 → WGS84 UTM 51S), foto tanpa GPS dilewati | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Foto MSL → h = alt + N(EGM96) | 310.9105 m | 310.909999847 m | 5.0e-4 | 0.003 | ✅ lulus |
| Foto → H = h − N(EGM2008) (tinggi untuk ODM) | 249.6419 m | 249.63999939 m | 1.9e-3 | 0.004 | ✅ lulus |
| geo.txt: header WGS84 UTM 51S, 2 foto, E N H | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| GCP TM-3 → WGS84 UTM 51S: Easting | 277435.25745 m | 277435.25745 m | 0.0e+0 | 0.001 | ✅ lulus |
| gcp_list.txt: WGS84 UTM, tinggi BM ortometrik tetap (101,5), penanda 2 foto, GCP nonaktif tidak ditulis | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| CRS keluaran TM-3 → perlu proyeksi ulang; SRGI2013 UTM 51S → tidak | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| GCP tinggi ellipsoid → keluaran ortometrik: z = h − N | 40.228895784 m | 40.228895784 m | 0.0e+0 | 0.000001 | ✅ lulus |
| Keluaran ellipsoid: GCP ortometrik → z = H + N | 162.771104216 m | 162.771104216 m | 0.0e+0 | 0.000001 | ✅ lulus |
| Koreksi BM konstan dipakai untuk foto: H = h − (N + 0,8) | 187.929999542 m | 187.929999542 m | 0.0e+0 | 0.000001 | ✅ lulus |
| Tanpa berkas geoid, N hanya dari BM: H foto = h − (h − H) BM | 187.928895784 m | 187.928895784 m | 0.0e+0 | 0.000001 | ✅ lulus |
| Tanpa geoid & tanpa BM: peringatan, tinggi apa adanya; ketelitian RTK & --force-gps ke ODM | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Ketelitian RTK foto masuk geo.txt bila isian kosong; isian pengguna didahulukan | benar A.JPG 277412.986 9944701.051 249.64 nan nan nan 0.028 0.06 | benar A.JPG 277412.986 9944701.051 249.64 nan nan nan 0.028 0.06 | 0.0e+0 | 0 | ✅ lulus |
| Foto RTK + GCP tanpa --force-gps: disarankan mengikutkan posisi foto; sudah dicentang: tidak | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Koordinat foto CSV (TM-3, nama tanpa ekstensi, koma desimal): posisi & tinggi ortometrik dipakai, foto lain dari EXIF | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| CSV lintang-bujur tanpa judul (CRS geografis) → X = bujur | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Deteksi jenis tinggi EXIF: titik terbang ≈ tanah + N → ellipsoid; ≈ tanah → MSL | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |

## 60. Ekspor hasil ODM ke folder pilihan: rencana berkas (sumber hasil MineGeo / asli ODM, format, nama aman, world file, jarak titik DEM)

| Uji | Nilai seharusnya | Hasil MineGeo | Deviasi | Toleransi | Status |
|---|---|---|---|---|---|
| Nama berkas aman di Windows (tanpa : / dan titik di akhir), satu berkas per jenis | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Sumber: hasil MineGeo (CRS hasil) didahulukan; "asli ODM" bila diminta; jenis tanpa versi MineGeo → asli | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| GeoTIFF / PDF disalin (+ world file bila diminta); ASC / XYZ / CSV dibuat Python ODM dengan jarak titik | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Model OBJ: folder odm_texturing disalin utuh | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Hasil yang belum ada → pesan; format tak dikenal → format pertama (GeoTIFF); awalan kosong → "hasil" | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Tanpa pilihan → pesan "Pilih minimal satu hasil" | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Daftar format: ortofoto GeoTIFF / JPEG / KMZ, DEM GeoTIFF / ASC / XYZ / CSV, awan titik LAZ / LAS / XYZ / CSV / STR | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |

## 61. Penanda GCP ala Metashape: kebalikan distorsi lensa, sinar piksel, triangulasi + galat reproyeksi, kamera EXIF (gimbal DJI) sebelum penyelarasan

| Uji | Nilai seharusnya | Hasil MineGeo | Deviasi | Toleransi | Status |
|---|---|---|---|---|---|
| Kebalikan distorsi lensa (brown / fisheye / perspective, sampai pojok foto) bolak-balik | 0  | 2.28878339926e-16  | 2.3e-16 | 1e-12 | ✅ lulus |
| Sinar dari piksel penanda melewati titik GCP (kamera brown, jarak tegak lurus) | 0 m | 3.62307127488e-14 m | 3.6e-14 | 1e-7 | ✅ lulus |
| Penanda di 6 foto → dipakai 6 foto | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Posisi penanda dari penandaan tepat = posisi GCP (galat 3D) | 0 m | 1.06950844437e-14 m | 1.1e-14 | 0.000001 | ✅ lulus |
| Galat reproyeksi penandaan tepat | 0 px | 3.82726926332e-13 px | 3.8e-13 | 0.00001 | ✅ lulus |
| Penandaan meleset ±0,5 px: galat reproyeksi 0.296 px (0,1–0,6), posisi meleset 1.39 cm (< 3 cm) | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Galat reproyeksi = RMS jarak proyeksi titik hasil ke penanda (definisi Metashape "Error (pix)") | 0.295914088178 px | 0.295914088178 px | 0.0e+0 | 1e-9 | ✅ lulus |
| Posisi penanda = minimum galat reproyeksi (geser 1 mm ke 6 arah selalu lebih buruk) | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Penanda di 1 foto / foto belum selaras → tidak dihitung | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Sinar sejajar → tidak ditriangulasi | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Kamera EXIF tegak ke bawah, arah utara = matriks OpenSfM nadir diag(1, −1, −1) | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| EXIF nadir: 10 m ke timur (tinggi 100 m) → f·0,1 px ke kanan | 3100.30012905 px | 3100.30012905 px | 4.5e-13 | 0.000001 | ✅ lulus |
| EXIF nadir arah terbang timur (yaw 90°): titik 10 m ke timur tampil di atas pusat foto | 1458.69987095 px | 1458.69987095 px | 2.3e-13 | 0.000001 | ✅ lulus |
| EXIF yaw 90°: titik 10 m ke selatan tampil di kanan pusat foto | 3100.30012905 px | 3100.30012905 px | 4.5e-13 | 0.000001 | ✅ lulus |
| EXIF gimbal miring 45° ke utara: titik 100 m di depan (tinggi 100 m) tepat di pusat foto | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Kamera EXIF: piksel → sinar → kembali ke titik tanah (yaw 33°) | 0 m | 1.9860273226e-15 m | 2.0e-15 | 0.000001 | ✅ lulus |
| Perkiraan EXIF dengan GPS meleset 2 m & arah 2°: bergeser 118 px (< 6 % lebar foto) → tanda GCP tetap terlihat di sekitar lingkaran perkiraan | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |

## 62. Sunting awan titik ala Metashape (seleksi persegi / laso di layar, tambah / kurang, hapus / potong) + minegeo_pc.py (LAS, ENU, penipisan, STR) = rumus JS

| Uji | Nilai seharusnya | Hasil MineGeo | Deviasi | Toleransi | Status |
|---|---|---|---|---|---|
| Seleksi persegi di layar = titik di dalam kerucut pandang persegi itu (seluruh kedalaman), 2625 dari 20000 titik | benar 0 beda | benar 0 beda | 0.0e+0 | 0 | ✅ lulus |
| Titik di belakang kamera tidak terpilih | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Seleksi laso (poligon) = uji titik-dalam-poligon di layar | benar 0 beda | benar 0 beda | 0.0e+0 | 0 | ✅ lulus |
| Gabungan seleksi berurutan: tambah, kurangi (lubang), tambah lagi | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Hapus terpilih + potong (simpan terpilih saja): hasil = gabungan, tidak bergantung urutan | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Laso 3000 titik disederhanakan ≤ 200 titik (luas berubah < 0,5 %) | 0 % | 0.139241993819 % | 1.4e-1 | 0.5 | ✅ lulus |
| … jumlah titik laso sesudah disederhanakan ≤ 200 | benar 64 | benar 64 | 0.0e+0 | 0 | ✅ lulus |
| Laso tertutup (titik akhir = awal) disederhanakan menjadi persegi 4 sudut, luas tetap | benar [[0,0],[0.2,0],[0.2,0.2],[0,0.2]] | benar [[0,0],[0.2,0],[0.2,0.2],[0,0.2]] | 0.0e+0 | 0 | ✅ lulus |
| Operasi sunting dibersihkan dua kali tidak berubah; tanda tangan sama, kosong = "" | benar f6ef09ba:1491 | benar f6ef09ba:1491 | 0.0e+0 | 0 | ✅ lulus |
| Operasi rusak (matriks bukan 16 angka / poligon < 3 titik) dibuang | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| LAS 1.2 format 3: minegeo_pc.py menghapus titik yang sama persis dengan rumus JS (789 dari 6000 dihapus) | benar {"ok":true,"errors":[],"total":6000,"deleted":789,"kept":5211,"classes":{"1":2123,"2":3088},"sec":0.01} | benar {"ok":true,"errors":[],"total":6000,"deleted":789,"kept":5211,"classes":{"1":2123,"2":3088},"sec":0.01} | 0.0e+0 | 0 | ✅ lulus |
| … LAS 1.2: jumlah & batas header diperbarui, VLR dan isi rekaman (kelas, warna) utuh, cadangan asli tersimpan | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| … LAS 1.2: terapkan ulang dari cadangan asli; tanpa operasi = awan titik asli kembali (berkas identik) | benar [{"ok":true,"errors":[],"total":6000,"deleted":0,"kept":6000,"classes":{"1":2442,"2":3558},"sec":0},{"ok":true,"errors":[],"total":6000,"deleted":0,"kept":6000,"restored":true,"sec":0}] | benar [{"ok":true,"errors":[],"total":6000,"deleted":0,"kept":6000,"classes":{"1":2442,"2":3558},"sec":0},{"ok":true,"errors":[],"total":6000,"deleted":0,"kept":6000,"restored":true,"sec":0}] | 0.0e+0 | 0 | ✅ lulus |
| LAS 1.4 format 7: minegeo_pc.py menghapus titik yang sama persis dengan rumus JS (789 dari 6000 dihapus) | benar {"ok":true,"errors":[],"total":6000,"deleted":789,"kept":5211,"classes":{"1":2123,"2":3088},"sec":0} | benar {"ok":true,"errors":[],"total":6000,"deleted":789,"kept":5211,"classes":{"1":2123,"2":3088},"sec":0} | 0.0e+0 | 0 | ✅ lulus |
| … LAS 1.4: jumlah & batas header diperbarui, VLR + EVLR dan isi rekaman (kelas, warna) utuh, cadangan asli tersimpan | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| … LAS 1.4: terapkan ulang dari cadangan asli; tanpa operasi = awan titik asli kembali (berkas identik) | benar [{"ok":true,"errors":[],"total":6000,"deleted":0,"kept":6000,"classes":{"1":2442,"2":3558},"sec":0},{"ok":true,"errors":[],"total":6000,"deleted":0,"kept":6000,"restored":true,"sec":0}] | benar [{"ok":true,"errors":[],"total":6000,"deleted":0,"kept":6000,"classes":{"1":2442,"2":3558},"sec":0},{"ok":true,"errors":[],"total":6000,"deleted":0,"kept":6000,"restored":true,"sec":0}] | 0.0e+0 | 0 | ✅ lulus |
| Penipisan grid 10 m, min: 942 titik = pembanding JS | benar {"ok":true,"errors":[],"total":6000,"n":942,"rgb":true,"classes":{"1":370,"2":572},"sec":0} | benar {"ok":true,"errors":[],"total":6000,"n":942,"rgb":true,"classes":{"1":370,"2":572},"sec":0} | 0.0e+0 | 0 | ✅ lulus |
| Penipisan grid 10 m, max: 942 titik = pembanding JS | benar {"ok":true,"errors":[],"total":6000,"n":942,"rgb":true,"classes":{"1":367,"2":575},"sec":0} | benar {"ok":true,"errors":[],"total":6000,"n":942,"rgb":true,"classes":{"1":367,"2":575},"sec":0} | 0.0e+0 | 0 | ✅ lulus |
| Penipisan grid 7.5 m, mean: 1608 titik = pembanding JS | benar {"ok":true,"errors":[],"total":6000,"n":1608,"rgb":true,"classes":{"1":655,"2":953},"sec":0} | benar {"ok":true,"errors":[],"total":6000,"n":1608,"rgb":true,"classes":{"1":655,"2":953},"sec":0} | 0.0e+0 | 0 | ✅ lulus |
| Penipisan grid 10 m, center, tanah saja: 911 titik = pembanding JS | benar {"ok":true,"errors":[],"total":6000,"n":911,"rgb":true,"classes":{"2":911},"sec":0} | benar {"ok":true,"errors":[],"total":6000,"n":911,"rgb":true,"classes":{"2":911},"sec":0} | 0.0e+0 | 0 | ✅ lulus |
| Ekspor STR Surpac: string titik (nomor string = kelas LAS, Y X Z), terbaca lagi oleh pembaca STR MineGeo | benar 942 / 942 | benar 942 / 942 | 0.0e+0 | 0 | ✅ lulus |
| Batas jumlah titik untuk jendela utama: ditolak bila lebih (tanpa berkas) | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |

## 63. Audit: status belum disimpan, seleksi & objek berukuran besar

| Uji | Nilai seharusnya | Hasil MineGeo | Deviasi | Toleransi | Status |
|---|---|---|---|---|---|
| Layer yang baru disimpan dianggap bersih | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Mengubah nilai atribut menandai layer belum tersimpan | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Nilai atribut dikembalikan → layer bersih lagi | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Atribut kosong bukan perubahan | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Menambah kolom atribut menandai layer belum tersimpan | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Proyek lama (tanpa sidik atribut) tidak tiba-tiba dianggap berubah | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Seleksi 60.000 objek: semua objek ditemukan | 60000  | 60000  | 0.0e+0 | 0 | ✅ lulus |
| Objek yang sudah tidak ada dibuang dari seleksi | 60000  | 60000  | 0.0e+0 | 0 | ✅ lulus |
| Seleksi 60.000 objek tanpa penelusuran kuadratik (< 3 dtk) | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |

## 64. Filter awan titik ala RiSCAN: analisa otomatis (tanah / alat / vegetasi / noise), pilih objek, filter manual, awan titik dari luar, DSM/DTM

| Uji | Nilai seharusnya | Hasil MineGeo | Deviasi | Toleransi | Status |
|---|---|---|---|---|---|
| Pilih per kelas, objek, ketinggian, tinggi di atas tanah, intensitas | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Pilih per warna (jarak RGB), kehijauan (alat kuning tidak ikut), bidang (jarak bertanda) | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Gabungan pilihan: tambah, kurangi, saring (irisan) | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Operasi berurutan: kelas yang diubah dipakai operasi berikutnya | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Hasil operasi dilanjutkan dari hasil sebelumnya = dihitung dari awal | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Penipisan: oktree menyimpan titik terdekat pusat voxel; terendah per sel menyimpan Z minimum | benar 0,0,1,0 | 1,1,0,0 | benar 0,0,1,0 | 1,1,0,0 | 0.0e+0 | 0 | ✅ lulus |
| Operasi baru dibersihkan dua kali tidak berubah; operasi rusak dibuang | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Bidang dari 3 titik: normal satuan ke atas; segaris ditolak | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| WKT LAS → EPSG: UTM tanpa kode (gaya ODM), kode otoritas, gabungan dengan tinggi, geografis = tidak ada | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Header LAS dari luar: jumlah titik, batas, warna, EPSG dari GeoKey | benar {"n":751315,"e":32650,"b":[541920,243316.5,55.2,542892.6,244693.4,215.2]} | benar {"n":751315,"e":32650,"b":[541920,243316.5,55.2,542892.6,244693.4,215.2]} | 0.0e+0 | 0 | ✅ lulus |
| Buka awan titik dari luar: semua titik tersalin, berkas asli tidak berubah | benar {"ok":true,"errors":[],"n":751315,"total":751315,"has":{"obj":false,"hag":false,"int":true,"rgb":true},"classes":{"0":751315},"box":[541919.987,243316.501,55.181,542892.584,244693.387,215.233],"intRan | benar {"ok":true,"errors":[],"n":751315,"total":751315,"has":{"obj":false,"hag":false,"int":true,"rgb":true},"classes":{"0":751315},"box":[541919.987,243316.501,55.181,542892.584,244693.387,215.233],"intRan | 0.0e+0 | 0 | ✅ lulus |
| Analisa otomatis, 30 titik/m²: tanah benar (pit, bench, stockpile, tanggul) ≥ 99 % | benar 99.98 % | benar 99.98 % | 0.0e+0 | 0 | ✅ lulus |
| … vegetasi benar ≥ 95 %, alat & bangunan ≥ 95 % (kaki alat tidak tertinggal di tanah) | benar vegetasi 99.2 % · alat 99.6 % | benar vegetasi 99.2 % · alat 99.6 % | 0.0e+0 | 0 | ✅ lulus |
| … titik melayang / jauh ≥ 99 %, di bawah permukaan ≥ 90 % | benar melayang 100.0 % · bawah 100.0 % | benar melayang 100.0 % · bawah 100.0 % | 0.0e+0 | 0 | ✅ lulus |
| … yang bukan tanah tetapi masuk kelas tanah ≤ 1 % dari titik tanah | benar {"0":665556,"1":85,"2":508} | benar {"0":665556,"1":85,"2":508} | 0.0e+0 | 0 | ✅ lulus |
| Klik objek: semua titik objek itu tersambung, tanah ikut ≤ 3 % | benar 7102 titik, 0 tanah | benar 7102 titik, 0 tanah | 0.0e+0 | 0 | ✅ lulus |
| 6 jenis operasi: LAZ hasil Python = tampilan JS (101486 dari 751315 dihapus, kelas ikut tertulis) | benar python 101486, js 101486, beda 0  | benar python 101486, js 101486, beda 0  | 0.0e+0 | 0 | ✅ lulus |
| Jumlah titik per kelas di panel = isi LAZ | benar [{"2":631450,"5":2,"6":18377},{"2":631450,"5":2,"6":18377}] | benar [{"2":631450,"5":2,"6":18377},{"2":631450,"5":2,"6":18377}] | 0.0e+0 | 0 | ✅ lulus |
| Titik tampilan dijarangkan: kelas kecil (melayang) tetap utuh, jumlah per kelas tetap jumlah LAZ | benar 59999 titik | benar 59999 titik | 0.0e+0 | 0 | ✅ lulus |
| GeoTIFF DTM: EPSG, nodata, ukuran piksel & area terisi | benar 322×262, terisi 98.6 % | benar 322×262, terisi 98.6 % | 0.0e+0 | 0 | ✅ lulus |
| DTM dari kelas tanah vs permukaan sebenarnya: rata-rata beda (termasuk bekas alat & pohon) | 0 m | 0.000503796867643 m | 5.0e-4 | 0.03 | ✅ lulus |
| … median |beda| | 0 m | 0.00642008362502 m | 6.4e-3 | 0.05 | ✅ lulus |
| … 95 % piksel | 0 m | 0.0784044053061 m | 7.8e-2 | 0.15 | ✅ lulus |
| DSM memuat alat & pohon tetapi tidak titik melayang / jauh | benar tertinggi di atas DTM 8.8 m | benar tertinggi di atas DTM 8.8 m | 0.0e+0 | 0 | ✅ lulus |
| Kembalikan asli: berkas identik dengan awan titik yang dibuka | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Buka dengan penipisan 0,5 m: jumlah titik berkurang, satu titik per voxel | benar 120579 dari 751315 | benar 120579 dari 751315 | 0.0e+0 | 0 | ✅ lulus |
| Mobil di atas rumput → alat; semak kering bundar seukuran sama tidak ikut menjadi alat; tanah tetap tanah | benar mobil 100.0 %, semak 0.0 %, tanah 100.0 % | benar mobil 100.0 %, semak 0.0 %, tanah 100.0 % | 0.0e+0 | 0 | ✅ lulus |
| Menghapus seluruh titik ditolak, LAZ tidak berubah | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |

## 65. Berkas Surpac biner (.str / .dtm)

| Uji | Nilai seharusnya | Hasil MineGeo | Deviasi | Toleransi | Status |
|---|---|---|---|---|---|
| STR biner: string tertutup, nomor string, titik mandiri & deskripsi terbaca | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| STR biner: koordinat persis (presisi ganda, tanpa pembulatan), urutan Y-X-Z benar | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| STR teks tetap dibaca seperti semula | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| DTM biner (permukaan tunggal): segitiga merujuk titik STR yang benar | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| DTM biner (koordinat tertanam & dua trisolation): segitiga merujuk titik STR yang benar | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Biner terpotong / rusak / susunan lain ditolak jelas, tidak menjadi koordinat ngawur | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |

## 66. ODM: pilihan proses, kualitas per tahap & hemat RAM

| Uji | Nilai seharusnya | Hasil MineGeo | Deviasi | Toleransi | Status |
|---|---|---|---|---|---|
| Preset Standar: argumen sama dengan versi sebelumnya (semua hasil dibuat) | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Preset Cepat: tanpa awan titik rapat, hanya ortofoto | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Sampai awan titik: berhenti di georeferensi, mesh & tekstur dilewati | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Penyelarasan saja: berhenti sesudah OpenSfM | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| DSM / DTM tanpa ortofoto: DEM tetap dibuat, mesh & tekstur dilewati | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Kualitas per tahap mengalahkan preset; nilai asing diabaikan | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Thread otomatis (0) tidak mengunci --max-concurrency | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Skrip Windows menjalankan penjalan MineGeo dengan prioritas rendah | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Diulang otomatis: galat lama dibuang, jumlah ulangan & catatan tersedia | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Gagal karena RAM: sebab yang ditampilkan hanya RAM, bukan "pertampalan foto" | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Persen kemajuan hanya menghitung tahap yang dipilih | benar 96.4 vs 79 | benar 96.4 vs 79 | 0.0e+0 | 0 | ✅ lulus |
| Foto jauh dari blok ditemukan; jalur terbang memanjang tidak dianggap jauh | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |

## 67. ODM: potong ortofoto (batas persegi / poligon)

| Uji | Nilai seharusnya | Hasil MineGeo | Deviasi | Toleransi | Status |
|---|---|---|---|---|---|
| Luas batas persegi 200 × 100 m di koordinat UTM besar | 20000 m² | 20000 m² | 0.0e+0 | 0.000001 | ✅ lulus |
| Luas batas poligon segitiga | 5000 m² | 5000 m² | 0.0e+0 | 0.000001 | ✅ lulus |
| Titik kembar & titik penutup dibuang; mode asing = sisakan | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Batas tidak sah ditolak (kurang dari 3 titik, luas nol, bukan angka) | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Sisakan = gabungan semua batas, dikurangi batas buang | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Hanya batas buang: selain di dalamnya disisakan semua | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Tanda tangan batas: sama untuk bentuk sama, beda bila digeser 1 cm / mode diganti, kosong bila tanpa batas | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Menggeser sudut persegi: sudut seberang tetap & bentuk tetap persegi | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |

## 67b. ODM: versi utuh & versi potong, penampil resolusi asli

| Uji | Nilai seharusnya | Hasil MineGeo | Deviasi | Toleransi | Status |
|---|---|---|---|---|---|
| Pilih hasil: utuh tidak pernah tertukar dengan versi potong | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Ekspor dua versi sekaligus: nama berkas berbeda, sumber benar | benar ["/x/A_ortofoto.tif","/x/A_ortofoto_potong.tif","/x/A_dsm_potong.tif"] | benar ["/x/A_ortofoto.tif","/x/A_ortofoto_potong.tif","/x/A_dsm_potong.tif"] | 0.0e+0 | 0 | ✅ lulus |
| Versi potong diminta padahal belum ada → pesan jelas | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Petak DEM = bagian gambar utuh (tanpa sambungan) | 0 piksel | 0 piksel | 0.0e+0 | 0 | ✅ lulus |
| Nodata transparan | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Tingkat overview: 1:1 → berkas asli; 1:4 → overview ¼ | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Tanpa overview: dibaca berjarak dari berkas asli, tidak pernah lebih kasar dari pratinjau | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |

## 68. Urutan citra (paling atas di daftar = paling atas di peta)

| Uji | Nilai seharusnya | Hasil MineGeo | Deviasi | Toleransi | Status |
|---|---|---|---|---|---|
| Daftar panel = kebalikan urutan simpan; citra yang dimuat terakhir di paling atas | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Urutan baru disimpan di proyek (serialize) | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Urung / ulangi urutan; citra yang ditambah sesudahnya tidak hilang & tetap di atas | benar dcba / dacb | benar dcba / dacb | 0.0e+0 | 0 | ✅ lulus |
| Urutan gambar selalu naik menurut daftar, dan tetap di bawah string (< 10) | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Tampilan atas: citra di bawah tidak menghalangi citra di atasnya lewat kedalaman | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Citra datar di atas citra drape tampil di atasnya; citra datar tanpa drape di bawahnya tetap di bawah DTM | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Satu citra: aturan gambar sama seperti sebelumnya | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Tampilan 3D, citra sebidang: yang lebih atas selalu lebih dekat ke mata, termasuk detailnya | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |

## 69. ODM: GCP koordinat perkiraan, perkiraan dari penanda, lokasi pemotretan

| Uji | Nilai seharusnya | Hasil MineGeo | Deviasi | Toleransi | Status |
|---|---|---|---|---|---|
| GCP perkiraan tidak ditulis ke gcp_list.txt; sesudah lengkap diketik ditulis | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Pemeriksaan GCP menyebut komponen yang masih perkiraan dan tidak menghitungnya | benar G2: koordinat X, Z masih perkiraan — ketik hasil ukur; titik ini belum dipakai ODM | Hanya 1 GCP dengan ≥ 3 foto — ODM butuh minimal 3 GCP (disarankan ≥ 5, tersebar merata) | benar G2: koordinat X, Z masih perkiraan — ketik hasil ukur; titik ini belum dipakai ODM | Hanya 1 GCP dengan ≥ 3 foto — ODM butuh minimal 3 GCP (disarankan ≥ 5, tersebar merata) | 0.0e+0 | 0 | ✅ lulus |
| Pengaturan referensi aktif: GCP perkiraan juga tidak ikut ke ODM | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Titik uji terlihat di banyak foto | benar 12 foto | benar 12 foto | 0.0e+0 | 0 | ✅ lulus |
| Perkiraan dari 2 penanda: galat terbesar di foto lain | 0 px | 1.45590189218e-12 px | 1.5e-12 | 0.001 | ✅ lulus |
| 1 penanda sudah memperbaiki perkiraan dari koordinat yang diketik | benar diketik 177 px → 1 penanda 60 px → 2 penanda 0.0000 px | benar diketik 177 px → 1 penanda 60 px → 2 penanda 0.0000 px | 0.0e+0 | 0 | ✅ lulus |
| Tanpa penanda / foto belum selaras → tidak menebak | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| 5 lokasi terpisah dikenali, terurut dari yang terbanyak, semua foto masuk tepat satu lokasi | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Satu blok (rapat, renggang 90 m, jalur memanjang) tetap satu lokasi | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Tanpa GPS / satu foto aman | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| 5.000 foto dikelompokkan di bawah 1 detik | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |

## 70. Survey: dasar statistik

| Uji | Nilai seharusnya | Hasil MineGeo | Deviasi | Toleransi | Status |
|---|---|---|---|---|---|
| χ² 0.95 dof 1 (tabel) | 3.841459  | 3.84145882069  | 1.8e-7 | 0.00001 | ✅ lulus |
| χ² 0.95 dof 2 (tabel) | 5.991465  | 5.99146454713  | 4.5e-7 | 0.00001 | ✅ lulus |
| χ² 0.025 dof 10 (tabel) | 3.246973  | 3.24697278023  | 2.2e-7 | 0.00001 | ✅ lulus |
| χ² 0.975 dof 10 (tabel) | 20.483177  | 20.4831773509  | 3.5e-7 | 0.00001 | ✅ lulus |
| χ² 0.975 dof 100 (tabel) | 129.561197  | 129.561197185  | 1.9e-7 | 0.00001 | ✅ lulus |
| CEP50 lingkaran = 1,1774 σ | 1.17741002252  | 1.17741002252  | 1.6e-12 | 0.000001 | ✅ lulus |
| CE90 lingkaran = 2,1460 σ | 2.14596602629  | 2.14596602625  | 3.7e-11 | 0.000001 | ✅ lulus |
| CE95 lingkaran = 2,4477 σ | 2.44774683068  | 2.44774683065  | 3.4e-11 | 0.000001 | ✅ lulus |
| CE95 elips pipih → 1,960 σ | 1.959964  | 1.95996398498  | 1.5e-8 | 0.001 | ✅ lulus |
| Peluang normal: |x| < 1,96 | 0.95  | 0.95  | 2.2e-15 | 1e-9 | ✅ lulus |
| Elips: sumbu panjang | 5  | 5  | 0.0e+0 | 1e-12 | ✅ lulus |
| Elips: arah sumbu panjang (°) | 30  | 30  | 1.1e-14 | 1e-9 | ✅ lulus |
| Elips diputar: sumbu pendek | 2  | 2  | 0.0e+0 | 1e-12 | ✅ lulus |
| Sudut: 123°45'30", 123 45 30, 123.4530, 123,4530 dibaca sama | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Sudut salah tulis ditolak (menit 75) | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Gon → derajat | 90  | 90  | 0.0e+0 | 1e-12 | ✅ lulus |
| Pembulatan detik tidak menghasilkan 60″ | 0  | 0  | 0.0e+0 | 0 | ✅ lulus |

## 71. Survey: poligon

| Uji | Nilai seharusnya | Hasil MineGeo | Deviasi | Toleransi | Status |
|---|---|---|---|---|---|
| Kring tanpa galat, bowditch rata: koordinat = kebenaran | 0 m | 1.05374682796e-8 m | 1.1e-8 | 0.000001 | ✅ lulus |
| Kring tanpa galat, bowditch bobot: koordinat = kebenaran | 0 m | 1.05374682796e-8 m | 1.1e-8 | 0.000001 | ✅ lulus |
| Kring tanpa galat, transit rata: koordinat = kebenaran | 0 m | 1.05787044393e-8 m | 1.1e-8 | 0.000001 | ✅ lulus |
| Terikat sempurna dikenali | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Terikat sempurna: koordinat = kebenaran | 0 m | 7.78491368979e-9 m | 7.8e-9 | 0.000001 | ✅ lulus |
| Dua koordinat ujung tanpa azimut | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Dua koordinat: koordinat = kebenaran | 0 m | 8.28092791451e-9 m | 8.3e-9 | 0.000001 | ✅ lulus |
| Terbuka lepas: ditandai tanpa kontrol | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Terbuka lepas: koordinat = kebenaran | 0 m | 1.50996311877e-8 m | 1.5e-8 | 0.000001 | ✅ lulus |
| Hitungan tangan: fβ (″) | 24  | 24  | 2.2e-11 | 0.000001 | ✅ lulus |
| Hitungan tangan: koreksi tiap sudut (″) | -6  | -5.99999999999  | 5.5e-12 | 0.000001 | ✅ lulus |
| Hitungan tangan: salah penutup jarak (m) | 0.04  | 0.04  | 2.0e-14 | 1e-9 | ✅ lulus |
| Hitungan tangan: ketelitian 1 : 10.001 | 10001  | 10001  | 5.1e-9 | 0.0001 | ✅ lulus |
| Bowditch: koreksi Δ sisi pertama = f·d/ΣD | 0.00999900009999  | 0.0099990001  | 5.1e-15 | 1e-9 | ✅ lulus |
| Bowditch: koreksi sisi tegak lurus galat ikut mendapat bagian | 0.00999900009999  | 0.0099990001  | 5.1e-15 | 1e-9 | ✅ lulus |
| Transit: sisi tanpa komponen galat tidak dikoreksi | 0  | 0  | 0.0e+0 | 1e-9 | ✅ lulus |
| Transit: Σ koreksi = −f | 0.04  | 0.04  | 2.0e-14 | 1e-9 | ✅ lulus |
| Berbobot: Σ koreksi = −fβ | -30 ″ | -30 ″ | 7.1e-15 | 1e-9 | ✅ lulus |
| fβ = salah yang dimasukkan | 30 ″ | 30 ″ | 2.7e-11 | 0.001 | ✅ lulus |
| Koreksi sebanding σ² | 20.3666704696  | 20.3666704696  | 0.0e+0 | 1e-9 | ✅ lulus |
| Sudut dengan sisi pendek menerima koreksi terbesar | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Bowditch standar: rata | 7.49999999999  | 7.49999999999  | 0.0e+0 | 1e-9 | ✅ lulus |
| Salah sudut di sisi pendek: hasil berbobot lebih dekat ke kebenaran | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Salah penutup beda tinggi terhitung & dibagi habis | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Elevasi menutup kembali ke titik awal | 100 m | 100 m | 1.4e-14 | 1e-9 | ✅ lulus |
| Selisih antar metode tercatat | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |

## 72. Survey: least square 3D & resection

| Uji | Nilai seharusnya | Hasil MineGeo | Deviasi | Toleransi | Status |
|---|---|---|---|---|---|
| Kring: ukuran lebih | 16  | 16  | 0.0e+0 | 0 | ✅ lulus |
| Kring: koordinat = kebenaran | 0 m | 5.68434188608e-14 m | 5.7e-14 | 0.000001 | ✅ lulus |
| Titik situasi dihitung ulang = kebenaran | 0 m | 1.99747153536e-9 m | 2.0e-9 | 0.000001 | ✅ lulus |
| Underground 11 alat bebas: ukuran lebih | 88  | 88  | 0.0e+0 | 0 | ✅ lulus |
| Underground: X Y Z = kebenaran | 0 m | 1.06581410364e-14 m | 1.1e-14 | 0.000001 | ✅ lulus |
| 40 simulasi: σ0² rata-rata ≈ 1 | 1  | 1.03016061701  | 3.0e-2 | 0.1 | ✅ lulus |
| 40 simulasi: uji chi-square 95 % lulus pada ≥ 35 | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Titik dalam CE95 (%) | 95  | 92.803030303  | 2.2e+0 | 6 | ✅ lulus |
| Titik dalam CEP50 (%) | 50  | 45.1515151515  | 4.8e+0 | 12 | ✅ lulus |
| Tinggi dalam LE95 (%) | 95  | 98.4090909091  | 3.4e+0 | 6 | ✅ lulus |
| Salah jarak 0,1 m: chi-square gagal | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Ukuran yang salah ditunjuk tepat | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Perkiraan besar salahnya (mm) | 100  | 99.4991990992  | 5.0e-1 | 8 | ✅ lulus |
| Pencari robust menunjuk ukuran yang sama | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Titik ikat stabil: tidak ada peringatan | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Titik ikat bergeser 40 mm: yang ditunjuk CP saja | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Besar pergeseran (mm) | 40  | 36.7813441076  | 3.2e+0 | 8 | ✅ lulus |
| Jaringan bebas tetap lulus: ukuran baik, titik ikat yang salah | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Tanpa titik ikat: kesimpulan "belum dihitung", bukan "memenuhi syarat" | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Satu koordinat dari alat tanpa titik ikat: semua titik tetap tergambar pada bentuknya | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Titik tanpa ukuran pemeriksa: kesimpulan "belum bisa dipastikan" | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Poligon tertutup yang baik: memenuhi syarat | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Jaringan besar (39 alat bebas, 1 km) selesai di bawah 6 detik | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Kovarians satu titik saja = kovarians lengkap | 10522.940437 mm² | 10522.940437 mm² | 0.0e+0 | 0.000001 | ✅ lulus |
| Tanpa titik ikat: ditolak dengan alasan | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Simulasi: gyro memperkecil simpangan lateral, terowongan lebih panjang memperbesar | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Resection hanya 2 prisma: diberi peringatan | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Prisma ujung yang tidak punya ukuran lebih tidak pernah berstatus Bagus | benar bad | benar bad | 0.0e+0 | 0 | ✅ lulus |

## 73. Survey: waterpass

| Uji | Nilai seharusnya | Hasil MineGeo | Deviasi | Toleransi | Status |
|---|---|---|---|---|---|
| Jarak dari BA − BB (m) | 257  | 257  | 0.0e+0 | 1e-9 | ✅ lulus |
| Tanpa galat: salah penutup (mm) | 0  | -5.66213742559e-12  | 5.7e-12 | 1e-9 | ✅ lulus |
| Tinggi A | 102.05 m | 102.05 m | 0.0e+0 | 1e-9 | ✅ lulus |
| Toleransi LC = 12√0,257 (mm) | 6.08342009071  | 6.08342009071  | 0.0e+0 | 1e-9 | ✅ lulus |
| Salah penutup 5 mm | 5  | 4.99999999999  | 5.8e-12 | 1e-9 | ✅ lulus |
| Koreksi menurut jarak, slag 1 | -1.18677042802  | -1.18677042801  | 1.4e-12 | 1e-9 | ✅ lulus |
| Least square bobot jarak = pembagian menurut jarak | 102.052859922 m | 102.052859922 m | 0.0e+0 | 1e-9 | ✅ lulus |
| Koreksi per slag sama rata | -1.25  | -1.25  | 1.4e-12 | 1e-9 | ✅ lulus |
| Least square bobot slag = pembagian per slag | 102.0525 m | 102.0525 m | 0.0e+0 | 1e-9 | ✅ lulus |
| 5 mm masih masuk LC (6,1 mm), tidak masuk LB (4,1 mm) | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| BA + BB ≠ 2 BT dan jarak tidak seimbang ditandai | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Tinggi waterpass didahulukan | 99.42 m | 99.42 m | 0.0e+0 | 0.000001 | ✅ lulus |
| Selisih ke tinggi trigonometris ditampilkan (mm) | 20  | 21.4558336006  | 1.5e+0 | 8 | ✅ lulus |

## 74. Survey: berkas alat, Excel, laporan

| Uji | Nilai seharusnya | Hasil MineGeo | Deviasi | Toleransi | Status |
|---|---|---|---|---|---|
| Leica GSI: bidikan | 24  | 24  | 0.0e+0 | 0 | ✅ lulus |
| Leica GSI: koordinat hasil | 0 m | 0.000444824115253 m | 4.4e-4 | 0.002 | ✅ lulus |
| Trimble JobXML: bidikan | 24  | 24  | 0.0e+0 | 0 | ✅ lulus |
| Trimble JobXML: koordinat hasil (konstanta prisma ikut) | 0 m | 7.1054273576e-14 m | 7.1e-14 | 0.000001 | ✅ lulus |
| Berkas sama ditolak, bisa dipaksa | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Dua alat digabung dalam satu jaringan | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Waterpass digital Trimble DiNi: slag | 4  | 4  | 0.0e+0 | 0 | ✅ lulus |
| … tinggi A | 102.05 m | 102.05 m | 0.0e+0 | 0.000001 | ✅ lulus |
| Waterpass digital Leica GSI: slag | 4  | 4  | 0.0e+0 | 0 | ✅ lulus |
| … tinggi A | 102.05 m | 102.05 m | 1.4e-14 | 0.000001 | ✅ lulus |
| CSV Indonesia (titik koma, koma desimal) terbaca | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Templat level: tersimpan & terbaca lagi, kosong = tanpa data | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Templat trav: tersimpan & terbaca lagi, kosong = tanpa data | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Templat waterpass (id): tinggi A | 102.05 m | 102.05 m | 0.0e+0 | 0.000001 | ✅ lulus |
| Templat poligon (id): sudut DMS, tinggi alat & prisma, biasa / luar biasa, titik ikat | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Templat waterpass (en): tinggi A | 102.05 m | 102.05 m | 0.0e+0 | 0.000001 | ✅ lulus |
| Templat poligon (en): sudut DMS, tinggi alat & prisma, biasa / luar biasa, titik ikat | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Laporan memuat CEP50, CE95, LE95, status, chi-square | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Laporan tanpa NaN / undefined | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Buku Excel: satu lembar per bagian | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| CSV koordinat memuat semua titik | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Ringkasan memenuhi syarat | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |

## 75. Survey: hasil masuk ke peta tanpa menyentuh gambar

| Uji | Nilai seharusnya | Hasil MineGeo | Deviasi | Toleransi | Status |
|---|---|---|---|---|---|
| Layer baru dengan nama unik | benar {"made":[{"id":15,"name":"Gambar saya (2)","color":"#facc15","visible":true,"items":[{"id":16,"type":"points","sn":1,"closed":false,"pts":[[1,2,3,"P1"]],"attr":{"TITIK":"P1"}}]},{"id":17,"name":"garis","color":"#38bdf8","visible":true,"items":[{"id":18,"type":"line","sn":1,"closed":false,"pts":[[0,0,0,""],[1,1,1,""]]}]}],"n":1} | benar {"made":[{"id":15,"name":"Gambar saya (2)","color":"#facc15","visible":true,"items":[{"id":16,"type":"points","sn":1,"closed":false,"pts":[[1,2,3,"P1"]],"attr":{"TITIK":"P1"}}]},{"id":17,"name":"garis","color":"#38bdf8","visible":true,"items":[{"id":18,"type":"line","sn":1,"closed":false,"pts":[[0,0,0,""],[1,1,1,""]]}]}],"n":1} | 0.0e+0 | 0 | ✅ lulus |
| Gambar lama, layer aktif, dan seleksi tidak berubah | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Satu undo membuang semuanya | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |

## 77. Survey: kontrol 4 BM & poligon pergi–pulang

| Uji | Nilai seharusnya | Hasil MineGeo | Deviasi | Toleransi | Status |
|---|---|---|---|---|---|
| 4 BM: rute BM2 → BM3, diikat BM1 dan BM4 | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| 4 BM: koordinat = kebenaran | 0 m | 7.78491368979e-9 m | 7.8e-9 | 0.000001 | ✅ lulus |
| 4 BM: kedua pasangan BM diperiksa jarak dan tingginya | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| BM1 digeser 50 mm: selisih jarak BM1–BM2 (mm) | 40  | 40.0044958611  | 4.5e-3 | 0.2 | ✅ lulus |
| BM4 tinggi salah 80 mm: selisih beda tinggi (mm) | 80  | 79.9999995983  | 4.0e-7 | 0.01 | ✅ lulus |
| Kontrol 4 BM: BM yang salah membuat hasil tidak memenuhi syarat | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Mode otomatis: cukup peringatan | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| 4 BM tanpa bidikan ke BM4: disebut belum lengkap | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Pergi–pulang: rute bolak-balik disusun sendiri | benar P1>P2>P3>P4>P3>P2>P1 | benar P1>P2>P3>P4>P3>P2>P1 | 0.0e+0 | 0 | ✅ lulus |
| Pergi–pulang: koordinat = kebenaran | 0 m | 1.02538763949e-8 m | 1.0e-8 | 0.000001 | ✅ lulus |
| Salah penutup nol tanpa galat | 0  | 5.07335185011e-10  | 5.1e-10 | 0.00001 | ✅ lulus |
| Mode otomatis mengenali pergi–pulang | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Rute diketik sampai titik terjauh: jalan pulang dilengkapi | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Alat juga berdiri di titik terjauh | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| … koordinat = kebenaran | 0 m | 1.02538761749e-8 m | 1.0e-8 | 0.000001 | ✅ lulus |
| Alat tidak didirikan lagi di BM awal: koordinat tertutup, sudut tidak | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Sudut P2 pergi salah 40″: salah penutup sudut | 40 ″ | 40 ″ | 3.2e-11 | 0.001 | ✅ lulus |
| Titik yang sudutnya berbeda ditunjuk: P2 | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Selisih sudut P2 pergi − pulang | 40 ″ | 40.0000000002 ″ | 2.0e-10 | 0.001 | ✅ lulus |
| … dan hasilnya tidak memenuhi syarat | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Jarak P2–P1 pulang salah: sisi itu saja yang ditandai | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Jarak pergi tidak tercampur ukuran pulang (mm) | 25  | 24.9928082331  | 7.2e-3 | 0.5 | ✅ lulus |
| Tanpa ukuran pulang: ditolak, tidak mengaku terkontrol | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Rute bolak-balik dari satu kali ukur tidak menghasilkan penutup palsu | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Kolom Arah menentukan pergi / pulang walau urutan berkas terbalik | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Pulang lewat titik lain: ditutup ke BM awal | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| … koordinat = kebenaran | 0 m | 1.05374682796e-8 m | 1.1e-8 | 0.000001 | ✅ lulus |
| Koordinat akhir = rata-rata pergi dan pulang | 512180.007284 m | 512180.007284 m | 0.0e+0 | 1e-9 | ✅ lulus |
| Elevasi menutup ke BM awal | 100 m | 100 m | 1.4e-14 | 1e-9 | ✅ lulus |
| Laporan memuat pemeriksaan BM, koordinat, sudut, dan jarak pergi–pulang | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Format Excel: alat didirikan ulang di titik yang sama = berdiri alat baru | 6  | 6  | 0.0e+0 | 0 | ✅ lulus |

## 78. Survey: kalibrasi titik (koordinat saja)

| Uji | Nilai seharusnya | Hasil MineGeo | Deviasi | Toleransi | Status |
|---|---|---|---|---|---|
| Putaran 0°, skala 1 (shift): semua titik = kebenaran | 0 m | 0 m | 0.0e+0 | 0.000001 | ✅ lulus |
| Putaran 12.5°, skala 1 (rigid): semua titik = kebenaran | 0 m | 1.863554422e-9 m | 1.9e-9 | 0.000001 | ✅ lulus |
| … putaran terhitung (°) | 12.5  | 12.5  | 0.0e+0 | 1e-8 | ✅ lulus |
| Putaran 170°, skala 1 (rigid): semua titik = kebenaran | 0 m | 1.863554422e-9 m | 1.9e-9 | 0.000001 | ✅ lulus |
| … putaran terhitung (°) | 170  | 170  | 0.0e+0 | 1e-8 | ✅ lulus |
| Putaran -40°, skala 1.0002 (sim): semua titik = kebenaran | 0 m | 1.863554422e-9 m | 1.9e-9 | 0.000001 | ✅ lulus |
| … putaran terhitung (°) | -40  | -40  | 7.1e-15 | 1e-8 | ✅ lulus |
| BM salah 250 mm ditunjuk tepat satu | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Besar salahnya dihitung dari BM lain (mm) | 250  | 253.46553898  | 3.5e+0 | 15 | ✅ lulus |
| BM itu dimatikan: memenuhi syarat | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Tinggi BM salah ditunjuk tepat | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Bidang miring tinggi: semua titik = kebenaran | 0 m | 1.86355450024e-9 m | 1.9e-9 | 0.000001 | ✅ lulus |
| 2 BM dengan skala bebas: tidak mengaku terperiksa posisinya | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| 1 BM: geser saja, belum bisa dipastikan | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Tanpa BM: tidak ada hasil | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Cara posisi kurang: disarankan putar / skala, BM tidak disalahkan | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Kolom E dan N tertukar dikenali | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Data asli tidak diubah | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Pasangan otomatis menurut nama (P-001 = p1) | 2  | 2  | 0.0e+0 | 0 | ✅ lulus |
| Urutan kolom ditebak: PNEZD, PENZD, ENZ | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Format Excel kalibrasi: lembar titik dan lembar BM dibedakan | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| String Surpac tetap garis dengan nomor string sama | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| … posisinya ikut bergeser | 512100  | 512100  | 0.0e+0 | 1e-9 | ✅ lulus |
| … tingginya ikut bergeser | 22  | 22  | 0.0e+0 | 1e-9 | ✅ lulus |
| 100.000 titik dikalibrasi di bawah 3 detik | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |

## 86. Survey: salah tulis di data mentah, poligon terikat di awal, contoh Excel

| Uji | Nilai seharusnya | Hasil MineGeo | Deviasi | Toleransi | Status |
|---|---|---|---|---|---|
| Nama alat ditulis ulang di tiap sasaran tetap satu berdiri alat | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| … hasilnya sama dengan cara tulis biasa | 0 m | 0 m | 0.0e+0 | 1e-9 | ✅ lulus |
| … dan diberitahukan saat impor | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Pergi–pulang: alat yang didirikan ulang tetap dipisah | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Proyek lama: berdiri alat terpecah ditemukan | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| … sesudah digabung poligon terhitung | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Salah ketik V derajat (satu angka): baris ditemukan dan hanya baris itu yang disarankan | benar [{"i":11,"v":"91°01'21\""}] | benar [{"i":11,"v":"91°01'21\""}] | 0.0e+0 | 0 | ✅ lulus |
| … angka yang disarankan = angka asli | 91.0225 ° | 91.0225 ° | 0.0e+0 | 0.000001 | ✅ lulus |
| … nilai semula tersimpan | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Salah ketik V menit: baris ditemukan dan hanya baris itu yang disarankan | benar [{"i":18,"v":"268°19'30\""}] | benar [{"i":18,"v":"268°19'30\""}] | 0.0e+0 | 0 | ✅ lulus |
| … angka yang disarankan = angka asli | 268.325 ° | 268.325 ° | 0.0e+0 | 0.000001 | ✅ lulus |
| … nilai semula tersimpan | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Salah ketik Hz derajat: baris ditemukan dan hanya baris itu yang disarankan | benar [{"i":21,"v":"333°27'22\""}] | benar [{"i":21,"v":"333°27'22\""}] | 0.0e+0 | 0 | ✅ lulus |
| … angka yang disarankan = angka asli | 333.456111111 ° | 333.456111111 ° | 0.0e+0 | 0.000001 | ✅ lulus |
| … nilai semula tersimpan | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Kolimasi tetap 50″ di semua bidikan tidak dianggap salah | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| B / LB tertukar terhadap sudut V ditemukan | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Nama P2 dan p2 ditemukan sebagai nama yang hampir sama | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| … sesudah disamakan poligon terhitung | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Jarak maju–balik berbeda dilaporkan | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Tinggi alat kosong dilaporkan | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Terikat di awal: rute, backsight, dan titik terakhir tanpa alat | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| … P1 dekat koordinat sebenarnya | 0 m | 0.000549012721888 m | 5.5e-4 | 0.015 | ✅ lulus |
| … P4 dekat koordinat sebenarnya | 0 m | 0.00279599502899 m | 2.8e-3 | 0.015 | ✅ lulus |
| … ketelitian membesar menjauhi titik awal | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| … laporan menyebut tanpa koreksi, bukan memenuhi syarat | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Data kring dihitung sebagai terbuka: berhenti di titik baru terakhir | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Kring dipilih: kembali ke titik awal | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Jenis pengukuran dikenali dari data: awal | benar awal | benar awal | 0.0e+0 | 0 | ✅ lulus |
| Jenis pengukuran dikenali dari data: kring | benar kring | benar kring | 0.0e+0 | 0 | ✅ lulus |
| Jenis pengukuran dikenali dari data: kring2 | benar kring | benar kring | 0.0e+0 | 0 | ✅ lulus |
| Jenis pengukuran dikenali dari data: kringaz | benar kring | benar kring | 0.0e+0 | 0 | ✅ lulus |
| Jenis pengukuran dikenali dari data: 2bm | benar 2bm | benar 2bm | 0.0e+0 | 0 | ✅ lulus |
| Jenis pengukuran dikenali dari data: 4bm | benar 4bm | benar 4bm | 0.0e+0 | 0 | ✅ lulus |
| Jenis pengukuran dikenali dari data: pp | benar pp | benar pp | 0.0e+0 | 0 | ✅ lulus |
| Jenis pengukuran dikenali dari data: jar | benar jar | benar jar | 0.0e+0 | 0 | ✅ lulus |
| Jenis pengukuran dikenali dari data: ls | benar ls | benar ls | 0.0e+0 | 0 | ✅ lulus |
| Excel contoh terbaca kembali (id) | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Excel contoh terbaca kembali (en) | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Excel contoh: hitungannya rumus, bukan angka mati | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |

## 87. Survey: BM kedua ditahan / azimut saja, koreksi menurut jarak, pencari ukuran yang salah

| Uji | Nilai seharusnya | Hasil MineGeo | Deviasi | Toleransi | Status |
|---|---|---|---|---|---|
| Kedua BM ditahan (rata): rute berakhir di BM kedua | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| … fβ = hitungan mandiri | -3.49999999962 ″ | -3.49999999892 ″ | 7.0e-10 | 0.00001 | ✅ lulus |
| … koordinat = hitungan mandiri | 0 m | 0 m | 0.0e+0 | 1e-7 | ✅ lulus |
| Azimut saja (rata): poligon ditutup di titik awalnya sendiri | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| … fβ = hitungan mandiri | -3.49999999962 ″ | -3.49999999928 ″ | 3.4e-10 | 0.00001 | ✅ lulus |
| … koordinat = hitungan mandiri | 0 m | 0 m | 0.0e+0 | 1e-7 | ✅ lulus |
| Kedua BM ditahan (jarak): rute berakhir di BM kedua | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| … fβ = hitungan mandiri | -3.49999999962 ″ | -3.49999999892 ″ | 7.0e-10 | 0.00001 | ✅ lulus |
| … koordinat = hitungan mandiri | 0 m | 0 m | 0.0e+0 | 1e-7 | ✅ lulus |
| Azimut saja (jarak): poligon ditutup di titik awalnya sendiri | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| … fβ = hitungan mandiri | -3.49999999962 ″ | -3.49999999928 ″ | 3.4e-10 | 0.00001 | ✅ lulus |
| … koordinat = hitungan mandiri | 0 m | 0 m | 0.0e+0 | 1e-7 | ✅ lulus |
| 4 BM, koreksi sudut menurut jarak = hitungan mandiri | 0 m | 0 m | 0.0e+0 | 1e-7 | ✅ lulus |
| … sudut penutup tidak dikoreksi, sisi terpendek paling besar | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Azimut saja (trav): BM1 meleset 60 mm, titik poligon tidak bergeser | 0 mm | 0.00000226037668052 mm | 2.3e-6 | 0.01 | ✅ lulus |
| … tetap memenuhi syarat, selisihnya hanya dicatat | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| … koordinat BM1 tetap seperti yang diberikan | 0 m | 0 m | 0.0e+0 | 1e-9 | ✅ lulus |
| Azimut saja (ls): BM1 meleset 60 mm, titik poligon tidak bergeser | 0 mm | 0.00000251373542492 mm | 2.5e-6 | 0.01 | ✅ lulus |
| … tetap memenuhi syarat, selisihnya hanya dicatat | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| … koordinat BM1 tetap seperti yang diberikan | 0 m | 0 m | 0.0e+0 | 1e-9 | ✅ lulus |
| Kedua BM ditahan: selisih 60 mm dinyatakan gagal dan pilihan azimut saja ditawarkan | benar 37.2 | benar 37.2 | 0.0e+0 | 0 | ✅ lulus |
| … satu klik menyelesaikannya | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Azimut saja tanpa jarak antar-BM: hanya sudut yang menutup, dan dikatakan | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| … kedua BM ditahan tetap bisa dihitung | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Titik awal dibalik: lewat BM kedua dulu, rute tetap memakai semua sisi | benar BM2>P1>P2>P3>P4>BM1 | benar BM2>P1>P2>P3>P4>BM1 | 0.0e+0 | 0 | ✅ lulus |
| Kring biasa (BM kedua hanya dibidik): hasil kedua pilihan sama | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Kembali ke 2 BM awal: rute, backsight, dan foresight | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| … fβ = hitungan mandiri | 3.50000000044 ″ | 3.50000000044 ″ | 4.4e-16 | 0.00001 | ✅ lulus |
| … salah penutup jarak = hitungan mandiri | 0.00185837085259 m | 0.00185837085257 m | 1.6e-14 | 1e-7 | ✅ lulus |
| … koordinat = hitungan mandiri | 0 m | 0 m | 0.0e+0 | 1e-7 | ✅ lulus |
| … koordinat BM1 tetap | 0 m | 0 m | 0.0e+0 | 1e-9 | ✅ lulus |
| … koordinat BM2 tetap | 0 m | 0 m | 0.0e+0 | 1e-9 | ✅ lulus |
| Terikat sempurna dengan BM3 = BM2 dan BM4 = BM1: hasil sama | 0 m | 0 m | 0.0e+0 | 1e-9 | ✅ lulus |
| … dan memenuhi syarat | benar Jarak {a} – {b}: menurut TS {x} m, menurut koordinat {y} m, berbeda {d} mm. Hanya dicatat; {k} dipakai untuk azimut saja.,Chi-square di bawah batas: ketelitian alat di Pengaturan terlalu longgar (hasil tetap aman) | benar Jarak {a} – {b}: menurut TS {x} m, menurut koordinat {y} m, berbeda {d} mm. Hanya dicatat; {k} dipakai untuk azimut saja.,Chi-square di bawah batas: ketelitian alat di Pengaturan terlalu longgar (hasil tetap aman) | 0.0e+0 | 0 | ✅ lulus |
| … BM1 meleset 50 mm searah garis (trav): titik tidak bergeser | 0 mm | 6.40284270048e-7 mm | 6.4e-7 | 0.01 | ✅ lulus |
| … tetap memenuhi syarat | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| … BM1 meleset 50 mm searah garis (ls): titik tidak bergeser | 0 mm | 0.00000190668964691 mm | 1.9e-6 | 0.01 | ✅ lulus |
| … tetap memenuhi syarat | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| … tanpa bidikan akhir ke BM1: dinyatakan belum lengkap | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| … BM1 meleset 1 m: diperingatkan, mungkin salah nama BM | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| … sudut di P2 salah 5′: ditunjuk | benar Kemungkinan besar sudut di {s} salah sekitar {d}{"s":"P2","t":"P3","d":"0°05'04\"","x":"P1","y":"P3","a":122,"b":1} | benar Kemungkinan besar sudut di {s} salah sekitar {d}{"s":"P2","t":"P3","d":"0°05'04\"","x":"P1","y":"P3","a":122,"b":1} | 0.0e+0 | 0 | ✅ lulus |
| … sudut di BM2 salah 5′: ditunjuk | benar Kemungkinan besar sudut di {s} salah sekitar {d}{"s":"BM2","t":"P1","d":"0°05'04\"","x":"P4","y":"BM1","a":134,"b":3} | benar Kemungkinan besar sudut di {s} salah sekitar {d}{"s":"BM2","t":"P1","d":"0°05'04\"","x":"P4","y":"BM1","a":134,"b":3} | 0.0e+0 | 0 | ✅ lulus |
| Jaringan bercabang (2bm ): rute utama tidak tersesat ke cabang | benar BM2,P1,P2,P3,P4,BM2 | benar BM2,P1,P2,P3,P4,BM2 | 0.0e+0 | 0 | ✅ lulus |
| … least square menghitung semua titik, termasuk cabang | 0 m | 2.21980646868e-13 m | 2.2e-13 | 0.0001 | ✅ lulus |
| … cabang gantung ditandai tanpa pemeriksa, cabang tertutup tidak | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Jaringan bercabang (kring dua): rute utama tidak tersesat ke cabang | benar BM2,P1,P2,P3,P4,BM1 | benar BM2,P1,P2,P3,P4,BM1 | 0.0e+0 | 0 | ✅ lulus |
| … least square menghitung semua titik, termasuk cabang | 0 m | 2.41166201654e-13 m | 2.4e-13 | 0.0001 | ✅ lulus |
| … cabang gantung ditandai tanpa pemeriksa, cabang tertutup tidak | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Jaringan bercabang (kring az): rute utama tidak tersesat ke cabang | benar BM2,P1,P2,P3,P4,BM1,BM2 | benar BM2,P1,P2,P3,P4,BM1,BM2 | 0.0e+0 | 0 | ✅ lulus |
| … least square menghitung semua titik, termasuk cabang | 0 m | 8.98773367956e-14 m | 9.0e-14 | 0.0001 | ✅ lulus |
| … cabang gantung ditandai tanpa pemeriksa, cabang tertutup tidak | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Jaringan bercabang (4bm ): rute utama tidak tersesat ke cabang | benar BM2,P1,P2,P3,P4,BM1 | benar BM2,P1,P2,P3,P4,BM1 | 0.0e+0 | 0 | ✅ lulus |
| … least square menghitung semua titik, termasuk cabang | 0 m | 2.41166201654e-13 m | 2.4e-13 | 0.0001 | ✅ lulus |
| … cabang gantung ditandai tanpa pemeriksa, cabang tertutup tidak | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Pemeriksaan BM: BM benar dinyatakan cocok | benar [{"lv":"ok","t":"BM cocok dengan ukurannya, jadi aman ditahan tetap."},{"lv":"info","t":"Arah {a} – {b} tidak bisa diperiksa dengan 2 BM: bila salah 10 mm menyamping, titik terjauh ikut bergeser {y} mm.","v":{"a":"BM1","b":"BM2","y":26}}] | benar [{"lv":"ok","t":"BM cocok dengan ukurannya, jadi aman ditahan tetap."},{"lv":"info","t":"Arah {a} – {b} tidak bisa diperiksa dengan 2 BM: bila salah 10 mm menyamping, titik terjauh ikut bergeser {y} mm.","v":{"a":"BM1","b":"BM2","y":26}}] | 0.0e+0 | 0 | ✅ lulus |
| … selisih tahap 1 = selisih jarak BM dari ukuran, setelah penutup dibagi | 1.81969144819 mm | 1.17263804697 mm | 6.5e-1 | 3 | ✅ lulus |
| … BM1 meleset 40 mm: ukuran baik, BM berbeda, tidak menunjuk BM mana | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| … besarnya selisih | -38.827361953 mm | -38.8273613905 mm | 5.6e-7 | 0.01 | ✅ lulus |
| … nilai uji tahap 1 tidak berubah | 0.360861361866  | 0.360861361847  | 1.9e-11 | 0.000001 | ✅ lulus |
| … BM1 meleset menyamping: tidak terlihat dari 2 BM, dan itu diberitahukan | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| … σ BM diisi 25 mm + least square: selisih diterima, peringatan jarak BM hilang | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| … BM1 ikut terkoreksi, BM2 tetap | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| … σ diisi tetapi Bowditch: disarankan least square | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| … sudut P2 salah 5′: ukuran yang disalahkan, bukan BM | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| … 4 BM, BM3 meleset 200 mm: ketahuan, tetapi sudut belum terperiksa di tahap 1 | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| … 4 BM benar: cocok | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| … 4 BM, pasangan akhir meleset 40 mm: masih masuk syarat poligon, tetapi diberitahukan | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| … BM1 dan BM4 hanya dibidik sudutnya: tetap diperiksa | benar [3,[{"name":"BM3","e":512021.36417733005,"n":9912214.907965042,"de":0.00017733004642650485,"dn":0.0009650420397520065,"d":0.0009811993089349075,"along":0.0009778506039034472,"sx":0}]] | benar [3,[{"name":"BM3","e":512021.36417733005,"n":9912214.907965042,"de":0.00017733004642650485,"dn":0.0009650420397520065,"d":0.0009811993089349075,"along":0.0009778506039034472,"sx":0}]] | 0.0e+0 | 0 | ✅ lulus |
| … dan BM3 yang meleset tetap ketahuan | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| … 2bm : selisih BM hanya dicatat | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| … kring az: selisih BM hanya dicatat | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| … BM1 meleset 0.9 m: diminta periksa nama / koordinat | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| … poligon terikat di awal: tidak diuji | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| … laporan memuat bagian Pemeriksaan BM | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Urutan titik 4bm (trav) | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Urutan titik 4bm (ls) | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Urutan titik kring2 (trav) | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Urutan titik kring2 (ls) | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Urutan titik 2bm (trav) | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Urutan titik 2bm (ls) | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Urutan titik pp (trav) | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Urutan titik pp (ls) | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Sudut di P3 salah 5′ (kring2): ditunjuk tepat, dengan barisnya | benar Kemungkinan besar sudut di {s} salah sekitar {d}{"s":"P3","t":"P2","d":"0°04'57\"","x":"P2","y":"P4","a":181,"b":6} | benar Kemungkinan besar sudut di {s} salah sekitar {d}{"s":"P3","t":"P2","d":"0°04'57\"","x":"P2","y":"P4","a":181,"b":6} | 0.0e+0 | 0 | ✅ lulus |
| … data tidak diubah sendiri | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Sudut di P1 salah 5′ (4bm): ditunjuk tepat, dengan barisnya | benar Kemungkinan besar sudut di {s} salah sekitar {d}{"s":"P1","t":"BM2","d":"0°05'05\"","x":"BM2","y":"P2","a":99,"b":4} | benar Kemungkinan besar sudut di {s} salah sekitar {d}{"s":"P1","t":"BM2","d":"0°05'05\"","x":"BM2","y":"P2","a":99,"b":4} | 0.0e+0 | 0 | ✅ lulus |
| … data tidak diubah sendiri | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Sudut di P2 salah 5′ (kring): ditunjuk tepat, dengan barisnya | benar Kemungkinan besar sudut di {s} salah sekitar {d}{"s":"P2","t":"P3","d":"0°05'00\"","x":"P1","y":"P3","a":101,"b":2} | benar Kemungkinan besar sudut di {s} salah sekitar {d}{"s":"P2","t":"P3","d":"0°05'00\"","x":"P1","y":"P3","a":101,"b":2} | 0.0e+0 | 0 | ✅ lulus |
| … data tidak diubah sendiri | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Dua sudut salah sekaligus: tidak menunjuk satu titik dengan yakin | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Jarak P2–P3 salah 1 m, diukur satu arah: ditunjuk tepat | benar {"s":"P2 – P3","d":1004,"l":1004,"x":"86.536","y":"85.532"} | benar {"s":"P2 – P3","d":1004,"l":1004,"x":"86.536","y":"85.532"} | 0.0e+0 | 0 | ✅ lulus |
| Jarak maju–balik berbeda: penutup menunjukkan arah mana yang salah | benar {"x":"P2","y":"P3"} | benar {"x":"P2","y":"P3"} | 0.0e+0 | 0 | ✅ lulus |
| Pergi–pulang: sudut yang berbeda ditunjuk beserta barisnya | benar Sudut di {s} ({a} → {b}) pergi dan pulang berbeda {d}|Pergi {x}, pulang {y}. Periksa kedua berdiri alat ini dengan buku ukur, atau ukur ulang di titik ini saja. | benar Sudut di {s} ({a} → {b}) pergi dan pulang berbeda {d}|Pergi {x}, pulang {y}. Periksa kedua berdiri alat ini dengan buku ukur, atau ukur ulang di titik ini saja. | 0.0e+0 | 0 | ✅ lulus |
| Dua seri yang cocok: tanpa temuan | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Seri kedua dengan lingkaran digeser 1°: tanpa temuan | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Satu bacaan di seri kedua salah 6′: ditunjuk | benar {"q":"Hz","a":"P2","b":"P3","n":2,"d":"0°06'00\""} | benar {"q":"Hz","a":"P2","b":"P3","n":2,"d":"0°06'00\""} | 0.0e+0 | 0 | ✅ lulus |
| Alat didirikan dua kali dan cocok: tanpa temuan | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Bidikan BM1 di akhir berbeda dari di awal: ketahuan | benar {"s":"BM2","a":"P4","b":"BM1","d":"0°12'00\""} | benar {"s":"BM2","a":"P4","b":"BM1","d":"0°12'00\""} | 0.0e+0 | 0 | ✅ lulus |
| Pasangan BM terlalu dekat diberi peringatan | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Laporan menyebut kedua BM ditahan dan koreksi menurut jarak | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Laporan menyebut BM kedua untuk azimut saja dan koreksi menurut jarak | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |

## 88. Survey: contoh soal dari buku geodesi & geometri bumi tanpa pendekatan

| Uji | Nilai seharusnya | Hasil MineGeo | Deviasi | Toleransi | Status |
|---|---|---|---|---|---|
| Buku: Ghilani12 6 Height: koordinat sama dengan jawaban (mm) | 0.0000313361283588  | 0  | 3.1e-5 | 0.002 | ✅ lulus |
| … simpangan baku, σ0, dan derajat kebebasan sama | benar 0.0000019193697999853043 0.6511842618398985 0.65118426 3 | benar 0.0000019193697999853043 0.6511842618398985 0.65118426 3 | 0.0e+0 | 0 | ✅ lulus |
| Buku: Niemeier Height: koordinat sama dengan jawaban (mm) | 0.0000497387944165  | 0  | 5.0e-5 | 0.002 | ✅ lulus |
| … simpangan baku, σ0, dan derajat kebebasan sama | benar 0.0000024922072896504943 3.394176294407217 3.3941763 4 | benar 0.0000024922072896504943 3.394176294407217 3.3941763 4 | 0.0e+0 | 0 | ✅ lulus |
| Buku: Ghilani14 5 Distance: koordinat sama dengan jawaban (mm) | 0.0000339932739735  | 0  | 3.4e-5 | 0.002 | ✅ lulus |
| … simpangan baku, σ0, dan derajat kebebasan sama | benar 2.0081592388976333e-8 13.590535813593553 13.590536 1 | benar 2.0081592388976333e-8 13.590535813593553 13.590536 1 | 0.0e+0 | 0 | ✅ lulus |
| Buku: Ghilani15 5 Angle: koordinat sama dengan jawaban (mm) | 0.00000491968421557  | 0  | 4.9e-6 | 0.002 | ✅ lulus |
| … simpangan baku, σ0, dan derajat kebebasan sama | benar 2.4687070465656547e-7 0.6029976991941123 0.6029977 1 | benar 2.4687070465656547e-7 0.6029976991941123 0.6029977 1 | 0.0e+0 | 0 | ✅ lulus |
| Buku: Ghilani16 1 Traverse: koordinat sama dengan jawaban (mm) | 0.0000334082415065  | 0  | 3.3e-5 | 0.002 | ✅ lulus |
| … simpangan baku, σ0, dan derajat kebebasan sama | benar 5.002453644653571e-7 1.8187137802262467 1.8187138 3 | benar 5.002453644653571e-7 1.8187137802262467 1.8187138 3 | 0.0e+0 | 0 | ✅ lulus |
| Buku: Ghilani16 2 DistanceAngleAzimuth: koordinat sama dengan jawaban (mm) | 0.000104962964542  | 0  | 1.0e-4 | 0.002 | ✅ lulus |
| … simpangan baku, σ0, dan derajat kebebasan sama | benar 0.000005008943896434026 0.3526156593503689 0.35261578 12 | benar 0.000005008943896434026 0.3526156593503689 0.35261578 12 | 0.0e+0 | 0 | ✅ lulus |
| Buku: Niemeier DistanceDirection: koordinat sama dengan jawaban (mm) | 0.0000334293872584  | 0  | 3.3e-5 | 0.002 | ✅ lulus |
| … simpangan baku, σ0, dan derajat kebebasan sama | benar 0.0000014603877313001945 0.9664031716094746 0.96640317 8 | benar 0.0000014603877313001945 0.9664031716094746 0.96640317 8 | 0.0e+0 | 0 | ✅ lulus |
| Buku: Benning83 DistanceDirection: koordinat sama dengan jawaban (mm) | 0.0000340959039995  | 0  | 3.4e-5 | 0.002 | ✅ lulus |
| … simpangan baku, σ0, dan derajat kebebasan sama | benar 6.55813733430044e-7 0.4574579076942682 0.45745791 5 | benar 6.55813733430044e-7 0.4574579076942682 0.45745791 5 | 0.0e+0 | 0 | ✅ lulus |
| Buku: Grossmann Direction: koordinat sama dengan jawaban (mm) | 0.000487591023557  | 0  | 4.9e-4 | 0.002 | ✅ lulus |
| … simpangan baku, σ0, dan derajat kebebasan sama | benar 0.000002421813645625548 1.5389257138684156 1.53892584 8 | benar 0.000002421813645625548 1.5389257138684156 1.53892584 8 | 0.0e+0 | 0 | ✅ lulus |
| Buku: Wolf DistanceDirectionAngle: koordinat sama dengan jawaban (mm) | 0.0000446452759206  | 0  | 4.5e-5 | 0.002 | ✅ lulus |
| … simpangan baku, σ0, dan derajat kebebasan sama | benar 0.00002569442040301073 0.40808384703469475 0.40808384000000003 14 | benar 0.00002569442040301073 0.40808384703469475 0.40808384000000003 14 | 0.0e+0 | 0 | ✅ lulus |
| Buku: Baumann23 3 4: koordinat sama dengan jawaban (mm) | 0.000544580430528  | 0  | 5.4e-4 | 0.002 | ✅ lulus |
| … simpangan baku, σ0, dan derajat kebebasan sama | benar 7.747223274012782e-7 1.1395619519894966 1.13956065 5 | benar 7.747223274012782e-7 1.1395619519894966 1.13956065 5 | 0.0e+0 | 0 | ✅ lulus |
| Buku: Wolf 3D DistanceVerticalAngle: koordinat sama dengan jawaban (mm) | 0.0000422853645432  | 0  | 4.2e-5 | 0.002 | ✅ lulus |
| … simpangan baku, σ0, dan derajat kebebasan sama | benar 0.0000015715398667959235 0.46507231726264403 0.46507232 5 | benar 0.0000015715398667959235 0.46507231726264403 0.46507232 5 | 0.0e+0 | 0 | ✅ lulus |
| Bumi eksak, pit 150 km dari meridian tengah, maju–balik: poligon = kebenaran (mm) | 0.703224727468  | 0  | 7.0e-1 | 2 | ✅ lulus |
| … least square = kebenaran (mm) | 0.702622694874  | 0  | 7.0e-1 | 2 | ✅ lulus |
| Bumi eksak, pit 150 km dari meridian tengah, satu arah: poligon = kebenaran (mm) | 0.704245840846  | 0  | 7.0e-1 | 2 | ✅ lulus |
| … least square = kebenaran (mm) | 0.703486205756  | 0  | 7.0e-1 | 2 | ✅ lulus |
| Bumi eksak, decline 1 : 7 turun 265 m, maju–balik: poligon = kebenaran (mm) | 0.321813789479  | 0  | 3.2e-1 | 2 | ✅ lulus |
| … least square = kebenaran (mm) | 0.321740158223  | 0  | 3.2e-1 | 2 | ✅ lulus |
| Bumi eksak, decline 1 : 7 turun 265 m, satu arah: poligon = kebenaran (mm) | 0.321139578312  | 0  | 3.2e-1 | 2 | ✅ lulus |
| … least square = kebenaran (mm) | 0.321064107272  | 0  | 3.2e-1 | 2 | ✅ lulus |
| Bumi eksak, ramp 30°, maju–balik: poligon = kebenaran (mm) | 1.33338524665  | 0  | 1.3e+0 | 2 | ✅ lulus |
| … least square = kebenaran (mm) | 1.33343241132  | 0  | 1.3e+0 | 2 | ✅ lulus |
| Bumi eksak, ramp 30°, satu arah: poligon = kebenaran (mm) | 1.34285487235  | 0  | 1.3e+0 | 2 | ✅ lulus |
| … least square = kebenaran (mm) | 1.34292033752  | 0  | 1.3e+0 | 2 | ✅ lulus |
| Bumi eksak, 5 km di tepi zona, maju–balik: poligon = kebenaran (mm) | 1.45075250287  | 0  | 1.5e+0 | 2.5 | ✅ lulus |
| … least square = kebenaran (mm) | 1.44755281714  | 0  | 1.4e+0 | 2.5 | ✅ lulus |
| Bumi eksak, 5 km di tepi zona, satu arah: poligon = kebenaran (mm) | 1.53904738265  | 0  | 1.5e+0 | 2.5 | ✅ lulus |
| … least square = kebenaran (mm) | 1.53588445062  | 0  | 1.5e+0 | 2.5 | ✅ lulus |
| Bumi eksak, pegunungan 2500 m, maju–balik: poligon = kebenaran (mm) | 5.96562361365  | 0  | 6.0e+0 | 8 | ✅ lulus |
| … least square = kebenaran (mm) | 5.97297343069  | 0  | 6.0e+0 | 8 | ✅ lulus |
| Bumi eksak, pegunungan 2500 m, satu arah: poligon = kebenaran (mm) | 5.97250584119  | 0  | 6.0e+0 | 8 | ✅ lulus |
| … least square = kebenaran (mm) | 5.98006007316  | 0  | 6.0e+0 | 8 | ✅ lulus |
| Undulasi geoid 50 m: jarak berubah (ppm) | 7.84793834652  | 7.8480615288  | 1.2e-4 | 0.01 | ✅ lulus |

## 89. Survey: titik dan baseline yang dipilih di peta

| Uji | Nilai seharusnya | Hasil MineGeo | Deviasi | Toleransi | Status |
|---|---|---|---|---|---|
| Titik situasi bernama sama tetap dua titik; bidikan ditolak tidak bisa dipilih | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Jarak datar A–B | 50  | 50  | 0.0e+0 | 1e-9 | ✅ lulus |
| Azimut A–B | 36.8698976458  | 36.8698976  | 4.6e-8 | 0.000001 | ✅ lulus |
| ΔE | 30  | 30  | 0.0e+0 | 1e-9 | ✅ lulus |
| ΔN | 40  | 40  | 0.0e+0 | 1e-9 | ✅ lulus |
| ΔZ | 12  | 12  | 0.0e+0 | 1e-9 | ✅ lulus |
| Jarak miring | 51.4198405287  | 51.4198405287  | 0.0e+0 | 1e-9 | ✅ lulus |
| Kemiringan (%) | 24  | 24  | 0.0e+0 | 1e-9 | ✅ lulus |
| Jarak lapangan = grid ÷ skala | 50.0200080032  | 50.0200080032  | 0.0e+0 | 1e-9 | ✅ lulus |
| Selisih jarak ukur − koordinat (mm) | 2  | 2  | 2.4e-12 | 0.000001 | ✅ lulus |
| Selisih ΔZ ukur − koordinat (mm) | -3  | -3  | 1.1e-13 | 0.000001 | ✅ lulus |
| Titik tanpa tinggi: ΔZ kosong, bukan nol | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Azimut ke selatan | 180  | 180  | 0.0e+0 | 1e-9 | ✅ lulus |
| Panjang total | 130  | 130  | 0.0e+0 | 1e-9 | ✅ lulus |
| Langsung titik pertama ke terakhir | 50  | 50  | 0.0e+0 | 1e-9 | ✅ lulus |
| Titik tepat di atas titik lain: azimut dan kemiringan kosong | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Titik yang sudah tidak ada dilewati | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Klik lagi melepas titik; klik garis tidak melepas | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Salinan untuk Excel: titik, lalu baseline | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Koordinat di panel = koordinat hasil hitungan | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Deskripsi dari keterangan titik ikat dan kode bidikan | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Selisih jarak terbesar: ukur − koordinat (mm) | 0.304762151742  | 0  | 3.0e-1 | 2 | ✅ lulus |
| Selisih ΔZ terbesar: ukur − koordinat (mm) | 0.296094168896  | 0  | 3.0e-1 | 2 | ✅ lulus |

## 90. Survey: saran penolakan dan persetujuan melanjutkan

| Uji | Nilai seharusnya | Hasil MineGeo | Deviasi | Toleransi | Status |
|---|---|---|---|---|---|
| sudut 3′: satu penolakan disarankan dan menunjuk bacaan yang salah | benar [["Tolak sudut di {s} ({a} → {b})",{"s":"P2","a":"P1","b":"P3","i":1}]] | benar [["Tolak sudut di {s} ({a} → {b})",{"s":"P2","a":"P1","b":"P3","i":1}]] | 0.0e+0 | 0 | ✅ lulus |
| … setelah disetujui memenuhi syarat, data asli tidak berubah | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| … koordinat kembali (mm) | 0.585600715768  | 0  | 5.9e-1 | 12 | ✅ lulus |
| … sama setelah disimpan dan dibuka | 0  | 0  | 0.0e+0 | 1e-9 | ✅ lulus |
| … dipakai lagi: kembali seperti semula | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| … tercatat di laporan beserta alasannya | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Hz satu muka 1°: satu penolakan disarankan dan menunjuk bacaan yang salah | benar [["Tolak {q} {f} baris #{i}: {a} → {b}",{"q":"Hz","f":"B","i":11,"a":"P2","b":"P3"}]] | benar [["Tolak {q} {f} baris #{i}: {a} → {b}",{"q":"Hz","f":"B","i":11,"a":"P2","b":"P3"}]] | 0.0e+0 | 0 | ✅ lulus |
| … setelah disetujui memenuhi syarat, data asli tidak berubah | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| … koordinat kembali (mm) | 0  | 0  | 0.0e+0 | 12 | ✅ lulus |
| … sama setelah disimpan dan dibuka | 0  | 0  | 0.0e+0 | 1e-9 | ✅ lulus |
| … dipakai lagi: kembali seperti semula | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| … tercatat di laporan beserta alasannya | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| zenit satu muka 30′: satu penolakan disarankan dan menunjuk bacaan yang salah | benar [["Tolak {q} {f} baris #{i}: {a} → {b}",{"q":"V","f":"B","i":7,"a":"P1","b":"P2"}]] | benar [["Tolak {q} {f} baris #{i}: {a} → {b}",{"q":"V","f":"B","i":7,"a":"P1","b":"P2"}]] | 0.0e+0 | 0 | ✅ lulus |
| … setelah disetujui memenuhi syarat, data asli tidak berubah | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| … koordinat kembali (mm) | 0.207110384874  | 0  | 2.1e-1 | 12 | ✅ lulus |
| … sama setelah disimpan dan dibuka | 0  | 0  | 0.0e+0 | 1e-9 | ✅ lulus |
| … dipakai lagi: kembali seperti semula | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| … tercatat di laporan beserta alasannya | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| jarak satu arah 0.5 m: satu penolakan disarankan dan menunjuk bacaan yang salah | benar [["Tolak jarak {a} → {b}",{"a":"P2","b":"P3"}]] | benar [["Tolak jarak {a} → {b}",{"a":"P2","b":"P3"}]] | 0.0e+0 | 0 | ✅ lulus |
| … setelah disetujui memenuhi syarat, data asli tidak berubah | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| … koordinat kembali (mm) | 0.335311198592  | 0  | 3.4e-1 | 12 | ✅ lulus |
| … sama setelah disimpan dan dibuka | 0  | 0  | 0.0e+0 | 1e-9 | ✅ lulus |
| … dipakai lagi: kembali seperti semula | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| … tercatat di laporan beserta alasannya | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| tinggi prisma 0.2 m: satu penolakan disarankan dan menunjuk bacaan yang salah | benar [["Tolak beda tinggi {a} → {b}",{"a":"P3","b":"P4"}]] | benar [["Tolak beda tinggi {a} → {b}",{"a":"P3","b":"P4"}]] | 0.0e+0 | 0 | ✅ lulus |
| … setelah disetujui memenuhi syarat, data asli tidak berubah | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| … koordinat kembali (mm) | 0.202196182755  | 0  | 2.0e-1 | 12 | ✅ lulus |
| … sama setelah disimpan dan dibuka | 0  | 0  | 0.0e+0 | 1e-9 | ✅ lulus |
| … dipakai lagi: kembali seperti semula | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| … tercatat di laporan beserta alasannya | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Dua kesalahan: saran berisi dua penolakan | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| … keduanya tercatat dan hasilnya memenuhi syarat | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| … keduanya bisa dipakai lagi | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Seri (sudut awal dan sudut penutup di BM2): tidak ada yang disarankan, yang salah ikut terdaftar | benar [[{"s":"BM2","a":"P4","b":"BM1","i":2},false],[{"s":"BM2","a":"BM1","b":"P1","i":1},false]] | benar [[{"s":"BM2","a":"P4","b":"BM1","i":2},false],[{"s":"BM2","a":"BM1","b":"P1","i":1},false]] | 0.0e+0 | 0 | ✅ lulus |
| Seri (sudut pergi dan pulang): tidak ada yang disarankan, yang salah ikut terdaftar | benar [[{"s":"P1","a":"P2","b":"BM2","i":2},false],[{"s":"P1","a":"BM2","b":"P2","i":1},false]] | benar [[{"s":"P1","a":"P2","b":"BM2","i":2},false],[{"s":"P1","a":"BM2","b":"P2","i":1},false]] | 0.0e+0 | 0 | ✅ lulus |
| Koordinat BM3 salah 0.3 m: BM3 yang disarankan dilepas | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| … koordinat ikat asli tetap tersimpan | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| … BM3 dipakai lagi | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Data bersih: tidak ada yang disarankan ditolak | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Satu muka ditolak, kolimasi 30″ dan indeks 40″ terkoreksi (mm) | 0.770696626847  | 0  | 7.7e-1 | 8 | ✅ lulus |
| 60 kesalahan acak: tidak ada saran ★ yang salah tunjuk | benar ★ 48, salah 0, seri 11 | benar ★ 48, salah 0, seri 11 | 0.0e+0 | 0 | ✅ lulus |

## 98. Survey: rincian dan matriks least square mengikuti metode yang dipilih

| Uji | Nilai seharusnya | Hasil MineGeo | Deviasi | Toleransi | Status |
|---|---|---|---|---|---|
| kring: N · N⁻¹ = I | 1.28785870857e-14  | 0  | 1.3e-14 | 0.000001 | ✅ lulus |
| … X0 + x = koordinat akhir (mm) | 0.0000431900843978  | 0  | 4.3e-5 | 0.01 | ✅ lulus |
| … V = koreksi di laporan (″ dan mm) | 0.0000338644414332  | 0  | 3.4e-5 | 0.01 | ✅ lulus |
| … σ0 dari VᵀPV | 0.430920400267  | 0.430920234148  | 1.7e-7 | 0.0001 | ✅ lulus |
| … 493 rumus Excel menghasilkan nilai yang sama | 1.16176230057e-10  | 0  | 1.2e-10 | 1e-9 | ✅ lulus |
| … N⁻¹ ditulis sebagai rumus MINVERSE | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| kring, BM kedua azimut saja: N · N⁻¹ = I | 2.84217094304e-14  | 0  | 2.8e-14 | 0.000001 | ✅ lulus |
| … X0 + x = koordinat akhir (mm) | 0.0000506286141899  | 0  | 5.1e-5 | 0.01 | ✅ lulus |
| … V = koreksi di laporan (″ dan mm) | 0.0000286929890332  | 0  | 2.9e-5 | 0.01 | ✅ lulus |
| … σ0 dari VᵀPV | 0.360860479932  | 0.360861361836  | 8.8e-7 | 0.0001 | ✅ lulus |
| … 681 rumus Excel menghasilkan nilai yang sama | 1.21437193634e-10  | 0  | 1.2e-10 | 1e-9 | ✅ lulus |
| … N⁻¹ ditulis sebagai rumus MINVERSE | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| 2 BM: N · N⁻¹ = I | 1.68983750604e-14  | 0  | 1.7e-14 | 0.000001 | ✅ lulus |
| … X0 + x = koordinat akhir (mm) | 0.0000130385160446  | 0  | 1.3e-5 | 0.01 | ✅ lulus |
| … V = koreksi di laporan (″ dan mm) | 0.0000067167305875  | 0  | 6.7e-6 | 0.01 | ✅ lulus |
| … σ0 dari VᵀPV | 0.289295083404  | 0.289295056171  | 2.7e-8 | 0.0001 | ✅ lulus |
| … 681 rumus Excel menghasilkan nilai yang sama | 1.20150334126e-10  | 0  | 1.2e-10 | 1e-9 | ✅ lulus |
| … N⁻¹ ditulis sebagai rumus MINVERSE | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| 4 BM: N · N⁻¹ = I | 1.44328993201e-15  | 0  | 1.4e-15 | 0.000001 | ✅ lulus |
| … X0 + x = koordinat akhir (mm) | 0.0000578002072871  | 0  | 5.8e-5 | 0.01 | ✅ lulus |
| … V = koreksi di laporan (″ dan mm) | 0.0000575325034724  | 0  | 5.8e-5 | 0.01 | ✅ lulus |
| … σ0 dari VᵀPV | 0.399450020036  | 0.39945008086  | 6.1e-8 | 0.0001 | ✅ lulus |
| … 373 rumus Excel menghasilkan nilai yang sama | 9.89156534459e-11  | 0  | 9.9e-11 | 1e-9 | ✅ lulus |
| … N⁻¹ ditulis sebagai rumus MINVERSE | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| pergi–pulang: N · N⁻¹ = I | 1.37667655054e-14  | 0  | 1.4e-14 | 0.000001 | ✅ lulus |
| … X0 + x = koordinat akhir (mm) | 0.0000391155481339  | 0  | 3.9e-5 | 0.01 | ✅ lulus |
| … V = koreksi di laporan (″ dan mm) | 0.00000154987364948  | 0  | 1.5e-6 | 0.01 | ✅ lulus |
| … σ0 dari VᵀPV | 0.386654380752  | 0.386654375919  | 4.8e-9 | 0.0001 | ✅ lulus |
| … 426 rumus Excel menghasilkan nilai yang sama | 7.79326603251e-11  | 0  | 7.8e-11 | 1e-9 | ✅ lulus |
| … N⁻¹ ditulis sebagai rumus MINVERSE | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| resection: N · N⁻¹ = I | 2.91322521662e-13  | 0  | 2.9e-13 | 0.000001 | ✅ lulus |
| … X0 + x = koordinat akhir (mm) | 0.000428408384323  | 0  | 4.3e-4 | 0.01 | ✅ lulus |
| … V = koreksi di laporan (″ dan mm) | 0.00156791838266  | 0  | 1.6e-3 | 0.01 | ✅ lulus |
| … σ0 dari VᵀPV | 1.36650508236  | 1.3665006078  | 4.5e-6 | 0.0001 | ✅ lulus |
| … 1245 rumus Excel menghasilkan nilai yang sama | 3.53752913604e-11  | 0  | 3.5e-11 | 1e-9 | ✅ lulus |
| … N⁻¹ ditulis sebagai rumus MINVERSE | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| kring, Least square: rincian least square, tanpa formulir Bowditch | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| … jumlah iterasi tertulis satu kali | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| … hasil least square sebelum perbandingan metode | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| … jumlah koreksi sudut = −salah penutup (″) | -0.499999999453  | -0.499999999215  | 2.4e-10 | 0.05 | ✅ lulus |
| … lembar matriks ada di Excel | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| … tab Poligon tetap menampilkan formulir Bowditch | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| … pilih Bowditch: formulir Bowditch seperti semula, tanpa lembar matriks | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| 2bm, Least square: rincian least square, tanpa formulir Bowditch | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| … jumlah iterasi tertulis satu kali | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| … hasil least square sebelum perbandingan metode | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| … jumlah koreksi sudut = −salah penutup (″) | -3.50000000036  | -3.50000000044  | 7.9e-11 | 0.05 | ✅ lulus |
| … lembar matriks ada di Excel | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| … tab Poligon tetap menampilkan formulir Bowditch | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| … pilih Bowditch: formulir Bowditch seperti semula, tanpa lembar matriks | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| 4bm, Least square: rincian least square, tanpa formulir Bowditch | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| … jumlah iterasi tertulis satu kali | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| … hasil least square sebelum perbandingan metode | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| … jumlah koreksi sudut = −salah penutup (″) | -4.69063815681  | -4.69063815603  | 7.8e-10 | 0.05 | ✅ lulus |
| … lembar matriks ada di Excel | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| … tab Poligon tetap menampilkan formulir Bowditch | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| … pilih Bowditch: formulir Bowditch seperti semula, tanpa lembar matriks | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Terikat di awal saja: bukan least square, tanpa matriks | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Jaringan besar: lembar berisi keterangan, bukan matriks | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |

## 76. Citra & ortofoto: petak yang sudah dimuat tidak dibaca ulang

| Uji | Nilai seharusnya | Hasil MineGeo | Deviasi | Toleransi | Status |
|---|---|---|---|---|---|
| Jatah memori RAM 8 GB | 1638 MB | 1638 MB | 0.0e+0 | 1 | ✅ lulus |
| Jatah memori dibatasi 384 MB – 3 GB | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Memori penuh: yang paling lama tidak dipakai dilepas dulu | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Yang sedang tampil tidak pernah dilepas | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Citra dihapus: petaknya saja yang dilepas | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Petak GeoTIFF 16384×12288 dengan overview menutup citra tepat sekali di 3 tingkat | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Petak GeoTIFF 9001×7003 dengan overview menutup citra tepat sekali di 3 tingkat | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Petak GeoTIFF 9001×7003 tanpa overview menutup citra tepat sekali di 3 tingkat | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Petak satelit zoom 16–20 menutup citra tepat sekali (mulai dari petak ganjil) | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Belum ada yang dibaca: hanya tekstur dasar | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Zoom out: petak tajam di memori langsung dipakai, menutup penuh | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Zoom out: tingkat kasar disusun dari memori tanpa membaca berkas | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Zoom in: bagian petak kasar mengisi yang belum dibaca, tanpa tumpang tindih | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Penyusunan setengah resolusi | benar 80,60,40,128 | benar 80,60,40,128 | 0.0e+0 | 0 | ✅ lulus |
| Segitiga DTM untuk petak citra: sama dengan penyisiran seluruh permukaan | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Tab Ortho: zoom in → zoom out → zoom in langsung lengkap dari memori | benar 36 petak dibaca, lalu 0 | benar 36 petak dibaca, lalu 0 | 0.0e+0 | 0 | ✅ lulus |

## 80. Underground: terowongan dari centerline

| Uji | Nilai seharusnya | Hasil MineGeo | Deviasi | Toleransi | Status |
|---|---|---|---|---|---|
| Kotak 5 × 5 lurus 50 m | 1250 m³ | 1250 m³ | 0.0e+0 | 0.00000125 | ✅ lulus |
| Kotak 5 × 5 lurus 50 m: tertutup rapat | benar 0 sisi terbuka | benar 0 sisi terbuka | 0.0e+0 | 0 | ✅ lulus |
| Tapal kuda 50 m arah serong | 1115.87385212 m³ | 1115.64958977 m³ | 2.2e-1 | 0.33476215563702155 | ✅ lulus |
| Tapal kuda 50 m arah serong: tertutup rapat | benar 0 sisi terbuka | benar 0 sisi terbuka | 0.0e+0 | 0 | ✅ lulus |
| Belok 90° sambil naik (jarak mendatar × luas tegak) | 2250 m³ | 2250 m³ | 0.0e+0 | 0.00000225 | ✅ lulus |
| Belok 90° sambil naik (jarak mendatar × luas tegak): tertutup rapat | benar 0 sisi terbuka | benar 0 sisi terbuka | 0.0e+0 | 0 | ✅ lulus |
| Shaft Ø4 m tegak 100 m | 1256.63706144 m³ | 1256.06294983 m³ | 5.7e-1 | 2.513274122871835 | ✅ lulus |
| Shaft Ø4 m tegak 100 m: tertutup rapat | benar 0 sisi terbuka | benar 0 sisi terbuka | 0.0e+0 | 0 | ✅ lulus |
| Raise miring Ø3 m | 828.86351272 m³ | 828.484835181 m³ | 3.8e-1 | 1.6577270254405745 | ✅ lulus |
| Raise miring Ø3 m: tertutup rapat | benar 0 sisi terbuka | benar 0 sisi terbuka | 0.0e+0 | 0 | ✅ lulus |
| Ramp spiral 1,5 putaran naik 35 m: lantai tetap datar ke samping di semua titik | 0 m | 1.42108547152e-14 m | 1.4e-14 | 0.000001 | ✅ lulus |
| … volumenya | 5888.97236386 m³ | 5888.97236355 m³ | 3.1e-7 | 0.5888972363860288 | ✅ lulus |
| … volumenya: tertutup rapat | benar 0 sisi terbuka | benar 0 sisi terbuka | 0.0e+0 | 0 | ✅ lulus |
| Ruas lurus sebelum tikungan: lantai kiri = lantai kanan | 0 m | 0 m | 0.0e+0 | 0.000001 | ✅ lulus |
| Bentuk gambar sendiri (luas 30 m²) | 600 m³ | 600 m³ | 0.0e+0 | 0.000005999999999999999 | ✅ lulus |
| Bentuk gambar sendiri (luas 30 m²): tertutup rapat | benar 0 sisi terbuka | benar 0 sisi terbuka | 0.0e+0 | 0 | ✅ lulus |
| Belokan dihaluskan jari-jari 10 m: panjang | 95.7079632679 m | 95.7078985785 m | 6.5e-5 | 0.01 | ✅ lulus |
| Belokan balik arah ditolak dengan pesan jelas | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |

## 81. Underground: solid dari hasil ukur total station

| Uji | Nilai seharusnya | Hasil MineGeo | Deviasi | Toleransi | Status |
|---|---|---|---|---|---|
| 4 garis TS (lantai & atap kiri-kanan), centerline otomatis | 1799.9700001 m³ | 1799.98668198 m³ | 1.7e-2 | 0.8999850000488095 | ✅ lulus |
| 4 garis TS (lantai & atap kiri-kanan), centerline otomatis: tertutup rapat | benar 0 sisi terbuka | benar 0 sisi terbuka | 0.0e+0 | 0 | ✅ lulus |
| Titik TS di 21 penampang, urutan acak, tanpa centerline | 1605.61491706 m³ | 1602.17169246 m³ | 3.4e+0 | 4.816844751170411 | ✅ lulus |
| Titik TS di 21 penampang, urutan acak, tanpa centerline: tertutup rapat | benar 0 sisi terbuka | benar 0 sisi terbuka | 0.0e+0 | 0 | ✅ lulus |
| … dengan centerline lantai | 1605.61491706 m³ | 1603.0380491 m³ | 2.6e+0 | 4.816844751170411 | ✅ lulus |
| … dengan centerline lantai: tertutup rapat | benar 0 sisi terbuka | benar 0 sisi terbuka | 0.0e+0 | 0 | ✅ lulus |
| Ramp spiral 1,5 putaran dari titik + centerline | 5255.87199208 m³ | 5247.71509192 m³ | 8.2e+0 | 42.04697593664848 | ✅ lulus |
| Ramp spiral 1,5 putaran dari titik + centerline: tertutup rapat | benar 0 sisi terbuka | benar 0 sisi terbuka | 0.0e+0 | 0 | ✅ lulus |
| Atap yang tidak terukur dilaporkan | benar [{"side":"dinding kanan","from":28.407416354369705,"to":53.51560192160399},{"side":"atap","from":3.984698925045817,"to":50.190177861303226},{"side":"dinding kiri","from":11.99404409949407,"to":53.66818442590069},{"side":"lantai","from":28.98707719904198,"to":49.829654705841506}] | benar [{"side":"dinding kanan","from":28.407416354369705,"to":53.51560192160399},{"side":"atap","from":3.984698925045817,"to":50.190177861303226},{"side":"dinding kiri","from":11.99404409949407,"to":53.66818442590069},{"side":"lantai","from":28.98707719904198,"to":49.829654705841506}] | 0.0e+0 | 0 | ✅ lulus |
| Titik ukur menjadi sudut solid tanpa digeser | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| 5 penampang drift: urutan & arah gambar acak, hasil sama | 1580.37422595 m³ | 1580.36286345 m³ | 1.1e-2 | 0.1580374225952853 | ✅ lulus |
| 5 penampang drift: urutan & arah gambar acak, hasil sama: tertutup rapat | benar 0 sisi terbuka | benar 0 sisi terbuka | 0.0e+0 | 0 | ✅ lulus |
| Stope miring dari 2 level, jumlah titik berbeda | 4000 m³ | 4000 m³ | 0.0e+0 | 0.00004 | ✅ lulus |
| Stope miring dari 2 level, jumlah titik berbeda: tertutup rapat | benar 0 sisi terbuka | benar 0 sisi terbuka | 0.0e+0 | 0 | ✅ lulus |

## 82. Underground: point cloud scanner

| Uji | Nilai seharusnya | Hasil MineGeo | Deviasi | Toleransi | Status |
|---|---|---|---|---|---|
| Drift 40 m, noise 5 mm | 897.453229605 m³ | 893.296591541 m³ | 4.2e+0 | 8.974532296051855 | ✅ lulus |
| Drift 40 m, noise 5 mm: tertutup rapat | benar 0 sisi terbuka | benar 0 sisi terbuka | 0.0e+0 | 0 | ✅ lulus |
| … disederhanakan 1 cm: volume tetap | 893.296591541 m³ | 893.284183299 m³ | 1.2e-2 | 1 | ✅ lulus |
| … segitiga jauh lebih sedikit & tetap rapat | benar 62192 → 18230 | benar 62192 → 18230 | 0.0e+0 | 0 | ✅ lulus |
| … solid scan siap dipakai boolean, juga setelah koordinatnya dibulatkan ke mm (Surpac) | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Kedua ujung terbuka (ditutup datar) | 897.453229605 m³ | 890.972561177 m³ | 6.5e+0 | 8.974532296051855 | ✅ lulus |
| Kedua ujung terbuka (ditutup datar): tertutup rapat | benar 0 sisi terbuka | benar 0 sisi terbuka | 0.0e+0 | 0 | ✅ lulus |
| Persimpangan 4 arah | 1690.49286561 m³ | 1683.14128384 m³ | 7.4e+0 | 16.904928656121605 | ✅ lulus |
| Persimpangan 4 arah: tertutup rapat | benar 0 sisi terbuka | benar 0 sisi terbuka | 0.0e+0 | 0 | ✅ lulus |
| Orang di tengah drift tidak mengurangi volume | 897.453229605 m³ | 893.323703206 m³ | 4.1e+0 | 8.974532296051855 | ✅ lulus |
| Orang di tengah drift tidak mengurangi volume: tertutup rapat | benar 0 sisi terbuka | benar 0 sisi terbuka | 0.0e+0 | 0 | ✅ lulus |
| Stope 25 × 12 × 32 m: ukuran bukaan dicari sendiri | 9037.5 m³ | 9032.00955386 m³ | 5.5e+0 | 90.37499999999999 | ✅ lulus |
| Stope 25 × 12 × 32 m: ukuran bukaan dicari sendiri: tertutup rapat | benar 0 sisi terbuka | benar 0 sisi terbuka | 0.0e+0 | 0 | ✅ lulus |
| … ukuran bukaan yang dipilih cukup besar | benar 20 m | benar 20 m | 0.0e+0 | 0 | ✅ lulus |
| Dua level berjarak 10 m: batuan di antaranya tidak ikut | 1794.90645921 m³ | 1786.61115685 m³ | 8.3e+0 | 17.94906459210371 | ✅ lulus |
| Dua level berjarak 10 m: batuan di antaranya tidak ikut: tertutup rapat | benar 0 sisi terbuka | benar 0 sisi terbuka | 0.0e+0 | 0 | ✅ lulus |
| … tepat dua bagian | benar 2 | benar 2 | 0.0e+0 | 0 | ✅ lulus |
| … hanya level yang ditunjuk garis | 897.453229605 m³ | 893.319734728 m³ | 4.1e+0 | 8.974532296051855 | ✅ lulus |
| … hanya level yang ditunjuk garis: tertutup rapat | benar 0 sisi terbuka | benar 0 sisi terbuka | 0.0e+0 | 0 | ✅ lulus |

## 83. Pembaca awan titik (LAS, LAZ, E57, PLY, PTS, PTX, XYZ, CSV)

| Uji | Nilai seharusnya | Hasil MineGeo | Deviasi | Toleransi | Status |
|---|---|---|---|---|---|
| acuan.xyz: XYZ, 1000 titik, selisih terbesar | 0 m | 0 m | 0.0e+0 | 0.00002 | ✅ lulus |
| drift.csv: CSV, 1000 titik, selisih terbesar | 0 m | 0 m | 0.0e+0 | 0.00002 | ✅ lulus |
| drift.e57: E57, 1000 titik, selisih terbesar | 0 m | 5.0850212574e-7 m | 5.1e-7 | 0.00002 | ✅ lulus |
| drift.e57: posisi alat terbaca | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| drift.ply: PLY, 1000 titik, selisih terbesar | 0 m | 0 m | 0.0e+0 | 0.00002 | ✅ lulus |
| drift.pts: PTS, 1000 titik, selisih terbesar | 0 m | 0 m | 0.0e+0 | 0.00002 | ✅ lulus |
| drift.ptx: PTX, 1000 titik, selisih terbesar | 0 m | 0.00000674359034747 m | 6.7e-6 | 0.00002 | ✅ lulus |
| drift.ptx: posisi alat terbaca | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| drift2.las: LAS, 1000 titik, selisih terbesar | 0 m | 0 m | 0.0e+0 | 0.00002 | ✅ lulus |
| drift4.las: LAS, 1000 titik, selisih terbesar | 0 m | 0 m | 0.0e+0 | 0.00002 | ✅ lulus |
| drift4.laz: LAZ, 1000 titik, selisih terbesar | 0 m | 0 m | 0.0e+0 | 0.00002 | ✅ lulus |
| padat.e57: E57, 999 titik, selisih terbesar | 0 m | 0 m | 0.0e+0 | 0.00002 | ✅ lulus |
| padat.e57: posisi alat terbaca | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Teks desimal koma | benar [[512000.5,9912000.25,-250.125],[512001.5,9912001.25,-249.5]] | benar [[512000.5,9912000.25,-250.125],[512001.5,9912001.25,-249.5]] | 0.0e+0 | 0 | ✅ lulus |
| Teks kepala kolom Y X Z | benar [[512000.5,9912000.25,-250.125],[512001.5,9912001.25,-249.5]] | benar [[512000.5,9912000.25,-250.125],[512001.5,9912001.25,-249.5]] | 0.0e+0 | 0 | ✅ lulus |
| Teks tab + warna | benar [[512000.5,9912000.25,-250.125],[512001.5,9912001.25,-249.5]] | benar [[512000.5,9912000.25,-250.125],[512001.5,9912001.25,-249.5]] | 0.0e+0 | 0 | ✅ lulus |
| Berkas terpotong tidak membuat aplikasi macet | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |

## 84. Underground: gabung, desain vs aktual, kemajuan per periode

| Uji | Nilai seharusnya | Hasil MineGeo | Deviasi | Toleransi | Status |
|---|---|---|---|---|---|
| Gabung: jumlah − tumpang = volume gabungan | 2937.22267165 m³ | 2937.22267165 m³ | 0.0e+0 | 0.000001 | ✅ lulus |
| Tumpang di persimpangan (5 × 5 × 5 m, selisih kemiringan) | 123.4375 m³ | 123.4375 m³ | 1.0e-11 | 0.01 | ✅ lulus |
| Desain − underbreak + overbreak = aktual | 2314.53350509 m³ | 2314.5335051 m³ | 9.1e-10 | 0.00001 | ✅ lulus |
| Overbreak total | 253.873333446 m³ | 253.916666787 m³ | 4.3e-2 | 0.1 | ✅ lulus |
| Jumlah per ruas = total desain (termasuk di belokan) | 2060.66017165 m³ | 2060.66017165 m³ | 0.0e+0 | 12.363961029890925 | ✅ lulus |
| Jumlah per ruas = total overbreak | 253.916666787 m³ | 253.916666787 m³ | 5.6e-11 | 5.078333335749973 | ✅ lulus |
| Lebar penampang dari irisan | 5 m | 5 m | 0.0e+0 | 0.000001 | ✅ lulus |
| Tinggi penampang dari irisan | 5 m | 5 m | 0.0e+0 | 0.000001 | ✅ lulus |
| Meter maju 17,3 m (solid baru berisi seluruh drift, ukuran sedikit beda) | 17.3 m | 17.3143867752 m | 1.4e-2 | 0.15 | ✅ lulus |
| Meter maju 17,3 m (solid baru hanya bagian baru) | 17.3 m | 17.2999929961 m | 7.0e-6 | 0.15 | ✅ lulus |
| Volume kemajuan bagian baru | 432.5 m³ | 432.500000019 m³ | 1.9e-8 | 0.00001 | ✅ lulus |

## 85. Format angka: titik desimal tanpa pemisah ribuan

| Uji | Nilai seharusnya | Hasil MineGeo | Deviasi | Toleransi | Status |
|---|---|---|---|---|---|
| id: volume, koordinat, angka negatif | benar 2060.66 | benar 2060.66 | 0.0e+0 | 0 | ✅ lulus |
| id: jumlah titik | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| id: lereng & langkah perluas string | benar 37.5° · 76.73 % · 1.3H:1V | benar 37.5° · 76.73 % · 1.3H:1V | 0.0e+0 | 0 | ✅ lulus |
| en: volume, koordinat, angka negatif | benar 2060.66 | benar 2060.66 | 0.0e+0 | 0 | ✅ lulus |
| en: jumlah titik | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| en: lereng & langkah perluas string | benar 37.5° · 76.73 % · 1.3H:1V | benar 37.5° · 76.73 % · 1.3H:1V | 0.0e+0 | 0 | ✅ lulus |
| Tanggal tetap mengikuti bahasa | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Tempel angka berkoma ke kotak isian: 0,5 · 1.234,56 · 1,234.56 | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Nilai kotak angka: teks yang belum menjadi angka = kosong | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Langkah ▲▼: kelipatan langkah, min / maks, koordinat tidak kehilangan desimal | benar 10.5|0|539871.916|539870|0.2|99|3 | benar 10.5|0|539871.916|539870|0.2|99|3 | 0.0e+0 | 0 | ✅ lulus |
| Teks ke angka: koma desimal tidak memotong angka | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Impor titik berkoma desimal, pemisah titik koma | benar 539870.916,35181.51,25.263,BM1|539880.1,35190.2,26.1,BM2 | benar 539870.916,35181.51,25.263,BM1|539880.1,35190.2,26.1,BM2 | 0.0e+0 | 0 | ✅ lulus |
| Data Studio, pemisah titik koma: isi tabel bertitik | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Impor titik berkoma desimal, pemisah titik koma, berjudul kolom | benar 539870.916,35181.51,25.263,BM1|539880.1,35190.2,26.1,BM2 | benar 539870.916,35181.51,25.263,BM1|539880.1,35190.2,26.1,BM2 | 0.0e+0 | 0 | ✅ lulus |
| Data Studio, pemisah titik koma, berjudul kolom: isi tabel bertitik | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Impor titik berkoma desimal, pemisah tab | benar 539870.916,35181.51,25.263,BM1|539880.1,35190.2,26.1,BM2 | benar 539870.916,35181.51,25.263,BM1|539880.1,35190.2,26.1,BM2 | 0.0e+0 | 0 | ✅ lulus |
| Data Studio, pemisah tab: isi tabel bertitik | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Impor titik berkoma desimal, pemisah tab, berjudul kolom | benar 539870.916,35181.51,25.263,BM1|539880.1,35190.2,26.1,BM2 | benar 539870.916,35181.51,25.263,BM1|539880.1,35190.2,26.1,BM2 | 0.0e+0 | 0 | ✅ lulus |
| Data Studio, pemisah tab, berjudul kolom: isi tabel bertitik | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Impor titik berkoma desimal, pemisah spasi | benar 539870.916,35181.51,25.263,BM1|539880.1,35190.2,26.1,BM2 | benar 539870.916,35181.51,25.263,BM1|539880.1,35190.2,26.1,BM2 | 0.0e+0 | 0 | ✅ lulus |
| Data Studio, pemisah spasi: isi tabel bertitik | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Impor titik berkoma desimal, pemisah spasi, berjudul kolom | benar 539870.916,35181.51,25.263,BM1|539880.1,35190.2,26.1,BM2 | benar 539870.916,35181.51,25.263,BM1|539880.1,35190.2,26.1,BM2 | 0.0e+0 | 0 | ✅ lulus |
| Data Studio, pemisah spasi, berjudul kolom: isi tabel bertitik | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Berkas berpemisah koma tetap dibaca seperti biasa, juga angka dalam tanda kutip | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Semua jendela memuat numinput.js dan gaya kotak angka memakai [data-num] | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Semua berkas memakai pemformat titik | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Teks tetap Indonesia & Inggris tanpa desimal koma | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |

## 91. Nama DTM, solid, dan layer tidak kembar

| Uji | Nilai seharusnya | Hasil MineGeo | Deviasi | Toleransi | Status |
|---|---|---|---|---|---|
| Nama baru dipakai apa adanya; yang sudah ada diberi (2), (3) | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Tahun dalam kurung bukan nomor urut; spasi di ujung dianggap sama | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Ganti nama menjadi namanya sendiri tidak berubah | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| DTM & layer yang dibuat berulang bernama beda | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Proyek lama: DTM kembar diberi nomor saat dibuka, id & isinya tetap | benar DTM X,Solid,DTM X (3),DTM X (2) | benar DTM X,Solid,DTM X (3),DTM X (2) | 0.0e+0 | 0 | ✅ lulus |
| Proyek lama: nama layer tidak diubah, tanpa grup | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |

## 92. Grup layer: urutan, seret, masuk / keluar, simpan

| Uji | Nilai seharusnya | Hasil MineGeo | Deviasi | Toleransi | Status |
|---|---|---|---|---|---|
| Unit & anggota grup dikumpulkan di tempat anggota pertama | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Layer dalam grup naik / turun di dalam grupnya saja | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Seluruh grup terpilih bergerak utuh; layer biasa melompati grup | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Pilihan campuran: tiap bagian bergerak di tempatnya | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Seret ke dalam grup = masuk grup; ke luar = keluar | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Seret ke tepi atas judul grup = di atas grup, tanpa masuk | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Judul grup diseret: grup pindah utuh dan tidak masuk ke grup lain | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Masuk grup lama = di bawah anggotanya; grup baru = di tempat layer pertama | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Keluar grup = tepat setelah grup asalnya | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| 4800 operasi acak: tidak ada layer hilang / ganda, grup tidak pernah terpecah | benar 4800 operasi | benar 4800 operasi | 0.0e+0 | 0 | ✅ lulus |
| Mata grup: sembunyi semua, lalu hanya yang tadinya tampil muncul lagi | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Mata grup tanpa riwayat menampilkan semua | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Usulan nama grup dari awalan yang sama | benar PIT| | benar PIT| | 0.0e+0 | 0 | ✅ lulus |
| Undo mengembalikan grup & urutan | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Redo memasang grup lagi | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Grup, urutan, dan keadaan dilipat tersimpan di proyek | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Berkas dengan grup terpisah atau rusak tetap terbuka rapi | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |

## 93. Pencarian layer & baris panel

| Uji | Nilai seharusnya | Hasil MineGeo | Deviasi | Toleransi | Status |
|---|---|---|---|---|---|
| Cocok di nama, grup, dan nama file; semua kata harus ada; _ dan - sama dengan spasi | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Grup dilipat menyembunyikan isinya; saat mencari grup terbuka sendiri | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |

## 94. Menu pendek & ruang kerja per pekerjaan

| Uji | Nilai seharusnya | Hasil MineGeo | Deviasi | Toleransi | Status |
|---|---|---|---|---|---|
| Semua 245 perintah menu v6.20 tetap ada di menu yang sama, tidak ada yang hilang / ganda | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Tiap menu paling banyak 17 baris (v6.20: 42) | benar 17 | benar 17 | 0.0e+0 | 0 | ✅ lulus |
| Tidak ada anak menu kosong | benar 26 anak menu | benar 26 anak menu | 0.0e+0 | 0 | ✅ lulus |
| Ruang kerja: semua tombol adalah perintah menu dan berlabel, semua kelompok toolbar ada | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Setiap ruang kerja punya perintah ketik (WS1–WS6, WS0) | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Desain jalan: setiap bagian ada di tepat satu langkah | benar veh,al,prof,sec,slp,rv,ew,out | benar veh,al,prof,sec,slp,rv,ew,out | 0.0e+0 | 0 | ✅ lulus |
| Setiap jenis masalah jalan ditandai di salah satu langkah | benar radius,grade,daylight,fallback,wall | benar radius,grade,daylight,fallback,wall | 0.0e+0 | 0 | ✅ lulus |

## 97. Tinggi panel: garis pemisah mengikuti kursor

| Uji | Nilai seharusnya | Hasil MineGeo | Deviasi | Toleransi | Status |
|---|---|---|---|---|---|
| Ada ruang kosong: panel atas membesar, yang di bawahnya tetap | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Kolom penuh: panel di bawah garis mengecil berurutan, batas 70 | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Ke atas: panel atas mengecil berurutan, panel di bawah garis membesar | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| 2000 seretan acak: jumlah tinggi tidak pernah melebihi kolom, tidak ada panel yang hilang | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |

## 95. Georeferensi citra yang disimpan

| Uji | Nilai seharusnya | Hasil MineGeo | Deviasi | Toleransi | Status |
|---|---|---|---|---|---|
| WKT (ESRI dan OGC) semua sistem koordinat MineGeo terbaca kembali ke kode yang sama | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| .prj UTM 51S = gaya ESRI baku (dikenali ArcGIS, Civil 3D, Global Mapper) | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Kode EPSG dan letak tersimpan di dalam GeoTIFF untuk semua sistem terproyeksi | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| TM lokal tambang (tanpa EPSG) ditulis lengkap parameternya | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Tanpa sistem koordinat: letak tetap tersimpan, tidak ada kode EPSG palsu | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| PixelIsArea: pojok piksel | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| PixelIsPoint: pusat piksel → digeser setengah piksel | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Titik ikat di tengah citra dihitung mundur ke pojok | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Citra terputar (ModelTransformation) terbaca | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| World file memakai pusat piksel kiri-atas | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| PNG / JPG: world file + .prj + .aux.xml; GeoTIFF: .tfw + .prj tanpa .aux.xml | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| GeoTIFF: .aux.xml dan .ovr basi ditandai untuk dihapus | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| .aux.xml terbaca kembali | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Titik tengah citra di meridian tengah zona 51 | 123 ° | 123 ° | 1.4e-14 | 1e-9 | ✅ lulus |
| … tepat di khatulistiwa | 0 ° | 0 ° | 0.0e+0 | 1e-9 | ✅ lulus |
| Zona / belahan bumi yang salah dikenali | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Label berbeda, grid sama / berbeda | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| DTM dari raster: X Y tiap titik = pusat piksel yang dibaca | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |

## 96. Folder terakhir dialog dan berkas inti Electron

| Uji | Nilai seharusnya | Hasil MineGeo | Deviasi | Toleransi | Status |
|---|---|---|---|---|---|
| Tanpa defaultPath → folder terakhir; hanya nama → folder terakhir + nama | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| defaultPath berisi folder dipakai apa adanya (juga gaya Windows) | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Folder hasil: dari berkas, banyak berkas, folder, batal | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Pertama kali: Documents; sesudahnya folder yang dipakai; jendela induk tetap diteruskan | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Diingat setelah MineGeo ditutup; folder yang sudah tidak ada → Documents | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| dialogfolder.js ikut dipaketkan | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Installer tidak memeriksa berkas yang tidak ada lagi di Electron ≥ 44 | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |

## 99. Survey: pemeriksaan sudut biasa (B) dan luar biasa (LB) di data mentah

| Uji | Nilai seharusnya | Hasil MineGeo | Deviasi | Toleransi | Status |
|---|---|---|---|---|---|
| Data tanpa galat: semua pasangan memenuhi, tanpa temuan | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| … selisih terbesar | 0 ″ | 0 ″ | 0.0e+0 | 0.0001 | ✅ lulus |
| Data contoh awal: selisih wajar tidak dianggap salah | benar 8 pasang | benar 8 pasang | 0.0e+0 | 0 | ✅ lulus |
| Data contoh kring: selisih wajar tidak dianggap salah | benar 11 pasang | benar 11 pasang | 0.0e+0 | 0 | ✅ lulus |
| Data contoh kring2: selisih wajar tidak dianggap salah | benar 12 pasang | benar 12 pasang | 0.0e+0 | 0 | ✅ lulus |
| Data contoh 2bm: selisih wajar tidak dianggap salah | benar 12 pasang | benar 12 pasang | 0.0e+0 | 0 | ✅ lulus |
| Data contoh 4bm: selisih wajar tidak dianggap salah | benar 10 pasang | benar 10 pasang | 0.0e+0 | 0 | ✅ lulus |
| Data contoh pp: selisih wajar tidak dianggap salah | benar 12 pasang | benar 12 pasang | 0.0e+0 | 0 | ✅ lulus |
| Data contoh ls: selisih wajar tidak dianggap salah | benar 5 pasang | benar 5 pasang | 0.0e+0 | 0 | ✅ lulus |
| Kolimasi tetap 50″ dan indeks 34″: tidak dianggap salah bidik | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| … bagian tetap Hz ditemukan | 50 ″ | 50.0000000001 ″ | 9.1e-11 | 0.001 | ✅ lulus |
| … bagian tetap V ditemukan | 34 ″ | 34 ″ | 3.7e-11 | 0.001 | ✅ lulus |
| LB Hz meleset 40″: sisa selisih | 40 ″ | 40.0000000002 ″ | 2.4e-10 | 0.001 | ✅ lulus |
| … hanya pasangan itu yang di luar toleransi 20″ | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| … pengaruhnya ke titik = jarak × ½ selisih | 8.29362680221 mm | 8.29362677627 mm | 2.6e-8 | 0.001 | ✅ lulus |
| … satu temuan berisi kedua barisnya | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| … putusan hitungan tidak diubah oleh temuan ini | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| … petunjuk menyebut bidikannya | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| … sesudah ditandai dicek: tidak ditagih lagi, statusnya tercatat | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| … tanda itu tidak mengubah koordinat | 0 m | 0 m | 0.0e+0 | 1e-12 | ✅ lulus |
| … salah tulis 1° tetap ditagih walau sudah ditandai dicek | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Selisih 19″ dengan toleransi 20″ → Memenuhi | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Selisih 21″ dengan toleransi 20″ → Di luar toleransi | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Selisih -21″ dengan toleransi 20″ → Di luar toleransi | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Selisih 59″ dengan toleransi 20″ → Di luar toleransi | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Selisih 61″ dengan toleransi 20″ → Jauh di luar toleransi | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Toleransi dari Pengaturan dipakai | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| B V meleset 36″: sisa selisih | 36 ″ | 36 ″ | 3.3e-11 | 0.001 | ✅ lulus |
| … pengaruhnya ke tinggi | 7.94988750608 mm | 7.94988748589 mm | 2.0e-8 | 0.001 | ✅ lulus |
| … Hz pasangan itu tetap memenuhi | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Melewati 0°: 359°59′50″ dan 180°00′10″ | 20 ″ | 19.9999999997 ″ | 2.9e-10 | 0.001 | ✅ lulus |
| Semua LB dari satu alat bergeser sama: dijelaskan sebagai alat bergeser | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| … sudutnya memang tidak berubah | 113.465277778 ° | 113.465277778 ° | 5.7e-14 | 1e-9 | ✅ lulus |
| Hanya 2 pasang: 45″ dinyatakan belum bisa dipastikan, bukan salah | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Dua seri +30″ dan −30″: rata-ratanya nol, tetapi kedua seri tetap ditunjuk | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| … rata-rata selisih | 0 ″ | 0 ″ | 0.0e+0 | 0.001 | ✅ lulus |
| Bacaan yang ditolak tidak dibandingkan lagi | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Hanya dibidik biasa: tanpa pasangan, tidak dihitung sebagai kesalahan | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Tinggi prisma B dan LB ditulis berbeda: disebutkan | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Laporan memuat pemeriksaan B dan LB beserta pasangannya | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| … dalam bahasa Inggris tanpa sisa teks Indonesia | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |

## 100. Survey: jaringan banyak poligon, cabang, dan titik detail yang ikut dikoreksi

| Uji | Nilai seharusnya | Hasil MineGeo | Deviasi | Toleransi | Status |
|---|---|---|---|---|---|
| Tiga poligon terkecil ditemukan sendiri | benar A1,A2,A3,A4,BM2 ; A2,A3,B1,B2,B3 ; A3,A4,C1,C2 | benar A1,A2,A3,A4,BM2 ; A2,A3,B1,B2,B3 ; A3,A4,C1,C2 | 0.0e+0 | 0 | ✅ lulus |
| Cabang ditemukan beserta titik yang bergantung padanya | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Jenis pengukuran dikenali: jaringan poligon | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Tanpa galat: semua titik poligon dan cabang = koordinat sebenarnya | 0 m | 0 m | 0.0e+0 | 0.0001 | ✅ lulus |
| … penutup tiap poligon nol | 0 ″ | 5.49599848957e-10 ″ | 5.5e-10 | 0.01 | ✅ lulus |
| … koreksi titik detail nol | 0 m | 1.03411874673e-8 m | 1.0e-8 | 0.0001 | ✅ lulus |
| … semua titik detail terhitung | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Poligon 1: salah penutup sudut = hitungan mandiri | 3.93993427001 ″ | 3.93993426981 ″ | 2.0e-10 | 0.05 | ✅ lulus |
| Poligon 2: salah penutup sudut = hitungan mandiri | -20.3812246917 ″ | -20.3812246918 ″ | 1.2e-10 | 0.05 | ✅ lulus |
| Poligon 3: salah penutup sudut = hitungan mandiri | 3.45178157668 ″ | 3.45178157688 ″ | 2.0e-10 | 0.05 | ✅ lulus |
| Semua poligon memenuhi toleransi | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Koreksi E titik detail = koordinat akhir − hitungan maju mandiri | -1.38165435055 mm | -1.38165435055 mm | 0.0e+0 | 0.1 | ✅ lulus |
| … koreksi N | -2.88321450353 mm | -2.88321450353 mm | 0.0e+0 | 0.1 | ✅ lulus |
| … titik detail di poligon yang jauh benar-benar bergeser | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Titik cabang tidak pernah disebut Bagus | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| … dan laporan memberi tahu cabangnya tidak menutup | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Laporan memuat penutup tiap poligon, cabang, dan koreksi titik detail | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Ukuran wajar (12 jaringan acak) tidak pernah dituduh salah | benar 12/12 | benar 12/12 | 0.0e+0 | 0 | ✅ lulus |
| … titik poligon tetap dalam 30 mm dari yang sebenarnya | benar 11.8 mm | benar 11.8 mm | 0.0e+0 | 0 | ✅ lulus |
| Sudut salah 4′ di B2: hanya poligon itu yang dinyatakan gagal | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| … dan sudut di B2 yang ditunjuk | benar {"n":"2","s":"B2","d":"0°04'08\""} | benar {"n":"2","s":"B2","d":"0°04'08\""} | 0.0e+0 | 0 | ✅ lulus |
| … penolakan yang disarankan menunjuk B2 dan membuat semuanya cocok | benar {"s":"B2","a":"B1","b":"B3","i":1} | benar {"s":"B2","a":"B1","b":"B3","i":1} | 0.0e+0 | 0 | ✅ lulus |
| Arah bersama salah 5′ di A3: dua poligon gagal, satu temuan menunjuk A3 | benar Poligon {n} sama-sama tidak menutup, dan sama-sama menunjuk sudut di {s}{"s":"A3","n":"1, 2"} | benar Poligon {n} sama-sama tidak menutup, dan sama-sama menunjuk sudut di {s}{"s":"A3","n":"1, 2"} | 0.0e+0 | 0 | ✅ lulus |
| Sudut salah 3′ di cabang memang tidak terlihat: penutup lolos, tetapi peringatannya ada | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Cabang yang diukur pergi–pulang dianggap punya pemeriksa | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Dua berdiri alat di titik cabang: sudut antar-poligon tetap terhitung | benar -5.495998489568957e-10 ; 2.0463630789890885e-10 ; 0 | benar -5.495998489568957e-10 ; 2.0463630789890885e-10 ; 0 | 0.0e+0 | 0 | ✅ lulus |
| … kedua lingkaran arah disatukan | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Titik detail yang dibaca B dan LB tidak dijadikan titik kontrol | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Pilihan Otomatis langsung memakai jaringan | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Bowditch pada jaringan: diberi tahu ada poligon dan cabang yang tidak ikut | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| BM di ujung jauh: jalur antar-BM ikut diperiksa | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Contoh awal bukan jaringan | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Contoh kring bukan jaringan | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Contoh kring2 bukan jaringan | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Contoh kringaz bukan jaringan | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Contoh 2bm bukan jaringan | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Contoh 4bm bukan jaringan | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Contoh pp bukan jaringan | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Contoh ls bukan jaringan | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Contoh jaringan: 3 poligon, 1 cabang, 1 jalur antar-BM, titik detail | benar 3/1/1/77 | benar 3/1/1/77 | 0.0e+0 | 0 | ✅ lulus |
| … memenuhi syarat dan tanpa temuan | benar ok Chi-square di bawah batas: ketelitian alat di Pengaturan terlalu longgar (hasil tetap aman) | {n} titik tanpa ukuran pemeriksa | Cabang {p} tidak menutup: sudut yang salah di sana tidak akan terlihat | benar ok Chi-square di bawah batas: ketelitian alat di Pengaturan terlalu longgar (hasil tetap aman) | {n} titik tanpa ukuran pemeriksa | Cabang {p} tidak menutup: sudut yang salah di sana tidak akan terlihat | 0.0e+0 | 0 | ✅ lulus |
| … Excel-nya berisi rumus | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Laporan bahasa Inggris tidak menyisakan teks Indonesia | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Jaringan 81 alat: 64 petak ditemukan, masing-masing 4 titik | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| … dalam waktu wajar | benar 47 ms | benar 47 ms | 0.0e+0 | 0 | ✅ lulus |

## 101. Survey: gabung beberapa project / sesi, titik irisan tetap atau dihitung ulang

| Uji | Nilai seharusnya | Hasil MineGeo | Deviasi | Toleransi | Status |
|---|---|---|---|---|---|
| Titik irisan ditemukan sendiri, awalnya dihitung ulang | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Dihitung ulang = semua ukuran ada di satu project sejak awal | 0 m | 0 m | 0.0e+0 | 1e-7 | ✅ lulus |
| … titik detail kedua sesi lengkap | 60  | 60  | 0.0e+0 | 0 | ✅ lulus |
| … BM asli tetap dikunci, titik pinjaman dilepas | benar Chi-square di bawah batas: ketelitian alat di Pengaturan terlalu longgar (hasil tetap aman) | benar Chi-square di bawah batas: ketelitian alat di Pengaturan terlalu longgar (hasil tetap aman) | 0.0e+0 | 0 | ✅ lulus |
| … project aslinya tidak berubah | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Tetap: hasil sesi 1 tidak bergeser | 0 m | 0.00000409320789636 m | 4.1e-6 | 0.00003 | ✅ lulus |
| … hasil sesi 2 juga sama dengan project aslinya | 0 m | 0.00000594418022617 m | 5.9e-6 | 0.00003 | ✅ lulus |
| … titik detail sesi 1 tidak bergeser | 0 m | 0.00000427537661453 m | 4.3e-6 | 0.00005 | ✅ lulus |
| … pergeseran di laporan nol | 0 m | 0.0000109375187123 m | 1.1e-5 | 0.00005 | ✅ lulus |
| Tetap dengan toleransi: σ masuk ke titik ikat | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| … toleransi kecil mendekati tetap | benar 0.007 / 0.227 / 0.248 mm | benar 0.007 / 0.227 / 0.248 mm | 0.0e+0 | 0 | ✅ lulus |
| Perlakuan diganti setelah digabung: hasilnya sama | 0 m | 0 m | 0.0e+0 | 1e-9 | ✅ lulus |
| … dan bisa dikembalikan | 0 m | 0 m | 0.0e+0 | 1e-9 | ✅ lulus |
| Sesi yang meminjam titik diletakkan sesudah sesi asalnya | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Contoh 3 sesi: urutan benar, 3 poligon, semua memenuhi syarat | benar Sesi 1 - poligon P1-P4,Sesi 2 - poligon P5-P7,Sesi 3 - poligon BM3-P8 | benar Sesi 1 - poligon P1-P4,Sesi 2 - poligon P5-P7,Sesi 3 - poligon BM3-P8 | 0.0e+0 | 0 | ✅ lulus |
| … BM asli tetap, pergeseran hanya beberapa mm | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Nama sama di tempat berbeda dipisah otomatis | benar c|1|A1beda,g|A2sama,g|A3sama | benar c|1|A1beda,g|A2sama,g|A3sama | 0.0e+0 | 0 | ✅ lulus |
| … keduanya di posisi yang benar | 0 m | 2.84217094304e-14 m | 2.8e-14 | 0.0001 | ✅ lulus |
| … titik detail bernomor sama tidak tercampur | 0 m | 2.52953213931e-12 m | 2.5e-12 | 0.0001 | ✅ lulus |
| … peringatan nama ganda tidak muncul | benar 30 | benar 30 | 0.0e+0 | 0 | ✅ lulus |
| … bisa disatukan paksa oleh pengguna | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Titik yang sama dengan nama lain diusulkan, tidak disatukan sendiri | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| … setelah dipilih menjadi satu titik | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| … pasangan yang dipilih sendiri juga bisa | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| … koordinatnya benar | 0 m | 4.26325641456e-14 m | 4.3e-14 | 0.0001 | ✅ lulus |
| Sesi dengan koordinat lokal dikenali dari bentuknya | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| … hasilnya kembali ke sistem sesi 1 | 0 m | 4.26325641456e-14 m | 4.3e-14 | 0.0001 | ✅ lulus |
| … titik ikat lokalnya tidak ikut dipakai | benar Chi-square di bawah batas: ketelitian alat di Pengaturan terlalu longgar (hasil tetap aman) | benar Chi-square di bawah batas: ketelitian alat di Pengaturan terlalu longgar (hasil tetap aman) | 0.0e+0 | 0 | ✅ lulus |
| Sesi tanpa titik ikat sama sekali tetap bisa digabung | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| … posisinya benar | 0 m | 4.26325641456e-14 m | 4.3e-14 | 0.0001 | ✅ lulus |
| Project lanjutan dari salinan: bacaan yang sama tidak dihitung dua kali | 102  | 102  | 0.0e+0 | 0 | ✅ lulus |
| … jumlah ukuran lebih tidak bertambah | 32  | 32  | 0.0e+0 | 0 | ✅ lulus |
| … hasilnya sama | 0 m | 0 m | 0.0e+0 | 1e-7 | ✅ lulus |
| … diberi tahu | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Patok yang bergeser 36 mm ditandai sebelum digabung | benar A2sama0.2,A3geser36.7 | benar A2sama0.2,A3geser36.7 | 0.0e+0 | 0 | ✅ lulus |
| … dipisah bila dipilih bukan titik yang sama | benar Chi-square di bawah batas: ketelitian alat di Pengaturan terlalu longgar (hasil tetap aman),Jalur {p} belum bisa diperiksa: ukurannya belum lengkap | benar Chi-square di bawah batas: ketelitian alat di Pengaturan terlalu longgar (hasil tetap aman),Jalur {p} belum bisa diperiksa: ukurannya belum lengkap | 0.0e+0 | 0 | ✅ lulus |
| Hanya satu titik irisan: diperingatkan bisa berputar | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Tidak ada irisan dan tidak ada titik ikat: dikatakan tidak tersambung | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Tiga sesi berantai: tiga poligon, empat titik irisan | benar 3 A2,A3,B2,B3 Chi-square di bawah batas: ketelitian alat di Pengaturan terlalu longgar (hasil tetap aman) | benar 3 A2,A3,B2,B3 Chi-square di bawah batas: ketelitian alat di Pengaturan terlalu longgar (hasil tetap aman) | 0.0e+0 | 0 | ✅ lulus |
| … semua titik dekat dengan yang sebenarnya | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Project yang hanya berisi koordinat: titiknya menjadi tetap | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| … sesi berikutnya menyesuaikan | 0 m | 2.84217094304e-14 m | 2.8e-14 | 0.0001 | ✅ lulus |
| Ukuran yang ditolak tetap ditolak dan bisa dipakai lagi | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Jalur waterpass bernama sama dipisah, rujukan titik detailnya ikut | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Ketelitian alat tiap sesi tetap dipakai | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Nomor data di project gabungan tidak ada yang kembar | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Resection: prisma dinding menjadi titik irisan, alat bebas tidak dicampur | benar L3,L4,L5,R3,R4,R5 L0,R0,L1,R1,FS1,FS1~2,FS1~3,FS1~4,FS1~5,FS1~6,FS1~7,FS1~8,L2,L3,L4,L5,L6,L7,L8,R2,R3,R4,R5,R6,R7,R8 | benar L3,L4,L5,R3,R4,R5 L0,R0,L1,R1,FS1,FS1~2,FS1~3,FS1~4,FS1~5,FS1~6,FS1~7,FS1~8,L2,L3,L4,L5,L6,L7,L8,R2,R3,R4,R5,R6,R7,R8 | 0.0e+0 | 0 | ✅ lulus |
| … semua prisma benar | 0 m | 1.06581410364e-14 m | 1.1e-14 | 0.0001 | ✅ lulus |
| Waterpass saja: tersambung lewat Q1, titik bantu TP1 tidak dicampur | benar [["Q1","sama"]] | benar [["Q1","sama"]] | 0.0e+0 | 0 | ✅ lulus |
| … tinggi Q2 | 101.4003 m | 101.400333333 m | 3.3e-5 | 0.001 | ✅ lulus |
| Sesi lama Bowditch: diberi tahu, titik tetapnya memakai koordinat Bowditch itu | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Project gabungan digabung lagi dengan sesi yang sudah ada: tidak dobel | benar 102 | benar 102 | 0.0e+0 | 0 | ✅ lulus |
| Laporan memuat sesi, perlakuan, dan pergeseran | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| … bahasa Inggris tidak menyisakan teks Indonesia | benar  | benar  | 0.0e+0 | 0 | ✅ lulus |
| Enam sesi, 2880 titik detail: lengkap | benar 2880 6 10 | benar 2880 6 10 | 0.0e+0 | 0 | ✅ lulus |
| … dalam waktu wajar | benar 312 ms | benar 312 ms | 0.0e+0 | 0 | ✅ lulus |
