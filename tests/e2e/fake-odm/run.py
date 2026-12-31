#!/usr/bin/env python3
# ODM tiruan untuk uji otomatis MineGeo (BUKAN ODM asli): meniru argumen, log tahap ("Running X stage" /
# "Finished X stage"), lanjut-dari-tahap-terakhir, kode keluar dan berkas hasil (GeoTIFF DSM/DTM/ortofoto UTM 51S).
# Perilaku diatur lewat fake-config.json di folder ini: { "stage_sec": 1.0, "fail_at": "", "crash_at": "" }
import json, os, struct, sys, time, math

HERE = os.path.dirname(os.path.abspath(__file__))
STAGES = ['dataset', 'split', 'merge', 'opensfm', 'openmvs', 'odm_filterpoints', 'odm_meshing', 'mvs_texturing',
          'odm_georeferencing', 'odm_dem', 'odm_orthophoto', 'odm_report', 'odm_postprocess']

def log(level, msg):
    print('\x1b[39m' + ('[' + level + ']').ljust(9) + ' ' + msg + '\x1b[0m', flush=True)

def tiff(path, w, h, spp, fmt, data, affine, nodata=None):
    # GeoTIFF strip sederhana, little endian. fmt: 'f' float32 (1 pita) | 'B' uint8 (RGBA)
    os.makedirs(os.path.dirname(path), exist_ok=True)
    bps = 32 if fmt == 'f' else 8
    raw = struct.pack('<%d%s' % (len(data), fmt), *data)
    x0, sx, y0, sy = affine
    geokeys = [1, 1, 0, 3, 1024, 0, 1, 1, 1025, 0, 1, 1, 3072, 0, 1, 32751]
    tags = []  # (tag, type, count, value-bytes)
    def T(tag, typ, vals):
        f = {3: 'H', 4: 'I', 12: 'd', 2: 's'}[typ]
        if typ == 2: b = vals.encode() + b'\0'; tags.append((tag, typ, len(b), b))
        else: tags.append((tag, typ, len(vals), struct.pack('<%d%s' % (len(vals), f), *vals)))
    T(256, 4, [w]); T(257, 4, [h]); T(258, 3, [bps] * spp); T(259, 3, [1]); T(262, 3, [1 if spp == 1 else 2])
    T(273, 4, [0]); T(277, 3, [spp]); T(278, 4, [h]); T(279, 4, [len(raw)]); T(284, 3, [1])
    if spp == 4: T(338, 3, [2])
    T(339, 3, [3 if fmt == 'f' else 1] * spp)
    T(33550, 12, [sx, -sy if sy < 0 else sy, 0.0]); T(33922, 12, [0.0, 0.0, 0.0, x0, y0, 0.0]); T(34735, 3, geokeys)
    if nodata is not None: T(42113, 2, str(nodata))
    tags.sort()
    n = len(tags); ifd_off = 8; ext = ifd_off + 2 + n * 12 + 4
    blobs = b''; ents = []
    for tag, typ, cnt, b in tags:
        if len(b) <= 4: ents.append(struct.pack('<HHI', tag, typ, cnt) + b.ljust(4, b'\0'))
        else:
            off = ext + len(blobs); ents.append(struct.pack('<HHII', tag, typ, cnt, off)); blobs += b
            if len(blobs) % 2: blobs += b'\0'
    data_off = ext + len(blobs)
    # perbaiki StripOffsets
    out = b''
    for i, (tag, typ, cnt, b) in enumerate(tags):
        if tag == 273: ents[i] = struct.pack('<HHII', 273, 4, 1, data_off)
    out = b'II*\0' + struct.pack('<I', ifd_off) + struct.pack('<H', n) + b''.join(ents) + struct.pack('<I', 0) + blobs + raw
    with open(path, 'wb') as f: f.write(out)

