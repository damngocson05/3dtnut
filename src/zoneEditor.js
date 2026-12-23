import * as THREE from 'three';
import { areaOf, validZone, validZoneOutline, MAX_POINTS, MAX_ZONES, MIN_RAMP, MAX_RAMP, MAX_ZONE_LIFT,
  sectionAngle, sectionAxis } from './terrainZones.js';
import { pointBounds, polygonDistance } from './world/terrain-model.js';
import { limits } from './construction.js';
import { isWalkway } from './roadEdits.js';
import { ZoneSectionChart } from './zoneSectionChart.js';

const signed = n => (n > 0 ? '+' : '') + Number(n.toFixed(2)) + ' m';

export class ZoneEditor {
  constructor(editor) {
    this.editor = editor;
    this.layer = document.createElementNS('http://www.w3.org/2000/svg','svg');
    this.layer.classList.add('zone-overlay');
    this.layer.setAttribute('aria-hidden','true');
    editor.panel.append(this.layer);
    this.actions = document.createElement('div');
    this.actions.className = 'zone-apply';
    this.actions.hidden = true;
    editor.panel.querySelector('aside footer').before(this.actions);
    editor.find('terrain').onclick = () => this.open();
  }

  close() {
    this.active = false;
    this.chart?.collapse(false);
    this.chart = null;
    cancelAnimationFrame(this.sampleFrame);
    this.sampleFrame = null;
    this.layer.replaceChildren();
    this.actions.hidden = true;
    this.actions.replaceChildren();
    this.editor.find('terrain').classList.remove('chosen');
    this.editor.find('surface').classList.remove('placing','moving-vertex');
  }

