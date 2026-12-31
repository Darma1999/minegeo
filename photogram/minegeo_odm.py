# MineGeo - penjalan ODM yang tidak gagal karena RAM / CPU.
#   python minegeo_odm.py <run.json> <argumen ODM …>
# run.json: { odmDir, jobDir, log, beban: 'hemat'|'seimbang'|'penuh', threads (batas atas, 0 = otomatis), skip: [tahap],
#             align: berhenti sesudah penyelarasan foto (sebelum foto diluruskan / undistort),
#             optimal: GCP / posisi foto berubah → kamera dihitung ulang dari penyelarasan yang ada, fitur & pasangan foto dipakai lagi }
# Berkas ODM TIDAK diubah. Dua lapis:
#  1. Pengawas (proses induk): menjalankan ODM; bila berhenti karena RAM habis, tahap yang gagal diulang otomatis dengan
#     beban lebih ringan (tahap yang sudah tuntas tidak diulang).
#  2. Pendamping (proses ODM itu sendiri): jumlah thread dihitung ulang untuk TIAP tahap dari RAM yang sedang bebas, data
#     setengah jadi dari proses yang terputus diperbaiki (ODM asli menganggapnya selesai lalu gagal "tampalan kurang"),
#     dan ortofoto dibuat dengan cara hemat RAM (minegeo_orto.py) bila tekstur + kanvas tidak muat di RAM.
# Bila versi ODM lain tidak cocok dengan pendamping, ODM tetap dijalankan biasa dengan thread yang disesuaikan RAM.
import inspect, json, os, re, runpy, shutil, subprocess, sys, threading, time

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

    # ---- optimalkan dengan GCP (seperti Optimize Cameras Metashape): --rerun-all menghapus folder opensfm, jadi penyelarasan
    # lama disisihkan dulu ke opensfm-lama lalu fitur, pasangan foto, titik ikat & posisi kameranya dipakai lagi ----
    proj = os.path.dirname(os.path.abspath(cfg['jobDir'])); od, lama = os.path.join(proj, 'opensfm'), os.path.join(proj, 'opensfm-lama')
    if '--rerun-all' in argv:
        if cfg.get('optimal'): sisihkan(od, lama)
        elif os.path.isdir(lama): shutil.rmtree(lama, ignore_errors=True)
    OC = osfm.OSFMContext; su0, fm1, ct0, rc0 = OC.setup, OC.feature_matching, OC.create_tracks, OC.reconstruct
    flag = lambda self: os.path.isfile(self.path(OPTIMAL))

    def setup(self, *a, **k):
        r = su0(self, *a, **k)
        if os.path.isdir(lama) and os.path.normcase(os.path.abspath(self.opensfm_project_path)) == os.path.normcase(od): pakai_lama(od, lama)
        return r

    def feature_matching1(self, rerun=False):
        if flag(self) and repair_features(self.opensfm_project_path): buang_lama(self.opensfm_project_path, 'fitur sebagian foto tidak ada')
        return fm1(self, rerun and not flag(self))

    def create_tracks(self, rerun=False): return ct0(self, rerun and not flag(self))

    def reconstruct(self, *a, **k):
        b = inspect.signature(rc0).bind(self, *a, **k)               # urutan argumen berbeda antar-versi ODM
        if flag(self):
            try: self.run('minegeo_optimal'); b.arguments['rerun'] = False
            except system.SubprocessException as e: say(f'optimasi dari penyelarasan lama tidak bisa dipakai (kode {e.errorCode}) — posisi kamera dihitung ulang penuh'); b.arguments['rerun'] = True
            for x in (OPTIMAL, 'reconstruction.lama.json', 'laporan.lama.json'):
                if os.path.isfile(self.path(x)): os.remove(self.path(x))
        return rc0(*b.args, **b.kwargs)
    OC.setup, OC.feature_matching, OC.create_tracks, OC.reconstruct = setup, feature_matching1, create_tracks, reconstruct

    # penyelarasan saja: foto diluruskan (undistort, ± 35 MB per foto) baru saat pengolahan dilanjutkan
    class Cukup(Exception): pass
    if cfg.get('align'):
        def cukup(self, *a, **k): raise Cukup()
        OC.convert_and_undistort = cukup

    # ---- tahap ----
    run_stage = types.ODM_Stage.run

    # Resolusi ortofoto diturunkan (lebih tajam) sesudah pernah diproses: ODM hanya mengulang tahap ortofoto, padahal foto lurus &
    # teksturnya dulu DIPERKECIL sesuai resolusi lama → gambarnya tetap kabur. Foto diluruskan lagi pada ukuran yang perlu lalu tekstur diulang;
    # penyelarasan, awan titik, DSM & DTM tidak diulang.
    def lebih_tajam(self, args, tree, rec):
        try:
            import yaml
            from opendm import gsd
            from opendm.utils import get_depthmap_resolution
            od_ = tree.opensfm; u = os.path.join(od_, 'undistorted')
            if not (os.path.isfile(tree.opensfm_reconstruction) and os.path.isfile(os.path.join(u, 'nominal_done.txt')) or os.path.isfile(os.path.join(u, 'primary_done.txt'))): return
            with open(os.path.join(od_, 'config.yaml'), encoding='utf-8') as f: ada = (yaml.safe_load(f) or {}).get('undistorted_image_max_size')
            perlu = max(gsd.image_max_size(rec.photos, args.orthophoto_resolution, tree.opensfm_reconstruction, ignore_gsd=args.ignore_gsd, has_gcp=rec.has_gcp()), get_depthmap_resolution(args, rec.photos))
            if not ada or perlu <= ada * 1.02: return
            for x in [os.path.join(od_, 'updated_config.txt')] + [os.path.join(u, x) for x in os.listdir(u) if x.endswith('_done.txt') or (x.startswith('reconstruction') and x.endswith('.nvm'))]:
                if os.path.isfile(x): os.remove(x)
            # hanya tekstur & ortofoto: awan titik (mungkin sudah disunting pengguna), DSM & DTM tidak disentuh
            args.rerun_from = [x for x in ORDER if x in (args.rerun_from or []) or x in ('mvs_texturing', 'odm_orthophoto', 'odm_report', 'odm_postprocess')]
            say(f'foto diluruskan lagi lebih tajam ({ada} → {perlu} piksel) untuk ortofoto {args.orthophoto_resolution:g} cm')
        except Exception as e: say(f'ukuran foto lurus tidak bisa diperiksa: {e}')

    def stage_run(self, outputs={}):
        nm, args = self.name, self.args
        rec = outputs.get('reconstruction')
        if rec is not None and getattr(rec, 'photos', None):
            ph = [p for p in rec.photos if getattr(p, 'width', None) and getattr(p, 'height', None)]
            if ph: info['dim'] = max(max(p.width, p.height) for p in ph); info['mp'] = max(p.width * p.height for p in ph) / 1e6
        # ulang dari awal: data lama sudah dihapus saat tahap pertama mulai → opsi baru disimpan sekarang, jadi proses yang terputus
        # dilanjutkan (bukan dianggap 'opsi berubah' lalu diulang dari nol)
        if nm == ORDER[0] and args.rerun_all: arghelpers.save_opts(os.path.join(args.project_path, 'options.json'), args)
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
        if nm == 'opensfm' and not cfg.get('align') and not self.rerun() and rec is not None: lebih_tajam(self, args, outputs.get('tree'), rec)
        if nm == 'opensfm' and cfg.get('align'):
            p0 = self.process

            def process(a, o):
                try: p0(a, o)
                except Cukup:
                    f = os.path.join(o['tree'].opensfm, 'updated_config.txt')      # ukuran foto lurus dihitung lagi saat dilanjutkan
                    if os.path.isfile(f): os.remove(f)
                    say('penyelarasan foto selesai')
            self.process = process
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


