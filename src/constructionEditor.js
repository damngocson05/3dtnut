import { surveyPart, surveyWestMedian } from './campusSurvey.js';
import { administrationRise, getTerraceElevation } from './mapBuilder.js';
import * as THREE from 'three';
import { CampusScene } from './campusScene.js';
import { LectureEditor, hallTransform, localBedPose } from './lectureEditor.js';
import { MAIN_GATE_POSE } from './mapGeometry.js';
import { captureEditor, editorFields } from './editorSettings.js';
import { queueEditorBackup } from './buildingInfoStore.js';
import { parts, makePart, administrationReferenceCarports, migrateAdministrationCarport, partLimits, validPart, drawnAxis } from './construction.js';
import { initialParts, buildPart, kioskRow, splitKiosk, alignKiosk, positionPart, removePart } from './constructionModels.js';
import { ConstructionTerrain } from './constructionTerrain.js';
import { isAdministrationSurface } from './world/administration-site.js';
import { RoadEditor } from './roadEditor.js';
import { AdministrationTerraceEditor } from './administrationTerraceEditor.js';
import { campusLayout, alignPlazaFixture, OFFICE_LIFT, throughLandings, administrationCorners } from './world/administration-layout.js';
import { ZoneEditor } from './zoneEditor.js';
import { ConstructionView } from './constructionView.js';
import { roadSectionZone } from './terrainZones.js';
import { makeGroundSampler } from './world/administration-ground.js';
import { isPlanterTree, sidewalkPlantingSampler, syncTreePlanter } from './world/sidewalk-planter.js';

const sections = [
  ['Nền và lối đi', 'stairs4 stairs7 yard path road ramp wall lawn fence'],
  ['Cây xanh', 'flamboyant-real shade staked banyan palm flamboyant bush'],
  ['Công trình', 'building pavilion carport canopy booth parking shed gate-main gate-west gate-south'],
  ['Tiện ích', 'basin fountain lamp bench monument football basketball pickleball']
];
const paths = [
  'M2 17h6v-5h6V7h7M2 21h19V7',
  'M12 21v-7m0 3-4-4m4 2 3-3M8 17a5 5 0 0 1-2-9 6 6 0 0 1 12 0 5 5 0 0 1-2 9',
  'M3 21h18M5 21V4l10-2v19m0-12h4v12M9 7h2M9 11h2M9 15h2',
  'M3 12h18c0 8-18 8-18 0m9 1V4M8 8a4 4 0 0 1 8 0m-9 13h10'
];
const icons = {
  stairs4: paths[0], stairs7: paths[0],
  path: 'M5 21 9 3h6l4 18Z M7 12h10M6 17h12M8 7h8',
  road: 'M4 21 8 3m8 0 4 18M12 4v3m0 4v3m0 4v3',
  yard: 'M3 4h18v16H3zM3 12h18M9 4v16m6-16v16',
  wall: 'M2 6h20v12H2zM2 12h20M8 6v6m8-6v6m-4 0v6',
  ramp: 'M2 19 22 5v14H2Z',
  lawn: 'M3 20h18M7 20 3 9q6 2 8 11Q9 11 13 4l1 13q1-7 7-8l-4 11',
  fence: 'M5 4v16M12 4v16M19 4v16M2 8h20M2 16h20'
};
const labels = { width: 'Rộng (m)', depth: 'Dài (m)', steps: 'Số bậc', height: 'Cao (m)', levels: 'Số tầng',
  scale: 'Tỉ lệ', color: 'Màu sắc', y: 'Cao độ đáy (m)', rotY: 'Góc xoay (°)' };
const deg = THREE.MathUtils.radToDeg;
const num = n => Number(n.toFixed(3));
const uid = () => 'part-' + Date.now() + '-' + Math.random().toString(36).slice(2,10);

