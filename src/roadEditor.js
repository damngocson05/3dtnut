import { rebuildSavedRoads } from './campusScene.js';
import { WEST_GATE_POSE, westMedianStart } from './mapGeometry.js';
import { boulevard, boulevardRoads, SOUTH_MEDIAN, southMedianBounds } from './boulevard.js';
import { reconnectDormitoryWalks, westDormitoryEntrances } from './dormitory-access.js';
import * as THREE from 'three';
import { MAX_CONTROLS, reshapeRoad, scaleRoad, roadCurve, medianBounds, editableRoad, WEST_ROAD, SOUTH_ROAD, medianLimits, editRoads, isWalkway, roadLimits, roadProfile, sidewalkWidth, validRoadEdit } from './roadEdits.js';
import { roadSectionZone } from './terrainZones.js';

const round = n => Number(n.toFixed(2));
const clamp = THREE.MathUtils.clamp;
const describe = r => r.id === '930606834' ? 'Đường cạnh sân bóng – Nhà Tuyển sinh' : r.name || (r.isConcrete ? 'Đường bê tông' : 'Đường');
const svgNS = 'http://www.w3.org/2000/svg';
const medianNames = new Map([[WEST_ROAD,'Dải phân cách Cổng Tây'],[SOUTH_ROAD,'Dải phân cách Cổng Nam']]);

export class RoadEditor {
  constructor(editor, edits) {
    this.editor = editor;
    this.original = [...editor.baseRoads];
    this.edits = edits;
    this.profiles = new Map();
    for (const r of this.original) {
      const profile = roadProfile(r.id === SOUTH_ROAD
        ? { ...r, width:20, points:[boulevard.start, boulevard.end] } : r);
      if (profile) this.profiles.set(r.id,profile);
    }
    this.layer = document.createElementNS(svgNS,'svg');
    this.layer.classList.add('road-overlay');
    this.handles = [];
    this.layer.setAttribute('aria-hidden','true');
    editor.panel.append(this.layer);
    editor.find('roads').onclick = () => this.list();
    if (Object.keys(edits).length) this.rebuild();
  }

  rebuild() {
    rebuildSavedRoads(this.editor,this.original,this.edits);
  }

  close() {
    this.shaping = false;
    this.vertex = null;
    this.median = false;
    this.active = false;
    this.id = null;
    this.pending = null;
    this.handles = [];
    this.layer.replaceChildren();
    this.editor.find('roads').classList.remove('chosen');
  }

  panel() {
    const ed = this.editor;
    ed.library();
    this.active = true;
    ed.find('library').classList.remove('chosen');
    ed.find('roads').classList.add('chosen');
    const area = ed.find('content');
    area.replaceChildren();
    return area;
  }

  list() {
    const ed = this.editor, area = this.panel();
    ed.find('hint').textContent = 'Bấm vào mặt đường để chọn đoạn · Chọn tuyến trong danh sách';
    area.innerHTML = `<h3>Biên tập đường</h3>
      <p>Bấm vào mặt đường để mở mặt cắt 2D. Chọn đường bê tông để chỉnh dáng đường, chiều dài và bề rộng.</p>
      <input type="search" data-ui="roadSearch" placeholder="Tên đường hoặc mã tuyến" aria-label="Tìm đường">
      <div data-ui="roadResults"></div>`;
    const results = ed.find('roadResults');
    const render = () => {
      results.replaceChildren();
      const query = ed.find('roadSearch').value.toLocaleLowerCase().trim();
      const groups = [[],[],[]];
      for (const [id,profile] of this.profiles) {
        const { road } = profile;
        if (!editableRoad(road) || !((describe(road)+' '+id).toLocaleLowerCase().includes(query))) continue;
        const edit = this.edits[id];
        const button = document.createElement('button');
        button.className = 'entry road-result';
        button.dataset.road = id;
        button.textContent = describe(road);
        const detail = document.createElement('small');
        const values = edit ?? profile.defaults;
        detail.textContent = round(values.width) + ' × ' + round(values.length) + ' m · ' + id;
        button.append(detail);
        button.onclick = () => this.inspect(id,true);
        groups[edit?.hidden ? 0 : edit ? 1 : 2].push(button);
      }
      for (const [id,name] of medianNames) {
        if (!this.profiles.has(id) || this.edits[id]?.hidden ||
            !(name+' dải phân làn '+id).toLocaleLowerCase().includes(query)) continue;
        const median=document.createElement('button');
        median.className='entry road-result';
        median.textContent=name;
        median.onclick=()=>this.inspectMedian(id,true);
        results.append(median);
      }
      groups.forEach((buttons,i) => {
        if (!buttons.length) return;
        const title = document.createElement('h3');
        title.textContent = ['Đã xóa','Đã chỉnh','Có sẵn'][i] + ' · ' + buttons.length;
        results.append(title,...buttons);
      });
      if (!results.childElementCount) results.textContent = 'Không tìm thấy đường.';
    };
    ed.find('roadSearch').oninput = render;
    render();
  }

