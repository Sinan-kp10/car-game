import { loadWasmModule, type BuiltChunk } from "./core.ts";

export type WorkerRequest = {
  type: "init"; module: WebAssembly.Module; mainHeights: Float32Array;
  mtnHeights: Float32Array; indices: Uint16Array; n: number; mtnRows: number; size: number; step: number;
} | { type: "chunk"; id: number; key: string; xOff: number; zOff: number; isNorth: boolean; b: number; mats: Float32Array };
type Meta = { sand: Float32Array; tracks: Float32Array };
type Job = Meta & { id: number; key: string; cx: number; cz: number; xOff: number; zOff: number; isNorth: boolean; b: number; mats: Float32Array; distSq: number; canceled: boolean };
type Slot = { worker: Worker; ready: boolean; job?: Job };
const MAX_CACHE = 24, MAX_QUEUE = 16;

// Output and its material attributes share one bounded cache and one lifecycle.
export class TerrainWorkerPool {
  private slots: Slot[] = [];
  private queue: Job[] = [];
  private inFlight = new Set<string>();
  private cache = new Map<string, { chunk: BuiltChunk & Meta; cx: number; cz: number }>();
  private nextId = 1;
  private started = false;
  private disposed = false;
  private initArgs: [Float32Array, Float32Array, Uint16Array, number, number, number, number];
  constructor(main: Float32Array, mountain: Float32Array, indices: Uint16Array, n: number, rows: number, size: number, step: number) {
    this.initArgs = [main, mountain, indices, n, rows, size, step];
  }
  start() {
    if (this.started || this.disposed) return;
    this.started = true;
    if (typeof Worker === "undefined" || typeof WebAssembly === "undefined") return;
    const cores = navigator.hardwareConcurrency || 2;
    const memory = (navigator as Navigator & { deviceMemory?: number }).deviceMemory ?? 4;
    void this.boot(cores <= 4 || memory <= 4 ? 1 : 2);
  }
  private async boot(count: number) {
    try {
      const module = await loadWasmModule();
      if (!module || this.disposed) return;
      const [main, mountain, indices, n, mtnRows, size, step] = this.initArgs;
      for (let i = 0; i < count; i++) {
        const worker = new Worker(new URL("./terrain-worker.ts", import.meta.url), { type: "module" });
        const slot: Slot = { worker, ready: false };
        const fail = () => {
          if (slot.job) this.inFlight.delete(slot.job.key);
          slot.job = undefined; slot.ready = false; worker.terminate();
          this.pump();
        };
        worker.onerror = fail;
        worker.onmessage = ({ data }) => {
          if (this.disposed) return;
          if (data.type === "ready") { slot.ready = true; this.pump(); return; }
          if (data.type === "error") { fail(); return; }
          const job = slot.job;
          if (data.type !== "result" || !job || data.id !== job.id) return;
          this.inFlight.delete(job.key); slot.job = undefined;
          if (data.ok && !job.canceled) {
            if (this.cache.size >= MAX_CACHE) this.cache.delete(this.cache.keys().next().value!);
            this.cache.set(job.key, { cx: job.cx, cz: job.cz, chunk: {
              positions: data.positions, colors: data.colors, normals: data.normals, sphere: data.sphere,
              sand: job.sand, tracks: job.tracks,
            } });
          }
          this.pump();
        };
        this.slots.push(slot);
        const mainHeights = main.slice(), mtnHeights = mountain.slice(), indexCopy = indices.slice();
        worker.postMessage({ type: "init", module, mainHeights, mtnHeights, indices: indexCopy, n, mtnRows, size, step } satisfies WorkerRequest,
          [mainHeights.buffer, mtnHeights.buffer, indexCopy.buffer]);
      }
    } catch { this.dispose(); }
  }
  private pump() {
    for (const slot of this.slots) {
      if (!slot.ready || slot.job) continue;
      const job = this.queue.shift();
      if (!job) break;
      slot.job = job;
      slot.worker.postMessage({ type: "chunk", id: job.id, key: job.key, xOff: job.xOff, zOff: job.zOff, isNorth: job.isNorth, b: job.b, mats: job.mats } satisfies WorkerRequest, [job.mats.buffer]);
    }
  }
  has(key: string) { return this.cache.has(key) || this.inFlight.has(key); }
  accepts(key: string, distSq: number) {
    return !this.disposed && !this.has(key) && this.slots.some(s => s.ready) &&
      (this.queue.length < MAX_QUEUE || distSq < this.queue[this.queue.length - 1].distSq);
  }
  take(key: string): (BuiltChunk & Meta) | null {
    const hit = this.cache.get(key);
    this.cache.delete(key);
    // A main-thread build supersedes any queued/in-flight copy of this chunk.
    this.dropQueued(j => j.key === key);
    for (const slot of this.slots) if (slot.job?.key === key) slot.job.canceled = true;
    return hit?.chunk ?? null;
  }
  prefetch(key: string, cx: number, cz: number, xOff: number, zOff: number, isNorth: boolean, b: number, mats: Float32Array, sand: Float32Array, tracks: Float32Array, distSq: number) {
    if (!this.accepts(key, distSq)) return;
    if (this.queue.length >= MAX_QUEUE) this.inFlight.delete(this.queue.pop()!.key);
    this.inFlight.add(key);
    this.queue.push({ id: this.nextId++, key, cx, cz, xOff, zOff, isNorth, b, mats, sand, tracks, distSq, canceled: false });
    this.queue.sort((a,b) => a.distSq - b.distSq);
    this.pump();
  }
  private dropQueued(test: (job: Job) => boolean) {
    for (let i = this.queue.length - 1; i >= 0; i--) if (test(this.queue[i])) {
      this.inFlight.delete(this.queue[i].key); this.queue.splice(i, 1);
    }
  }
  prune(x: number, z: number, radius: number) {
    const far = (p: { cx: number; cz: number }) => (p.cx-x)**2+(p.cz-z)**2 > radius**2;
    this.dropQueued(far);
    for (const [key, entry] of this.cache) if (far(entry)) this.cache.delete(key);
    for (const slot of this.slots) if (slot.job && far(slot.job)) slot.job.canceled = true;
  }
  cancelAll() {
    this.dropQueued(() => true); this.cache.clear();
    for (const slot of this.slots) if (slot.job) slot.job.canceled = true;
  }
  get activeWorkers() { return this.slots.reduce((n,s) => n + Number(s.ready), 0); }
  dispose() {
    this.disposed = true; this.cancelAll();
    for (const slot of this.slots) slot.worker.terminate();
    this.slots.length = 0; this.inFlight.clear();
  }
}
