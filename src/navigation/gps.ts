import { routeEnabled, inMap } from "../world/expeditions.ts";
import { type Point, trails, type Trail } from "../world/network.ts";
import { ground, bridge, clamp } from "../world/map.ts";
type Node = Point & { h: number; id: number; links: Link[] };
type Link = { a: Node; b: Node; length: number; road: Trail };
type Fix = { p: Point; t: number; link: Link; d: number };
export const distanceXZ = (a: Point, b: Point) =>
  Math.hypot(a.x - b.x, a.z - b.z);
const nodes: Node[] = [],
  edges: Link[] = [],
  lookup = new Map<string, Node>();
function node(p: Point) {
  const key = Math.round(p.x * 10000) + "," + Math.round(p.z * 10000);
  const existing = lookup.get(key);
  if (existing) return existing;
  const h = bridge(p.x, p.z) ? 1.67 : ground(p.x, p.z);
  const n: Node = { id: nodes.length, x: p.x, z: p.z, h, links: [] };
  lookup.set(key, n);
  nodes.push(n);
  return n;
}
// One undirected edge per consecutive pair. Shared survey samples are junctions.
// Both original fork endpoints are exactly (0, ±280).
for (const road of trails) {
  let a = node(road.points[0]);
  for (let i = 1; i < road.points.length; i++) {
    const b = node(road.points[i]);
    const link = {
      a,
      b,
      length: Math.hypot(a.x - b.x, a.z - b.z, a.h - b.h),
      road,
    };
    a.links.push(link);
    b.links.push(link);
    edges.push(link);
    a = b;
  }
}
function project(p: Point, a: Point, b: Point) {
  const dx = b.x - a.x,
    dz = b.z - a.z;
  return clamp(
    ((p.x - a.x) * dx + (p.z - a.z) * dz) / (dx * dx + dz * dz || 1),
    0,
    1,
  );
}
function snap(p: Point) {
  let best = Infinity,
    link = edges[0],
    t = 0;
  for (let i = 0; i < edges.length; i++) {
    const e = edges[i];
    if(!routeEnabled(e.road.id) || !inMap(e.a.x,e.a.z) || !inMap(e.b.x,e.b.z)) continue;
    const
      { a, b } = e,
      f = project(p, a, b);
    const d =
      (p.x - a.x - f * (b.x - a.x)) ** 2 + (p.z - a.z - f * (b.z - a.z)) ** 2;
    if (d < best) {
      best = d;
      link = e;
      t = f;
    }
  }
  const { a, b } = link;
  return {
    link,
    t,
    d: Math.sqrt(best),
    p: { x: a.x + t * (b.x - a.x), z: a.z + t * (b.z - a.z) },
  };
}
export const junctions = nodes.filter((n) => n.links.length > 2);
const costs = new Float64Array(nodes.length),
  parent = new Int32Array(nodes.length);
