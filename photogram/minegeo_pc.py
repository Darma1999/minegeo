# -*- coding: utf-8 -*-
# MineGeo — awan titik hasil ODM dengan Python ODM (numpy + pdal bawaan ODM, tanpa pustaka lain):
#   edit   : hapus titik (seleksi persegi / laso di layar, seperti Metashape) dari LAZ ODM; asli disimpan sebagai cadangan
#   points : titik ditipiskan per sel grid (terendah / tertinggi / rata-rata / terdekat pusat) → biner untuk jendela utama
#   str    : sama, ditulis sebagai string titik Surpac (.str)
# Dipanggil: python minegeo_pc.py <config.json>. Hasil ringkas ditulis ke config["result"] (JSON).
# Rumus seleksi = photogram/odmcore.js pcShapeIn / pcSelMask / pcDelMask; koordinat ENU = src/js/io.js utmToLatLon +
# odmcore.llaToEnu (tinggi 0) + Z, sama dengan tampilan Model 3D.
import json
import os
import shutil
import struct
import subprocess
import sys
import time
import traceback


def log(m):
    print('[MineGeo awan titik] ' + m, flush=True)


# ---------------- LAS (tanpa kompresi) ----------------
RGB_OFF = {2: 20, 3: 28, 5: 28, 7: 30, 8: 30, 10: 30}


def las_header(path):
    with open(path, 'rb') as f:
        h = f.read(375)
    if h[:4] != b'LASF':
        raise RuntimeError('bukan berkas LAS / LAZ: %s' % path)
    minor = h[25]
    hsize, off, nvlr = struct.unpack_from('<HIL', h, 94)
    fmt_raw, rlen, n_leg = struct.unpack_from('<BHI', h, 104)
    sc = struct.unpack_from('<3d', h, 131)
    of = struct.unpack_from('<3d', h, 155)
    n = n_leg
    evlr = 0
    if minor >= 4 and hsize >= 375:
        evlr = struct.unpack_from('<Q', h, 235)[0]
        n64 = struct.unpack_from('<Q', h, 247)[0]
        if n64:
            n = n64
    return {'minor': minor, 'hsize': hsize, 'off': off, 'fmt': fmt_raw & 0x3f, 'compressed': bool(fmt_raw & 0xc0),
            'rlen': rlen, 'n': n, 'n_leg': n_leg, 'scale': sc, 'offset': of, 'evlr': evlr}


def las_read(path, np):
    h = las_header(path)
    if h['compressed']:
        raise RuntimeError('LAS terkompresi')
    raw = np.memmap(path, dtype=np.uint8, mode='r', offset=h['off'], shape=(h['n'], h['rlen']))
    ints = raw[:, 0:12].copy().view('<i4').reshape(-1, 3)
    xyz = np.empty((h['n'], 3), dtype=np.float64)
    for k in range(3):
        xyz[:, k] = ints[:, k] * h['scale'][k] + h['offset'][k]
    fmt = h['fmt']
    cls = (raw[:, 15] & 31) if fmt < 6 else raw[:, 16].copy()
    rgb = None
    if fmt in RGB_OFF:
        o = RGB_OFF[fmt]
        c16 = raw[:, o:o + 6].copy().view('<u2').reshape(-1, 3)
        rgb = (c16 >> 8).astype(np.uint8) if int(c16.max(initial=0)) > 255 else c16.astype(np.uint8)
    ret = (raw[:, 14] & 7) if fmt < 6 else (raw[:, 14] & 15)
    return h, raw, xyz, np.asarray(cls, dtype=np.uint8), rgb, np.asarray(ret, dtype=np.uint8)


