// Device hints choose a conservative starting point; sustained measured frame
// time chooses subsequent tiers. No GPU names or rendering queries are needed.
export function initialQuality(cores = 2, memoryGB = 4) {
  return cores <= 4 || memoryGB <= 4 ? 0 : cores < 8 || memoryGB < 8 ? 1 : 2;
}

export class AdaptiveQuality {
  private elapsed = 0;
  private frames = 0;
  private goodWindows = 0;
  private cooldown = 0;
  private ceiling = 2;
  private lastUpgrade = -Infinity;
  private time = 0;
  constructor(public level: number) {}
  reset(level: number) {
    this.level = level;
    this.elapsed = this.frames = this.goodWindows = 0;
    this.cooldown = 12;
  }
  sample(seconds: number): number | null {
    if (seconds <= 0 || seconds > .25) return null;
    this.time += seconds;
    this.cooldown = Math.max(0, this.cooldown - seconds);
    this.elapsed += seconds; this.frames++;
    if (this.elapsed < 4) return null;
    const fps = this.frames / this.elapsed;
    this.elapsed = this.frames = 0;
    if (this.cooldown > 0) return null;
    if (fps < 38 && this.level > 0) {
      if (this.time - this.lastUpgrade < 40) this.ceiling = this.level - 1;
      this.reset(this.level - 1);
      return this.level;
    }
    this.goodWindows = fps > 57 ? this.goodWindows + 1 : 0;
    if (this.goodWindows >= 3 && this.level < this.ceiling) {
      this.reset(this.level + 1);
      this.cooldown = 20; this.lastUpgrade = this.time;
      return this.level;
    }
    return null;
  }
}