export class ConstructionEditor extends CampusScene {
  loadRoads(edits) {
    this.undoStack = [];
    this.redoStack = [];
    this.mount();
    this.view = new ConstructionView(this, this.find('surface'));
    this.zoneEditor = new ZoneEditor(this);
    this.roadEditor = new RoadEditor(this, edits);
    this.terraceEditor = new AdministrationTerraceEditor(this);
    this.lectures = new LectureEditor(this);
    window.addEventListener('keydown', e => this.key(e), true);
    window.addEventListener('blur', () => { if (this.view.drag) this.cancel(); });
  }

  setZones(zones, heights) {
    this.terrain.apply(zones,false,heights);
    this.zones = zones;
    this.updateMap();
  }

  get current() { return this.preview?.data ?? this.items.get(this.selected); }
  get activeNode() { return this.lectures?.node ?? this.preview?.node ?? this.nodes.get(this.selected); }
  find(key) { return this.panel.querySelector('[data-ui="' + key + '"]'); }

  mount() {
    const panel = this.panel = document.createElement('section');
    panel.id = 'construction';
    panel.hidden = true;
    panel.innerHTML = `
      <div data-ui="surface" aria-label="Mặt bằng 3D"></div>
      <header>
        <strong><span>TNUT</span> Biên tập 3D</strong>
        <button data-ui="undo" title="Hoàn tác (Ctrl Z)" aria-label="Hoàn tác">↶</button>
        <button data-ui="redo" title="Làm lại (Ctrl Y)" aria-label="Làm lại">↷</button>
        <output role="status" data-ui="status"></output>
        <button class="primary" data-ui="save" title="Ctrl S">Lưu</button>
        <button data-ui="close">Đóng</button>
      </header>
      <aside>
        <nav><button data-ui="library">Thư viện</button><button data-ui="list">Đã đặt</button><button data-ui="terrain" hidden>Địa hình</button><button data-ui="roads">Đường</button>
          <button data-ui="terraces">Sân Hiệu bộ</button><button data-ui="lectures">Tòa nhà</button></nav>
        <div data-ui="content"></div>
        <footer>
          <label>Khớp lưới<select data-ui="snap">
            <option value="0">Tự do</option><option value="0.1">10 cm</option>
            <option value="0.5">50 cm</option><option value="1">1 m</option>
          </select></label>
          <label><input type="checkbox" data-ui="follow" checked> Bám mặt đất và sân</label>
        </footer>
      </aside>
      <div class="tools">
        <button data-ui="fit">Toàn khu</button>
        <button data-ui="here">Về vị trí tôi</button>
        <button data-ui="view">Góc nghiêng</button>
        <button data-ui="turn" title="Xoay góc nhìn 45°">Xoay cảnh</button>
      </div>
      <div class="zoom"><button data-ui="in" aria-label="Phóng to">+</button>
        <span data-ui="scale" title="Chiều cao vùng nhìn"></span>
        <button data-ui="out" aria-label="Thu nhỏ">−</button>
      </div>
      <div data-ui="hint"></div>`;
    document.body.append(panel);
    document.getElementById('btn-toggle-editor').onclick = () => this.open();
    document.getElementById('start-builder').onclick = () => this.open();
    const actions = {
      save: () => this.zoneEditor.save(), close: () => this.close(),
      undo: () => this.history(false), redo: () => this.history(true),
      library: () => this.library(), list: () => this.library(true),
      fit: () => {
        const b = this.mapData.bounds, aspect = this.find('surface').clientWidth / this.game.height;
        this.view.angle = 0; this.view.tilt = false;
        this.view.focus({ x: (b.minX+b.maxX)/2, z:(b.minZ+b.maxZ)/2 }, Math.max(b.maxZ-b.minZ,(b.maxX-b.minX)/aspect)*1.16);
      },
      here: () => this.view.focus(this.vehicle.position, 65),
      view: () => { this.view.tilt = !this.view.tilt; this.view.project(); },
      turn: () => { this.view.angle += Math.PI/4; this.view.project(); },
      in: () => this.view.zoom(0.7), out: () => this.view.zoom(1/0.7)
    };
    for (const [name, action] of Object.entries(actions)) this.find(name).onclick = action;
  }

