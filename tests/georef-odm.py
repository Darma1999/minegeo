# -*- coding: utf-8 -*-
# Uji ekspor hasil ODM (photogram/minegeo_export.py) dengan GDAL sungguhan: letak & sistem koordinat tiap format, dibaca ulang dari
# berkas hasilnya. python3 tests/georef-odm.py   (butuh python3-gdal + numpy; tanpa itu dilewati, kode 0)
import json
import math
import os
import shutil
import subprocess
import sys
import tempfile
try:
    from osgeo import gdal, osr
    import numpy as np
except Exception as e:
    print('DILEWATI  GDAL Python tidak ada: %s' % e)
    sys.exit(1 if os.environ.get('MG_GDAL_WAJIB') else 0)
gdal.UseExceptions()
osr.UseExceptions()
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
T = tempfile.mkdtemp(prefix='mg-georef-odm-')
bad = 0


def ok(n, c, note=''):
    global bad
    bad += 0 if c else 1
    print('%s  %s%s' % ('LULUS' if c else 'GAGAL', n, '  — ' + note if note else ''))


def P(n):
    return os.path.join(T, n).replace('\\', '/')


def srs(x):
    s = osr.SpatialReference()
    s.SetFromUserInput(x)
    s.SetAxisMappingStrategy(osr.OAMS_TRADITIONAL_GIS_ORDER)
    return s


def make(f, a, gt, x, kind=gdal.GDT_Byte, nd=None):
    d = gdal.GetDriverByName('GTiff').Create(f, a.shape[2], a.shape[1], a.shape[0], kind, ['TILED=YES', 'COMPRESS=DEFLATE'])
    d.SetGeoTransform(gt)
    d.SetProjection(srs(x).ExportToWkt())
    for i in range(a.shape[0]):
        d.GetRasterBand(i + 1).WriteArray(a[i])
    if nd is not None:
        d.GetRasterBand(1).SetNoDataValue(nd)
    d.FlushCache()


def dots(d, lim=150):
    # pusat bercak putih dalam koordinat berkas
    gt = d.GetGeoTransform()
    m = (d.GetRasterBand(1).ReadAsArray().astype(float) + d.GetRasterBand(3).ReadAsArray()) / 2
    if d.RasterCount >= 4:
        m *= d.GetRasterBand(4).ReadAsArray() > 128
    return m, gt


W, H, G = 900, 700, 0.05
B = [(100, 100), (800, 120), (120, 600), (790, 610), (450, 351)]
img = np.full((3, H, W), 40, 'uint8')
for cx, cy in B:
    img[:, cy - 6:cy + 7, cx - 6:cx + 7] = 255
UTM = '+proj=utm +zone=51 +south +datum=WGS84 +units=m +no_defs'
TOW = '+proj=utm +zone=51 +south +ellps=WGS84 +towgs84=0,0,0,0,0,0,0 +units=m +no_defs'
gt = (512340.03, G, 0, 9871234.07, 0, -G)
gt3 = (223456.03, G, 0, 1398765.07, 0, -G)
world = lambda q: [(q[0] + (c + .5) * G, q[3] - (r + .5) * G) for c, r in B]
make(P('orto.tif'), img, gt, UTM)
make(P('asing.tif'), img, gt, TOW)
make(P('tm3.tif'), img, gt3, 'EPSG:23840')
yy, xx = np.mgrid[0:H, 0:W]
zf = lambda x, y, q: 100 + 0.5 * (x - q[0]) + 0.25 * (y - (q[3] - H * G))
z = zf(gt[0] + (xx + .5) * G, gt[3] - (yy + .5) * G, gt).astype('float32')
z[:40, :60] = -9999
make(P('dtm.tif'), z[None], gt, TOW, gdal.GDT_Float32, -9999)
U, M = 'EPSG:32751', 'EPSG:23840'
L = [('ortho', 'tif', 'side', 'orto', 'a.tif', U), ('ortho', 'tif', 'side', 'asing', 'b.tif', U), ('ortho', 'tif', 'side', 'tm3', 'c.tif', M), ('ortho', 'jpg', 'py', 'orto', 'd.jpg', U), ('ortho', 'jpg', 'py', 'asing', 'e.jpg', U), ('ortho', 'jpg', 'py', 'tm3', 'f.jpg', M),
     ('ortho', 'kmz', 'py', 'orto', 'g.kmz', U), ('ortho', 'kmz', 'py', 'tm3', 'h.kmz', M), ('dtm', 'tif', 'side', 'dtm', 'i.tif', U), ('dtm', 'asc', 'py', 'dtm', 'j.asc', U), ('dtm', 'xyz', 'py', 'dtm', 'k.xyz', U), ('dtm', 'asc', 'py', 'dtm', 'l.asc', U), ('dtm', 'csv', 'py', 'dtm', 'm.csv', U)]
