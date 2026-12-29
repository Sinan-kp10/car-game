import type { Drive } from "../vehicle/drive";
import { poolAt, stream } from "../world/map.ts";
import { puddleAt } from "../rendering/surfaces";

function makeNoiseBuffer(
  ctx: AudioContext,
  seconds: number,
  color: "white" | "pink" | "brown",
) {
  const len = Math.floor(ctx.sampleRate * seconds);
  const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
  const out = buffer.getChannelData(0);
  const raw = new Float32Array(len);

  if (color === "white") {
    for (let i = 0; i < len; i++) out[i] = Math.random() * 2 - 1;
    return buffer;
  }

  if (color === "pink") {
    // Paul Kellet pink noise filter (-3 dB/oct) for natural water/air textures
    let b0 = 0,
      b1 = 0,
      b2 = 0,
      b3 = 0,
      b4 = 0,
      b5 = 0,
      b6 = 0;
    for (let i = 0; i < len; i++) {
      const w = Math.random() * 2 - 1;
      b0 = 0.99886 * b0 + w * 0.0555179;
      b1 = 0.99332 * b1 + w * 0.0750759;
      b2 = 0.969 * b2 + w * 0.153852;
      b3 = 0.8665 * b3 + w * 0.3104856;
      b4 = 0.55 * b4 + w * 0.5329522;
      b5 = -0.7616 * b5 - w * 0.016898;
      raw[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362) * 0.11;
      b6 = w * 0.115926;
    }
  } else {
    // Warm brown noise (-6 dB/oct) for deep water wake & displacement
    let last = 0;
    for (let i = 0; i < len; i++) {
      const w = Math.random() * 2 - 1;
      last = (last + 0.024 * w) / 1.024;
      raw[i] = last * 3.1;
    }
  }

  // Equal-power loop seam crossfade (200 ms) so looped buffers never click
  const fade = Math.min(
    Math.floor(ctx.sampleRate * 0.2),
    Math.floor(len * 0.1),
  );
  for (let i = 0; i < len; i++) {
    let s = raw[i];
    if (i < fade) {
      const t = i / fade;
      const tail = raw[len - fade + i];
      s = s * Math.sin(t * Math.PI * 0.5) + tail * Math.cos(t * Math.PI * 0.5);
    }
    out[i] = Math.max(-0.98, Math.min(0.98, s));
  }
  return buffer;
}

// Restore the earlier recorded car loops (domasx2, OpenGameArt, CC0).
const ENGINE_BANDS = [
  { file: "idle.wav", rpm: 850, baseRate: 1 },
  { file: "low.wav", rpm: 1650, baseRate: 1 },
  { file: "low_mid.wav", rpm: 2450, baseRate: 1 },
  { file: "mid.wav", rpm: 3350, baseRate: 1 },
  { file: "mid_high.wav", rpm: 4400, baseRate: 1 },
  { file: "high.wav", rpm: 5600, baseRate: 1 },
] as const;

export class AudioBus {
  ctx = new AudioContext();
  master = this.ctx.createGain();
  private limiter = this.ctx.createDynamicsCompressor();
  noise = makeNoiseBuffer(this.ctx, 3, "white");
  private pinkNoise = makeNoiseBuffer(this.ctx, 4, "pink");
  private brownNoise = makeNoiseBuffer(this.ctx, 4, "brown");

  channel(
    hz: number,
    osc?: OscillatorType,
    buf: AudioBuffer = this.pinkNoise,
    filterType: BiquadFilterType = "lowpass",
    q = 0.5,
  ) {
    const c = this.ctx,
      g = c.createGain(),
      filter = c.createBiquadFilter();
    filter.type = filterType;
    filter.frequency.value = hz;
    filter.Q.value = q;
    filter.connect(g).connect(this.master);
    g.gain.value = 0;
    if (osc) {
      const o = c.createOscillator();
      o.type = osc;
      o.connect(filter);
      o.start();
      return { g: g.gain, f: o.frequency, filter };
    }
    const s = c.createBufferSource();
    s.buffer = buf;
    s.loop = true;
    s.connect(filter);
    s.start();
    return { g: g.gain, f: filter.frequency, filter };
  }

  // --- Sample-Based Multi-Band SUV Engine Bus ---
  private engGain = this.ctx.createGain();
  private engFilter = this.ctx.createBiquadFilter();
  private engBody = this.ctx.createBiquadFilter();
  private engLayers: {
    src: AudioBufferSourceNode;
    gain: GainNode;
    rpm: number;
    baseRate: number;
  }[] = [];
  private engLoaded = false;

