import { chromium } from 'playwright';
import assert from 'node:assert/strict';
const browser = await chromium.launch({channel:'chrome'});
try {
  const page = await browser.newPage({viewport:{width:1280,height:720}}), errors=[], assets=[];
  page.on('pageerror',e=>{errors.push(e.message);console.log('PAGE ERROR',e.message);});
  page.on('console',m=>{if(m.type()==='error'){errors.push(m.text());console.log(m.text().slice(0,1400));}});
  page.on('request',r=>{if(/models\/(tree|grass|vehicles)\//.test(r.url()))assets.push(r.url());});
  await page.addInitScript(()=>localStorage.trailforge=JSON.stringify({quality:1,day:2,weather:1,muted:true,fps:true}));
  await page.goto('http://127.0.0.1:4173');
  await page.evaluate(async()=>{
    const T=await import('/node_modules/.vite/deps/three.js');
    const main=await (await fetch('/src/main.ts')).text();
    const drivePath=main.match(/from ["']([^"']*vehicle\/drive[^"']*)["']/)[1];
    const {Drive}=await import(drivePath), reset=Drive.prototype.reset;
    Drive.prototype.reset=function(...args){window.drive=this;return reset.apply(this,args);};
    const before=T.Scene.prototype.onBeforeRender;
    T.Scene.prototype.onBeforeRender=function(renderer,...args){
      before?.call(this,renderer,...args);
      if(!this.children.some(o=>o.name==='GLB trees'))return;
      window.world=this;window.renderer=renderer;
      for(const o of this.children)if(o.material?.name==='depth-water'&&!o.material.userData.probe){
        const compile=o.material.onBeforeCompile;o.material.userData.probe=true;
        o.material.onBeforeCompile=function(shader,r){compile.call(this,shader,r);window.water=shader.uniforms;};
      }
    };
  });
  const click=name=>page.getByRole('button',{name,exact:true}).click();
  await click('Play');
  const results=[];
  for(const id of ['timber','waterlands','highland']){
    await page.locator(`[data-map="${id}"]`).click();
    await page.waitForSelector('#hud:not([hidden])',{timeout:120000});
    await page.waitForTimeout(1000);
    if(id==='timber'){
      await page.evaluate(()=>{const d=window.drive;d.safe={x:-4,z:244,yaw:0};d.reset();d.parking=true;});
      await page.waitForTimeout(3000);
    }
    const sample=await page.evaluate(async()=>{
      let last=await new Promise(requestAnimationFrame),start=last,n=0,calls=0,triangles=0;
      const intervals=[];
      while(last-start<2000){const next=await new Promise(requestAnimationFrame);intervals.push(next-last);last=next;n++;calls=Math.max(calls,window.renderer.info.render.calls);triangles=Math.max(triangles,window.renderer.info.render.triangles);}
      intervals.sort((a,b)=>a-b);
      return {fps:+(n*1000/(last-start)).toFixed(1),p95:intervals[Math.floor(intervals.length*.95)],calls,triangles,
        progress:document.getElementById('route-progress').textContent,position:window.drive.position.toArray(),textures:window.renderer.info.memory.textures,
        trees:window.world.children.filter(o=>o.name==='GLB trees').reduce((s,o)=>s+o.count,0)};
    });
    assert(sample.position.every(Number.isFinite));assert(sample.trees>100);
    results.push({id,...sample});
    if(process.env.EXPEDITION_IMAGE&&id==='timber')await page.screenshot({path:process.env.EXPEDITION_IMAGE});
    // Reach an actual checkpoint and exercise both restart actions.
    await page.evaluate(async()=>{
      const {RouteProgress}=await import('/src/world/checkpoints.ts');
      const p=new RouteProgress().points[0],d=window.drive;d.safe={x:p.x,z:p.z,yaw:p.yaw};d.reset();d.parking=true;
    });
    await page.waitForTimeout(800);
    assert((await page.locator('#route-progress').textContent()).includes('1/'));
    await page.keyboard.press('Escape');await click('Restart from Checkpoint');
    await page.waitForSelector('#hud:not([hidden])',{timeout:120000});
    await page.waitForFunction(()=>!document.getElementById('load').hidden?document.getElementById('load').classList.contains('fade-out'):true);
    await page.waitForTimeout(600);
    await page.keyboard.press('Escape');await click('Restart Map');
    await page.waitForTimeout(1200);
    await page.waitForSelector('#hud:not([hidden])',{timeout:120000});
    assert((await page.locator('#route-progress').textContent()).includes('0/'));
    if(id==='waterlands'){
      await page.evaluate(()=>{const d=window.drive;d.safe={x:110,z:24,yaw:0};d.reset();d.parking=true;});
      await page.waitForTimeout(3000);
      const reflection=await page.evaluate(()=>({strength:window.water?.waterReflectionStrength.value,size:window.water?.waterReflection.value?.image.width}));
      console.log('REFLECTION',reflection);assert.equal(reflection.strength,1);assert.equal(reflection.size,128);
    }
    await page.keyboard.press('Escape');await click('Return to Map Selection');
    assert.equal(await page.locator('#atlas').count(),0);
  }
  assert.equal(assets.length,3,'Shared GLBs load once across all maps');
  assert.deepEqual(errors,[]);
  console.log(JSON.stringify({results,assets},null,2));
}finally{await browser.close();}