def las_write_subset(src, dst, keep, np):
    # salin header + VLR apa adanya, rekaman titik yang dipertahankan, EVLR (LAS 1.4); jumlah & batas diperbarui
    h, raw, xyz, cls, rgb, ret = las_read(src, np)
    with open(src, 'rb') as f:
        head = bytearray(f.read(h['off']))
        tail = b''
        if h['evlr']:
            f.seek(h['evlr'])
            tail = f.read()
    idx = np.nonzero(keep)[0]
    n = int(idx.size)
    if n:
        mx, mn = xyz[idx].max(axis=0), xyz[idx].min(axis=0)
    else:
        mx = mn = np.zeros(3)
    struct.pack_into('<6d', head, 179, mx[0], mn[0], mx[1], mn[1], mx[2], mn[2])
    byr = np.bincount(ret[idx], minlength=16)[1:16] if n else np.zeros(15, dtype=np.int64)
    if h['n_leg'] or h['fmt'] < 6:
        struct.pack_into('<I', head, 107, n if n < 2 ** 32 else 0)
        struct.pack_into('<5I', head, 111, *[int(v) if n < 2 ** 32 else 0 for v in byr[:5]])
    if h['minor'] >= 4 and h['hsize'] >= 375:
        struct.pack_into('<Q', head, 247, n)
        struct.pack_into('<15Q', head, 255, *[int(v) for v in byr])
        if h['evlr']:
            struct.pack_into('<Q', head, 235, h['off'] + n * h['rlen'])
    with open(dst, 'wb') as f:
        f.write(head)
        CH = 1 << 20
        for a in range(0, n, CH):
            f.write(np.ascontiguousarray(raw[idx[a:a + CH]]).tobytes())
        f.write(tail)
    return n


# ---------------- pdal (LAZ ⇄ LAS) ----------------
def pdal_translate(src, dst):
    exe = shutil.which('pdal')
    if not exe:
        raise RuntimeError('pdal tidak ditemukan (komponen ODM)')
    args = [exe, 'translate', '-i', src, '-o', dst, '--writers.las.forward=all']
    if dst.lower().endswith('.laz'):
        args.append('--writers.las.compression=true')
    r = subprocess.run(args, stdout=subprocess.PIPE, stderr=subprocess.STDOUT)
    if r.returncode != 0:
        raise RuntimeError('pdal: ' + r.stdout.decode('utf-8', 'replace')[-400:])


def as_las(src, tmpdir, tag):
    # LAZ → LAS sementara (pdal); LAS tanpa kompresi dipakai langsung
    if not las_header(src)['compressed']:
        return src, False
    t = os.path.join(tmpdir, 'mg-%s-%d.las' % (tag, os.getpid()))
    pdal_translate(src, t)
    return t, True


# ---------------- geodesi (sama dengan io.js / odmcore.js) ----------------
WA, WF = 6378137.0, 1 / 298.257223563
WE2 = WF * (2 - WF)


def utm_to_ll(x, y, zone, south, np):
    a, f, k0 = WA, WF, 0.9996
    e2 = f * (2 - f)
    ep2 = e2 / (1 - e2)
    e1 = (1 - np.sqrt(1 - e2)) / (1 + np.sqrt(1 - e2))
    X = x - 500000.0
    Y = y - 10000000.0 if south else y
    M = Y / k0
    mu = M / (a * (1 - e2 / 4 - 3 * e2 * e2 / 64 - 5 * e2 ** 3 / 256))
    p1 = (mu + (3 * e1 / 2 - 27 * e1 ** 3 / 32) * np.sin(2 * mu) + (21 * e1 * e1 / 16 - 55 * e1 ** 4 / 32) * np.sin(4 * mu)
          + (151 * e1 ** 3 / 96) * np.sin(6 * mu) + (1097 * e1 ** 4 / 512) * np.sin(8 * mu))
    sp = np.sin(p1)
    N1 = a / np.sqrt(1 - e2 * sp ** 2)
    T1 = np.tan(p1) ** 2
    C1 = ep2 * np.cos(p1) ** 2
    R1 = a * (1 - e2) / np.power(1 - e2 * sp ** 2, 1.5)
    D = X / (N1 * k0)
    lat = p1 - (N1 * np.tan(p1) / R1) * (D * D / 2 - (5 + 3 * T1 + 10 * C1 - 4 * C1 * C1 - 9 * ep2) * D ** 4 / 24
                                         + (61 + 90 * T1 + 298 * C1 + 45 * T1 * T1 - 252 * ep2 - 3 * C1 * C1) * D ** 6 / 720)
    lon0 = ((zone - 1) * 6 - 180 + 3) * np.pi / 180
    lon = lon0 + (D - (1 + 2 * T1 + C1) * D ** 3 / 6 + (5 - 2 * C1 + 28 * T1 - 3 * C1 * C1 + 8 * ep2 + 24 * T1 * T1) * D ** 5 / 120) / np.cos(p1)
    return lat, lon   # radian