# ---- optimalkan: bagian penyelarasan lama yang dipakai lagi ----
OPTIMAL = 'minegeo-optimal.json'
SFM_KEY = ('feature_process_size', 'feature_type', 'feature_min_frames', 'matcher_type', 'sift_peak_threshold', 'matching_gps_neighbors', 'matching_graph_rounds', 'camera_projection_type')


def sfm_lengkap(d):
    j = lambda *p: os.path.join(d, *p)
    return all(os.path.isdir(j(x)) for x in ('features', 'matches')) and all(os.path.isfile(j(*x)) for x in (('reports', 'features.json'), ('reports', 'matches.json'), ('image_list.txt',), ('config.yaml',)))


def sisihkan(od, lama):
    if sfm_lengkap(od):
        shutil.rmtree(lama, ignore_errors=True)
        for t in range(8):
            try: os.rename(od, lama); say('penyelarasan lama dipakai lagi'); return
            except OSError as e: err = e; time.sleep(1.5)                      # Windows: berkas sebentar dipegang antivirus / penampil
        say(f'penyelarasan lama tidak bisa disisihkan ({err}) — diproses dari awal')
    elif sfm_lengkap(lama): say('penyelarasan lama dipakai lagi')              # optimasi sebelumnya terputus sebelum dipakai
    else: say('tidak ada penyelarasan lama yang lengkap — diproses dari awal'); shutil.rmtree(lama, ignore_errors=True)


def sfm_kunci(d):
    L = sorted(re.split(r'[\\/]', l.strip())[-1] for l in open(os.path.join(d, 'image_list.txt'), encoding='utf-8') if l.strip())
    c = dict(l.strip().split(': ', 1) for l in open(os.path.join(d, 'config.yaml'), encoding='utf-8') if ': ' in l)
    return L, {k: c.get(k, '').replace('SIFT_GPU', 'SIFT') for k in SFM_KEY}


