# -*- coding: utf-8 -*-
# MineGeo — versi potong hasil ODM (ortofoto, DSM, DTM, awan titik) menurut batas persegi / poligon, dengan Python bawaan ODM.
# Berkas asli ODM hanya DIBACA: hasil potongan ditulis sebagai berkas terpisah (folder minegeo-potong), jadi versi utuh dan
# versi potong sama-sama tersedia. Piksel tidak disampel ulang: kisi, resolusi dan nilainya persis sama dengan aslinya; di luar
# batas menjadi transparan / nodata dan bidang gambar dikecilkan ke kotak batas. Raster dikerjakan per baris petak (RAM kecil).
# Argumen: berkas konfigurasi JSON (ditulis MineGeo, photogram.js cropApply):
# { items: [{ kind: ortho|dsm|dtm|laz, src, dst }], shapes: [{ m: in|out, r: [[x, y], …] }], result, prog, tmpdir }
# Hasil: { ok, items: { kind: { w, h, fullW, fullH, area, … | n, total } }, errors: ['kind: pesan'] }
import sys, os, json, math, time, traceback

T0 = time.time()

def log(m):
    print('[MineGeo] ' + m, flush=True)

def write_json(path, o):
    with open(path + '.tmp', 'w', encoding='utf-8') as f:
        json.dump(o, f, ensure_ascii=False)
    os.replace(path + '.tmp', path)

def progress(cfg, pct, msg):
    if cfg.get('prog'):
        try:
            write_json(cfg['prog'], {'pct': int(pct), 'msg': msg})
        except Exception:
            pass

def remove(p):
    try:
        os.remove(p)
    except FileNotFoundError:
        pass

def move(a, b):
    # Windows: berkas yang sedang dibaca pratinjau / antivirus sebentar terkunci → dicoba lagi
    for k in range(40):
        try:
            os.replace(a, b)
            return
        except PermissionError:
            if k == 39:
                raise RuntimeError('berkas sedang dipakai program lain: ' + os.path.basename(b))
            time.sleep(0.5)

def ring_px(r, gt):
    # koordinat peta → kolom, baris (kisi ODM selalu utara ke atas)
    return [((x - gt[0]) / gt[1], (y - gt[3]) / gt[5]) for x, y in r]

def window(shapes, gt, W, H):
    inn = [ring_px(s['r'], gt) for s in shapes if s['m'] != 'out']
    if not inn:
        return 0, 0, W, H
    c = [p[0] for r in inn for p in r]
    w = [p[1] for r in inn for p in r]
    x0, x1 = max(0, math.floor(min(c) + 1e-6)), min(W, math.ceil(max(c) - 1e-6))
    y0, y1 = max(0, math.floor(min(w) + 1e-6)), min(H, math.ceil(max(w) - 1e-6))
    if x1 <= x0 or y1 <= y0:
        raise RuntimeError('batas potong tidak mengenai data')
    return x0, y0, x1, y1

class Mask:
    # 1 = disisakan. Batas "sisakan" digabung (union), lalu batas "buang" dikurangkan; aturan pusat piksel
    def __init__(self, shapes, gt, wkt, gdal, ogr, osr):
        self.gdal, self.gt, self.wkt = gdal, gt, wkt
        srs = osr.SpatialReference()
        if wkt:
            srs.ImportFromWkt(wkt)
        self.ds = ogr.GetDriverByName('Memory').CreateDataSource('batas')
        self.ly = {}
        for m in ('in', 'out'):
            L = [s['r'] for s in shapes if (s['m'] == 'out') == (m == 'out')]
            if not L:
                continue
            ly = self.ds.CreateLayer(m, srs, ogr.wkbPolygon)
            for r in L:
                ring = ogr.Geometry(ogr.wkbLinearRing)
                for x, y in list(r) + [r[0]]:
                    ring.AddPoint_2D(float(x), float(y))
                g = ogr.Geometry(ogr.wkbPolygon)
                g.AddGeometry(ring)
                f = ogr.Feature(ly.GetLayerDefn())
                f.SetGeometryDirectly(g)
                ly.CreateFeature(f)
            self.ly[m] = ly
    def rows(self, x0, y0, w, h):
        gt = self.gt
        d = self.gdal.GetDriverByName('MEM').Create('', w, h, 1, self.gdal.GDT_Byte)
        d.SetGeoTransform((gt[0] + x0 * gt[1], gt[1], 0, gt[3] + y0 * gt[5], 0, gt[5]))
        d.SetProjection(self.wkt)
        if 'in' in self.ly:
            self.gdal.RasterizeLayer(d, [1], self.ly['in'], burn_values=[1])
        else:
            d.GetRasterBand(1).Fill(1)
        if 'out' in self.ly:
            self.gdal.RasterizeLayer(d, [1], self.ly['out'], burn_values=[0])
        return d.GetRasterBand(1).ReadAsArray().astype(bool)

