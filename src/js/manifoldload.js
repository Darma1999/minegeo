// MineGeo - pemuat mesin boolean Manifold (WASM) untuk jendela aplikasi. WASM ikut ter-bundel (tanpa fetch file://).
import Module from 'manifold-3d';
import wasmBinary from 'manifold-3d/manifold.wasm';
import { setManifoldLoader } from './boolean.js';
setManifoldLoader(() => Module({ wasmBinary, locateFile: (f) => f }));