def lla_to_ecef(lat, lon, alt, np):
    N = WA / np.sqrt(1 - WE2 * np.sin(lat) ** 2)
    return ((N + alt) * np.cos(lat) * np.cos(lon), (N + alt) * np.cos(lat) * np.sin(lon), (N * (1 - WE2) + alt) * np.sin(lat))


def utm_to_enu(xyz, zone, south, ref, np):
    lat, lon = utm_to_ll(xyz[:, 0], xyz[:, 1], zone, south, np)
    q = lla_to_ecef(lat, lon, 0.0, np)
    rl, rn = np.radians(ref['lat']), np.radians(ref['lon'])
    o = lla_to_ecef(rl, rn, ref.get('alt', 0.0), np)
    d = [q[k] - o[k] for k in range(3)]
    sp, cp, sl, cl = np.sin(rl), np.cos(rl), np.sin(rn), np.cos(rn)
    out = np.empty_like(xyz)
    out[:, 0] = -sl * d[0] + cl * d[1]
    out[:, 1] = -sp * cl * d[0] - sp * sl * d[1] + cp * d[2]
    out[:, 2] = cp * cl * d[0] + cp * sl * d[1] + sp * d[2] + xyz[:, 2]
    return out


# ---------------- seleksi (sama dengan odmcore.pcShapeIn / pcSelMask / pcDelMask) ----------------
def shape_in(P, sh, np):
    m, q = sh.get('m'), sh.get('poly') or []
    n = P.shape[0]
    if len(q) < 3 or not m or len(m) != 16:
        return np.zeros(n, dtype=bool)
    x, y, z = P[:, 0], P[:, 1], P[:, 2]
    w = m[3] * x + m[7] * y + m[11] * z + m[15]
    front = w > 1e-12
    ws = np.where(front, w, 1.0)
    u = (m[0] * x + m[4] * y + m[8] * z + m[12]) / ws
    v = (m[1] * x + m[5] * y + m[9] * z + m[13]) / ws
    qx = [p[0] for p in q]
    qy = [p[1] for p in q]
    cand = front & (u >= min(qx)) & (u <= max(qx)) & (v >= min(qy)) & (v <= max(qy))
    ii = np.nonzero(cand)[0]
    uu, vv = u[ii], v[ii]
    c = np.zeros(ii.size, dtype=bool)
    k = len(q)
    b = k - 1
    for a in range(k):
        ya, yb, xa, xb = qy[a], qy[b], qx[a], qx[b]
        if ya != yb:
            hit = ((ya > vv) != (yb > vv)) & (uu < (xb - xa) * (vv - ya) / (yb - ya) + xa)
            c ^= hit
        b = a
    out = np.zeros(n, dtype=bool)
    out[ii] = c
    return out


def sel_mask(P, shapes, np):
    sel = np.zeros(P.shape[0], dtype=bool)
    for sh in shapes or []:
        t = shape_in(P, sh, np)
        if sh.get('mode') == 'sub':
            sel &= ~t
        else:
            sel |= t
    return sel


def del_mask(P, ops, np):
    d = np.zeros(P.shape[0], dtype=bool)
    for op in ops or []:
        s = sel_mask(P, op.get('sh'), np)
        d |= ~s if op.get('t') == 'crop' else s
    return d