type Step = Point & { remaining: number; junction: boolean };
export type Plan = { steps: Step[]; start: Fix; end: Fix; length: number };
export function plan(from: Point, to: Point): Plan | undefined {
  const start = snap(from),
    end = snap(to);
  const steps: Step[] = [];
  if (start.link !== end.link) {
    // A* with two virtual endpoints partway along their respective edges.
    const heap: { id: number; priority: number; g: number }[] = [];
    costs.fill(Infinity);
    parent.fill(-1);
    function visit(n: Node, g: number, prev: number) {
      if (g >= costs[n.id]) return;
      costs[n.id] = g;
      parent[n.id] = prev;
      const item = { id: n.id, priority: g + distanceXZ(n, end.p), g };
      let i = heap.length;
      while (i > 0) {
        const up = (i - 1) >> 1;
        if (heap[up].priority <= item.priority) break;
        heap[i] = heap[up];
        i = up;
      }
      heap[i] = item;
    }
    visit(start.link.a, start.link.length * start.t, -1);
    visit(start.link.b, start.link.length * (1 - start.t), -1);
    let cost = Infinity,
      finish = -1;
    while (heap.length) {
      const { id, g, priority } = heap[0],
        last = heap.pop()!;
      if (priority >= cost) break;
      if (heap.length) {
        let i = 0;
        while (i * 2 + 1 < heap.length) {
          let child = i * 2 + 1;
          if (
            child + 1 < heap.length &&
            heap[child + 1].priority < heap[child].priority
          )
            child++;
          if (heap[child].priority >= last.priority) break;
          heap[i] = heap[child];
          i = child;
        }
        heap[i] = last;
      }
      if (g > costs[id]) continue;
      const n = nodes[id];
      if (n === end.link.a || n === end.link.b) {
        const candidate =
          g + end.link.length * (n === end.link.a ? end.t : 1 - end.t);
        if (candidate < cost) {
          finish = id;
          cost = candidate;
        }
      }
      for (const edge of n.links)
        if(routeEnabled(edge.road.id) && inMap(edge.a.x,edge.a.z) && inMap(edge.b.x,edge.b.z)) visit(n === edge.a ? edge.b : edge.a, g + edge.length, id);
    }
    if (finish === -1) return;
    for (let i = finish; i >= 0; i = parent[i]) {
      const n = nodes[i];
      steps.push({
        x: n.x,
        z: n.z,
        remaining: cost - costs[i],
        junction: n.links.length > 2,
      });
    }
    if (distanceXZ(steps.at(-1)!, start.p) > 0.00001)
      steps.push({ ...start.p, remaining: cost, junction: false });
    steps.reverse();
  } else
    steps.push({
      ...start.p,
      remaining: Math.abs(end.t - start.t) * start.link.length,
      junction: false,
    });
  if (steps.length === 1 || distanceXZ(steps.at(-1)!, end.p) > 0.00001)
    steps.push({ ...end.p, remaining: 0, junction: false });
  return { steps, start, end, length: steps[0].remaining };
}
export class Guide {
  path?: Plan;
  goal?: Point;
  index = 0;
  remaining = 0;
  cursor = { x: 0, z: 0 };
  private since = -Infinity;
  private checked = -Infinity;
  private last = { x: 0, z: 0 };
  set(p: Point, goal: Point | undefined, now = performance.now()) {
    this.goal = goal;
    this.path = goal ? plan(p, goal) : undefined;
    this.index = 0;
    this.since = this.checked = now;
    this.last = { x: p.x, z: p.z };
    this.remaining = this.path?.length ?? 0;
    if (this.path) this.cursor = { ...this.path.start.p };
  }
  update(p: Point, now: number) {
    if (!this.goal || now - this.checked < 90) return;
    this.checked = now;
    if (distanceXZ(p, this.goal) < 4) {
      this.set(p, undefined, now);
      return "Destination reached";
    }
    if (!this.path || distanceXZ(p, this.last) < 0.5) return;
    this.last.x = p.x;
    this.last.z = p.z;
    const { steps, end } = this.path;
    let best = Infinity;
    const stop = Math.min(steps.length - 1, this.index + 36);
    for (let i = Math.max(0, this.index - 4); i < stop; i++) {
      const a = steps[i],
        b = steps[i + 1],
        t = project(p, a, b);
      const x = a.x + (b.x - a.x) * t,
        z = a.z + (b.z - a.z) * t,
        d = Math.hypot(x - p.x, z - p.z);
      if (d < best) {
        best = d;
        this.index = i;
        this.cursor.x = x;
        this.cursor.z = z;
        this.remaining = a.remaining + t * (b.remaining - a.remaining);
      }
    }
    const final =
      end.d > end.link.road.width &&
      this.remaining < 6 &&
      distanceXZ(p, this.goal) < end.d + 4;
    if (!final && best > 7 && now - this.since > 1350) {
      const goal = this.goal,
        old = this.path;
      const fix = snap(p);
      if (fix.d + 2 < best || distanceXZ(old.start.p, fix.p) > 8) {
        this.set(p, goal, now);
        return "Route recalculated";
      }
    }
  }
  turn() {
    if (!this.path) return "No connected route available";
    const { steps, end } = this.path;
    for (let i = this.index + 1; i < steps.length - 1; i++) {
      const n = steps[i],
        d = this.remaining - n.remaining;
      if (d > 220) break;
      if (!n.junction || d < 2) continue;
      let l = i - 1,
        r = i + 1;
      while (l > 0 && distanceXZ(steps[l], n) < 8) l--;
      while (r < steps.length - 1 && distanceXZ(steps[r], n) < 8) r++;
      const a = steps[l],
        b = steps[r];
      const delta =
        Math.atan2(b.z - n.z, b.x - n.x) - Math.atan2(n.z - a.z, n.x - a.x);
      const angle = Math.atan2(Math.sin(delta), Math.cos(delta));
      if (Math.abs(angle) > 0.46)
        return (angle > 0 ? "Right" : "Left") + " in " + Math.round(d) + " m";
    }
    return this.remaining < 7 && end.d > end.link.road.width
      ? "Off-road · check terrain"
      : "Continue";
  }
}