  open() {
    if (this.game.publicVisit) return;
    if (this.isOpen || this.game.buildingVisit?.inside || this.game.campusTour?.active ||
        document.querySelector('dialog[open]') || this.minimap.expanded) return;
    this.game.started = true;
    document.getElementById('intro-modal').style.display = 'none';
    document.exitPointerLock?.();
    this.game.clearInputs();
    this.isOpen = true;
    document.body.classList.add('building-campus');
    this.panel.hidden = false;
    this.view.open();
    this.library();
    this.buttons();
  }

  close() {
    this.cancel();
    this.view.close();
    this.updateMap();
    this.sync?.flush();
    this.isOpen = false;
    this.panel.hidden = true;
    document.body.classList.remove('building-campus');
    this.game.clearInputs();
    this.game.collisionWorld.sync();
    this.game.buildingInfo.refresh(this.mapData.buildings, this.editableObjects);
    this.game.updateCamera(true);
  }

  updateStatus(text) { this.find('status').textContent = text; }

  persist(now = false, hall = null) {
    // Store the original elevation datum, just like the building's baseLift.
    const records = [...this.items.values()].map(item =>
      item.kind === 'carport' && this.carportIds.includes(item.id)
        ? {...item, y:item.y - this.carportLift(item.x,item.z)} : item);
    if (!records.every(validPart)) {
      this.updateStatus('Thông số chưa hợp lệ. Chưa lưu thay đổi.');
      return;
    }
    try {
      const changes = { [editorFields.construction]:records,
        [editorFields.roadEdits]:this.roadEditor.edits, [editorFields.administrationLayout]:this.administrationLayout };
      if (hall) {
        const positions = JSON.parse(localStorage.getItem(editorFields.positions) || '{}');
        const item=this.editableObjects[hall.lecture];
        const saved = item.bed?localBedPose(item.group,hall):hallTransform(this.lectures.center,hall);
        saved.y -= this.editableObjects[hall.lecture].baseLift ?? 0;
        positions[hall.lecture] = { ...positions[hall.lecture], ...saved };
        changes[editorFields.positions] = positions;
        this.game.daylight?.invalidate();
      }
      const hidden = new Set(JSON.parse(localStorage.getItem(editorFields.hiddenItems) || '[]'));
      const previousSize = hidden.size;
      for (const id of [this.retiredSite,this.retiredGate]) if (id) hidden.add(id);
      let changed = previousSize !== hidden.size;
      for (const id of this.carportIds) {
        if (hidden.has(id) !== this.items.has(id)) continue;
        if (this.items.has(id)) hidden.delete(id);
        else hidden.add(id);
        changed = true;
      }
      if (changed) changes[editorFields.hiddenItems] = [...hidden];
      for (const [field, value] of Object.entries(changes)) localStorage.setItem(field, JSON.stringify(value));
      queueEditorBackup();
      if (!this.sync) { this.updateStatus('Đã giữ trên máy. Chưa kết nối SQLite.'); return; }
      this.sync.changedTogether(changes);
      if (now) this.sync.flush();
    } catch {
      this.updateStatus('Không lưu được. Hãy kiểm tra dung lượng trình duyệt.');
    }
  }

  commit(before, after, elevations, siteAlreadyInstalled = false) {
    if (JSON.stringify(before) === JSON.stringify(after)) return;
    if (after && ['road','path','yard','lawn'].includes(after.kind) && after === this.items.get(after.id)) {
      this.terrain.clearAdministrationSite();
      this.terrain.fitRoad(after,this.nodes.get(after.id));
      this.view.measured = null;
      this.view.highlight();
    }
    this.refreshRoadAccess(before,after,siteAlreadyInstalled);
    this.undoStack.push(structuredClone({ before, after, elevations }));
    if (this.undoStack.length > 100) this.undoStack.shift();
    this.redoStack.length = 0;
    this.buttons();
    this.persist(false, after?.lecture ? after : null);
  }

