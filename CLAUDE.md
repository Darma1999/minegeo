# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

MineGeo is an offline Windows desktop app (Electron + Three.js) for mine surveying & planning, modelled on Surpac (strings, DTM, volumes, sections) with AutoCAD-style drawing/command line. **All UI text, comments, commit messages and docs are in Bahasa Indonesia** — keep it that way.

## Commands

```bash
npm ci                      # in a Linux container: ELECTRON_SKIP_BINARY_DOWNLOAD=1 npm ci --ignore-scripts
npm run bundle              # esbuild src/js/app.js → src/dist/app.bundle.js, src/js/overlay.js → src/dist/overlay.bundle.js
npm start                   # bundle + electron .
npm test                    # node tests/accuracy.mjs — all accuracy checks (~seconds); also REWRITES docs/UJI-AKURASI.md
npm run dist                # bundle + electron-builder NSIS installer (Windows only)
```

- There is no lint step and no test framework: `tests/accuracy.mjs` is one script of `sec(...)` blocks with `check(name, expected, actual, tol, unit)` / `checkTrue(...)`. To focus on one area, run the whole file (it is fast) and read the `GAGAL:` lines; add new checks as a new numbered `sec('NN. …')` block before the `const pass = …` summary. The line "Open dwg file with error code: 4" is expected noise. Commit the regenerated `docs/UJI-AKURASI.md` and keep the test count in README's **Akurasi** row in sync.
- `src/dist/` is gitignored; always run `npm run bundle` after editing `src/js/*` to check it compiles.
- UI smoke test without Electron: after bundling, open `file:///…/src/index.html` in Playwright/Chromium. `window.mg` (preload API) is then `null` and the app degrades (file dialogs unavailable), but drawing, tools and the command line (`#cmdIn`, type a command + Enter, e.g. `L`, `0,0,100`, empty Enter to finish) work. The status bar shows cursor X/Y/Z and the active snap.

## Release

`.github/workflows/build-windows.yml` runs on every push to `main` (except pushes touching only `**.md`, `docs/**` or `.github/**`; manual runs via `workflow_dispatch`): `npm ci` → `npm run dist` → GitHub Release tagged `build-<run_number>` with `MineGeo-Setup-<version>.exe`. To ship a version: bump `version` in `package.json` **and** the two top-level entries in `package-lock.json`, add a `(vX.Y.Z)` row to the README feature table, commit with the house style `updatevX.Y.Z: <ringkasan>`, push to `main`. Check the run with `gh api repos/Darma1999/minegeo/actions/runs?per_page=1` (GraphQL-based `gh run watch` is unavailable in Claude Code sessions).

## Architecture

### Processes
- `main.js` — Electron main: license gate first (`lisensi.js` + `lisensi-preload.js` + `src/lisensi.html`; device-bound code, online check every 3 days), then the main window; all file/system access is `ipcMain.handle('file:…' | 'cad:…' | 'pdf:fromHtml' | 'net:get' | 'py:run' …)`. DWG/DXF parsing runs in `cadworker.js` (worker thread, LibreDWG wasm from `@mlightcad/libredwg-web`); DWG export goes through the external ODA File Converter.
- `preload.js` — exposes `window.mg` (aka `api` in renderer modules). Renderer code must check `api` before using it.
- Renderer: `src/index.html` + `src/js/app.js` (bundled). A second window, the aerial-photo overlay (`src/overlay.html`, `src/js/overlay.js`), is synced with the main window through `mg.overlay`.

