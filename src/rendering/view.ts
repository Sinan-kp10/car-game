import type { VegetationAssets } from "./vegetation";
import { tireParticles } from "./particles";
import { winchView } from "../ui/winch";
import { materialDetail, envPbrMaps } from "./surfaces";
import { mudSystem } from "../world/mud";
import {
  rockSystem,
  buildRockGeometries,
  createRockMaterial,
} from "../world/rocks";
import { StreamView, WorldStream } from "./streaming";
import { relief } from "../navigation/atlas";
import * as T from "three";
import R from "@dimforge/rapier3d-compat";
import { ground } from "../world/map";
import { suv } from "../vehicle/suv";
import type { Drive } from "../vehicle/drive";
import { landscape } from "../world/world";
import { selectedMap, routeMaps } from "../world/expeditions.ts";
import type { buildPanorama as BuildPanoramaFn } from "../world/panorama";
const V = T.Vector3;
const earthImages = new WeakMap<T.Texture, HTMLImageElement>();
export function view(
  renderer: T.WebGLRenderer,
  d: Drive,
  earth: T.Texture,
  vegetation: VegetationAssets,
  signal: AbortSignal,
  vehicleModel?: T.Object3D,
  hdrEnv?: T.DataTexture,
  onWinchCursor = () => {},
  shared = new Set<{ dispose(): void }>(),
  buildPanorama?: typeof BuildPanoramaFn,
) {
  const biome = selectedMap?.biome ?? routeMaps[0].biome;
  const scene = new T.Scene(),
    camera = new T.PerspectiveCamera(57, 1, 0.08, 5200),
    { car, update, finish, driver, configure } = suv(vehicleModel);
  scene.add(car);
  let winchCameraMode: number | undefined;
  function winchCursor() {
    if (winches.open && state.mode === 1) {
      winchCameraMode = state.mode; state.mode = 0; state.snap = true;
    } else if (!winches.open && winchCameraMode !== undefined) {
      state.mode = winchCameraMode; winchCameraMode = undefined; state.snap = true;
    }
    onWinchCursor();
  }
  let mudSurfaceAt: ((x: number, z: number) => number | undefined) | undefined;
  const winches = winchView(
    scene,
    car,
    d,
    document.getElementById("hud")!,
    winchCursor,
    camera,
    renderer.domElement,
    signal,
    (x, z) => mudSurfaceAt?.(x, z),
  );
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
  const streamView = new StreamView();
  const atlas = relief(d.heights);
  const rockWet = { value: 0 };
  const rockGeos = buildRockGeometries();
  const forestRockMat = createRockMaterial(rockWet);
  const land = landscape(
    scene,
    d,
    earth,
    vegetation,
    stream,
    rockGeos.geos[0],
    forestRockMat,
    buildPanorama,
  );
  const mud = mudSystem(scene);
  mudSurfaceAt = mud.surfaceAt;
  d.rutAt = mud.rutAt;
  const rocks = rockSystem(scene, d, rockWet, rockGeos, forestRockMat);
  land.water.bindRocks(land.waterMeshes, rocks.waterRocks);
  const origSyncObstacles = d.syncObstacles;
  d.syncObstacles = () => {
    origSyncObstacles();
    rocks.sync(d.position);
  };
  rocks.sync(d.position);
  const base = atlas.finish();
  const sun = new T.DirectionalLight(0xfff0d4, 3.15),
    skyLight = new T.HemisphereLight(0xc2d8f2, 0x4d4537, 0.88);
  scene.add(sun, sun.target, skyLight);
  sun.castShadow = true;
  sun.shadow.normalBias = 0.026;
  sun.shadow.bias = -0.00018;
  sun.shadow.radius = 1.6;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = T.PCFSoftShadowMap;
  renderer.toneMapping = T.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.94;
  let envTex: T.Texture;
  let hdrTarget: T.WebGLRenderTarget | undefined;
  if (hdrEnv) {
    const pmrem = new T.PMREMGenerator(renderer);
    pmrem.compileEquirectangularShader();
    hdrTarget = pmrem.fromEquirectangular(hdrEnv);
    envTex = hdrTarget.texture;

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
  scene.environmentIntensity = 0.68;
  vegetation.setTreeEnvironment(hdrEnv ?? envTex);
  vegetation.setTreeEnvironmentIntensity(scene.environmentIntensity);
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
        skyTop: { value: new T.Color(biome.skyTop) },
      },
      vertexShader: `varying vec3 dir;void main(){dir=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
      fragmentShader: `
 varying vec3 dir;uniform float cloud,dusk,warm,time;uniform vec3 sunDir,skyTop;
 float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453123);}
 float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hash(i),hash(i+vec2(1.,0.)),f.x),mix(hash(i+vec2(0.,1.)),hash(i+vec2(1.,1.)),f.x),f.y);}
 float fbm(vec2 p){float v=0.,a=.5;for(int i=0;i<4;i++){v+=a*noise(p);p*=2.04;a*=.5;}return v;}
 void main(){
 vec3 n=normalize(dir);float h=max(n.y,0.);
 vec3 zenith=skyTop;
 vec3 horizon=mix(vec3(.72,.81,.89),vec3(.92,.78,.60),warm*.82);
 vec3 color=mix(horizon,zenith,pow(h,.46));
 float sDot=max(dot(n,normalize(sunDir)),0.);
 float sunDisc=smoothstep(.9991,.99965,sDot)*(1.-cloud*.88);
 float mDot=max(dot(n,-normalize(sunDir)),0.);
 float moonDisc=smoothstep(.9992,.9996,mDot)*dusk*(1.-cloud*.85);
 color+=vec3(1.,.88,.68)*pow(sDot,14.)*.18*(1.-cloud*.72)*(1.-dusk*.9);
 color+=vec3(1.,.96,.86)*sunDisc*1.9;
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
 vec3 litSky=mix(color,nightSky,dusk);
 litSky=mix(litSky,vec3(.055,.065,.035)*(1.-dusk*.94),1.-smoothstep(-.18,.01,n.y));
 gl_FragColor=vec4(litSky,1.);
 #include <tonemapping_fragment>
 #include <colorspace_fragment>
 }`,
    }),
  );
  scene.add(sky);
  renderer.info.autoReset = false;
  const fog = (scene.fog = new T.FogExp2(0xffefd4, 0.006));
  const waterEnv = { sunDir: new V(), sunColor: sun.color, night: 0, cloud: 0, fogColor: fog.color };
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
  const dustMap = new T.CanvasTexture(puff);
  const particles = tireParticles(scene, dustMap);
  const shadow = new T.Mesh(
    new T.PlaneGeometry(3.2, 6.2),
    new T.MeshBasicMaterial({
      map: dustMap,
      color: 0x000000,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      opacity: 0.42,
    }),
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = -0.844;
  scene.add(shadow);
  const contactMat = shadow.material.clone();
  contactMat.opacity = 0.46;
  const contacts = d.wheels.map(() => {
    const m = shadow.clone();
    m.material = contactMat;
    m.scale.set(0.24, 0.165, 1);
    scene.add(m);
    return m;
  });
  const tilt = new T.Quaternion().setFromAxisAngle(
    new V(1, 0, 0),
    -Math.PI / 2,
  );
  // Bounded ring buffer of tyre skid marks created strictly during heavy braking skids.
  const MAX_MARKS = 160;
  const MARK_LIFE = 22;
  const marks = new T.InstancedMesh(
    new T.PlaneGeometry(0.27, 0.42).rotateX(-Math.PI / 2),
    new T.MeshBasicMaterial({
      color: 0x1b140f,
      transparent: true,
      opacity: 0.18,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      depthWrite: false,
    }),
    MAX_MARKS,
  );
  marks.count = 0;
  marks.frustumCulled = false;
  scene.add(marks);
  const stamp = new T.Object3D(),
    markAge = new Float32Array(MAX_MARKS),
    markHidden = new T.Matrix4().makeScale(0, 0, 0),
    previous = Array.from({ length: 4 }, () => new V());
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
    time = 0;
  let resolution = 1,
    budgetTime = 0,
    budgetFrames = 0;
  const maxAniso = renderer.capabilities.getMaxAnisotropy();
  const loadRadii = [250, 360, 480];
  const unloadRadii = [350, 490, 650];
  function resize() {
    renderer.setPixelRatio(
      Math.min(
        devicePixelRatio,
        state.quality === 0
          ? Math.max(0.78, Math.min(0.88, 1280 / innerWidth, 720 / innerHeight) * resolution)
          : [0.88, 1.0, 1.35][state.quality],
      ),
    );
    renderer.setSize(innerWidth, innerHeight);
    camera.aspect = innerWidth / innerHeight;
    camera.updateProjectionMatrix();
  }
  const original = earthImages.get(earth) ?? earth.image;
  earthImages.set(earth, original);
  const atlasCache = new Map<string, HTMLCanvasElement>();
  function getScaledImage(
    cacheKey: string,
    image: HTMLImageElement | HTMLCanvasElement,
    limit: number,
    cache?: Map<number, HTMLCanvasElement>,
  ) {
    const maxDim = Math.max(image.width, image.height);
    if (limit <= 0 || maxDim <= limit) return image;
    if (cache) {
      let c = cache.get(limit);
      if (!c) {
        c = document.createElement("canvas");
        const s = limit / maxDim;
        c.width = Math.max(1, Math.round(image.width * s));
        c.height = Math.max(1, Math.round(image.height * s));
        c.getContext("2d")!.drawImage(image, 0, 0, c.width, c.height);
        cache.set(limit, c);
      }
      return c;
    }
    const key = cacheKey + ":" + limit;
    let c = atlasCache.get(key);
    if (!c) {
      c = document.createElement("canvas");
      const s = limit / maxDim;
      c.width = Math.max(1, Math.round(image.width * s));
      c.height = Math.max(1, Math.round(image.height * s));
      c.getContext("2d")!.drawImage(image, 0, 0, c.width, c.height);
      atlasCache.set(key, c);
    }
    return c;
  }
  function quality(q: number) {
    const clamped = Math.max(0, Math.min(2, Math.round(q)));
    state.quality = clamped;
    vegetation.setQuality(clamped, maxAniso);
    materialDetail.value = [0.6, 0.82, 1.0][clamped];
    resolution = 1;
    budgetTime = budgetFrames = 0;
    finish(clamped, maxAniso);
    const pbrAniso = Math.min(maxAniso, [2, 4, 8][clamped]);
    for (const tex of Object.values(envPbrMaps))
      if (tex.anisotropy !== pbrAniso) {
        tex.anisotropy = pbrAniso;
        tex.needsUpdate = true;
      }
    resize();
    const range = [18, 26, 39][clamped];
    Object.assign(sun.shadow.camera, {
      left: -range,
      right: range,
      bottom: -range,
      top: range,
      near: 1,
      far: 161,
    });
    sun.shadow.camera.updateProjectionMatrix();
    sun.shadow.radius = [1.0, 1.35, 1.6][clamped];
    const mapSize = [512, 1024, 2048][clamped];
    if (sun.shadow.mapSize.x !== mapSize) {
      sun.shadow.mapSize.setScalar(mapSize);
      sun.shadow.map?.dispose();
      sun.shadow.map = null;
    }
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.autoUpdate = false;
    renderer.shadowMap.type = T.PCFSoftShadowMap;
    for (const texture of [earth]) {
      const nextImage =
        clamped >= 2
          ? original
          : getScaledImage("earth", original, 1024);
      if (texture.image !== nextImage) {
        texture.dispose();
        texture.image = nextImage;
        texture.needsUpdate = true;
      }
    }
    const earthAniso = Math.min(maxAniso, [2, 4, 8][clamped]);
    if (earth.anisotropy !== earthAniso) {
      earth.anisotropy = earthAniso;
      earth.needsUpdate = true;
    }
    rain.geometry.setDrawRange(0, [900, 2400, 4200][clamped]);
    forceShadow = true;
    // Warm both views synchronously so shadow/material variants stay compiled.
    if (lastMode !== -1) {
      const previous = state.mode;
      state.mode = 1 - previous;
      state.snap = true;
      renderer.shadowMap.needsUpdate = true;
      render(0, 1);
      state.mode = previous;
      state.snap = true;
      renderer.shadowMap.needsUpdate = true;
      render(0, 1);
    }
  }
  const nextFrame = () => new Promise<void>((r) => requestAnimationFrame(() => r()));
  async function applyQuality(q: number, onProgress?: (p: number) => void) {
    const clamped = Math.max(0, Math.min(2, Math.round(q)));
    const prevQ = state.quality;
    try {
      onProgress?.(0.2);
      await nextFrame();
      quality(clamped);
      onProgress?.(0.75);
      if (lastMode !== -1) {
        await stream.warm(d.position, loadRadii[clamped], () => {});
        state.snap = true;
        forceShadow = true;
        renderer.shadowMap.needsUpdate = true;
        render(0, 1);
      }
      onProgress?.(1);
    } catch (err) {
      quality(prevQ);
      throw err;
    }
  }
  window.addEventListener("resize", resize, { signal });
  const evening = new T.Color(0x141f33),
    skyTone = new T.Color(),
    sunTone = new T.Color(),
    warmSun = new T.Color(0xffae6e),
    moonSun = new T.Color(0x9fb2cf);
  let forceShadow = true,
    lastShadowTime = -Infinity,
    lastShadowPos = new V(1e9, 0, 1e9),
    lastShadowSun = new V(0, 0, 0),
    lastShadowW = -1,
    lastShadowRevision = -1;
  const cachedShadowMatrix = new T.Matrix4();
  function render(dt: number, alpha: number) {
    renderer.info.reset();
    time += dt;
    update(d, alpha, sky.material.uniforms.dusk.value);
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
      [0.68, 0.60, 0.50, 0.56][w] * (1 - night * 0.72);
    vegetation.setTreeEnvironmentIntensity(scene.environmentIntensity);
    renderer.toneMappingExposure +=
      ([0.92, 0.98, 1.0, 0.96][w] * (1 + night * 0.22) -
        renderer.toneMappingExposure) *
      blend;
    sunTone
      .setHex(biome.sunTint)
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
      .set(horiz * 68, elev * 64, 24)
      .normalize();
    sky.material.uniforms.cloud.value +=
      ((w ? 1 : 0) - sky.material.uniforms.cloud.value) * blend;
    sky.position.copy(p);
    skyLight.color.copy(skyTone.setHex(0xc2d8f2).lerp(moonSun, night).lerp(warmSun, warm * .12));
    skyLight.groundColor.setHex(0x4d4537).multiplyScalar(1 - night * .65);
    fog.color.lerp(
      skyTone
        .setHex(biome.fogHex[w])
        .lerp(sunTone.setHex(0xffb88a), warm * 0.5)
        .lerp(evening, night),
      blend,
    );
    const fogBlend = 1 - Math.exp(-dt * 2.5);
    const baseWeatherFog = [0.00072, 0.00125, 0.0022, 0.0072][w] * biome.fogScale;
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
      ([3.15, 1.0, 0.46, 0.6][w] * dayScale - sun.intensity) * blend;
    sun.shadow.intensity +=
      ([1.0, 0.65, 0.45, 0.3][w] * (1 - night * 0.45) - sun.shadow.intensity) *
      blend;
    skyLight.intensity +=
      ([0.88, 1.15, 0.92, 1.25][w] * (1 - night * 0.64) - skyLight.intensity) *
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
      for (let i = 0; i < rain.geometry.drawRange.count * 3; i += 6) {
        drops[i + 1] =
          ((drops[i + 1] + 18 - dt * 16) % 18) -
          2 * (drops[i + 1] > 18 ? 1 : 0);
        drops[i + 4] = drops[i + 1] - 0.5;
        drops[i + 3] = drops[i] + 0.044;
      }
      rain.geometry.attributes.position.needsUpdate = true;
    }
    // Generate skid marks strictly during heavy braking when a wheel actually skids.
    const yawNow = bodyAngles.setFromQuaternion(car.quaternion, "YXZ").y;
    const isHeavySkid = d.braking && Math.abs(d.speed) > 2.8;
    for (let j = 0; j < 4; j++) {
      const wheel = d.wheels[j],
        point = wheel.point;
      if (
        isHeavySkid &&
        wheel.contact &&
        wheel.kind !== "water" &&
        wheel.kind !== "wood" &&
        wheel.slip > 0.35 &&
        previous[j].distanceToSquared(point) > 0.145
      ) {
        stamp.position.copy(point);
        stamp.position.y += 0.022;
        stamp.quaternion.setFromUnitVectors(upAxis, wheel.normal);
        stamp.rotateY(yawNow);
        stamp.scale.set(1, 1, 1);
        stamp.updateMatrix();
        const slot = mark++ % MAX_MARKS;
        marks.setMatrixAt(slot, stamp.matrix);
        markAge[slot] = time;
        marks.count = Math.min(MAX_MARKS, mark);
        marks.instanceMatrix.needsUpdate = true;
        previous[j].copy(point);
      }
    }
    if (marks.count > 0 && dt > 0) {
      let expired = false;
      for (let i = 0; i < marks.count; i++) {
        if (markAge[i] >= 0 && time - markAge[i] > MARK_LIFE) {
          marks.setMatrixAt(i, markHidden);
          markAge[i] = -1;
          expired = true;
        }
      }
      if (expired) marks.instanceMatrix.needsUpdate = true;
    }
    // Keep soft under-body AO shadow + per-wheel contact shadows aligned to ground slope.
    let groundY = ground(p.x, p.z);
    let groundedWheels = 0;
    for (let i = 0; i < 4; i++) {
      if (d.wheels[i].contact) {
        groundY = groundedWheels === 0 ? d.wheels[i].point.y : groundY + d.wheels[i].point.y;
        groundedWheels++;
      }
    }
    if (groundedWheels > 0) groundY /= groundedWheels;
    shadow.visible = groundedWheels > 0 || p.y - groundY < 2.2;
    (shadow.material as T.MeshBasicMaterial).opacity =
      (0.36 + 0.1 * [1, 0.7, 0.55, 0.45][w]) * (1 - night * 0.65);
    contactMat.opacity = (0.46 - 0.08 * (w === 2 ? 1 : 0)) * (1 - night * 0.55);
    shadow.position.set(p.x, groundY + 0.02, p.z);
    shadow.rotation.set(-Math.PI / 2, 0, -yawNow);
    for (let i = 0; i < 4; i++) {
      const m = contacts[i],
        wheel = d.wheels[i];
      m.visible = wheel.contact && wheel.kind !== "water";
      m.quaternion.setFromUnitVectors(upAxis, wheel.normal).multiply(tilt);
      m.position.copy(wheel.point);
      m.position.y += 0.024;
    }
    waterEnv.sunDir.set(lightOffX, lightOffY, lightOffZ).normalize();
    waterEnv.night = night;
    waterEnv.cloud = sky.material.uniforms.cloud.value;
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
    const snapped = state.snap;
    state.snap = false;
    camera.updateMatrixWorld();
    streamView.update(camera);
    const velocity = d.body.linvel();
    stream.step(p, loadRadii[q], velocity.x, velocity.z, unloadRadii[q], 3, streamView);
    land(p, q, d.wet, time, night, waterEnv, streamView, velocity.x, velocity.z);
    winches.update(dt);
    particles.update(dt, d, q, night, camera);
    const sunVec = sky.material.uniforms.sunDir.value;
    const shadowDue = time - lastShadowTime >= [1 / 30, 1 / 45, 1 / 60][q];
    const shadowRevision = land.shadowRevision();
    if (
      forceShadow ||
      snapped ||
      w !== lastShadowW ||
      (shadowDue && (lastShadowRevision !== shadowRevision || Math.abs(d.speed) > 0.08 ||
        lastShadowPos.distanceToSquared(p) > Math.max(.05, texel * 1.5) ** 2 ||
        lastShadowSun.distanceToSquared(sunVec) > 0.00001))
    ) {
      renderer.shadowMap.needsUpdate = true;
      lastShadowPos.copy(p);
      lastShadowSun.copy(sunVec);
      lastShadowW = w;
      lastShadowRevision = shadowRevision;
      lastShadowTime = time;
      forceShadow = false;
    }
    // updateMatrices above is also used for texel snapping. Keep the sampled
    // matrix paired with the previous depth texture when reusing that texture.
    const refreshShadow = renderer.shadowMap.needsUpdate;
    if (!refreshShadow) sun.shadow.matrix.copy(cachedShadowMatrix);
    renderer.setRenderTarget(null);
    renderer.render(scene, camera);
    if (refreshShadow) cachedShadowMatrix.copy(sun.shadow.matrix);
    // Capture after the main shadow pass; the next frame uses the finished target.
    land.water.reflection.render(renderer, scene, camera, q, time, stream.revision);
  }
  function dispose() {
    winches.dispose();
    particles.dispose();
    land.water.reflection.dispose();
    land.dispose();
    hdrTarget?.dispose();
    const resources = new Set<{ dispose(): void }>([earth, forestRockMat, ...rockGeos.geos]);
    if (!hdrTarget) resources.add(envTex);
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
    for (const r of resources) if (!shared.has(r)) r.dispose();
    renderer.renderLists.dispose();
  }
  return {
    render,
      prepareTeleport: async (point: T.Vector3) => {
        await stream.warm(point, loadRadii[state.quality], () => {});
        rocks.sync(point);
        state.snap = true;
      },
    async prepare(progress: (done: number, total: number) => void) {
      await stream.warm(d.position, loadRadii[state.quality], progress);
      state.snap = true;
      renderer.shadowMap.needsUpdate = true;
      render(0, 1);
      await renderer.compileAsync(scene, camera);
      // Warm shadows, water reflections, and post-processing after shader compilation.
      renderer.shadowMap.needsUpdate = true;
      render(0, 1);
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
    applyQuality,
    base,
    winches,
    dispose,
    restart() {
      mark = marks.count = 0;
      markAge.fill(-1);
      particles.reset();
      for (const v of previous) v.setScalar(0);
    },
  };
}