  pick(e) {
    const ed = this.editor;
    const hit = ed.view.setRay(e).intersectObjects(ed.view.ground,true).find(h => h.object.userData.collision !== false);
    if (!hit) return;
    const mesh = hit.object;
    for (const [id,name] of medianNames) {
      if (mesh.parent?.name === name) return {id,median:true};
    }
    if (mesh.parent?.name === 'truc-cong-tay-theo-anh-thuc-te') return { id:WEST_ROAD, point:hit.point };
    if (this.profiles.has(mesh.name)) return { id:mesh.name, point:hit.point };
    if (!['road-network-sidewalks','road-network-curbs'].includes(mesh.name)) return;
    // Sidewalks are batched. Resolve their owner from the closest visible road edge.
    let best = Infinity, owner;
    for (const road of ed.baseRoads) {
      const side = sidewalkWidth(road);
      if (!side) continue;
      const profile = roadProfile(road);
      if (!profile) continue;
      const half = (road.id === 'road-boulevard-median' ? 16 : road.width)/2;
      const gap = profile.station(hit.point).distance - half;
      if (gap < -0.1 || gap > side+0.45) continue;
      const score = Math.abs(gap-(side+0.22)/2);
      if (score < best) { best = score; owner = road; }
    }
    if (owner) return { id:owner.id, point:hit.point };
  }

  bounds(edit) {
    if (this.id === SOUTH_ROAD) return {...southMedianBounds(edit),limit:SOUTH_MEDIAN.limit};
    const profile=this.profiles.get(WEST_ROAD);
    const k5=westMedianStart({roads:[profile.shape(edit)],buildings:this.editor.baseBuildings});
    return medianBounds(edit,k5);
  }

  inspectMedian(id,focus=false) {
    const ed=this.editor, profile=this.profiles.get(id);
    const south=id===SOUTH_ROAD;
    const area=this.panel();
    this.id=id;
    this.median=true;
    area.innerHTML=`
      <button data-ui="backRoads">‹ Mặt đường Cổng ${south ? 'Nam' : 'Tây'}</button>
      <h3>${medianNames.get(id)}</h3>
      <div class="fields">
        <label>Rộng (m)<input data-ui="medianWidth" type="number" min="0" max="6" step="any"></label>
        <label>Dài (m)<input data-ui="medianLength" type="number" min="0" max="1200" step="any"></label>
      </div>
      <label>Cách đầu đường phía hội trường (m)<input data-ui="medianStart" type="number" min="0" step="any"></label>
      <p data-ui="roadSize"></p>
      <p>Kéo chấm tròn ở hai đầu để đổi chiều dài, ô vuông để đổi chiều rộng. ${south ? 'Dải cỏ tự bo tròn và chừa lối vào A10, A11, Hiệu bộ, Thí nghiệm và A16.' : 'Dải cây tự ngắt tại nút giao và dừng ở K5.'}</p>
      <div class="actions"><button data-ui="resetRoad">Khôi phục dải gốc</button><button data-ui="delete">Ẩn dải giữa</button></div>`;
    ed.find('hint').textContent='Chỉnh riêng dải phân cách · Ctrl Z để hoàn tác';
    ed.find('backRoads').onclick=()=>this.inspect(id);
    const current=()=>this.edits[id] ?? profile.defaults;
    ed.find('delete').onclick=()=>this.remove();
    ed.find('resetRoad').onclick=()=>{
      if (south) return this.commit(null);
      const next={...current()};
      for(const key of Object.keys(medianLimits)) delete next[key];
      this.commit(next);
    };
    for(const key of Object.keys(medianLimits)){
      const input=ed.find(key);
      input.onchange=()=>{
        const edit=current();
        if(!Number.isFinite(input.valueAsNumber)) return this.readout(edit);
        const b=this.bounds(edit);
        const next={...edit,[key]:clamp(input.valueAsNumber,...medianLimits[key])};
        if(key==='medianStart') next.medianLength=b.length;
        this.commit(next);
      };
    }
    const edit=current(), b=this.bounds(edit);
    this.readout(edit);
    if(focus){
      const p=profile.at(edit.start+b.start+b.length/2);
      ed.view.focus(new THREE.Vector3(p.x,0,p.z),Math.max(30,b.length*1.25));
    }
    this.draw();
  }

