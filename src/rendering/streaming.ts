import { Frustum, Matrix4, Sphere, Vector3, type PerspectiveCamera } from "three";

export class StreamView {
  readonly position = new Vector3();
  readonly direction = new Vector3();
  private frustum = new Frustum();
  private matrix = new Matrix4();
  private bounds = new Sphere();

  update(camera: PerspectiveCamera) {
    this.position.copy(camera.position);
    this.direction.set(0, 0, -1).applyQuaternion(camera.quaternion);
    this.frustum.setFromProjectionMatrix(this.matrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
  }

  sees(bounds: Sphere, padding = 0) {
    this.bounds.copy(bounds);
    this.bounds.radius += padding;
    return this.frustum.intersectsSphere(this.bounds);
  }

  priority(x: number, z: number, vehicleDistanceSq: number, bounds?: Sphere) {
    // Keep the immediate ring ahead of far work, even when looking backwards.
    if (vehicleDistanceSq < 80 ** 2) return 1;
    if (bounds && this.sees(bounds, 12)) return .64;
    const dx = x - this.position.x, dz = z - this.position.z;
    const ahead = dx * this.direction.x + dz * this.direction.z;
    return ahead > .45 * Math.hypot(dx, dz) ? .82 : 1.22;
  }
}

type ChunkJob = {
  x: number;
  z: number;
  built: boolean;
  build: () => (() => void) | void;
  unload?: () => void;
  range?: () => number;
  bounds?: Sphere;
};

// Road surveys and collision descriptions remain available globally. Only
// renderable chunk buffers near the driver are built, kept, and unloaded with
// hysteresis so GPU memory stays bounded across the entire map.
export class WorldStream {
  private jobs: ChunkJob[] = [];
  private resident = new Set<ChunkJob>();
  private idleX = Infinity;
  private idleZ = Infinity;
  private idleRadius = 0;
  revision = 0;
  loaded = 0;

  add(x: number, z: number, build: () => (() => void) | void, range?: () => number, bounds?: Sphere) {
    this.jobs.push({ x, z, built: false, build, range, bounds });
    this.idleX = Infinity;
  }

  private nearest(px: number, pz: number, radius: number, aheadX = px, aheadZ = pz, view?: StreamView) {
    let best: ChunkJob | undefined,
      distance = Infinity;
    for (const job of this.jobs) {
      if (job.built) continue;
      const d = (px - job.x) ** 2 + (pz - job.z) ** 2;
      if (d >= Math.min(radius, job.range?.() ?? radius) ** 2) continue;
      const score = (d * .7 + ((aheadX - job.x) ** 2 + (aheadZ - job.z) ** 2) * .3) *
        (view?.priority(job.x, job.z, d, job.bounds) ?? 1);
      if (score < distance) {
        best = job;
        distance = score;
      }
    }
    return best;
  }

  step(
    p: Vector3,
    radius: number,
    vx = 0,
    vz = 0,
    unloadRadius = radius + Math.max(96, radius * 0.35),
    maxLoadMs = 3.0,
    view?: StreamView,
  ) {
    const speed = Math.hypot(vx, vz);
    const look = speed > 0.5 ? Math.min(90, speed * 2.8) : 0;
    const lx = look ? p.x + (vx / speed) * look : p.x;
    const lz = look ? p.z + (vz / speed) * look : p.z;
    const loadBudget = speed > 14 ? 2 : 1;
    const t0 = performance.now();
    let changed = false;
    const reach = radius + look;
    // A rotation only changes scoring. Once every eligible job is built, wait
    // for movement or a larger predictive range before scanning them again.
    const covered = reach === this.idleRadius && (p.x - this.idleX) ** 2 + (p.z - this.idleZ) ** 2 < 1;

    for (let i = 0; !covered && i < loadBudget; i++) {
      if (i > 0 && performance.now() - t0 >= maxLoadMs) break;
      const job = this.nearest(p.x, p.z, reach, lx, lz, view);
      if (!job) {
        this.idleX = p.x;
        this.idleZ = p.z;
        this.idleRadius = reach;
        break;
      }
      const cleanup = job.build();
      job.unload = typeof cleanup === "function" ? cleanup : undefined;
      job.built = true;
      if (job.unload) this.resident.add(job);
      this.loaded++;
      this.revision++;
      changed = true;
    }

    // Unload at most 1 distant chunk per frame outside the hysteresis margin
    // so GC and GPU buffer teardown never stack with chunk loading spikes.
    const unloadSq = unloadRadius * unloadRadius;
    for (const job of this.resident) {
      const dSq = (p.x - job.x) ** 2 + (p.z - job.z) ** 2;
      if (dSq > Math.min(unloadSq, ((job.range?.() ?? unloadRadius) + 64) ** 2)) {
        const fn = job.unload!;
        job.unload = undefined;
        job.built = false;
        this.resident.delete(job);
        this.idleX = Infinity;
        fn();
        this.loaded--;
        this.revision++;
        changed = true;
        break;
      }
    }

    return changed;
  }

  async warm(
    p: Vector3,
    radius: number,
    progress: (done: number, total: number) => void,
  ) {
    const total = this.jobs.filter(
      (j) => !j.built && (j.x - p.x) ** 2 + (j.z - p.z) ** 2 < Math.min(radius, j.range?.() ?? radius) ** 2,
    ).length;
    let done = 0;
    progress(done, total);
    let started = performance.now(), jobsThisFrame = 0;
    for (;;) {
      const job = this.nearest(p.x, p.z, radius);
      if (!job) break;
      const cleanup = job.build();
      job.unload = typeof cleanup === "function" ? cleanup : undefined;
      job.built = true;
      if (job.unload) this.resident.add(job);
      this.loaded++;
      this.revision++;
      progress(++done, total);
      // Keep the loading screen responsive without charging a whole refresh
      // interval for each inexpensive chunk.
      if (++jobsThisFrame >= 4 || performance.now() - started >= 3) {
        await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
        started = performance.now();
        jobsThisFrame = 0;
      }
    }
  }
}
