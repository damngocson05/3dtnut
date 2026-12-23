import * as THREE from 'three';
import { setAdministrationGradeLayout } from './mapBuilder.js';
import { administrationLayoutLevels, resolveTerraceLayout } from './world/administration-terraces.js';
import {
  ADMINISTRATION_MIN_LENGTHS, ADMINISTRATION_MAX_LENGTH, ADMINISTRATION_MIN_WIDTH, ADMINISTRATION_MAX_WIDTH,
  COURT_RISE, DEFAULT_ADMINISTRATION_LAYOUT, administrationCorners, normalizeAdministrationLayout, validAdministrationLayout
} from './world/administration-layout.js';

const round = n => Number(n.toFixed(2));
const snap = (n, step) => round(step ? Math.round(n / step) * step : n);
const edgeLength = (points, i) => {
  const [x, z] = points[i], [bx, bz] = points[(i + 1) % 4];
  return round(Math.hypot(bx - x, bz - z));
};

// Limit edits at the last valid point, without dropping earlier corner adjustments.
function constrainedLayout(layout, change) {
  const at = fraction => {
    const next = normalizeAdministrationLayout(layout);
    change(next, fraction);
    return next;
  };
  const target = at(1);
  if (validAdministrationLayout(target)) return target;
  let min = 0, max = 1, best = normalizeAdministrationLayout(layout);
  for (let i = 0; i < 18; i++) {
    const t = (min + max) / 2;
    const next = at(t);
    if (validAdministrationLayout(next)) { min = t; best = next; }
    else max = t;
  }
  return best;
}

export function resizeAdministrationCell(layout, index, field, value, spacing = 0) {
  const next = normalizeAdministrationLayout(layout);
  if (!Number.isFinite(value)) return next;
  const width = field === 'widths';
  const min = width ? ADMINISTRATION_MIN_WIDTH : ADMINISTRATION_MIN_LENGTHS[index];
  const max = width ? ADMINISTRATION_MAX_WIDTH : ADMINISTRATION_MAX_LENGTH;
  const size = THREE.MathUtils.clamp(snap(value, spacing), min, max);
  const initial = next[field][index];
  return constrainedLayout(next, (candidate, t) => {
    candidate[field][index] = round(THREE.MathUtils.lerp(initial, size, t));
  });
}

export class AdministrationTerraceEditor {
  constructor(editor) {
    this.editor = editor;
    this.layer = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    this.layer.classList.add('terrace-overlay');
    this.layer.setAttribute('aria-hidden', 'true');
    editor.panel.append(this.layer);
    editor.find('terraces').onclick = () => this.open();
    this.handles = [];
    this.index = 0;
  }

  get site() {
    return this.editor.game.world.administrationSiteRoot?.children.find(node => node.userData.administrationLayout);
  }

  close() {
    if (!this.active) return;
    // A second pointer can switch tools while the first is still dragging a
    // terrace handle. Stop that drag before its inputs and overlay disappear.
    if (this.editor.view.drag?.mode === 'terrace') this.editor.view.stop();
    this.cancelFrame();
    this.active = false;
    this.pending = null;
    this.handles = [];
    this.layer.replaceChildren();
    this.editor.find('terraces').classList.remove('chosen');
    this.editor.find('surface').classList.remove('resizing-terrace');
  }

