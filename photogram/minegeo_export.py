# -*- coding: utf-8 -*-
# MineGeo — ekspor hasil ODM ke format lain dengan Python ODM (GDAL / PDAL / numpy).
# Dipanggil: python minegeo_export.py <config.json>. Hasil ringkas ditulis ke config["result"] (JSON).
# config: { result, ops: [{ kind, src, dst, fmt, op ('py' | 'side'), step, srs }] }
import json
import os
import shutil
import subprocess
import sys
import time
import traceback


def log(m):
    print('[MineGeo ekspor] ' + m, flush=True)


def srs_of(ds, osr, fallback):
    s = osr.SpatialReference()
    wkt = ds.GetProjection() if ds is not None else ''
    if wkt:
        s.ImportFromWkt(wkt)
        return s
    if fallback:
        s.SetFromUserInput(fallback)
        return s
    return None


def write_prj(path, srs):
    if srs is None:
        return
    e = srs.Clone()
    try:
        e.MorphToESRI()
    except Exception:
        pass
    with open(os.path.splitext(path)[0] + '.prj', 'w', encoding='ascii', errors='replace') as f:
        f.write(e.ExportToWkt())


def write_world(path, gt, ext):
    # world file: pusat piksel kiri atas (GeoTIFF: pojok piksel)
    a, b, c, d, e, f = gt[1], gt[4], gt[2], gt[5], gt[0] + gt[1] / 2 + gt[2] / 2, gt[3] + gt[4] / 2 + gt[5] / 2
    with open(os.path.splitext(path)[0] + ext, 'w', encoding='ascii') as w:
        w.write('\n'.join('%.10f' % v for v in (a, b, c, d, e, f)) + '\n')


def dem_source(src, step, gdal):
    # jarak titik DEM lebih jarang dari piksel → rata-rata (bukan titik terdekat) di memori
    ds = gdal.Open(src)
    gt = ds.GetGeoTransform()
    if step and step > abs(gt[1]) * 1.01:
        return gdal.Warp('', ds, format='MEM', xRes=step, yRes=step, resampleAlg='average', targetAlignedPixels=True,
                         srcNodata=ds.GetRasterBand(1).GetNoDataValue(), dstNodata=-9999)
    return ds


def dem_points(ds, dst, sep, header, np):
    b = ds.GetRasterBand(1)
    nd = b.GetNoDataValue()
    gt = ds.GetGeoTransform()
    w, h = ds.RasterXSize, ds.RasterYSize
    n = 0
    cols = np.arange(w)
    with open(dst, 'w', encoding='ascii', newline='\n') as f:
        if header:
            f.write('X,Y,Z\n')
        for r0 in range(0, h, 256):
            rows = min(256, h - r0)
            z = b.ReadAsArray(0, r0, w, rows).astype('float64')
            ok = np.isfinite(z) & (z > -9000)
            if nd is not None:
                ok &= z != nd
            if not ok.any():
                continue
            rr, cc = np.nonzero(ok)
            px = cols[cc] + 0.5
            py = rr + r0 + 0.5
            x = gt[0] + px * gt[1] + py * gt[2]
            y = gt[3] + px * gt[4] + py * gt[5]
            a = np.column_stack((x, y, z[rr, cc]))
            np.savetxt(f, a, fmt='%.3f', delimiter=sep)
            n += len(a)
    return n


def pdal_run(stages, tmpdir):
    exe = shutil.which('pdal')
    if not exe:
        raise RuntimeError('pdal tidak ditemukan')
    pf = os.path.join(tmpdir, 'pipeline-ekspor.json')
    with open(pf, 'w', encoding='utf-8') as f:
        json.dump(stages, f)
    r = subprocess.run([exe, 'pipeline', pf], stdout=subprocess.PIPE, stderr=subprocess.STDOUT)
    if r.returncode != 0:
        raise RuntimeError('pdal: ' + r.stdout.decode('utf-8', 'replace')[-400:])


