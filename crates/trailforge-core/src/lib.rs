//! Zero-dependency Rust/WASM compute kernels for TrailForge (Phase 1 + Phase 2).
//! All hot paths operate on flat linear-memory typed arrays with reusable scratch
//! buffers to eliminate per-chunk heap allocations and JS<->WASM chatter.

use std::cell::RefCell;

struct Scratch {
    connected: Vec<u8>,
    queue: Vec<usize>,
    positions: Vec<f32>,
    water_depth: Vec<f32>,
    // Phase 2: resident heightfields uploaded once at startup.
    main_heights: Vec<f32>,
    main_stride: usize,
    mtn_heights: Vec<f32>,
    mtn_rows: usize,
    mtn_stride: usize,
    grid_n: usize,
    grid_size: f32,
    grid_step: f32,
    // Phase 2: reusable terrain chunk output buffers.
    chunk_pos: Vec<f32>,
    chunk_col: Vec<f32>,
    chunk_norm: Vec<f32>,
    chunk_sphere: [f32; 4], // cx, cy, cz, r
}

impl Scratch {
    const fn new() -> Self {
        Self {
            connected: Vec::new(),
            queue: Vec::new(),
            positions: Vec::new(),
            water_depth: Vec::new(),
            main_heights: Vec::new(),
            main_stride: 0,
            mtn_heights: Vec::new(),
            mtn_rows: 0,
            mtn_stride: 0,
            grid_n: 0,
            grid_size: 0.0,
            grid_step: 1.0,
            chunk_pos: Vec::new(),
            chunk_col: Vec::new(),
            chunk_norm: Vec::new(),
            chunk_sphere: [0.0; 4],
        }
    }
}

thread_local! {
    static SCRATCH: RefCell<Scratch> = const { RefCell::new(Scratch::new()) };
}

#[inline(always)]
fn smoothstep(edge0: f32, edge1: f32, x: f32) -> f32 {
    let t = ((x - edge0) / (edge1 - edge0)).clamp(0.0, 1.0);
    t * t * (3.0 - 2.0 * t)
}

#[derive(Clone, Copy)]
struct Pt {
    x: f32,
    z: f32,
    d: f32,
}

#[inline(always)]
fn clip_triangle(verts: [Pt; 3], pos: &mut Vec<f32>, dep: &mut Vec<f32>) {
    let mut poly = [Pt { x: 0.0, z: 0.0, d: 0.0 }; 4];
    let mut len = 0usize;
    for i in 0..3 {
        let a = verts[i];
        let b = verts[(i + 1) % 3];
        let a_in = a.d > 0.0;
        let b_in = b.d > 0.0;
        if a_in {
            poly[len] = a;
            len += 1;
        }
        if a_in != b_in {
            let t = a.d / (a.d - b.d);
            poly[len] = Pt {
                x: a.x + (b.x - a.x) * t,
                z: a.z + (b.z - a.z) * t,
                d: 0.0,
            };
            len += 1;
        }
    }
    if len < 3 {
        return;
    }
    for i in 1..(len - 1) {
        for p in [poly[0], poly[i], poly[i + 1]] {
            pos.push(p.x);
            pos.push(0.0);
            pos.push(p.z);
            dep.push(if p.d > 0.0 { p.d } else { 0.0 });
        }
    }
}

#[no_mangle]
pub extern "C" fn alloc_f32(len: usize) -> *mut f32 {
    let mut buf = Vec::<f32>::with_capacity(len);
    let ptr = buf.as_mut_ptr();
    std::mem::forget(buf);
    ptr
}

#[no_mangle]
pub unsafe extern "C" fn free_f32(ptr: *mut f32, len: usize) {
    if !ptr.is_null() {
        drop(Vec::from_raw_parts(ptr, 0, len));
    }
}

// ---------------------------------------------------------------------------
// Phase 1: Marching-triangles water-basin triangulation
// ---------------------------------------------------------------------------

