import * as T from "three";

// Keep the supplied HDRI for clear noon. Twilight, moonlight and overcast use
// the same sky shader as the visible dome, captured only when lighting changes.
export function skyEnvironment(renderer:T.WebGLRenderer, scene:T.Scene, sky:T.Mesh, daylight:T.Texture) {
  const captureScene=new T.Scene();
  const dome=new T.Mesh(sky.geometry,sky.material);dome.scale.setScalar(10/4600);captureScene.add(dome);
  let generator:T.PMREMGenerator|undefined,target:T.WebGLRenderTarget|undefined;
  let lastTime=-Infinity,lastNight=-1,lastCloud=-1,lastWarm=-1,lastQuality=-1;
  return {
    update(time:number,night:number,cloud:number,warm:number,q:number,sun:T.Vector3){
      const hdr=night<.025 && cloud<.025 && warm<.06 && sun.y>.65;
      if(hdr){scene.environment=daylight;scene.environmentRotation.y=Math.atan2(sun.x,sun.z);return;}
      const changed=Math.abs(night-lastNight)>.12 || Math.abs(cloud-lastCloud)>.2 || Math.abs(warm-lastWarm)>.2;
      if(!target || q!==lastQuality || (time-lastTime>=(q===2?8:16) && changed)){
        generator??=new T.PMREMGenerator(renderer);
        const next=generator.fromScene(captureScene,.03,.1,20,{size:q===2?128:64});
        target?.dispose();target=next;lastTime=time;lastNight=night;lastCloud=cloud;lastWarm=warm;lastQuality=q;
      }
      scene.environment=target.texture;scene.environmentRotation.set(0,0,0);
    },
    dispose(){target?.dispose();generator?.dispose();}
  };
}
