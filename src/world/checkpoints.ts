import { selectedMap } from "./expeditions.ts";
import { trails } from "./network.ts";
import { ground } from "./map.ts";

export class RouteProgress {
  readonly map = selectedMap!;
  readonly points = this.map.checkpoints.map(([id, fraction], index) => {
    const trail = trails[id], i = Math.round((trail.points.length - 1) * fraction);
    const p = trail.points[i], ahead = trail.points[Math.min(i + 2, trail.points.length - 1)];
    return { id: index, name: trail.name, x: p.x, z: p.z,
      yaw: Math.atan2(-(ahead.x-p.x), -(ahead.z-p.z)) };
  });
  readonly visited = new Set<number>();
  current = -1;
  get spawn() { return this.current < 0 ? this.map.spawn : this.points[this.current]; }
  update(position: { x: number; y: number; z: number }, speed: number) {
    if (Math.abs(speed) > 22) return;
    const checkpoint = this.points.find(p => Math.hypot(p.x-position.x,p.z-position.z) < 7 && Math.abs(position.y-ground(p.x,p.z)-1) < 3);
    if (!checkpoint || checkpoint.id === this.current) return;
    this.current = checkpoint.id; this.visited.add(checkpoint.id);
    return checkpoint;
  }
  reset() { this.current = -1; this.visited.clear(); }
}
