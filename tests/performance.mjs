import { chromium } from 'playwright';
import assert from 'node:assert/strict';

// Test-only counters: production gameplay does not install GPU instrumentation.
const browser=await chromium.launch({channel:'chrome'});
try {
 const page=await browser.newPage({viewport:{width:1280,height:720}}),errors=[];
 page.on('pageerror',e=>errors.push(e.message));
 page.on('console',m=>{if(m.type()==='error')errors.push(m.text());});
 page.on('response',r=>{if(r.status()>=400)errors.push(`${r.status()} ${r.url()}`);});
 await page.addInitScript(()=>{
   localStorage.trailforge=JSON.stringify({quality:1,day:2,weather:1,muted:true,fps:true});
   window.renderCounts={calls:0,triangles:0};
   for(const [name,instanced] of [['drawElements',false],['drawElementsInstanced',true]]){
     const original=WebGL2RenderingContext.prototype[name];
     WebGL2RenderingContext.prototype[name]=function(...args){
       window.renderCounts.calls++;
       if(args[0]===this.TRIANGLES)window.renderCounts.triangles+=args[1]/3*(instanced?args[4]:1);
       return original.apply(this,args);
     };
   }
 });
 await page.goto(process.env.BENCH_URL??'http://127.0.0.1:4173');
 const click=name=>page.getByRole('button',{name,exact:true}).click();
 const start=Date.now();await click('Play');await page.waitForSelector('#hud:not([hidden])',{timeout:120000});
 console.log('Load to HUD ms',Date.now()-start);
 const results=[];
 for(const preset of ['Low','Medium','High','Auto']){
   if(preset!=='Low'){
     await page.keyboard.press('Escape');await click('Settings');
     await page.locator('#fields select').first().selectOption(String(['Auto','Low','Medium','High'].indexOf(preset)));
     await click('Apply');await click('Resume');
   }
   await page.waitForTimeout(3500);
   results.push(await page.evaluate(async preset=>{
     const canvas=document.querySelector('body > canvas'),gl=canvas.getContext('webgl2'),ext=gl.getExtension('WEBGL_debug_renderer_info');
     const frames=[],draws=[],triangles=[];let last=await new Promise(requestAnimationFrame),start=last;
     window.renderCounts.calls=window.renderCounts.triangles=0;
     while(last-start<5000){const now=await new Promise(requestAnimationFrame);frames.push(now-last);last=now;draws.push(window.renderCounts.calls);triangles.push(window.renderCounts.triangles);window.renderCounts.calls=window.renderCounts.triangles=0;}
     frames.sort((a,b)=>a-b);
     return {preset,gpu:ext?gl.getParameter(ext.UNMASKED_RENDERER_WEBGL):'unknown',fps:+(frames.length*1000/(last-start)).toFixed(2),p95:frames[Math.floor(frames.length*.95)],draws:[Math.min(...draws),Math.max(...draws)],triangles:[Math.min(...triangles),Math.max(...triangles)],heapMB:performance.memory?Math.round(performance.memory.usedJSHeapSize/1048576):null,width:canvas.width,height:canvas.height};
   },preset));
 }
 console.log(JSON.stringify(results,null,2));assert.deepEqual(errors,[]);
}finally{await browser.close();}
