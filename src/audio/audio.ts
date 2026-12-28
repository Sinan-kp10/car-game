import type { Drive } from "../vehicle/drive";
export class AudioBus {
  ctx = new AudioContext();
  master = this.ctx.createGain();
  noise = (() => {
    const buffer = this.ctx.createBuffer(
      1,
      this.ctx.sampleRate * 3,
      this.ctx.sampleRate,
    );
    const samples = buffer.getChannelData(0);
    for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;
    return buffer;
  })();
  channel(hz: number, osc?: OscillatorType) {
    const c = this.ctx,
      g = c.createGain(),
      filter = c.createBiquadFilter();
    filter.frequency.value = hz;
    filter.Q.value = 0.4;
    filter.connect(g).connect(this.master);
    g.gain.value = 0;
    if (osc) {
      const o = c.createOscillator();
      o.type = osc;
      o.connect(filter);
      o.start();
      return { g: g.gain, f: o.frequency };
    }
    const s = c.createBufferSource();
    s.buffer = this.noise;
    s.loop = true;
    s.connect(filter);
    s.start();
    return { g: g.gain, f: filter.frequency };
  }
  motor = this.channel(315, "sawtooth");
  bass = this.channel(124, "triangle");
  road = this.channel(800);
  wind = this.channel(390);
  rain = this.channel(3200);
  vehicles = this.channel(180, "triangle");
  trafficBed = this.channel(520);
  // Persistent dual-diaphragm horn voices: no restart or allocation on repeats.
  hornLow = this.channel(1900, "sawtooth");
  hornHigh = this.channel(2300, "sawtooth");
  hornHeld = false;
  setHorn(held: boolean, volume = 1, inside = false) {
    this.hornHeld = held;
    const t = this.ctx.currentTime;
    for (const [voice, hz, level] of [
      [this.hornLow, 370, 0.075],
      [this.hornHigh, 440, 0.055],
    ] as const) {
      voice.f.value = hz;
      voice.g.cancelAndHoldAtTime(t);
      voice.g.setTargetAtTime(
        held ? level * volume * (inside ? 0.56 : 1) : 0,
        t,
        held ? 0.012 : 0.025,
      );
    }
  }
  horn = 0;
  bird = 0;
  gear = 1;
  knock = 0;
  constructor() {
    this.master.connect(this.ctx.destination);
  }
  tone(f = 480, v = 0.04, length = 0.09, end = f * 0.55, pan = 0) {
    const c = this.ctx,
      o = c.createOscillator(),
      g = c.createGain(),
      t = c.currentTime;
    o.frequency.value = f;
    o.frequency.exponentialRampToValueAtTime(end, t + length);
    g.gain.value = v;
    g.gain.exponentialRampToValueAtTime(0.0001, t + length);
    const spatial = c.createStereoPanner();
    spatial.pan.value = pan;
    o.connect(g).connect(spatial).connect(this.master);
    o.onended = () => {
      o.disconnect();
      g.disconnect();
      spatial.disconnect();
    };
    o.start();
    o.stop(t + length);
  }
  stop() {
    this.setHorn(false);
    for (const a of [
      this.motor,
      this.bass,
      this.road,
      this.wind,
      this.rain,
      this.vehicles,
      this.trafficBed,
    ])
      a.g.setTargetAtTime(0, this.ctx.currentTime, 0.03);
  }
  mix(d: Drive, e: number, a: number, inside: boolean) {
    if (inside) {
      a *= 0.65;
      e *= 0.87;
    }
    const t = this.ctx.currentTime,
      v = Math.min(1, Math.abs(d.speed) / 18);
    const set = (p: AudioParam, x: number) => p.setTargetAtTime(x, t, 0.048);
    let loud = 0,
      hz = 100;
    for (const c of d.traffic?.active ?? []) {
      const level =
        (0.15 + c.speed * 0.072) /
        (1 + c.p.distanceToSquared(d.position) / 120);
      if (level > loud) {
        loud = level;
        hz =
          (c.kind === 2 ? 152 : c.kind === 1 || c.kind === 3 ? 46 : 83) +
          c.speed * 5;
      }
      if (c.braking && level > 0.16 && c.speed > 2 && t > this.horn) {
        this.horn = t + 17;
        const q = d.rotation,
          dx = c.p.x - d.position.x,
          dz = c.p.z - d.position.z;
        const pan = Math.max(
          -1,
          Math.min(
            1,
            (dx * (1 - 2 * (q.y * q.y + q.z * q.z)) +
              dz * 2 * (q.x * q.z - q.w * q.y)) /
              Math.max(1, Math.hypot(dx, dz)),
          ),
        );
        const pitch = c.kind === 1 || c.kind === 3 ? 0.77 : 1;
        this.tone(
          402 * pitch,
          0.036 * a * Math.min(1, level),
          0.19,
          396 * pitch,
          pan,
        );
        this.tone(
          332 * pitch,
          0.026 * a * Math.min(1, level),
          0.18,
          330 * pitch,
          pan,
        );
      }
    }
    set(this.vehicles.f, hz);
    set(this.vehicles.g, loud * 0.23 * a);
    set(
      this.trafficBed.g,
      a *
        (Math.min(1, Math.max(0, (d.position.z - 1600) / 240)) * 0.097 +
          loud * 0.12),
    );
    set(this.motor.f, d.rpm / 15);
    set(this.bass.f, d.rpm / 30);
    set(this.motor.g, (0.052 + 0.122 * d.throttle) * e);
    set(this.bass.g, (inside ? 0.205 : 0.18) * e);
    const wheel = d.wheels.find((w) => w.contact);
    set(
      this.road.f,
      d.braking
        ? 2300
        : wheel
          ? {
              asphalt: 670,
              deep: 359,
              clay: 485,
              sand: 780,
              gravel: 1560,
              concrete: 920,
              grass: 860,
              dirt: 1230,
              mud: 452,
              water: 3500,
              rock: 1700,
              wood: 330,
            }[wheel.kind]
          : 300,
    );
    set(this.road.g, wheel ? v * 0.34 * e : 0);
    set(this.wind.g, a * (inside ? 0.42 : 1) * (0.093 + v * 0.36));
    set(this.rain.g, d.wet * 0.18 * a);
    if (this.gear !== d.gear) {
      this.tone(121, 0.13 * e, 0.17);
      this.gear = d.gear;
    }
    if (d.impact > 0.48 && t > this.knock) {
      this.tone(85, 0.19 * e, 0.22, 32);
      this.knock = t + 0.22;
    }
    if (t > this.bird) {
      this.tone(2440, 0.022 * a, 0.28, 3300);
      this.bird = t + 2 + Math.random() * 7;
    }
  }
}
