// Normalized mechanical gate: 1/2 left, 3/4 center, 5/R right.
export const gearPosition = (gear: number): [number, number] =>
  gear === 0
    ? [0, 0]
    : gear === -1
      ? [1, 1]
      : [Math.floor((gear - 1) / 2) - 1, gear % 2 ? -1 : 1];
const clamp = (v: number, lo: number, hi: number) =>
  Math.max(lo, Math.min(hi, v));

const COL_PX = 96;
const THROW_PX = 95;
const NEUTRAL_Y = 0.3;
const ENGAGE_Y = 0.6;

export class HPattern {
  x = 0;
  y = 0;
  targetX = 0;
  targetY = 0;
  fallback = 0;
  private effort = 0;
  private released = false;
  private reverseEffort = 0;
  private idle = 0;
  get gear(): number | null {
    if (Math.abs(this.targetY) <= NEUTRAL_Y && Math.abs(this.y) < 0.35)
      return 0;
    if (Math.abs(this.targetY) < ENGAGE_Y) return null;
    const col = Math.round(this.targetX);
    return this.targetY < 0
      ? (col + 1) * 2 + 1
      : col === 1
        ? -1
        : (col + 1) * 2 + 2;
  }
  setGear(gear: number, snap = false) {
    [this.targetX, this.targetY] = gearPosition(gear);
    this.fallback = gear;
    this.resetResistance();
    if (snap) {
      this.x = this.targetX;
      this.y = this.targetY;
    }
  }
  private resetResistance() {
    this.effort = 0;
    this.released = false;
    this.reverseEffort = 0;
  }
  // Relative CSS pixels: 72px per half throw, 68px per column, plus a 6px detent.
  move(dx: number, dy: number, reverseAllowed = true) {
    this.idle = 0;
    const inNeutral = Math.abs(this.targetY) <= NEUTRAL_Y;
    if (!inNeutral && Math.abs(this.targetY) >= 0.99 && dy * this.targetY >= 0) {
      this.resetResistance();
      return;
    }
    const cdx = clamp(dx, -90, 90);
    const cdy = clamp(dy, -90, 90);
    if (!this.released) {
      this.effort += Math.hypot(cdx, cdy);
      if (this.effort <= 12) return;
      this.released = true;
    }
    if (inNeutral) {
      const prevX = this.targetX;
      let nextX = clamp(prevX + cdx / COL_PX, -1, 1);
      // Pause briefly at the middle column center when crossing from an outer column
      // so 1->3 shifts do not accidentally overshoot into 5.
      if (prevX !== 0 && prevX * nextX < 0) nextX = 0;
      this.targetX = nextX;
      const lane = Math.round(this.targetX);
      const nearLane = Math.abs(this.targetX - lane) <= 0.25;
      if (
        (nearLane && Math.abs(cdy) > Math.abs(cdx) * 0.65) ||
        Math.abs(cdy) > Math.abs(cdx) * 1.15
      ) {
        let nextY = clamp(this.targetY + cdy / THROW_PX, -1, 1);
        if (lane === 1 && nextY > 0.35 && !reverseAllowed) nextY = 0.35;
        if (Math.abs(nextY) > NEUTRAL_Y) this.targetX = lane;
        this.targetY = nextY;
      }
      return;
    }
    const lane = Math.round(this.targetX);
    this.targetX = lane;
    let nextY = clamp(this.targetY + cdy / THROW_PX, -1, 1);
    // Stop at the neutral channel; discard overshoot instead of crossing two slots.
    if (this.targetY * nextY <= 0) {
      this.targetY = 0;
      this.fallback = 0;
      this.reverseEffort = 0;
      return;
    }
    if (lane === 1 && nextY > 0.55) {
      if (!reverseAllowed) {
        nextY = 0.55;
        this.reverseEffort = 0;
      } else {
        const resisted = Math.min(
          55 - this.reverseEffort,
          Math.max(0, (nextY - 0.55) * THROW_PX),
        );
        this.reverseEffort += resisted;
        nextY -= resisted / THROW_PX;
      }
    }
    if (cdy < 0) this.reverseEffort = 0;
    this.targetY = nextY;
    if (Math.abs(this.targetY) >= 0.98 && cdy * this.targetY > 0) {
      this.targetY = Math.sign(this.targetY);
      this.resetResistance();
    }
  }
  tick(dt: number) {
    this.idle += dt;
    if (this.idle > 0.06) {
      if (!this.released) this.effort = 0;
      if (Math.abs(this.targetY) >= ENGAGE_Y) {
        this.targetY = Math.sign(this.targetY);
        this.targetX = Math.round(this.targetX);
      } else if (Math.abs(this.targetY) <= NEUTRAL_Y) {
        this.targetY = 0;
        this.targetX = Math.round(this.targetX);
      }
    }
    const approach = (a: number, b: number) =>
      Math.abs(a - b) < 0.006 ? b : a + (b - a) * (1 - Math.exp(-24 * dt));
    if (this.x !== this.targetX) {
      this.y = approach(this.y, 0);
      if (this.y === 0) this.x = approach(this.x, this.targetX);
    } else this.y = approach(this.y, this.targetY);
  }
}
