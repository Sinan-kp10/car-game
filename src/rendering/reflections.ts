import * as T from "three";
import { Reflector } from "three/examples/jsm/objects/Reflector.js";

export function waterReflection(material: T.Material) {
  const uniforms = {
    waterReflection: { value: null as T.Texture | null },
    waterReflectionMatrix: { value: new T.Matrix4() },
    waterReflectionPlane: { value: -10000 },
    waterReflectionStrength: { value: 0 },
  };
  const surfaces: { mesh: T.Mesh; bounds: T.Box3 }[] = [];
  const frustum=new T.Frustum(), matrix=new T.Matrix4(), inverse=new T.Matrix4();
  const closest=new T.Vector3(), lastCamera=new T.Vector3(Infinity,Infinity,Infinity);
  const lastRotation=new T.Quaternion();
  let mirror: Reflector | undefined, lastTime=-Infinity, lastPlane=-10000;
  function release(){if(mirror){mirror.dispose();mirror.geometry.dispose();mirror=undefined;}uniforms.waterReflection.value=null;uniforms.waterReflectionStrength.value=0;}
  return {
    uniforms,
    add(mesh:T.Mesh){surfaces.push({mesh,bounds:new T.Box3().setFromObject(mesh)});},
    render(renderer:T.WebGLRenderer,scene:T.Scene,camera:T.PerspectiveCamera,q:number,time:number){
      if(q===0 || !renderer.extensions.has('EXT_color_buffer_float')){release();return;}
      camera.updateMatrixWorld();
      frustum.setFromProjectionMatrix(matrix.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));
      let selected:typeof surfaces[number]|undefined, nearest=65*65;
      for(const surface of surfaces){
        if(camera.position.y<surface.mesh.position.y+.08 || !frustum.intersectsBox(surface.bounds))continue;
        surface.bounds.clampPoint(camera.position,closest);
        const distance=closest.distanceToSquared(camera.position);
        if(distance<nearest){nearest=distance;selected=surface;}
      }
      if(!selected){uniforms.waterReflectionStrength.value=0;return;}
      if(!mirror){mirror=new Reflector(new T.PlaneGeometry(1,1),{textureWidth:256,textureHeight:256,multisample:0,clipBias:.003});mirror.rotation.x=-Math.PI/2;lastTime=-Infinity;}
      const resolution=q===2?512:256, target=mirror.getRenderTarget();
      if(target.width!==resolution){target.setSize(resolution,resolution);lastTime=-Infinity;}
      const plane=selected.mesh.position.y;
      const changed=Math.abs(plane-lastPlane)>.01 || lastCamera.distanceToSquared(camera.position)>4 || lastRotation.angleTo(camera.quaternion)>.08;
      uniforms.waterReflectionStrength.value=1;
      if(!changed && time-lastTime<(q===2?1/15:1/8))return;
      mirror.position.set(0,plane,0);mirror.updateMatrixWorld(true);
      const needsShadow=renderer.shadowMap.needsUpdate;
      material.visible=false;renderer.shadowMap.needsUpdate=false;
      try {
        mirror.onBeforeRender(renderer,scene,camera,mirror.geometry,mirror.material as T.Material,null!);
        const shader=mirror.material as T.ShaderMaterial;
        uniforms.waterReflection.value=target.texture;
        uniforms.waterReflectionMatrix.value.copy(shader.uniforms.textureMatrix.value).multiply(inverse.copy(mirror.matrixWorld).invert());
        uniforms.waterReflectionPlane.value=plane;
        lastTime=time;lastPlane=plane;lastCamera.copy(camera.position);lastRotation.copy(camera.quaternion);
      } finally {material.visible=true;renderer.shadowMap.needsUpdate=needsShadow;}
    },
    dispose:release,
  };
}