  open(zone, focus = false) {
    const ed = this.editor;
    ed.library();
    this.active = true;
    this.id = zone?.id;
    this.original = this.id ? zone : undefined;
    this.points = structuredClone(zone?.points ?? []);
    this.angle = zone?.section?.angle;
    this.axis = this.axisKey = this.samples = undefined;
    const editing = Boolean(this.id);
    ed.find('library').classList.remove('chosen');
    ed.find('terrain').classList.add('chosen');
    ed.find('surface').classList.add('placing');
    ed.find('hint').textContent = 'Bấm thêm đỉnh · Kéo đỉnh để sửa · Kéo nền để di chuyển · Esc hủy';
    const area = ed.find('content');
    area.innerHTML = `
      <h3>${editing ? 'Chỉnh vùng đất' : 'Khoanh vùng đất'}</h3>
      <p data-ui="measure"></p>
      <div class="actions section-modes" role="group" aria-label="Kiểu chỉnh cao độ">
        <button data-ui="sectionMode" aria-pressed="false">Mặt cắt 2D</button>
        <button data-ui="flatMode" aria-pressed="false">Nâng/hạ đều</button>
      </div>
      <div data-ui="sectionOptions">
        <p data-ui="sectionHint"></p>
        <div class="zone-section" data-ui="sectionChart"></div>
        <label class="road-ramp-check"><input type="checkbox" data-ui="sectionRetain"> Kè và bậc khi nâng đường</label>
      </div>
      <div data-ui="flatOptions">
        <label>Thay đổi cao độ (m)<input data-ui="delta" type="number" min="-${MAX_ZONE_LIFT}" max="${MAX_ZONE_LIFT}" step="0.01"></label>
        <div class="actions"><button data-ui="lower">− 0,5 m</button><button data-ui="raise">+ 0,5 m</button></div>
        <label class="road-ramp-check"><input data-ui="roadOnly" type="checkbox"> Chỉ vát phần đường</label>
        <div data-ui="rampOptions">
          <label>Chiều dài dốc (m)<input data-ui="rampLength" type="number" min="${MIN_RAMP}" max="${MAX_RAMP}" step="0.1"></label>
          <p data-ui="rampInfo"></p>
        </div>
        <p data-ui="zoneHelp">Số dương nâng đất, số âm hạ đất. Các vùng chồng nhau được cộng dồn.</p>
      </div>
      <div class="actions"><button data-ui="back">Bỏ điểm cuối</button><button data-ui="newZone">Vẽ lại</button></div>
      <h3>Vùng đã tạo · ${ed.zones.length}</h3>
      ${editing ? '<button class="entry" data-ui="another">＋ Khoanh vùng mới</button>' : ''}`;
    this.actions.innerHTML = `<p role="alert" data-ui="zoneError"></p><div>
      <button class="primary" data-ui="applyZone">${editing ? 'Cập nhật vùng' : 'Áp dụng'}</button>
      ${editing ? '<button data-ui="delete">Xóa vùng</button>' : ''}</div>`;
    this.actions.hidden = false;
    const chart = ed.find('sectionChart');
    this.retain = ed.find('sectionRetain');
    this.retain.checked = Boolean(zone?.section?.retain);
    this.retain.onchange = () => this.refresh();
    const lift = zone?.delta ?? 0;
    this.chart = new ZoneSectionChart(chart,zone?.section ?? {a:lift,b:lift},() => {
      if (this.active && chart.isConnected) this.refresh();
    },turn => {
      this.angle = sectionAngle(this.cutAngle + turn);
      this.refresh();
    },this.actions);
    ed.find('sectionMode').onclick = () => this.setMode(true);
    ed.find('flatMode').onclick = () => this.setMode(false);
    this.delta = ed.find('delta');
    this.delta.value = zone?.delta ?? 1;
    this.delta.oninput = () => this.refresh();
    this.roadOnly = ed.find('roadOnly');
    this.roadOnly.checked = Boolean(zone?.roadRamp);
    this.rampLength = ed.find('rampLength');
    this.rampLength.value = zone?.roadRamp ?? Math.min(MAX_RAMP, Math.max(8,Math.ceil(Math.abs(this.delta.valueAsNumber)*8)));
    this.roadOnly.onchange = this.rampLength.oninput = () => this.refresh();
    for (const [key, step] of [['lower',-0.5],['raise',0.5]]) ed.find(key).onclick = () => {
      const value = (this.delta.valueAsNumber || 0) + step;
      this.delta.value = THREE.MathUtils.clamp(value,-MAX_ZONE_LIFT,MAX_ZONE_LIFT).toFixed(2);
      this.refresh();
    };
    ed.find('back').onclick = () => { this.points.pop(); this.refresh(); };
    ed.find('newZone').onclick = () => { this.points = []; this.angle = undefined; this.refresh(); };
    ed.find('applyZone').onclick = () => this.apply();
    if (editing) {
      ed.find('another').onclick = () => this.open();
      ed.find('delete').onclick = () => this.apply(true);
    }
    ed.zones.forEach((item,i) => {
      const button = document.createElement('button');
      button.className = 'entry' + (item.id === this.id ? ' chosen' : '');
      const grade = item.section?.points?.length ? `Mặt cắt · ${item.section.points.length+2} điểm` :
        item.section ? `A ${signed(item.section.a)} · B ${signed(item.section.b)}` : signed(item.delta);
      button.textContent = 'Vùng ' + (i+1) + ' · ' + grade + ' · ' + Math.round(areaOf(item.points)) + ' m²' + (item.roadRamp ? ' · Dốc ' + item.roadRamp + ' m' : '');
      button.onclick = () => this.open(item,true);
      area.append(button);
    });
    this.setMode(!editing || Boolean(zone?.section));
    if (focus || !zone) ed.view.tilt = false;
    if (focus && zone) {
      const b = pointBounds(zone.points);
      const aspect = ed.find('surface').clientWidth / ed.game.height;
      ed.view.focus({ x:(b.maxX+b.minX)/2, z:(b.maxZ+b.minZ)/2 },
        Math.max(15,b.maxZ-b.minZ,(b.maxX-b.minX)/aspect)*1.5);
    } else ed.view.project();
  }

  setMode(section) {
    this.sectionMode = section;
    for (const [key, active] of [['section',section], ['flat',!section]]) {
      const button = this.editor.find(key + 'Mode');
      button.setAttribute('aria-pressed',String(active));
      button.classList.toggle('chosen',active);
      this.editor.find(key + 'Options').hidden = !active;
    }
    this.refresh();
  }

  handleAt(e) {
    if (!this.active) return -1;
    return this.handles.findIndex(([x,y]) => Math.hypot(x-e.clientX,y-e.clientY) <= 10);
  }

