# -*- coding: utf-8 -*-
# MineGeo — analisa otomatis awan titik (numpy + scipy bawaan ODM): tiap titik diberi kelas LAS baku
#   2 tanah (termasuk lereng, bench, stockpile) · 7 di bawah permukaan · 18 jauh / melayang · 5 vegetasi ·
#   6 alat & bangunan · 1 belum pasti; ditambah nomor objek (untuk pilih objek dengan klik) dan tinggi di atas tanah.
# Alur:
#   1. titik diringkas ke voxel (±0,3 m, wakil = titik terendah) supaya puluhan juta titik tetap cepat
#   2. gugus voxel yang tidak menempel ke permukaan utama = titik terpisah (melayang / di bawah permukaan)
#   3. permukaan tanah: filter morfologi progresif (SMRF, Pingel 2013) pada grid titik terendah
#   4. bukan tanah = jarak 3D ke titik tanah terdekat > batas (lereng terjal tidak dihukum seperti beda tinggi tegak)
#   5. objek = gugus voxel bukan tanah yang bersambung; vegetasi / alat & bangunan dibedakan dari warna dan kerataan bidang
# Berkas ini juga membuat DSM / DTM dari kelas (GeoTIFF) untuk awan titik dari luar ODM.
import math
import struct
import zlib

GROUND, UNSURE, VEG, BUILT, LOW, FAR = 2, 1, 5, 6, 7, 18

# slope: kelandaian permukaan tanah untuk filter (m/m) · win: radius (setengah lebar) objek terbesar yang dibuang (m) ·
# thr: beda tinggi dasar ke tanah (m) · dist: jarak 3D minimum objek dari tanah (m) · below: batas di bawah permukaan (m)
# hmax: lebih tinggi dari ini di atas tanah = melayang (m)
PRESETS = {
    'landai': {'slope': 0.10, 'win': 24.0, 'thr': 0.30, 'scalar': 1.0, 'dist': 0.35, 'below': 0.5, 'hmax': 50.0},
    'tambang': {'slope': 0.15, 'win': 18.0, 'thr': 0.45, 'scalar': 1.2, 'dist': 0.45, 'below': 0.6, 'hmax': 60.0},
    'vegetasi': {'slope': 0.20, 'win': 40.0, 'thr': 0.35, 'scalar': 1.0, 'dist': 0.40, 'below': 0.6, 'hmax': 60.0},
}


def params(o):
    o = o or {}
    p = dict(PRESETS.get(o.get('preset'), PRESETS['tambang']))
    p['preset'] = o.get('preset') if o.get('preset') in PRESETS else 'tambang'
    lim = {'slope': (0.02, 2.0), 'win': (2.0, 200.0), 'thr': (0.05, 5.0), 'scalar': (0.0, 5.0), 'dist': (0.05, 5.0),
           'below': (0.05, 50.0), 'hmax': (2.0, 1000.0), 'cell': (0.1, 20.0)}
    for k, (a, b) in lim.items():
        v = o.get(k)
        if v is not None and v != '':
            p[k] = min(b, max(a, float(v)))
    return p


