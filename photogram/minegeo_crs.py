# -*- coding: utf-8 -*-
# MineGeo — langkah sesudah ODM: proyeksi ulang hasil ke CRS keluaran (mis. DGN95 / TM-3) dan koreksi tinggi
# DSM / DTM / awan titik dengan geoid tanpa memproses ulang. Dijalankan dengan Python bawaan ODM (GDAL, numpy, PDAL).
# Argumen: berkas konfigurasi JSON (ditulis MineGeo, photogram.js postConfig):
# { outDir, target: { def, label, name } | null, vshift: { gtx, sign, lazConst } | null,
#   items: [ { kind: ortho|dsm|dtm|laz, src, dst } ], info }
import sys, os, json, math, time, subprocess, shutil, traceback

def log(m):
    print('[MineGeo] ' + m, flush=True)

def srs_from(s, osr):
    r = osr.SpatialReference()
    s = s.strip()
    if s.upper().startswith('EPSG:'):
        r.ImportFromEPSG(int(s[5:]))
    elif s.startswith('+'):
        r.ImportFromProj4(s)
    else:
        r.ImportFromWkt(s)
    try:
        r.SetAxisMappingStrategy(osr.OAMS_TRADITIONAL_GIS_ORDER)
    except Exception:
        pass
    return r

def read_gtx(path, np):
    b = open(path, 'rb').read()
    lat0, lon0, dlat, dlon = np.frombuffer(b[0:32], '>f8')
    rows, cols = np.frombuffer(b[32:40], '>i4')
    a = np.frombuffer(b[40:40 + int(rows) * int(cols) * 4], '>f4').astype('float64').reshape(int(rows), int(cols))
    a[np.abs(a + 88.8888) < 1e-3] = np.nan
    return float(lat0), float(lon0), float(dlat), float(dlon), a

def geoid_at(g, lat, lon, np):
    lat0, lon0, dlat, dlon, a = g
    r = (lat - lat0) / dlat
    c = (lon - lon0) / dlon
    R, C = a.shape
    i = np.clip(np.floor(r).astype(int), 0, R - 2)
    j = np.clip(np.floor(c).astype(int), 0, C - 2)
    u = np.clip(r - i, 0, 1)
    v = np.clip(c - j, 0, 1)
    n = (a[i, j] * (1 - u) * (1 - v) + a[i, j + 1] * (1 - u) * v + a[i + 1, j] * u * (1 - v) + a[i + 1, j + 1] * u * v)
    out = (r < -1e-6) | (r > R - 1 + 1e-6) | (c < -1e-6) | (c > C - 1 + 1e-6)
    n[out] = np.nan
    return n

def vshift(src, dst, vs, gdal, osr, np):
    # Z baru = Z + sign·N(lat, lon); N dihitung pada grid kasar (tiap 32 piksel) lalu diinterpolasi linear
    ds = gdal.Open(src)
    b = ds.GetRasterBand(1)
    nd = b.GetNoDataValue()
    z = b.ReadAsArray().astype('float64')
    gt = ds.GetGeoTransform()
    W, H = ds.RasterXSize, ds.RasterYSize
    s = srs_from(ds.GetProjection(), osr)
    ll = srs_from('EPSG:4326', osr)
    ct = osr.CoordinateTransformation(s, ll)
    step = 32
    cs = np.unique(np.r_[np.arange(0, W, step), W - 1])
    rs = np.unique(np.r_[np.arange(0, H, step), H - 1])
    pts = []
    for r in rs:
        for c in cs:
            pts.append((gt[0] + (c + 0.5) * gt[1] + (r + 0.5) * gt[2], gt[3] + (c + 0.5) * gt[4] + (r + 0.5) * gt[5]))
    tp = np.array(ct.TransformPoints(pts))
    g = read_gtx(vs['gtx'], np)
    nc = geoid_at(g, tp[:, 1], tp[:, 0], np).reshape(len(rs), len(cs))
    if np.isnan(nc).any():
        raise RuntimeError('area DEM di luar cakupan geoid')
    tmp = np.empty((len(rs), W))
    for k in range(len(rs)):
        tmp[k] = np.interp(np.arange(W), cs, nc[k])
    full = np.empty((H, W))
    for col in range(0, W, 1024):
        sl = slice(col, min(W, col + 1024))
        part = tmp[:, sl]
        ri = np.arange(H)
        idx = np.clip(np.searchsorted(rs, ri, side='right') - 1, 0, len(rs) - 2)
        t = np.clip((ri - rs[idx]) / np.maximum(rs[idx + 1] - rs[idx], 1), 0, 1)[:, None]
        full[:, sl] = part[idx] * (1 - t) + part[idx + 1] * t
    valid = np.isfinite(z)
    if nd is not None:
        valid &= np.abs(z - nd) > 1e-6
    z[valid] = z[valid] + vs['sign'] * full[valid]
    drv = gdal.GetDriverByName('GTiff')
    o = drv.Create(dst, W, H, 1, gdal.GDT_Float32, ['TILED=YES', 'COMPRESS=DEFLATE', 'BIGTIFF=IF_SAFER'])
    o.SetGeoTransform(gt)
    o.SetProjection(ds.GetProjection())
    ob = o.GetRasterBand(1)
    if nd is not None:
        ob.SetNoDataValue(nd)
    ob.WriteArray(z.astype('float32'))
    o.FlushCache()
    o = None
    ds = None
    return float(np.nanmean(full)), float(np.nanmin(full)), float(np.nanmax(full))

