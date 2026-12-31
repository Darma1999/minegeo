# MineGeo - pembuat ortofoto hemat RAM, pengganti program odm_orthophoto (ODM 3.6.2) bila RAM tidak cukup.
# Argumen SAMA dengan odm_orthophoto dan rumusnya sama (raster segitiga dari atas, z-buffer, interpolasi bilinear,
# inpainting tepi), jadi hasil & resolusinya sama. Bedanya: odm_orthophoto memuat SEMUA berkas tekstur (± 200 MB per
# lembar) + seluruh kanvas ke RAM sekaligus; di sini satu tekstur pada satu waktu dan kanvas berada di berkas pada disk.
# RAM kira-kira 1-2 GB berapa pun luas areanya — lebih lambat, tetapi tidak gagal.
import os, sys, math, shutil, time
from concurrent.futures import ThreadPoolExecutor
import numpy as np

PX_BATCH = 1_500_000      # piksel per kelompok
BLK = 1024                # blok inpainting (sama dengan odm_orthophoto)


def say(m):
    print('[MineGeo] ' + m, flush=True)


def parse_args(av):
    o = {'in': [], 'out': '', 'corner': '', 'res': 1.0, 'bands': '', 'depth': -1, 'inpaint': 0.0, 'srs': '', 'e': 0.0, 'n': 0.0, 'co': [], 'log': ''}
    one = {'-outputFile': 'out', '-outputCornerFile': 'corner', '-bands': 'bands', '-a_srs': 'srs', '-logFile': 'log'}
    fl = {'-resolution': 'res', '-inpaintThreshold': 'inpaint', '-utm_east_offset': 'e', '-utm_north_offset': 'n'}
    i = 0
    while i < len(av):
        a = av[i]
        if a == '-inputFiles': i += 1; o['in'] = [x for x in av[i].split(',') if x]
        elif a in one: i += 1; o[one[a]] = av[i]
        elif a in fl: i += 1; o[fl[a]] = float(av[i])
        elif a == '-outputDepthIdx': i += 1; o['depth'] = int(av[i])
        elif a == '-co':
            i += 1; kv = av[i].split('=')
            if len(kv) == 2: o['co'].append(kv)
        elif a == '--config': i += 2
        elif a == '-verbose': pass
        else: raise SystemExit('argumen tidak dikenal: ' + a)
        i += 1
    return o


def read_mtl(objf, name):
    d = os.path.dirname(objf); out = []; cur = None
    p = os.path.join(d, name)
    if not os.path.exists(p): return out
    with open(p, encoding='utf-8', errors='replace') as f:
        for l in f:
            t = l.split()
            if len(t) >= 2 and t[0] == 'newmtl': cur = t[1]
            elif len(t) >= 2 and t[0] == 'map_Kd' and cur is not None: out.append((cur, os.path.join(d, t[1])))
    return out


# OBJ keluaran texrecon: v, vt, f a/b/c, usemtl. → titik, uv, [(material, berkas tekstur, muka (n, 6))]
def read_obj(objf):
    V, T, mats, faces, cur = [], [], [], {}, ''
    vb, tb, fb = [], [], []

    def flush_f():
        if fb:
            a = np.array(' '.join(fb).replace('/', ' ').split(), dtype=np.int64)
            if a.size != 6 * len(fb): a = np.array([[int(x) for x in q.split('/')[:2]] for l in fb for q in l.split()[:3]], dtype=np.int64).reshape(-1)
            faces.setdefault(cur, []).append(a.reshape(-1, 6) - 1); fb.clear()
    num = lambda b, k: np.array(' '.join(b).split(), dtype=np.float64).reshape(len(b), -1)[:, :k]
    with open(objf, encoding='utf-8', errors='replace') as f:
        for l in f:
            if l.startswith('v '):
                vb.append(l[2:])
                if len(vb) >= 200000: V.append(num(vb, 3)); vb.clear()
            elif l.startswith('vt '):
                tb.append(l[3:])
                if len(tb) >= 200000: T.append(num(tb, 2)); tb.clear()
            elif l.startswith('f '):
                q = l[2:].split()
                if len(q) >= 3:
                    p = [x.split('/') for x in q[:3]]
                    if all(len(x) >= 2 and x[1] for x in p): fb.append(' '.join(f'{x[0]}/{x[1]}' for x in p))
                if len(fb) >= 200000: flush_f()
            elif l.startswith('usemtl '): flush_f(); cur = l.split()[1]
            elif l.startswith('mtllib '):
                for m in l.split()[1:]: mats += read_mtl(objf, m)
    if vb: V.append(num(vb, 3))
    if tb: T.append(num(tb, 2))
    flush_f()
    if not V: raise SystemExit('model kosong: ' + objf)
    return np.concatenate(V), (np.concatenate(T) if T else np.zeros((0, 2))), [(m, t, np.concatenate(faces[m])) for m, t in mats if m in faces]