  open(focus = true) {
    const ed = this.editor;
    ed.library();
    this.active = true;
    ed.find('library').classList.remove('chosen');
    ed.find('terraces').classList.add('chosen');
    ed.find('hint').textContent = 'Kéo chấm tròn để căn góc · Ô vuông để dời cạnh · Nhãn giữa để dời cả sân';
    const area = ed.find('content');
    const site = this.site;
    if (!site) {
      area.textContent = 'Chưa tìm thấy sân trước Nhà Hiệu bộ.';
      return;
    }
    area.innerHTML = `<h3>Sân trước Nhà Hiệu bộ</h3>
      <p>Kéo chấm tròn ở góc hoặc ô vuông giữa cạnh. Kéo nhãn giữa để dời cả sân. Giữ Shift khi kéo nhãn để chỉ dời một ô.</p>
      <button class="entry" data-ui="fitTerraces">Xem toàn sân</button>
      <p>Số đo bên dưới là kích thước gốc trước khi căn góc. Kéo dài một ô sẽ dịch các ô phía sau.</p>
      ${['Gần tòa nhà','Ở giữa','Phía ngoài'].map((name, i) => `
        <div class="terrace-row">
          <button data-ui="court${i}">Ô ${i+1} · ${name}</button>
          <div class="fields">
            ${['widths','lengths'].map(field => {
              const width = field === 'widths';
              const label = width ? 'Rộng' : 'Dài';
              const name = `Chiều ${label.toLowerCase()} ô ${i+1}`;
              const min = width ? ADMINISTRATION_MIN_WIDTH : ADMINISTRATION_MIN_LENGTHS[i];
              const max = width ? ADMINISTRATION_MAX_WIDTH : ADMINISTRATION_MAX_LENGTH;
              return `<div>
                <label>${label} (m)<input type="number" data-ui="${field}${i}" min="${min}" max="${max}" step="any" aria-label="${name}"></label>
                <input type="range" data-ui="${field}Slider${i}" min="${min}" step="0.01" aria-label="Kéo ${name.toLowerCase()}">
                <small>Tối thiểu ${min} m</small>
              </div>`;
            }).join('')}
          </div>
          <small data-ui="edges${i}"></small>
        </div>`).join('')}
      <h3>Bậc thang giữa sân</h3>
      ${[0,1].map(i => `
        <strong>Ô ${i+1} → Ô ${i+2}</strong>
        <div class="fields">
          <label>Dài ngang (m)<input type="number" data-ui="widthFlight${i}" min="1" step="0.01"></label>
          <label>Sâu tổng (m)<input type="number" data-ui="runFlight${i}" min="0.5" step="0.01"></label>
          <label>Số bậc<input type="number" data-ui="countFlight${i}" min="1" max="40" step="1"></label>
        </div>
        <small data-ui="flightInfo${i}"></small>`).join('')}
      <p data-ui="terraceSpace"></p>
      <button class="entry" data-ui="resetTerraces">Khôi phục sân ban đầu</button>`;
    for (const i of [0, 1, 2]) {
      ed.find('court'+i).onclick = () => this.select(i);
      for (const field of ['widths','lengths']) {
        const input = ed.find(field+i);
        const slider = ed.find(field+'Slider'+i);
        input.onfocus = slider.onfocus = () => this.select(i);
        input.onchange = () => this.commit(resizeAdministrationCell(ed.administrationLayout, i, field, input.valueAsNumber));
        slider.oninput = () => this.previewResize(i, field, slider.valueAsNumber);
        slider.onchange = () => this.finishResize();
        slider.onpointercancel = () => {
          this.pending = null;
          this.readout();
          this.draw();
        };
      }
    }
    for (const i of [0,1]) {
      for (const key of ['width','run','count']) {
        const input = ed.find(key+'Flight'+i);
        input.onchange = () => {
          if (!Number.isFinite(input.valueAsNumber)) return this.readout();
          const {flights} = resolveTerraceLayout(ed.administrationLayout);
          flights[i][key] = input.valueAsNumber;
          this.commit({...ed.administrationLayout, flights});
        };
      }
    }
    ed.find('fitTerraces').onclick = () => this.fitSite();
    ed.find('resetTerraces').onclick = () => this.commit(DEFAULT_ADMINISTRATION_LAYOUT);
    if (focus) this.fitSite();
    this.select(this.index);
    this.readout();
  }

