<p align="center"><img src="build/icon.png" width="96" alt="MineGeo"></p>

<h1 align="center">MineGeo</h1>
<p align="center">Aplikasi desktop survey &amp; perencanaan tambang untuk Windows 10/11. Gratis, offline, tanpa lisensi.</p>

![MineGeo](docs/screenshot.png)

## Fitur

| Kategori | Fitur |
|---|---|
| **Impor** | String Surpac `.str`, AutoCAD `.dxf` (POINT, LINE, POLYLINE, LWPOLYLINE, 3DFACE/TIN), titik `.csv/.txt/.xyz` (pilih kolom), GPS `.gpx` → UTM. File juga bisa di-drag & drop ke jendela. |
| **Ekspor** | `.str` Surpac, `.dxf` (polyline 3D + DTM sebagai 3DFACE), `.csv`, gambar PNG (plan, 3D, penampang) |
| **String** | Digitize garis & titik, snap ke vertex, ketik koordinat (K), tutup/buka, balik arah, nomor string, pindah layer, offset jenjang (jarak + beda tinggi), set/drape Z dari DTM, edit XYZ tiap titik, undo/redo |
| **DTM** | Membuat TIN (Delaunay) dari layer, batas (boundary) & panjang sisi maksimum, info luas 2D/3D, impor TIN dari DXF |
| **Kontur** | Kontur minor/mayor dari DTM (mayor = string 2) |
| **Volume** | Cut/fill DTM vs DTM atau DTM vs elevasi, dengan batas polygon, plus tonase (SG). Volume stockpile dengan dasar dari batas kaki. Laporan bisa disimpan ke CSV. |
| **Analisis** | Penampang A–B (profil semua DTM + titik potong string, pembesaran vertikal), ukur jarak datar/miring, azimuth (DMS), beda tinggi, grade |
| **Tampilan** | Plan 2D dengan grid koordinat, panah utara & skala; 3D (orbit, pembesaran Z, tampak atas/selatan/isometrik); tema gelap & terang |
| **Proyek** | Simpan/buka `.mgp` (semua layer + DTM dalam satu file), asosiasi file `.mgp` di Windows |

## Cara install di Windows

1. Buka tab **Releases** di repo ini (atau **Actions** → build terbaru → *Artifacts*).
2. Unduh **`MineGeo-Setup-x.x.x.exe`**.
3. Jalankan installer. Jika muncul *"Windows protected your PC"*, klik **More info** → **Run anyway**. Peringatan ini muncul karena installer belum ditandatangani sertifikat berbayar; aplikasinya aman.
4. MineGeo muncul di Desktop dan Start Menu.

## Mulai cepat

1. **Impor → String Surpac** → pilih `contoh/topo_contoh.str` dan `contoh/desain_pit_contoh.str`.
2. **DTM → Buat DTM**: centang layer *topo_contoh*, beri nama "Topo". Ulangi untuk desain pit.
3. **Analisis → Volume cut/fill**: Permukaan 1 = Topo, Permukaan 2 = Desain.
4. Tekan **S**, lalu klik titik A dan B di peta untuk membuat penampang.
5. Tekan **Tab** untuk tampilan 3D. Simpan proyek dengan **Ctrl+S**.

### Pintasan

`V` pilih • `L` digitize garis • `P` titik • `M` ukur • `S` penampang • `K` ketik koordinat • `C` tutup string • `Enter`/klik kanan selesai • `Backspace` hapus titik terakhir • `Del` hapus • `F` zoom semua • `G` pergi ke koordinat • `Tab` 2D/3D • `Ctrl+Z/Y` undo/redo • `Ctrl+S/O` simpan/buka • `F1` bantuan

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
