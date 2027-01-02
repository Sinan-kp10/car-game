import * as T from "three";
import type { Drive } from "../vehicle/drive";
import { ground, poolAt } from "../world/map";
import { waterLevelAt } from "../world/water-network";
import { puddleAt } from "./surfaces";

const SOFT_KINDS = new Set(["sand", "dirt", "grass", "gravel", "rock"]);

// One instanced draw, fixed storage, and per-wheel emission credit independent
// of display refresh. Dust drifts; water spray and mud clods are ballistic.
export function tireParticles(scene:T.Scene,map:T.Texture) {
  const capacity=128, centers=new Float32Array(capacity*3), sizes=new Float32Array(capacity*2), colors=new Float32Array(capacity*4);
  const velocity=new Float32Array(capacity*3),life=new Float32Array(capacity),kind=new Uint8Array(capacity),credit=new Float32Array(4);
  const geometry=new T.InstancedBufferGeometry();
  geometry.setAttribute('position',new T.Float32BufferAttribute([-.5,-.5,0,.5,-.5,0,.5,.5,0,-.5,.5,0],3));
  geometry.setAttribute('uv',new T.Float32BufferAttribute([0,0,1,0,1,1,0,1],2));geometry.setIndex([0,1,2,0,2,3]);
  const centerAttr=new T.InstancedBufferAttribute(centers,3).setUsage(T.DynamicDrawUsage),sizeAttr=new T.InstancedBufferAttribute(sizes,2).setUsage(T.DynamicDrawUsage),colorAttr=new T.InstancedBufferAttribute(colors,4).setUsage(T.DynamicDrawUsage);
  geometry.setAttribute('center',centerAttr);geometry.setAttribute('size',sizeAttr);geometry.setAttribute('tint',colorAttr);
  const material=new T.ShaderMaterial({transparent:true,depthWrite:false,fog:true,uniforms:{...T.UniformsUtils.clone(T.UniformsLib.fog),map:{value:map}},
    vertexShader:`attribute vec3 center;attribute vec2 size;attribute vec4 tint;varying vec2 vUv;varying vec4 vTint;
    #include <fog_pars_vertex>
    void main(){vUv=uv;vTint=tint;vec4 mvPosition=modelViewMatrix*vec4(center,1.);mvPosition.xy+=position.xy*size;gl_Position=projectionMatrix*mvPosition;
    #include <fog_vertex>
    }`,
    fragmentShader:`uniform sampler2D map;varying vec2 vUv;varying vec4 vTint;
    #include <fog_pars_fragment>
    void main(){float alpha=texture2D(map,vUv).a*vTint.a;if(alpha<.005)discard;gl_FragColor=vec4(vTint.rgb,alpha);
    #include <fog_fragment>
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    }`});
  const mesh=new T.Mesh(geometry,material);mesh.frustumCulled=false;scene.add(mesh);
  const tint=new T.Color();let index=0,rainCredit=0;
  function emit(x:number,y:number,z:number,type:number,speed:number,heading:T.Vector3,budget:number){
    const i=index++%budget,j=i*3,k=i*4;
    life[i]=1;kind[i]=type;centers[j]=x;centers[j+1]=y+.06;centers[j+2]=z;
    velocity[j]=(Math.random()-.5)*(type?2:.6)-heading.x*speed*.12;
    velocity[j+1]=type?Math.min(3.8,.7+speed*.12):.35+Math.random()*.3;
    velocity[j+2]=(Math.random()-.5)*(type?2:.6)-heading.z*speed*.12;
    tint.setHex(type===2?0x66452d:type===1?0xc4d3d4:0xb8a185);
    colors[k]=tint.r;colors[k+1]=tint.g;colors[k+2]=tint.b;
  }
  const heading=new T.Vector3();
  return {
    update(dt:number,d:Drive,q:number,night:number,camera:T.Camera){
      const qi=Math.max(0,Math.min(2,q));
      const budget=[28,64,128][qi];geometry.instanceCount=budget;
      heading.set(0,0,-1).applyQuaternion(d.rotation);
      for(let i=0;i<4;i++){
        const w=d.wheels[i];if(!w.contact || w.point.distanceToSquared(camera.position)>45*45){credit[i]=0;continue;}
        const mud=w.kind==='mud'||w.kind==='deep';
        const water=!mud&&(w.kind==='water'||(d.wet>.3 && puddleAt(w.point.x,w.point.z,d.wet)>.4));
        const soft=mud||SOFT_KINDS.has(w.kind);
        if(!water&&!soft)continue;
        const speed=Math.abs(w.spin-w.previousSpin)*.483*120+Math.abs(d.speed);
        const intensity=Math.min(2,speed/12+w.slip*1.5);
        const rate=(water?10:mud?8:6)*[.42,.68,1][qi]*intensity*(water||mud?1:1-d.wet*.9);
        credit[i]=Math.min(4,credit[i]+dt*rate);
        while(credit[i]>=1){credit[i]--;emit(w.point.x,water?Math.max(w.point.y,poolAt(w.point.x,w.point.z)?.[2]??waterLevelAt(w.point.x,w.point.z)):w.point.y,w.point.z,mud?2:water?1:0,speed,heading,budget);}
      }
      rainCredit=Math.min(3,rainCredit+dt*d.raining*[0,6,12][qi]);
      while(rainCredit>=1){rainCredit--;const x=d.position.x+(Math.random()-.5)*22,z=d.position.z+(Math.random()-.5)*22;
        const y=Math.max(ground(x,z),poolAt(x,z)?.[2]??-Infinity);emit(x,y,z,1,0,heading,budget);}
      let active=0;
      for(let i=0;i<capacity;i++){
        if(i>=budget)life[i]=0;
        if(life[i]<=0){sizes[i*2]=sizes[i*2+1]=0;continue;}
        const type=kind[i],j=i*3;
        life[i]=Math.max(0,life[i]-dt*(type?2.2:.65));
        centers[j]+=velocity[j]*dt;centers[j+1]+=velocity[j+1]*dt;centers[j+2]+=velocity[j+2]*dt;
        velocity[j+1]-=dt*(type?9.81:.12);
        const size=type?.045+(1-life[i])*.09:.22+(1-life[i])*1.3;
        sizes[i*2]=size;sizes[i*2+1]=size*(type===1?2:1);
        colors[i*4+3]=(type?.65:.24)*life[i]*(1-night*.7);active++;
      }
      mesh.visible=active>0;
      if(active){centerAttr.needsUpdate=sizeAttr.needsUpdate=colorAttr.needsUpdate=true;}
    },
    reset(){life.fill(0);credit.fill(0);rainCredit=0;mesh.visible=false;},
    dispose(){scene.remove(mesh);geometry.dispose();material.dispose();}
  };
}