  refreshRoadAccess(before,after,siteAlreadyInstalled = false) {
    if (this.terrain.field.retaining.length && [before,after].some(part => ['road','path','stairs'].includes(part?.kind))) {
      this.terrain.apply(this.zones,true);
    } else if (!siteAlreadyInstalled && [before,after].some(isAdministrationSurface)) {
      this.terrain.installAdministrationSite();
    } else if ([before,after].some(part => ['road','path','yard','lawn','ramp','stairs'].includes(part?.kind))) {
      this.refreshTreePlanters();
    }
  }

  buttons() {
    this.find('undo').disabled = !this.undoStack.length;
    this.find('redo').disabled = !this.redoStack.length;
    this.find('list').textContent = 'Đã đặt · ' + this.items.size;
  }

  history(redo) {
    this.cancel();
    const action = (redo ? this.redoStack : this.undoStack).pop();
    if (!action) return;
    (redo ? this.undoStack : this.redoStack).push(action);
    const value = redo ? action.after : action.before;
    if (value?.lecture) {
      this.lectures.open(value.lecture,false);
      this.lectures.apply(value);
      this.buttons();
      this.persist(false,value);
      return;
    }
    if (value?.administrationLayout) {
      this.terraceEditor.restore(value);
      this.buttons();
      this.persist();
      return;
    }
    if (value?.roadId) {
      this.roadEditor.restore(value);
      this.buttons();
      this.persist();
      return;
    }
    if (Array.isArray(value)) {
      this.setZones(value,redo ? action.elevations.after : action.elevations.before);
      this.zoneEditor.open();
      this.buttons();
      this.persist();
      return;
    }
    this.replace(value, (action.before || action.after).id);
    this.refreshRoadAccess(action.before,action.after,true);
    if (value) this.select(value.id);
    else this.library();
    this.buttons();
    this.persist();
  }

  discardPreview() {
    if (this.preview) removePart(this.preview.node);
    this.preview = null;
    this.find('surface').classList.remove('placing');
  }

  cancel() {
    const before = this.view.drag?.before;
    this.view.stop();
    if (before?.lecture) return this.lectures.apply(before);
    if (before) this.replace(before);
    if (this.preview || !before) this.library();
    else this.select(before.id);
  }

  previewPart(data) {
    this.discardPreview();
    this.selected = null;
    const node = buildPart(data);
    node.visible = false;
    this.preview = { data, node };
    this.scene.add(node);
    this.find('surface').classList.add('placing');
    this.inspect();
  }

  place() {
    const { data } = this.preview;
    this.discardPreview();
    this.replace(data);
    this.commit(null, data, undefined, true);
    this.select(data.id);
  }

  select(id, focus = false) {
    this.roadEditor.close();
    this.discardPreview();
    this.selected = id;
    this.inspect();
    if (focus) {
      const size = this.view.frame.box.getSize(new THREE.Vector3());
      this.view.focus(this.current, Math.max(24, size.x*2, size.z*2));
    }
  }

  remove() {
    if (this.roadEditor.id) return this.roadEditor.remove();
    if (this.preview) return this.library();
    const item = this.current;
    if (!item) return;
    this.replace(null, item.id);
    this.commit(item, null, undefined, true);
    this.library(true);
  }

  change(values) {
    const before = this.current;
    if (!before) return;
    const after = { ...before, ...values };
    if (!validPart(after)) return this.inspect();
    if (this.preview) {
      const visible = this.preview.node.visible;
      this.previewPart(after);
      this.preview.node.visible = visible;
      if (visible) this.updateTreePlanter(this.preview.node,after);
      this.view.highlight();
    } else {
      this.replace(after);
      this.commit(before, after, undefined, true);
      this.inspect();
    }
  }

  rotate(amount) {
    if (this.lectures.pose) return this.lectures.change({rotY:this.lectures.pose.rotY + THREE.MathUtils.degToRad(amount)});
    if (this.current) this.change({ rotY: this.current.rotY + THREE.MathUtils.degToRad(amount) });
  }

