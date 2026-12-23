# -*- coding: utf-8 -*-
# Adegan tambang buatan untuk uji filter awan titik: label sebenarnya tiap titik diketahui.
# 0 tanah (pit berjenjang, stockpile, tanggul) · 1 alat / bangunan · 2 pohon & semak · 3 melayang / jauh · 4 di bawah permukaan
import math


def benches(d, h, face, berm, n, np):
    z = np.zeros_like(d)
    run = h / math.tan(math.radians(face))
    for i in range(n):
        z -= h * np.clip((d - i * (run + berm)) / run, 0, 1)
    return z


def ground(x, y, np, face=60):
    z = 0.02 * x - 0.012 * y + 1.5 * np.sin(x / 38.0) * np.cos(y / 45.0) + 0.2 * np.sin(x / 7.3 + 1) * np.sin(y / 6.1)
    r = np.sqrt(((x + 35) / 45) ** 2 + (y / 40) ** 2)
    z = z + benches((1 - r) * 42, 6.0, face, 5.0, 3, np)                       # pit 3 jenjang 6 m
    q = np.hypot(x - 45, y - 30)
    t = math.tan(math.radians(37))
    z = z + np.clip((5 + 7 / t - q) * t, 0, 7)                                 # stockpile 7 m, 37°
    b = np.abs(y + 48)
    z = z + np.where((x > -60) & (x < 60), np.clip((1.9 - b) / 1.4, 0, 1) * 1.4, 0)  # tanggul jalan 1,4 m
    return z


def scene(np, dens=60, seed=1, face=60, rough=0.02, size=(160, 130), forest=True, canopy=(.72, 1.05)):
    r = np.random.default_rng(seed)
    W, H = size
    n = int(W * H * dens)
    P, L, C = [], [], []

    def put(p, lab, col, sd=14):
        p = np.asarray(p, float)
        P.append(p)
        L.append(np.full(len(p), lab))
        k = np.array(col, float) + r.normal(0, sd, (len(p), 1)) + r.normal(0, 5, (len(p), 3))
        C.append(np.clip(k, 0, 255).astype(np.uint8))
    x, y = r.uniform(-W / 2, W / 2, n), r.uniform(-H / 2, H / 2, n)
    # muka jenjang terjal: kerapatan tegak ikut ditambah supaya dinding terisi
    g = ground(x, y, np, face)
    put(np.c_[x, y, g + r.normal(0, rough, n)], 0, (165, 140, 110))
    e = 0.05
    s = np.hypot(ground(x + e, y, np, face) - g, ground(x, y + e, np, face) - g) / e
    k = np.nonzero(r.random(n) < np.clip(np.sqrt(1 + s * s) - 1.2, 0, 1))[0]
    x2, y2 = x[k] + r.uniform(-.1, .1, k.size), y[k] + r.uniform(-.1, .1, k.size)
    put(np.c_[x2, y2, ground(x2, y2, np, face)], 0, (150, 125, 100))

    def under(cx, cy, rx, ry, a=0.0):
        # tanah tertutup objek tidak terekam (dilihat dari atas)
        c, sn = math.cos(a), math.sin(a)
        for q in range(len(P)):
            if L[q][0] != 0:
                continue
            d = P[q][:, :2] - [cx, cy]
            u, v = d[:, 0] * c + d[:, 1] * sn, -d[:, 0] * sn + d[:, 1] * c
            m = ~((np.abs(u) < rx) & (np.abs(v) < ry))
            P[q], L[q], C[q] = P[q][m], L[q][m], C[q][m]

    def box(cx, cy, lx, ly, h, a, col, roof=0.0):
        z0 = float(ground(np.array([cx]), np.array([cy]), np, face)[0])
        under(cx, cy, lx / 2 - .1, ly / 2 - .1, a)
        m = int(lx * ly * dens)
        u, v = r.uniform(-lx / 2, lx / 2, m), r.uniform(-ly / 2, ly / 2, m)
        q = [np.c_[u, v, h + roof * (1 - np.abs(v) / (ly / 2))]]
        m = int((lx + ly) * 2 * h * dens * .35)
        w = r.integers(0, 4, m)
        u = np.where(w < 2, r.uniform(-lx / 2, lx / 2, m), np.where(w == 2, -lx / 2, lx / 2))
        v = np.where(w < 2, np.where(w == 0, -ly / 2, ly / 2), r.uniform(-ly / 2, ly / 2, m))
        q.append(np.c_[u, v, r.uniform(.2, h, m)])
        q = np.vstack(q) + r.normal(0, .03, (sum(len(t) for t in q), 3))
        c, sn = math.cos(a), math.sin(a)
        put(np.c_[cx + q[:, 0] * c - q[:, 1] * sn, cy + q[:, 0] * sn + q[:, 1] * c, z0 + q[:, 2]], 1, col)
    # dump truck, ekskavator, kontainer, kantor beratap pelana
    for cx, cy, a in ((-35, 0, .4), (-28, 9, 1.9), (10, -30, 0), (24, -28, .3), (70, 2, 1.2)):
        box(cx, cy, 8.5, 3.8, 2.4, a, (210, 165, 40))
        box(cx + 3.2 * math.cos(a), cy + 3.2 * math.sin(a), 2.2, 3.6, 3.9, a, (205, 160, 45))
    box(62, -30, 6, 2.5, 2.6, .1, (60, 90, 150))
    box(20, 52, 18, 9, 4.0, .05, (185, 185, 190), 1.6)
    box(-60, 50, 12, 8, 3.5, .3, (150, 70, 60))

    def tree(cx, cy, R, h, col=(70, 112, 48)):
        z0 = float(ground(np.array([cx]), np.array([cy]), np, face)[0])
        m = int(4 * R * R * dens * 1.6)
        v = r.normal(size=(m, 3))
        v /= np.linalg.norm(v, axis=1)[:, None]
        v[:, 2] = np.abs(v[:, 2]) - .25
        put(np.c_[cx, cy, z0 + h - R] + v * R * r.uniform(canopy[0], canopy[1], (m, 1)), 2, col)
    for cx, cy, R, h in ((-70, -20, 2.5, 7), (-66, -30, 1.8, 5), (-72, 5, 3, 9), (2, 45, 2.2, 6), (74, 45, 2.6, 8), (72, 20, 1.6, 4), (45, 58, 2, 5)):
        tree(cx, cy, R, h)
    for cx, cy in ((-5, 55), (38, -55), (52, -57)):
        tree(cx, cy, 1.1, 1.6, (85, 120, 55))                                  # semak
    if forest:
        for i in range(60):
            tree(r.uniform(-78, -40), r.uniform(-63, -52), r.uniform(1.6, 2.6), r.uniform(5, 9))
    # noise: melayang, jauh di luar, di bawah permukaan (tersebar + gumpalan)
    m = 120
    x, y = r.uniform(-W / 2, W / 2, m), r.uniform(-H / 2, H / 2, m)
    put(np.c_[x, y, ground(x, y, np, face) + r.uniform(14, 45, m)], 3, (150, 150, 150))
    put(np.c_[r.uniform(300, 900, 25), r.uniform(-700, 700, 25), r.uniform(-60, 120, 25)], 3, (140, 140, 140))
    x, y = r.uniform(-W / 2 + 3, W / 2 - 3, m), r.uniform(-H / 2 + 3, H / 2 - 3, m)
    put(np.c_[x, y, ground(x, y, np, face) - r.uniform(2, 14, m)], 4, (120, 105, 90))
    for cx, cy in ((55, -10), (0, 20), (-10, -40)):
        q = r.normal(0, .35, (90, 3)) + [cx, cy, float(ground(np.array([cx]), np.array([cy]), np, face)[0]) - 4]
        put(q, 4, (120, 105, 90))
    return np.vstack(P), np.concatenate(L), np.vstack(C)


