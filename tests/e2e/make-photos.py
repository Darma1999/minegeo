# Buat foto JPG dengan EXIF GPS (grid terbang 4 kolom, jarak 20 m, tinggi 150 m) untuk uji Pengolah Foto Udara:
#   make-photos.py <folder> [jumlah]
# Setiap foto = potongan tegak lurus dari satu "tanah" buatan (tekstur + jalan + 4 target GCP papan catur), jadi foto
# saling bertampalan seperti foto drone sungguhan. Foto ke-6 sengaja dibuat buram (uji penilaian kualitas foto).
import os, sys, math
from PIL import Image, ImageFilter
out = sys.argv[1]; n = int(sys.argv[2]) if len(sys.argv) > 2 else 12
os.makedirs(out, exist_ok=True)
# tanah: e -30..90 m, n -25..65 m, 0,1 m/piksel (ENU terhadap lintang -0,5 bujur 121)
E0, N1, PX, GW, GH = -30.0, 65.0, 0.1, 1200, 900
GCPS = [('GCP1', 35.0, 15.0), ('GCP2', 5.0, 45.0), ('GCP3', 65.0, 35.0), ('GCP4', 15.0, 5.0)]
def ground(e, nn, k):
    for _, ge, gn in GCPS:
        if abs(e - ge) <= 0.6 and abs(nn - gn) <= 0.6:
            return (255, 255, 255) if (e >= ge) == (nn >= gn) else (10, 10, 10)
    if abs(nn - 0.4 * e - 10) < 2.5: return (150, 148, 138)
    v = math.sin(e * 0.15) + math.sin(nn * 0.11 + e * 0.05) + 0.5 * math.sin((e + nn) * 0.31)
    h = ((k * 2654435761) >> 7) % 31 - 15
    return tuple(max(0, min(255, int(b + a * v + h))) for b, a in ((110, 40), (120, 30), (80, 20)))
img = Image.new('RGB', (GW, GH))
px = img.load()
for y in range(GH):
    for x in range(GW):
        px[x, y] = ground(E0 + (x + 0.5) * PX, N1 - (y + 0.5) * PX, y * GW + x)
def dms(v):
    v = abs(v); d = int(v); m = int((v - d) * 60); s = round(((v - d) * 60 - m) * 60, 4)
    return (float(d), float(m), float(s))
for i in range(n):
    ec, nc = (i % 4) * 20.0, (i // 4) * 20.0
    lat = -0.5 + nc / 110574; lon = 121 + ec / 111317
    box = (int((ec - 20 - E0) / PX), int((N1 - (nc + 15)) / PX), int((ec + 20 - E0) / PX), int((N1 - (nc - 15)) / PX))
    im = img.crop(box).resize((640, 480), Image.BILINEAR)
    if i == 5: im = im.filter(ImageFilter.GaussianBlur(5))
    ex = Image.Exif()
    ex[0x010F] = 'DJI'; ex[0x0110] = 'FC6310'
    g = ex.get_ifd(0x8825)
    g[1] = 'S'; g[2] = dms(lat); g[3] = 'E'; g[4] = dms(lon); g[5] = 0; g[6] = 150.0
    # panjang fokus ekuivalen 35 mm: 640 px lebar, f = 800 px (= kamera ODM tiruan) → 800·43,27/800 ≈ 43 mm
    ei = ex.get_ifd(0x8769); ei[0xA405] = 43; ei[0xA002] = 640; ei[0xA003] = 480
    fn = os.path.join(out, 'DJI_%04d.JPG' % (i + 1))
    im.save(fn, exif=ex.tobytes(), quality=88)
    # XMP DJI (arah & kemiringan gimbal, tinggi absolut) disisipkan sesudah segmen EXIF — untuk perkiraan posisi GCP sebelum diproses
    xmp = ('<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">'
           '<rdf:Description xmlns:drone-dji="http://www.dji.com/drone-dji/1.0/" drone-dji:AbsoluteAltitude="+150.000" '
           'drone-dji:RelativeAltitude="+50.000" drone-dji:GimbalRollDegree="+0.00" drone-dji:GimbalYawDegree="+0.00" '
           'drone-dji:GimbalPitchDegree="-90.00" drone-dji:FlightYawDegree="+0.00"/></rdf:RDF></x:xmpmeta>').encode()
    seg = b'http://ns.adobe.com/xap/1.0/\x00' + xmp
    b = open(fn, 'rb').read()
    p = 2
    if b[2:4] == b'\xff\xe1': p = 4 + (b[4] << 8 | b[5])
    open(fn, 'wb').write(b[:p] + b'\xff\xe1' + (len(seg) + 2).to_bytes(2, 'big') + seg + b[p:])
# posisi target GCP (lintang/bujur/tinggi) untuk uji impor & penandaan GCP — ditulis di samping folder foto
import json
with open(os.path.join(out, '..', 'gcp-ref.json'), 'w') as f:
    json.dump([{'name': nm, 'lat': -0.5 + gn / 110574, 'lon': 121 + ge / 111317, 'z': 100.0, 'e': ge, 'n': gn} for nm, ge, gn in GCPS], f)
print('ok', n)