# --- "tanah" yang sama dengan tests/e2e/make-photos.py (ENU terhadap lintang -0,5 bujur 121, tinggi 100) ---
REF = {'latitude': -0.5, 'longitude': 121.0, 'altitude': 100.0}
UTM_REF = (277412.986, 9944701.051)          # UTM 51S dari REF
OFFSET = (277413, 9944701)                   # baris 2 coords.txt (ODM: sistem rekonstruksi = UTM - offset)
X0, Y0 = UTM_REF[0] - 30, UTM_REF[1] + 65    # pojok kiri atas ortofoto/DEM (e -30, n 65)
GCPS = [(35.0, 15.0), (5.0, 45.0), (65.0, 35.0), (15.0, 5.0)]
def ground(e, nn, k=0):
    for ge, gn in GCPS:
        if abs(e - ge) <= 0.6 and abs(nn - gn) <= 0.6:
            return (255, 255, 255) if (e >= ge) == (nn >= gn) else (10, 10, 10)
    if abs(nn - 0.4 * e - 10) < 2.5: return (150, 148, 138)
    v = math.sin(e * 0.15) + math.sin(nn * 0.11 + e * 0.05) + 0.5 * math.sin((e + nn) * 0.31)
    h = ((k * 2654435761) >> 7) % 31 - 15
    return tuple(max(0, min(255, int(b + a * v + h))) for b, a in ((110, 40), (120, 30), (80, 20)))
zf = lambda x, y: 100 + 2 * math.sin((x - X0) / 9) + 0.01 * (y - Y0)      # tinggi tanah (UTM)
hz = lambda e, n: zf(UTM_REF[0] + e, UTM_REF[1] + n) - 100                  # tinggi tanah (ENU)

def photo_list(proj):
    return sorted(f for f in os.listdir(os.path.join(proj, 'images')) if f.lower().endswith(('.jpg', '.jpeg', '.tif')))

def rotvec_pi_x(): return [math.pi, 0.0, 0.0]   # kamera tegak lurus ke bawah: R = diag(1, -1, -1)