# RAM (byte) yang dipakai odm_orthophoto asli: kanvas + semua tekstur + mesh
def estimate(objs, res):
    from PIL import Image
    Image.MAX_IMAGE_PIXELS = None
    tot = 0; box = None
    for f in objs:
        x0 = y0 = 1e300; x1 = y1 = -1e300
        with open(f, encoding='utf-8', errors='replace') as h:
            for l in h:
                if l.startswith('v '): _, x, y = l.split(' ', 3)[:3]; x = float(x); y = float(y); x0 = min(x0, x); x1 = max(x1, x); y0 = min(y0, y); y1 = max(y1, y)
                elif l.startswith('mtllib '):
                    for m in l.split()[1:]:
                        for _, t in read_mtl(f, m):
                            with Image.open(t) as im: tot += im.width * im.height * len(im.getbands()) * (2 if im.mode.startswith('I') else 1)
        tot += 6 * os.path.getsize(f); box = (x1 - x0, y1 - y0)
    px = max(1, box[0] * res) * max(1, box[1] * res)
    return int(tot + px * (5 + 3 * len(objs)) + 3e8)


def read_texture(p):
    import cv2
    t = cv2.imread(p, cv2.IMREAD_ANYDEPTH | cv2.IMREAD_UNCHANGED)
    if t is not None:
        if t.ndim == 2: t = t[:, :, None]
        return t[:, :, ::-1] if t.shape[2] == 3 else t
    import rasterio
    with rasterio.open(p) as ds: return np.moveaxis(ds.read(), 0, 2)


def convert(t, dt):
    if t.dtype == dt: return t
    if dt == np.uint8 and t.dtype == np.uint16: return np.clip(np.rint(t * (255.0 / 65535.0)), 0, 255).astype(np.uint8)
    if dt == np.uint16 and t.dtype == np.uint8: return (t.astype(np.uint16) * 257)
    raise SystemExit('kedalaman warna tekstur tidak sama dan tidak bisa diubah')


# bentangan baris (span) semua segitiga → (segitiga, baris, kolom awal, kolom akhir)
def spans(P, W, H):
    x, y = P[:, :, 0], P[:, :, 1]
    # urutan atas-tengah-bawah persis seperti odm_orthophoto (seri = percabangan aslinya)
    a, b, c = y[:, 0], y[:, 1], y[:, 2]
    o = np.empty((len(P), 3), dtype=np.int64)
    ab, ac, bc = a < b, a < c, b < c
    for cond, q in ((ab & ac & bc, (0, 1, 2)), (ab & ac & ~bc, (0, 2, 1)), (ab & ~ac, (2, 0, 1)), (~ab & bc & ac, (1, 0, 2)), (~ab & bc & ~ac, (1, 2, 0)), (~ab & ~bc, (2, 1, 0))): o[cond] = q
    k = np.arange(len(P))[:, None]
    X, Y = x[k, o], y[k, o]
    tR, mR, bR, tC, mC, bC = Y[:, 0], Y[:, 1], Y[:, 2], X[:, 0], X[:, 1], X[:, 2]
    out = []
    with np.errstate(divide='ignore', invalid='ignore'):
        tb = (bC - tC) / (bR - tR)
        for up in (True, False):
            s, e = (tR, mR) if up else (mR, bR)
            sl = (mC - tC) / (mR - tR) if up else (bC - mC) / (bR - mR)
            ok = (e - s) > np.finfo(np.float64).eps
            r0 = np.maximum(np.floor(s + 0.5), 0); r1 = np.minimum(np.floor(e + 0.5), H)
            n = np.where(ok, np.maximum(r1 - r0, 0), 0).astype(np.int64)
            t = np.repeat(np.arange(len(P)), n)
            if not t.size: continue
            off = np.arange(t.size) - np.repeat(np.cumsum(n) - n, n)
            r = r0[t].astype(np.int64) + off
            c1 = tC[t] + tb[t] * (r + 0.5 - tR[t])
            c2 = (tC[t] + sl[t] * (r + 0.5 - tR[t])) if up else (mC[t] + sl[t] * (r + 0.5 - mR[t]))
            q0 = np.maximum(np.floor(0.5 + np.minimum(c1, c2)), 0).astype(np.int64); q1 = np.minimum(np.floor(0.5 + np.maximum(c1, c2)), W).astype(np.int64)
            g = q1 > q0
            out.append((t[g], r[g], q0[g], q1[g]))
    if not out: z = np.zeros(0, dtype=np.int64); return z, z, z, z
    return tuple(np.concatenate(v) for v in zip(*out))


