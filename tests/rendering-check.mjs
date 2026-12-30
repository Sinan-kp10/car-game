import { chromium } from 'playwright';
import assert from 'node:assert/strict';
const browser=await chromium.launch({channel:'chrome'});
try {
 const page=await browser.newPage({viewport:{width:1280,height:720}}), errors=[];
 page.on('pageerror',e=>errors.push(e.message));
 page.on('console',m=>{if(m.type()==='error')errors.push(m.text());});
 await page.addInitScript(()=>{let seed=421;Math.random=()=>((seed=(1664525*seed+1013904223)>>>0)/4294967296);localStorage.trailforge=JSON.stringify({quality:1,day:2,weather:1,muted:true});});
 await page.goto('http://127.0.0.1:4173');
 await page.evaluate(async()=>{
   const {Drive}=await import('/src/vehicle/drive.ts');
   const reset=Drive.prototype.reset; Drive.prototype.reset=function(...args){window.testDrive=this;return reset.apply(this,args);};

 });
 const click=name=>page.getByRole('button',{name,exact:true}).click();
 await click('Play');await page.waitForSelector('#hud:not([hidden])',{timeout:120000});
 await page.keyboard.press('F3');
 await page.evaluate(()=>{const d=window.testDrive;d.safe={x:0,z:4,yaw:Math.PI/2};d.reset();d.parking=true;});
 const results=[];
 for(let q=0;q<3;q++) {
   if(q){await page.keyboard.press('Escape');await click('Settings');await page.locator('#fields select').first().selectOption(String(q+1));await click('Apply');await click('Resume');}
   await page.waitForTimeout(3500);
   results.push(await page.evaluate(async(q)=>{
     const canvas=document.querySelector('body > canvas'), gl=canvas.getContext('webgl2'),ext=gl.getExtension('WEBGL_debug_renderer_info');
     const times=[];let last=await new Promise(requestAnimationFrame),start=last;
     while(last-start<5000){const now=await new Promise(requestAnimationFrame);times.push(now-last);last=now;}
     times.sort((a,b)=>a-b);
     const stats=document.querySelector('pre').textContent;
     return {preset:['Low','Medium','High'][q],gpu:ext?gl.getParameter(ext.UNMASKED_RENDERER_WEBGL):'unavailable',fps:+(times.length*1000/(last-start)).toFixed(2),p95:times[Math.floor(times.length*.95)],stats,width:canvas.width,height:canvas.height};
   },q));
 }
 console.log(JSON.stringify(results,null,2));
 if(process.argv.includes('--validate')) {
   // Exercise fog/night headlights, cockpit, rain, mud and return to Low.
   for(const [weather,day] of [['4','3'],['3','1']]) {
     await page.keyboard.press('Escape');await click('Settings');
     const fields=page.locator('#fields select');await fields.nth(1).selectOption(weather);await fields.last().selectOption(day);
     await click('Apply');await click('Resume');await page.keyboard.press('l');await page.waitForTimeout(1800);await page.keyboard.press('v');await page.waitForTimeout(800);await page.keyboard.press('v');
   }
   await page.evaluate(()=>{const d=window.testDrive;d.safe={x:340,z:256,yaw:0};d.reset();});await page.waitForTimeout(2500);
   await page.keyboard.press('Escape');await click('Settings');await page.locator('#fields select').first().selectOption('1');await click('Apply');await click('Resume');await page.waitForTimeout(1000);
   assert(await page.locator('#hud').isVisible());
 }
 assert.deepEqual(errors,[]);console.log('Rendering compatibility PASS');
}finally{await browser.close();}