  // --- Surface, Wind & Suspension ---
  road = this.channel(800, undefined, this.pinkNoise, "lowpass", 0.45);
  wind = this.channel(390, undefined, this.pinkNoise, "lowpass", 0.4);
  private susp = this.channel(210, undefined, this.brownNoise, "lowpass", 0.7);

  // --- Multi-Layer Fluid Water Interaction ---
  private waterWake = this.channel(
    260,
    undefined,
    this.brownNoise,
    "lowpass",
    0.65,
  );
  private waterSpray = this.channel(
    1150,
    undefined,
    this.pinkNoise,
    "bandpass",
    0.8,
  );
  private waterMod = this.ctx.createOscillator();
  private waterModG = this.ctx.createGain();
  private riverAmb = this.channel(
    520,
    undefined,
    this.pinkNoise,
    "bandpass",
    0.55,
  );

  // --- Weather Rain Audio (preserved untouched) ---
  private rainGain = (() => {
    const g = this.ctx.createGain(),
      filter = this.ctx.createBiquadFilter();
    filter.frequency.value = 3200;
    filter.Q.value = 0.4;
    filter.connect(g).connect(this.master);
    g.gain.value = 0;
    return { g: g.gain, filter };
  })();
  private rainSource?: AudioBufferSourceNode;
  private stopRain(fade = 0.06) {
    const src = this.rainSource;
    if (!src) return;
    this.rainSource = undefined;
    const t = this.ctx.currentTime;
    this.rainGain.g.cancelScheduledValues(t);
    this.rainGain.g.setTargetAtTime(0, t, fade * 0.35);
    src.stop(t + fade);
    src.onended = () => src.disconnect();
  }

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

  bird = 0;
  gear = 1;
  knock = 0;

  // Smoothed state for hysteresis & zero crackling
  private rpmSmooth = 850;
  private loadSmooth = 0;
  private shiftDip = 0;
  private waterSmooth = 0;
  private depthSmooth = 0;
  private wheelInWater = [false, false, false, false];
  private wheelWaterHold = [0, 0, 0, 0];
  private lastSplashTime = -10;
  private lastEntryTime = -10;
  private activeSplashes = 0;
  private lastMixTime = 0;

  constructor() {
    const c = this.ctx;
    // Soft dynamics limiter prevents clipping across overlapping layers
    this.limiter.threshold.value = -12;
    this.limiter.knee.value = 18;
    this.limiter.ratio.value = 4.5;
    this.limiter.attack.value = 0.008;
    this.limiter.release.value = 0.16;
    this.master.connect(this.limiter).connect(c.destination);

    // Warm SUV exhaust body EQ + dynamic load-responsive lowpass
    this.engBody.type = "lowshelf";
    this.engBody.frequency.value = 140;
    this.engBody.gain.value = 1.5;

    this.engFilter.type = "lowpass";
    this.engFilter.frequency.value = 650;
    this.engFilter.Q.value = 0.65;

    this.engGain.gain.value = 0;
    this.engBody
      .connect(this.engFilter)
      .connect(this.engGain)
      .connect(this.master);

    void this.loadEngineSamples();

    // Gentle organic ripple modulation on water spray filter (avoids static hiss)
    this.waterMod.type = "sine";
    this.waterMod.frequency.value = 2.6;
    this.waterModG.gain.value = 140;
    this.waterMod.connect(this.waterModG).connect(this.waterSpray.f);
    this.waterMod.start();
  }