def draw(P, UV, tex, W, H, depth, seen, bands):
    e1, e2 = P[:, 0] - P[:, 1], P[:, 2] - P[:, 1]
    cr = np.cross(e1, e2); eps2 = float(np.finfo(np.float32).eps) ** 2
    ok = np.float32((cr * cr).sum(1) / 2) > eps2
    P, UV = P[ok], UV[ok]
    if not len(P): return
    t, r, q0, q1 = spans(P, W, H)
    if not t.size: return
    # koefisien barisentris per segitiga
    y23 = P[:, 1, 1] - P[:, 2, 1]; y13 = P[:, 0, 1] - P[:, 2, 1]; x32 = P[:, 2, 0] - P[:, 1, 0]; x13 = P[:, 0, 0] - P[:, 2, 0]
    nr = y23 * x13 + x32 * y13
    th, tw, ch = tex.shape
    n = q1 - q0; cum = np.cumsum(n); i = 0
    while i < len(n):
        base = cum[i - 1] if i else 0
        j = max(i + 1, int(np.searchsorted(cum, base + PX_BATCH, 'right')))
        m = n[i:j]; tt = np.repeat(t[i:j], m); rr = np.repeat(r[i:j], m)
        cc = np.repeat(q0[i:j], m) + np.arange(tt.size) - np.repeat(np.cumsum(m) - m, m)
        i = j
        xx = cc + 0.5 - P[tt, 2, 0]; yy = rr + 0.5 - P[tt, 2, 1]
        l1 = (y23[tt] * xx + x32[tt] * yy) / nr[tt]; l2 = (-y13[tt] * xx + x13[tt] * yy) / nr[tt]; l3 = 1.0 - l1 - l2
        z = (P[tt, 0, 2] * l1 + P[tt, 1, 2] * l2 + P[tt, 2, 2] * l3).astype(np.float32)
        ix = rr * W + cc
        k = np.nonzero(~((seen[ix] > 0) & (z < depth[ix])))[0]
        if not k.size: continue
        k = k[np.argsort(z[k], kind='stable')]; ix = ix[k]      # piksel ganda dalam satu kelompok: yang tertinggi (terakhir) menang
        u_, f_ = np.unique(ix[::-1], return_index=True); k = k[::-1][f_]; ix = u_
        depth[ix] = z[k]; seen[ix] = 1
        l1, l2, l3, tt = l1[k], l2[k], l3[k], tt[k]
        s = (UV[tt, 0, 0] * l1 + UV[tt, 1, 0] * l2 + UV[tt, 2, 0] * l3) * tw
        v = (1.0 - (UV[tt, 0, 1] * l1 + UV[tt, 1, 1] * l2 + UV[tt, 2, 1] * l3)) * th
        lf = np.trunc(s); tp = np.trunc(v); dl = s - lf; dt = v - tp
        lf = np.clip(lf.astype(np.int64), 0, tw - 1); tp = np.clip(tp.astype(np.int64), 0, th - 1)
        l2_, t2_ = np.minimum(lf + 1, tw - 1), np.minimum(tp + 1, th - 1)
        w = ((1 - dl) * (1 - dt), dl * (1 - dt), (1 - dl) * dt, dl * dt)
        for b in range(ch):
            T = tex[:, :, b]
            val = T[tp, lf] * w[0] + T[tp, l2_] * w[1] + T[t2_, lf] * w[2] + T[t2_, l2_] * w[3]
            bands[b][ix] = val.astype(tex.dtype)


