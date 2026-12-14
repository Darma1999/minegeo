# Buat foto JPG kecil dengan EXIF GPS (grid terbang) untuk uji Pengolah Foto Udara: make-photos.py <folder> [jumlah]
import os, sys
from PIL import Image
out = sys.argv[1]; n = int(sys.argv[2]) if len(sys.argv) > 2 else 12
os.makedirs(out, exist_ok=True)
def dms(v):
    v = abs(v); d = int(v); m = int((v - d) * 60); s = round(((v - d) * 60 - m) * 60, 4)
    return (float(d), float(m), float(s))
for i in range(n):
    lat = -0.5 + (i // 4) * 20 / 110574; lon = 121 + (i % 4) * 20 / 111317
    im = Image.new('RGB', (64, 48), (40 + i * 10 % 200, 120, 80))
    ex = Image.Exif()
    ex[0x010F] = 'DJI'; ex[0x0110] = 'FC6310'
    g = ex.get_ifd(0x8825)
    g[1] = 'S'; g[2] = dms(lat); g[3] = 'E'; g[4] = dms(lon); g[5] = 0; g[6] = 150.0 + i
    im.save(os.path.join(out, 'DJI_%04d.JPG' % (i + 1)), exif=ex.tobytes(), quality=80)
print('ok', n)