#[no_mangle]
pub unsafe extern "C" fn march_basin(
    depths_ptr: *const f32,
    nx: usize,
    nz: usize,
    width: f32,
    length: f32,
    closed: u32,
) -> u32 {
    if depths_ptr.is_null() || nx == 0 || nz == 0 {
        return 0;
    }
    let stride = nx + 1;
    let total = stride * (nz + 1);
    let depths = std::slice::from_raw_parts(depths_ptr, total);
    let is_closed = closed != 0;

    SCRATCH.with(|cell| {
        let mut s = cell.borrow_mut();
        s.positions.clear();
        s.water_depth.clear();

        if is_closed {
            s.connected.clear();
            s.connected.resize(total, 0);
            s.queue.clear();
            let start = ((nz as f32 * 0.5).round() as usize) * stride
                + ((nx as f32 * 0.5).round() as usize);
            if start >= total {
                return 0;
            }
            s.connected[start] = 1;
            s.queue.push(start);
            let mut at = 0;
            while at < s.queue.len() {
                let idx = s.queue[at];
                at += 1;
                if depths[idx] <= 0.0 {
                    continue;
                }
                let i = idx % stride;
                let j = idx / stride;
                if i == 0 || i == nx || j == 0 || j == nz {
                    return 0;
                }
                for next in [idx - 1, idx + 1, idx - stride, idx + stride] {
                    if s.connected[next] == 0 && depths[next] > 0.0 {
                        s.connected[next] = 1;
                        s.queue.push(next);
                    }
                }
            }
        }

        let inv_nx = width / nx as f32;
        let inv_nz = length / nz as f32;
        let hw = width * 0.5;
        let hl = length * 0.5;

        let sample = |i: usize, j: usize, connected: &[u8]| -> Pt {
            let idx = j * stride + i;
            let raw = depths[idx];
            let d = if is_closed && connected[idx] == 0 && raw > 0.0 {
                -1.0
            } else {
                raw
            };
            Pt {
                x: -hw + i as f32 * inv_nx,
                z: -hl + j as f32 * inv_nz,
                d,
            }
        };

        let Scratch {
            ref connected,
            ref mut positions,
            ref mut water_depth,
            ..
        } = *s;

        for j in 0..nz {
            for i in 0..nx {
                let a = sample(i, j, connected);
                let b = sample(i + 1, j, connected);
                let c = sample(i, j + 1, connected);
                let d = sample(i + 1, j + 1, connected);
                clip_triangle([a, c, b], positions, water_depth);
                clip_triangle([b, c, d], positions, water_depth);
            }
        }
        water_depth.len() as u32
    })
}

#[no_mangle]
pub extern "C" fn positions_ptr() -> *const f32 {
    SCRATCH.with(|cell| cell.borrow().positions.as_ptr())
}

#[no_mangle]
pub extern "C" fn depths_out_ptr() -> *const f32 {
    SCRATCH.with(|cell| cell.borrow().water_depth.as_ptr())
}

// ---------------------------------------------------------------------------
// Phase 2: Resident heightfields + batch terrain chunk geometry builder
// ---------------------------------------------------------------------------

#[no_mangle]
pub unsafe extern "C" fn set_heightfields(
    main_ptr: *const f32,
    main_len: usize,
    mtn_ptr: *const f32,
    mtn_len: usize,
    n: usize,
    mtn_rows: usize,
    size: f32,
    step: f32,
) {
    SCRATCH.with(|cell| {
        let mut s = cell.borrow_mut();
        s.main_stride = n + 1;
        s.mtn_rows = mtn_rows;
        s.mtn_stride = mtn_rows + 1;
        s.grid_n = n;
        s.grid_size = size;
        s.grid_step = step;

        s.main_heights.clear();
        if !main_ptr.is_null() && main_len > 0 {
            s.main_heights
                .extend_from_slice(std::slice::from_raw_parts(main_ptr, main_len));
        }
        s.mtn_heights.clear();
        if !mtn_ptr.is_null() && mtn_len > 0 {
            s.mtn_heights
                .extend_from_slice(std::slice::from_raw_parts(mtn_ptr, mtn_len));
        }
    });
}

