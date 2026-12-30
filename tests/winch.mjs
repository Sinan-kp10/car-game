import assert from 'node:assert/strict';
import R from '@dimforge/rapier3d-compat';
import { Vector3, Scene } from 'three';
import { Drive, dt } from '../src/vehicle/drive.ts';
import { winchRange, winchCapacity } from '../src/vehicle/winch.ts';
import { populate } from '../src/world/obstacles.ts';
import { rockSystem, buildRockGeometries } from '../src/world/rocks.ts';
await R.init();
const d=new Drive(), keys=new Set();
function settle(){d.safe={x:267,z:282,yaw:0};d.reset();for(let i=0;i<240;i++)d.tick(keys);}
function anchor(i,distance){const p=d.winches.mount(i,new Vector3());return d.winches.register('Test anchor',p.x,p.y,p.z+(i?distance:-distance));}
function run(seconds){for(let i=0;i<seconds/dt;i++){d.tick(keys);assert(Number.isFinite(d.position.y));assert(new Vector3().copy(d.body.linvel()).length()<15);assert(d.winches.cables.every(c=>c.tension>=0&&c.tension<=winchCapacity));}}
assert.equal(winchRange,10);
for(const i of [0,1]){
 settle();assert(!d.winches.attach(i,anchor(i,10.001)));
 const boundary=anchor(i,10);assert(d.winches.attach(i,boundary),'exactly 10 m accepted');d.winches.detach(i);
 assert(d.winches.attach(i,anchor(i,8)));
 assert(!d.winches.attach(1-i,anchor(1-i,8)),'second connection rejected');assert.equal(d.winches.active,i);
 const z=d.position.z,c=d.winches.cables[i];d.winches.operate(true,false);run(4);
 assert((d.position.z-z)*(i?1:-1)>.4);
 d.winches.operate(false,false);const stopped=c.length;run(.5);assert.equal(c.length,stopped);
 d.winches.operate(false,true);run(1);assert(c.length>stopped+.9);
 d.winches.operate(true,true);assert.equal(c.mode,0);
 d.winches.operate(false,true);run(12);assert.equal(c.length,10);
 d.winches.reset();assert.equal(d.winches.active,-1);assert(d.winches.cables.every(c=>!c.anchor&&c.mode===0&&c.tension===0));
 console.log((i?'Rear':'Front')+' attachment, 10 m limit, pull, payout, release and detach PASS');
}
populate(d);
assert(d.winches.anchors.some(a=>a.name==='Tree'));assert(d.winches.anchors.some(a=>a.name==='Embedded log'));
const geos=buildRockGeometries(),scene=new Scene(),rocks=rockSystem(scene,d,{value:0},geos);
const boulders=d.winches.anchors.filter(a=>a.name==='Stable boulder');
assert(boulders.length>100);assert(boulders.every(a=>a.visuals.length===1));
assert(boulders.some(a=>a.point.z< -500),'Highland boulder coverage');
const sample=boulders[0],near=[];d.winches.nearby(sample.point,18,near);
assert(near.includes(sample));assert(near.every(a=>a.point.distanceTo(sample.point)<=18));
console.log('Existing trees/logs/boulders, Highland coverage and spatial lookup PASS');
rocks.dispose();geos.geos.forEach(g=>g.dispose());d.world.free();