def opensfm(proj, geser=(0, 0, 0)):
    # geser: galat GPS yang lazim — hasil penyelarasan tanpa GCP meleset sejauh ini (m); dengan GCP tepat
    gx, gy, gz = geser
    # seperti ODM 3.x: fitur & pasangan per foto, reference_lla.json, reconstruction.topocentric.json (ENU) dan
    # reconstruction.json di sistem UTM - offset. Foto terakhir sengaja TIDAK selaras (uji tampilan "tidak selaras").
    import random
    rnd = random.Random(7)
    d = os.path.join(proj, 'opensfm'); os.makedirs(os.path.join(d, 'features'), exist_ok=True); os.makedirs(os.path.join(d, 'matches'), exist_ok=True)
    imgs = photo_list(proj)
    for f in imgs:
        open(os.path.join(d, 'features', f + '.features.npz'), 'wb').close()
        open(os.path.join(d, 'matches', f + '_matches.pkl.gz'), 'wb').close()
    with open(os.path.join(d, 'reference_lla.json'), 'w') as f: json.dump(REF, f)
    def recon(dx, dy, dz):
        shots = {}
        for nm in imgs[:-1]:
            try: i = int(''.join(c for c in os.path.splitext(nm)[0] if c.isdigit())) - 1
            except ValueError: i = 0
            ce, cn = (i % 4) * 20.0 + rnd.uniform(-0.3, 0.3), (i // 4) * 20.0 + rnd.uniform(-0.3, 0.3)
            C = (ce + dx, cn + dy, 50.0 + rnd.uniform(-0.3, 0.3) + dz)
            shots[nm] = {'camera': 'fake_cam', 'rotation': rotvec_pi_x(), 'translation': [-C[0], C[1], C[2]],
                         'gps_position': [(i % 4) * 20.0 + dx, (i // 4) * 20.0 + dy, 50.0 + dz], 'gps_dop': 5.0}
        pts = {}
        r2 = random.Random(11)
        for k in range(4000):
            e, n = r2.uniform(-20, 80), r2.uniform(-15, 55)
            pts[str(k)] = {'coordinates': [e + dx, n + dy, hz(e, n) + dz], 'color': list(ground(e, n, k))}
        cam = {'fake_cam': {'projection_type': 'perspective', 'width': 640, 'height': 480, 'focal': 1.25, 'k1': 0.0, 'k2': 0.0}}
        return [{'cameras': cam, 'shots': shots, 'points': pts, 'reference_lla': REF}]
    with open(os.path.join(d, 'reconstruction.topocentric.json'), 'w') as f: json.dump(recon(gx, gy, gz), f)
    rnd.seed(7)
    with open(os.path.join(d, 'reconstruction.json'), 'w') as f:
        json.dump(recon(UTM_REF[0] - OFFSET[0] + gx, UTM_REF[1] - OFFSET[1] + gy, REF['altitude'] + gz), f)
    os.makedirs(os.path.join(d, 'reports'), exist_ok=True)
    for x in ('features', 'matches'): open(os.path.join(d, 'reports', x + '.json'), 'w').write('{}')
    open(os.path.join(d, 'tracks.csv'), 'w').write('OPENSFM_TRACKS_VERSION_v2\n')

def coords(proj):
    os.makedirs(os.path.join(proj, 'odm_georeferencing'), exist_ok=True)
    with open(os.path.join(proj, 'odm_georeferencing', 'coords.txt'), 'w') as f: f.write('WGS84 UTM 51S\n%d %d\n' % OFFSET)

NOISE = (50.0, 20.0, 300)   # gumpalan noise (e, n ENU, jumlah titik) 15–20 m di atas tanah — untuk uji sunting awan titik
def cloud():
    # titik awan rapat (ENU e, n, z UTM, warna, kelas LAS): 30000 titik tanah + gumpalan noise; selalu sama (benih tetap)
    import random
    r = random.Random(3); out = []
    for k in range(30000):
        e, nn = r.uniform(-20, 80), r.uniform(-15, 55)
        out.append((e, nn, 100 + hz(e, nn), ground(e, nn, k), 2))
    for k in range(NOISE[2]):
        e, nn = NOISE[0] + r.uniform(-1, 1), NOISE[1] + r.uniform(-1, 1)
        out.append((e, nn, 100 + hz(e, nn) + r.uniform(15, 20), (230, 40, 200), 1))
    return out

def dense(proj):
    # awan titik rapat (PLY biner, sistem UTM - offset seperti ODM 3.x)
    pts = cloud(); n = len(pts); rows = []
    for e, nn, z, c, _ in pts:
        rows.append(struct.pack('<fffBBB', UTM_REF[0] + e - OFFSET[0], UTM_REF[1] + nn - OFFSET[1], z, *c))
    os.makedirs(os.path.join(proj, 'odm_filterpoints'), exist_ok=True)
    head = ('ply\nformat binary_little_endian 1.0\nelement vertex %d\nproperty float x\nproperty float y\nproperty float z\n'
            'property uchar red\nproperty uchar green\nproperty uchar blue\nend_header\n' % n).encode()
    with open(os.path.join(proj, 'odm_filterpoints', 'point_cloud.ply'), 'wb') as f: f.write(head + b''.join(rows))

LAZ = ('odm_georeferencing', 'odm_georeferenced_model.laz')
def write_las(proj):
    # seperti ODM: odm_georeferenced_model.laz (UTM mutlak). Tiruan menulis LAS 1.2 format 3 TANPA kompresi (isi berkas
    # tetap LAS; MineGeo membaca keduanya) — jadi uji tidak butuh PDAL
    pts = cloud(); n = len(pts); sc = 0.001
    X = [UTM_REF[0] + p[0] for p in pts]; Y = [UTM_REF[1] + p[1] for p in pts]; Z = [p[2] for p in pts]
    ox, oy, oz = math.floor(min(X)), math.floor(min(Y)), 0.0
    h = bytearray(227)
    h[0:4] = b'LASF'; h[24] = 1; h[25] = 2
    h[26:58] = b'MineGeo fake ODM'.ljust(32, b'\0'); h[58:90] = b'fake run.py'.ljust(32, b'\0')
    struct.pack_into('<HHHIIBHI', h, 90, 1, 2026, 227, 227, 0, 3, 34, n)
    struct.pack_into('<5I', h, 111, n, 0, 0, 0, 0)
    struct.pack_into('<3d3d6d', h, 131, sc, sc, sc, ox, oy, oz, max(X), min(X), max(Y), min(Y), max(Z), min(Z))
    rec = bytearray()
    for (e, nn, z, c, cl), x, y in zip(pts, X, Y):
        rec += struct.pack('<iiiHBBbBHdHHH', round((x - ox) / sc), round((y - oy) / sc), round((z - oz) / sc), 100, 9, cl, 0, 0, 1, 0.0, c[0] * 257, c[1] * 257, c[2] * 257)
    os.makedirs(os.path.join(proj, LAZ[0]), exist_ok=True)
    with open(os.path.join(proj, *LAZ), 'wb') as f: f.write(bytes(h) + bytes(rec))
def read_las(proj):
    # titik (x, y, z) LAS tanpa kompresi — dari berkas yang mungkin sudah disunting MineGeo
    p = os.path.join(proj, *LAZ)
    if not os.path.isfile(p): return []
    b = open(p, 'rb').read()
    if b[:4] != b'LASF': return []
    off, = struct.unpack_from('<I', b, 96); fmt = b[104] & 0x3f; rl, n = struct.unpack_from('<HI', b, 105)
    if b[25] >= 4 and len(b) >= 255: n = struct.unpack_from('<Q', b, 247)[0] or n
    s = struct.unpack_from('<3d', b, 131); o = struct.unpack_from('<3d', b, 155)
    out = []
    for k in range(n):
        xi, yi, zi = struct.unpack_from('<iii', b, off + k * rl)
        out.append((xi * s[0] + o[0], yi * s[1] + o[1], zi * s[2] + o[2]))
    return out

def outputs(proj, args, orto=True):
    W, H, px = 240, 180, 0.5
    x0, y0 = X0, Y0
    nd = -9999.0
    dsm = []
    for r in range(H):
        for c in range(W):
            x, y = x0 + (c + 0.5) * px, y0 - (r + 0.5) * px
            dsm.append(nd if (c < 3 or (r > 170 and c > 220)) else zf(x, y))
    dtm = [v if v == nd else v - 1 for v in dsm]
    # seperti DSM ODM: titik awan LAZ yang jauh di atas tanah (noise) menjadi paku di DSM; DTM (tanah) tidak
    for x, y, z in read_las(proj):
        c, r = int((x - x0) / px), int((y0 - y) / px)
        if 0 <= c < W and 0 <= r < H and dsm[r * W + c] != nd and z > zf(x, y) + 5: dsm[r * W + c] = max(dsm[r * W + c], z)
    if '--dsm' in args: tiff(os.path.join(proj, 'odm_dem', 'dsm.tif'), W, H, 1, 'f', dsm, (x0, px, y0, -px), nd)
    if '--dtm' in args: tiff(os.path.join(proj, 'odm_dem', 'dtm.tif'), W, H, 1, 'f', dtm, (x0, px, y0, -px), nd)
    if not orto: coords(proj); return
    rgba = []
    for r in range(H):
        for c in range(W): rgba += list(ground(-30 + (c + 0.5) * px, 65 - (r + 0.5) * px, r * W + c)) + [255]
    tiff(os.path.join(proj, 'odm_orthophoto', 'odm_orthophoto.tif'), W, H, 4, 'B', rgba, (x0, px, y0, -px))
    coords(proj)


def main():
    a = sys.argv[1:]
    if '--version' in a: print('ODM 3.6.2'); return 0
    cfg = {}
    try: cfg = json.load(open(os.path.join(HERE, 'fake-config.json')))
    except Exception: pass
    root = a[a.index('--project-path') + 1]; name = a[-1]
    proj = os.path.join(root, name)
    log('INFO', 'Initializing ODM 3.6.2 (tiruan) - pid %d' % os.getpid())
    if not os.path.isdir(proj): log('ERROR', 'Directory %s does not exist.' % name); return 1
    imgs = [f for f in os.listdir(os.path.join(proj, 'images')) if f.lower().endswith(('.jpg', '.jpeg', '.tif'))]
    log('INFO', 'Found %d usable images' % len(imgs))
    if len(imgs) < 2: log('ERROR', 'Not enough supported images in images'); return 1
    rr = STAGES[STAGES.index(a[a.index('--rerun-from') + 1]):] if '--rerun-from' in a else []
    if rr: log('INFO', 'Rerunning from: %s' % rr[0])
    # catatan penjalan (run.json): pada ODM asli penjalan yang menyisihkan penyelarasan lama; di sini cukup dicatat
    try: run = json.load(open(os.path.join(proj, 'minegeo-job', 'run.json'), encoding='utf-8'))
    except Exception: run = {}
    if run.get('optimal'): log('INFO', 'tiruan: optimalkan dari penyelarasan lama (%s)' % ('ada' if os.path.isfile(os.path.join(proj, 'opensfm', 'tracks.csv')) else 'TIDAK ADA'))
    if '--rerun-all' in a:
        import shutil
        for x in ('odm_filterpoints', 'odm_georeferencing', 'odm_dem', 'odm_orthophoto', 'odm_report'): shutil.rmtree(os.path.join(proj, x), ignore_errors=True)
    if '--rerun-all' in a or rr:
        for s in (rr or STAGES):
            try: os.remove(os.path.join(proj, '.%s.done' % s))
            except OSError: pass
    stages = [s for s in STAGES if not (s == 'openmvs' and '--fast-orthophoto' in a)]
    if '--end-with' in a: stages = [s for s in stages if STAGES.index(s) <= STAGES.index(a[a.index('--end-with') + 1])]
    for s in stages:
        done = os.path.join(proj, '.%s.done' % s)
        running = os.path.join(proj, '.%s.running' % s)
        log('INFO', 'Running %s stage' % s)
        if os.path.exists(done) and not os.path.exists(running):
            log('INFO', 'Finished %s stage' % s); continue
        open(running, 'w').close()
        cfg = {}
        try: cfg = json.load(open(os.path.join(HERE, 'fake-config.json')))
        except Exception: pass
        t = float(cfg.get('stage_sec', 0.5)); t0 = time.time()
        while time.time() - t0 < t:
            time.sleep(0.1)
        if cfg.get('fail_at') == s:
            log('ERROR', 'Uh oh! Processing stopped because of strange values in the reconstruction.')
            print('MemoryError', flush=True)
            log('ERROR', 'Child returned 1')
            return 1
        # mem_fail: { tahap, kali } → tahap itu kehabisan RAM sebanyak "kali" lalu berhasil (seperti ODM asli dengan RAM penuh)
        mf = cfg.get('mem_fail') or {}
        if mf.get('tahap') == s:
            cnt = os.path.join(proj, '.mem_fail'); k = int(open(cnt).read()) if os.path.exists(cnt) else 0
            if k < int(mf.get('kali', 1)):
                open(cnt, 'w').write(str(k + 1))
                print('numpy.core._exceptions._ArrayMemoryError: Unable to allocate 4.0 GiB', flush=True)
                log('ERROR', 'The program could not process this dataset using the current settings. Check that the images have enough overlap')
                return 1
        if cfg.get('crash_at') == s:
            os._exit(139)
        # seperti ODM asli: DEM & ortofoto ditulis sebelum tahap laporan; report.pdf di tahap odm_report
        if s == 'dataset':
            coords(proj)
            # seperti ODM asli (stages/dataset.py): geo.txt di folder proyek / --geo → posisi foto diganti isi berkas
            gp = a[a.index('--geo') + 1] if '--geo' in a else os.path.join(proj, 'geo.txt')
            if os.path.isfile(gp):
                log('INFO', 'Found image geolocation file')
                L = [l.split() for l in open(gp, encoding='utf-8').read().strip().split('\n')[1:] if l.strip() and not l.startswith('#')]
                log('INFO', 'Updated %d image positions' % len([x for x in L if x and x[0] in imgs]))
            if '--force-gps' in a: log('INFO', 'Forcing GPS (bundle_use_gps)')
        if s == 'opensfm': opensfm(proj, (0, 0, 0) if '--gcp' in a else tuple(cfg.get('geser') or (0, 0, 0)))
        if s == 'odm_filterpoints': dense(proj)
        if s == 'odm_georeferencing': write_las(proj)
        if s == 'odm_dem' and '--skip-orthophoto' in a: outputs(proj, a, False)
        if s == 'odm_orthophoto' and '--skip-orthophoto' not in a: outputs(proj, a)
        if s == 'odm_report':
            os.makedirs(os.path.join(proj, 'odm_report'), exist_ok=True)
            with open(os.path.join(proj, 'odm_report', 'report.pdf'), 'wb') as f: f.write(b'%PDF-1.4\n%fake\n')
        open(done, 'w').close(); os.remove(running)
        log('INFO', 'Finished %s stage' % s)
    log('INFO', 'ODM app finished - %s' % time.ctime())
    return 0

if __name__ == '__main__':
    sys.exit(main())
