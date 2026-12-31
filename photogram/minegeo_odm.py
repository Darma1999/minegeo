# MineGeo - penjalan ODM yang tidak gagal karena RAM / CPU.
#   python minegeo_odm.py <run.json> <argumen ODM …>
# run.json: { odmDir, jobDir, log, beban: 'hemat'|'seimbang'|'penuh', threads (batas atas, 0 = otomatis), skip: [tahap] }
# Berkas ODM TIDAK diubah. Dua lapis:
#  1. Pengawas (proses induk): menjalankan ODM; bila berhenti karena RAM habis, tahap yang gagal diulang otomatis dengan
#     beban lebih ringan (tahap yang sudah tuntas tidak diulang).
#  2. Pendamping (proses ODM itu sendiri): jumlah thread dihitung ulang untuk TIAP tahap dari RAM yang sedang bebas, data
#     setengah jadi dari proses yang terputus diperbaiki (ODM asli menganggapnya selesai lalu gagal "tampalan kurang"),
#     dan ortofoto dibuat dengan cara hemat RAM (minegeo_orto.py) bila tekstur + kanvas tidak muat di RAM.
# Bila versi ODM lain tidak cocok dengan pendamping, ODM tetap dijalankan biasa dengan thread yang disesuaikan RAM.
import json, os, re, runpy, shutil, subprocess, sys, threading, time

HERE = os.path.dirname(os.path.abspath(__file__))
ORDER = ['dataset', 'split', 'merge', 'opensfm', 'openmvs', 'odm_filterpoints', 'odm_meshing', 'mvs_texturing', 'odm_georeferencing', 'odm_dem', 'odm_orthophoto', 'odm_report', 'odm_postprocess']
GB = 1024 ** 3
BEBAN = {'hemat': (0.35, 0.5), 'seimbang': (0.75, 0.7), 'penuh': (1.0, 0.85)}      # (bagian CPU, bagian RAM bebas)
MEMRE = re.compile(r'MemoryError|bad_alloc|bad allocation|[Cc]annot allocate|[Uu]nable to allocate|[Oo]ut ?of ?memory|ran out of memory|Insufficient memory|not enough memory|WinError 1455|paging file is too small|allocation failed|Memory allocation still failed|allocate enough memory|0xC0000017|Child returned (137|3221226505|3221225495)|signal 9\b')
MEMRC = {9, 137, 3221226505, 3221225495, -9}


def say(m):
    print('[MineGeo] ' + m, flush=True)


# RAM total & bebas (byte)
def ram():
    if sys.platform == 'win32':
        import ctypes

        class M(ctypes.Structure):
            _fields_ = [('n', ctypes.c_ulong), ('load', ctypes.c_ulong)] + [(k, ctypes.c_ulonglong) for k in ('total', 'avail', 'tp', 'ap', 'tv', 'av', 'ex')]
        m = M(); m.n = ctypes.sizeof(M); ctypes.windll.kernel32.GlobalMemoryStatusEx(ctypes.byref(m))
        return m.total, min(m.avail, m.ap)      # ap = sisa RAM + berkas halaman: bila itu habis alokasi gagal walau RAM ada
    if sys.platform == 'darwin':
        t = os.sysconf('SC_PAGE_SIZE') * os.sysconf('SC_PHYS_PAGES'); return t, t // 2
    v = {}
    with open('/proc/meminfo') as f:
        for l in f: k, x = l.split(':'); v[k] = int(x.split()[0]) * 1024
    tot, av = v['MemTotal'], v.get('MemAvailable', v['MemFree'])
    for d, mx, cur, ina in (('/sys/fs/cgroup/', 'memory.max', 'memory.current', 'inactive_file'), ('/sys/fs/cgroup/memory/', 'memory.limit_in_bytes', 'memory.usage_in_bytes', 'total_inactive_file')):
        try:                                    # batas kontainer (cgroup v2 / v1)
            lim = open(d + mx).read().strip()
            if lim == 'max' or int(lim) >= tot: continue
            st = dict(l.split() for l in open(d + 'memory.stat')); use = int(open(d + cur).read()) - int(st.get(ina, 0))
            tot = int(lim); av = min(av, tot - use)
        except Exception: pass
    return tot, max(0, av)


def clean(l): return re.sub(r'\x1b\[[0-9;]*m', '', l)


