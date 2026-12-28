import type { Vector3 } from "three";

// Road surveys and collision descriptions remain available globally. Only
// renderable chunk buffers near the driver are built/uploaded ahead of travel.
export class WorldStream {
  private jobs: { x: number; z: number; build?: () => void }[] = [];
  revision = 0;
  add(x: number, z: number, build: () => void) {
    this.jobs.push({ x, z, build });
  }
  private nearest(p: Vector3, radius: number) {
    let best: (typeof this.jobs)[number] | undefined,
      distance = radius * radius;
    for (const job of this.jobs)
      if (job.build) {
        const d = (p.x - job.x) ** 2 + (p.z - job.z) ** 2;
        if (d < distance) {
          best = job;
          distance = d;
        }
      }
    return best;
  }
  step(p: Vector3, radius: number) {
    const job = this.nearest(p, radius);
    if (!job) return false;
    const build = job.build!;
    job.build = undefined;
    build();
    this.revision++;
    return true;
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
