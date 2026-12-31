import { chromium } from 'playwright';
import assert from 'node:assert/strict';

// Read the live framebuffer after each rendered frame. No screenshots/video:
// alternating black materials can disappear in a single captured frame.
const browser=await chromium.launch({channel:'chrome'});
try {
  const page=await browser.newPage({viewport:{width:1280,height:720}}),errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(0,1500));});
  await page.addInitScript(()=>localStorage.trailforge=JSON.stringify({quality:3,day:2,weather:1,muted:true}));
  await page.goto('http://127.0.0.1:4173');
  await page.evaluate(async()=>{
    const T=await import('/node_modules/.vite/deps/three.js');
    const {Drive}=await import('/src/vehicle/drive.ts');
    const reset=Drive.prototype.reset;
    Drive.prototype.reset=function(...args){window.drive=this;return reset.apply(this,args);};
    const before=T.Scene.prototype.onBeforeRender;
    let hooked=false;
    T.Scene.prototype.onBeforeRender=function(renderer,...args){
      before?.call(this,renderer,...args);
      if(hooked||!this.children.some(o=>o.material?.name==='depth-water'))return;
      hooked=true;
      window.world=this;window.renderer=renderer;
      window.samples=[];window.probe=false;window.mode='normal';
      const render=renderer.render.bind(renderer),gl=renderer.getContext();
      const pixels=new Uint8Array(384*128*4),previous=new Uint8Array(pixels.length);
      let reflected=0,mainCamera,disposed=0,havePrevious=false;
      for(const type of [T.Texture,T.Material,T.BufferGeometry,T.InstancedMesh]){
        const dispose=type.prototype.dispose;
        type.prototype.dispose=function(...args){disposed++;return dispose.apply(this,args);};
      }
      renderer.render=(scene,camera)=>{
        const target=renderer.getRenderTarget();
        const reflection=scene===window.world&&target&&target.width===target.height;
        if(reflection){reflected++;if(window.mode==='no-reflections')return;}
        else if(scene===window.world)mainCamera=camera;
        if(window.mode==='direct'&&!target&&scene!==window.world&&mainCamera)render(window.world,mainCamera);
        else render(scene,camera);
        if(target||!window.probe)return;
        gl.readPixels(Math.floor(gl.drawingBufferWidth*.35),Math.floor(gl.drawingBufferHeight*.57),384,128,gl.RGBA,gl.UNSIGNED_BYTE,pixels);
        let sum=0,black=0,changed=0;
        for(let i=0;i<pixels.length;i+=4){
          const v=(pixels[i]+pixels[i+1]+pixels[i+2])/3;
          const old=(previous[i]+previous[i+1]+previous[i+2])/3;
          sum+=v;if(v<8)black++;if(havePrevious&&Math.abs(v-old)>45)changed++;
        }
        window.samples.push({mean:sum/(pixels.length/4),black:black/(pixels.length/4),changed:changed/(pixels.length/4),reflected,disposed});
        previous.set(pixels);havePrevious=true;reflected=disposed=0;
      };
    };
  });
  const click=name=>page.getByRole('button',{name,exact:true}).click();
  await click('Play');await page.waitForSelector('#hud:not([hidden])',{timeout:120000});
  await page.evaluate(()=>{const d=window.drive;d.safe={x:110,z:14,yaw:0};d.reset();d.parking=true;});
  await page.waitForTimeout(4000);
  const results=[];
  for(const mode of (process.argv.includes('--diagnose')?['normal','direct','no-reflections','no-shadows']:['normal','low','medium','high','streaming','driving'])){
    if(['low','medium','high'].includes(mode)){
      await page.keyboard.press('Escape');await click('Settings');
      await page.locator('#fields select').first().selectOption(String(['low','medium','high'].indexOf(mode)+1));
      await click('Apply');await click('Resume');
    }
    if(mode==='streaming')await page.evaluate(()=>{const d=window.drive;d.safe={x:25,z:-664,yaw:Math.PI/2};d.reset();d.parking=true;});
    if(mode==='driving'){
      await page.evaluate(()=>{window.drive.parking=false;window.drive.gear=1;});
      await page.keyboard.down('w');
    }
    await page.evaluate(mode=>{
      window.mode=mode;window.probe=false;
      if(mode==='no-shadows'){
        window.renderer.shadowMap.enabled=false;
        window.world.traverse(o=>{if(o.material){for(const m of Array.isArray(o.material)?o.material:[o.material])m.needsUpdate=true;}});
      }
    },mode);
    await page.waitForTimeout(1200);
    await page.evaluate(()=>{window.samples=[];window.probe=true;});
    await page.waitForTimeout(['streaming','driving'].includes(mode)?16000:8000);
    results.push(await page.evaluate(mode=>{
      window.probe=false;
      const samples=window.samples.slice(2),means=samples.map(s=>s.mean),black=samples.map(s=>s.black);
      const average=a=>a.reduce((s,v)=>s+v,0)/Math.max(1,a.length);
      return {mode,frames:samples.length,meanRange:[Math.min(...means),Math.max(...means)],blackRange:[Math.min(...black),Math.max(...black)],largeChanges:samples.filter(s=>s.changed>.2).length,
        reflectionMean:average(samples.filter(s=>s.reflected).map(s=>s.mean)),ordinaryMean:average(samples.filter(s=>!s.reflected).map(s=>s.mean)),disposals:samples.reduce((s,v)=>s+v.disposed,0),position:window.drive.position.toArray(),speed:window.drive.speed};
    },mode));
  }
  await page.keyboard.up('w');
  console.log(JSON.stringify(results,null,2));
  assert.deepEqual(errors,[]);
  if(!process.argv.includes('--diagnose'))for(const result of results){
    assert(result.frames>100,'live frames were sampled');
    if(!['streaming','driving'].includes(result.mode))assert.equal(result.largeChanges,0,'no repeated black/color transitions in the stationary environment');
    assert(result.blackRange[1]<.25,'environment did not flash mostly black during gameplay');
  }
} finally {await browser.close();}
