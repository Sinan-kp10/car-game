import { chromium } from 'playwright';
import assert from 'node:assert/strict';
const browser=await chromium.launch({channel:'chrome'});
try {
 const p=await browser.newPage({viewport:{width:1280,height:720}}),errors=[];
 p.on('pageerror',e=>errors.push(e.message));p.on('console',m=>{if(m.type()==='error')errors.push(m.text());});
 await p.addInitScript(()=>{localStorage.trailforge=JSON.stringify({quality:1,day:2,weather:1,muted:true});});
 await p.goto('http://127.0.0.1:4173');
 await p.evaluate(async()=>{const {Drive}=await import('/src/vehicle/drive.ts');const reset=Drive.prototype.reset;Drive.prototype.reset=function(...args){window.testDrive=this;return reset.apply(this,args);};});
 await p.getByRole('button',{name:'Play',exact:true}).click();await p.waitForSelector('#hud:not([hidden])',{timeout:120000});
 await p.evaluate(async()=>{
   const resources=performance.getEntriesByType('resource').map(r=>r.name);
   const T=await import(resources.find(s=>/\/deps\/three\.js\?/.test(s)));
   const {default:R}=await import(resources.find(s=>s.includes('/deps/@dimforge_rapier3d-compat.js?')));
   const d=window.testDrive;d.safe={x:267,z:282,yaw:0};d.reset();d.parking=true;d.setManual(true);
   const scene=d.winches.anchors.find(a=>a.visuals.length).visuals[0].object.parent;
   window.testScene=scene;
   for(const [name,x,z] of [['Test front',273,276],['Test far',278,274],['Test rear',267,287]]){
     const mesh=new T.Mesh(new T.BoxGeometry(1,1.5,1),new T.MeshStandardMaterial({color:0x78826b}));mesh.position.set(x,23.65,z);scene.add(mesh);mesh.updateMatrixWorld();
     d.world.createCollider(R.ColliderDesc.cuboid(.5,.75,.5).setTranslation(x,23.65,z));
     const a=d.winches.register(name,x,24.05,z,.65);a.visuals.push({object:mesh,instance:-1});
   }
 });
 await p.waitForTimeout(1200);
 await p.keyboard.press('b');assert.equal(await p.locator('#winch-world').isVisible(),false);
 await p.keyboard.press('c');assert(await p.getByRole('button',{name:'Front Winch',exact:true}).isVisible());assert(await p.getByRole('button',{name:'Rear Winch',exact:true}).isVisible());
 assert.equal(await p.evaluate(()=>!!document.pointerLockElement),false);assert.equal(await p.evaluate(()=>document.body.classList.contains('cursor-hidden')),false);
 await p.keyboard.down('ShiftLeft');assert.equal(await p.evaluate(()=>window.testDrive.selecting),false);await p.keyboard.up('ShiftLeft');
 await p.getByRole('button',{name:'Front Winch',exact:true}).click();
 const far=p.getByRole('button',{name:'Test far',exact:true});await far.hover();
 await p.waitForFunction(()=>document.querySelector('.winch-distance').dataset.valid==='false');
 assert(parseFloat(await p.locator('.winch-distance').textContent())>10);await far.click();assert.equal(await p.evaluate(()=>window.testDrive.winches.active),-1);
 const near=p.getByRole('button',{name:'Test front',exact:true});await near.hover();await p.waitForFunction(()=>document.querySelector('.winch-distance').dataset.valid==='true');
 assert(await p.evaluate(()=>{const overlay=window.testScene.getObjectsByProperty('name','winch-hover').filter(o=>o.visible);return overlay.length===1 && overlay[0].material.transparent && overlay[0].material.opacity<.5 && overlay[0].material.color.g>overlay[0].material.color.r;}));
 // Pick the visible box itself, away from its marker.
 const box=await near.boundingBox();await p.mouse.move(box.x+box.width/2,box.y+box.height/2+15);await p.waitForTimeout(100);await p.mouse.click(box.x+box.width/2,box.y+box.height/2+15);
 await p.waitForFunction(()=>window.testDrive.winches.active===0);
 assert.equal(await p.locator('#winch-world').isVisible(),false);assert((await p.locator('#winch-hud').textContent()).includes('Front Winch connected'));
 const initial=await p.evaluate(()=>window.testDrive.winches.cables[0].length);
 await p.keyboard.down('z');await p.waitForTimeout(550);assert.equal(await p.evaluate(()=>window.testDrive.winches.cables[0].mode),-1);await p.keyboard.up('z');
 assert.equal(await p.evaluate(()=>window.testDrive.winches.cables[0].mode),0);assert((await p.evaluate(()=>window.testDrive.winches.cables[0].length))<initial);
 const retracted=await p.evaluate(()=>window.testDrive.winches.cables[0].length);
 await p.keyboard.down('x');await p.waitForTimeout(450);await p.keyboard.up('x');assert((await p.evaluate(()=>window.testDrive.winches.cables[0].length))>retracted);
 await p.keyboard.press('c');assert.equal(await p.evaluate(()=>window.testDrive.winches.active),-1);assert.equal(await p.locator('#winch-hud').isVisible(),false);
 await p.keyboard.press('c');await p.getByRole('button',{name:'Rear Winch',exact:true}).click();
 await p.mouse.move(600,300);await p.mouse.down({button:'right'});await p.mouse.move(1100,300,{steps:15});await p.mouse.up({button:'right'});await p.waitForTimeout(600);
 assert.equal(await p.evaluate(()=>!!document.pointerLockElement),false);
 await p.getByRole('button',{name:'Test rear',exact:true}).click();await p.waitForFunction(()=>window.testDrive.winches.active===1);
 await p.keyboard.press('c');await p.keyboard.press('c');await p.keyboard.press('c');assert.equal(await p.locator('#winch-world').isVisible(),false);
 await p.mouse.click(640,320);await p.waitForTimeout(100);assert(await p.evaluate(()=>!!document.pointerLockElement));
 await p.keyboard.press('c');await p.waitForFunction(()=>!document.pointerLockElement);await p.keyboard.press('Escape');assert(await p.locator('#hud').isVisible());
 await p.keyboard.press('v');await p.waitForTimeout(120);assert(await p.locator('#hud.inside').isVisible());await p.keyboard.press('c');await p.waitForTimeout(120);assert.equal(await p.locator('#hud.inside').count(),0);await p.keyboard.press('c');await p.waitForTimeout(120);assert(await p.locator('#hud.inside').isVisible());
 assert.deepEqual(errors,[]);console.log('World-space front/rear selection, direct object picking, green/red hover, controls, cancellation, camera, shifter and pointer-lock restoration PASS');
}finally{await browser.close();}
