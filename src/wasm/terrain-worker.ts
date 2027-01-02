// The worker uses the same validated WASM bridge as synchronous startup builds.
import { loadWasmCore, uploadHeightfieldsWasm, buildTerrainChunkWasm } from "./core.ts";
import type { WorkerRequest } from "./worker-pool.ts";
let indices: Uint16Array | undefined;
self.onmessage = async (event: MessageEvent<WorkerRequest>) => {
  const msg = event.data;
  try {
    if (msg.type === "init") {
      if (!await loadWasmCore(msg.module)) throw Error("WASM initialization failed");
      uploadHeightfieldsWasm(msg.mainHeights, msg.mtnHeights, msg.n, msg.mtnRows, msg.size, msg.step);
      indices = msg.indices;
      self.postMessage({ type: "ready" });
    } else {
      const built = indices && buildTerrainChunkWasm(msg.xOff, msg.zOff, msg.isNorth, msg.b, msg.mats, indices);
      if (!built) { self.postMessage({ type: "result", id: msg.id, key: msg.key, ok: false }); return; }
      self.postMessage({ type: "result", id: msg.id, key: msg.key, ok: true, ...built },
        { transfer: [built.positions.buffer, built.colors.buffer, built.normals.buffer] });
    }
  } catch {
    self.postMessage(msg.type === "init" ? { type: "error" } : { type: "result", id: msg.id, key: msg.key, ok: false });
  }
};
