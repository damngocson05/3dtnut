import { footprintCenter, minimapFeatures, minimapLabelPosition, minimapPins } from './minimapGeometry.js';

const namesById = {
  'nha-de-xe-ben-trai-cong-tay': 'Xe Tây',
  'nha-de-xe-mai-ton-do-thu-vien': 'Xe T1'
};
const facilityColors = {
  soccer: ['#15803d', '#dcfce7', '#86efac'],
  basketball: ['#9f1239', '#ffe4e6', '#fda4af'],
  pickleball: ['#1e40af', '#7dd3fc', '#6ee7b7'],
  parking: ['#1d4ed8', '#93c5fd', '#ffffff']
};
const canTravel = building => building.isUniversity && (!building.kind || building.kind === 'parking');

function getBuildingShortCode({ id, name, label }) {
  if (label || namesById[id]) return label || namesById[id];
  if (!name) return '';
  if (name.includes('Nhà để xe cổng Tây')) return 'Xe Tây';
  if (name.includes('Nhà xe máy mái xám')) return 'Xe T1';
  if (name.includes('Nhà Trực')) return 'Nhà trực';
  if (name.includes('Nhà Thực Hành Mới')) return 'TH mới';
  if (name.includes('Hội Trường Lớn')) return 'HTL';
  if (name.includes('Nhà Hiệu bộ')) return 'Hiệu bộ';
  if (name.includes('Tòa Thí nghiệm') || name.includes('Thí nghiệm')) return 'Thí nghiệm';
  if (name.includes('Tuyển sinh')) return 'Tuyển sinh';
  if (name.includes('Nhà ăn')) return 'Nhà ăn';
  return name.match(/\b[AKT]\d+\b/)?.[0] || name;
}

export class Minimap {
  constructor(canvasId, mapData, vehicle, gameplay, editableObjects) {
    this.canvas = document.getElementById(canvasId);
    this.ctx = this.canvas ? this.canvas.getContext('2d') : null;
    this.mapData = mapData;
    this.vehicle = vehicle;
    this.tourView = null;
    this.gameplay = gameplay;
    this.editableObjects = editableObjects;

    this.overview = false;
    this.centerX = this.centerY = 90;
    this.originX = this.originZ = 0;
    this.scale = 1;

    this.buildings = [];
    this.paths = new Map();
    this.labels = new Map();

    this.hoveredBuilding = null;
    this.dialog = document.getElementById('campus-map');
    this.container = this.canvas.parentElement;
    this.hint = this.dialog.querySelector('p');
    this.defaultHint = this.hint.textContent;
    this.setupInteractions();
  }

  getBuildingCenter(bld) {
    return footprintCenter(bld.points);
  }

  get expanded() {
    return this.dialog.open;
  }

  setExpanded(open) {
    if (open === this.expanded) return;
    this.onToggle();
    this.hoveredBuilding = null;
    this.hoverArrival = null;
    this.canvas.classList.remove('selectable');
    this.hint.textContent = this.defaultHint;
    if (open) {
      this.dialog.querySelector('.map-surface').append(this.canvas);
      this.dialog.showModal();
    } else {
      this.dialog.close();
      this.container.prepend(this.canvas);
    }
    // Draw the enlarged map at high resolution with readable labels.
    this.canvas.width = this.canvas.height = open ? 1080 : 540;
    this.centerX = this.centerY = open ? 180 : 90;
    this.lastFrame = null;
    this.update();
  }

  insideBuilding(x, z) {
    const point = this.toScreen(x, z);
    for (const [building, path] of this.paths) {
      if (building.kind && building.kind !== 'parking') continue;
      if (this.ctx.isPointInPath(path, point.x, point.y)) return true;
    }
    return false;
  }