  inspect(id, focus = false, point) {
    const ed = this.editor, profile = this.profiles.get(id);
    if (!profile) return this.list();
    const area = this.panel();
    this.median=false;
    this.shaping=false;
    this.vertex=null;
    this.id = id;
    const record = this.edits[id] ?? profile.defaults;
    const { road } = profile;
    area.innerHTML = `
      <button data-ui="backRoads">‹ Danh sách đường</button>
      <h3 data-ui="roadName"></h3>
      <small data-ui="roadId"></small>
      ${record.hidden ? '<p>Đường này đã được xóa. Nét đứt đánh dấu vị trí cũ.</p><button class="primary" data-ui="restoreRoad">Khôi phục đường</button>' :
        '<button class="entry" data-ui="roadSection">Mặt cắt 2D tại đoạn này</button>'}
      ${medianNames.has(id) && !record.hidden ? '<button class="primary" data-ui="editMedian">Chỉnh dải phân cách</button>' : ''}
      ${!editableRoad(road) || record.hidden ? '' :
        `<div class="fields">
          <label>Rộng (m)<input data-ui="width" type="number" min="0.3" max="40" step="any"></label>
          <label>Dài (m)<input data-ui="depth" type="number" min="0.5" max="1200" step="any"></label>
        </div>
        ${road.pedestrianAccess ? '' : '<label>Vỉa hè mỗi bên (m)<input data-ui="sidewalk" type="number" min="0" max="10" step="any"></label>'}
        ${id === WEST_ROAD ? '' : `
          <button class="entry" data-ui="shapeRoad">Chỉnh dáng đường</button>
          <div data-ui="shapeTools" hidden>
            <div class="actions"><button data-ui="straighten">Duỗi thẳng</button><button data-ui="dropVertex">Xóa điểm</button></div>
            <p>Kéo chấm tròn để đổi hướng. Kéo dấu + để thêm điểm uốn. Chọn một điểm rồi bấm Xóa điểm để bỏ.</p>
          </div>`}
        <p data-ui="roadSize"></p>
        <p data-ui="sizeHelp">Kéo hai chấm tròn để đổi chiều dài, kéo ô vuông để đổi chiều rộng. Nhập chiều dài sẽ giữ nguyên ${id === WEST_ROAD ? 'đầu Cổng Tây' : 'tâm tuyến'}.</p>
        <div class="actions"><button data-ui="resetRoad">Về kích thước gốc</button><button data-ui="delete">Xóa đường</button></div>
        <p>Thay đổi áp dụng cho toàn tuyến được tô sáng. Ctrl Z để hoàn tác.</p>`}`;
    ed.find('roadName').textContent = describe(road);
    ed.find('roadId').textContent = id;
    ed.find('backRoads').onclick = () => this.list();
    ed.find('hint').textContent = record.hidden ? 'Vị trí đường đã xóa' :
      editableRoad(road) ? 'Kéo chấm tròn để đổi chiều dài · Kéo ô vuông để đổi bề rộng · Delete để xóa' :
        'Chọn Mặt cắt 2D để chỉnh độ cao tại đoạn đường này';
    if (record.hidden) ed.find('restoreRoad').onclick = () => this.commit({ ...record,hidden:false });
    else ed.find('roadSection').onclick = () => this.openSection(profile,point);
    if (medianNames.has(id) && !record.hidden) ed.find('editMedian').onclick=()=>this.inspectMedian(id,true);
    if (editableRoad(road) && !record.hidden) {
      if (id !== WEST_ROAD) {
        ed.find('shapeRoad').onclick = () => {
          this.shaping = !this.shaping;
          this.vertex = null;
          ed.find('shapeTools').hidden = !this.shaping;
          ed.find('sizeHelp').hidden = this.shaping;
          ed.find('shapeRoad').textContent = this.shaping ? 'Xong · Chỉnh kích thước' : 'Chỉnh dáng đường';
          ed.find('hint').textContent = this.shaping ? 'Kéo chấm để dời điểm · Kéo dấu + để uốn đường' : 'Kéo chấm tròn để đổi chiều dài · Kéo ô vuông để đổi bề rộng';
          this.draw();
        };
        for (const key of ['straighten','dropVertex']) ed.find(key).onclick = () => {
          const edit = this.edits[id] ?? profile.defaults;
          const points = edit.controls ?? profile.shape(edit).points;
          const next = reshapeRoad(edit,key==='straighten' ? [points[0],points.at(-1)] : points.filter((_,i)=>i!==this.vertex));
          this.vertex=null;
          if (next) this.commit(next);
        };
      }
      ed.find('delete').onclick = () => this.remove();
      ed.find('resetRoad').disabled = !this.edits[id];
      ed.find('resetRoad').onclick = () => this.commit(null);
      for (const key of ['width','length','sidewalk']) {
        const input = ed.find(key === 'length' ? 'depth' : key);
        if (!input) continue;
        input.onchange = () => {
          const current = this.edits[id] ?? profile.defaults;
          if (!Number.isFinite(input.valueAsNumber)) return this.readout(current);
          const value = clamp(input.valueAsNumber,...roadLimits[key]);
          if (key==='length' && current.controls) {
            const anchor=roadProfile(profile.shape(current)).at(current.length/2);
            const scaled=scaleRoad(current,value,anchor);
            return scaled ? this.commit(scaled) : this.readout(current);
          }
          const next = { ...current, [key]:value };
          if (key === 'length') next.start += (current.length-value)/(id === WEST_ROAD ? 1 : 2);
          if (id === WEST_ROAD) {
            if (key === 'length' && current.medianLength === current.length) next.medianLength = value;
            next.medianLength = Math.min(next.medianLength ?? next.length,next.length);
            next.medianWidth = Math.min(next.medianWidth ?? 2.4,Math.max(0,next.width-5));
          }
          this.commit(next);
        };
      }
      this.readout(record);
    }
    if (focus) {
      const box = new THREE.Box3();
      for (const p of profile.shape(record).points) box.expandByPoint(new THREE.Vector3(p.x,0,p.z));
      const center = box.getCenter(new THREE.Vector3());
      center.y = ed.game.vehicle.groundElevation(center.x,center.z);
      const ratio = ed.find('surface').clientWidth / ed.game.height;
      const span = Math.max(18,(box.min.distanceTo(box.max)+record.width+2*record.sidewalk)*1.35);
      ed.view.focus(center,span/Math.min(1,ratio));
    }
    this.draw();
  }