  editPoint(e,index = -1) {
    const ed = this.editor;
    const p = ed.view.tilt ? ed.view.setRay(e).intersectObjects(ed.view.ground,true)[0]?.point : ed.view.plane(e);
    if (!p) return;
    const spacing = Number(ed.find('snap').value) || 0.01;
    const snap = n => Math.round(n/spacing)*spacing;
    const x = snap(p.x), z = snap(p.z);
    const full = index < 0 && this.points.length >= MAX_POINTS;
    if (full || ed.view.groundAt(x,z) === undefined) {
      ed.find('zoneError').textContent = full ?
        'Mỗi vùng có tối đa ' + MAX_POINTS + ' điểm.' : 'Chọn điểm trong phạm vi bản đồ.';
      return;
    }
    const near = q => q && Math.hypot(q.x-x,q.z-z) < Math.max(0.1,ed.view.span*4/ed.game.height);
    if (index >= 0) this.points[index] = {x,z};
    else {
      if (near(this.points.at(-1)) || near(this.points[0])) return;
      this.points.push({x,z});
    }
    this.refresh();
  }

  refresh() {
    const ed = this.editor;
    const values = this.values();
    const { delta, roadRamp, section } = values;
    const outline = validZoneOutline(this.points);
    const invalidSection = section && !this.chart.valid;
    const badDelta = !section && (!this.delta.validity.valid || !delta);
    const badRamp = !section && this.roadOnly.checked && (!roadRamp || !this.rampLength.validity.valid);
    ed.find('rampOptions').hidden = !this.roadOnly.checked;
    ed.find('zoneHelp').hidden = this.roadOnly.checked;
    ed.find('rampInfo').textContent = 'Đất giữ mép đứng. Đường và vỉa hè dốc về phía thấp. ' +
      (!roadRamp || badRamp || !delta ? '' : 'Dốc so với nền gốc khi cắt vuông góc · ' +
        Number((100*Math.abs(delta)/roadRamp).toFixed(1)).toLocaleString('vi-VN') + '%.') +
      (ed.zones.length>1 ? ' Hai vùng nâng sát nhau? Bật ở cả hai để nối phần chênh cao.' : '');
    const valid = !invalidSection && !badDelta && !badRamp && validZone({ points:this.points, ...values });
    this.anchors = outline ? [...ed.terrain.buildings,...ed.items.values()].filter(p =>
      p.kind !== 'road' && p.kind !== 'path' && polygonDistance(p.x,p.z,this.points) <= 0) : [];
    ed.find('measure').textContent = this.points.length + ' điểm · ' + areaOf(this.points).toFixed(1) + ' m²' +
      (this.anchors.length ? ' · ' + this.anchors.length + ' tâm công trình' : '');
    ed.find('back').disabled = !this.points.length;
    ed.find('applyZone').disabled = !valid;
    ed.find('zoneError').textContent = badDelta ? `Nhập từ −${MAX_ZONE_LIFT} đến ${MAX_ZONE_LIFT} m, khác 0.` :
      badRamp ? 'Chiều dài dốc từ 1 đến 60 m, theo bước 0,1 m.' :
      this.points.length >= 3 && !outline ? 'Vùng cần ít nhất 1 m², các cạnh không được cắt nhau.' :
      invalidSection ? `Nhập từ −${MAX_ZONE_LIFT} đến ${MAX_ZONE_LIFT} m cho mỗi điểm.` :
      section && this.id && !valid && outline ? 'Hãy chỉnh cao độ ít nhất một điểm hoặc xóa vùng.' : '';
    this.refreshSection(outline && section);
    this.draw();
  }

  values() {
    if (!this.sectionMode) {
      const delta = this.delta.valueAsNumber;
      return this.roadOnly.checked ? { delta, roadRamp:this.rampLength.valueAsNumber } : { delta };
    }
    let angle = this.angle ?? 0;
    if (this.angle === undefined) {
      let longest = 0;
      this.points.forEach((a,i) => {
        const b = this.points[(i+1)%this.points.length];
        const dx = b.x-a.x, dz = b.z-a.z, length = Math.hypot(dx,dz);
        if (length <= longest) return;
        longest = length;
        angle = sectionAngle(Math.atan2(-dx,dz)*180/Math.PI)%180;
      });
    }
    this.cutAngle = angle;
    return { section:{ angle, ...this.chart.values, ...(this.retain.checked ? { retain:true } : {}) } };
  }