  library(list = false) {
    this.lectures?.close();
    this.zoneEditor?.close();
    this.roadEditor?.close();
    this.terraceEditor?.close();
    this.discardPreview();
    this.selected = null;
    this.view.highlight();
    this.find('library').classList.toggle('chosen', !list);
    this.find('list').classList.toggle('chosen', list);
    const area = this.find('content');
    area.replaceChildren();
    area.scrollTop = 0;
    this.find('hint').textContent = 'Bấm vật thể hoặc đường trắng để chỉnh · Kéo nền để di chuyển · Cuộn để thu phóng';
    if (list) {
      for (const item of [...this.items.values()].reverse()) {
        const button = document.createElement('button');
        button.textContent = item.name + (item.steps ? ' · ' + item.steps + ' bậc' : '');
        button.className = 'entry';
        button.onclick = () => this.select(item.id, true);
        area.append(button);
      }
      if (!this.items.size) area.textContent = 'Chọn mẫu trong Thư viện để bắt đầu.';
      return;
    }
    sections.forEach(([heading, kinds], index) => {
      const title = document.createElement('h3');
      title.textContent = heading;
      const group = document.createElement('div');
      group.className = 'parts';
      for (const key of kinds.split(' ')) {
        const kind = key.startsWith('stairs') ? 'stairs' : key;
        const label = kind === 'stairs' ? 'Thềm ' + key.at(-1) + ' bậc' : parts[kind][0];
        const button = document.createElement('button');
        button.dataset.kind = key;
        button.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${icons[key] || paths[index]}"/></svg>${label}`;
        button.onclick = () => this.previewPart(makePart(kind, uid(), key === 'stairs7' ?
          { width:12, depth:2.45, height:1, steps:7, color:'#2b3238' } : {}));
        group.append(button);
      }
      area.append(title, group);
    });
  }

  readout() {
    const item = this.current;
    if (!item) return;
    this.find('point').textContent = 'X ' + item.x.toFixed(2) + '   ·   Z ' + item.z.toFixed(2);
    this.find('y').value = num(item.y);
  }

  inspect() {
    const item = this.current;
    const area = this.find('content');
    const scroll = area.querySelector('.fields') ? area.scrollTop : 0;
    this.find('list').classList.remove('chosen');
    this.find('library').classList.remove('chosen');
    const fields = [...Object.keys(parts[item.kind][1]), 'rotY', 'y'];
    const step = item.steps ? `<p>Mỗi bậc cao ${num(item.height/item.steps)} m, sâu ${num(item.depth/item.steps)} m.</p>` : '';
    const canGrade = false;
    area.innerHTML = `
      <h3>${this.preview ? 'Đang đặt' : 'Đang chỉnh'} · ${parts[item.kind][0]}</h3>
      ${canGrade ? '<button class="entry" data-ui="partSection">Mặt cắt 2D</button>' : ''}
      <label>Tên vật thể<input data-ui="name" type="text" maxlength="120"></label>
      <div class="fields">${fields.map(field => {
        const [min,max] = partLimits(item.kind,field) || [];
        const bounds = min === undefined ? '' : 'min="'+min+'" max="'+max+'"';
        const label = field === 'width' && ['basin','fountain'].includes(item.kind) ? 'Đường kính (m)' :
          field === 'height' && item.steps ? 'Tổng cao (m)' : labels[field];
        return `<label>${label}<input data-ui="${field}" ${bounds} type="${field === 'color' ? 'color' : 'number'}"
          step="${['steps','levels'].includes(field) ? '1' : 'any'}"></label>`;
      }).join('')}</div>
      ${step}
      <div class="actions"><button data-ui="left">↶ 15°</button><button data-ui="right">↷ 15°</button></div>
      <p data-ui="point"></p>
      ${this.preview ? '<button class="entry" data-ui="cancel">Hủy đặt · Esc</button>' :
        '<div class="actions"><button data-ui="duplicate">Nhân bản</button><button data-ui="delete">Xóa</button></div>'}
      <p>${this.preview ? 'Di chuột lên bản đồ, bấm trái để đặt.' : 'Kéo vật thể để dời. Kéo chuột phải để di chuyển góc nhìn.'}</p>`;
    area.scrollTop = scroll;
    if (canGrade) this.find('partSection').onclick = () => {
      const { x,z,rotY,width,depth,kind } = this.current;
      const zone = roadSectionZone({ x,z,dx:Math.sin(rotY),dz:Math.cos(rotY) },depth,width);
      if (kind === 'road') zone.section.retain = true;
      this.zoneEditor.open(zone,true);
    };
    this.find('hint').textContent = this.preview ? 'Bấm để đặt · R xoay · Esc hủy' : 'Kéo để dời · R xoay · Delete xóa · Ctrl Z hoàn tác';
    if (this.preview && drawnAxis[item.kind]) this.find('hint').textContent = 'Kéo từ đầu đến cuối để vẽ · Bấm để đặt theo kích thước sẵn';
    this.find('name').value = item.name;
    this.find('name').onchange = e => this.change({ name: e.target.value.trim() || item.name });
    for (const field of fields) {
      const input = this.find(field);
      input.value = field === 'color' ? item[field] : num(field === 'rotY' ? deg(item.rotY) : item[field]);
      input.onchange = () => {
        if (field === 'color') return this.change({ color: input.value });
        if (!Number.isFinite(input.valueAsNumber)) return this.inspect();
        if (field === 'y') this.find('follow').checked = false;
        const value = field === 'rotY' ? THREE.MathUtils.degToRad(input.valueAsNumber % 360) :
          THREE.MathUtils.clamp(input.valueAsNumber, ...partLimits(item.kind,field));
        this.change({ [field]: ['steps','levels'].includes(field) ? Math.round(value) : value });
      };
    }
    this.find('left').onclick = () => this.rotate(15);
    this.find('right').onclick = () => this.rotate(-15);
    if (this.preview) this.find('cancel').onclick = () => this.cancel();
    else {
      this.find('delete').onclick = () => this.remove();
      this.find('duplicate').onclick = () => this.previewPart({ ...item, id: uid() });
    }
    this.readout();
    this.view.highlight();
  }