  buildingAt(event) {
    const rect = this.canvas.getBoundingClientRect();
    const rotated = this.canvas.ownerDocument?.documentElement.classList.contains('game-rotated');
    const u = (event.clientX - rect.left) / rect.width;
    const v = (event.clientY - rect.top) / rect.height;
    const x = (rotated ? v : u) * 2 * this.centerX;
    const y = (rotated ? 1-u : v) * 2 * this.centerY;
    for (const [building, label] of this.labels) {
      if (canTravel(building) && Math.abs(label.x - x) <= label.width / 2 + 2 &&
          Math.abs(label.y - y) <= label.height / 2 + 1) return building;
    }
    for (let i = this.buildings.length - 1; i >= 0; i--) {
      const building = this.buildings[i];
      if (canTravel(building) && this.ctx.isPointInPath(this.paths.get(building), x, y)) return building;
    }
    return null;
  }

  setupInteractions() {
    const close = () => this.setExpanded(false);
    const mode = this.container?.querySelector('.map-mode');
    if (mode) {
      this.container.querySelector('.map-open').onclick = () => this.setExpanded(true);
      mode.onclick = () => {
        this.overview = !this.overview;
        mode.setAttribute('aria-pressed', String(this.overview));
        mode.querySelector('span').textContent = this.overview ? 'Theo tôi' : 'Toàn khu';
        this.hoveredBuilding = null;
        this.update();
      };
    }
    this.dialog.querySelector('button').onclick = close;
    this.dialog.oncancel = event => {
      event.preventDefault();
      close();
    };
    this.dialog.onkeydown = event => {
      event.stopPropagation();
      if (event.code === 'KeyM' && !event.repeat) close();
    };
    this.canvas.onpointermove = event => {
      const building = this.buildingAt(event);
      if (building?.id === this.hoveredBuilding?.id) return;
      this.hoveredBuilding = building;
      if (this.expanded) {
        this.canvas.classList.toggle('selectable', !!building);
        const arrival = building && this.arrivalFor?.(building.id);
        this.hint.textContent = !building ? this.defaultHint : arrival === null
          ? 'Lối vào ' + building.name + ' đang bị chắn'
          : building.name + (arrival ? ' · Nhấn để đến mặt chính' : ' · Nhấn để dịch chuyển');
        this.hoverArrival = arrival;
        this.update();
      }
    };
    this.canvas.onpointerleave = () => {
      this.hoveredBuilding = null;
      this.hoverArrival = null;
      this.canvas.classList.remove('selectable');
      this.hint.textContent = this.defaultHint;
      if (this.expanded) this.update();
    };
    this.canvas.onclick = event => {
      if (!this.expanded) return this.setExpanded(true);
      const building = this.buildingAt(event);
      if (!building) return;
      if (this.onTravel(building)) close();
      else this.hint.textContent = 'Không tìm được chỗ trống gần ' + building.name;
    };
  }

  toScreen(x, z) {
    return {
      x: this.centerX + (x - this.originX) * this.scale,
      y: this.centerY + (z - this.originZ) * this.scale
    };
  }

