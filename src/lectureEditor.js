import * as THREE from 'three';

import { buildingAliases } from './minimapGeometry.js';

export function campusBuildings(buildings, registry) {
  const result = new Map();
  for (const building of buildings) {
    if (!building.isUniversity) continue;
    const id = buildingAliases[building.id] ?? building.id;
    const item = registry[id];
    if (item?.group.visible && !item.placed) result.set(id, item.name || building.name || id);
  }
  // The monument has no OSM building footprint.
  const tower = registry['thap-but-co-dien'];
  if (tower?.group.visible && !tower.placed) result.set(tower.id, tower.name);
  for(const item of Object.values(registry))if(item.bed)result.set(item.id,item.name);
  return result;
}

// Legacy meshes use campus coordinates. Offset the group so yaw pivots about
// the hall's footprint without changing the on-disk coordinate convention.
export function hallTransform(center, pose) {
  const c = Math.cos(pose.rotY), s = Math.sin(pose.rotY);
  return { x:pose.x - center.x*c - center.z*s, z:pose.z + center.x*s - center.z*c,
    y:pose.y, rotY:pose.rotY };
}

// Beds are children of the rotated hall. Drag in world metres, save locally.
export function bedPose(node,local){
  const p=node.parent.localToWorld(new THREE.Vector3(local.x,local.y,local.z));
  const yaw=new THREE.Euler().setFromRotationMatrix(new THREE.Matrix4().extractRotation(node.parent.matrixWorld),'YXZ').y;
  return {x:p.x,y:p.y,z:p.z,rotY:yaw+local.rotY,width:local.width,depth:local.depth};
}

export function localBedPose(node,pose){
  const p=node.parent.worldToLocal(new THREE.Vector3(pose.x,pose.y,pose.z));
  const yaw=new THREE.Euler().setFromRotationMatrix(new THREE.Matrix4().extractRotation(node.parent.matrixWorld),'YXZ').y;
  return {x:p.x,y:p.y,z:p.z,rotY:pose.rotY-yaw,width:pose.width,depth:pose.depth};
}

export class LectureEditor {
  constructor(editor) {
    this.ed = editor;
    this.buildings = campusBuildings(editor.baseBuildings, editor.editableObjects);
    this.roots = new Map([...this.buildings.keys()].map(id => [editor.editableObjects[id].group,id]));
    editor.find('lectures').onclick = () => this.open(this.last ?? this.buildings.keys().next().value);
  }

  pick(ray) {
    const hit = ray.intersectObjects([...this.roots.keys()],true).find(h => h.object.isMesh && h.object.visible);
    let node = hit?.object;
    while (node && !this.roots.has(node)) node = node.parent;
    return this.roots.get(node);
  }

