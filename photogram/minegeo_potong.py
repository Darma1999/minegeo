# -*- coding: utf-8 -*-
# MineGeo — potong ortofoto ODM (persegi / poligon) dengan Python bawaan ODM (GDAL, numpy).
# Piksel tidak disampel ulang: kisi, resolusi dan warna persis sama dengan aslinya; di luar batas menjadi transparan
# dan bidang gambar dikecilkan ke kotak batas. Dikerjakan per baris petak supaya RAM tetap kecil untuk ortofoto besar.
# Ortofoto utuh disimpan sekali sebagai cadangan; potongan selalu dibuat dari cadangan itu, jadi batas bisa diperluas lagi.
# Argumen: berkas konfigurasi JSON (ditulis MineGeo, photogram.js cropApply):
# { mode: crop|restore, ortho, backup, useBackup, info, shapes: [{ m: in|out, r: [[x, y], …] }], sig,
#   post: { dst, def, label } | null, result, prog }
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
        raise RuntimeError('batas potong tidak mengenai ortofoto')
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

def crop(src, dst, shapes, cfg, gdal, ogr, osr, np):
    ds = gdal.Open(src)
    W, H, nb = ds.RasterXSize, ds.RasterYSize, ds.RasterCount
    gt, wkt = ds.GetGeoTransform(), ds.GetProjection()
    if gt[2] or gt[4]:
        raise RuntimeError('ortofoto terputar — tidak bisa dipotong')
    b1, last = ds.GetRasterBand(1), ds.GetRasterBand(nb)
    dt = b1.DataType
    alpha = nb > 1 and last.GetColorInterpretation() == gdal.GCI_AlphaBand
    addA = not alpha and nb == 3 and dt == gdal.GDT_Byte   # RGB tanpa alfa → ditambah alfa
    nodata = b1.GetNoDataValue()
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
        progress(cfg, 5 + 75 * (r + n) / h, 'potong')
    if kept == 0:
        raise RuntimeError('batas potong tidak menyisakan ortofoto sama sekali')
    if b1.GetOverviewCount():
        out.FlushCache()
        lv = [2 ** (k + 1) for k in range(b1.GetOverviewCount()) if max(w, h) / 2 ** (k + 1) >= 64]
        if lv:
            out.BuildOverviews('AVERAGE', lv)
    out = None
    return {'w': w, 'h': h, 'fullW': W, 'fullH': H, 'x0': x0, 'y0': y0, 'kept': kept, 'area': kept * abs(gt[1] * gt[5])}

def main(cfg):
    from osgeo import gdal, ogr, osr
    import numpy as np
    gdal.UseExceptions()
    ogr.UseExceptions()
    osr.UseExceptions()
    gdal.SetCacheMax(256 * 1024 * 1024)
    ortho, bak, post = cfg['ortho'], cfg['backup'], cfg.get('post')
    restore = cfg['mode'] == 'restore'
    src = bak if cfg.get('useBackup') else ortho
    if not os.path.isfile(src):
        raise RuntimeError('ortofoto tidak ditemukan')
    tmp, ptmp, res = ortho + '.potong.tif', post and post['dst'] + '.potong.tif', {}
    try:
        for f in (tmp, ptmp):
            if f:
                remove(f)
        if not restore:
            progress(cfg, 3, 'potong')
            res = crop(src, tmp, cfg['shapes'], cfg, gdal, ogr, osr, np)
        if post:
            # hasil di CRS keluaran (minegeo-crs) ikut diperbarui dari ortofoto yang sama
            import minegeo_crs as C
            progress(cfg, 82, 'crs')
            tgt = C.srs_from(post['def'], osr)
            label = C.srs_from(post.get('label') or post['def'], osr)
            C.warp(src if restore else tmp, ptmp, tgt, label, False, gdal)
            C.overviews(ptmp, gdal, False)
        progress(cfg, 96, 'simpan')
        if restore:
            move(bak, ortho)
            remove(cfg['info'])
        else:
            size = os.path.getsize(tmp)
            # keterangan ditulis SEBELUM berkas ditukar: bila komputer mati di tengah, cadangan utuh tetap dikenali
            sizes = [size] + ([os.path.getsize(ortho)] if cfg.get('useBackup') and os.path.isfile(ortho) else [])
            write_json(cfg['info'], dict(res, sizes=sizes, sig=cfg['sig'], shapes=cfg['shapes'], at=time.strftime('%Y-%m-%dT%H:%M:%S')))
            if not cfg.get('useBackup'):
                move(ortho, bak)
            try:
                move(tmp, ortho)
            except Exception:
                if not cfg.get('useBackup'):
                    move(bak, ortho)
                raise
        for f in (ortho + '.aux.xml', ortho + '.ovr', ortho + '.msk'):
            remove(f)
        if post:
            move(ptmp, post['dst'])
            remove(post['dst'] + '.aux.xml')
    finally:
        for f in (tmp, ptmp):
            if f:
                try:
                    remove(f)
                except Exception:
                    pass
    return res

if __name__ == '__main__':
    cfg = json.load(open(sys.argv[1], encoding='utf-8'))
    out = {'ok': False, 'errors': []}
    try:
        out.update(main(cfg))
        out['ok'] = True
        log('ortofoto %s (%.1f dtk)' % ('utuh dikembalikan' if cfg['mode'] == 'restore' else 'dipotong: %d×%d → %d×%d piksel' % (out['fullW'], out['fullH'], out['w'], out['h']), time.time() - T0))
    except Exception as e:
        traceback.print_exc()
        out['errors'].append(str(e))
        log('potong ortofoto gagal: %s' % e)
    out['sec'] = round(time.time() - T0, 1)
    write_json(cfg['result'], out)
    sys.exit(0 if out['ok'] else 2)