  private async loadEngineSamples() {
    if (this.engLoaded) return;
    this.engLoaded = true;
    const c = this.ctx;
    try {
      const layers = await Promise.all(
        ENGINE_BANDS.map(async (band) => {
          const res = await fetch(`./assets/audio/engine/${band.file}`);
          if (!res.ok) throw new Error(`HTTP ${res.status} for ${band.file}`);
          const buf = await c.decodeAudioData(await res.arrayBuffer());
          // Remove DC, balance source loudness, and overlap the wrap boundary.
          const fade = Math.min(
            Math.floor(buf.sampleRate * 0.08),
            Math.floor(buf.length / 8),
          );
          const loop = c.createBuffer(
            buf.numberOfChannels,
            buf.length - fade,
            buf.sampleRate,
          );
          let energy = 0,
            peak = 0;
          for (let ch = 0; ch < buf.numberOfChannels; ch++) {
            const data = buf.getChannelData(ch),
              out = loop.getChannelData(ch);
            let mean = 0;
            for (const value of data) mean += value;
            mean /= data.length;
            for (let i = 0; i < out.length; i++) {
              const t = i < fade ? i / fade : 1;
              out[i] =
                i < fade
                  ? (data[out.length + i] - mean) * (1 - t) +
                    (data[i] - mean) * t
                  : data[i] - mean;
              energy += out[i] * out[i];
              peak = Math.max(peak, Math.abs(out[i]));
            }
          }
          const scale = Math.min(
            0.9 / Math.max(peak, 0.001),
            2,
            0.13 /
              Math.max(
                0.001,
                Math.sqrt(energy / (loop.length * loop.numberOfChannels)),
              ),
          );
          for (let ch = 0; ch < loop.numberOfChannels; ch++) {
            const out = loop.getChannelData(ch);
            for (let i = 0; i < out.length; i++) out[i] *= scale;
          }
          const src = c.createBufferSource();
          src.buffer = loop;
          src.loop = true;
          src.playbackRate.value = band.baseRate;
          const gain = c.createGain();
          gain.gain.value = 0;
          src.connect(gain).connect(this.engBody);
          // Independent source phases avoid synchronized loop seams
          src.start(0, Math.random() * buf.duration * 0.5);
          return { src, gain, rpm: band.rpm, baseRate: band.baseRate };
        }),
      );
      this.engLayers = layers;
    } catch (err) {
      console.warn("Engine audio samples failed to load:", err);
      this.engLoaded = false;
    }
  }

  private splash(
    intensity: number,
    duration: number,
    startHz: number,
    endHz: number,
  ) {
    // Hard concurrency & cooldown cap prevents overlapping distortion/crackling
    if (this.activeSplashes >= 4 || intensity <= 0.01) return;
    const c = this.ctx,
      t = c.currentTime;
    this.activeSplashes++;

    const src = c.createBufferSource();
    src.buffer = this.pinkNoise;
    src.loop = true;

    const filter = c.createBiquadFilter();
    filter.type = "bandpass";
    filter.Q.value = 1.05;
    filter.frequency.setValueAtTime(startHz, t);
    filter.frequency.exponentialRampToValueAtTime(
      Math.max(120, endHz),
      t + duration,
    );

    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(Math.min(0.16, intensity), t + 0.018);
    g.gain.exponentialRampToValueAtTime(0.0001, t + duration);

    src.connect(filter).connect(g).connect(this.master);
    src.onended = () => {
      src.disconnect();
      filter.disconnect();
      g.disconnect();
      this.activeSplashes = Math.max(0, this.activeSplashes - 1);
    };
    src.start(t, Math.random() * 3.2);
    src.stop(t + duration + 0.02);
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
    this.stopRain(0.05);
    const t = this.ctx.currentTime;
    this.engGain.gain.setTargetAtTime(0, t, 0.035);
    for (const a of [
      this.road,
      this.wind,
      this.susp,
      this.waterWake,
      this.waterSpray,
      this.riverAmb,
    ]) {
      a.g.setTargetAtTime(0, t, 0.035);
    }
    this.waterSmooth = 0;
    this.depthSmooth = 0;
  }