for k, f, o, s, d, c in L:
    if o == 'side':
        shutil.copyfile(P(s + '.tif'), P(d))
    open(P(d) + '.aux.xml', 'w').write('<PAMDataset><GeoTransform>0,1,0,0,0,-1</GeoTransform></PAMDataset>')      # basi: milik berkas lama yang ditimpa
json.dump({'result': P('r.json'), 'ops': [{'kind': k, 'fmt': f, 'op': o, 'side': o == 'side', 'src': P(s + '.tif'), 'dst': P(d), 'step': 0.5 if d[0] in 'lm' else 0, 'srs': c} for k, f, o, s, d, c in L]}, open(P('c.json'), 'w'))
subprocess.run([sys.executable, '-X', 'utf8', os.path.join(ROOT, 'photogram', 'minegeo_export.py'), P('c.json')], stdout=subprocess.DEVNULL)
r = json.load(open(P('r.json'), encoding='utf-8'))
ok('semua format selesai tanpa galat', not r['errors'] and len(r['done']) == len(L), '; '.join(r['errors']))


def near(f, want):
    d = gdal.Open(P(f))
    m, q = dots(d)
    e = 0
    for X, Y in want:
        c, w = (X - q[0]) / q[1], (Y - q[3]) / q[5]
        rx, ry = 12 * G / abs(q[1]), 12 * G / abs(q[5])
        x0, y0 = int(c - rx), int(w - ry)
        v = np.clip(m[y0:int(w + ry) + 1, x0:int(c + rx) + 1] - 90, 0, None)
        if not v.sum():
            return 1e9, d
        b, a = np.mgrid[y0:y0 + v.shape[0], x0:x0 + v.shape[1]]
        e = max(e, abs((v * (a + .5)).sum() / v.sum() - c), abs((v * (b + .5)).sum() / v.sum() - w))
    return e, d


def code(d):
    s = osr.SpatialReference()
    w = d.GetProjection()
    if not w:
        return None
    s.ImportFromWkt(w)
    return s.GetAuthorityCode(None)


for f, t, q, c in (('a.tif', 'GeoTIFF ODM', gt, '32751'), ('b.tif', 'GeoTIFF ODM berproyeksi "unknown"', gt, '32751'), ('c.tif', 'GeoTIFF DGN95 / TM-3', gt3, '23840'), ('d.jpg', 'JPEG', gt, '32751'), ('e.jpg', 'JPEG dari proyeksi "unknown"', gt, '32751'), ('f.jpg', 'JPEG DGN95 / TM-3', gt3, '23840')):
    e, d = near(f, world(q))
    ok('%s: letak bercak & kode EPSG' % t, e < 0.05 and code(d) == c, '%.4f piksel, EPSG:%s' % (e, code(d)))
    w = [float(v) for v in open(P(f[0] + ('.jgw' if f.endswith('jpg') else '.tfw')))]
    ok('%s: world file = pusat piksel kiri-atas' % t, max(abs(a - b) for a, b in zip(w, (G, 0, 0, -G, q[0] + G / 2, q[3] - G / 2))) < 1e-8)
    s = osr.SpatialReference()
    s.ImportFromESRI([open(P(f[0] + '.prj')).read()])
    ok('%s: .prj gaya ESRI dikenali' % t, 'D_' in open(P(f[0] + '.prj')).read() and s.IsSameGeogCS(srs('EPSG:' + c)) == 1 and abs(s.GetProjParm('central_meridian') - srs('EPSG:' + c).GetProjParm('central_meridian')) < 1e-9)