  key(e) {
    const typing = e.target.closest?.('input,select,textarea,[contenteditable]');
    const ctrl = e.ctrlKey || e.metaKey;
    if (!this.isOpen) {
      if (e.code !== 'KeyE' || typing || e.repeat || ctrl || e.altKey ||
          this.game.buildingVisit?.inside || this.game.buildingVisit?.nearby || document.querySelector('dialog[open]')) return;
      this.open();
      if (!this.isOpen) return;
    } else {
      e.stopImmediatePropagation();
      const chart = this.zoneEditor.chart;
      if (chart?.expanded) {
        if (e.code === 'Escape') { e.preventDefault(); chart.collapse(); }
        else if (ctrl && e.code === 'KeyS') { e.preventDefault(); document.activeElement?.blur(); this.zoneEditor.save(); }
        else if (typing && e.code === 'Enter') e.target.blur();
        return;
      }
      if (e.code === 'Escape') {
        if (this.view.drag || this.current || this.lectures.pose || this.zoneEditor.active || this.roadEditor.active || this.terraceEditor.active) this.cancel(); else this.close();
      } else if (this.view.drag) { e.preventDefault(); return; }
      else if (ctrl && e.code === 'KeyS') { document.activeElement?.blur(); this.zoneEditor.save(); }
      else if (typing && !(this.terraceEditor.active && typing.type === 'range' && ctrl &&
          (e.code === 'KeyZ' || e.code === 'KeyY'))) {
        if (e.code === 'Enter') e.target.blur();
        return;
      }
      else if (ctrl && e.code === 'KeyZ') this.history(e.shiftKey);
      else if (ctrl && e.code === 'KeyY') this.history(true);
      else if (!ctrl && e.code === 'KeyR') this.rotate(e.shiftKey ? 15 : -15);
      else if (e.code === 'Delete' && !e.repeat) this.remove();
      else if (e.code === 'KeyE' && !e.repeat) this.close();
      else return;
    }
    e.preventDefault();
    e.stopImmediatePropagation();
  }

  render() {
    if (!this.view.dirty) return;
    this.game.renderer.render(this.scene, this.view.camera);
    this.view.dirty = false;
  }
}