# isi lama → folder opensfm baru. Aman diulang bila terputus di tengah (tanda OPTIMAL ditulis paling akhir)
def pakai_lama(od, lama):
    try: a, b = sfm_kunci(od), sfm_kunci(lama); why = 'daftar foto berubah' if a[0] != b[0] else 'ketelitian penyelarasan berubah' if a[1] != b[1] else ''
    except OSError as e: why = str(e)
    if why:
        say(f'penyelarasan lama tidak dipakai ({why}) — diproses dari awal'); shutil.rmtree(lama, ignore_errors=True); return
    os.makedirs(os.path.join(od, 'reports'), exist_ok=True)
    topo = 'reconstruction.topocentric.json' if os.path.isfile(os.path.join(lama, 'reconstruction.topocentric.json')) else 'reconstruction.json'
    P = [(x, x) for x in ('features', 'matches', 'tracks.csv')] + [(os.path.join('reports', x), os.path.join('reports', x)) for x in ('features', 'matches', 'features.json', 'matches.json', 'tracks.json')]
    for s, d in P + [(topo, 'reconstruction.lama.json'), (os.path.join('reports', 'reconstruction.json'), 'laporan.lama.json')]:
        s, d = os.path.join(lama, s), os.path.join(od, d)
        if os.path.exists(s) and not os.path.exists(d): os.rename(s, d)
    if os.path.isfile(os.path.join(od, 'reconstruction.lama.json')) and os.path.isfile(os.path.join(od, 'tracks.csv')):
        with open(os.path.join(od, OPTIMAL), 'w') as h: h.write('{}')
        say('fitur dan pasangan foto dipakai lagi — hanya posisi kamera yang dihitung ulang')
    shutil.rmtree(lama, ignore_errors=True)


def buang_lama(d, why):
    say(f'penyelarasan lama tidak dipakai ({why}) — diproses dari awal')
    for x in ('features', 'matches'): shutil.rmtree(os.path.join(d, x), ignore_errors=True)
    for x in (OPTIMAL, 'tracks.csv', 'reconstruction.lama.json', 'laporan.lama.json'):
        if os.path.isfile(os.path.join(d, x)): os.remove(os.path.join(d, x))


# Dijalankan di lingkungan OpenSfM: rekonstruksi lama dilanjutkan dengan fungsi OpenSfM sendiri (grow_reconstruction: selaraskan ke
# GPS / GCP → bundle adjustment → foto yang belum selaras dicoba lagi → bundle adjustment akhir dengan GCP), sama dengan langkah akhir
# proses penuh. Rekonstruksi yang terpecah (> 1 bagian) → kode 71: dihitung ulang penuh.
def optimal(path):
    import logging
    logging.basicConfig(level=logging.INFO, format='%(asctime)s %(levelname)s: %(message)s')
    from opensfm import dataset, io, reconstruction as R, reconstruction_helpers as H
    data = dataset.DataSet(path); recs = data.load_reconstruction('reconstruction.lama.json')
    try: rep = json.load(open(os.path.join(path, 'laporan.lama.json'), encoding='utf-8'))
    except (OSError, ValueError): rep = {}
    if len(recs) != 1 or sum(1 for q in rep.get('reconstructions') or [] if 'grow' in q) > 1:
        say('foto terbagi dalam beberapa bagian yang tidak tersambung'); sys.exit(71)
    tm = data.load_tracks_manager(); r = recs[0]; images = set(tm.get_shot_ids()); data.init_reference(list(images))
    n0 = len(r.shots); r.reference = data.load_reference(); r.add_correspondences_from_tracks_manager(tm)
    for s in r.shots.values(): s.metadata = H.get_image_metadata(data, s.id)      # posisi GPS dalam titik acuan yang baru
    gcp = data.load_ground_control_points(); t = time.time()
    r, g = R.grow_reconstruction(data, tm, r, images - set(r.shots), gcp)
    if len(r.shots) < n0 or not len(r.points): say('sebagian foto lepas saat optimasi'); sys.exit(71)
    data.save_reconstruction([r])
    rep['not_reconstructed_images'] = sorted(images - set(r.shots)); rep['minegeo_optimal'] = {'steps': len(g.get('steps', [])), 'wall_time': time.time() - t}
    data.save_report(io.json_dumps(rep), 'reconstruction.json')
    say(f'optimasi selesai: {len(r.shots)} foto, {len(r.points)} titik ikat, {len(gcp)} GCP, {time.time() - t:.0f} detik')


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
    if rest[0] == 'minegeo_optimal': return optimal(rest[1])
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