  mix(d: Drive, e: number, a: number, inside: boolean) {
    if (inside) {
      a *= 0.65;
      e *= 0.87;
    }
    const t = this.ctx.currentTime;
    const dt = Math.min(
      0.1,
      Math.max(0.004, this.lastMixTime ? t - this.lastMixTime : 0.016),
    );
    this.lastMixTime = t;
    const v = Math.min(1, Math.abs(d.speed) / 18);
    const absSpeed = Math.abs(d.speed);
    const set = (p: AudioParam, x: number, tc = 0.048) =>
      p.setTargetAtTime(x, t, tc);

    // --- 1. Sample-Based Multi-Band SUV Engine Crossfading ---
    this.rpmSmooth += (d.rpm - this.rpmSmooth) * (1 - Math.exp(-dt * 11));
    const rpmNorm = Math.min(1, Math.max(0, (this.rpmSmooth - 800) / 5200));
    const targetLoad = d.selecting ? d.throttle * 0.45 : d.throttle;
    this.loadSmooth +=
      (targetLoad - this.loadSmooth) * (1 - Math.exp(-dt * 8.5));

    if (this.gear !== d.gear) {
      this.shiftDip = 0.38;
      this.gear = d.gear;
    }
    this.shiftDip = Math.max(0, this.shiftDip - dt * 2.1);

    // Only adjacent RPM recordings contribute; no layered construction-engine drone.
    if (this.engLayers.length === ENGINE_BANDS.length) {
      let band = 0;
      while (
        band < this.engLayers.length - 2 &&
        this.rpmSmooth > this.engLayers[band + 1].rpm
      )
        band++;
      const lo = this.engLayers[band],
        hi = this.engLayers[band + 1];
      const fraction = Math.max(
        0,
        Math.min(1, (this.rpmSmooth - lo.rpm) / (hi.rpm - lo.rpm)),
      );
      for (let i = 0; i < this.engLayers.length; i++) {
        const layer = this.engLayers[i];
        const weight =
          i === band
            ? Math.cos((fraction * Math.PI) / 2)
            : i === band + 1
              ? Math.sin((fraction * Math.PI) / 2)
              : 0;
        set(layer.gain.gain, weight, 0.1);
        set(
          layer.src.playbackRate,
          Math.max(
            0.86,
            Math.min(1.16, Math.pow(this.rpmSmooth / layer.rpm, 0.28)),
          ),
          0.09,
        );
      }
      const minCut = inside ? 240 : 320;
      const maxCut = inside ? 1300 : 2200;
      set(
        this.engFilter.frequency,
        minCut + rpmNorm * (maxCut - minCut) * (0.45 + 0.55 * this.loadSmooth),
        0.065,
      );
      set(this.engBody.gain, 1.5 + this.loadSmooth * 1.5, 0.08);

      const lowBoost = d.low ? 1.1 : 1;
      const engLevel =
        (0.19 + 0.07 * rpmNorm + 0.11 * this.loadSmooth) *
        lowBoost *
        (1 - this.shiftDip * 0.26) *
        e *
        (inside ? 0.86 : 1);
      set(this.engGain.gain, Math.min(0.36, engLevel), 0.055);
    }

    // --- 2. Non-Water Surface Road Noise (never jumps to 3500 Hz static!) ---
    let dryWheel: (typeof d.wheels)[number] | undefined;
    for (const w of d.wheels) {
      if (w.contact && w.kind !== "water") {
        dryWheel = w;
        break;
      }
    }
    set(
      this.road.f,
      d.braking && absSpeed > 0.8
        ? 1450
        : dryWheel
          ? {
              asphalt: 580,
              deep: 310,
              sand: 680,
              gravel: 1180,
              concrete: 760,
              grass: 720,
              dirt: 920,
              mud: 390,
              water: 480,
              rock: 1220,
              wood: 300,
            }[dryWheel.kind]
          : 280,
      0.07,
    );
    const squelch =
      dryWheel && (dryWheel.kind === "deep" || dryWheel.kind === "mud")
        ? Math.min(0.18, Math.max(v, dryWheel.slip) * 0.2)
        : 0;
    const rockRumble =
      dryWheel && dryWheel.kind === "rock"
        ? Math.min(0.15, Math.max(v, dryWheel.slip) * 0.18)
        : 0;
    set(
      this.road.g,
      dryWheel ? (v * 0.22 + squelch + rockRumble) * e : 0,
      0.065,
    );

    // --- 3. Multi-Layer Fluid Water Interaction (preserved from prior fix) ---
    let wetCount = 0;
    let totalDepth = 0;
    let puddleMax = 0;
    for (let i = 0; i < d.wheels.length; i++) {
      const w = d.wheels[i];
      let wDepth = 0;
      if (w.contact) {
        const pool = poolAt(w.point.x, w.point.z);
        if (pool && w.point.y < pool[2]) {
          wDepth = Math.max(wDepth, pool[2] - w.point.y);
        } else if (w.point.y < 0.084 || w.kind === "water") {
          wDepth = Math.max(wDepth, Math.max(0.05, 0.084 - w.point.y));
        }
        const pud = puddleAt(w.point.x, w.point.z, d.wet);
        if (pud > 0.14) puddleMax = Math.max(puddleMax, pud);
      }

      const rawWet = wDepth > 0.01;
      if (rawWet) {
        this.wheelWaterHold[i] = Math.min(0.3, this.wheelWaterHold[i] + dt);
      } else {
        this.wheelWaterHold[i] = Math.max(0, this.wheelWaterHold[i] - dt * 1.6);
      }

      const wasIn = this.wheelInWater[i];
      if (!wasIn && this.wheelWaterHold[i] >= 0.06) {
        this.wheelInWater[i] = true;
        if (absSpeed > 0.9 && t - this.lastEntryTime > 0.28) {
          this.lastEntryTime = t;
          this.splash(
            Math.min(0.15, (0.04 + v * 0.14) * e * (inside ? 0.65 : 1)),
            0.28 + Math.min(0.18, v * 0.18),
            920 + v * 620,
            260 + v * 160,
          );
        }
      } else if (wasIn && this.wheelWaterHold[i] <= 0.0) {
        this.wheelInWater[i] = false;
        if (absSpeed > 1.2 && t - this.lastSplashTime > 0.22) {
          this.lastSplashTime = t;
          this.splash(
            Math.min(0.075, (0.025 + v * 0.06) * e * (inside ? 0.55 : 1)),
            0.24,
            1050,
            340,
          );
        }
      }

      if (this.wheelInWater[i] || rawWet) {
        wetCount++;
        totalDepth += wDepth;
      }
    }

    const wetFrac = wetCount / 4;
    const avgDepth = wetCount ? Math.min(1, totalDepth / (wetCount * 0.65)) : 0;
    const moveFactor = Math.min(1, Math.max(0, (absSpeed - 0.18) / 9));

    const wTau = wetFrac > this.waterSmooth ? 0.08 : 0.26;
    this.waterSmooth +=
      (wetFrac - this.waterSmooth) * (1 - Math.exp(-dt / wTau));
    this.depthSmooth +=
      (avgDepth - this.depthSmooth) * (1 - Math.exp(-dt / 0.15));

    const wakeGain =
      this.waterSmooth *
      (0.015 * this.depthSmooth +
        moveFactor * (0.09 + 0.14 * this.depthSmooth)) *
      e *
      (inside ? 0.62 : 1);
    set(
      this.waterWake.f,
      180 + moveFactor * 360 + this.depthSmooth * 120,
      0.09,
    );
    set(this.waterWake.g, Math.min(0.22, wakeGain), 0.1);

    const puddleSpray = puddleMax * Math.min(1, absSpeed / 10) * 0.55;
    const sprayLevel =
      Math.max(this.waterSmooth * moveFactor, puddleSpray) *
      (0.04 + 0.12 * v) *
      e *
      (inside ? 0.55 : 1);
    set(this.waterSpray.g, Math.min(0.16, sprayLevel), 0.09);
    this.waterModG.gain.setTargetAtTime(100 + moveFactor * 220, t, 0.1);

    if (
      this.waterSmooth > 0.2 &&
      absSpeed > 2.4 &&
      t - this.lastSplashTime > Math.max(0.18, 0.52 - v * 0.34)
    ) {
      this.lastSplashTime = t;
      const inten =
        (0.03 + v * 0.09) *
        (0.55 + this.depthSmooth * 0.5) *
        e *
        (inside ? 0.6 : 1);
      this.splash(
        inten,
        0.2 + Math.random() * 0.16,
        1150 + v * 750,
        360 + v * 200,
      );
    }

    const riverDist = Math.abs(d.position.z - stream(d.position.x));
    const ambRiver =
      Math.max(0, 1 - riverDist / 30) ** 1.6 * 0.065 * a * (inside ? 0.5 : 1);
    set(this.riverAmb.g, ambRiver, 0.18);

    // --- 4. Suspension Articulation Feedback ---
    let maxFlex = 0;
    for (const w of d.wheels) {
      if (w.contact)
        maxFlex = Math.max(maxFlex, Math.abs(w.travel - w.previousTravel));
    }
    const flexVol =
      maxFlex > 0.004 && (v > 0.015 || d.impact > 0.1)
        ? Math.min(0.12, maxFlex * 7.5) * e
        : 0;
    set(this.susp.g, flexVol, 0.06);

    // --- 5. Wind & Preserved Weather Rain Audio ---
    set(this.wind.g, a * (inside ? 0.42 : 1) * (0.075 + v * 0.3), 0.08);
    if (d.raining > 0.005) {
      if (!this.rainSource) {
        const src = this.ctx.createBufferSource();
        src.buffer = this.noise;
        src.loop = true;
        src.connect(this.rainGain.filter);
        src.start();
        this.rainSource = src;
      }
      set(this.rainGain.g, d.raining * 0.18 * a);
    } else {
      this.stopRain(0.06);
    }

    if (d.impact > 0.48 && t > this.knock) {
      this.tone(85, 0.16 * e, 0.2, 32);
      this.knock = t + 0.22;
    }
    if (t > this.bird) {
      this.tone(2440, 0.022 * a, 0.28, 3300);
      this.bird = t + 2 + Math.random() * 7;
    }
  }
}