def crop(src, dst, shapes, step_cb, dem, gdal, ogr, osr, np):
    ds = gdal.Open(src)
    W, H, nb = ds.RasterXSize, ds.RasterYSize, ds.RasterCount
    gt, wkt = ds.GetGeoTransform(), ds.GetProjection()
    if gt[2] or gt[4]:
        raise RuntimeError('raster terputar — tidak bisa dipotong')
    b1, last = ds.GetRasterBand(1), ds.GetRasterBand(nb)
    dt = b1.DataType
    alpha = nb > 1 and last.GetColorInterpretation() == gdal.GCI_AlphaBand
    addA = not alpha and nb == 3 and dt == gdal.GDT_Byte   # RGB tanpa alfa → ditambah alfa
    nodata = b1.GetNoDataValue()
    if dem and nodata is None:
        nodata = -9999.0
    fill = 0 if (alpha or addA or nodata is None) else nodata
    x0, y0, x1, y1 = window(shapes, gt, W, H)
    w, h, no = x1 - x0, y1 - y0, nb + (1 if addA else 0)
    mask = Mask(shapes, gt, wkt, gdal, ogr, osr)
    comp = (ds.GetMetadataItem('COMPRESSION', 'IMAGE_STRUCTURE') or 'DEFLATE').upper()
    co = ['TILED=YES', 'BIGTIFF=IF_SAFER', 'NUM_THREADS=ALL_CPUS', 'COMPRESS=' + (comp if comp in ('DEFLATE', 'LZW') else 'DEFLATE')]
    if dt in (gdal.GDT_Byte, gdal.GDT_UInt16, gdal.GDT_Int16):
        co.append('PREDICTOR=2')
    if nb >= 3 and dt == gdal.GDT_Byte:
        co.append('PHOTOMETRIC=RGB')
    if alpha or addA:
        co.append('ALPHA=YES')
    out = gdal.GetDriverByName('GTiff').Create(dst, w, h, no, dt, co)
    out.SetGeoTransform((gt[0] + x0 * gt[1], gt[1], 0, gt[3] + y0 * gt[5], 0, gt[5]))
    out.SetProjection(wkt)
    md = ds.GetMetadata()
    if md:
        out.SetMetadata({k: v for k, v in md.items() if k != 'AREA_OR_POINT'})
    for b in range(1, nb + 1):
        o = out.GetRasterBand(b)
        o.SetColorInterpretation(ds.GetRasterBand(b).GetColorInterpretation())
        if ds.GetRasterBand(b).GetDescription():
            o.SetDescription(ds.GetRasterBand(b).GetDescription())
        if not (alpha or addA):
            o.SetNoDataValue(fill)
    if addA:
        out.GetRasterBand(nb + 1).SetColorInterpretation(gdal.GCI_AlphaBand)
    step = max(256, min(4096, int(64e6 / (w * nb * max(1, gdal.GetDataTypeSize(dt) // 8))) // 256 * 256))
    kept = 0
    for r in range(0, h, step):
        n = min(step, h - r)
        m = mask.rows(x0, y0 + r, w, n)
        a = ds.ReadAsArray(x0, y0 + r, w, n).reshape(nb, n, w)
        a[:, ~m] = fill
        if alpha:
            kept += int(np.count_nonzero(a[-1]))
        elif addA:
            kept += int(m.sum())
        else:
            kept += int(np.count_nonzero(m & (a[0] != fill)))
        for b in range(nb):
            out.GetRasterBand(b + 1).WriteArray(a[b], 0, r)
        if addA:
            out.GetRasterBand(nb + 1).WriteArray((m * 255).astype('uint8'), 0, r)
        step_cb((r + n) / h)
    if kept == 0:
        raise RuntimeError('batas potong tidak menyisakan data sama sekali')
    if b1.GetOverviewCount():
        out.FlushCache()
        lv = [2 ** (k + 1) for k in range(b1.GetOverviewCount()) if max(w, h) / 2 ** (k + 1) >= 64]
        if lv:
            out.BuildOverviews('NEAREST' if dem else 'AVERAGE', lv)
    out = None
    return {'w': w, 'h': h, 'fullW': W, 'fullH': H, 'x0': x0, 'y0': y0, 'kept': kept, 'area': kept * abs(gt[1] * gt[5])}

def in_ring(x, y, r, np):
    # aturan genap-ganjil, sama dengan odmcore.js cropKeeps
    m = np.zeros(x.shape[0], dtype=bool)
    n = len(r)
    for i in range(n):
        (xi, yi), (xj, yj) = r[i], r[i - 1]
        if yi == yj:
            continue
        k = np.nonzero((yi > y) != (yj > y))[0]
        if k.size:
            m[k] ^= x[k] < (xj - xi) * (y[k] - yi) / (yj - yi) + xi
    return m

def keep_xy(xyz, shapes, np):
    n = xyz.shape[0]
    keep = np.zeros(n, dtype=bool)
    inn, out = [s['r'] for s in shapes if s['m'] != 'out'], [s['r'] for s in shapes if s['m'] == 'out']
    for a in range(0, n, 1 << 20):
        x, y = xyz[a:a + (1 << 20), 0], xyz[a:a + (1 << 20), 1]
        m = np.zeros(x.shape[0], dtype=bool) if inn else np.ones(x.shape[0], dtype=bool)
        for r in inn:
            m |= in_ring(x, y, r, np)
        for r in out:
            m &= ~in_ring(x, y, r, np)
        keep[a:a + (1 << 20)] = m
    return keep

def crop_laz(src, dst, shapes, step_cb, cfg, np):
    import minegeo_pc as P
    las, tmp = P.as_las(src, cfg['tmpdir'], 'potong')
    out = os.path.join(cfg['tmpdir'], 'mg-potong-hasil-%d.las' % os.getpid())
    try:
        step_cb(0.4)
        h, raw, xyz, cls, rgb, ret = P.las_read(las, np)
        keep = keep_xy(xyz, shapes, np)
        n, total = int(keep.sum()), int(h['n'])
        del raw, xyz, cls, rgb, ret
        if n == 0:
            raise RuntimeError('batas potong tidak menyisakan data sama sekali')
        P.las_write_subset(las, out, keep, np)
        step_cb(0.7)
        if P.las_header(src)['compressed']:
            P.pdal_translate(out, dst)
        else:
            os.replace(out, dst)
        if P.las_header(dst)['n'] != n:
            raise RuntimeError('jumlah titik hasil tidak sesuai (%d ≠ %d)' % (P.las_header(dst)['n'], n))
        return {'n': n, 'total': total}
    finally:
        for f in ([las] if tmp else []) + [out]:
            try:
                os.remove(f)
            except OSError:
                pass

def main(cfg):
    from osgeo import gdal, ogr, osr
    import numpy as np
    gdal.UseExceptions()
    ogr.UseExceptions()
    osr.UseExceptions()
    gdal.SetCacheMax(256 * 1024 * 1024)
    items = [i for i in cfg['items'] if os.path.isfile(i['src'])]
    size = [max(1, os.path.getsize(i['src'])) for i in items]
    res, errors, done = {}, [], 0
    for it, sz in zip(items, size):
        k, dst, t = it['kind'], it['dst'], time.time()
        cb = lambda f, a=done, b=sz: progress(cfg, 2 + 96 * (a + b * f) / sum(size), k)
        cb(0)
        tmp = dst + ('.potong.laz' if k == 'laz' else '.potong.tif')
        try:
            os.makedirs(os.path.dirname(dst), exist_ok=True)
            remove(tmp)
            r = crop_laz(it['src'], tmp, cfg['shapes'], cb, cfg, np) if k == 'laz' else crop(it['src'], tmp, cfg['shapes'], cb, k != 'ortho', gdal, ogr, osr, np)
            move(tmp, dst)
            remove(dst + '.aux.xml')
            r['size'] = os.path.getsize(dst)
            res[k] = r
            log('%s dipotong: %s (%.1f dtk)' % (k, '%d dari %d titik' % (r['n'], r['total']) if k == 'laz' else '%d×%d → %d×%d piksel' % (r['fullW'], r['fullH'], r['w'], r['h']), time.time() - t))
        except Exception as e:
            traceback.print_exc()
            errors.append('%s: %s' % (k, e))
            log('%s gagal dipotong: %s' % (k, e))
            for f in (tmp, dst):
                try:
                    remove(f)
                except OSError:
                    pass
        done += sz
    if not res and not errors:
        errors.append('hasil ODM tidak ditemukan')
    return {'items': res, 'errors': errors, 'ok': bool(res)}

if __name__ == '__main__':
    cfg = json.load(open(sys.argv[1], encoding='utf-8'))
    try:
        out = main(cfg)
    except Exception as e:
        traceback.print_exc()
        out = {'ok': False, 'errors': [str(e)]}
        log('pemotongan gagal: %s' % e)
    out['sec'] = round(time.time() - T0, 1)
    write_json(cfg['result'], out)
    sys.exit(0 if out['ok'] else 2)