  fitSite() {
    const ed = this.editor, site = this.site;
    const { siteMinX, siteMaxX, siteStart, siteEnd } = resolveTerraceLayout(ed.administrationLayout);
    const center = site.localToWorld(new THREE.Vector3((siteMinX + siteMaxX) / 2, 0, (siteStart + siteEnd) / 2));
    const forward = new THREE.Vector3(0,0,1).transformDirection(site.matrixWorld);
    ed.view.angle = Math.atan2(forward.x, forward.z);
    ed.view.tilt = false;
    const surface = ed.find('surface');
    const units = Math.max((siteEnd - siteStart) / surface.clientHeight, (siteMaxX - siteMinX) / surface.clientWidth);
    this.fitSpan = units * ed.game.height * 1.45;
    ed.view.focus(center, this.fitSpan);
  }

  select(index) {
    this.index = index;
    for (const i of [0, 1, 2]) {
      const button = this.editor.find('court'+i);
      button.classList.toggle('chosen', i === index);
      button.setAttribute('aria-pressed', String(i === index));
    }
    this.draw();
  }

  readout() {
    const ed = this.editor;
    const layout = this.pending ?? ed.administrationLayout;
    const cfg = resolveTerraceLayout(layout);
    const courts = administrationCorners(layout);
    for (const i of [0, 1, 2]) {
      const lengths = courts[i].map((_, j) => edgeLength(courts[i], j));
      ed.find('edges'+i).textContent = layout.corners
        ? `Cạnh gần / phải / xa / trái (m) · ${lengths.join(' / ')}` : '';
      for (const field of ['widths','lengths']) {
        const value = round(layout[field][i]);
        const slider = ed.find(field+'Slider'+i);
        // Extend the range between gestures so the thumb never jumps under the pointer.
        if (!this.pending || value > Number(slider.max)) {
          const limit = field === 'widths' ? ADMINISTRATION_MAX_WIDTH : ADMINISTRATION_MAX_LENGTH;
          slider.max = Math.min(limit, Math.max(80, Math.ceil(value * 1.5 / 10) * 10));
        }
        ed.find(field+i).value = slider.value = value;
      }
    }
    cfg.flights.forEach(({width,run,count},i) => {
      ed.find('widthFlight'+i).value = round(width);
      ed.find('runFlight'+i).value = round(run);
      ed.find('countFlight'+i).value = count;
      ed.find('flightInfo'+i).textContent = `Mỗi bậc cao ${round(COURT_RISE*100/count)} cm · sâu ${round(run*100/count)} cm`;
    });
    ed.find('terraceSpace').textContent = `Toàn sân rộng ${round(cfg.siteMaxX - cfg.siteMinX)} m, dài ${round(cfg.siteEnd - cfg.siteStart)} m.`;
  }

  commit(layout, keepView = false) {
    this.cancelFrame();
    const ed = this.editor;
    const before = { administrationLayout:ed.administrationLayout, index:this.index };
    const after = { administrationLayout:normalizeAdministrationLayout(layout), index:this.index };
    this.pending = null;
    if (JSON.stringify(before) === JSON.stringify(after)) {
      this.readout();
      this.draw();
      return;
    }
    this.restore(after, keepView);
    ed.commit(before, after);
  }

  restore({ administrationLayout, index }, keepView = false) {
    this.editor.terrain.clearAdministrationSite();
    this.editor.administrationLayout = normalizeAdministrationLayout(administrationLayout);
    setAdministrationGradeLayout(this.editor.administrationLayout);
    this.editor.game.world.rebuildRoads(this.editor.baseRoads);
    for (const p of this.editor.items.values()) this.editor.terrain.fitRoad(p, this.editor.nodes.get(p.id));
    this.editor.terrain.refreshAdministrationSite();
    this.index = index;
    if (!this.active) this.open(false);
    else {
      this.readout();
      this.draw();
    }
    const { view, game } = this.editor;
    const surface = view?.surface;
    if (!keepView && surface && this.handles.some(({ x, y }) =>
      x < surface.offsetLeft + 12 || x > game.width - 12 || y < surface.offsetTop + 12 || y > game.height - 12)) {
      this.fitSite();
    }
  }