  openSection(profile, point) {
    const record = this.edits[this.id] ?? profile.defaults;
    if (record.controls) profile=roadProfile(profile.shape(record));
    const end = record.start+record.length;
    const s = point ? clamp(profile.station(point,true).s,record.start,end) : (record.start+end)/2;
    const { from,to } = profile.at(s);
    const start = Math.max(record.start,from), stop = Math.min(end,to);
    const width = profile.road.id === 'road-boulevard-median' ? 16 : record.width;
    const length = Math.min(30,Math.max(1.01/width,stop-start));
    const center = stop-start >= length ? clamp(s,start+length/2,stop-length/2) : s;
    const zone = roadSectionZone(profile.at(center),length,width);
    if (!isWalkway(profile.road)) zone.section.retain = true;
    this.editor.zoneEditor.open(zone,true);
  }

  readout(edit) {
    const ed = this.editor;
    if(this.median){
      const b=this.bounds(edit);
      for(const [key,value] of Object.entries({medianWidth:b.width,medianLength:b.length,medianStart:b.start}))
        ed.find(key).value=round(value);
      if (this.id === SOUTH_ROAD) {
        ed.find('medianStart').max = b.limit;
        ed.find('medianLength').max = round(b.limit - b.start);
        ed.find('roadSize').textContent = b.width && b.length
          ? 'Chiều dài tối đa từ điểm đầu hiện tại · ' + round(b.limit - b.start) + ' m'
          : 'Dải đang ẩn. Đặt chiều rộng và chiều dài từ 0,3 m để hiện lại.';
        return;
      }
      ed.find('roadSize').textContent=b.width<0.6 || b.length<b.width+1 ?
        'Dải đang ẩn hoặc quá ngắn. Chiều rộng tối thiểu 0,6 m.' :
        'Chiều dài tối đa từ điểm đầu hiện tại · '+round(b.limit-b.start)+' m';
      return;
    }
    ed.find('width').value = round(edit.width);
    ed.find('depth').value = round(edit.length);
    if (ed.find('sidewalk')) ed.find('sidewalk').value = round(edit.sidewalk);
    const total = edit.width + (edit.sidewalk ? 2*(edit.sidewalk+0.22) : 0);
    ed.find('roadSize').textContent = 'Rộng cả vỉa hè và bó vỉa · ' + round(total) + ' m';
  }