  open(id, focus = true) {
    const ed = this.ed;
    if (!this.buildings.has(id)) return;
    ed.library();
    this.last = id;
    this.node = ed.editableObjects[id].group;
    this.node.updateWorldMatrix(true,true);
    ed.view.highlight();
    this.center = ed.view.bounds.getCenter(new THREE.Vector3());
    this.center.y = 0;
    const {x,y,z} = this.center.clone().applyMatrix4(this.node.matrix);
    this.pose = { lecture:id, x,y,z, rotY:this.node.rotation.y };
    const bed=ed.editableObjects[id].bed;
    if(bed)Object.assign(this.pose,bedPose(this.node,{...this.node.position,rotY:this.node.rotation.y,
      width:bed.width*this.node.scale.x,depth:bed.depth*this.node.scale.z}));
    ed.find('library').classList.remove('chosen');
    ed.find('lectures').classList.add('chosen');
    ed.find('follow').disabled = true;
    const area = ed.find('content');
    area.innerHTML = `<h3>${bed?'Bồn cây A10':'Vị trí tòa nhà'}</h3>
      <select data-ui="buildingChoice" aria-label="Chọn tòa nhà" style="width:100%"></select>
      <div class="fields"></div>
      <div class="actions"><button data-turn="-1">−1°</button><button data-turn="1">+1°</button></div>
      <button class="entry" data-reset>Về vị trí gốc</button>
      <p>${bed?'Kéo bồn để di chuyển cả cây và viền. Nhập chiều dài, chiều rộng theo mét. Đặt lại để khôi phục cả kích thước.':'Kéo tòa đang chọn để di chuyển. Bấm tòa khác để chuyển lựa chọn. Xoay quanh tâm tòa. Cao độ giữ nguyên khi kéo.'}</p>`;
    const select = ed.find('buildingChoice');
    for (const [key,name] of this.buildings) select.add(new Option(name,key));
    for (const part of ed.items.values()) {
      if (part.kind === 'building') select.add(new Option(part.name,part.id));
    }
    select.value = id;
    select.onchange = () => {
      const key = select.value;
      if (this.buildings.has(key)) this.open(key);
      else ed.select(key,true);
    };
    const fields={x:'Tâm X (m)',z:'Tâm Z (m)',y:'Cao độ (m)',rotY:'Góc xoay (°)'};
    if(bed)Object.assign(fields,{width:'Dài (m)',depth:'Rộng (m)'});
    for (const [key,label] of Object.entries(fields)) {
      const field = document.createElement('label');
      field.textContent = label;
      const input = document.createElement('input');
      input.type = 'number';
      input.step = '0.01';
      input.dataset.pose = key;
      const size=key==='width'||key==='depth';
      if(size){input.min='.5';input.max='80';input.step='.1';}
      input.onchange = () => {
        const v = input.valueAsNumber;
        if(size&&(v<.5||v>80))return this.readout();
        if (!Number.isFinite(v) || Math.abs(v)>10000) return this.readout();
        this.change({[key]:key === 'rotY' ? THREE.MathUtils.degToRad(v%360) : v});
      };
      field.append(input);
      area.querySelector('.fields').append(field);
    }
    for (const button of area.querySelectorAll('[data-turn]')) button.onclick = () => ed.rotate(Number(button.dataset.turn));
    area.querySelector('[data-reset]').onclick = () => {
      const item = ed.editableObjects[id];
      if(bed){
        this.change(bedPose(this.node,{...item.initialPos,...bed}));
        return this.focus();
      }
      const base = ed.getDefaultPositions()[id] ?? {...item.initialPos,y:item.initialPos.y-(item.baseLift ?? 0)};
      const offset = hallTransform(this.center,{x:0,y:0,z:0,rotY:base.rotY});
      this.change({x:base.x-offset.x,z:base.z-offset.z,y:base.y+(ed.editableObjects[id].baseLift ?? 0),rotY:base.rotY});
      this.focus();
    };
    ed.find('hint').textContent = (bed?'Kéo bồn cây':'Kéo tòa đã chọn')+' · R / Shift R xoay 15° · Ctrl Z hoàn tác';
    this.readout();
    if (focus) this.focus();
  }

  focus() {
    const size = this.ed.view.bounds.getSize(new THREE.Vector3());
    this.ed.view.focus(this.pose, Math.max(45,Math.hypot(size.x,size.z)*1.45));
  }

  close() {
    this.node = this.pose = null;
    this.ed.find('lectures').classList.remove('chosen');
    this.ed.find('follow').disabled = false;
  }

  readout() {
    for (const input of this.ed.find('content').querySelectorAll('[data-pose]')) {
      const key = input.dataset.pose;
      input.value = (key === 'rotY' ? THREE.MathUtils.radToDeg(this.pose.rotY) : this.pose[key]).toFixed(2);
    }
  }

  apply(pose) {
    this.pose = pose;
    const bed=this.node.userData.bed;
    const {x,y,z,rotY} = bed?localBedPose(this.node,pose):hallTransform(this.center,pose);
    if(bed)this.node.scale.set(pose.width/bed.width,1,pose.depth/bed.depth);
    const anchor = this.ed.terrain?.buildings.find(b => b.group === this.node);
    if (anchor) {
      anchor.baseline += y - this.node.position.y;
      anchor.x = pose.x;
      anchor.z = pose.z;
    }
    this.node.position.set(x,y,z);
    this.node.rotation.y = rotY;
    this.node.updateWorldMatrix(true,true);
    this.ed.view.highlight();
    this.readout();
  }

  change(values) {
    const before = this.pose;
    this.apply({...before,...values});
    this.ed.commit(before,this.pose);
  }
}