  refreshSection(section) {
    const ed = this.editor;
    const key = section ? JSON.stringify([this.points,section.angle]) : '';
    if (this.axisKey !== key) {
      this.axisKey = key;
      this.axis = section ? sectionAxis(this.points,section.angle) : undefined;
      this.samples = undefined;
      cancelAnimationFrame(this.sampleFrame);
      this.sampleFrame = this.axis && requestAnimationFrame(() => {
        this.sampleFrame = null;
        this.samples = this.sampleSection();
        this.updateChart(this.values().section);
      });
    }
    ed.find('sectionHint').textContent = this.axis ?
      'Bấm trên biểu đồ để thêm điểm. Kéo từng chấm lên hoặc xuống.' : 'Bấm ít nhất 3 điểm trên bản đồ để mở mặt cắt A–B.';
    ed.find('sectionChart').hidden = !this.axis;
    this.updateChart(section);
  }

  updateChart(section) {
    if (!this.samples || !section) {
      this.chart.draw();
      return;
    }
    const others = this.editor.zones.filter(zone => zone.id !== this.id);
    const lift = value => THREE.MathUtils.clamp(value || 0,-MAX_ZONE_LIFT,MAX_ZONE_LIFT);
    const preview = this.editor.terrain.fieldFor([...others,{ points:this.points, section:{ ...section,a:lift(section.a),b:lift(section.b) } }]);
    const { axis } = this;
    const { levels,inset } = this.samples;
    this.chart.draw(this.samples,t => {
      const { x,z } = axis.at(THREE.MathUtils.clamp(t*axis.width,inset,axis.width-inset));
      const { method } = levels[Math.round(t*(levels.length-1))];
      return preview[method](x,z);
    });
  }

  sampleSection() {
    const ed = this.editor;
    const { axis } = this;
    const current = ed.terrain.field;
    const roads = new Set(ed.baseRoads.map(road => road.id));
    const walkways = new Set(ed.baseRoads.filter(isWalkway).map(road => road.id));
    const { world, vehicle } = ed.game;
    const ground = ed.view.ground;
    const roadRoots = new Set(ground.filter(root => root === world.network || roads.has(root.name) ||
      (!world.network && world.terrainSurfaces.includes(root))));
    const paths = [...ed.items.values()].filter(part => part.kind === 'road' || part.kind === 'path').map(part => ed.nodes.get(part.id));
    for (const path of paths) roadRoots.add(path);
    const surfaces = ground.concat(paths);
    const ray = new THREE.Raycaster(new THREE.Vector3(),new THREE.Vector3(0,-1,0));
    // Sample just inside A and B to avoid coincident triangle boundaries.
    const inset = Math.min(0.02,axis.width/100);
    const intervals = THREE.MathUtils.clamp(Math.ceil(axis.width/3),12,64);
    const levels = Array.from({ length:intervals+1 },(_,i) => {
      const { x,z } = axis.at(THREE.MathUtils.clamp(axis.width*i/intervals,inset,axis.width-inset));
      ray.ray.origin.set(x,400,z);
      const hit = ray.intersectObjects(surfaces,true).find(h => h.object.userData.collision !== false);
      const level = hit?.point.y ?? vehicle.groundElevation(x,z);
      let surface = hit?.object;
      while (surface && !roadRoots.has(surface)) surface = surface.parent;
      const walk = walkways.has(hit?.object.name) || ed.items.get(surface?.userData.partId)?.kind === 'path';
      const method = surface ? (walk ? 'walkOffset' : 'roadOffset') : 'offset';
      const base = level-current[method](x,z);
      return { level, base, method };
    });
    return { width:axis.width, levels, inset };
  }

