import type { Vector3 } from "three";

// Road surveys and collision descriptions remain available globally. Only
// renderable chunk buffers near the driver are built/uploaded ahead of travel.
export class WorldStream {
  private jobs: { x: number; z: number; build?: () => void }[] = [];
  revision = 0;
  add(x: number, z: number, build: () => void) {
    this.jobs.push({ x, z, build });
  }
  private nearest(px: number, pz: number, radius: number) {
    let best: (typeof this.jobs)[number] | undefined,
      distance = radius * radius;
    for (const job of this.jobs)
      if (job.build) {
        const d = (px - job.x) ** 2 + (pz - job.z) ** 2;
        if (d < distance) {
          best = job;
          distance = d;
        }
      }
    return best;
  }
  step(p: Vector3, radius: number, vx = 0, vz = 0) {
    const speed = Math.hypot(vx, vz);
    const look = Math.min(60, speed * 2.2);
    const lx = speed > 0.5 ? p.x + (vx / speed) * look : p.x;
    const lz = speed > 0.5 ? p.z + (vz / speed) * look : p.z;
    const count = speed > 12 ? 2 : 1;
    let built = false;
    for (let i = 0; i < count; i++) {
      const job = this.nearest(lx, lz, radius + look);
      if (!job) break;
      const build = job.build!;
      job.build = undefined;
      build();
      this.revision++;
      built = true;
    }
    return built;
  }
  async warm(
    p: Vector3,
    radius: number,
    progress: (done: number, total: number) => void,
  ) {
    const total = this.jobs.filter(
      (j) => j.build && (j.x - p.x) ** 2 + (j.z - p.z) ** 2 < radius * radius,
    ).length;
    let done = 0;
    progress(done, total);
    while (this.step(p, radius)) {
      progress(++done, total);
      await new Promise<void>((resolve) =>
        requestAnimationFrame(() => resolve()),
      );
    }
  }
}