  draw(drag) {
    if (!this.active || !this.site) return;
    const { game, view, administrationLayout } = this.editor;
    const site = this.site;
    const layout = this.pending ?? administrationLayout;
    const levels = administrationLayoutLevels(layout, site.userData.tierHeight);
    // The 3D group already contains the committed translation until release.
    const [dx, dz] = (layout.offset ?? [0, 0]).map((v, i) => v - (administrationLayout.offset?.[i] ?? 0));
    this.handles = [];
    const outlines = administrationCorners(layout).map((corners, index) => {
      const vertices = corners.map(([x, z], n) => {
        const point = site.localToWorld(new THREE.Vector3(x + dx, levels[index].y, z + dz));
        const level = point.y;
        point.project(view.camera);
        return { x:(point.x + 1) * game.width / 2, y:(1 - point.y) * game.height / 2,
          level, index, type:'corner', n };
      });
      const edges = vertices.map((a, n) => {
        const b = vertices[(n + 1) % 4];
        return { ...a, x:(a.x + b.x) / 2, y:(a.y + b.y) / 2, type:'edge' };
      });
      const center = { x:(edges[0].x + edges[2].x) / 2, y:(edges[0].y + edges[2].y) / 2,
        level:vertices[0].level, index, type:'move' };
      const wide = Math.hypot(edges[1].x - edges[3].x, edges[1].y - edges[3].y) > 164;
      center.half = wide ? 60 : 29;
      this.handles.push(...vertices, ...edges, center);
      const active = index === this.index;
      const color = active ? '#67ffe0' : '#c6e1ff';
      const points = vertices.map(p => p.x + ',' + p.y).join(' ');
      return `<polygon points="${points}" fill="${color}" fill-opacity="${active ? 0.22 : 0.08}"
        stroke="${active ? '#137668' : '#426789'}" stroke-width="${active ? 3 : 1.8}"/>
        <g transform="translate(${center.x} ${center.y})">
          <rect x="${-center.half}" y="-13" width="${center.half*2}" height="26" rx="7" fill="#11273c" stroke="${color}"/>
          <path transform="translate(${16-center.half} 0)" stroke="${color}" d="M-8 0H8 M0 -8V8 M-5 -3L-8 0L-5 3 M5 -3L8 0L5 3 M-3 -5L0 -8L3 -5 M-3 5L0 8L3 5"/>
          <text x="11" y="4" text-anchor="middle" font-size="13" font-weight="700" fill="${color}">Ô ${index+1}${wide ? ' · Dời sân' : ''}</text>
        </g>
        ${edges.map(p => `<rect x="${p.x-7}" y="${p.y-7}" width="14" height="14" rx="2" fill="white" stroke="#153446" stroke-width="2"/>`).join('')}
        ${vertices.map(p => `<circle cx="${p.x}" cy="${p.y}" r="8" fill="${color}" stroke="#153446" stroke-width="2"/>`).join('')}`;
    }).join('');
    let feedback = '';
    if (drag) {
      const { clientX, clientY, label } = drag;
      const left = game.width - (view.surface?.clientWidth ?? game.width);
      const top = game.height - (view.surface?.clientHeight ?? game.height);
      const x = THREE.MathUtils.clamp(clientX + (clientX + 232 > game.width ? -228 : 16), left, game.width - 212);
      const y = THREE.MathUtils.clamp(clientY + (clientY < top + 48 ? 18 : -46), top, game.height - 28);
      feedback = `<g transform="translate(${x} ${y})">
        <rect width="212" height="28" rx="7" fill="#11273c" stroke="#67ffe0"/>
        <text x="106" y="19" text-anchor="middle" font-size="13" font-weight="700" fill="#67ffe0">${label}</text>
      </g>`;
    }
    this.layer.innerHTML = outlines + feedback;
  }