  commit(edit) {
    const roadId = this.id;
    if (roadId === SOUTH_ROAD && edit) {
      const { start,length,width }=southMedianBounds(edit);
      edit={...this.profiles.get(roadId).defaults,medianStart:start,medianLength:length,medianWidth:width};
    }
    if (edit && !validRoadEdit(edit)) return this.inspect(roadId);
    const before = {roadId,edit:this.edits[roadId] ?? null};
    const after = {roadId,edit};
    if (JSON.stringify(before) === JSON.stringify(after)) {
      this.pending = null;
      this.readout(edit ?? this.profiles.get(roadId).defaults);
      this.draw();
      return;
    }
    this.restore(after);
    this.editor.commit(before,after);
  }

  restore({roadId,edit}) {
    if (edit) this.edits[roadId] = edit;
    else delete this.edits[roadId];
    this.rebuild();
    this.pending = null;
    // Keep the inputs mounted during a blur so Tab and the next pointer click work.
    if (this.id === roadId && !edit?.hidden && this.editor.find('resetRoad')) {
      this.editor.find('resetRoad').disabled = !edit && !this.median;
      this.readout(edit ?? this.profiles.get(roadId).defaults);
      this.draw();
    } else if (roadId === SOUTH_ROAD) this.inspectMedian(roadId);
    else this.inspect(roadId);
  }

  remove() {
    if (!this.median && !editableRoad(this.profiles.get(this.id)?.road)) return;
    const current = this.edits[this.id] ?? this.profiles.get(this.id).defaults;
    if (this.median) return this.commit({...current,medianLength:0});
    if (!current.hidden) this.commit({ ...current,hidden:true });
  }

  draw() {
    if (!this.id) return;
    const ed = this.editor, { game, view } = ed;
    const profile = this.profiles.get(this.id);
    const edit = this.pending ?? this.edits[this.id] ?? profile.defaults;
    const b=this.median && this.bounds(edit);
    const selection=b ? {...edit,start:edit.start+b.start,length:b.length,width:b.width} : edit;
    const {start,length,width,hidden} = selection;
    const project = p => {
      const y = game.vehicle.groundElevation(p.x,p.z)+0.2;
      const v = new THREE.Vector3(p.x,y,p.z).project(view.camera);
      return { x:(v.x+1)*game.width/2, y:(1-v.y)*game.height/2, level:y };
    };
    const line = profile.shape(selection).points.map(project).map(p => p.x+','+p.y).join(' ');
    const color = hidden ? '#ffa68e' : '#67ffe0';
    const axis = edit.controls ? roadProfile(profile.shape(edit)) : profile;
    const mid = axis.at(start+length/2);
    const edge = sign => project({x:mid.x-sign*mid.dz*width/2,z:mid.z+sign*mid.dx*width/2});
    const size = Math.max(3,width*game.height/view.span);
    const ends = [project(axis.at(start)),project(axis.at(start+length))];
    const sides = [edge(-1),edge(1)];
    this.handles = hidden || (!this.median && !editableRoad(profile.road)) ? [] : [...sides,...ends];
    this.layer.innerHTML = `<polyline points="${line}" fill="none" stroke="${color}" opacity="${hidden ? 0 : .32}" stroke-width="${size}" stroke-linejoin="round"/>
      <polyline points="${line}" fill="none" stroke="${color}" stroke-width="2.5" ${hidden ? 'stroke-dasharray="6 4"' : ''}/>` +
      (this.shaping || !this.handles.length ? '' : `<path d="M${sides[0].x} ${sides[0].y} L${sides[1].x} ${sides[1].y}" stroke="#fff" stroke-width="2"/>` +
      sides.map(p => `<rect x="${p.x-6}" y="${p.y-6}" width="12" height="12" rx="2" fill="white" stroke="#163447" stroke-width="2"/>`).join('') +
      ends.map(p => `<circle cx="${p.x}" cy="${p.y}" r="7" fill="${color}" stroke="#153446" stroke-width="2"/>`).join(''));
    if (this.shaping && !hidden) {
      const points = edit.controls ?? profile.shape(edit).points;
      const sampled = edit.controls ? roadCurve(points) : null;
      this.handles = points.map((p,i)=>({...project(p),vertex:i}));
      const marks=this.handles.map(({x,y},i)=>
        `<circle cx="${x}" cy="${y}" r="7" fill="${i===this.vertex?'#ffb548':color}" stroke="#153446" stroke-width="2"/>`);
      if (points.length<MAX_CONTROLS) for(let i=1;i<points.length;i++) {
        const a=points[i-1],b=points[i];
        const p=project(sampled?.[8*i-4] ?? {x:(a.x+b.x)/2,z:(a.z+b.z)/2});
        this.handles.push({...p,vertex:i,insert:true});
        marks.push(`<g transform="translate(${p.x} ${p.y})"><circle r="7" fill="#153446" stroke="white"/><path d="M-4 0H4 M0 -4V4" stroke="white" stroke-width="2"/></g>`);
      }
      ed.find('dropVertex').disabled = this.vertex==null || this.vertex>=points.length || points.length<=2;
      this.layer.insertAdjacentHTML('beforeend',marks.join(''));
    }
  }

