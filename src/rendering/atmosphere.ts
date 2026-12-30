import * as T from "three";

// One shared scene/depth target. AO and shadowed air scattering run at reduced
// resolution; a depth-aware composite avoids bleeding across silhouettes.
export function atmosphere(renderer: T.WebGLRenderer, sun: T.DirectionalLight, car: T.Group) {
  const available = renderer.extensions.has("EXT_color_buffer_float");
  let sceneTarget: T.WebGLRenderTarget | undefined, effectsTarget: T.WebGLRenderTarget | undefined;
  const size = new T.Vector2();
  const headlights: T.SpotLight[] = [];
  car.traverse(o => { if (o instanceof T.SpotLight && o.distance > 20) headlights.push(o); });
  const direction = new T.Vector3();
  const uniforms = {
    sceneDepth: { value: null as T.Texture | null },
    sceneColor: { value: null as T.Texture | null },
    effects: { value: null as T.Texture | null },
    shadowDepth: { value: null as T.Texture | null },
    inverseProjection: { value: new T.Matrix4() },
    cameraWorld: { value: new T.Matrix4() },
    shadowMatrix: { value: new T.Matrix4() },
    pixels: { value: new T.Vector2() }, effectPixels: { value: new T.Vector2() },
    quality: { value: 0 }, density: { value: 0 },
    sunDirection: { value: new T.Vector3() }, sunColor: { value: new T.Color() },
    headPosition: { value: [new T.Vector3(), new T.Vector3()] },
    headDirection: { value: [new T.Vector3(), new T.Vector3()] },
    headPower: { value: 0 }, warmth: { value: 0 },
  };
  const vertexShader = `varying vec2 vUv; void main(){vUv=position.xy*.5+.5;gl_Position=vec4(position,1.);}`;
  const common = `varying vec2 vUv;
    uniform sampler2D sceneDepth; uniform mat4 inverseProjection,cameraWorld;
    uniform vec2 pixels,effectPixels; uniform float quality;
    vec3 positionAt(vec2 uv){float d=texture2D(sceneDepth,uv).r;vec4 v=inverseProjection*vec4(uv*2.-1.,d*2.-1.,1.);return v.xyz/v.w;}
  `;
  const effectMaterial = new T.ShaderMaterial({
    uniforms, depthTest: false, depthWrite: false, toneMapped: false, vertexShader,
    fragmentShader: common + `
    #include <packing>
    uniform sampler2D shadowDepth;uniform mat4 shadowMatrix;
    uniform float density,headPower; uniform vec3 sunDirection,sunColor,headPosition[2],headDirection[2];
    float lit(vec3 p){vec4 s=shadowMatrix*vec4(p,1.);vec3 c=s.xyz/s.w;
      if(any(lessThan(c,vec3(0.)))||any(greaterThan(c,vec3(1.))))return 1.;
      return step(c.z-.001,unpackRGBAToDepth(texture2D(shadowDepth,c.xy)));}
    void main(){
      float depth=texture2D(sceneDepth,vUv).r;vec3 p=positionAt(vUv);
      float ao=1.;
      if(quality>1.5 && depth<.999999 && -p.z<100.){
        vec3 n=normalize(cross(dFdx(p),dFdy(p)));if(dot(n,-p)<0.)n=-n;
        float radius=clamp(pixels.y/(-p.z*2.3),2.,32.);float occlusion=0.;
        for(int i=0;i<8;i++){
          float angle=float(i)*2.399963;vec2 delta=vec2(cos(angle),sin(angle))*radius*(.4+.6*float(i+1)/8.)/pixels;
          vec2 uv=clamp(vUv+delta,vec2(.001),vec2(.999));vec3 v=positionAt(uv)-p;float len=length(v);
          occlusion+=max(dot(n,v/max(len,.001))-.12,0.)*(1.-smoothstep(.15,1.4,len));
        }
        ao=clamp(1.-occlusion*.19,.72,1.);
      }
      vec3 origin=cameraWorld[3].xyz;
      vec3 ray=normalize(mat3(cameraWorld)*p);float distance=min(length(p),75.);
      float count=quality>1.5?12.:6.;float stepLength=distance/count;
      float phase=.06+.42*pow(max(dot(ray,sunDirection),0.),8.);
      vec3 scatter=vec3(0.);float transmission=1.;
      for(int i=0;i<12;i++){
        if(float(i)>=count)break;
        vec3 point=origin+ray*((float(i)+.5)*stepLength);
        float optical=min(.08,density*stepLength);
        vec3 light=sunColor*lit(point)*phase;
        if(headPower>0.)for(int j=0;j<2;j++){
          vec3 offset=point-headPosition[j];float len=length(offset);
          float cone=smoothstep(.86,.97,dot(offset/max(len,.001),headDirection[j]));
          light+=vec3(1.,.88,.67)*cone*headPower/(1.+len*len*.12)*(1.-smoothstep(35.,55.,len));
        }
        scatter+=light*optical*transmission;
        transmission*=exp(-optical);
      }
      gl_FragColor=vec4(scatter,ao);
    }`,
  });
  const composite = new T.ShaderMaterial({
    uniforms, depthTest: false, depthWrite: false, vertexShader,
    fragmentShader: common + `
    uniform sampler2D sceneColor,effects;uniform float warmth;
    void main(){
      vec3 base=texture2D(sceneColor,vUv).rgb;
      float depth=-positionAt(vUv).z;vec4 effect=vec4(0.);float sum=0.;
      for(int i=0;i<4;i++){
        vec2 uv=clamp(vUv+vec2(float(i%2)-.5,float(i/2)-.5)/effectPixels,vec2(.001),vec2(.999));
        float difference=abs(-positionAt(uv).z-depth);
        float weight=1./(1.+difference*12./max(1.,depth*.04));
        effect+=texture2D(effects,uv)*weight;sum+=weight;
      }
      effect/=max(sum,.0001);
      vec3 color=base*effect.a+effect.rgb;
      color*=mix(vec3(1.),vec3(1.018,1.,.981),warmth);
      float luma=dot(color,vec3(.2126,.7152,.0722));color=mix(vec3(luma),color,1.015);
      gl_FragColor=vec4(color,1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,
  });
  const geometry = new T.BufferGeometry();
  geometry.setAttribute("position", new T.Float32BufferAttribute([-1,-1,0, 3,-1,0, -1,3,0],3));
  const quad = new T.Mesh(geometry,effectMaterial), screen = new T.Scene(), screenCamera = new T.Camera();
  quad.frustumCulled = false; screen.add(quad);
  function release() { sceneTarget?.dispose(); effectsTarget?.dispose(); sceneTarget=effectsTarget=undefined; }
  return {
    render(scene: T.Scene, camera: T.PerspectiveCamera, q: number, fog: T.FogExp2, warm: number) {
      if(q===0 || !available){release();renderer.setRenderTarget(null);renderer.render(scene,camera);return;}
      renderer.getDrawingBufferSize(size);
      const scale=q===2?.5:.35;
      if(!sceneTarget){
        sceneTarget=new T.WebGLRenderTarget(size.x,size.y,{type:T.HalfFloatType,depthBuffer:true});
        sceneTarget.depthTexture=new T.DepthTexture(size.x,size.y,T.UnsignedIntType);
        sceneTarget.samples=2;
        effectsTarget=new T.WebGLRenderTarget(Math.ceil(size.x*scale),Math.ceil(size.y*scale),{type:T.HalfFloatType,depthBuffer:false});
      }
      const ew = Math.ceil(size.x * scale), eh = Math.ceil(size.y * scale);
      if (sceneTarget.width !== size.x || sceneTarget.height !== size.y) sceneTarget.setSize(size.x, size.y);
      if (effectsTarget!.width !== ew || effectsTarget!.height !== eh) effectsTarget!.setSize(ew, eh);
      uniforms.sceneColor.value=sceneTarget.texture;uniforms.sceneDepth.value=sceneTarget.depthTexture;
      uniforms.effects.value=effectsTarget!.texture;uniforms.quality.value=q;
      uniforms.pixels.value.copy(size);uniforms.effectPixels.value.set(effectsTarget!.width,effectsTarget!.height);
      uniforms.inverseProjection.value.copy(camera.projectionMatrixInverse);
      uniforms.density.value=fog.density*.9;uniforms.warmth.value=warm;
      renderer.setRenderTarget(sceneTarget);renderer.render(scene,camera);
      uniforms.cameraWorld.value.copy(camera.matrixWorld);
      uniforms.shadowDepth.value=sun.shadow.map?.texture??sceneTarget.depthTexture;
      uniforms.shadowMatrix.value.copy(sun.shadow.matrix);
      uniforms.sunDirection.value.subVectors(sun.position,sun.target.position).normalize();
      uniforms.sunColor.value.copy(sun.color).multiplyScalar(sun.intensity);
      uniforms.headPower.value=headlights[0]?.intensity?2.5:0;
      for(let i=0;i<headlights.length;i++){
        headlights[i].getWorldPosition(uniforms.headPosition.value[i]);
        headlights[i].target.getWorldPosition(direction);
        uniforms.headDirection.value[i].subVectors(direction,uniforms.headPosition.value[i]).normalize();
      }
      quad.material=effectMaterial;renderer.setRenderTarget(effectsTarget!);renderer.render(screen,screenCamera);
      quad.material=composite;renderer.setRenderTarget(null);renderer.render(screen,screenCamera);
    },
    dispose(){release();geometry.dispose();effectMaterial.dispose();composite.dispose();}
  };
}