  pick(event) {
    const site = this.site;
    if (!site) return;
    const layout = this.editor.administrationLayout;
    const levels = administrationLayoutLevels(layout, site.userData.tierHeight);
    for (const [index, corners] of administrationCorners(layout).entries()) {
      const level = site.localToWorld(new THREE.Vector3(0,levels[index].y,0)).y;
      const p = site.worldToLocal(this.editor.view.plane(event, level));
      if (corners.every(([x, z], i) => {
        const [bx, bz] = corners[(i + 1) % 4];
        return (bx - x) * (p.z - z) >= (bz - z) * (p.x - x);
      })) return this.select(index);
    }
  }

  handleAt(event) {
    if (!this.active || !this.site) return;
    let handle, best = event.pointerType === 'touch' ? 22 : 14;
    for (const p of this.handles) {
      const dx = Math.abs(event.clientX - p.x), dy = Math.abs(event.clientY - p.y);
      const distance = p.type === 'move' && dx <= p.half && dy <= 13
        ? Math.min(10, Math.hypot(dx, dy)) : Math.hypot(dx, dy);
      if (distance < best) { best = distance; handle = p; }
    }
    if (!handle) return;
    const origin = this.site.worldToLocal(this.editor.view.plane(event, handle.level));
    const type = handle.type === 'move' && event.shiftKey ? 'court' : handle.type;
    return { ...handle, type, origin };
  }

  resize(event, handle) {
    const { index, type, n, origin, level } = handle;
    const ed = this.editor;
    const point = this.site.worldToLocal(ed.view.plane(event, level));
    const spacing = Number(ed.find('snap').value);
    const dx = point.x - origin.x, dz = point.z - origin.z;
    const ids = type === 'court' ? [0,1,2,3] : type === 'corner' ? [n] : [n,(n + 1) % 4];
    const shift = [snap(dx, spacing), snap(dz, spacing)];
    let limited = false;
    this.pending = constrainedLayout(ed.administrationLayout, (layout, fraction) => {
      if (fraction < 1) limited = true;
      const delta = fraction === 1 ? shift : [snap(dx * fraction, spacing), snap(dz * fraction, spacing)];
      if (!delta[0] && !delta[1]) return;
      const move = pair => pair.map((value, k) => round(value + delta[k]));
      if (type === 'move') layout.offset = move(layout.offset ?? [0,0]);
      else {
        layout.corners ??= layout.widths.map(() => Array.from({length:4}, () => [0,0]));
        const corners = layout.corners[index];
        for (const i of ids) corners[i] = move(corners[i]);
      }
    });
    const part = type === 'move' ? 'Cả sân' : type === 'court' ? `Ô ${index + 1}` : type === 'corner' ? 'Góc' : 'Cạnh';
    let label = `${part} · X ${shift[0]} m · Z ${shift[1]} m`;
    if (type === 'corner') {
      const points = administrationCorners(this.pending)[index];
      label = `Hai cạnh · ${edgeLength(points, (n+3)%4)} m và ${edgeLength(points, n)} m`;
    }
    this.feedback = { clientX:event.clientX, clientY:event.clientY,
      label:limited ? 'Đã chạm giới hạn của ô' : label };
    // Keep the latest pointer sample synchronously for pointerup. Paint at most once per frame.
    if (this.frame == null) this.frame = requestAnimationFrame(() => {
      this.frame = null;
      this.draw(this.feedback);
    });
  }

  cancelFrame() {
    if (this.frame != null) cancelAnimationFrame(this.frame);
    this.frame = null;
    this.feedback = null;
  }

  previewResize(index, field, value) {
    const ed = this.editor;
    this.pending = resizeAdministrationCell(ed.administrationLayout, index, field, value, Number(ed.find('snap').value));
    this.readout();
    this.draw();
  }

  finishResize() {
    if (this.pending) this.commit(this.pending, !!this.feedback);
  }
}
