// MineGeo - pemuat pembaca LAZ (laz-perf, WASM) untuk jendela utama. WASM ikut ter-bundel (tanpa fetch file://).
import createLazPerf from 'laz-perf/lib/web/laz-perf.js';
import wasmBinary from 'laz-perf/lib/web/laz-perf.wasm';
import { setLazLoader } from './pcread.js';
setLazLoader(() => createLazPerf({ wasmBinary }));