### Software update (separate module)
- `updater/core.js` (pure, tested in sec 31 of `tests/accuracy.mjs`): version compare, manifest validation, Range-resume downloader, SHA-256, Ed25519 manifest signature. `updater/updater.js` (main process): state machine + IPC `upd:*` (preload `mg.update`), downloads via Electron `net` (system proxy), verifies, writes a job and launches `updater/update-helper.ps1` (Windows PowerShell 5.1) which backs up `userData` and the install folder, runs the NSIS installer `/S --updated` into the same folder, verifies the exe version, rolls back on failure and relaunches. Renderer UI: `src/js/updateui.js` (menu File → Pembaruan Perangkat Lunak, `UPDATE`, button in Pengaturan).
- Feed: public repo `minegeoUpdate.repo` (package.json) `releases/latest/download/minegeo-update.json`, made by `scripts/make-update-manifest.cjs` in `build-windows.yml` (needs secret `RELEASES_TOKEN`; the source repo is private). Never put tokens in the app.
- Real Windows test: `.github/workflows/update-e2e.yml` + `tests/e2e/update-e2e.ps1` (uses env `MINEGEO_UPDATE_SELFTEST` / `MINEGEO_UPDATE_FEED`, which only run the updater, no main window).
- Windows pitfalls already solved (keep them): the helper is started in two stages (a plain child PowerShell runs `Start-Process` for the real helper) because libuv puts non-detached children in a kill-on-close job object while `detached` (no console) makes PowerShell 5.1 not run; `PSModulePath` is stripped from the env (PS7 module paths break 5.1); native tools (`reg.exe`, `robocopy`) go through `Invoke-Native` (stderr is not an error, exit code decides); electron-builder's uninstall key has no `InstallLocation`, the folder comes from `UninstallString`.
- Release notes for the next version go in `build/release-notes.md`.
- Never release while `Uji E2E Pembaruan (Windows)` is red: v6.4.0 shipped a broken updater (helper never ran), and installed 6.4.0 copies can only be updated by running the installer manually once. Since v6.5.1 the Update Center offers Pasang Manual / Unduh Manual / Buka Log (`upd:manual`, `upd:openLog`) when install fails.

### Renderer core (read these first)
- `state.js` — the single global state `S` (`S.project.layers[].items[]`, `S.project.dtms`, `S.sel`, `S.tool`, `S.settings`), a tiny event bus (`on`/`emit`), undo/redo, project save/load.
  - Data model: a layer item is `{ id, type: 'line' | 'points', sn (string number), closed, pts: [[x, y, z, desc], …], style?, attr?, hidden? }`. Coordinates are real UTM doubles (the view uses a local origin for precision).
  - **Undo contract**: call `checkpoint()` *before* mutating, then `emit('changed')` after. `emit('changed')` also enforces locked layers centrally (`guardLocks` reverts any change to a layer with `locked: true`) and triggers re-render, panel refresh and `T.invalidateProj()`.
  - Selection is `S.sel = [{ layerId, itemId }]`; use `selItems()` (only visible / not hidden) rather than reading `S.sel` directly.
- `view.js` — the single graphics window (plan & 3D in one, orthographic camera). Exposes `project(world) → screen`, `planePoint`, `surfaceAt`, `render()`, flags `needsRebuild` / `needsStrings`, an `overlays` array of 2D canvas draw callbacks, and `handlers` for pointer events.
- `tools.js` — every interactive tool (`S.tool` string): hit-testing (`findVertex`, `findSegment`, `segCandidates`, `chooseCandidate` for stacked objects), **snapping** (`snapAt` → `{ kind: 'point' | 'int' | 'line' | 'surface' | 'plane', p, ref }`; any code branching on `kind` must handle all snap kinds), digitizing, drag/move, trim/extend, and the overlay drawing (`drawOverlay`). Screen projections are cached per item (`proj`, cleared by `invalidateProj`).
- `app.js` — UI wiring: `ICON`, `TOOLBAR` groups, `MENUS`, `CMDS` (command-line aliases `[[aliases], action, description]`), `SHORTCUTS`, `PROMPT` (command-line prompt per tool), `run(cmd)` (big switch dispatching actions; `tool-<name>` falls through to `setTool`), `renderRight()` (right "Properti" panel, per-tool option panels), `execCmd` (typed text: coordinates, tool options, aliases), OSNAP dialog, Esc handling (`escAction`).
- `actions.js` — one-shot commands and dialogs (import/export, DTM, contours, volume, offset/rotate/scale, help text `help()`, settings).

### Pure modules (no DOM — imported by `tests/accuracy.mjs`)
`geom.js` (TIN, interpolation, contours, volumes, sections), `cdt.js` (constrained Delaunay with breakline validation), `edit.js` (break/join/delete segment), `modify.js` (offset, rotate, scale, mirror), `trim.js` (trim/extend planning), `dtmops.js`, `gisoverlay.js`, `boundary.js`, `design.js` compute functions, `io.js` / `convert.js` / `cad.js` (Surpac STR/DTM, DXF, SHP, KML, GeoJSON, LandXML…), `xsec.js`, `section.js`, `plot.js`, `layout.js`, `camera.js`, `datastudio.js`. Also `solid.js` (solid repair/weld/orient/fill holes, solidBetween, sliceSolid for sections), `cleanup.js` (OVERKILL duplicates) and `boolean.js` (solid booleans via Manifold; no direct import of manifold-3d — the renderer loader `manifoldload.js` bundles the WASM with esbuild `--loader:.wasm=binary`, tests call `setManifoldLoader(() => ManifoldModule())`; always `delete()` WASM objects). Put new geometry here and test it, keeping DOM/UI code in `tools.js` / `app.js` / `actions.js`.

