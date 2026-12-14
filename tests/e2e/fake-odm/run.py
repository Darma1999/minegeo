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

def outputs(proj, args):
    W, H, px = 120, 80, 0.5
    x0, y0 = 538000.0, 9935040.0
    zf = lambda x, y: 100 + 0.02 * (x - x0) - 0.01 * (y - y0) + 2 * math.sin((x - x0) / 9)
    nd = -9999.0
    dsm = []
    for r in range(H):
        for c in range(W):
            x, y = x0 + (c + 0.5) * px, y0 - (r + 0.5) * px
            dsm.append(nd if (c < 3 or (r > 70 and c > 100)) else zf(x, y))
    if '--dsm' in args: tiff(os.path.join(proj, 'odm_dem', 'dsm.tif'), W, H, 1, 'f', dsm, (x0, px, y0, -px), nd)
    if '--dtm' in args: tiff(os.path.join(proj, 'odm_dem', 'dtm.tif'), W, H, 1, 'f', [v if v == nd else v - 1 for v in dsm], (x0, px, y0, -px), nd)
    rgba = []
    for r in range(H):
        for c in range(W): rgba += [int(c * 2) % 256, int(r * 3) % 256, 120, 255]
    tiff(os.path.join(proj, 'odm_orthophoto', 'odm_orthophoto.tif'), W, H, 4, 'B', rgba, (x0, px, y0, -px))
    os.makedirs(os.path.join(proj, 'odm_georeferencing'), exist_ok=True)
    with open(os.path.join(proj, 'odm_georeferencing', 'coords.txt'), 'w') as f: f.write('WGS84 UTM 51S\n538000 9935000\n')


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
    if '--rerun-all' in a:
        for s in STAGES:
            try: os.remove(os.path.join(proj, '.%s.done' % s))
            except OSError: pass
    stages = [s for s in STAGES if not (s == 'openmvs' and '--fast-orthophoto' in a)]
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
        if cfg.get('crash_at') == s:
            os._exit(139)
        # seperti ODM asli: DEM & ortofoto ditulis sebelum tahap laporan; report.pdf di tahap odm_report
        if s == 'odm_orthophoto': outputs(proj, a)
        if s == 'odm_report':
            os.makedirs(os.path.join(proj, 'odm_report'), exist_ok=True)
            with open(os.path.join(proj, 'odm_report', 'report.pdf'), 'wb') as f: f.write(b'%PDF-1.4\n%fake\n')
        open(done, 'w').close(); os.remove(running)
        log('INFO', 'Finished %s stage' % s)
    log('INFO', 'ODM app finished - %s' % time.ctime())
    return 0

if __name__ == '__main__':
    sys.exit(main())
