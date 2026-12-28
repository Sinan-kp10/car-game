import { WorldStream } from "./streaming";
import { Traffic } from "../traffic/traffic";
import { fleet } from "../traffic/fleet";
import { people } from "../traffic/people";
import { cabin } from "../cockpit/cabin";
import { relief } from "../navigation/atlas";
import * as T from "three";
import R from "@dimforge/rapier3d-compat";
import { ground } from "../world/map";
import { suv } from "../vehicle/suv";
import type { Drive } from "../vehicle/drive";
import { landscape } from "../world/world";
const V = T.Vector3;
export function view(
  renderer: T.WebGLRenderer,
  d: Drive,
  earth: T.Texture,
  plants: T.Texture,
  signal: AbortSignal,
) {
  const scene = new T.Scene(),
    camera = new T.PerspectiveCamera(57, 1, 0.055, 1600),
    { car, update, finish, disposeMaterials, exterior, resetMud } = suv();
  scene.add(car);
  const inside = cabin(car, scene, renderer);
  let lastMode = -1;

  const traffic = (d.traffic = new Traffic()),
    vehicles = fleet(scene),
    walkers = people(scene);
  const stream = new WorldStream();
  const atlas = relief(d.heights);
  const land = landscape(scene, d, earth, plants, atlas.terrain, stream);
  const base = atlas.finish();
  const sun = new T.DirectionalLight(0xffe2b2, 2.5),
    skyLight = new T.HemisphereLight(0xeaf6ff, 0xb29c77, 1.53);
  scene.add(sun, sun.target, skyLight);
  sun.castShadow = true;
  sun.shadow.normalBias = 0.038;
  sun.shadow.bias = -0.00022;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = T.PCFShadowMap;
  renderer.toneMapping = T.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.03;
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
  const envTex = new T.CanvasTexture(env);
  envTex.mapping = T.EquirectangularReflectionMapping;
  envTex.colorSpace = T.SRGBColorSpace;
  scene.environment = envTex;
  scene.environmentIntensity = 0.77;
  const sky = new T.Mesh(
    new T.SphereGeometry(1450, 36, 24),
    new T.ShaderMaterial({
      side: T.BackSide,
      depthWrite: false,
      uniforms: { cloud: { value: 0 }, dusk: { value: 0 }, warm: { value: 0 } },
      vertexShader: `varying vec3 dir;void main(){dir=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
      fragmentShader: `
 varying vec3 dir;uniform float cloud,dusk,warm;
 void main(){vec3 n=normalize(dir);float h=max(n.y,0.);
 vec3 color=mix(vec3(1.,.88,.64),vec3(.12,.46,.93),pow(h,.42));
 color+=vec3(1.,.83,.52)*pow(max(dot(n,normalize(vec3(-.65,.64,-.42))),0.),32.)*2.;
 color=mix(color,vec3(.51,.58,.64)-h*.24,cloud);
 color=mix(color,vec3(1.,.34,.1),warm*pow(1.-h,5.)*.7);
 gl_FragColor=vec4(mix(color,vec3(.008,.016,.052)*(1.-h*.82),dusk),1.);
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
    return { sprite, life: 0, v: new V() };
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
  car.add(shadow);
  const contacts = d.wheels.map(() => {
    const m = shadow.clone();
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
    day: 1,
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
    budgetFrames = 0,
    shadowTime = 0;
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
  function quality(q: number) {
    state.quality = q;
    resolution = 1;
    budgetTime = budgetFrames = 0;
    d.trafficQuality = q;
    finish(q);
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
    sunTone = new T.Color();
  function render(dt: number, alpha: number) {
    time += dt;
    if (time >= shadowTime || state.snap) {
      renderer.shadowMap.needsUpdate = true;
      shadowTime = time + 1 / (state.quality === 1 ? 20 : 40);
    }
    update(d, alpha);
    const p = car.position,
      q = state.quality,
      w = state.weather;
    const blend = 1 - Math.exp(-dt * 2);
    const night = (sky.material.uniforms.dusk.value +=
      ([0.035, 0, 0.46, 0.986][state.day] - sky.material.uniforms.dusk.value) *
      blend);
    const warm = (sky.material.uniforms.warm.value +=
      ([0.58, 0, 0.95, 0.03][state.day] - sky.material.uniforms.warm.value) *
      blend);
    const passMist =
      T.MathUtils.smoothstep(p.z, 395, 610) *
      (1 - T.MathUtils.smoothstep(p.z, 1280, 1650));
    scene.environmentIntensity = 0.77 - night * 0.68;
    sun.color.lerp(
      sunTone.setHex([0xffc888, 0xffe2b2, 0xff8e50, 0x919eca][state.day]),
      blend,
    );
    d.wet += ((w === 2 ? 1 : 0) - d.wet) * blend;
    sky.material.uniforms.cloud.value +=
      ((w ? 1 : 0) - sky.material.uniforms.cloud.value) * blend;
    sky.position.copy(p);
    fog.color.lerp(
      skyTone
        .setHex([0xffeed8, 0xbac6cc, 0x89959a, 0xd4d9d7][w])
        .lerp(sunTone.setHex(0xffb381), warm * 0.52)
        .lerp(evening, night),
      blend,
    );
    fog.density +=
      ([0.008, 0.006, 0.0046][q] *
        [1, 1.47, 2.1, 4][w] *
        (1 -
          passMist *
            (0.53 +
              0.085 * Math.sin(p.y * 0.043) +
              (q === 2 && w === 0 ? 0.24 : 0))) -
        fog.density) *
      blend;
    sun.intensity +=
      ([3.12, 0.84, 0.36, 0.51][w] * (1 - night * 0.958) - sun.intensity) *
      blend;
    skyLight.intensity +=
      ([1.21, 1.53, 1.01, 1.85][w] * (1 - night * 0.79) - skyLight.intensity) *
      blend;
    sun.position
      .copy(p)
      .add(new V(state.day === 0 ? 57 : -57, 48 - warm * 25, 24));
    sun.target.position.copy(p);
    rain.visible = w === 2;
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
        point = wheel.point;
      if (
        wheel.contact &&
        wheel.kind !== "water" &&
        wheel.kind !== "wood" &&
        previous[j].distanceToSquared(point) > 0.145
      ) {
        stamp.position.copy(point);
        stamp.position.y += 0.025;
        stamp.quaternion.copy(car.quaternion);
        stamp.updateMatrix();
        marks.setMatrixAt(mark++ % 380, stamp.matrix);
        marks.count = Math.min(380, mark);
        marks.instanceMatrix.needsUpdate = true;
        previous[j].copy(point);
      }
    }
    if (Math.abs(d.speed) > 1 || d.wheels.some((w) => w.slip > 0.12))
      for (const t of d.wheels) {
        if (!t.contact || Math.random() > dt * (5 + q * 7)) continue;
        const a = particles[index++ % particles.length],
          s = a.sprite,
          water = t.kind === "water" || d.wet > 0.5;
        a.life = 1;
        s.visible = true;
        s.position.copy(t.point);
        s.material.color.setHex(
          t.kind === "deep" || t.kind === "clay" || t.kind === "mud"
            ? 0x532e17
            : water
              ? 0xc4daeb
              : 0xd5ab7b,
        );
        a.v.set(
          Math.random() - 0.5,
          water ? 3 : t.kind === "deep" ? 2.2 : 1,
          Math.random() - 0.5,
        );
      }
    for (const a of particles)
      if (a.life > 0) {
        a.life = Math.max(0, a.life - dt * 1.3);
        a.sprite.visible = a.life > 0;
        a.sprite.material.opacity = 0.59 * a.life;
        a.sprite.scale.setScalar(0.21 + (1 - a.life) * 1.25);
        a.sprite.position.addScaledVector(a.v, dt);
        a.v.y -= dt * 2;
      }
    for (let i = 0; i < 4; i++) {
      const m = contacts[i],
        wheel = d.wheels[i];
      m.visible = wheel.contact;
      m.quaternion.copy(car.quaternion).multiply(tilt);
      m.position.copy(wheel.point);
      m.position.y += 0.024;
    }
    stream.step(p, [500, 720, 1100][q]);
    land(p, q, d.wet, time, night);
    vehicles(d, traffic, q, night);
    walkers(d, traffic, q);
    const rear = new V(0, 0, 1).applyQuaternion(car.quaternion),
      yaw = Math.atan2(rear.x, rear.z);
    heading +=
      Math.atan2(Math.sin(yaw - heading), Math.cos(yaw - heading)) *
      (state.snap ? 1 : 1 - Math.exp(-dt * 6));
    const target = p.clone().add(new V(0, 0.53, 0));
    if (state.mode !== lastMode) {
      lastMode = state.mode;
      exterior(!state.mode);
      inside.root.visible = !!state.mode;
      camera.fov = state.mode ? 69 : 57;
      camera.near = state.mode ? 0.024 : 0.055;
      camera.updateProjectionMatrix();
    }
    if (state.mode) {
      if (!state.dragging && performance.now() - state.last > 2100) {
        state.orbit *= Math.exp(-dt * 3);
        state.pitch += (0.234 - state.pitch) * blend;
      }
      inside.update(
        d,
        dt,
        time,
        q,
        w === 2,
        camera,
        state.orbit,
        state.pitch,
        state.snap,
      );
    } else {
      if (performance.now() - state.last > 2400 && Math.abs(d.speed) > 1) {
        state.orbit *= Math.exp(-dt * 2);
        state.pitch += (0.234 - state.pitch) * blend;
      }
      const offset = new V().setFromSphericalCoords(
        7.64 * state.zoom + Math.min(1, Math.abs(d.speed) * 0.048),
        Math.PI / 2 - state.pitch - rear.y * 0.64,
        heading + state.orbit,
      );
      const desired = target.clone().add(offset);
      camera.position.lerp(desired, state.snap ? 1 : 1 - Math.exp(-dt * 13));
      const ray = camera.position.clone().sub(target);
      const hit = d.world.castRay(
        new R.Ray(target, ray.clone().normalize()),
        ray.length(),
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
    state.snap = false;
    renderer.render(scene, camera);
  }
  function dispose() {
    const resources = new Set<{ dispose(): void }>([earth, plants, envTex]);
    scene.traverse((obj) => {
      if (obj instanceof T.InstancedMesh) resources.add(obj);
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
    inside.dispose();
    disposeMaterials();
    sun.shadow.dispose();
    for (const r of resources) r.dispose();
  }
  return {
    render,
    async prepare(progress: (done: number, total: number) => void) {
      await vehicles.prepare(progress);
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
      resetMud();
      for (const a of particles) {
        a.sprite.visible = false;
        a.life = 0;
      }
      for (const v of previous) v.setScalar(0);
    },
    visible: () => scene.children.reduce((n, o) => n + Number(o.visible), 0),
  };
}
