import { puddleAt, surfaceMaps } from "./surfaces";
import { mudSystem } from "../world/mud";
import {
  rockSystem,
  buildRockGeometries,
  createRockMaterial,
} from "../world/rocks";
import { WorldStream } from "./streaming";
import { relief } from "../navigation/atlas";
import * as T from "three";
import R from "@dimforge/rapier3d-compat";
import { ground, poolAt } from "../world/map";
import { suv } from "../vehicle/suv";
import type { Drive } from "../vehicle/drive";
import { landscape } from "../world/world";
const V = T.Vector3;
const dustySurfaces = new Set([
  "dirt",
  "gravel",
  "sand",
  "grass",
  "mud",
  "deep",
]);
export function view(
  renderer: T.WebGLRenderer,
  d: Drive,
  earth: T.Texture,
  plants: T.Texture,
  signal: AbortSignal,
  vehicleModel?: T.Object3D,
  hdrEnv?: T.DataTexture,
) {
  const scene = new T.Scene(),
    camera = new T.PerspectiveCamera(57, 1, 0.08, 5200),
    { car, update, finish, driver, configure } = suv(vehicleModel);
  scene.add(car);
  configure(d);
  const cabinFill = new T.PointLight(0xdce9ff, 0, 2.4, 2);
  cabinFill.position.set(-0.38, 0.98, -0.36);
  car.add(cabinFill);
  const headMotion = new V(),
    headTarget = new V();
  const upAxis = new V(0, 1, 0),
    shadowCenter = new V();
  const shadowRotation = new T.Quaternion(),
    bodyAngles = new T.Euler(0, 0, 0, "YXZ"),
    camRear = new V(),
    camTarget = new V(),
    camOffset = new V(),
    camDesired = new V(),
    camRayVec = new V(),
    camRayDir = new V(),
    camRay = new R.Ray(new V(), new V());
  let lastSpeed = 0;
  let lastMode = -1;

  const stream = new WorldStream();
  const atlas = relief(d.heights);
  const rockWet = { value: 0 };
  const rockGeos = buildRockGeometries();
  const forestRockMat = createRockMaterial(rockWet);
  const land = landscape(
    scene,
    d,
    earth,
    plants,
    atlas.terrain,
    stream,
    rockGeos.geos[0],
    forestRockMat,
  );
  const mud = mudSystem(scene);
  d.rutAt = mud.rutAt;
  const rocks = rockSystem(scene, d, rockWet, rockGeos);
  const origSyncObstacles = d.syncObstacles;
  d.syncObstacles = () => {
    origSyncObstacles();
    rocks.sync(d.position);
  };
  rocks.sync(d.position);
  const base = atlas.finish();
  const sun = new T.DirectionalLight(0xfff0d4, 3.0),
    skyLight = new T.HemisphereLight(0xc8dcf5, 0x5c5243, 1.05);
  scene.add(sun, sun.target, skyLight);
  sun.castShadow = true;
  sun.shadow.normalBias = 0.026;
  sun.shadow.bias = -0.00018;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = T.PCFShadowMap;
  renderer.toneMapping = T.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.98;
  let envTex: T.Texture;
  if (hdrEnv) {
    const pmrem = new T.PMREMGenerator(renderer);
    pmrem.compileEquirectangularShader();
    envTex = pmrem.fromEquirectangular(hdrEnv).texture;
    hdrEnv.dispose();
    pmrem.dispose();
  } else {
    const env = document.createElement("canvas");
    env.width = 512;
    env.height = 256;
    const c = env.getContext("2d")!,
      gradient = c.createLinearGradient(0, 0, 0, 256);
    ["#7ab6e7", "#d9eaff", "#fff6d4", "#514d35", "#312716"].forEach((v, i) =>
      gradient.addColorStop([0, 0.38, 0.48, 0.53, 1][i], v),
    );
    c.fillStyle = gradient;
    c.fillRect(0, 0, 512, 256);
    for (let i = 0; i < 150; i++) {
      c.fillStyle = "#2a3623";
      c.fillRect(
        Math.random() * 512,
        95 + Math.random() * 37,
        Math.random() * 21,
        45,
      );
    }
    envTex = new T.CanvasTexture(env);
    envTex.mapping = T.EquirectangularReflectionMapping;
    envTex.colorSpace = T.SRGBColorSpace;
  }
  scene.environment = envTex;
  scene.environmentIntensity = 0.88;
  const sky = new T.Mesh(
    new T.SphereGeometry(4600, 36, 24),
    new T.ShaderMaterial({
      side: T.BackSide,
      depthWrite: false,
      uniforms: {
        cloud: { value: 0 },
        dusk: { value: 0 },
        warm: { value: 0 },
        time: { value: 0 },
        sunDir: { value: new T.Vector3(-0.65, 0.56, 0.28).normalize() },
      },
      vertexShader: `varying vec3 dir;void main(){dir=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
      fragmentShader: `
 varying vec3 dir;uniform float cloud,dusk,warm,time;uniform vec3 sunDir;
 float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453123);}
 float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hash(i),hash(i+vec2(1.,0.)),f.x),mix(hash(i+vec2(0.,1.)),hash(i+vec2(1.,1.)),f.x),f.y);}
 float fbm(vec2 p){float v=0.,a=.5;for(int i=0;i<4;i++){v+=a*noise(p);p*=2.04;a*=.5;}return v;}
 void main(){
 vec3 n=normalize(dir);float h=max(n.y,0.);
 vec3 zenith=vec3(.11,.36,.78);
 vec3 horizon=mix(vec3(.78,.86,.93),vec3(.96,.83,.66),warm*.85);
 vec3 color=mix(horizon,zenith,pow(h,.46));
 float sDot=max(dot(n,normalize(sunDir)),0.);
 float sunDisc=smoothstep(.9991,.99965,sDot)*(1.-cloud*.88);
 float mDot=max(dot(n,-normalize(sunDir)),0.);
 float moonDisc=smoothstep(.9992,.9996,mDot)*dusk*(1.-cloud*.85);
 color+=vec3(1.,.90,.70)*pow(sDot,14.)*.24*(1.-cloud*.72)*(1.-dusk*.9);
 color+=vec3(1.,.97,.88)*sunDisc*2.4;
 vec2 cuv=n.xz/(h+.18)*1.5+vec2(time*.008,time*.003);
 float cMask=smoothstep(mix(.52,.22,cloud),mix(.82,.68,cloud),fbm(cuv))*smoothstep(0.,.14,h);
 vec3 cLight=mix(vec3(.96,.95,.92),vec3(.62,.66,.70),cloud*.75);
 cLight=mix(cLight,vec3(1.,.64,.42),warm*.55);
 float cShade=fbm(cuv+vec2(.12,.08));
 color=mix(color,cLight*mix(.72,1.04,smoothstep(.2,.8,cMask-cShade+.5)),cMask*mix(.55,.92,cloud));
 color=mix(color,vec3(.50,.56,.62)-h*.18,cloud*.45);
 color=mix(color,vec3(.98,.38,.14),warm*pow(1.-h,4.5)*.58);
 vec3 nightSky=vec3(.012,.022,.055)*(1.-h*.72);
 nightSky+=vec3(.58,.68,.88)*pow(mDot,28.)*.24*(1.-cloud*.72);
 nightSky+=vec3(.92,.95,1.)*moonDisc*(.88+.12*fbm(n.xy*42.));
 gl_FragColor=vec4(mix(color,nightSky,dusk),1.);
 #include <tonemapping_fragment>
 #include <colorspace_fragment>
 }`,
    }),
  );
  scene.add(sky);
  const fog = (scene.fog = new T.FogExp2(0xffefd4, 0.006));
  const rain = new T.LineSegments(
    new T.BufferGeometry(),
    new T.LineBasicMaterial({
      color: 0xd5e1e4,
      opacity: 0.37,
      transparent: true,
      depthWrite: false,
    }),
  );
  const drops = new Float32Array(2400 * 6);
  for (let i = 0; i < drops.length; i += 6) {
    drops[i] = drops[i + 3] = Math.random() * 32 - 16;
    if (Math.hypot(drops[i], drops[i + 2]) < 2.45)
      drops[i] = drops[i + 3] = 3 + Math.random() * 10;
    drops[i + 1] = 18 * Math.random();
    drops[i + 2] = drops[i + 5] = Math.random() * 32 - 16;
  }
  rain.geometry.setAttribute("position", new T.BufferAttribute(drops, 3));
  rain.frustumCulled = false;
  scene.add(rain);
  const puff = document.createElement("canvas");
  puff.width = puff.height = 64;
  const ctx = puff.getContext("2d")!,
    rad = ctx.createRadialGradient(32, 32, 1, 32, 32, 32);
  rad.addColorStop(0, "white");
  rad.addColorStop(1, "transparent");
  ctx.fillStyle = rad;
  ctx.fillRect(0, 0, 64, 64);
  const dust = new T.SpriteMaterial({
    map: new T.CanvasTexture(puff),
    transparent: true,
    depthWrite: false,
  });
  const particles = Array.from({ length: 92 }, () => {
    const sprite = new T.Sprite(dust.clone());
    sprite.visible = false;
    scene.add(sprite);
    return { sprite, life: 0, splash: false, v: new V() };
  });
  const shadow = new T.Mesh(
    new T.PlaneGeometry(3.72, 7.3),
    new T.MeshBasicMaterial({
      map: dust.map,
      color: 0x000000,
      transparent: true,
      depthWrite: false,
      opacity: 0.87,
    }),
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = -0.844;
  scene.add(shadow);
  const contactMat = shadow.material.clone();
  contactMat.opacity = 0.35;
  const contacts = d.wheels.map(() => {
    const m = shadow.clone();
    m.material = contactMat;
    m.scale.set(0.21, 0.145, 1);
    scene.add(m);
    return m;
  });
  const tilt = new T.Quaternion().setFromAxisAngle(
    new V(1, 0, 0),
    -Math.PI / 2,
  );
  // Ring buffer of short ground-aligned tyre prints
  const marks = new T.InstancedMesh(
    new T.PlaneGeometry(0.29, 0.47).rotateX(-Math.PI / 2),
    new T.MeshBasicMaterial({
      color: 0x231409,
      transparent: true,
      opacity: 0.24,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      depthWrite: false,
    }),
    380,
  );
  marks.count = 0;
  marks.frustumCulled = false;
  scene.add(marks);
  const stamp = new T.Object3D(),
    previous = [new V(), new V()];
  let mark = 0;
  const state = {
    quality: 1,
    weather: 0,
    day: 0,
    clock: 9 / 24,
    mode: 0,
    dragging: false,
    orbit: 0,
    pitch: 0.234,
    zoom: 1,
    last: 0,
    snap: true,
  };
  let heading = 0,
    time = 0,
    index = 0;
  let resolution = 1,
    budgetTime = 0,
    budgetFrames = 0;
  function resize() {
    renderer.setPixelRatio(
      Math.min(
        devicePixelRatio,
        state.quality === 0
          ? Math.min(0.68, 1152 / innerWidth, 720 / innerHeight) * resolution
          : [0.68, 1, 1.45][state.quality],
      ),
    );
    renderer.setSize(innerWidth, innerHeight);
    camera.aspect = innerWidth / innerHeight;
    camera.updateProjectionMatrix();
  }
  const original = [earth.image, plants.image];
  const surfaceSources = Object.values(surfaceMaps).map((texture) => ({
    texture,
    image: texture.image,
  }));
  function quality(q: number) {
    state.quality = q;
    resolution = 1;
    budgetTime = budgetFrames = 0;
    finish(q);
    for (const { texture, image } of surfaceSources) {
      texture.dispose();
      if (q === 0) {
        const canvas = document.createElement("canvas");
        canvas.width = canvas.height = 512;
        canvas.getContext("2d")!.drawImage(image, 0, 0, 512, 512);
        texture.image = canvas;
      } else texture.image = image;
      texture.anisotropy = [1, 4, 8][q];
      texture.needsUpdate = true;
    }
    resize();
    const range = [16, 26, 39][q];
    Object.assign(sun.shadow.camera, {
      left: -range,
      right: range,
      bottom: -range,
      top: range,
      near: 1,
      far: 161,
    });
    sun.shadow.camera.updateProjectionMatrix();
    sun.shadow.mapSize.setScalar([512, 1024, 2048][q]);
    renderer.shadowMap.enabled = q > 0;
    renderer.shadowMap.autoUpdate = false;
    sun.shadow.map?.dispose();
    sun.shadow.map = null;
    for (const [i, texture] of [earth, plants].entries()) {
      texture.dispose();
      if (q === 2) texture.image = original[i];
      else {
        const reduced = document.createElement("canvas");
        reduced.width = reduced.height = [768, 1024][q];
        reduced
          .getContext("2d")!
          .drawImage(original[i], 0, 0, reduced.width, reduced.height);
        texture.image = reduced;
      }
      texture.needsUpdate = true;
    }
    earth.anisotropy = [1, 4, 8][q];
    earth.needsUpdate = true;
    renderer.shadowMap.type = q === 2 ? T.PCFSoftShadowMap : T.PCFShadowMap;
    rain.geometry.setDrawRange(0, [900, 2400, 4800][q]);
    // The shadow and material variants change with quality. Warm the other view while settings cover the canvas.
    if (lastMode !== -1) {
      const previous = state.mode;
      state.mode = 1 - previous;
      state.snap = true;
      render(0, 1);
      state.mode = previous;
      state.snap = true;
      render(0, 1);
    }
  }
  window.addEventListener("resize", resize, { signal });
  const evening = new T.Color(0x17233b),
    skyTone = new T.Color(),
    sunTone = new T.Color(),
    warmSun = new T.Color(0xffb477),
    moonSun = new T.Color(0xa3b4d0);
  function render(dt: number, alpha: number) {
    time += dt;
    if (state.quality > 0) {
      renderer.shadowMap.needsUpdate = true;
    }
    update(d, alpha);
    const p = car.position,
      q = state.quality,
      w = state.weather;
    const blend = 1 - Math.exp(-dt * 2);
    const sunAngle = (state.clock - 0.25) * Math.PI * 2;
    const elev = Math.sin(sunAngle);
    const horiz = Math.cos(sunAngle);
    const targetNight = (1 - T.MathUtils.smoothstep(elev, -0.14, 0.16)) * 0.96;
    const targetWarm = Math.exp(-(((elev - 0.08) / 0.16) ** 2));
    const night = (sky.material.uniforms.dusk.value +=
      (targetNight - sky.material.uniforms.dusk.value) * blend);
    const warm = (sky.material.uniforms.warm.value +=
      (targetWarm - sky.material.uniforms.warm.value) * blend);
    scene.environmentIntensity =
      [0.88, 0.72, 0.58, 0.65][w] * (1 - night * 0.72);
    renderer.toneMappingExposure +=
      ([0.92, 0.98, 1.0, 0.96][w] * (1 + night * 0.22) -
        renderer.toneMappingExposure) *
      blend;
    sunTone
      .setHex(0xfffaf0)
      .lerp(warmSun, warm * 0.68)
      .lerp(moonSun, night);
    sun.color.lerp(sunTone, blend);
    d.raining +=
      ((w === 2 ? 1 : 0) - d.raining) *
      (1 - Math.exp(-dt / (w === 2 ? 2.2 : 1.5)));
    if (w !== 2 && d.raining < 0.005) d.raining = 0;
    d.wet +=
      ((w === 2 ? 1 : 0) - d.wet) * (1 - Math.exp(-dt / (w === 2 ? 18 : 55)));
    cabinFill.intensity = state.mode
      ? 0.3 * (1 - night) * (w === 2 ? 0.68 : 1) + 0.025
      : 0;
    const isDay = elev > -0.06;
    const lightOffX = isDay ? horiz * 68 : -horiz * 50;
    const lightOffY = isDay ? Math.max(8, elev * 64) : Math.max(18, -elev * 45);
    const lightOffZ = isDay ? 24 : -20;
    sky.material.uniforms.time.value = time;
    sky.material.uniforms.sunDir.value
      .set(lightOffX, lightOffY, lightOffZ)
      .normalize();
    sky.material.uniforms.cloud.value +=
      ((w ? 1 : 0) - sky.material.uniforms.cloud.value) * blend;
    sky.position.copy(p);
    fog.color.lerp(
      skyTone
        .setHex([0xdce6ef, 0xb8c4cc, 0x849198, 0xcfd6d4][w])
        .lerp(sunTone.setHex(0xffb88a), warm * 0.5)
        .lerp(evening, night),
      blend,
    );
    const fogBlend = 1 - Math.exp(-dt * 2.5);
    const baseWeatherFog = [0.00072, 0.00125, 0.0022, 0.0072][w];
    const summitClear =
      w === 3
        ? 0.08
        : 0.56 *
          T.MathUtils.smoothstep(p.y, 160, 440) *
          (1 - T.MathUtils.smoothstep(p.z, -480, -400));
    const targetFog = Math.max(
      w === 3 ? 0.0052 : 0.00024,
      baseWeatherFog *
        (1 - summitClear) *
        (1 + 0.14 * (1 - T.MathUtils.smoothstep(p.y, 0.5, 9)) + warm * 0.25),
    );
    fog.density += (targetFog - fog.density) * fogBlend;
    const dayScale = Math.max(0.24, 1 - night * 0.8);
    sun.intensity +=
      ([2.95, 0.95, 0.44, 0.58][w] * dayScale - sun.intensity) * blend;
    skyLight.intensity +=
      ([1.08, 1.2, 0.96, 1.32][w] * (1 - night * 0.64) - skyLight.intensity) *
      blend;
    sun.position.set(p.x + lightOffX, p.y + lightOffY, p.z + lightOffZ);
    sun.target.position.copy(p);
    sun.updateMatrixWorld(true);
    sun.target.updateMatrixWorld(true);
    sun.shadow.updateMatrices(sun);
    const shadowCamera = sun.shadow.camera;
    shadowCenter
      .copy(p)
      .applyQuaternion(shadowRotation.copy(shadowCamera.quaternion).invert());
    const texel =
      (shadowCamera.right - shadowCamera.left) / sun.shadow.mapSize.x;
    shadowCenter.x =
      Math.round(shadowCenter.x / texel) * texel - shadowCenter.x;
    shadowCenter.y =
      Math.round(shadowCenter.y / texel) * texel - shadowCenter.y;
    shadowCenter.z = 0;
    shadowCenter.applyQuaternion(shadowCamera.quaternion);
    sun.position.add(shadowCenter);
    sun.target.position.add(shadowCenter);
    rain.visible = d.raining > 0.01;
    (rain.material as T.LineBasicMaterial).opacity = 0.37 * d.raining;
    if (rain.visible) {
      rain.position.copy(p);
      for (let i = 0; i < drops.length; i += 6) {
        drops[i + 1] =
          ((drops[i + 1] + 18 - dt * 16) % 18) -
          2 * (drops[i + 1] > 18 ? 1 : 0);
        drops[i + 4] = drops[i + 1] - 0.5;
        drops[i + 3] = drops[i] + 0.044;
      }
      rain.geometry.attributes.position.needsUpdate = true;
    }
    for (let j = 0; j < 2; j++) {
      const wheel = d.wheels[j + 2],
        point = wheel.point,
        soft =
          wheel.kind === "mud" ||
          wheel.kind === "sand" ||
          wheel.kind === "dirt" ||
          wheel.kind === "deep" ||
          wheel.kind === "grass",
        shouldMark = soft
          ? wheel.slip > 0.08 || Math.abs(d.speed) > 1.5
          : wheel.slip > 0.25;
      if (
        wheel.contact &&
        wheel.kind !== "water" &&
        wheel.kind !== "wood" &&
        shouldMark &&
        previous[j].distanceToSquared(point) > 0.145
      ) {
        stamp.position.copy(point);
        stamp.position.y += 0.025;
        stamp.quaternion.setFromUnitVectors(upAxis, wheel.normal);
        stamp.rotateY(bodyAngles.setFromQuaternion(car.quaternion, "YXZ").y);
        stamp.updateMatrix();
        marks.setMatrixAt(mark++ % 380, stamp.matrix);
        marks.count = Math.min(380, mark);
        marks.instanceMatrix.needsUpdate = true;
        previous[j].copy(point);
      }
    }
    if (Math.abs(d.speed) > 0.35 || d.wheels.some((w) => w.slip > 0.08))
      for (const t of d.wheels) {
        const soft = dustySurfaces.has(t.kind);
        const wet =
          t.kind === "water" ||
          puddleAt(t.point.x, t.point.z, d.wet) > 0.12 ||
          d.wet > 0.7;
        const wheelSpeed = Math.abs(t.spin - t.previousSpin) * 0.483 * 120;
        const waterDepth =
          t.kind === "water"
            ? Math.max(
                0,
                (poolAt(t.point.x, t.point.z)?.[2] ?? 0.084) - t.point.y,
              )
            : 0;
        const waterLift =
          Math.min(1, waterDepth * 3) * Math.min(1, wheelSpeed / 10);
        const intensity = Math.min(
          2,
          (wheelSpeed + Math.abs(d.speed)) / 16 + t.slip * 2,
        );
        if (
          !t.contact ||
          (!soft && !wet) ||
          Math.random() >
            dt *
              (4 + q * 4) *
              intensity *
              (t.kind === "water" ? Math.min(1, waterDepth * 6) : 1)
        )
          continue;
        const a = particles[index++ % particles.length],
          s = a.sprite,
          water = wet;
        a.life = 1;
        a.splash = water || t.kind === "deep" || t.kind === "mud";
        s.visible = true;
        s.position.copy(t.point);
        if (waterDepth > 0) s.position.y += waterDepth;
        s.material.color.setHex(
          t.kind === "deep"
            ? 0x3b2110
            : t.kind === "mud"
              ? 0x532e17
              : water
                ? 0xb6b8a7
                : t.kind === "rock"
                  ? 0x9c968b
                  : 0xd5ab7b,
        );
        a.v.set(
          Math.random() - 0.5,
          water
            ? 0.5 + waterLift * 1.9
            : t.kind === "deep"
              ? 2.2
              : t.kind === "rock"
                ? 1.4
                : 1,
          Math.random() - 0.5,
        );
      }
    for (const a of particles)
      if (a.life > 0) {
        a.life = Math.max(0, a.life - dt * (a.splash ? 2.1 : 1.3));
        a.sprite.visible = a.life > 0;
        a.sprite.material.opacity = 0.59 * a.life * (1 - night * 0.75);
        a.sprite.scale.setScalar(
          a.splash ? 0.065 + (1 - a.life) * 0.18 : 0.21 + (1 - a.life) * 1.25,
        );
        a.sprite.position.addScaledVector(a.v, dt);
        a.v.y -= dt * (a.splash ? 7 : 2);
      }
    shadow.visible = q === 0 && d.wheels.some((w) => w.contact);
    shadow.position.set(p.x, ground(p.x, p.z) + 0.018, p.z);
    shadow.rotation.set(
      -Math.PI / 2,
      0,
      -bodyAngles.setFromQuaternion(car.quaternion, "YXZ").y,
    );
    for (let i = 0; i < 4; i++) {
      const m = contacts[i],
        wheel = d.wheels[i];
      m.visible = wheel.contact && wheel.kind !== "water";
      m.quaternion.setFromUnitVectors(upAxis, wheel.normal).multiply(tilt);
      m.position.copy(wheel.point);
      m.position.y += 0.024;
    }
    const lv = d.body.linvel();
    stream.step(p, [500, 720, 1100][q], lv.x, lv.z);
    land(p, q, d.wet, time, night, {
      sunDir: sky.material.uniforms.sunDir.value,
      sunColor: sun.color,
      night,
      cloud: sky.material.uniforms.cloud.value,
      fogColor: fog.color,
    });
    rockWet.value = d.wet;
    rocks.sync(p);
    mud.update(d, dt, d.wet);
    const rear = camRear.set(0, 0, 1).applyQuaternion(car.quaternion),
      yaw = Math.atan2(rear.x, rear.z);
    heading +=
      Math.atan2(Math.sin(yaw - heading), Math.cos(yaw - heading)) *
      (state.snap ? 1 : 1 - Math.exp(-dt * 6));
    const target = camTarget.set(p.x, p.y + 0.53, p.z);
    if (state.mode !== lastMode) {
      lastMode = state.mode;

      camera.fov = state.mode ? 63 : 57;
      camera.near = state.mode ? 0.024 : 0.055;
      camera.updateProjectionMatrix();
    }
    if (state.mode) {
      if (!state.dragging && performance.now() - state.last > 2100) {
        state.orbit *= Math.exp(-dt * 3);
        state.pitch += (0.234 - state.pitch) * blend;
      }
      const acceleration =
        dt > 0 ? T.MathUtils.clamp((d.speed - lastSpeed) / dt, -8, 8) : 0;
      headMotion.lerp(
        headTarget.set(
          -d.steer * Math.min(0.02, Math.abs(d.speed) * 0.002),
          T.MathUtils.clamp(-d.body.linvel().y * 0.003, -0.012, 0.012),
          acceleration * 0.002,
        ),
        state.snap ? 1 : 1 - Math.exp(-dt * 7),
      );
      camera.position
        .copy(driver)
        .add(headMotion)
        .applyQuaternion(car.quaternion)
        .add(car.position);
      camera.quaternion.copy(car.quaternion);
      camera.rotateY(state.orbit);
      camera.rotateX(0.234 - state.pitch - 0.08);
    } else {
      if (performance.now() - state.last > 2400 && Math.abs(d.speed) > 1) {
        state.orbit *= Math.exp(-dt * 2);
        state.pitch += (0.234 - state.pitch) * blend;
      }
      const offset = camOffset.setFromSphericalCoords(
        7.64 * state.zoom + Math.min(1, Math.abs(d.speed) * 0.048),
        Math.PI / 2 - state.pitch - rear.y * 0.64,
        heading + state.orbit,
      );
      const desired = camDesired.copy(target).add(offset);
      camera.position.lerp(desired, state.snap ? 1 : 1 - Math.exp(-dt * 13));
      const ray = camRayVec.copy(camera.position).sub(target);
      const rayLen = ray.length();
      if (rayLen > 0.0001) camRayDir.copy(ray).divideScalar(rayLen);
      Object.assign(camRay.origin, target);
      Object.assign(camRay.dir, camRayDir);
      const hit = d.world.castRay(
        camRay,
        rayLen,
        true,
        undefined,
        undefined,
        undefined,
        d.body,
      );
      if (hit)
        camera.position
          .copy(target)
          .addScaledVector(
            ray.normalize(),
            Math.max(1, hit.timeOfImpact - 0.31),
          );
      camera.position.y = Math.max(
        camera.position.y,
        ground(camera.position.x, camera.position.z) + 0.36,
      );
      camera.lookAt(target.addScaledVector(rear, -1.38));
    }
    lastSpeed = d.speed;
    state.snap = false;
    renderer.render(scene, camera);
  }
  function dispose() {
    const resources = new Set<{ dispose(): void }>([earth, plants, envTex]);
    scene.traverse((obj) => {
      if (obj instanceof T.InstancedMesh || obj instanceof T.BatchedMesh)
        resources.add(obj);
      if (
        obj instanceof T.Mesh ||
        obj instanceof T.Line ||
        obj instanceof T.Sprite
      ) {
        resources.add(obj.geometry);
        for (const mat of Array.isArray(obj.material)
          ? obj.material
          : [obj.material]) {
          resources.add(mat);
          for (const v of Object.values(mat))
            if (v instanceof T.Texture) resources.add(v);
        }
      }
    });
    sun.shadow.dispose();
    mud.dispose();
    rocks.dispose();
    forestRockMat.dispose();
    for (const texture of Object.values(surfaceMaps)) resources.add(texture);
    for (const r of resources) r.dispose();
  }
  return {
    render,
    async prepare(progress: (done: number, total: number) => void) {
      await stream.warm(d.position, [500, 720, 1100][state.quality], progress);
      render(0, 1);
      await renderer.compileAsync(scene, camera);
    },
    frameBudget(seconds: number) {
      if (state.quality !== 0 || seconds > 0.2) return;
      budgetTime += seconds;
      budgetFrames++;
      if (budgetTime < 3) return;
      const average = budgetTime / budgetFrames;
      const next = T.MathUtils.clamp(
        resolution + (average > 0.035 ? -0.1 : average < 0.023 ? 0.025 : 0),
        0.75,
        1,
      );
      if (Math.abs(next - resolution) > 0.001) {
        resolution = next;
        resize();
      }
      budgetTime = budgetFrames = 0;
    },
    state,
    quality,
    base,
    dispose,
    restart() {
      mark = marks.count = 0;
      for (const a of particles) {
        a.sprite.visible = false;
        a.life = 0;
      }
      for (const v of previous) v.setScalar(0);
    },
    visible: () => scene.children.reduce((n, o) => n + Number(o.visible), 0),
  };
}