# dari log ODM (dilanjutkan di berkas yang sama untuk setiap proses) → (tahap yang benar-benar tuntas, tahap yang sudah DIMULAI
# sejak terakhir harus diulang). Mulai tetapi belum tuntas = hasilnya setengah jadi; belum mulai = berkas yang ada milik proses lama.
def stages_done(log):
    done, began, skip, seen = [], set(), set(), False

    def cut(x):
        if x in ORDER:
            for y in ORDER[ORDER.index(x):]:
                began.discard(y)
                if y in done: done.remove(y)
    try: f = open(log, encoding='utf-8', errors='replace')
    except OSError: return list(ORDER), list(ORDER)
    with f:
        for l in f:
            if 'INFO]' not in l and '[MineGeo]' not in l: continue
            l = clean(l)
            m = re.search(r'\[INFO\]\s+(Running|Finished) (\S+) stage', l)
            if m and m[2] in ORDER:
                seen = True; x = m[2]
                if m[1] == 'Running':
                    began.add(x); skip.discard(x)
                    if x in done: done.remove(x)
                elif x not in skip and x not in done: done.append(x)
                continue
            m = re.search(r'\[MineGeo\] lewati (\S+)', l)
            if m: skip.add(m[1]); began.discard(m[1]); continue
            m = re.search(r'\[INFO\]\s+Rerunning from: (\S+)|\[MineGeo\] ulangi (\S+)', l)
            if m: cut(m[1] or m[2]); continue
            if 'Rerun all -- Removing old data' in l: cut('dataset')
    return (done, sorted(began)) if seen else (list(ORDER), list(ORDER))      # proyek dari luar tanpa log: percayai pemeriksaan ODM sendiri


def cpu_cap(cfg):
    c = os.cpu_count() or 1; f = BEBAN.get(cfg.get('beban'), BEBAN['seimbang'])[0]
    n = max(1, c - 1) if f >= 1 else max(1, round(c * f))
    t = int(cfg.get('threads') or 0)
    return max(1, min(n, t)) if t > 0 else n


# thread yang muat di RAM: per = GB per thread, base = GB tetap
def fit(cfg, per, base=0.5, scale=1.0):
    tot, av = ram(); share = BEBAN.get(cfg.get('beban'), BEBAN['seimbang'])[1]
    room = min(av * share, av - 0.06 * tot) / GB - base
    return max(1, int(min(cpu_cap(cfg), max(1, room / max(per, 0.05))) * scale))


# ======================================================================
# Pendamping: di dalam proses ODM
# ======================================================================
class Watch(threading.Thread):
    # memantau RAM; titik terendah tiap tahap / perintah + ram.json untuk tampilan MineGeo
    def __init__(self, cfg):
        super().__init__(daemon=True); self.cfg = cfg; self.low = 1 << 62; self.stage = ''; self.thr = 0; self.total = ram()[0]

    def run(self):
        f = os.path.join(self.cfg['jobDir'], 'ram.json'); k = 0
        while True:
            try:
                t, a = ram(); self.low = min(self.low, a)
                if k % 3 == 0:
                    with open(f + '.tmp', 'w') as h: json.dump({'t': time.time(), 'total': t, 'avail': a, 'stage': self.stage, 'threads': self.thr}, h)
                    os.replace(f + '.tmp', f)
            except Exception: pass
            k += 1; time.sleep(0.7)

    def reset(self): self.low = ram()[1]
    def tight(self): return self.low < max(0.03 * self.total, 0.35 * GB)


def state(cfg, **k):
    f = os.path.join(cfg['jobDir'], 'anak.json')
    try: s = json.load(open(f))
    except Exception: s = {}
    s.update(k)
    with open(f, 'w') as h: json.dump(s, h)


THREAD_RE = re.compile(r'(--max-threads |--num_threads=|--threads |--concurrency |NUM_THREADS[= ]|-t )(\d+)')


