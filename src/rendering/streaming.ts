import type { Vector3 } from "three";

type ChunkJob = {
  x: number;
  z: number;
  built: boolean;
  build: () => (() => void) | void;
  unload?: () => void;
  range?: () => number;
};

// Road surveys and collision descriptions remain available globally. Only
// renderable chunk buffers near the driver are built, kept, and unloaded with
// hysteresis so GPU memory stays bounded across the entire map.
export class WorldStream {
  private jobs: ChunkJob[] = [];
  revision = 0;
  loaded = 0;

  add(x: number, z: number, build: () => (() => void) | void, range?: () => number) {
    this.jobs.push({ x, z, built: false, build, range });
  }

  private nearest(px: number, pz: number, radius: number, aheadX = px, aheadZ = pz) {
    let best: ChunkJob | undefined,
      distance = Infinity;
    for (const job of this.jobs) {
      if (job.built) continue;
      const d = (px - job.x) ** 2 + (pz - job.z) ** 2;
      const score = d * .7 + ((aheadX - job.x) ** 2 + (aheadZ - job.z) ** 2) * .3;
      if (score < distance && d < Math.min(radius, job.range?.() ?? radius) ** 2) {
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
  ) {
    const speed = Math.hypot(vx, vz);
    const look = Math.min(90, speed * 2.8);
    const lx = speed > 0.5 ? p.x + (vx / speed) * look : p.x;
    const lz = speed > 0.5 ? p.z + (vz / speed) * look : p.z;
    const loadBudget = speed > 14 ? 2 : 1;
    const t0 = performance.now();
    let changed = false;

    for (let i = 0; i < loadBudget; i++) {
      if (i > 0 && performance.now() - t0 >= maxLoadMs) break;
      const job = this.nearest(p.x, p.z, radius + look, lx, lz);
      if (!job) break;
      const cleanup = job.build();
      job.unload = typeof cleanup === "function" ? cleanup : undefined;
      job.built = true;
      this.loaded++;
      this.revision++;
      changed = true;
    }

    // Unload at most 1 distant chunk per frame outside the hysteresis margin
    // so GC and GPU buffer teardown never stack with chunk loading spikes.
    const unloadSq = unloadRadius * unloadRadius;
    for (let i = 0; i < this.jobs.length; i++) {
      const job = this.jobs[i];
      if (!job.built || !job.unload) continue;
      const dSq = (p.x - job.x) ** 2 + (p.z - job.z) ** 2;
      if (dSq > Math.min(unloadSq, ((job.range?.() ?? unloadRadius) + 64) ** 2)) {
        const fn = job.unload;
        job.unload = undefined;
        job.built = false;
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
    for (;;) {
      const job = this.nearest(p.x, p.z, radius);
      if (!job) break;
      const cleanup = job.build();
      job.unload = typeof cleanup === "function" ? cleanup : undefined;
      job.built = true;
      this.loaded++;
      this.revision++;
      progress(++done, total);
      await new Promise<void>((resolve) =>
        requestAnimationFrame(() => resolve()),
      );
    }
  }
}
