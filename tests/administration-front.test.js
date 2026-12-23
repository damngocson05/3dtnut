import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import { ADMIN_FRONT_BEDS, buildAdministrationFrontGarden } from '../src/world/administration-front-garden.js';
import { administrationCarports, administrationReferenceCarports, migrateAdministrationCarport, validPart } from '../src/construction.js';
import { buildPart, removePart } from '../src/constructionModels.js';

test('two distinct parking roofs fit lengthwise beside the garden and preserve already edited records',()=>{
  const pose={x:0,y:1.5,z:0,rotY:0};
  const old=administrationCarports(pose);
  const roofs=administrationReferenceCarports(pose);
  assert.deepEqual(old.map(part=>migrateAdministrationCarport(part,[pose],pose)),roofs);
  for(const [i,roof] of roofs.entries()){
    assert.ok(validPart(roof));
    assert.ok(Math.abs(roof.x)-roof.width/2>27.5);
    assert.ok(roof.z+roof.depth/2<15);
    const edited={...old[i],depth:old[i].depth+1};
    assert.equal(migrateAdministrationCarport(edited,[pose],pose),edited);
    const model=buildPart(roof);
    const sheet=model.children[0];
    sheet.geometry.computeBoundingBox();
    const size=sheet.geometry.boundingBox.getSize(new T.Vector3());
    assert.ok(Math.abs(size.z-roof.depth)<1e-5);
    assert.ok(size.y<.23);
    removePart(model);
  }
});
test('the two small islands and the lengthwise tree strips leave the porch and drive open',()=>{
  for(const {x,z,w,d,yaw} of ADMIN_FRONT_BEDS){
    const u=Math.abs(Math.cos(yaw))*w/2+Math.abs(Math.sin(yaw))*d/2;
    const v=Math.abs(Math.sin(yaw))*w/2+Math.abs(Math.cos(yaw))*d/2;
    assert.ok(Math.abs(x)-u>9.25);
    assert.ok(z+v<15);
  }
  const slope=(x,z)=>.55+x*.004+z*.005;
  const garden=buildAdministrationFrontGarden(slope);
  garden.updateMatrixWorld(true);
  assert.equal(garden.children.filter(b=>b.getObjectByName('Bó bồn đá bo thấp')).length,4);
  assert.equal(garden.children.filter(b=>b.getObjectByName('Viền cây xén thấp')).length,2);
  assert.ok(garden.getObjectByName('Tán cây bóng mát tán rộng'));
  assert.ok(garden.getObjectByName('Tùng thế tán mây'));
  assert.ok(garden.getObjectByName('Chấm hoa đỏ cam'));
  for(const bed of garden.children){
    if(ADMIN_FRONT_BEDS.find(b=>b.id===bed.name).bare){
      assert.ok(bed.getObjectByName('Tùng xanh cắt tầng'));
      assert.ok(bed.children.every(m=>!m.userData.collision));
      const bounds=new T.Box3().setFromObject(bed);
      assert.ok(bounds.min.z>10.5 && bounds.max.z<14.2);
      assert.ok(bounds.min.x>15 || bounds.max.x< -15);
      continue;
    }
    const curb=bed.children[0], box=new T.Box3().setFromObject(curb);
    assert.equal(curb.userData.collision,true);
    assert.ok(box.min.y<slope(bed.position.x,bed.position.z));
    assert.ok(box.max.y>slope(bed.position.x,bed.position.z)+.14);
  }
  const palm=buildAdministrationFrontGarden(slope,[{id:'palm',x:0,z:0,w:1,d:1,bare:true,plants:[['palm',0,0,1]]}]);
  assert.ok(palm.getObjectByName('Tán cau lá rủ'));
  assert.equal(palm.getObjectByName('Bó bồn đá bo thấp'),undefined);
});