def child(cfg, argv, ctl):
    odm = cfg['odmDir']; sys.path.insert(0, odm); w = Watch(cfg); w.start(); scale = ctl.get('scale', {})
    import opendm.concurrency as conc
    tot = ram()[0]
    # cache GDAL: ODM memakai 50 % RAM bebas per perintah → cukup ≤ 2 GB (tidak memengaruhi hasil, hanya kecepatan)
    cache = lambda: max(128 << 20, min(2 * GB, int(ram()[1] * 0.2)))
    conc.get_max_memory = lambda minimum=5, use_at_most=0.5: round(max(0.5, 100.0 * cache() / tot), 2)
    conc.get_max_memory_mb = lambda minimum=100, use_at_most=0.5: cache() // (1 << 20)
    import opendm.system as system
    import opendm.log as olog
    last = []
    try:
        jp = olog.logger.log_json_process
        def jp2(cmd, code, lines=[]): last[:] = list(lines); return jp(cmd, code, lines)
        olog.logger.log_json_process = jp2
    except Exception: pass
    run0 = system.run

    def is_mem(e):
        return e.errorCode in MEMRC or w.tight() or (e.errorCode in (139, 3221225477, -11) and w.low < 0.15 * w.total) or bool(MEMRE.search('\n'.join(last)))

    def run(cmd, *a, **k):
        if 'odm_orthophoto' in cmd and ' -inputFiles ' in cmd: return ortho(cmd, a, k)
        ev = dict(k.get('env_vars') or {})
        for t in range(6):
            w.reset(); last.clear()
            try: return run0(cmd, *a, **{**k, **({'env_vars': ev} if ev else {})})
            except system.SubprocessException as e:
                if not is_mem(e): raise
                n = max([int(x[1]) for x in THREAD_RE.findall(cmd)] + [int(ev.get('OMP_NUM_THREADS') or 0)])
                name = os.path.basename(cmd.strip().split('" ')[0].strip('"').split(' ')[0])
                if n <= 1 and name.startswith('texrecon') and '_setengah' not in cmd:
                    m = re.search(r'"?([^" ]+reconstruction\.nvm)"?', cmd)
                    if m:
                        say('RAM tidak cukup untuk tekstur walau 1 thread — tekstur dibuat dari foto setengah resolusi')
                        cmd = cmd.replace(m[1], half_nvm(m[1])); continue
                if n <= 1 or 'minegeo_odm.py' in cmd:
                    state(cfg, mem=True)
                    if 'DensifyPointCloud' in cmd: e.errorCode = 137      # ODM lalu memproses per bagian (tiling)
                    raise
                m = max(1, n // 2)
                say(f'RAM tidak cukup untuk {name} dengan {n} thread — diulang otomatis dengan {m} thread')
                cmd = THREAD_RE.sub(lambda q: q[1] + str(min(int(q[2]), m)), cmd)
                if 'OMP_NUM_THREADS' in ev: ev['OMP_NUM_THREADS'] = m
                time.sleep(2)

    # ortofoto: program asli memuat semua tekstur + kanvas ke RAM → bila tidak muat / gagal, cara hemat RAM
    def ortho(cmd, a, k):
        import minegeo_orto as MO, shlex
        lite = '"%s" "%s" ' % (sys.executable, os.path.join(HERE, 'minegeo_orto.py')) + cmd[cmd.index('-inputFiles'):]
        try:
            q = cmd[cmd.index('-inputFiles') + 12:]; files = re.findall(r'"([^"]+)"', q.split(' -logFile')[0]) or q.split(' -logFile')[0].strip().split(',')
            need = MO.estimate(files, float(re.search(r'-resolution ([\d.eE+-]+)', cmd)[1])); av = ram()[1]; share = BEBAN.get(cfg.get('beban'), BEBAN['seimbang'])[1]
            say(f'ortofoto: perlu ± {need / GB:.1f} GB RAM, bebas {av / GB:.1f} GB')
            if need > av * share or scale.get('odm_orthophoto', 1) < 1: return run0(lite, *a, **k)
        except (OSError, ValueError, TypeError) as e: say(f'perkiraan RAM ortofoto gagal: {e}')
        try: w.reset(); return run0(cmd, *a, **k)
        except system.SubprocessException as e:
            say(f'pembuat ortofoto ODM berhenti (kode {e.errorCode}) — diulang dengan cara hemat RAM')
            return run0(lite, *a, **k)
    system.run = run

    from opendm import types, osfm, arghelpers
    from opendm import context as octx
    done0 = set(ctl.get('done') or []); began = set(ctl.get('began') or []); skip = set(cfg.get('skip') or [])
    info = {'mp': 20.0, 'dim': 5472, 'fpx': 2736.0, 'opx': 1368.0}

    def cfg_proc(path, n):       # config.yaml OpenSfM hanya ditulis sekali oleh ODM: jumlah proses lama ikut terus bila tidak diubah
        f = os.path.join(path, 'config.yaml')
        try:
            s = open(f, encoding='utf-8').read(); s2 = re.sub(r'(?m)^processes:.*$', f'processes: {n}', s)
            if s2 != s: open(f, 'w', encoding='utf-8').write(s2)
            m = re.search(r'(?m)^feature_process_size: (\d+)', s)
            if m: info['fpx'] = float(m[1])
        except OSError: pass

    def threads(stage, args):
        mp, sc = info['mp'], scale.get(stage, 1)
        if stage == 'openmvs':
            q = {'ultra': 1, 'high': .5, 'medium': .25, 'low': .125, 'lowest': .0675}.get(getattr(args, 'pc_quality', 'medium'), .25)
            px = max(320, info['dim'] * q * (2 if mp < 6 else 1 if mp <= 42 else .5)); return fit(cfg, 0.15 + 0.12 * (px / 1000) ** 2, 1.0, sc)
        if stage in ('odm_meshing', 'odm_dem'): return fit(cfg, 0.9, 1.0, sc)
        if stage == 'mvs_texturing': return fit(cfg, 0.1 + 0.03 * mp, 1.5, sc)
        if stage in ('odm_georeferencing', 'odm_filterpoints'): return fit(cfg, 0.5, 1.0, sc)
        if stage == 'odm_orthophoto': return fit(cfg, 0.25, 1.0, sc)
        return fit(cfg, 0.3, 0.5, sc)

    # ---- OpenSfM: thread per perintah + data setengah jadi ----
    def osfm_run(self, command):
        c = command.split(' ')[0]; mp, sc = info['mp'], scale.get('opensfm', 1); cfg_proc(self.opensfm_project_path, 1)
        img = mp * 1e6 * 3 / GB
        if c == 'detect_features': n = fit(cfg, 0.2 * mp / 20 + 0.36 * (info['fpx'] / 2736) ** 2 + 3 * img, 0.8, sc)
        elif c == 'match_features': n = fit(cfg, 0.55, 0.8, sc)
        else: n = fit(cfg, 0.25, 0.5, sc)
        for t in range(6):
            cfg_proc(self.opensfm_project_path, n); w.thr = n
            tot, av = ram(); say(f'{c}: {n} thread, RAM bebas {av / GB:.1f} dari {tot / GB:.1f} GB')
            try: return run('"%s" "%s" --osfm %d %s "%s"' % (sys.executable, os.path.abspath(__file__), n, command, self.opensfm_project_path))
            except system.SubprocessException as e:
                if not (is_mem(e) and n > 1): raise
                n = max(1, n // 2); repair_features(self.opensfm_project_path); time.sleep(2)
                say(f'RAM tidak cukup — {c} dilanjutkan otomatis dengan {n} thread')
    osfm.OSFMContext.run = osfm_run
    fm0 = osfm.OSFMContext.feature_matching

    def feature_matching(self, rerun=False):
        if not rerun and self.opensfm_project_path in redo: say('fitur sebagian foto belum lengkap — dilanjutkan'); self.run('detect_features')
        return fm0(self, rerun)
    osfm.OSFMContext.feature_matching = feature_matching
    cu0 = osfm.OSFMContext.convert_and_undistort

    def convert_and_undistort(self, *a, **k):
        n = fit(cfg, 0.1 + 0.02 * info['mp'], 0.6, scale.get('opensfm', 1)); cfg_proc(self.opensfm_project_path, n); w.thr = n
        return cu0(self, *a, **k)
    osfm.OSFMContext.convert_and_undistort = convert_and_undistort
    redo = set()

    # ---- tahap ----
    run_stage = types.ODM_Stage.run

    def stage_run(self, outputs={}):
        nm, args = self.name, self.args
        rec = outputs.get('reconstruction')
        if rec is not None and getattr(rec, 'photos', None):
            ph = [p for p in rec.photos if getattr(p, 'width', None) and getattr(p, 'height', None)]
            if ph: info['dim'] = max(max(p.width, p.height) for p in ph); info['mp'] = max(p.width * p.height for p in ph) / 1e6
        if nm in skip:
            self.process = lambda *a, **k: say('lewati ' + nm)      # dicetak sesudah "Running …" → tidak dihitung tuntas
        elif nm not in done0 and not self.rerun():
            tree = outputs.get('tree')
            if tree is not None:
                d = os.path.join(tree.root_path, {'mvs_texturing': 'odm_texturing', 'openmvs': os.path.join('opensfm', 'undistorted', 'openmvs')}.get(nm, nm))
                if nm in began and nm == 'opensfm':
                    if repair_osfm(tree.opensfm): redo.add(tree.opensfm)
                elif nm in began and nm == 'openmvs': repair_mvs(tree)
                elif nm in ORDER[3:] and os.path.isdir(d):      # terpotong / milik proses lama → dibuat ulang, begitu juga tahap sesudahnya
                    args.rerun_from = ORDER[ORDER.index(nm):]; say('ulangi ' + nm)
        n = threads(nm, args); args.max_concurrency = n
        if 'max_concurrency' in (self.params or {}): self.params['max_concurrency'] = n
        w.stage, w.thr = nm, n; w.reset(); state(cfg, stage=nm, mem=False)
        if nm in ORDER[3:11] and nm not in skip and nm != 'opensfm': tot, av = ram(); say(f'{nm}: {n} thread, RAM bebas {av / GB:.1f} dari {tot / GB:.1f} GB')
        return run_stage(self, outputs)
    types.ODM_Stage.run = stage_run

    # ---- opsi: disimpan sejak awal, jadi "lanjutkan" tidak mengulang dari nol hanya karena proses sebelumnya gagal ----
    fr0 = arghelpers.find_rerun_stage

    def find_rerun_stage(opts_json, args, rs, po):
        if not os.path.isfile(opts_json): opts_from_log(cfg['log'], opts_json, vars(args))
        r, d = (None, {}) if ctl.get('resume') else fr0(opts_json, args, rs, po)
        if 'rerun_from_is_set' in args and args.rerun_from: say('ulangi ' + args.rerun_from[0])
        if not args.rerun_all: arghelpers.save_opts(opts_json, args)
        return r, d
    arghelpers.find_rerun_stage = find_rerun_stage

    sys.argv = [os.path.join(odm, 'run.py')] + argv
    try: runpy.run_path(sys.argv[0], run_name='__main__')
    except MemoryError: state(cfg, mem=True); raise
    except SystemExit as e:
        if e.code not in (0, None) and w.tight(): state(cfg, mem=True)
        raise
    except BaseException as e:
        if MEMRE.search(repr(e)) or w.tight(): state(cfg, mem=True)
        raise


# ODM hanya menyimpan opsi (options.json) bila SELURUH proses berhasil → sesudah gagal, perubahan kualitas tidak akan terdeteksi
# dan hasil lama terpakai lagi. Opsi proses sebelumnya dibaca dari lognya sendiri.
def opts_from_log(log, out, cur):
    prev, blk, on = None, {}, False
    try: f = open(log, encoding='utf-8', errors='replace')
    except OSError: return
    with f:
        for l in f:
            if '[INFO]' not in l: continue
            t = clean(l).split('[INFO]', 1)[1].strip()
            if t == '==============':
                if on and blk: prev = blk
                on = not on; blk = {}; continue
            if on:
                k, _, v = t.partition(': ')
                if k in cur: blk[k] = v.replace(' [changed]', '')
                elif 'Initializing ODM' in t: on = False
    if not prev: return
    try:
        with open(out, 'w', encoding='utf-8') as h: json.dump({k: (cur[k] if str(cur[k]) == v else v) for k, v in prev.items()}, h)
    except OSError: pass


# salinan foto (undistorted) setengah resolusi + .nvm-nya: RAM tekstur turun ± 4x. Hanya dipakai bila 1 thread pun tidak cukup.
def half_nvm(nvm):
    import cv2
    d = os.path.dirname(nvm); od = os.path.join(d, 'images_setengah'); os.makedirs(od, exist_ok=True); out = []
    with open(nvm, encoding='utf-8') as h:
        for l in h:
            t = l.split()
            if len(t) >= 10 and re.search(r'\.(tiff?|jpe?g|png)$', t[0], re.I):
                src = t[0] if os.path.isabs(t[0]) else os.path.join(d, t[0]); im = cv2.imread(src, cv2.IMREAD_UNCHANGED)
                dst = os.path.join(od, os.path.splitext(os.path.basename(src))[0] + '.png' if im.dtype != 'uint8' else os.path.basename(src))
                cv2.imwrite(dst, cv2.resize(im, None, fx=0.5, fy=0.5, interpolation=cv2.INTER_AREA)); del im
                l = ' '.join([os.path.relpath(dst, d).replace('\\', '/'), repr(float(t[1]) / 2)] + t[2:]) + '\n'
            out.append(l)
    p = os.path.join(d, 'reconstruction_setengah.nvm')
    with open(p, 'w', encoding='utf-8') as h: h.writelines(out)
    return p


def zip_ok(f):
    import zipfile
    try: return zipfile.is_zipfile(f)
    except OSError: return False


# berkas fitur yang terpotong (proses mati di tengah penulisan) dihapus → True bila ada foto tanpa fitur
def repair_features(d):
    fd = os.path.join(d, 'features'); lst = os.path.join(d, 'image_list.txt')
    if not os.path.isdir(fd) or not os.path.isfile(lst): return False
    have = set()
    for n in os.listdir(fd):
        f = os.path.join(fd, n)
        if not n.endswith('.npz'): continue
        if zip_ok(f): have.add(re.sub(r'(\.words|\.features)?\.npz$', '', n))
        else:
            try: os.remove(f)
            except OSError: pass
    with open(lst, encoding='utf-8') as h: want = [os.path.basename(l.strip()) for l in h if l.strip()]
    return any(n not in have for n in want)


# folder opensfm dari proses yang terputus. ODM asli memeriksa "folder features / matches ada" saja → fitur / pasangan yang
# belum lengkap dianggap selesai dan pengolahan lalu gagal dengan pesan tampalan kurang. → True bila fitur perlu dilanjutkan
def repair_osfm(d):
    if not os.path.isdir(d): return False
    j = lambda *p: os.path.join(d, *p)
    need = repair_features(d) or (os.path.isdir(j('features')) and not os.path.isfile(j('reports', 'features.json')))
    rm = lambda *n: [os.remove(j(x)) for x in n if os.path.isfile(j(x))]
    if os.path.isdir(j('matches')) and (need or not os.path.isfile(j('reports', 'matches.json'))):
        say('pencocokan foto belum tuntas — diulang'); shutil.rmtree(j('matches'), ignore_errors=True); rm('tracks.csv', 'reconstruction.json', 'reconstruction.topocentric.json', 'reconstruction.backup.json')
    ok = False
    if os.path.isfile(j('reconstruction.json')):
        try:
            with open(j('reconstruction.json'), encoding='utf-8') as h: ok = bool(json.load(h))
        except Exception: ok = False
    if not ok: rm('tracks.csv', 'reconstruction.json', 'reconstruction.topocentric.json')
    rm(os.path.join('undistorted', 'reconstruction.nvm'))
    return need


def repair_mvs(tree):
    d = tree.openmvs; dm = os.path.join(d, 'depthmaps')
    if not os.path.isdir(d): return
    for n in os.listdir(d):
        if n.startswith('scene_dense') or re.match(r'scene_\d{4}', n): os.remove(os.path.join(d, n))
    f = sorted((os.path.join(dm, n) for n in os.listdir(dm) if n.endswith('.dmap')), key=os.path.getmtime) if os.path.isdir(dm) else []
    for x in f[-2 * (os.cpu_count() or 1):]: os.remove(x)                  # yang terakhir ditulis mungkin terpotong
    if len(f) <= 2 * (os.cpu_count() or 1): shutil.rmtree(d, ignore_errors=True)
    else: say(f'peta kedalaman {len(f) - 2 * (os.cpu_count() or 1)} foto dipakai lagi')


# ======================================================================
# perintah OpenSfM (proses terpisah): antrean gambar dibatasi — aslinya memakai 45 % RAM bebas hanya untuk antrean foto
# ======================================================================
def osfm_main(n, rest):
    import queue, types as T
    root = next((p for p in sys.path if os.path.isfile(os.path.join(p, 'opensfm', 'features_processing.py'))), None)
    if root is None: root = os.path.join(os.environ.get('MINEGEO_ODM', ''), 'SuperBuild', 'install', 'bin', 'opensfm'); sys.path.insert(0, root)
    if rest[0] == 'detect_features':
        try:
            from opensfm import features_processing as fp
            fp.queue = T.SimpleNamespace(Queue=lambda size=0: queue.Queue(max(3, min(size or 3, n))))      # < 2 = macet: foto + tanda selesai harus muat sekaligus
            r0 = fp.run_features_processing

            def rfp(data, images, force):
                im = list(images) if force else [i for i in images if not data.features_exist(i)]
                if im: r0(data, im, force)
            fp.run_features_processing = rfp
        except Exception as e: say(f'antrean foto bawaan OpenSfM dipakai ({e})')
    main = os.path.join(root, 'bin', 'opensfm_main.py'); sys.argv = [main] + rest
    runpy.run_path(main, run_name='__main__')


# ======================================================================
# Pengawas
# ======================================================================
def strip_rerun(a):
    o, i = [], 0
    while i < len(a):
        if a[i] == '--rerun-all': i += 1
        elif a[i] in ('--rerun-from', '--rerun'): i += 2
        else: o.append(a[i]); i += 1
    return o


def set_threads(a, n):
    a = list(a)
    if '--max-concurrency' in a: a[a.index('--max-concurrency') + 1] = str(n)
    else: a[-1:-1] = ['--max-concurrency', str(n)]
    return a


def supervise(cfgf, argv):
    cfg = json.load(open(cfgf, encoding='utf-8')); jd = cfg['jobDir']; log = cfg['log']; scale = {}; n0 = {}
    compat = os.path.isdir(os.path.join(cfg['odmDir'], 'opendm')); rc = 1
    env = {**os.environ, 'MINEGEO_ODM': cfg['odmDir'], 'PYTHONUNBUFFERED': '1'}
    for att in range(12):
        off = os.path.getsize(log) if os.path.isfile(log) else 0
        for f in ('anak.json', 'ram.json'):
            try: os.remove(os.path.join(jd, f))
            except OSError: pass
        a = strip_rerun(argv) if att else list(argv); sc = min(scale.values(), default=1)
        a = set_threads(a, fit(cfg, 1.0, 1.0, sc))
        done, began = stages_done(log)
        ctl = json.dumps({'done': done, 'began': began, 'scale': scale, 'resume': att > 0})
        cmd = [sys.executable, '-X', 'utf8', os.path.abspath(__file__), '--anak', cfgf, ctl] + a if compat else [sys.executable, '-X', 'utf8', os.path.join(cfg['odmDir'], 'run.py')] + a
        rc = subprocess.call(cmd, env=env)
        if rc == 0: break
        try: st = json.load(open(os.path.join(jd, 'anak.json')))
        except Exception: st = {}
        with open(log, 'rb') as f: f.seek(max(off, os.path.getsize(log) - 300000)); txt = clean(f.read().decode('utf-8', 'replace'))
        if '[MineGeo] pendamping tidak cocok' in txt and compat: compat = False; continue
        run = re.findall(r'\[INFO\]\s+Running (\S+) stage', txt); stage = st.get('stage') or (run[-1] if run else '?')
        bad = '\n'.join(l for l in txt.split('\n')[-250:] if '[INFO]' not in l and '[MineGeo]' not in l)
        if not (st.get('mem') or rc in MEMRC or rc & 0xffffffff in MEMRC or MEMRE.search(bad)): break
        n0[stage] = n0.get(stage, 0) + 1
        if n0[stage] > 4: say(f'RAM tetap tidak cukup untuk tahap {stage} walau dengan beban paling ringan'); break
        scale[stage] = scale.get(stage, 1) / 2
        say(f'RAM habis pada tahap {stage} — tahap ini diulang otomatis dengan beban lebih ringan (percobaan {n0[stage] + 1})'); time.sleep(3)
    return rc


if __name__ == '__main__':
    v = sys.argv[1:]
    if v and v[0] == '--osfm': osfm_main(int(v[1]), v[2:])
    elif v and v[0] == '--anak':
        c = json.load(open(v[1], encoding='utf-8'))
        try: child(c, v[3:], json.loads(v[2]))
        except (ImportError, AttributeError) as e:
            import traceback; tb = traceback.extract_tb(e.__traceback__)
            if any('run.py' in t.filename and 'runpy' not in t.filename for t in tb): raise
            say(f'pendamping tidak cocok dengan versi ODM ini ({e}) — ODM dijalankan biasa'); sys.exit(70)
    else:
        rc = supervise(v[0], v[1:]); sys.exit(rc if 0 <= rc <= 255 else (rc & 0xffffffff if sys.platform == 'win32' else 1))