#[inline(always)]
fn sample_grid(s: &Scratch, i: usize, j: isize, is_north: bool) -> f32 {
    if is_north {
        let jj = (j + s.mtn_rows as isize) as usize;
        s.mtn_heights[i * s.mtn_stride + jj]
    } else {
        s.main_heights[i * s.main_stride + j as usize]
    }
}

/// Builds packed positions, slope-blended RGB vertex colors, smooth unit vertex
/// normals, and bounding sphere for a (b+1) x (b+1) terrain chunk in a single
/// WASM call, matching src/world/world.ts verbatim.
///
/// `mats_ptr` is packed `[grass, mud, stone]` triplets of length `(b+1)*(b+1)*3`.
#[no_mangle]
pub unsafe extern "C" fn build_terrain_chunk(
    x_off: usize,
    z_off: isize,
    is_north: u32,
    b: usize,
    mats_ptr: *const f32,
    indices_ptr: *const u16,
    indices_len: usize,
) -> u32 {
    if mats_ptr.is_null() || indices_ptr.is_null() || b == 0 {
        return 0;
    }
    let side = b + 1;
    let vcount = side * side;
    let mats = std::slice::from_raw_parts(mats_ptr, vcount * 3);
    let indices = std::slice::from_raw_parts(indices_ptr, indices_len);
    let north = is_north != 0;

    SCRATCH.with(|cell| {
        let mut s = cell.borrow_mut();
        if s.main_heights.is_empty() || (north && s.mtn_heights.is_empty()) {
            return 0;
        }
        let n = s.grid_n;
        let half = s.grid_size * 0.5;
        let step = s.grid_step;
        let inv_step = 1.0 / step;
        let z_limit: isize = if north { 0 } else { n as isize };

        s.chunk_pos.resize(vcount * 3, 0.0);
        s.chunk_col.resize(vcount * 3, 0.0);
        s.chunk_norm.clear();
        s.chunk_norm.resize(vcount * 3, 0.0);

        let mut min_x = f32::INFINITY;
        let mut max_x = f32::NEG_INFINITY;
        let mut min_y = f32::INFINITY;
        let mut max_y = f32::NEG_INFINITY;
        let mut min_z = f32::INFINITY;
        let mut max_z = f32::NEG_INFINITY;

        for i in 0..side {
            let gi = x_off + i;
            let xi = gi as f32 * step - half;
            let nx_i = if gi < n { gi + 1 } else { gi - 1 };
            for j in 0..side {
                let gj = z_off + j as isize;
                let zj = gj as f32 * step - half;
                let h = sample_grid(&s, gi, gj, north);
                let nz_j = if gj < z_limit { gj + 1 } else { gj - 1 };
                let hx = sample_grid(&s, nx_i, gj, north) - h;
                let hz = sample_grid(&s, gi, nz_j, north) - h;
                let slope = (hx * hx + hz * hz).sqrt() * inv_step;

                let idx = i * side + j;
                let o = idx * 3;
                s.chunk_pos[o] = xi;
                s.chunk_pos[o + 1] = h;
                s.chunk_pos[o + 2] = zj;

                let mg = mats[o];
                let mm = mats[o + 1];
                let ms = mats[o + 2];

                let r = mg * if north { 1.0 - smoothstep(240.0, 390.0, h) * 0.65 } else { 1.0 };
                let b_slope = smoothstep(0.36, 0.8, slope);
                let b_alt = smoothstep(210.0, 370.0, h) * 0.78 * if north { mg } else { 1.0 };
                let blue = ms.max(b_slope).max(b_alt);
                s.chunk_col[o] = r;
                s.chunk_col[o + 1] = mm;
                s.chunk_col[o + 2] = blue;

                if xi < min_x { min_x = xi; }
                if xi > max_x { max_x = xi; }
                if h < min_y { min_y = h; }
                if h > max_y { max_y = h; }
                if zj < min_z { min_z = zj; }
                if zj > max_z { max_z = zj; }
            }
        }

        // Accumulate smooth triangle face normals directly from index buffer.
        for tri in indices.chunks_exact(3) {
            let a = tri[0] as usize * 3;
            let b_i = tri[1] as usize * 3;
            let c = tri[2] as usize * 3;
            let ax = s.chunk_pos[a];
            let ay = s.chunk_pos[a + 1];
            let az = s.chunk_pos[a + 2];
            let bx = s.chunk_pos[b_i];
            let by = s.chunk_pos[b_i + 1];
            let bz = s.chunk_pos[b_i + 2];
            let cx = s.chunk_pos[c];
            let cy = s.chunk_pos[c + 1];
            let cz = s.chunk_pos[c + 2];

            let cbx = cx - bx;
            let cby = cy - by;
            let cbz = cz - bz;
            let abx = ax - bx;
            let aby = ay - by;
            let abz = az - bz;

            let nx = cby * abz - cbz * aby;
            let ny = cbz * abx - cbx * abz;
            let nz = cbx * aby - cby * abx;

            s.chunk_norm[a] += nx;
            s.chunk_norm[a + 1] += ny;
            s.chunk_norm[a + 2] += nz;
            s.chunk_norm[b_i] += nx;
            s.chunk_norm[b_i + 1] += ny;
            s.chunk_norm[b_i + 2] += nz;
            s.chunk_norm[c] += nx;
            s.chunk_norm[c + 1] += ny;
            s.chunk_norm[c + 2] += nz;
        }

        let cx = (min_x + max_x) * 0.5;
        let cy = (min_y + max_y) * 0.5;
        let cz = (min_z + max_z) * 0.5;
        let mut max_r2 = 0.0f32;

        for idx in 0..vcount {
            let o = idx * 3;
            let nx = s.chunk_norm[o];
            let ny = s.chunk_norm[o + 1];
            let nz = s.chunk_norm[o + 2];
            let len = (nx * nx + ny * ny + nz * nz).sqrt();
            if len > 1e-8 {
                let inv = 1.0 / len;
                s.chunk_norm[o] = nx * inv;
                s.chunk_norm[o + 1] = ny * inv;
                s.chunk_norm[o + 2] = nz * inv;
            } else {
                s.chunk_norm[o] = 0.0;
                s.chunk_norm[o + 1] = 1.0;
                s.chunk_norm[o + 2] = 0.0;
            }
            let dx = s.chunk_pos[o] - cx;
            let dy = s.chunk_pos[o + 1] - cy;
            let dz = s.chunk_pos[o + 2] - cz;
            let r2 = dx * dx + dy * dy + dz * dz;
            if r2 > max_r2 {
                max_r2 = r2;
            }
        }
        s.chunk_sphere = [cx, cy, cz, max_r2.sqrt()];
        vcount as u32
    })
}

#[no_mangle]
pub extern "C" fn chunk_pos_ptr() -> *const f32 {
    SCRATCH.with(|cell| cell.borrow().chunk_pos.as_ptr())
}

#[no_mangle]
pub extern "C" fn chunk_col_ptr() -> *const f32 {
    SCRATCH.with(|cell| cell.borrow().chunk_col.as_ptr())
}

#[no_mangle]
pub extern "C" fn chunk_norm_ptr() -> *const f32 {
    SCRATCH.with(|cell| cell.borrow().chunk_norm.as_ptr())
}

#[no_mangle]
pub extern "C" fn chunk_sphere_ptr() -> *const f32 {
    SCRATCH.with(|cell| cell.borrow().chunk_sphere.as_ptr())
}
