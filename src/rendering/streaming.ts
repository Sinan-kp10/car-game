import type { Vector3 } from "three";

type ChunkJob = {
  x: number;
  z: number;
  built: boolean;
  build: () => (() => void) | void;
  unload?: () => void;
};

// Road surveys and collision descriptions remain available globally. Only
// renderable chunk buffers near the driver are built, kept, and unloaded with
// hysteresis so GPU memory stays bounded across the entire map.
export class WorldStream {
  private jobs: ChunkJob[] = [];
  revision = 0;
  loaded = 0;
  unloadedTotal = 0;

  add(x: number, z: number, build: () => (() => void) | void) {
    this.jobs.push({ x, z, built: false, build });
  }

  private nearest(px: number, pz: number, radius: number) {
    let best: ChunkJob | undefined,
      distance = radius * radius;
    for (const job of this.jobs) {
      if (job.built) continue;
      const d = (px - job.x) ** 2 + (pz - job.z) ** 2;
      if (d < distance) {
        best = job;
        distance = d;
      }
    }
    return best;
  }

  step(p: Vector3, radius: number, vx = 0, vz = 0, unloadRadius = radius + Math.max(96, radius * 0.35)) {
    const speed = Math.hypot(vx, vz);
    const look = Math.min(90, speed * 2.8);
    const lx = speed > 0.5 ? p.x + (vx / speed) * look : p.x;
    const lz = speed > 0.5 ? p.z + (vz / speed) * look : p.z;
    const loadBudget = speed > 14 ? 2 : 1;
    let changed = false;

    for (let i = 0; i < loadBudget; i++) {
      const job = this.nearest(lx, lz, radius + look);
      if (!job) break;
      const cleanup = job.build();
      job.unload = typeof cleanup === "function" ? cleanup : undefined;
      job.built = true;
      this.loaded++;
      this.revision++;
      changed = true;
    }

    // Unload at most 2 distant chunks per frame outside the hysteresis margin.
    const unloadSq = unloadRadius * unloadRadius;
    let dropped = 0;
    for (let i = 0; i < this.jobs.length && dropped < 2; i++) {
      const job = this.jobs[i];
      if (!job.built || !job.unload) continue;
      const dSq = (p.x - job.x) ** 2 + (p.z - job.z) ** 2;
      if (dSq > unloadSq) {
        const fn = job.unload;
        job.unload = undefined;
        job.built = false;
        fn();
        this.loaded--;
        this.unloadedTotal++;
        this.revision++;
        dropped++;
        changed = true;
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
      (j) => !j.built && (j.x - p.x) ** 2 + (j.z - p.z) ** 2 < radius * radius,
    ).length;
    let done = 0;
    progress(done, total);
    while (this.nearest(p.x, p.z, radius)) {
      const job = this.nearest(p.x, p.z, radius)!;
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