def run_op(o, gdal, osr, np, tmpdir):
    src, dst, fmt, kind = o['src'], o['dst'], o['fmt'], o['kind']
    root, ext = os.path.splitext(dst)
    tmp = root + '.mgtmp' + ext          # ekstensi tetap (driver GDAL memilih format dari ekstensi, mis. KMZ)
    if o['op'] == 'side':
        ds = gdal.Open(src)
        write_world(dst, ds.GetGeoTransform(), '.tfw')
        write_prj(dst, srs_of(ds, osr, o.get('srs')))
        return {}
    if kind == 'ortho' and fmt == 'jpg':
        ds = gdal.Open(src)
        bands = [1, 2, 3] if ds.RasterCount >= 3 else [1]
        if max(ds.RasterXSize, ds.RasterYSize) > 65500:
            raise RuntimeError('ortofoto lebih dari 65.500 piksel — terlalu besar untuk JPEG, pakai GeoTIFF')
        gdal.Translate(tmp, ds, format='JPEG', bandList=bands, creationOptions=['QUALITY=92'])
        os.replace(tmp, dst)
        write_world(dst, ds.GetGeoTransform(), '.jgw')
        write_prj(dst, srs_of(ds, osr, o.get('srs')))
        return {}
    if kind == 'ortho' and fmt == 'kmz':
        ds = gdal.Open(src)
        # KMZ: proyeksi ke WGS 84 geografis dulu, lalu kisi tile Google Earth
        wgs = gdal.Warp('', ds, format='MEM', dstSRS='EPSG:4326', resampleAlg='bilinear')
        gdal.Translate(tmp, wgs, format='KMLSUPEROVERLAY', creationOptions=['FORMAT=AUTO'])
        os.replace(tmp, dst)
        return {}
    if kind in ('dsm', 'dtm'):
        ds = dem_source(src, o.get('step') or 0, gdal)
        if fmt == 'asc':
            gdal.Translate(dst, ds, format='AAIGrid', creationOptions=['DECIMAL_PRECISION=3', 'FORCE_CELLSIZE=YES'])
            write_prj(dst, srs_of(gdal.Open(src), osr, o.get('srs')))
            return {}
        n = dem_points(ds, tmp, ',' if fmt == 'csv' else ' ', fmt == 'csv', np)
        os.replace(tmp, dst)
        write_prj(dst, srs_of(gdal.Open(src), osr, o.get('srs')))
        return {'points': n}
    if kind == 'laz' and fmt == 'str':
        # string titik Surpac: ditipiskan per sel grid (minegeo_pc.py, folder yang sama), nomor string = kelas LAS
        sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
        import minegeo_pc as pc
        xyz, cls, rgb = pc.read_any(src, tmpdir, np)
        p, c, col = pc.thin(xyz, cls, rgb, float(o.get('step') or 0), o.get('agg') or 'min', o.get('cls') or 'all', np)
        pc.write_str(dst, p, c, os.path.splitext(os.path.basename(dst))[0], (o.get('cls') or 'all') == 'all')
        return {'points': int(p.shape[0])}
    if kind == 'laz':
        if fmt == 'las':
            w = {'type': 'writers.las', 'filename': tmp + '.las', 'compression': 'none', 'forward': 'all'}
        else:
            w = {'type': 'writers.text', 'filename': tmp + '.txt', 'format': 'csv', 'order': 'X:3,Y:3,Z:3,Red:0,Green:0,Blue:0',
                 'keep_unspecified': False, 'delimiter': ',' if fmt == 'csv' else ' ', 'write_header': fmt == 'csv', 'quote_header': False}
        pdal_run([src, w], tmpdir)
        os.replace(w['filename'], dst)
        if o.get('srs'):
            s = osr.SpatialReference()
            s.SetFromUserInput(o['srs'])
            write_prj(dst, s)
        return {}
    raise RuntimeError('format tidak dikenal: %s %s' % (kind, fmt))


def main():
    cfg = json.load(open(sys.argv[1], encoding='utf-8'))
    res = {'ok': False, 'done': [], 'errors': []}

    def save():
        with open(cfg['result'] + '.tmp', 'w', encoding='utf-8') as f:
            json.dump(res, f, ensure_ascii=False, indent=1)
        os.replace(cfg['result'] + '.tmp', cfg['result'])
    try:
        import numpy as np
    except Exception as e:
        res['errors'].append('GDAL / numpy tidak tersedia: %s' % e)
        save()
        return 3
    # GDAL dibutuhkan semua format kecuali awan titik → STR (cukup numpy; LAZ lewat pdal bila terkompresi)
    gdal = osr = None
    gerr = ''
    try:
        from osgeo import gdal, osr
        gdal.UseExceptions()
        osr.UseExceptions()
        gdal.SetConfigOption('GDAL_PAM_ENABLED', 'NO')   # tanpa berkas .aux.xml di folder tujuan
    except Exception as e:
        gdal = osr = None
        gerr = 'GDAL / numpy tidak tersedia: %s' % e
    tmpdir = os.path.dirname(os.path.abspath(sys.argv[1]))
    for o in cfg['ops']:
        t0 = time.time()
        try:
            if gdal is None and not (o['kind'] == 'laz' and o['fmt'] == 'str'):
                raise RuntimeError(gerr)
            extra = run_op(o, gdal, osr, np, tmpdir)
            res['done'].append(dict({'dst': o['dst'], 'kind': o['kind'], 'fmt': o['fmt'], 'op': o['op'], 'sec': round(time.time() - t0, 1)}, **extra))
            log('%s → %s (%.1f dtk)' % (o['kind'], os.path.basename(o['dst']), time.time() - t0))
        except Exception as e:
            res['errors'].append('%s: %s' % (os.path.basename(o['dst']), e))
            log('%s gagal: %s' % (o['kind'], e))
            traceback.print_exc()
            r0, e0 = os.path.splitext(o['dst'])
            for f in (r0 + '.mgtmp' + e0, r0 + '.mgtmp' + e0 + '.las', r0 + '.mgtmp' + e0 + '.txt'):
                try:
                    os.remove(f)
                except Exception:
                    pass
    res['ok'] = not res['errors']
    save()
    return 0 if res['ok'] else 2


if __name__ == '__main__':
    sys.exit(main())