### Adding an interactive tool (touches several files)
1. `tools.js`: `TOOL_INFO[name]` (status-bar help), handling in `onDown` / `onMove` / `onUp` / `onRight`, preview in `drawOverlay`, reset temp state in `setTool` / `cancelOp` / `hasTemp`; refuse locked layers with `lockedHit(hit)`.
2. `app.js`: icon in `ICON`, button in a `TOOLBAR` group, entry in `MENUS`, alias in `CMDS`, optional `SHORTCUTS` key (`Alt+<letter>`; check it is free), `PROMPT[name]`, an option panel branch in `renderRight()`, typed options in `execCmd`.
3. Tool options live in `S.settings` (defaults in `state.js`); edit-tool options are persisted to `localStorage['mg-edit-opts']` in `setToolOpt` and restored at startup.
4. Help line in `actions.js` `help()`, README feature row / command table.

### Road corridor (roadeng.js)
- `buildCorridor` → sections per station → `corridorSurface` (raster: daylight = marching-squares contour of the active region, bench lines = continuous templates clipped to it) → `stitchCorridor` (topology): daylight vertices on a zero-height slope sit exactly on the outermost road line with design Z (`onHinge` flag), bench lines are split at daylight, their ends refined to the exact ground crossing and inserted into the daylight as shared vertices (bench Z), free berm ends get a cap. Keep these invariants (tests sec 37, 47 & 50): no daylight × road-line crossings, no bench × daylight crossings, `corridorTIN` without breakline errors on the synthetic hills.
- `benchMode: 'abs'` (flat benches at fixed elevations) on a graded road is geometrically skewed (offset changes g/tan a per m); the panel warns (`absSkewNote`), it is not "fixed" silently.
- Abs mode with `lev.taper > 0` (`levSpec`): the first berm width = w·smoothstep(h1 / taper) so a level emerges with width 0 exactly where the hinge crosses it (extra `lvl` stations are inserted there by regula falsi); `nextLevel(z, k)` must return a strictly different level for k > 0. In `corridorSurface` level lines may cross the Voronoi bisector while their slope is the visible one (fill = highest, cut = lowest) and still inside the active region; `stitchCorridor` step 3b joins same-level free ends (ray corner / extend-to-body / trim at crossing), then rounds + Chaikin-smooths level lines (Z constant), and a second stitch pass (`joinTol: 0, smoothLevels: false`) re-cleans daylight contacts.
- Abs mode with taper > 0: level lines are NOT per-station template lines but **contours of the combined design surface** (`levelContours` in `corridorSurface`): quads between same-code points of consecutive stations (+ 8 m virtual stations past both ends) are rasterised, cut = min, fill = max; CREST@L = contour L − 0.02, TOE@L = L + 0.02, crossings refined by bisection on the exact quad surface (`evalAll`). The same min/max surface feeds PHI → the daylight matches the lines on inside corners. Contours are clipped by the active region, ground, and a hinge gap of 0.25 m face height (`HG`), and ends near the road are joined to the zero-width emergence points (`EM`). Contours of one function cannot cross → no hooks / sharp tips / crossing breaklines at inside corners (sec 50). Taper 0 (old behaviour) keeps template lines (+ `removeLoops`).
- `smoothProfile(S, Z, Ls, G)` (Whittaker, ends pinned, then `gradeClip`) is the cure for wavy flat (abs) benches on a sawtooth profile; roadui `cfg.profSmooth` (default 0) + `profWaves` hint. Pushing bench lines outward to straighten them was tried and rejected: on hills about as steep as the overall slope the daylight runs away (+14–44 % volume).
- Point expressions live in `expr.js` (pure; `compileExpr`, `pointEnv`, `descTemplate` for `{expr:dec}` templates, `evalPointEdits` = the PTEXPR dialog's evaluation incl. the `no` counter); `actions.js` re-exports `compileExpr` for `attrtable.js`.

### Conventions worth knowing
- Snap/Z semantics matter to users (mining): new point-producing features should respect snap results and offer explicit Z rules where ambiguous (e.g. "ikut kemiringan / tetap / dari batas", MV's "ikut snap / tetap / DTM").
- Stacked/coincident vertices are common (crest/toe at the same XY); use the existing candidate pickers instead of taking the first hit.
- Each layer can be linked to its own file (Surpac-style, `layerfile.js`); "dirty" state is tracked per layer and per DTM.
- `tools/surpac_data_studio_pro_v3.py` is an optional Python helper launched via `py:run`, not part of the build.

## Bahasa tampilan (i18n, bertahap)
- `src/js/i18n.js`: `t(teksIndonesia, vars?)` — teks Indonesia adalah kunci; kamus per bahasa di `src/js/lang/<kode>.js` (sekarang `en`). Teks yang belum ada di kamus tampil apa adanya (Indonesia). Bahasa disimpan di `localStorage['mg-lang']`; ganti bahasa memanggil `setLang()` + `emit('lang')` → `rebuildLangUI()` di app.js membangun ulang menubar & toolbar. Di app.js fungsi ini diimpor sebagai `tr` (nama `t` sering dipakai variabel lokal).
- Data `MENUS` / `TOOLBAR` tetap berbahasa Indonesia (juga kunci tampil/sembunyi toolbar `dataset.name`); terjemahan dilakukan saat ditampilkan.
- `node scripts/i18n-extract.mjs en` mencetak teks yang belum diterjemahkan (isi MENUS/TOOLBAR + semua `t('…')` / `tr('…')` literal). Uji akurasi sec 46 gagal bila ada yang belum masuk kamus — setiap teks baru yang dibungkus `t()` wajib ditambahkan ke `lang/en.js`.
- Alias perintah (L, PL, SOLID2, …) tidak diterjemahkan. Format angka tetap id-ID sampai tahap 7.
- Sejak tahap 2 ada terjemahan otomatis teks layar: `startAutoTranslate()` (MutationObserver di `document.body`) menerjemahkan setiap teks node / atribut `title`/`placeholder` yang PERSIS sama dengan kunci kamus, plus `PATTERNS` (regex) di kamus untuk teks campuran angka (mis. "12 segmen • 340 titik"). Jadi teks di template HTML (panel, dialog) cukup ditambahkan ke kamus — tidak perlu dibungkus `t()`. Teks dalam satu node yang tercampur nilai dinamis butuh pola. Data pengguna jangan diterjemahkan: bungkus dengan `.lname` atau `data-noi18n` (sudah: daftar layer/DTM/citra, isi tabel atribut). Teks di kanvas (legenda penampang, overlay peta) tidak ikut.
- Cara menambah terjemahan per tahap: jalankan aplikasi dalam bahasa Indonesia, kumpulkan teks yang tampil (TreeWalker atas panel / dialog yang dibuka), saring yang belum ada di kamus, terjemahkan, lalu jalankan ulang dalam bahasa Inggris dan cari teks yang masih Indonesia.
- Progres: **Tahap 1–3 selesai** (tahap 3: semua dialog & toast `actions.js` — impor/ekspor, DTM, kontur, volume & laporan di layar, style, pengaturan, bantuan `help()`, offset/putar/skala/cermin, citra, overlay, boundary; kamus ±2130 teks + ±265 pola. Pola tahap 3 dibuat otomatis dari template literal `${…}`: entri `[regex, pengganti, 1, literal]` — `1` = isi grup yang persis kunci kamus ikut diterjemahkan (mis. "disalin & "), `literal` = saringan `includes()` sebelum regex; pola diurutkan dari teks statis terpanjang agar pola umum seperti "{1} ({2} string)" kalah oleh yang spesifik). Tahap 2: panel kiri & Properti untuk semua alat, status bar, baris perintah & prompt, deskripsi perintah CMDS, TOOL_INFO, index.html; kamus ±930 teks + pola angka).
- Riwayat: **Tahap 1 selesai** (fondasi, menubar & isi menu, toolbar & tooltip, kelompok toolbar, Cari perintah, pilihan bahasa di Tampilan & Pengaturan). Berikutnya: Tahap 4 alat & solid (`tools.js`, `solidui.js`, `triedit.js`, `cleanupui.js`, `section.js`), Tahap 5 desain & jalan, Tahap 6 layout/atribut/Data Studio (tandai sel data dengan data-noi18n)/jendela overlay (`ovpanel.js`)/konversi (`convert.js`)/style (`styles.js`)/update/lisensi, Tahap 7 laporan PDF/CSV/TXT + format angka + README Inggris.

