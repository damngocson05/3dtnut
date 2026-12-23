import test from 'node:test';
import { createCanvas } from '@napi-rs/canvas';
import { makePart, validPart } from '../src/construction.js';
import { ADMISSIONS_ID } from '../src/world/admissions.js';
import assert from 'node:assert/strict';
import * as T from 'three';
import { kioskFrame, buildKioskFrontage } from '../src/world/kiosk-frontage.js';
import { libraryPoint } from '../src/world/library-pair.js';
import { buildPart, kioskRow, kioskPlots, splitKiosk } from '../src/constructionModels.js';
import { ROAD_DATUM, UPPER_ROAD } from '../src/world/administration-layout.js';

test('six plots split once into twelve independently editable kiosks', () => {
  const units = kioskRow();
  assert.equal(new Set(units.map(k=>k.id)).size,12);
  for (const plot of kioskPlots()) {
    const saved = {...plot,x:12,z:25,rotY:.7,scale:1.3,depth:12};
    const [a,b] = splitKiosk(saved);
    assert.equal(a.depth+b.depth,saved.depth);
    assert.ok(Math.abs(b.rotY-a.rotY-Math.PI)<1e-8);
    for (const unit of [a,b]) {
      assert.deepEqual(splitKiosk(unit),[unit]);
      const root = buildPart(unit);
      const back = root.localToWorld(new T.Vector3(0,0,-unit.depth/2));
      assert.ok(back.distanceTo(new T.Vector3(saved.x,saved.y,saved.z))<1e-6);
      assert.equal(root.getObjectsByProperty('name','Cửa').length,1);
      assert.ok(root.getObjectByName('Cửa').position.z>0);
    }
  }
});

test('kiosk court stays at gate level below the garage walk and both flights', () => {
  const site=new T.Group();
  site.rotation.y=-2.214;
  site.position.set(111,3,61);
  for(const name of ['Đường đi ngang','Kè đá hộc','Đỉnh kè đá','Bậc thang đá']) {
    const mesh=new T.Mesh();
    mesh.name=name;
    site.add(mesh);
  }
  const floor=buildKioskFrontage(kioskFrame(),site,(x,z)=>.8*(x-114.6)+.6*(z+16.8)<-50 ? 1.2 : UPPER_ROAD);
  const h=(u,v)=>{
    const {x,z}=libraryPoint(u,v);
    return floor(x,z,5);
  };
  const near=(a,b)=>assert.ok(Math.abs(a-b)<.001, String(a)+' vs '+b);
  for(const {x,z} of kioskRow()) near(floor(x,z,5),ROAD_DATUM);
  near(h(-34.44,-30.19),.91);
  near(h(-34.44,11.21),UPPER_ROAD);
  for(let v=-30;v<8.5;v+=.25){
    near(h(-36.3,v),h(-32.6,v));
    near(h(-34,v),.91);
  }
  for(let i=0;i<8;i++) near(h(-34,11.22-(i+.5)*.34),UPPER_ROAD-i*(UPPER_ROAD-.91)/8);
  for(let i=0;i<7;i++) near(h(-59.5,11.22-(i+.5)*.36),1.2-i/7);
  for(let i=0;i<5;i++) near(h(-36.44-(i+.5)*.34,7),.91-i*.71/5);
});

test('rendered dimensions match the editor for kiosks, admissions and pavilion', t => {
  const previous=globalThis.document;
  globalThis.document={createElement:()=>createCanvas(1,1)};
  t.after(()=>{ globalThis.document=previous; });
  const admissions=makePart('building',ADMISSIONS_ID,{width:7.5,depth:20,levels:1});
  const pavilion=makePart('pavilion','kiosk-pavilion',{width:6,depth:4});
  for(const part of [...kioskRow(),admissions,pavilion]) {
    assert.ok(validPart(part));
    if(part.id.startsWith('kiosk-t1-')) assert.deepEqual([part.width,part.depth],[8,7]);
    const root=buildPart({...part,x:0,z:0,rotY:0});
    assert.equal(root.getObjectByName('Entrance_Base'),undefined);
    const box=new T.Box3().setFromObject(root);
    for(const [axis,size] of [['x',part.width],['z',part.depth]]) {
      assert.ok(Math.abs(box.min[axis]+size/2)<1e-5, part.name);
      assert.ok(Math.abs(box.max[axis]-size/2)<1e-5, part.name);
    }
  }
});
