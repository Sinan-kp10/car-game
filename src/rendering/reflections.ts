import * as T from "three";
import { Reflector } from "three/examples/jsm/objects/Reflector.js";

// Restored from 63d4104, with explicit renderer-state restoration and a bounded
// scene capture. One visible water elevation shares one target, even on Low.
export function waterReflection(material: T.Material) {
  const uniforms = {
    waterReflection: { value: null as T.Texture | null },
    waterReflectionMatrix: { value: new T.Matrix4() },
    waterReflectionPlane: { value: -10000 },
    waterReflectionStrength: { value: 0 },
  };
  const surfaces: { mesh: T.Mesh; bounds: T.Box3 }[] = [];
  const frustum = new T.Frustum(), matrix = new T.Matrix4(), inverse = new T.Matrix4();
  const closest = new T.Vector3(), tmpCenter = new T.Vector3(), viewport = new T.Vector4(), scissor = new T.Vector4();
  const hidden: T.Object3D[] = [];
  const lastPosition = new T.Vector3();
  const lastRotation = new T.Quaternion();
  let mirror: Reflector | undefined, lastTime = -Infinity, lastPlane = -10000, lastRevision = -1;
  return {
    uniforms,
    add(mesh: T.Mesh) { surfaces.push({ mesh, bounds: new T.Box3().setFromObject(mesh) }); },
    render(renderer: T.WebGLRenderer, scene: T.Scene, camera: T.PerspectiveCamera, q: number, time: number, revision: number) {
      frustum.setFromProjectionMatrix(matrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
      const qi = Math.max(0, Math.min(2, q));
      let selected: typeof surfaces[number] | undefined, nearest = [60, 85, 115][qi] ** 2;
      for (const surface of surfaces) {
        if (!surface.mesh.visible || camera.position.y < surface.mesh.position.y + .08 || !frustum.intersectsBox(surface.bounds)) continue;
        surface.bounds.clampPoint(camera.position, closest);
        const distance = closest.distanceToSquared(camera.position);
        if (distance < nearest) { nearest = distance; selected = surface; }
      }
      if (!selected) { uniforms.waterReflectionStrength.value = 0; return; }
      if (!mirror) {
        mirror = new Reflector(new T.PlaneGeometry(1, 1), { textureWidth: 128, textureHeight: 128, multisample: 0, clipBias: .003 });
        mirror.rotation.x = -Math.PI / 2;
      }
      const target = mirror.getRenderTarget(), resolution = [128, 256, 384][qi];
      if (target.width !== resolution) { target.setSize(resolution, resolution); lastTime = -Infinity; }
      const type = renderer.extensions.has("EXT_color_buffer_float") ? T.HalfFloatType : T.UnsignedByteType;
      if (target.texture.type !== type) { target.dispose(); target.texture.type = type; lastTime = -Infinity; }
      const plane = selected.mesh.position.y;
      const moved = lastPosition.distanceToSquared(camera.position) > .015 ||
        Math.abs(lastRotation.dot(camera.quaternion)) < .99995;
      // While parked, the water shader still animates waves and distortion from
      // the cached image. Refresh promptly when the view or streamed scene changes.
      const interval = moved || revision !== lastRevision ? [1/8, 1/12, 1/20][qi] : [.5, .4, .33][qi];
      if (Math.abs(plane - lastPlane) < .01 && time - lastTime < interval) {
        uniforms.waterReflectionStrength.value = 1; return;
      }
      const previousTarget = renderer.getRenderTarget(), needsShadow = renderer.shadowMap.needsUpdate;
      const autoShadow = renderer.shadowMap.autoUpdate, xr = renderer.xr.enabled;
      const scissorTest = renderer.getScissorTest(), visible = material.visible;
      renderer.getViewport(viewport); renderer.getScissor(scissor);
      const distanceLimit = [95, 150, 220][qi];
      scene.traverseVisible(object => {
        if (!(object instanceof T.Mesh) || object instanceof T.BatchedMesh) return;
        const bounds = object instanceof T.InstancedMesh ? object.boundingSphere : object.geometry.boundingSphere;
        if (object.name === "GLB grass" || (bounds && tmpCenter.copy(bounds.center).applyMatrix4(object.matrixWorld).distanceTo(camera.position) - bounds.radius > distanceLimit)) {
          hidden.push(object); object.visible = false;
        }
      });
      material.visible = false; renderer.shadowMap.needsUpdate = false;
      renderer.shadowMap.autoUpdate = false;
      mirror.position.set(0, plane, 0); mirror.updateMatrixWorld(true);
      try {
        mirror.onBeforeRender(renderer, scene, camera, mirror.geometry, mirror.material as T.Material, null!);
        uniforms.waterReflection.value = target.texture;
        uniforms.waterReflectionMatrix.value.copy((mirror.material as T.ShaderMaterial).uniforms.textureMatrix.value)
          .multiply(inverse.copy(mirror.matrixWorld).invert());
        uniforms.waterReflectionPlane.value = plane;
        uniforms.waterReflectionStrength.value = 1;
        lastTime = time; lastPlane = plane; lastRevision = revision;
        lastPosition.copy(camera.position);
        lastRotation.copy(camera.quaternion);
      } finally {
        for (const object of hidden) object.visible = true;
        hidden.length = 0; material.visible = visible;
        renderer.setRenderTarget(previousTarget); renderer.setViewport(viewport);
        renderer.setScissor(scissor); renderer.setScissorTest(scissorTest);
        renderer.shadowMap.needsUpdate = needsShadow; renderer.shadowMap.autoUpdate = autoShadow; renderer.xr.enabled = xr;
      }
    },
    dispose() { mirror?.dispose(); mirror?.geometry.dispose(); surfaces.length = 0; uniforms.waterReflection.value = null; },
  };
}