def inpaint(depth, seen, bands, W, H, thr, workers):
    import cv2
    nb = lambda n: max(1, math.ceil((n - BLK + 1) / BLK))
    nx, ny = nb(W), nb(H)
    D, S, B = depth.reshape(H, W), seen.reshape(H, W), [b.reshape(H, W) for b in bands[:3]]

    def one(q):
        by, bx = q
        y0, x0 = by * BLK, bx * BLK
        y1 = H if by == ny - 1 else min(y0 + BLK, H); x1 = W if bx == nx - 1 else min(x0 + BLK, W)
        s = S[y0:y1, x0:x1] > 0
        if not s.any() or y1 - y0 < 2 or x1 - x0 < 2: return
        d = np.where(s, D[y0:y1, x0:x1], -np.inf).astype(np.float32)
        with np.errstate(invalid='ignore', over='ignore'):
            g = np.empty_like(d); g[:, 1:-1] = (d[:, 2:] - d[:, :-2]) / 2; g[:, 0] = d[:, 1] - d[:, 0]; g[:, -1] = d[:, -1] - d[:, -2]
            h = np.empty_like(d); h[1:-1] = (d[2:] - d[:-2]) / 2; h[0] = d[1] - d[0]; h[-1] = d[-1] - d[-2]
            m = (np.abs(g + h) > thr).astype(np.uint8) * 255
        if not m.any(): return
        img = np.dstack([b[y0:y1, x0:x1] for b in B])
        out = cv2.inpaint(img, m, 5, cv2.INPAINT_TELEA); k = m > 0
        for i in range(3): B[i][y0:y1, x0:x1][k] = out[:, :, i][k]
    with ThreadPoolExecutor(max(1, workers)) as ex: list(ex.map(one, [(y, x) for y in range(ny) for x in range(nx)]))