def write_las(path, P, C, inten, origin, epsg=32650):
    # LAS 1.2 format 3 (warna + waktu) dengan GeoKey EPSG; koordinat 1 mm
    import struct
    import numpy as np
    n, sc = len(P), 0.001
    X = np.round(P / sc).astype('<i4')
    rec = np.zeros(n, dtype=[('xyz', '<i4', 3), ('i', '<u2'), ('f', 'u1'), ('c', 'u1'), ('a', 'u1'), ('u', 'u1'), ('s', '<u2'), ('t', '<f8'), ('rgb', '<u2', 3)])
    rec['xyz'], rec['i'], rec['f'], rec['rgb'] = X, inten, 9, C.astype('<u2') * 257
    keys = struct.pack('<12H', 1, 1, 0, 2, 1024, 0, 1, 1, 3072, 0, 1, epsg)
    vlr = struct.pack('<H16sHH32s', 0, b'LASF_Projection', 34735, len(keys), b'GeoKeys') + keys
    h = bytearray(227)
    h[0:4], h[24], h[25] = b'LASF', 1, 2
    struct.pack_into('<HII', h, 94, 227, 227 + len(vlr), 1)
    h[104] = 3
    struct.pack_into('<HI', h, 105, 34, n)
    Q = X * sc + np.asarray(origin)
    lo, hi = Q.min(0), Q.max(0)
    struct.pack_into('<12d', h, 131, sc, sc, sc, *origin, hi[0], lo[0], hi[1], lo[1], hi[2], lo[2])
    with open(path, 'wb') as f:
        f.write(bytes(h) + vlr + rec.tobytes())


if __name__ == '__main__':
    # python3 pc_scene.py keluaran.las label.bin kerapatan → LAS adegan + label asli per titik (u1)
    import sys
    import numpy as np
    P, L, C = scene(np, dens=float(sys.argv[3]))
    I = np.where(L == 2, 900, np.where(L == 1, 2500, 400)) + (np.arange(len(P)) % 50)
    write_las(sys.argv[1], P, C, I, (542000.0, 244000.0, 100.0))
    L.astype('u1').tofile(sys.argv[2])
    print(len(P))