def overviews(path, gdal, dem):
    ds = gdal.Open(path, gdal.GA_Update)
    n = max(ds.RasterXSize, ds.RasterYSize)
    lv = []
    f = 2
    while n / f >= 256 and f <= 256:
        lv.append(f)
        f *= 2
    if lv:
        ds.BuildOverviews('AVERAGE' if not dem else 'NEAREST', lv)
    ds = None

def warp(src, dst, tgt, label, dem, gdal):
    ds = gdal.Open(src)
    last = ds.GetRasterBand(ds.RasterCount)
    alpha = ds.RasterCount > 1 and last.GetColorInterpretation() == gdal.GCI_AlphaBand
    ds = None
    opts = gdal.WarpOptions(dstSRS=tgt.ExportToWkt(), resampleAlg='bilinear', multithread=True, warpMemoryLimit=512,
                            srcAlpha=alpha, dstAlpha=alpha, creationOptions=['TILED=YES', 'COMPRESS=DEFLATE', 'BIGTIFF=IF_SAFER'])
    gdal.Warp(dst, src, options=opts)
    o = gdal.Open(dst, gdal.GA_Update)
    o.SetProjection(label.ExportToWkt())
    o = None

def laz(src, dst, cfg, out):
    exe = shutil.which('pdal')
    if not exe:
        raise RuntimeError('pdal tidak ditemukan')
    st = [src]
    vs = cfg.get('vshift')
    if vs and vs.get('lazConst') is not None:
        st.append({'type': 'filters.assign', 'value': 'Z = Z + %.4f' % (vs['sign'] * vs['lazConst'])})
    if cfg.get('target'):
        st.append({'type': 'filters.reprojection', 'out_srs': cfg['target']['def']})
    w = {'type': 'writers.las', 'filename': dst, 'scale_x': 0.001, 'scale_y': 0.001, 'scale_z': 0.001,
         'offset_x': 'auto', 'offset_y': 'auto', 'offset_z': 'auto'}
    if cfg.get('target'):
        w['a_srs'] = cfg['target'].get('label') or cfg['target']['def']
    st.append(w)
    pf = os.path.join(out, 'pipeline-laz.json')
    with open(pf, 'w', encoding='utf-8') as f:
        json.dump(st, f)
    r = subprocess.run([exe, 'pipeline', pf], stdout=subprocess.PIPE, stderr=subprocess.STDOUT)
    if r.returncode != 0:
        raise RuntimeError('pdal: ' + r.stdout.decode('utf-8', 'replace')[-400:])

def main():
    cfg = json.load(open(sys.argv[1], encoding='utf-8'))
    out = cfg['outDir']
    os.makedirs(out, exist_ok=True)
    info = dict(cfg.get('info') or {})
    info.update({'ok': False, 'items': [], 'errors': [], 'start': time.strftime('%Y-%m-%dT%H:%M:%S')})
    def save():
        tmp = os.path.join(out, 'info.tmp')
        with open(tmp, 'w', encoding='utf-8') as f:
            json.dump(info, f, ensure_ascii=False, indent=1)
        os.replace(tmp, os.path.join(out, 'info.json'))
    try:
        from osgeo import gdal, osr
        import numpy as np
        gdal.UseExceptions()
        osr.UseExceptions()
    except Exception as e:
        info['errors'].append('GDAL / numpy tidak tersedia: %s' % e)
        log('proyeksi ulang dilewati: GDAL / numpy tidak tersedia (%s)' % e)
        save()
        return 3
    tgt = label = None
    if cfg.get('target'):
        tgt = srs_from(cfg['target']['def'], osr)
        label = srs_from(cfg['target'].get('label') or cfg['target']['def'], osr)
    vs = cfg.get('vshift')
    for it in cfg['items']:
        src, dst, kind = it['src'], it['dst'], it['kind']
        if not os.path.isfile(src):
            continue
        t0 = time.time()
        try:
            dem = kind in ('dsm', 'dtm')
            if kind == 'laz':
                if not tgt and not (vs and vs.get('lazConst') is not None):
                    continue
                laz(src, dst + '.tmp.laz', cfg, out)
                os.replace(dst + '.tmp.laz', dst)
            else:
                cur = src
                if dem and vs:
                    cur = dst + '.v.tif'
                    m = vshift(src, cur, vs, gdal, osr, np)
                    it['nMean'], it['nMin'], it['nMax'] = m
                if tgt is not None:
                    warp(cur, dst + '.tmp.tif', tgt, label, dem, gdal)
                    if cur != src:
                        os.remove(cur)
                elif cur != src:
                    os.replace(cur, dst + '.tmp.tif')
                else:
                    continue
                overviews(dst + '.tmp.tif', gdal, dem)
                os.replace(dst + '.tmp.tif', dst)
            it['size'] = os.path.getsize(dst)
            it['sec'] = round(time.time() - t0, 1)
            info['items'].append(it)
            log('%s → %s (%.1f dtk)' % (kind, os.path.basename(dst), time.time() - t0))
        except Exception as e:
            info['errors'].append('%s: %s' % (kind, e))
            log('%s gagal: %s' % (kind, e))
            traceback.print_exc()
            for f in (dst + '.tmp.tif', dst + '.v.tif', dst + '.tmp.laz'):
                try:
                    os.remove(f)
                except Exception:
                    pass
    info['ok'] = not info['errors'] and len(info['items']) > 0
    info['end'] = time.strftime('%Y-%m-%dT%H:%M:%S')
    save()
    return 0 if info['ok'] else 2

if __name__ == '__main__':
    try:
        sys.exit(main())
    except Exception as e:
        traceback.print_exc()
        log('galat: %s' % e)
        sys.exit(1)