# ---------------- penipisan titik ----------------
def thin(xyz, cls, rgb, step, agg, which, np):
    k = np.ones(xyz.shape[0], dtype=bool)
    if which == 'ground':
        k = cls == 2
    elif which == 'nonground':
        k = cls != 2
    idx = np.nonzero(k)[0]
    if step and step > 0 and idx.size:
        P = xyz[idx]
        x0, y0 = np.floor(P[:, 0].min() / step) * step, np.floor(P[:, 1].min() / step) * step
        ix = np.floor((P[:, 0] - x0) / step).astype(np.int64)
        iy = np.floor((P[:, 1] - y0) / step).astype(np.int64)
        key = iy * (int(ix.max()) + 1) + ix
        if agg == 'mean':
            u, inv = np.unique(key, return_inverse=True)
            cnt = np.bincount(inv)
            out = np.empty((u.size, 3))
            for c in range(3):
                out[:, c] = np.bincount(inv, weights=P[:, c]) / cnt
            # kelas & warna dari titik terdekat ke rata-rata di tiap sel
            d = ((P - out[inv]) ** 2).sum(axis=1)
            o = np.lexsort((d, inv))
            first = o[np.r_[True, inv[o][1:] != inv[o][:-1]]]
            pick = idx[first]
            return out, cls[pick], (rgb[pick] if rgb is not None else None)
        if agg == 'center':
            cx, cy = x0 + (ix + 0.5) * step, y0 + (iy + 0.5) * step
            sk = (P[:, 0] - cx) ** 2 + (P[:, 1] - cy) ** 2
        elif agg == 'max':
            sk = -P[:, 2]
        else:
            sk = P[:, 2]
        o = np.lexsort((sk, key))
        ko = key[o]
        first = o[np.r_[True, ko[1:] != ko[:-1]]]
        idx = idx[first]
    return xyz[idx], cls[idx], (rgb[idx] if rgb is not None else None)


def read_any(src, tmpdir, np):
    las, tmp = as_las(src, tmpdir, 'baca')
    try:
        h, raw, xyz, cls, rgb, ret = las_read(las, np)
        xyz, cls = xyz.copy(), cls.copy()
        rgb = rgb.copy() if rgb is not None else None
        del raw
    finally:
        if tmp:
            try:
                os.remove(las)
            except Exception:
                pass
    return xyz, cls, rgb


def write_str(dst, xyz, cls, title, by_class):
    d = time.localtime()
    mon = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][d.tm_mon - 1]
    tmp = dst + '.mgtmp'
    import numpy as np
    sn = np.clip(cls.astype(np.int64), 1, 32000) if by_class else np.ones(xyz.shape[0], dtype=np.int64)
    order = np.argsort(sn, kind='stable')
    with open(tmp, 'w', encoding='ascii', errors='replace', newline='') as f:
        f.write('%s,%02d-%s-%02d,,MineGeo awan titik\r\n' % (title.replace(',', ' '), d.tm_mday, mon, d.tm_year % 100))
        f.write('0,           0.000,           0.000,           0.000,           0.000,           0.000,           0.000\r\n')
        CH = 200000
        for a in range(0, order.size, CH):
            o = order[a:a + CH]
            f.write(''.join('%d, %.3f, %.3f, %.3f\r\n0, 0.000, 0.000, 0.000,\r\n' % (s, y, x, z)
                            for s, x, y, z in zip(sn[o].tolist(), xyz[o, 0].tolist(), xyz[o, 1].tolist(), xyz[o, 2].tolist())))
        f.write('0, 0.000, 0.000, 0.000, END\r\n')
    os.replace(tmp, dst)


