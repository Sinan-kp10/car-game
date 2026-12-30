import assert from 'node:assert/strict';
import { pools, poolAt, poolRadius, ground, terrainHeight, mudBedAt, surface, mudBeds } from '../src/world/map.ts';
import { woodland } from '../src/rendering/woodland.ts';
import { basinGeometry } from '../src/rendering/water-basin.ts';

const rural = pools.filter(p => p[3]);
assert.equal(rural.length, 8);
for (const [x,z,y] of rural) {
  assert(!mudBedAt(x,z));
  const depth=y-ground(x,z);
  assert(depth>.12 && depth<.25, `shallow physical basin at ${x},${z}`);
  assert(poolAt(x,z));
  assert.equal(surface(x,z,ground(x,z)),'water');
  assert(!poolAt(x+5,z+6));
  assert.notEqual(poolRadius(x+1,z,x,z),poolRadius(x-1,z,x,z),'irregular shore');
}
for(const bed of mudBeds) assert.equal(poolAt(bed.x,bed.z),undefined,'mud remains separate from water');

const models=woodland({value:0},{value:0});
const triangles=g=>(g.index?.count??g.attributes.position.count)/3;
assert(triangles(models.cover[0])<100,'fern budget');
assert(triangles(models.cover[1])<30,'grass budget');
for(const g of models.cover) {
  g.computeBoundingBox();
  assert(g.boundingBox.min.y>=-.001);
  assert(g.boundingBox.max.y<1.2);
  assert([...g.attributes.position.array].every(Number.isFinite));
}
models.dispose();
for(const [x,z,h] of pools){
  const g=basinGeometry(x,z,h,10,14,.32),p=g.getAttribute('position'),d=g.getAttribute('waterDepth');
  assert(p?.count>0,'every existing pool has a closed basin');
  let shoreline=0;
  for(let i=0;i<p.count;i++){
    assert(Math.abs(p.getX(i))<4.9 && Math.abs(p.getZ(i))<6.9,'no rectangular boundary');
    assert(terrainHeight(x+p.getX(i),z+p.getZ(i))<=h+.025,'mesh stays inside rendered and physical terrain depression');
    if(d.getX(i)===0)shoreline++;
  }
  assert(shoreline>12,'shoreline is explicitly triangulated');
  g.dispose();
}
console.log('Closed shorelines, terrain alignment, water/mud separation and ground-cover budgets PASS');