# ---------------- voxel & gugus ----------------
def vox_index(P, size, np):
    # indeks voxel; titik sangat jauh dijepit agar kunci 60 bit tidak meluap
    med = np.floor(np.median(P[:: max(1, P.shape[0] // 200000)], axis=0) / size)
    lim = (1 << 19) - 4
    return (np.clip(np.floor(P / size) - med, -lim, lim) + (1 << 19)).astype(np.int64)


def vox_key(I):
    return (I[:, 0] << 40) | (I[:, 1] << 20) | I[:, 2]


def clusters(I, np, label=None):
    # gugus 26-tetangga dari indeks voxel I (n×3); label: hanya voxel berlabel sama yang digabung → nomor gugus per baris
    from scipy.sparse import coo_matrix
    from scipy.sparse.csgraph import connected_components
    key = vox_key(I)
    if label is not None:
        # voxel yang sama dengan label berbeda tetap terpisah
        key2 = np.unique(np.stack([key, label.astype(np.int64)], axis=1), axis=0, return_inverse=True)
        uk, ul, inv = key2[0][:, 0], key2[0][:, 1], np.asarray(key2[1]).ravel()
        base = ul.max() + 1 if ul.size else 1
        comb = None
        rank_k, first = np.unique(uk, return_inverse=True)
        comb = np.asarray(first).ravel() * base + ul       # terurut naik karena (uk, ul) terurut
    else:
        uk, inv = np.unique(key, return_inverse=True)
        inv = np.asarray(inv).ravel()
        rank_k, comb, base, ul = uk, None, 1, None
    n = uk.size
    ea, eb = [], []
    for dx in (0, 1):
        for dy in (-1, 0, 1):
            for dz in (-1, 0, 1):
                if dx == 0 and (dy < 0 or (dy == 0 and dz <= 0)):
                    continue
                t = uk + (dx << 40) + (dy << 20) + dz
                p = np.searchsorted(rank_k, t)
                p[p >= rank_k.size] = 0
                ok = rank_k[p] == t
                if comb is None:
                    a = np.nonzero(ok)[0]
                    ea.append(a)
                    eb.append(p[a])
                else:
                    c = p * base + ul
                    q = np.searchsorted(comb, c)
                    q[q >= n] = 0
                    a = np.nonzero(ok & (comb[q] == c))[0]
                    ea.append(a)
                    eb.append(q[a])
    a, b = np.concatenate(ea), np.concatenate(eb)
    g = coo_matrix((np.ones(a.size, dtype=np.int8), (a, b)), shape=(n, n))
    _, lab = connected_components(g, directed=False)
    return lab[inv]


def col_area(comp, I, size, np, nc):
    # luas tapak gugus (m²) = jumlah kolom voxel berbeda × luas voxel
    k = np.unique(np.stack([comp.astype(np.int64), (I[:, 0] << 20) | I[:, 1]], axis=1), axis=0)
    return np.bincount(k[:, 0], minlength=nc) * size * size


# ---------------- grid ----------------
class Grid:
    def __init__(self, x0, y0, cell, nx, ny):
        self.x0, self.y0, self.cell, self.nx, self.ny = x0, y0, cell, nx, ny

    def ij(self, P, np):
        i = np.clip(np.floor((P[:, 0] - self.x0) / self.cell).astype(np.int64), 0, self.nx - 1)
        j = np.clip(np.floor((P[:, 1] - self.y0) / self.cell).astype(np.int64), 0, self.ny - 1)
        return i, j

    def bilinear(self, Z, P, np):
        fx = np.clip((P[:, 0] - self.x0) / self.cell - 0.5, 0, max(0, self.nx - 1 - 1e-9))
        fy = np.clip((P[:, 1] - self.y0) / self.cell - 0.5, 0, max(0, self.ny - 1 - 1e-9))
        i, j = np.floor(fx).astype(np.int64), np.floor(fy).astype(np.int64)
        i1, j1 = np.minimum(i + 1, self.nx - 1), np.minimum(j + 1, self.ny - 1)
        u, v = fx - i, fy - j
        return (Z[j, i] * (1 - u) + Z[j, i1] * u) * (1 - v) + (Z[j1, i] * (1 - u) + Z[j1, i1] * u) * v


def fill_holes_smooth(Z, np):
    # sel kosong (NaN) diisi permukaan harmonik (Laplace) dari tepinya: bidang miring tetap bidang miring
    from scipy import ndimage
    from scipy.sparse import coo_matrix
    from scipy.sparse.linalg import cg
    bad = ~np.isfinite(Z)
    if not bad.any():
        return Z.copy()
    if bad.all():
        return np.zeros_like(Z)
    _, (jj, ii) = ndimage.distance_transform_edt(bad, return_indices=True)
    F = Z[jj, ii]
    ny, nx = Z.shape
    idx = np.full(Z.shape, -1, dtype=np.int64)
    n = int(bad.sum())
    idx[bad] = np.arange(n)
    J, I = np.nonzero(bad)
    diag = np.zeros(n)
    rhs = np.zeros(n)
    ra, ca = [], []
    for dj, di in ((0, 1), (0, -1), (1, 0), (-1, 0)):
        a, b = J + dj, I + di
        ins = (a >= 0) & (b >= 0) & (a < ny) & (b < nx)
        diag += ins
        k = np.nonzero(ins)[0]
        t = idx[a[k], b[k]]
        h = t >= 0
        ra.append(k[h])
        ca.append(t[h])
        rhs[k[~h]] += Z[a[k[~h]], b[k[~h]]]
    r, c = np.concatenate(ra), np.concatenate(ca)
    A = coo_matrix((-np.ones(r.size), (r, c)), shape=(n, n)).tocsr()
    A.setdiag(diag)
    x0 = F[bad]
    m = x0.mean()
    M = coo_matrix((1.0 / np.maximum(diag, 1), (np.arange(n), np.arange(n))), shape=(n, n)).tocsr()
    # titik berat dikurangi supaya toleransi relatif berarti; kolom tanpa tepi (tidak mungkin di grid terhubung) aman
    x, _ = cg(A, rhs - A @ np.full(n, m), x0=x0 - m, rtol=1e-6, maxiter=400, M=M)
    out = Z.copy()
    out[bad] = np.where(np.isfinite(x), x + m, x0)
    return out


CROSS = [[False, True, False], [True, True, True], [False, True, False]]


def _octa(Z, r0, r1, op, np):
    # erosi / dilasi segi delapan (mendekati lingkaran), dari jari-jari r0 dilanjutkan ke r1 (sel)
    from scipy import ndimage
    f = ndimage.minimum_filter if op == 'min' else ndimage.maximum_filter
    sq0, sq1 = int(round(r0 * 0.41)), int(round(r1 * 0.41))
    if sq1 > sq0:
        Z = f(Z, size=2 * (sq1 - sq0) + 1, mode='nearest')
    for _ in range((r1 - sq1) - (r0 - sq0)):
        Z = f(Z, footprint=np.array(CROSS), mode='nearest')
    return Z


def smrf_mask(Z, cell, slope, win, np):
    # sel objek: bukaan morfologi dengan jendela membesar; beda dengan bukaan sebelumnya > slope × jari-jari
    R = max(1, int(math.ceil(win / cell)))
    radii, r = [], 1
    while r < R:
        radii.append(r)
        r = max(r + 1, int(round(r * 1.25)))
    radii.append(R)
    # tepi diperluas dulu selebar jendela: tanpa ini dinding pit di pinggir data ikut terpotong
    Z = np.pad(Z, R, mode='edge')
    obj = np.zeros(Z.shape, dtype=bool)
    last, er, rp = Z, Z, 0
    for r in radii:
        er = _octa(er, rp, r, 'min', np)
        op = _octa(er, 0, r, 'max', np)
        op = np.minimum(op, last)
        obj |= (last - op) > slope * r * cell
        last, rp = op, r
    return obj[R:-R, R:-R]


def is_green(c, np):
    # tumbuhan: hijau berlebih DAN hijau ≥ merah (alat kuning / tanah merah punya merah lebih besar)
    return ((2 * c[:, 1] - c[:, 0] - c[:, 2]) / np.maximum(1.0, c.sum(axis=1)) > 0.06) & (c[:, 1] >= 0.97 * c[:, 0])


def keep_mounds(Z, objm, cell, np, green=None, amin=30.0, tmax=1.2, frac=0.7):
    # stockpile, tanggul, timbunan: tepinya landai dan menyambung ke tanah → tetap tanah. Alat, bangunan & pohon: tepinya melompat
    from scipy import ndimage
    lab, n = ndimage.label(objm, structure=np.ones((3, 3)))
    if not n:
        return objm
    tot, soft = np.zeros(n + 1), np.zeros(n + 1)
    for ax in (0, 1):
        for sg in (1, -1):
            nb = np.roll(lab, sg, axis=ax)
            zb = np.roll(Z, sg, axis=ax)
            e = (lab > 0) & (nb == 0)
            edge = [slice(None), slice(None)]
            edge[ax] = 0 if sg == 1 else -1
            e[tuple(edge)] = False
            tot += np.bincount(lab[e], minlength=n + 1)
            soft += np.bincount(lab[e], weights=(np.abs(Z[e] - zb[e]) <= tmax * cell).astype(float), minlength=n + 1)
    a = np.bincount(lab.ravel(), minlength=n + 1) * cell * cell
    k = (a >= amin) & (soft >= frac * np.maximum(tot, 1))
    if green is not None:
        k &= np.bincount(lab.ravel(), weights=green.ravel(), minlength=n + 1) / np.maximum(1, np.bincount(lab.ravel(), minlength=n + 1)) < 0.5
    k[0] = False
    return objm & ~k[lab]


def despike_low(Zmin, cut, np):
    # sel tunggal yang jauh lebih rendah dari sekelilingnya (noise di bawah permukaan yang menempel) → kosong
    from scipy import ndimage
    F = np.where(np.isfinite(Zmin), Zmin, np.inf)
    # nilai terendah kedua di sekeliling 3×3 / 5×5: lubang sempit ≤ 2 sel dibuang, sump nyata (≥ 3 sel) tetap
    fill = np.where(np.isfinite(F), F, 1e12)
    med = ndimage.percentile_filter(fill, 20, size=5, mode='nearest')
    med = np.where(med > 1e11, np.nan, med)
    low = np.isfinite(Zmin) & np.isfinite(med) & (Zmin < med - cut)
    out = Zmin.copy()
    out[low] = np.nan
    return out


# ---------------- analisa ----------------
def analyze(xyz, rgb, o, np, step=None):
    """xyz: n×3 (m), rgb: n×3 uint8 | None → dict: cls (u1), obj (u4), hag (i2, cm), info"""
    from scipy.spatial import cKDTree
    say = step or (lambda pct, msg: None)
    p = params(o)
    N = xyz.shape[0]
    if N < 50:
        raise RuntimeError('titik terlalu sedikit untuk dianalisa (%d)' % N)
    org = np.floor(np.median(xyz[:: max(1, N // 200000)], axis=0))
    X = xyz - org

    # 1) voxel; ukuran mengikuti kerapatan titik
    say(5, 'voxel')
    v0 = 0.3
    s = X[:: max(1, N // 1000000)]
    col = np.unique(np.floor(s[:, :2] / 2.0).astype(np.int64), axis=0).shape[0]
    spacing = math.sqrt(max(1e-9, col * 4.0 / N))
    v0 = max(v0, 1.5 * spacing)
    key = vox_key(vox_index(X, v0, np))
    order = np.lexsort((X[:, 2], key))
    ko = key[order]
    first = np.r_[True, ko[1:] != ko[:-1]]
    rep = order[first]                               # wakil voxel = titik terendah
    vid = np.empty(N, dtype=np.int64)
    vid[order] = np.cumsum(first) - 1                # titik → voxel
    del order, ko, key, first
    S = X[rep]
    cnt = np.bincount(vid)
    M = S.shape[0]

    # 2) gugus terpisah dari permukaan
    say(15, 'gugus')
    vc = max(0.6, 2 * v0)
    I = vox_index(S, vc, np)
    comp = clusters(I, np)
    nc = int(comp.max()) + 1
    area = col_area(comp, I, vc, np, nc)
    npts = np.bincount(comp, weights=cnt, minlength=nc)
    big = area >= max(25.0, 40 * vc * vc)
    big[int(np.argmax(area))] = True
    iso = ~big[comp]

    # 3) permukaan tanah
    say(25, 'tanah')
    cell = p.get('cell') or min(5.0, max(0.5, 2.5 * v0, 5 * spacing))
    B = S[~iso]
    x0, y0 = B[:, 0].min(), B[:, 1].min()
    ex, ey = B[:, 0].max() - x0, B[:, 1].max() - y0
    if 'cell' not in p and max(ex, ey) > 150:
        cell = max(cell, 1.0)
    while (ex / cell + 1) * (ey / cell + 1) > 25e6:
        cell *= 1.5
    pad = cell
    G = Grid(x0 - pad, y0 - pad, cell, int((ex + 2 * pad) / cell) + 1, int((ey + 2 * pad) / cell) + 1)
    i, j = G.ij(B, np)
    Zm = np.full((G.ny, G.nx), np.inf)
    np.minimum.at(Zm, (j, i), B[:, 2])
    Zm[~np.isfinite(Zm)] = np.nan
    Zm = despike_low(Zm, max(1.0, 2.0 * p['below'], 1.5 * cell), np)
    have = np.isfinite(Zm)
    Zf = fill_holes_smooth(Zm, np)
    say(35, 'tanah')
    objm = smrf_mask(Zf, cell, p['slope'], p['win'], np)
    exg = None
    gcell = None
    if rgb is not None:
        c = rgb.astype(np.float32)
        exg = is_green(c, np)
        del c
        i, j = G.ij(S, np)
        gv = np.bincount(vid, weights=exg.astype(np.float64), minlength=M) / cnt
        gs, gc = np.zeros(Zm.shape), np.zeros(Zm.shape)
        np.add.at(gs, (j, i), gv)
        np.add.at(gc, (j, i), 1)
        gcell = gs / np.maximum(gc, 1)
    objm = keep_mounds(Zf, objm, cell, np, gcell)
    Zg = np.where(have & ~objm, Zm, np.nan)
    if not np.isfinite(Zg).any():
        Zg = Zm
    D = fill_holes_smooth(Zg, np)
    gy, gx = np.gradient(D, cell) if min(D.shape) > 1 else (np.zeros_like(D), np.zeros_like(D))
    slp = np.hypot(gx, gy)
    dz = S[:, 2] - G.bilinear(D, S, np)
    lim = p['thr'] + p['scalar'] * cell * np.minimum(3.0, G.bilinear(slp, S, np))
    gnd = (~iso) & (np.abs(dz) <= lim)
    if gnd.sum() < 10:
        raise RuntimeError('permukaan tanah tidak ditemukan')

    # 4) jarak 3D ke titik tanah terdekat
    say(50, 'jarak')
    T = cKDTree(S[gnd])
    dist = max(p['dist'], 1.2 * v0)
    d3, _ = T.query(S, distance_upper_bound=dist * 1.0001, workers=-1)
    near = np.isfinite(d3)
    # tinggi di atas tanah dihitung ulang dari titik yang benar-benar tanah
    gr = gnd | (near & ~iso)
    i, j = G.ij(S[gnd], np)
    sm, ct = np.zeros((G.ny, G.nx)), np.zeros((G.ny, G.nx))
    np.add.at(sm, (j, i), S[gnd, 2])
    np.add.at(ct, (j, i), 1)
    D2 = fill_holes_smooth(np.where(ct > 0, sm / np.maximum(ct, 1), np.nan), np)
    gy, gx = np.gradient(D2, cell) if min(D2.shape) > 1 else (np.zeros_like(D2), np.zeros_like(D2))
    slp = np.hypot(gx, gy)
    hs = S[:, 2] - G.bilinear(D2, S, np)
    # sel grid tanah terdekat: gugus di luar area = jauh di luar
    from scipy import ndimage
    far = ndimage.distance_transform_edt(ct == 0) * cell
    i, j = G.ij(S, np)
    outx = np.maximum(np.maximum(G.x0 - S[:, 0], S[:, 0] - (G.x0 + G.nx * cell)), 0)
    outy = np.maximum(np.maximum(G.y0 - S[:, 1], S[:, 1] - (G.y0 + G.ny * cell)), 0)
    away = far[j, i] + np.hypot(outx, outy) > max(20.0, 10 * cell)

    cls = np.zeros(M, dtype=np.uint8)
    cls[gr] = GROUND
    low = ~gr & (hs < -(p['below'] + p['scalar'] * cell * np.minimum(3.0, G.bilinear(slp, S, np))))
    cls[low & ~iso] = LOW
    # gugus terpisah: di bawah / melayang / objek yang bagian bawahnya tidak terekam (tajuk pohon)
    say(60, 'terpisah')
    if iso.any():
        q = np.nonzero(iso)[0]
        oq = np.lexsort((hs[q], comp[q]))
        qs = q[oq]
        cs = comp[qs]
        st = np.nonzero(np.r_[True, cs[1:] != cs[:-1]])[0]
        en = np.r_[st[1:], cs.size]
        c_id = cs[st]
        hmed = hs[qs[(st + en - 1) // 2]]
        hmin = hs[qs[st]]
        aw = np.bincount(comp[q], weights=away[q], minlength=nc)[c_id] > 0.5 * (en - st)
        tiny = (area[c_id] < max(3.0, 6 * vc * vc)) | (npts[c_id] < 60)
        c_cls = np.zeros(nc, dtype=np.uint8)
        k = np.full(c_id.size, FAR, dtype=np.uint8)
        k[hmed < 0] = LOW
        k[(hmed >= 0) & ~tiny & (hmin < 6.0) & (hmed < p['hmax'])] = 0      # dinilai sebagai objek
        k[aw] = FAR
        c_cls[c_id] = k
        cls[q] = c_cls[comp[q]]
    cls[(cls == 0) & (hs > p['hmax'])] = FAR

    # 5) objek
    say(68, 'objek')
    vs = max(0.5, 1.5 * v0)
    Iv = vox_index(S, vs, np)
    q = np.nonzero(cls == 0)[0]
    nseg = 0
    if q.size:
        seg = clusters(Iv[q], np)
        a = col_area(seg, Iv[q], vs, np, int(seg.max()) + 1)
        # gugus besar (semak menyambung ke bangunan, hutan) dinilai per petak 5 m
        t = np.floor(S[q, :2] / 5.0).astype(np.int64)
        t = np.where((a[seg] > 200.0)[:, None], t - t.min(axis=0) + 1, 0)
        _, u = np.unique(np.stack([seg.astype(np.int64), t[:, 0], t[:, 1]], axis=1), axis=0, return_inverse=True)
        u = np.asarray(u).ravel()
        nseg = int(u.max()) + 1
        w = cnt[q].astype(np.float64)
        npt = np.bincount(u, weights=w, minlength=nseg)
        ar = col_area(u, Iv[q], vs, np, nseg)
        hmx = np.full(nseg, -np.inf)
        np.maximum.at(hmx, u, hs[q])
        # kerataan bidang: 12 tetangga (atap datar, bak, dinding) dan 30 tetangga (bidang miring luas, mis. atap pelana;
        # tajuk pohon yang mulus melengkung di jarak itu sehingga tidak lolos)
        Q = S[q]
        fl = np.zeros(q.size, dtype=bool)
        if q.size >= 6:
            tq = cKDTree(Q)
            cur, nz, ok = local_shape(tq, Q, min(12, q.size), 5 * v0, np)
            fl = (cur < 0.03) & ((nz > 0.95) | (nz < 0.2)) & (ok >= 6)
            cur, nz, ok = local_shape(tq, Q, min(30, q.size), 9 * v0, np)
            fl |= (cur < 0.005) & (ok >= 15)
        flat = np.bincount(u, weights=fl, minlength=nseg) / np.maximum(1, np.bincount(u, minlength=nseg))
        if rgb is not None:
            gv = np.bincount(vid, weights=exg.astype(np.float64), minlength=M)
            green = np.bincount(u, weights=gv[q], minlength=nseg) / np.maximum(1, npt)
        else:
            green = None
        # gugus utuh (tidak dipetak) seukuran kendaraan; tanpa warna tidak dinilai (semak kering tidak terbedakan)
        veh = None if rgb is None else vehicle_like(Q, hs[q], u, gv[q] / cnt[q], hmx, flat, np) & (np.bincount(u, weights=a[seg] > 200.0, minlength=nseg) == 0)
        kc = classify_segments(flat, green, hmx, ar, npt, p, spacing, np, veh)
        cls[q] = kc[u]
    # serpihan kecil yang menempel di dekat tanah = permukaan kasar, bukan objek
    say(80, 'objek')
    q = np.nonzero(cls != GROUND)[0]
    obj = np.zeros(M, dtype=np.uint32)
    nobj = {}
    if q.size:
        lab = clusters(Iv[q], np, label=cls[q])
        obj[q] = lab + 1
        c1 = np.zeros(int(lab.max()) + 1, dtype=np.uint8)
        c1[lab] = cls[q]
        sz = np.bincount(lab, weights=cnt[q])
        nobj = {str(k): int((c1 == k).sum()) for k in (UNSURE, VEG, BUILT, LOW, FAR)}
        nobj['alat'] = int(((c1 == BUILT) & (sz >= 100)).sum())

    # 6) kembali ke semua titik; dalam voxel yang berbatasan dengan tanah tiap titik dinilai sendiri
    say(86, 'semua titik')
    pc = cls[vid]
    po = obj[vid]
    hag = np.empty(N, dtype=np.int16)
    CH = 2000000
    up = v0 * 1.75
    # voxel tanah yang titik terendahnya dekat batas: titik atasnya bisa bagian objek
    mixv = (cls == GROUND) & (d3 > dist - up)
    objv = np.zeros(M, dtype=np.uint8)
    for a in range(0, N, CH):
        Y = X[a:a + CH]
        h = Y[:, 2] - G.bilinear(D2, Y, np)
        hag[a:a + CH] = np.clip(np.round(h * 100), -32000, 32000).astype(np.int16)
        m = np.nonzero(mixv[vid[a:a + CH]])[0]
        if m.size:
            d, _ = T.query(Y[m], distance_upper_bound=dist, workers=-1)
            b = m[~np.isfinite(d) & (h[m] > 0)]
            pc[a + b] = 0
    # titik atas voxel tanah ikut kelas & nomor objek voxel objek terdekat; tanpa objek di dekatnya tetap tanah
    b = np.nonzero(pc == 0)[0]
    if b.size:
        qo = np.nonzero((cls == VEG) | (cls == BUILT) | (cls == UNSURE))[0]
        if qo.size:
            d, n = cKDTree(S[qo]).query(X[b], distance_upper_bound=2.5 * v0, workers=-1)
            f = np.isfinite(d)
            pc[b[f]] = cls[qo[n[f]]]
            po[b[f]] = obj[qo[n[f]]]
            b = b[~f]
        pc[b] = GROUND
    say(92, 'objek')
    take_feet(X, pc, po, hag, spacing, np)
    say(95, 'selesai')
    ck = np.bincount(pc, minlength=32)
    info = {'preset': p['preset'], 'params': {k: p[k] for k in ('slope', 'win', 'thr', 'scalar', 'dist', 'below', 'hmax')},
            'cell': round(cell, 3), 'spacing': round(spacing, 4), 'voxel': round(v0, 3),
            'classes': {str(k): int(v) for k, v in enumerate(ck) if v}, 'objects': nobj, 'rgb': rgb is not None}
    return {'cls': pc, 'obj': po, 'hag': hag, 'info': info}


def take_feet(X, pc, po, hag, spacing, np):
    """Kaki alat / dinding (bagian terbawah yang masih dalam batas jarak tanah) diambil dari kelas tanah: tanah di tapak objek
    diinterpolasi dari tanah di sekelilingnya; titik yang menonjol di atasnya menjadi bagian objek. Tanah di bawah lengan / konveyor tetap."""
    from scipy import ndimage
    o = np.nonzero(pc == BUILT)[0]
    g = np.nonzero(pc == GROUND)[0]
    if not o.size or g.size < 100:
        return
    c = max(0.4, 2.5 * spacing)
    noise = 1.4826 * float(np.median(np.abs(hag[g[:: max(1, g.size // 200000)]] / 100.0)))
    lim = min(0.3, max(0.1, 3.0 * min(noise, 0.06)))
    pad = 8
    x0, y0 = X[:, 0].min(), X[:, 1].min()
    gi, gj = np.floor((X[g, 0] - x0) / c).astype(np.int64), np.floor((X[g, 1] - y0) / c).astype(np.int64)
    # titik tanah diurutkan per baris grid supaya jendela tiap objek diambil cepat
    so = np.argsort(gj, kind='stable')
    g, gi, gj = g[so], gi[so], gj[so]
    o = o[np.argsort(po[o], kind='stable')]
    b = np.nonzero(np.r_[True, po[o[1:]] != po[o[:-1]], True])[0]
    for k in range(b.size - 1):
        q = o[b[k]:b[k + 1]]
        if q.size < 20:
            continue
        i, j = np.floor((X[q, 0] - x0) / c).astype(np.int64), np.floor((X[q, 1] - y0) / c).astype(np.int64)
        i0, j0 = i.min() - pad, j.min() - pad
        nx, ny = int(i.max() - i0) + pad + 1, int(j.max() - j0) + pad + 1
        if nx * ny > 1000000:
            continue
        F = np.zeros((ny, nx), dtype=bool)
        F[j - j0, i - i0] = True
        F = ndimage.binary_dilation(ndimage.binary_fill_holes(F), iterations=1, structure=np.ones((3, 3), dtype=bool))
        r = slice(*np.searchsorted(gj, [j0, j0 + ny]))
        m = (gi[r] >= i0) & (gi[r] < i0 + nx)
        w, wi, wj = g[r][m], gi[r][m] - i0, gj[r][m] - j0
        inn = F[wj, wi]
        if not inn.any() or inn.all():
            continue
        # tanah bersih: hanya di luar tapak semua objek di jendela ini (titik objek lain bukan kelas tanah)
        s, n = np.zeros((ny, nx)), np.zeros((ny, nx))
        np.add.at(s, (wj[~inn], wi[~inn]), X[w[~inn], 2])
        np.add.at(n, (wj[~inn], wi[~inn]), 1)
        Z = fill_holes_smooth(np.where(n > 0, s / np.maximum(n, 1), np.nan), np)
        gy, gx = np.gradient(Z, c)
        G = Grid(x0 + i0 * c, y0 + j0 * c, c, nx, ny)
        w = w[inn]
        h = X[w, 2] - G.bilinear(Z, X[w], np)
        t = lim + 0.5 * c * np.minimum(2.0, G.bilinear(np.hypot(gx, gy), X[w], np))
        w = w[h > t]
        if w.size > 0.5 * q.size:
            continue                                     # kaki lebih banyak dari badannya = tepi jenjang, bukan alat
        pc[w] = BUILT
        po[w] = po[q[0]]


def local_shape(tree, Q, k, rmax, np):
    # PCA k tetangga → (variasi permukaan λ0/Σλ, |komponen tegak normal|, jumlah tetangga)
    n = Q.shape[0]
    cur, nz, cnt = np.empty(n), np.empty(n), np.empty(n, dtype=np.int32)
    CH = 100000
    for b in range(0, n, CH):
        dd, nn = tree.query(Q[b:b + CH], k, distance_upper_bound=rmax, workers=-1)
        ok = np.isfinite(dd)
        nn = np.where(ok, nn, np.arange(b, min(b + CH, n))[:, None])
        Y = Q[nn]
        c = ok.sum(axis=1)
        Y = (Y - (Y * ok[..., None]).sum(axis=1, keepdims=True) / np.maximum(c, 1)[:, None, None]) * ok[..., None]
        ev, vec = np.linalg.eigh(np.einsum('nij,nik->njk', Y, Y))
        cur[b:b + CH] = ev[:, 0] / np.maximum(ev.sum(axis=1), 1e-12)
        nz[b:b + CH] = np.abs(vec[:, 2, 0])
        cnt[b:b + CH] = c
    return cur, nz, cnt


def vehicle_like(Q, h, u, green, hmax, flat, np):
    # mobil / alat kecil di awan titik foto: bodinya melengkung (sedikit bidang datar) dan tepinya tercampur warna rumput.
    # Cirinya: menyentuh tanah, tapak lonjong seukuran kendaraan, bagian atasnya tidak hijau
    n = hmax.size
    m = np.maximum(1, np.bincount(u, minlength=n))
    lo = np.full(n, np.inf)
    np.minimum.at(lo, u, h)
    top = h > (lo + 0.4 * (hmax - lo))[u]
    gt = np.bincount(u, weights=green * top, minlength=n) / np.maximum(1, np.bincount(u, weights=top, minlength=n))
    c = np.stack([np.bincount(u, weights=Q[:, i], minlength=n) / m for i in (0, 1)], axis=1)
    X = Q[:, :2] - c[u]
    a, b, d = [np.bincount(u, weights=v, minlength=n) / m for v in (X[:, 0] ** 2, X[:, 1] ** 2, X[:, 0] * X[:, 1])]
    t, r = (a + b) / 2, np.sqrt(((a - b) / 2) ** 2 + d * d)
    L, W = np.sqrt(12 * (t + r)), np.sqrt(12 * np.maximum(0, t - r))      # sisi persegi panjang dengan momen yang sama
    return (gt < 0.10) & (flat >= 0.10) & (lo < 0.6) & (hmax >= 0.7) & (hmax < 6.0) & (L >= 2.5) & (L < 16.0) & (W >= 1.2) & (W < 6.0) & (L >= 1.3 * W)


def classify_segments(flat, green, hmax, area, npts, p, spacing, np, veh=None):
    # vegetasi: hijau / bentuk tak beraturan; alat & bangunan: banyak bidang datar / tegak dan cukup besar; selain itu belum pasti
    n = flat.size
    k = np.full(n, UNSURE, dtype=np.uint8)
    sized = (hmax >= 1.0) & (area >= 3.0) & (npts >= 40)
    if green is not None:
        k[(green >= 0.35) & (flat < 0.70)] = VEG
        k[(green >= 0.10) & (green < 0.35) & (flat < 0.30)] = VEG
        k[(green < 0.10) & (flat >= 0.35) & sized] = BUILT
        k[(green >= 0.10) & (green < 0.35) & (flat >= 0.50) & sized] = BUILT
        k[(green >= 0.35) & (flat >= 0.70) & sized] = BUILT
        if veh is not None:
            k[veh & (green < 0.35) & (npts >= 40)] = BUILT
    else:
        k[flat < 0.30] = VEG
        k[(flat >= 0.45) & sized] = BUILT
    # terlalu rendah & kecil untuk disebut objek → bagian permukaan
    k[(hmax < 2.0 * max(p['thr'], p['dist'])) & (area < 4.0)] = GROUND
    return k


# ---------------- DSM / DTM ----------------
def dem_grid(xyz, sel, res, box, how, np):
    x0, y1, nx, ny = box
    P = xyz[sel]
    i = np.clip(((P[:, 0] - x0) / res).astype(np.int64), 0, nx - 1)
    j = np.clip(((y1 - P[:, 1]) / res).astype(np.int64), 0, ny - 1)
    if how == 'max':
        Z = np.full((ny, nx), -np.inf)
        np.maximum.at(Z, (j, i), P[:, 2])
        Z[~np.isfinite(Z)] = np.nan
        return Z
    k = j * nx + i
    c = np.bincount(k, minlength=nx * ny).reshape(ny, nx)
    s = np.bincount(k, weights=P[:, 2], minlength=nx * ny).reshape(ny, nx)
    return np.where(c > 0, s / np.maximum(c, 1), np.nan)


def footprint(have, res, gap, np):
    # area yang tertutup data: celah ≤ gap (m) ditutup, lubang di dalam area diisi, bagian luar tetap kosong
    from scipy import ndimage
    r = max(1, int(math.ceil(gap / 2 / res)))
    pad = np.pad(have, r + 1)
    d = ndimage.distance_transform_edt(~pad) <= r
    c = ndimage.distance_transform_edt(d) > r
    c = ndimage.binary_fill_holes(c | pad)
    return c[r + 1:-r - 1, r + 1:-r - 1]


def write_tiff(path, Z, x0, y1, res, epsg, np, nodata=-9999.0):
    # GeoTIFF float32 satu pita, strip terkompresi deflate + predictor tidak dipakai (dibaca semua perangkat lunak)
    ny, nx = Z.shape
    A = np.where(np.isfinite(Z), Z, nodata).astype('<f4')
    rows = max(1, min(256, int(1 << 20) // (4 * nx) or 1))
    strips = [zlib.compress(A[a:a + rows].tobytes(), 6) for a in range(0, ny, rows)]
    geo = [1, 1, 0, 3, 1024, 0, 1, 1 if epsg else 32767, 1025, 0, 1, 1, 3072, 0, 1, int(epsg) if epsg else 32767]
    tags = []

    def T(tag, typ, v):
        if typ == 2:
            b = v.encode('ascii') + b'\0'
            tags.append((tag, typ, len(b), b))
        else:
            f = {3: 'H', 4: 'I', 12: 'd'}[typ]
            tags.append((tag, typ, len(v), struct.pack('<%d%s' % (len(v), f), *v)))
    ns = len(strips)
    T(256, 4, [nx]); T(257, 4, [ny]); T(258, 3, [32]); T(259, 3, [8]); T(262, 3, [1])
    T(273, 4, [0] * ns); T(277, 3, [1]); T(278, 4, [rows]); T(279, 4, [len(b) for b in strips]); T(284, 3, [1]); T(339, 3, [3])
    T(33550, 12, [res, res, 0.0]); T(33922, 12, [0.0, 0.0, 0.0, x0, y1, 0.0]); T(34735, 3, geo); T(42113, 2, '%g' % nodata)
    tags.sort(key=lambda t: t[0])
    head = 8 + 2 + 12 * len(tags) + 4
    ext, off = 0, {}
    for t in tags:
        if len(t[3]) > 4:
            off[t[0]] = head + ext
            ext += len(t[3]) + (len(t[3]) & 1)
    p0 = head + ext
    if p0 + sum(len(b) for b in strips) >= 2 ** 32:
        raise RuntimeError('DEM terlalu besar (> 4 GB) — perbesar ukuran piksel')
    so = [p0 + sum(len(b) for b in strips[:k]) for k in range(ns)] if ns < 64 else list(np.cumsum([p0] + [len(b) for b in strips[:-1]]))
    with open(path, 'wb') as f:
        f.write(b'II*\0' + struct.pack('<IH', 8, len(tags)))
        body = b''
        for tag, typ, n, b in tags:
            if tag == 273:
                b = struct.pack('<%dI' % ns, *[int(v) for v in so])
            f.write(struct.pack('<HHI', tag, typ, n) + (b.ljust(4, b'\0') if len(b) <= 4 else struct.pack('<I', off[tag])))
            if len(b) > 4:
                body += b + (b'\0' if len(b) & 1 else b'')
        f.write(struct.pack('<I', 0) + body)
        for b in strips:
            f.write(b)


def build_dem(xyz, cls, res, np, dsm=True, dtm=True):
    """DSM = titik tertinggi per piksel (tanpa kelas 7 & 18); DTM = rata-rata titik tanah, lubang bekas objek diisi interpolasi"""
    ok = (cls != LOW) & (cls != FAR)
    if not ok.any():
        raise RuntimeError('tidak ada titik untuk DEM')
    P = xyz[ok]
    x0, y1 = math.floor(P[:, 0].min() / res) * res, math.ceil(P[:, 1].max() / res) * res
    nx, ny = int(math.ceil((P[:, 0].max() - x0) / res + 1e-9)) or 1, int(math.ceil((y1 - P[:, 1].min()) / res + 1e-9)) or 1
    if nx * ny > 150e6:
        raise RuntimeError('DEM terlalu besar (%d × %d piksel) — perbesar ukuran piksel' % (nx, ny))
    box = (x0, y1, nx, ny)
    S = dem_grid(xyz, ok, res, box, 'max', np)
    have = np.isfinite(S)
    spacing = math.sqrt(max(1e-9, have.sum() * res * res / P.shape[0]))
    foot = footprint(have, res, max(4 * res, 8 * spacing, 1.0), np)
    out = {'x0': x0, 'y1': y1, 'nx': nx, 'ny': ny, 'res': res}

    def fill(Z):
        Z = np.where(foot, Z, np.nan)
        hole = foot & ~np.isfinite(Z)
        if hole.any():
            F = fill_holes_smooth(np.where(np.isfinite(Z), Z, np.nan), np) if hole.sum() < 4e6 else _fill_coarse(Z, np)
            Z = np.where(hole, F, Z)
        return Z
    if dsm:
        out['dsm'] = fill(S)
    if dtm:
        g = ok & (cls == GROUND)
        if not g.any():
            raise RuntimeError('tidak ada titik kelas tanah — jalankan Analisa otomatis dulu')
        out['dtm'] = fill(dem_grid(xyz, g, res, box, 'mean', np))
    return out


def _fill_coarse(Z, np):
    # lubang sangat luas: isi di grid 4× lebih kasar lalu diperhalus bilinear
    ny, nx = Z.shape
    f = 4
    py, px = -ny % f, -nx % f
    Q = np.pad(Z, ((0, py), (0, px)), constant_values=np.nan).reshape((ny + py) // f, f, (nx + px) // f, f)
    ok = np.isfinite(Q)
    c = ok.sum(axis=(1, 3))
    s = np.where(ok, Q, 0).sum(axis=(1, 3))
    C = np.where(c > 0, s / np.maximum(c, 1), np.nan)
    C = fill_holes_smooth(C, np) if (~np.isfinite(C)).sum() < 4e6 else _fill_coarse(C, np)
    g = Grid(0.0, 0.0, float(f), C.shape[1], C.shape[0])
    out = np.empty_like(Z)
    x = np.arange(nx) + 0.5
    for j in range(ny):
        out[j] = g.bilinear(C, np.stack([x, np.full(nx, j + 0.5)], axis=1), np)
    return out