def render(o, tmp):
    import rasterio
    from rasterio.enums import ColorInterp as CI
    from rasterio.transform import Affine
    workers = max(1, int(os.environ.get('OMP_NUM_THREADS') or 1)); t0 = time.time()
    dtype = None
    if 0 <= o['depth'] < len(o['in']):
        m = read_obj(o['in'][o['depth']])[2]
        if m: dtype = read_texture(m[0][1]).dtype
    B = None; W = H = 0; allb = []; alls = None
    for q, objf in enumerate(o['in']):
        V, T, mats = read_obj(objf)
        b = (V[:, 0].min(), V[:, 0].max(), V[:, 1].min(), V[:, 1].max())
        if B is None:
            B = b; H, W = max(1, math.ceil(o['res'] * (B[3] - B[2]))), max(1, math.ceil(o['res'] * (B[1] - B[0])))
            need = W * H * (4 + 1 + 4 * len(o['in'])); free = shutil.disk_usage(tmp).free
            say(f'ortofoto hemat RAM: {W} x {H} piksel, {sum(len(f) for _, _, f in mats)} segitiga, {len(mats)} tekstur (satu per satu)')
            if free < need * 1.05 + 5e8: raise SystemExit(f'No space left on device: kanvas ortofoto perlu {need / 1e9:.1f} GB, tersisa {free / 1e9:.1f} GB')
        elif b != B: raise SystemExit("Bounds between models must all match, but they don't.")
        P = np.empty_like(V); P[:, 0] = (V[:, 0] - B[0]) * o['res']; P[:, 1] = (B[3] - V[:, 1]) * o['res']; P[:, 2] = V[:, 2]
        mm = lambda n, dt: np.memmap(os.path.join(tmp, f'{n}{q}.bin'), dtype=dt, mode='w+', shape=(W * H,))
        depth, seen, bands = mm('z', np.float32), mm('s', np.uint8), None
        for i, (name, tf, F) in enumerate(mats):
            tex = read_texture(tf)
            if dtype is None: dtype = tex.dtype
            tex = np.ascontiguousarray(convert(tex, dtype))
            if bands is None: bands = [mm(f'b{k}_', dtype) for k in range(tex.shape[2])]
            for a in range(0, len(F), 100000): f = F[a:a + 100000]; draw(P[f[:, 0::2]], T[f[:, 1::2]], tex, W, H, depth, seen, bands)
            del tex
            say(f'tekstur {i + 1}/{len(mats)}')
        if bands is None: raise SystemExit('model tanpa tekstur: ' + objf)
        allb += bands
        if alls is None: alls = seen
        else:
            for a in range(0, W * H, 1 << 24): alls[a:a + (1 << 24)] &= seen[a:a + (1 << 24)]
        lastz = depth; lasts = seen
    # band kosong bernilai penuh (255 / 65535) seperti keluaran asli
    full = {'u': lambda d: np.iinfo(d).max}.get(np.dtype(dtype).kind, lambda d: float(2 ** 32 - 1))(np.dtype(dtype))
    if o['inpaint'] > 0 and len(allb) == 3 and np.dtype(dtype) == np.uint8:
        for a in range(0, W * H, 1 << 24):
            k = lasts[a:a + (1 << 24)] == 0
            for bb in allb: bb[a:a + (1 << 24)][k] = full
        inpaint(lastz, lasts, allb, W, H, o['inpaint'], workers); done255 = True
    else: done255 = False
    names = [x.strip() for x in (o['bands'] or 'red,green,blue').split(',')]
    std = {'red': CI.red, 'r': CI.red, 'green': CI.green, 'g': CI.green, 'blue': CI.blue, 'b': CI.blue}
    ci, desc = [], []
    for x in names:
        if x.lower() in ('rgb', 'redgreenblue'): ci += [CI.red, CI.green, CI.blue]; desc += ['Red', 'Green', 'Blue']
        else: ci.append(std.get(x.lower(), CI.gray)); desc.append(x)
    n = len(allb); co = {k.lower(): v for k, v in o['co']}
    prof = dict(driver='GTiff', width=W, height=H, count=n + 1, dtype=np.dtype(dtype).name, **co)
    if o['srs']:
        prof['crs'] = o['srs']
        prof['transform'] = Affine((B[1] - B[0]) / W, 0, B[0] + o['e'], 0, (B[2] - B[3]) / H, B[3] + o['n'])
    with rasterio.Env(GDAL_CACHEMAX=256), rasterio.open(o['out'], 'w', **prof) as ds:
        ds.colorinterp = [ci[i] if i < len(ci) else CI.gray for i in range(n)] + [CI.alpha]
        for i in range(min(n, len(desc))): ds.set_band_description(i + 1, desc[i])
        for y in range(0, H, 512):
            h = min(512, H - y); sl = slice(y * W, (y + h) * W); win = rasterio.windows.Window(0, y, W, h); k = np.asarray(alls[sl]) == 0
            for i, bb in enumerate(allb):
                v = np.array(bb[sl])
                if not done255: v[k] = full
                ds.write(v.reshape(h, W), i + 1, window=win)
            ds.write(np.where(k, 0, 255).astype(dtype).reshape(h, W), n + 1, window=win)
    if o['corner']:
        with open(o['corner'], 'w') as f: f.write(' '.join('%.17e' % v for v in (B[0], B[2], B[1], B[3])))
    say(f'ortofoto hemat RAM selesai dalam {time.time() - t0:.0f} dtk')


def main(av):
    import gc
    o = parse_args(av)
    if not o['in'] or not o['out']: raise SystemExit('masukan / keluaran kosong')
    tmp = o['out'] + '.kanvas'; shutil.rmtree(tmp, ignore_errors=True); os.makedirs(tmp)
    try: render(o, tmp)
    finally: gc.collect(); shutil.rmtree(tmp, ignore_errors=True)   # pemetaan berkas dilepas dulu (Windows)


if __name__ == '__main__':
    main(sys.argv[1:])