ok('piksel GeoTIFF "unknown" tidak berubah saat diberi kode EPSG', bool((gdal.Open(P('b.tif')).ReadAsArray() == img).all()))
ok('.aux.xml basi milik berkas lama dibuang', not os.path.exists(P('a.tif.aux.xml')) and 'GeoTransform' not in open(P('d.jpg.aux.xml')).read())
for f, t, q, c in (('g.kmz', 'KMZ dari UTM', gt, U), ('h.kmz', 'KMZ dari DGN95 / TM-3', gt3, M)):
    # bercak di petak-petak KMZ (lintang / bujur, dibaca lewat LatLonBox tiap petak) dibanding koordinat peta yang diproyeksikan
    tr = osr.CoordinateTransformation(srs(c), srs('EPSG:4326'))
    d = gdal.Open(P(f))
    g, a = d.GetGeoTransform(), d.ReadAsArray().astype(float)
    m = (a[0] + a[2]) / 2
    e = 0
    for X, Y in world(q):
        lon, lat = tr.TransformPoint(X, Y)[:2]
        x, y = (lon - g[0]) / g[1], (lat - g[3]) / g[5]
        x0, y0 = max(0, int(x) - 14), max(0, int(y) - 14)
        v = np.clip(m[y0:int(y) + 15, x0:int(x) + 15] - 90, 0, None)
        b, k = np.mgrid[y0:y0 + v.shape[0], x0:x0 + v.shape[1]]
        e = max(e, np.hypot(((v * (k + .5)).sum() / v.sum() - x) * g[1], ((v * (b + .5)).sum() / v.sum() - y) * g[5]) * 111320)
    ok('%s: letak bercak di lintang / bujur' % t, e < 0.06, 'terjauh %.3f m (1 piksel = %.2f m)' % (e, G))
d = gdal.Open(P('i.tif'))
ok('DTM GeoTIFF: letak & EPSG', code(d) == '32751' and max(abs(a - b) for a, b in zip(d.GetGeoTransform(), gt)) < 1e-9 and d.GetRasterBand(1).GetNoDataValue() == -9999)
for f in ('j.asc', 'l.asc'):
    d = gdal.Open(P(f))
    a, q = d.GetRasterBand(1).ReadAsArray().astype(float), d.GetGeoTransform()
    j, i = np.mgrid[0:a.shape[0], 0:a.shape[1]]
    X, Y = q[0] + (i + .5) * q[1], q[3] + (j + .5) * q[5]
    k = a > -9000
    k &= (X > gt[0] + 4) & (X < gt[0] + W * G - 1) & (Y < gt[3] - 3) & (Y > gt[3] - H * G + 1)
    e = np.abs(a - zf(X, Y, gt))[k].max()
    ok('ASCII Grid %.2f m: tinggi di tiap titik = bidang acuan' % q[1], e < 0.002 and 'UTM' in d.GetProjection(), 'terbesar %.4f m' % e)
for f, sep, sk in (('k.xyz', ' ', 0), ('m.csv', ',', 1)):
    a = np.loadtxt(P(f), delimiter=sep, skiprows=sk)
    k = (a[:, 0] > gt[0] + 4) & (a[:, 0] < gt[0] + W * G - 1) & (a[:, 1] < gt[3] - 3) & (a[:, 1] > gt[3] - H * G + 1)
    e = np.abs(a[:, 2] - zf(a[:, 0], a[:, 1], gt))[k].max()
    ok('Titik %s: X Y Z di bidang acuan' % f[2:], e < 0.002, '%d titik, terbesar %.4f m' % (len(a), e))
shutil.rmtree(T, ignore_errors=True)
print('\n%s' % ('%d GAGAL' % bad if bad else 'SEMUA LULUS'))
sys.exit(1 if bad else 0)
