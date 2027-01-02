// Zero-dependency Rust/WASM compute kernel loader (Phase 1 + Phase 2).
// Falls back cleanly to TypeScript when WASM is unavailable (e.g., Node tests).

type CoreExports = {
  memory: WebAssembly.Memory;
  alloc_f32: (len: number) => number;
  free_f32: (ptr: number, len: number) => void;
  march_basin: (
    depthsPtr: number,
    nx: number,
    nz: number,
    width: number,
    length: number,
    closed: number,
  ) => number;
  positions_ptr: () => number;
  depths_out_ptr: () => number;
  set_heightfields: (
    mainPtr: number,
    mainLen: number,
    mtnPtr: number,
    mtnLen: number,
    n: number,
    mtnRows: number,
    size: number,
    step: number,
  ) => void;
  build_terrain_chunk: (
    xOff: number,
    zOff: number,
    isNorth: number,
    b: number,
    matsPtr: number,
    indicesPtr: number,
    indicesLen: number,
  ) => number;
  chunk_pos_ptr: () => number;
  chunk_col_ptr: () => number;
  chunk_norm_ptr: () => number;
  chunk_sphere_ptr: () => number;
};

let core: CoreExports | null = null;
let loadPromise: Promise<boolean> | null = null;
let modulePromise: Promise<WebAssembly.Module | null> | null = null;
let inputPtr = 0;
let inputCap = 0;
let matPtr = 0;
let matCap = 0;
let idxPtr = 0;
let idxCap = 0;
let lastIndicesRef: Uint16Array | null = null;
let heightfieldsReady = false;

// Main thread and worker pool share one fetch/compile. Workers receive the
// compiled module through structured clone and keep independent linear memory.
export function loadWasmModule(): Promise<WebAssembly.Module | null> {
  return modulePromise ??= (async () => {
    try {
      const response = await fetch("./wasm/trailforge_core.wasm");
      return response.ok ? await WebAssembly.compile(await response.arrayBuffer()) : null;
    } catch { return null; }
  })();
}

export function loadWasmCore(module?: WebAssembly.Module): Promise<boolean> {
  if (core) return Promise.resolve(true);
  if (loadPromise) return loadPromise;
  loadPromise = (async () => {
    try {
      const compiled = module ?? await loadWasmModule();
      if (!compiled) return false;
      const instance = await WebAssembly.instantiate(compiled, {});
      core = instance.exports as unknown as CoreExports;
      return true;
    } catch {
      core = null;
      return false;
    }
  })();
  return loadPromise;
}

/**
 * Uploads the terrain heightfields into WASM linear memory once at startup so
 * subsequent terrain chunk builds require zero height data copying.
 */
export function uploadHeightfieldsWasm(
  mainHeights: Float32Array,
  mtnHeights: Float32Array,
  n: number,
  mtnRows: number,
  size: number,
  step: number,
): boolean {
  if (!core) return false;
  const mPtr = core.alloc_f32(mainHeights.length);
  const nPtr = core.alloc_f32(mtnHeights.length);
  new Float32Array(core.memory.buffer, mPtr, mainHeights.length).set(mainHeights);
  new Float32Array(core.memory.buffer, nPtr, mtnHeights.length).set(mtnHeights);
  core.set_heightfields(
    mPtr,
    mainHeights.length,
    nPtr,
    mtnHeights.length,
    n,
    mtnRows,
    size,
    step,
  );
  // Temporary transfer buffers are now copied inside Rust's resident Vecs.
  core.free_f32(nPtr, mtnHeights.length);
  core.free_f32(mPtr, mainHeights.length);
  heightfieldsReady = true;
  return true;
}

/**
 * Builds packed chunk positions, slope-blended RGB colors, smooth unit vertex
 * normals, and bounding sphere in a single JS->WASM call.
 */
export type BuiltChunk = {
  positions: Float32Array;
  colors: Float32Array;
  normals: Float32Array;
  sphere: [number, number, number, number];
};

export function buildTerrainChunkWasm(
  xOff: number,
  zOff: number,
  isNorth: boolean,
  b: number,
  mats: Float32Array,
  indices: Uint16Array,
): BuiltChunk | null {
  if (!core || !heightfieldsReady) return null;
  if (mats.length > matCap) {
    if (matPtr) core.free_f32(matPtr, matCap);
    matCap = mats.length;
    matPtr = core.alloc_f32(matCap);
  }
  const idxF32Len = Math.ceil(indices.byteLength / 4);
  if (idxF32Len > idxCap) {
    if (idxPtr) core.free_f32(idxPtr, idxCap);
    idxCap = idxF32Len;
    idxPtr = core.alloc_f32(idxCap);
  }
  new Float32Array(core.memory.buffer, matPtr, mats.length).set(mats);
  if (indices !== lastIndicesRef) {
    new Uint16Array(core.memory.buffer, idxPtr, indices.length).set(indices);
    lastIndicesRef = indices;
  }
  const vcount = core.build_terrain_chunk(
    xOff,
    zOff,
    isNorth ? 1 : 0,
    b,
    matPtr,
    idxPtr,
    indices.length,
  );
  if (!vcount) return null;
  const buf = core.memory.buffer;
  const sp = new Float32Array(buf, core.chunk_sphere_ptr(), 4);
  return {
    positions: new Float32Array(buf, core.chunk_pos_ptr(), vcount * 3).slice(),
    colors: new Float32Array(buf, core.chunk_col_ptr(), vcount * 3).slice(),
    normals: new Float32Array(buf, core.chunk_norm_ptr(), vcount * 3).slice(),
    sphere: [sp[0], sp[1], sp[2], sp[3]],
  };
}

/**
 * Runs marching-triangles water-basin triangulation in WASM over a flat depth
 * grid in a single boundary call.
 */
export function marchBasinWasm(
  depths: Float32Array,
  nx: number,
  nz: number,
  width: number,
  length: number,
  closed: boolean,
): { positions: Float32Array; waterDepth: Float32Array } | null {
  if (!core) return null;
  if (depths.length > inputCap) {
    if (inputPtr) core.free_f32(inputPtr, inputCap);
    inputCap = Math.max(depths.length, inputCap * 2 || 4096);
    inputPtr = core.alloc_f32(inputCap);
  }
  new Float32Array(core.memory.buffer, inputPtr, depths.length).set(depths);
  const count = core.march_basin(
    inputPtr,
    nx,
    nz,
    width,
    length,
    closed ? 1 : 0,
  );
  if (count === 0) {
    return {
      positions: new Float32Array(0),
      waterDepth: new Float32Array(0),
    };
  }
  const buf = core.memory.buffer;
  return {
    positions: new Float32Array(buf, core.positions_ptr(), count * 3).slice(),
    waterDepth: new Float32Array(buf, core.depths_out_ptr(), count).slice(),
  };
}
