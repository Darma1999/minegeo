<p align="center"><img src="build/icon.png" width="96" alt="MineGeo"></p>

<h1 align="center">MineGeo</h1>
<p align="center">Aplikasi desktop survey &amp; perencanaan tambang untuk Windows 10/11. Gratis, offline, tanpa lisensi.</p>

![MineGeo](docs/screenshot.png)

## Fitur

| Kategori | Fitur |
|---|---|
| **Jendela grafis** | Plan dan 3D dalam **satu jendela** seperti Surpac. Kamera **ortografik**, jadi tidak ada distorsi perspektif dan jarak di layar selalu proporsional. Preset Plan / Utara / Timur / Selatan / Isometrik, gizmo arah, skala, grid koordinat. |
| **Navigasi** | Roda mouse = zoom di kursor. Tombol tengah = geser. Tombol kanan seret = putar. Alat **Orbit** (O): seret kiri = putar, seret kanan = zoom. Putaran selalu berpusat pada titik data di **tengah layar**, termasuk setelah digeser. Klik ganda tombol tengah = zoom semua. |
| **Gambar** | Titik, garis, polygon. Ketik koordinat (K), tutup string (C), selesai dengan Enter / klik kanan. |
| **Snap** | Titik (vertex), Garis (posisi pada segmen, Z diinterpolasi), Permukaan (Z dari DTM), bisa digabung. |
| **Edit** | Pindah / sisip / hapus titik, **hapus segmen** (seperti GIS), **break** di vertex atau di segmen, **join** (boleh beda nomor string dan beda layer), ganti nomor string (segmen / se-layer / semua layer), tutup/buka, balik arah, garis ↔ titik, offset jenjang, set/drape Z, geser XYZ, **copy–paste** (layer sama atau lain, dengan geser dan nomor baru), pilih kotak / Shift+klik, undo/redo. |
| **Klip** | Dalam / luar batas, baik dengan string tertutup terpilih maupun batas yang didigitize manual. Berlaku untuk layer dan DTM. |
| **Baris perintah** | Klik tombol toolbar atau menu juga tercatat di baris perintah beserta pintasannya. Seperti AutoCAD: `L`, `PL`, `POL`, `PO`, `E`, `M`, `CO`, `O`, `BR`, `J`, `ID`, `DI`, `Z`, `P`, `3DO`, `PLAN`, `U`, `OS`/F3, dll. Spasi/Enter = jalankan atau ulangi. Koordinat `x,y,z`, `@dx,dy`, `@jarak<sudut`, `@jarak>azimuth`, atau jarak langsung. |
| **Presisi** | Desimal koordinat, jarak, luas dan format sudut (DMS / derajat) bisa diatur (Tampilan → Pengaturan). Readout dinamis di status bar menampilkan Δjarak, azimuth, ΔZ dan kemiringan dari titik terakhir. Koordinat diproses dalam presisi ganda dengan origin lokal, sehingga presisinya sampai milimeter. |
| **Identifikasi** | `ID`: koordinat, layer/string/segmen, panjang datar & miring, luas & keliling, kemiringan segmen dan permukaan DTM dalam **% dan derajat**, arah turun, selisih antar DTM. |
| **Style** | Style per **nomor string** yang berlaku global: warna, tipe garis, marker, ukuran, label nomor string / deskripsi / elevasi. Sekali diterapkan, semua string bernomor sama ikut berubah. Impor `.ssi` Surpac (format HOOPS: warna nama/RGB, pola garis, tebal, simbol marker, ssi_method, rentang mulai-akhir-langkah, default), simpan/muat `.mgs`. |
| **DTM** | Bawaan **padat dan faceted seperti Surpac** (satu warna, shading per segitiga, cahaya mengikuti arah pandang, string di belakang permukaan tertutup). TIN Delaunay dari layer (batas & panjang sisi maks.). Warna **per level elevasi** (interval), gradasi, **kemiringan**, atau satu warna, dengan 7 palet nyaman mata dan legenda. Garis segitiga tegas yang warnanya bisa diatur, plus shading. Kontur minor/mayor, info luas 2D/3D. |
| **Volume** | **Eksak** dengan perpotongan segitiga TIN (metode prisma segitiga, seperti DTM-ke-DTM di Surpac): DTM vs DTM, DTM vs elevasi, stockpile. Batas boleh cekung, dan hasil dilaporkan per segmen batas: cut, fill, bersih, luas, tonase, CSV. |
| **Penampang** | Profil A–B, pembesaran vertikal, tampilan tegak lurus di jendela grafis dengan **irisan ± lebar** (slab). |
| **Impor/Ekspor** | `.str` Surpac, `.dxf` (termasuk 3DFACE/TIN), `.csv/.txt/.xyz`, `.gpx` → UTM, PNG. Proyek `.mgp`. |

## Cara install di Windows

1. Buka tab **Releases** di repo ini (atau **Actions** → build terbaru → *Artifacts*).
2. Unduh **`MineGeo-Setup-x.x.x.exe`**.
3. Jalankan installer. Jika muncul *"Windows protected your PC"*, klik **More info** → **Run anyway**. Peringatan ini muncul karena installer belum ditandatangani sertifikat berbayar; aplikasinya aman.
4. MineGeo muncul di Desktop dan Start Menu.

## Mulai cepat

1. **Impor → String Surpac** → pilih `contoh/topo_contoh.str` dan `contoh/desain_pit_contoh.str`.
2. **DTM → Buat DTM**: centang layer *topo_contoh*, beri nama "Topo". Ulangi untuk desain pit.
3. **Analisis → Volume cut/fill**: Permukaan 1 = Topo, Permukaan 2 = Desain.
4. Tekan **S**, lalu klik titik A dan B untuk membuat penampang. Klik **Lihat di jendela** untuk melihat irisannya.
5. Seret dengan tombol kanan untuk memutar ke 3D, dan tekan **Home** untuk kembali ke plan. Simpan proyek dengan **Ctrl+S**.

### Pintasan & perintah

Ketik perintah di mana saja (seperti AutoCAD), lalu Enter/Spasi. Daftar lengkap ada di **Bantuan → Panduan** (F1).


`V` pilih • `O` orbit • `T` pin pusat rotasi • `P` titik • `L` garis • `G` polygon • `W` pindah titik • `I` sisip titik • `D` hapus titik • `E` hapus segmen • `B` break • `J` join • `N` nomor string • `M` ukur • `S` penampang • `K` ketik koordinat • `F` zoom semua • `Home`/`1` plan • `2` `3` `4` lihat ke U/T/S • `5` isometrik • panah = putar 5° • `Ctrl+C/V` salin/tempel • `Ctrl+Shift+V` tempel khusus • `Ctrl+A` pilih semua di layer • `Ctrl+G` ke koordinat • `Ctrl+Z/Y` undo/redo • `F1` bantuan

## Build otomatis

Setiap push ke `main` menjalankan GitHub Actions (`.github/workflows/build-windows.yml`) di Windows. Hasilnya berupa installer `.exe` di Artifacts dan di Releases.

Untuk build manual di komputer sendiri (perlu Node.js 20):

```bash
npm install
npm start        # jalankan aplikasi
npm run dist     # buat installer di folder release/
```

## Teknologi

Electron, Three.js (3D), Delaunator (TIN), Canvas 2D. Semua kode MineGeo ditulis dari nol. Aplikasi ini tidak memakai atau menyalin kode Surpac. MineGeo hanya membaca dan menulis format teks `.str` yang terbuka.

---
Author: Darma Setiawan • WA 081249272083 • darma.setiawan@gorontalominerals.com