  chooseHandle(handle) {
    if (!this.shaping || handle.insert) return;
    this.vertex=handle.vertex;
    this.draw();
  }

  handleAt(e) {
    if (!this.id) return;
    let hit, best = e.pointerType === 'touch' ? 19 : 11;
    this.handles.forEach((p,i) => {
      const distance = Math.hypot(e.clientX-p.x,e.clientY-p.y);
      if (distance < best) { best = distance; hit = { index:i,level:p.level,vertex:p.vertex,insert:p.insert }; }
    });
    return hit;
  }

  resize(e,handle) {
    const ed = this.editor, profile = this.profiles.get(this.id);
    const current = this.edits[this.id] ?? profile.defaults;
    const p = ed.view.plane(e,handle.level);
    const spacing = Number(ed.find('snap').value) || 0.01;
    const snap = v => Math.round(v/spacing)*spacing;
    const next = { ...current };
    const axis = current.controls ? roadProfile(profile.shape(current)) : profile;
    if(this.shaping) {
      const points = [...(current.controls ?? profile.shape(current).points)];
      points.splice(handle.vertex,handle.insert ? 0 : 1,{x:snap(p.x),z:snap(p.z)});
      const changed=reshapeRoad(current,points);
      if (!changed) return;
      this.vertex=handle.vertex;
      this.pending=changed;
      this.readout(changed);
      this.draw();
      return;
    }
    if(this.median){
      const b=this.bounds(current), end=b.start+b.length;
      const pos=snap(profile.station(p,true).s-current.start);
      if(handle.index<2){
        const distance=profile.station(p,true).distance;
        next.medianWidth=Math.min(clamp(snap(distance*2),.6,6),Math.max(0,current.width-5));
      }else if(handle.index===2){
        next.medianStart=clamp(pos,0,end);
        next.medianLength=end-next.medianStart;
      }else next.medianLength=clamp(pos-b.start,0,b.limit-b.start);
    }else if (handle.index < 2) {
      const mid = axis.at(current.start+current.length/2);
      const distance = Math.abs((p.z-mid.z)*mid.dx-(p.x-mid.x)*mid.dz);
      next.width = clamp(snap(distance*2),...roadLimits.width);
    } else {
      const fromStart = handle.index === 2;
      const end = current.start + current.length;
      const s = axis.station(p,true).s;
      next.length = clamp(snap(fromStart ? end-s : s-current.start),...roadLimits.length);
      if (current.controls) {
        const scaled=scaleRoad(current,next.length,axis.at(fromStart ? end : current.start));
        if (!scaled) return;
        Object.assign(next,scaled);
      } else if (fromStart) next.start = end-next.length;
    }
    this.pending = next;
    this.readout(next);
    this.draw();
  }

  finishResize() {
    if (this.pending) this.commit(this.pending);
  }
}