# ---------------- perintah ----------------
def do_edit(cfg, np, tmpdir):
    laz, bak = cfg['laz'], cfg['backup']
    if not os.path.isfile(bak):
        t = bak + '.mgtmp'
        shutil.copyfile(laz, t)
        os.replace(t, bak)
        log('cadangan awan titik asli: ' + os.path.basename(bak))
    ops = cfg.get('ops') or []
    if not ops:
        t = laz + '.mgtmp'
        shutil.copyfile(bak, t)
        os.replace(t, laz)
        h = las_header(laz)
        return {'total': h['n'], 'deleted': 0, 'kept': h['n'], 'restored': True}
    las, tmp = as_las(bak, tmpdir, 'asli')
    out_las = os.path.join(tmpdir, 'mg-edit-%d.las' % os.getpid())
    try:
        h, raw, xyz, cls, rgb, ret = las_read(las, np)
        del raw
        enu = utm_to_enu(xyz, int(cfg['zone']), bool(cfg.get('south')), cfg['ref'], np)
        dm = del_mask(enu, ops, np)
        total, ndel = int(xyz.shape[0]), int(dm.sum())
        if ndel >= total:
            raise RuntimeError('semua titik terhapus — seleksi tidak diterapkan')
        las_write_subset(las, out_las, ~dm, np)
        t = laz + '.mgtmp' + os.path.splitext(laz)[1]
        if h['compressed'] or las_header(bak)['compressed']:
            pdal_translate(out_las, t)
            if not las_header(t)['compressed']:
                raise RuntimeError('pdal tidak menulis LAZ terkompresi')
        else:
            shutil.copyfile(out_las, t)
        if las_header(t)['n'] != total - ndel:
            raise RuntimeError('jumlah titik hasil tidak sesuai (%d ≠ %d)' % (las_header(t)['n'], total - ndel))
        os.replace(t, laz)
        return {'total': total, 'deleted': ndel, 'kept': total - ndel}
    finally:
        for f in ([las] if tmp else []) + [out_las]:
            try:
                os.remove(f)
            except Exception:
                pass


def do_points(cfg, np, tmpdir):
    xyz, cls, rgb = read_any(cfg['src'], tmpdir, np)
    total = int(xyz.shape[0])
    p, c, col = thin(xyz, cls, rgb, float(cfg.get('step') or 0), cfg.get('agg') or 'min', cfg.get('cls') or 'all', np)
    n = int(p.shape[0])
    mx = int(cfg.get('max') or 0)
    if mx and n > mx:
        return {'total': total, 'n': n, 'tooMany': True}
    if cfg['mode'] == 'str':
        write_str(cfg['dst'], p, c, cfg.get('title') or 'MineGeo', bool(cfg.get('byClass')))
        return {'total': total, 'n': n}
    with open(cfg['out'] + '.mgtmp', 'wb') as f:
        f.write(np.ascontiguousarray(p, dtype='<f8').tobytes())
        f.write(np.ascontiguousarray(c, dtype=np.uint8).tobytes())
        if col is not None:
            f.write(np.ascontiguousarray(col, dtype=np.uint8).tobytes())
    os.replace(cfg['out'] + '.mgtmp', cfg['out'])
    cnt = np.bincount(c, minlength=32)
    return {'total': total, 'n': n, 'rgb': col is not None, 'classes': {str(i): int(v) for i, v in enumerate(cnt) if v}}


def main():
    cfg = json.load(open(sys.argv[1], encoding='utf-8'))
    res = {'ok': False, 'errors': []}

    def save():
        with open(cfg['result'] + '.tmp', 'w', encoding='utf-8') as f:
            json.dump(res, f, ensure_ascii=False, indent=1)
        os.replace(cfg['result'] + '.tmp', cfg['result'])
    try:
        import numpy as np
    except Exception as e:
        res['errors'].append('numpy tidak tersedia: %s' % e)
        save()
        return 3
    tmpdir = cfg.get('tmpdir') or os.path.dirname(os.path.abspath(sys.argv[1]))
    t0 = time.time()
    try:
        r = do_edit(cfg, np, tmpdir) if cfg['mode'] == 'edit' else do_points(cfg, np, tmpdir)
        res.update(r)
        res['ok'] = True
        log('%s selesai (%.1f dtk): %s' % (cfg['mode'], time.time() - t0, json.dumps(r)))
    except Exception as e:
        res['errors'].append(str(e))
        log('%s gagal: %s' % (cfg['mode'], e))
        traceback.print_exc()
    res['sec'] = round(time.time() - t0, 2)
    save()
    return 0 if res['ok'] else 2


if __name__ == '__main__':
    sys.exit(main())