  drawFeatures(position) {
    const ctx = this.ctx;
    this.buildings = minimapFeatures(this.mapData.buildings, this.editableObjects);
    this.paths.clear();
    this.labels.clear();
    const labelCandidates = [];
    const kiosks = [];
    const occupied = [
      {...this.toScreen(position.x, position.z), width: 16, height: 16},
      {x: this.centerX * 2 - 14, y: 15, width: 25, height: 28},
      {x: 24, y: this.centerY * 2 - 12, width: 46, height: 20}
    ];

    for (const building of this.buildings) {
      const path = new Path2D();
      for (const polygon of building.polygons) {
        polygon.forEach((point, i) => {
          const { x, y } = this.toScreen(point.x, point.z);
          if (i === 0) path.moveTo(x, y);
          else path.lineTo(x, y);
        });
        path.closePath();
      }
      this.paths.set(building, path);

      const hovered = this.hoveredBuilding?.id === building.id;
      const colors = facilityColors[building.kind];
      const dormitory = /\bK\d+\b|ký túc xá/i.test(building.name);
      ctx.fillStyle = hovered ? '#c17a26' : colors?.[0] ||
        (dormitory ? '#8475c2' : building.isUniversity ? '#477aa4' : '#324754');
      ctx.fill(path);
      if (!building.isUniversity) continue;
      ctx.strokeStyle = hovered ? '#fff3cc' : colors?.[1] || (dormitory ? '#c1b3ff' : '#9cc9ea');
      ctx.lineWidth = hovered ? 1.4 : 0.8;
      ctx.stroke(path);
      if (!building.name) continue;

      const centers = building.polygons.map(footprintCenter);
      const center = centers.reduce((sum, p) => ({ x: sum.x + p.x, z: sum.z + p.z }), { x: 0, z: 0 });
      const anchor = this.toScreen(center.x / centers.length, center.z / centers.length);
      const kiosk = building.name.match(/ki[- ]?ốt\s*(\d+[ab])/i);
      if (kiosk && (this.expanded || !hovered)) {
        kiosks.push({building, anchor, text: kiosk[1], color: hovered ? '#ffdb94' : '#b1f4e4', gap: 0});
        continue;
      }
      const text = getBuildingShortCode(building);
      if (!this.expanded && this.overview && text.length > 5 && !hovered) continue;
      labelCandidates.push({ building, anchor, text, color: hovered ? '#ffdb94' : '#f5fbff', gap: 0 });
    }

    // Keep the row of small shops from displacing nearby campus landmarks.
    if (this.expanded) labelCandidates.push(...kiosks);
    else if (!this.overview && kiosks.length) {
      const center = kiosks.reduce((sum,{anchor}) => ({
        x:sum.x+anchor.x/kiosks.length, y:sum.y+anchor.y/kiosks.length
      }), {x:0,y:0});
      labelCandidates.push({anchor:center,text:'Khu ki-ốt',color:'#b1f4e4',gap:0});
    }

    for (const pin of minimapPins(this.editableObjects)) {
      const anchor = this.toScreen(pin.x, pin.z);
      const color = pin.kind === 'fountain' ? '#6ce6fa' : '#ffc56a';
      const radius = pin.kind === 'mainGate' ? 3.5 : 2.5;
      ctx.beginPath();
      ctx.arc(anchor.x, anchor.y, radius, 0, Math.PI * 2);
      ctx.fillStyle = color;
      ctx.fill();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1;
      ctx.stroke();
      occupied.push({ ...anchor, width: radius * 2, height: radius * 2 });
      if (this.expanded || !this.overview) labelCandidates.unshift({ anchor, text: pin.label, color, gap: 11 });
    }

    const fontSize = this.expanded ? 7.5 : this.overview ? 7 : 10;
    ctx.font = `bold ${fontSize}px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const drawn = [];
    for (const { building, anchor, text, color, gap } of labelCandidates) {
      if (anchor.x < 0 || anchor.x > this.centerX * 2 || anchor.y < 0 || anchor.y > this.centerY * 2) continue;
      const width = ctx.measureText(text).width;
      const label = minimapLabelPosition(anchor, width+4, fontSize+3, occupied, this.centerX * 2, gap, this.expanded || !this.overview);
      if (!label) continue;
      occupied.push(label);
      if (building) this.labels.set(building, label);
      drawn.push({ anchor, label, text, color });
    }

    for (const { anchor, label } of drawn) {
      if (Math.hypot(label.x - anchor.x, label.y - anchor.y) < 8) continue;
      ctx.beginPath();
      ctx.moveTo(anchor.x, anchor.y);
      ctx.lineTo(label.x, label.y);
      ctx.strokeStyle = '#94a3b8';
      ctx.lineWidth = 0.55;
      ctx.stroke();
    }
    for (const { label, text, color } of drawn) {
      ctx.fillStyle = 'rgba(7,26,40,.88)';
      ctx.beginPath();
      ctx.roundRect(label.x-label.width/2, label.y-label.height/2, label.width, label.height, 3);
      ctx.fill();
      ctx.fillStyle = color;
      ctx.fillText(text, label.x, label.y);
    }
  }

  drawGuide(w, h, follow) {
    const ctx = this.ctx;
    ctx.save();
    ctx.translate(w-15,16);
    ctx.fillStyle = '#071d2dea';
    ctx.beginPath();
    ctx.arc(0,0,11,0,Math.PI*2);
    ctx.fill();
    ctx.strokeStyle = '#94d5db88';
    ctx.lineWidth = .7;
    ctx.stroke();
    ctx.fillStyle = '#fff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = 'bold 8px system-ui';
    ctx.fillText('N',0,-4);
    ctx.fillStyle = '#ff906f';
    ctx.beginPath();
    ctx.moveTo(0,0);ctx.lineTo(4,7);ctx.lineTo(0,5);ctx.lineTo(-4,7);
    ctx.fill();
    ctx.restore();

    const metres = follow ? 50 : this.expanded ? 50 : 100;
    const length = metres * this.scale;
    ctx.save();
    ctx.translate(7,h-7);
    ctx.fillStyle = '#071d2ddd';
    ctx.beginPath();
    ctx.roundRect(-3,-14,length+6,17,4);
    ctx.fill();
    ctx.fillStyle = '#e9fffa';
    ctx.font = '600 7px system-ui';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(metres+' m', length/2,-8);
    ctx.fillRect(0,-2,length,1.4);
    ctx.fillRect(0,-4,1,3);
    ctx.fillRect(length-1,-4,1,3);
    ctx.restore();
  }

  update() {
    if (!this.ctx) return;
    const follow = !this.expanded && !this.overview;
    const {position, rotationY} = this.tourView ?? this.vehicle;
    this.originX = follow ? position.x : 0;
    this.originZ = follow ? position.z : 0;
    this.scale = this.centerX / (follow ? 115 : 317);
    const frame = [position.x, position.z, rotationY, this.overview, this.hoveredBuilding?.id].join('/');
    if (!this.expanded && !this.gameplay?.beaconGroup?.visible && this.lastFrame === frame &&
        performance.now() - this.lastDraw < 800) return;
    this.lastFrame = frame;
    this.lastDraw = performance.now();
    const ctx = this.ctx;
    const w = this.centerX * 2;
    const h = this.centerY * 2;
    const ratio = this.canvas.width / w;
    ctx.save();
    ctx.scale(ratio, ratio);

    // Clear
    ctx.fillStyle = '#102534';
    ctx.fillRect(0, 0, w, h);

    // 1. Draw Campus Boundary
    if (this.mapData.campusBoundary && this.mapData.campusBoundary.points.length > 2) {
      ctx.beginPath();
      const pts = this.mapData.campusBoundary.points;
      const first = this.toScreen(pts[0].x, pts[0].z);
      ctx.moveTo(first.x, first.y);
      for (let i = 1; i < pts.length; i++) {
        const sc = this.toScreen(pts[i].x, pts[i].z);
        ctx.lineTo(sc.x, sc.y);
      }
      ctx.closePath();
      ctx.fillStyle = '#174243';
      ctx.fill();
      ctx.strokeStyle = '#489b88';
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }

    ctx.lineWidth = .45;
    ctx.strokeStyle = '#d5fffc16';
    const step = (follow ? 25 : 100) * this.scale;
    const zero = this.toScreen(0,0);
    ctx.beginPath();
    for (let x = zero.x % step; x < w; x += step) { ctx.moveTo(x,0); ctx.lineTo(x,h); }
    for (let y = zero.y % step; y < h; y += step) { ctx.moveTo(0,y); ctx.lineTo(w,y); }
    ctx.stroke();

    // 2. Draw Roads (Asphalt vs Concrete Roads)
    this.mapData.roads.forEach(road => {
      const pts = road.points;
      if (pts.length < 2) return;

      ctx.beginPath();
      const first = this.toScreen(pts[0].x, pts[0].z);
      ctx.moveTo(first.x, first.y);
      for (let i = 1; i < pts.length; i++) {
        const sc = this.toScreen(pts[i].x, pts[i].z);
        ctx.lineTo(sc.x, sc.y);
      }

      const boulevard = road.id === 'road-boulevard-median';
      const roadWidth = boulevard ? 16 : road.width || (road.isConcrete ? 5.5 : 12);
      ctx.lineWidth = Math.max(.9, roadWidth * this.scale * .85);
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';
      ctx.strokeStyle = boulevard ? '#91b9bf' : road.isConcrete ? '#678892' : '#cea66c';
      ctx.stroke();
    });

    this.drawFeatures(position);

    // The arrow tip marks the door. Keep label hit boxes fixed while hovering.
    if (this.expanded && this.hoveredBuilding && this.hoverArrival) {
      const { x, z, target } = this.hoverArrival;
      const door = this.toScreen(target.x, target.z);
      ctx.save();
      ctx.translate(door.x, door.y);
      ctx.rotate(Math.atan2(target.z - z, target.x - x));
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(-9, -4);
      ctx.lineTo(-7, 0);
      ctx.lineTo(-9, 4);
      ctx.closePath();
      ctx.lineJoin = 'round';
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = '#102534';
      ctx.stroke();
      ctx.fillStyle = '#ffd36a';
      ctx.fill();
      ctx.restore();
    }

    // 4. Draw Current Mission Checkpoint
    if (this.gameplay?.beaconGroup?.visible && this.gameplay.missions) {
      const current = this.gameplay.missions[this.gameplay.currentMissionIndex];
      if (current) {
        const cp = this.toScreen(current.x, current.z);
        const fit = Math.max(1,Math.abs(cp.x-w/2)/(w/2-8),Math.abs(cp.y-h/2)/(h/2-8));
        cp.x = w/2 + (cp.x-w/2)/fit;
        cp.y = h/2 + (cp.y-h/2)/fit;
        const pulse = 4 + Math.sin(Date.now() * 0.008) * 2;

        ctx.beginPath();
        ctx.arc(cp.x, cp.y, pulse, 0, Math.PI * 2);
        ctx.fillStyle = '#ef4444';
        ctx.fill();
        ctx.strokeStyle = '#fca5a5';
        ctx.lineWidth = 1.5;
        ctx.stroke();
      }
    }

    // 5. Draw the current viewpoint.
    const pos = this.toScreen(position.x, position.z);
    ctx.save();
    ctx.translate(pos.x, pos.y);
    ctx.rotate(-rotationY + Math.PI);

    const radius = this.expanded ? 23 : 32;
    const beam = ctx.createRadialGradient(0,0,3,0,0,radius);
    beam.addColorStop(0,'#30f7ff9c');
    beam.addColorStop(1,'#30f7ff00');
    ctx.beginPath();
    ctx.moveTo(0,0);
    ctx.arc(0,0,radius,-2.22,-.92);
    ctx.fillStyle = beam;
    ctx.fill();
    ctx.beginPath();
    ctx.arc(0,0,8,0,Math.PI*2);
    ctx.fillStyle = '#062939';
    ctx.fill();
    ctx.lineWidth = 1;
    ctx.strokeStyle = '#73ecff';
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, -6.5);
    ctx.lineTo(4.6, 4.7);
    ctx.lineTo(0, 2.5);
    ctx.lineTo(-4.6, 4.7);
    ctx.closePath();
    ctx.fillStyle = '#35ecf4';
    ctx.fill();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.restore();

    this.drawGuide(w,h,follow);
    // 6. Draw Hover Tooltip Badge if a building is hovered
    if (!this.expanded && this.hoveredBuilding) {
      const text = this.hoveredBuilding.name;
      ctx.font = 'bold 8.5px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
      const textW = Math.min(w-8, ctx.measureText(text).width + 10);
      const bx = Math.max(4, Math.min(w - textW - 4, (w - textW) / 2));
      const by = h - 36;

      ctx.fillStyle = 'rgba(15, 23, 42, 0.94)';
      ctx.beginPath();
      if (ctx.roundRect) {
        ctx.roundRect(bx, by, textW, 14, 3);
      } else {
        ctx.rect(bx, by, textW, 14);
      }
      ctx.fill();
      ctx.strokeStyle = '#f59e0b';
      ctx.lineWidth = 1;
      ctx.stroke();

      ctx.fillStyle = '#fef08a';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(text, bx + textW / 2, by + 7, textW-8);
    }
    ctx.restore();
  }
}