  draw() {
    if (!this.active) return;
    const ed = this.editor;
    const point = p => {
      const v = new THREE.Vector3(p.x,ed.view.tilt ? ed.view.groundAt(p.x,p.z) ?? 0 : 0,p.z).project(ed.view.camera);
      return [(v.x+1)*ed.game.width/2, (1-v.y)*ed.game.height/2];
    };
    const points = this.points.map(point);
    this.handles = points;
    const color = !this.sectionMode && this.delta.valueAsNumber < 0 ? '#ffb365' : '#71ffe0';
    const background = ed.zones.filter(z => z.id !== this.id).map(z => {
      const outline = z.points.map(point);
      return `<polygon points="${outline.join(' ')}" stroke="${z.delta < 0 ? '#ffb365' : '#71ffe0'}" fill="none" stroke-dasharray="6 4" stroke-width="1.5"/>`;
    }).join('');
    this.layer.innerHTML = background + `<polygon points="${points.join(' ')}" stroke="${color}" fill="${color}" fill-opacity=".22" stroke-width="2"/>` +
      (this.anchors ?? []).map(point).map(([x,y]) => `<circle cx="${x}" cy="${y}" r="3.5" stroke="#102331" fill="white"/>`).join('') +
      points.map(([x,y]) => `<circle cx="${x}" cy="${y}" r="6" stroke="#102331" stroke-width="1.5" fill="${color}"/>`).join('') +
      this.drawSection(point);
  }

  drawSection(project) {
    if (!this.axis) return '';
    const ends = [0,this.axis.width].map(distance => project(this.axis.at(distance)));
    const bends = this.chart.points.map((point,i) => {
      const [x,y] = project(this.axis.at(point.t*this.axis.width));
      if (i !== this.chart.selected) return `<circle class="section-map-bend" cx="${x}" cy="${y}" r="4"/>`;
      return `<g class="section-map section-middle" transform="translate(${x} ${y})"><circle r="9"/><text y="4">${i+1}</text></g>`;
    }).join('');
    return `<polyline class="section-cut" points="${ends.join(' ')}"/>` + bends + ends.map(([x,y],i) => `
      <g class="section-map section-${i === 0 ? 'a' : 'b'}" transform="translate(${x} ${y})">
        <circle r="10"/><text y="4">${i === 0 ? 'A' : 'B'}</text>
      </g>`).join('');
  }

  save() {
    if (this.active && (this.points.length || this.id)) {
      const { delta, roadRamp, section } = this.values();
      const original = this.original;
      if (!original || original.roadRamp !== roadRamp || original.delta !== delta ||
          original.section?.angle !== section?.angle || original.section?.a !== section?.a || original.section?.b !== section?.b ||
          Boolean(original.section?.retain) !== Boolean(section?.retain) ||
          JSON.stringify(original.section?.points ?? []) !== JSON.stringify(section?.points ?? []) ||
          JSON.stringify(original.points) !== JSON.stringify(this.points)) {
        if (!this.apply()) {
          this.editor.updateStatus('Vùng đất chưa hợp lệ. Hãy kiểm tra lại các điểm và cao độ.');
          return;
        }
      }
    }
    this.editor.persist(true);
  }

  apply(remove = false) {
    const ed = this.editor;
    const before = ed.zones;
    const zone = { id:this.id ?? 'zone-' + Date.now() + '-' + Math.random().toString(36).slice(2,10), points:this.points, ...this.values() };
    if (!remove && (ed.find('applyZone').disabled || !validZone(zone))) return;
    const after = remove ? before.filter(z => z.id !== this.id) :
      this.id ? before.map(z => z.id === this.id ? zone : z) : [...before,zone];
    if (after.length > MAX_ZONES) {
      ed.find('zoneError').textContent = 'Đã đủ ' + MAX_ZONES + ' vùng. Hãy sửa vùng có sẵn.';
      return;
    }
    const heights = ed.terrain.elevations(ed.terrain.fieldFor(after));
    for (const p of ed.items.values()) {
      const y = heights.get(p.id);
      if (y < limits.y[0] || y > limits.y[1]) {
        ed.find('zoneError').textContent = 'Cao độ vượt giới hạn của ' + p.name + '.';
        return;
      }
    }
    const original = new Map([...ed.items.values()].map(p=>[p.id,p.y]));
    ed.setZones(after,heights);
    ed.commit(before,after,{before:original,after:heights});
    this.open(remove ? undefined : zone);
    return true;
  }
}
