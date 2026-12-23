import { TerrainModel, compareAxes, includes, measure, pointBounds, readTerrainData } from './terrain-model.js';
import { terrainTiles, getSitePads } from './terrain-mesh.js';
import { bakeHeightmap, imageAt, rasterSampler } from './terrain-raster.js';
import { TerrainPreviewTiles } from './terrain-preview.js';
import { clearTerrainPreview, publicImage, saveTerrainPreview } from './terrain-session.js';
import './terrain-editor.css';

const MODES = ['select', 'add', 'move', 'delete', 'raise', 'lower', 'flatten', 'smooth', 'measure'];
const isBrush = mode => ['raise', 'lower', 'flatten', 'smooth'].includes(mode);
const format = n => n == null ? '—' : n.toLocaleString('vi', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const jsonUrl = data => URL.createObjectURL(new Blob([JSON.stringify(data, null, 2) + '\n'], { type: 'application/json' }));

function download(url, filename) {
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
}

const template = `
  <header><h2>Chỉnh địa hình TNUT</h2><button data-action="close" type="button">Đóng · Esc</button></header>
  <div class="terrain-tools">
    <label>Công cụ <select data-control="mode">
      <option value="select">Kéo cao độ điểm</option><option value="add">Thêm điểm</option>
      <option value="move">Di chuyển điểm X/Z</option><option value="delete">Xóa điểm</option>
      <option value="raise">Brush nâng</option><option value="lower">Brush hạ</option>
      <option value="flatten">Brush làm phẳng</option><option value="smooth">Brush làm mượt</option>
      <option value="measure">Đo hai điểm</option>
    </select></label>
    <label>H (m) <input data-control="height" type="number" step="0.05" placeholder="Tự động"></label>
    <label>Bán kính (m) <input data-control="radius" type="number" min="2" max="50" value="8"></label>
    <label>Cường độ (m) <input data-control="strength" type="number" min="0.01" max="10" step="0.05" value="0.2"></label>
    <button data-action="undo" type="button">Undo</button><button data-action="redo" type="button">Redo</button>
  </div>
  <div class="terrain-map">
    <canvas aria-label="Bản đồ chỉnh cao độ, hướng trục Z tăng xuống dưới"></canvas>
    <aside>
      <label><input data-control="color" type="checkbox" checked> Màu cao độ</label>
      <label><input data-control="contour" type="checkbox" checked> Đồng mức 0,5 m</label>
      <label>Ảnh nền <input data-control="satellite" type="range" min="0" max="100" value="45"></label>
      <p data-output="range"></p>
    </aside>
  </div>
  <p data-output="pointer" class="terrain-pointer">Cuộn để thu phóng. Kéo chuột phải để dịch bản đồ.</p>
  <p data-output="measure" class="terrain-measure">Chọn “Đo hai điểm” để đo khoảng cách ngang và chênh cao.</p>
  <details><summary>Đối chiếu cao độ dọc trục đường</summary><div data-output="report"></div></details>
  <div class="terrain-tools">
    <button data-action="import-json" type="button">Nhập elevation.json</button>
    <button data-action="import-png" type="button">Nhập heightmap.png</button>
    <input data-control="json-file" type="file" accept=".json,application/json" hidden>
    <input data-control="png-file" type="file" accept=".png,image/png" hidden>
    <button data-action="export-json" type="button">Xuất elevation.json</button>
    <button data-action="export-png" type="button">Xuất heightmap.png</button>
    <a data-output="companion" download="elevation.json" hidden>Tải JSON đi kèm PNG</a>
    <button data-action="reset" type="button" hidden>Dùng dữ liệu dự án</button>
    <button data-action="apply" type="button" class="terrain-apply">Áp dụng vào khuôn viên</button>
  </div>
  <p data-output="status" role="status"></p>
`;

export class TerrainEditor {
  constructor(game, map, settings, source) {
    this.game = game;
    this.map = map;
    this.settings = settings;
    this.source = source;
    this.model = new TerrainModel(source.model.serialize(), source.model.legacy, source.model.raster);
    this.imageSource = source.imageSource;
    this.bounds = map.bounds;
    this.focus = pointBounds(map.campusBoundary.points, 16);
    this.center = { x: (this.bounds.maxX + this.bounds.minX) / 2, z: (this.bounds.maxZ + this.bounds.minZ) / 2 };
    this.zoom = 1;
    this.history = [];
    this.future = [];
    this.measurements = [];
    this.dialog = document.createElement('dialog');
    this.dialog.className = 'terrain-editor';
    this.dialog.setAttribute('aria-label', 'Chỉnh địa hình TNUT');
    this.dialog.innerHTML = template;
    document.body.appendChild(this.dialog);
    this.canvas = this.dialog.querySelector('canvas');
    this.ctx = this.canvas.getContext('2d');
    this.tiles = new TerrainPreviewTiles(this.model, terrainTiles(this.bounds, this.focus));
    this.configure();
    this.bind();
    this.status(source.warning || (this.model.active ?
      'Cao độ H tính theo mực nước biển. Nền, sân và đường được tính riêng trên mặt địa hình tự nhiên.' :
      'Chưa có điểm đo thật. Mặt nền hiện tại là mô hình tham chiếu; nhập dữ liệu trước khi đối chiếu thực địa.'));
    this.out('report').textContent = '';
    this.report();
    this.loadSatellite();
  }

  control(name) { return this.dialog.querySelector(`[data-control="${name}"]`); }
  out(name) { return this.dialog.querySelector(`[data-output="${name}"]`); }
  status(text) { this.out('status').textContent = text; }
  get mode() { return this.control('mode').value; }

  configure() {
    this.pads = getSitePads(this.model, this.map, this.game.world, this.settings);
    this.model.configure(this.pads, this.map.roads, this.settings);
  }

  open() {
    if (this.dialog.open) return;
    if (document.pointerLockElement) document.exitPointerLock();
    this.game.clearInputs();
    this.dialog.showModal();
    this.control('mode').focus();
    this.drawSoon();
  }

  close() {
    this.dialog.close();
    this.game.clearInputs();
  }

  bind() {
    const action = {
      close: () => this.close(),
      undo: () => this.undo(),
      redo: () => this.redo(),
      'import-json': () => this.control('json-file').click(),
      'import-png': () => this.control('png-file').click(),
      'export-json': () => this.exportJSON(),
      'export-png': () => this.exportPNG(),
      apply: () => this.apply(),
      reset: () => { clearTerrainPreview(); location.reload(); }
    };
    for (const button of this.dialog.querySelectorAll('[data-action]')) {
      button.onclick = action[button.dataset.action];
      if (button.dataset.action === 'reset') button.hidden = !this.source.preview;
    }
    this.dialog.onkeydown = e => {
      e.stopPropagation();
      if ((e.ctrlKey || e.metaKey) && !e.target.matches('input, select')) {
        if (e.code === 'KeyZ') { e.preventDefault(); if (e.shiftKey) this.redo(); else this.undo(); }
        if (e.code === 'KeyY') { e.preventDefault(); this.redo(); }
      }
    };
    this.dialog.onkeyup = e => e.stopPropagation();
    this.dialog.onclose = () => this.game.clearInputs();
    this.dialog.oninput = () => this.drawSoon();
    this.control('json-file').onchange = e => this.importJSON(e.target);
    this.control('png-file').onchange = e => this.importPNG(e.target);
    this.control('mode').onchange = e => {
      if (!MODES.includes(e.target.value)) e.target.value = 'select';
      if (e.target.value !== 'measure') this.measurements = [];
      this.selected = null;
      this.drawSoon();
    };
    this.control('height').onchange = () => {
      const value = this.control('height').valueAsNumber;
      if (this.selected && this.mode === 'select' && Number.isFinite(value)) {
        const p = this.model.data.points[this.selected.index];
        if (!p || p.h === value) return;
        this.remember();
        this.setPoint(this.selected.index, { ...p, h: value });
      }
    };
    this.canvas.oncontextmenu = e => e.preventDefault();
    this.canvas.onpointerdown = e => this.startPointer(e);
    this.canvas.onpointermove = e => this.movePointer(e);
    this.canvas.onpointerup = e => this.endPointer(e);
    this.canvas.onpointercancel = e => this.endPointer(e);
    this.canvas.onpointerleave = () => { if (!this.drag) { this.hover = null; this.drawSoon(); } };
    this.canvas.addEventListener('wheel', e => this.wheel(e), { passive: false });
    this.observer = new ResizeObserver(() => this.drawSoon());
    this.observer.observe(this.canvas);
  }

  snapshot() {
    return { data: structuredClone(this.model.serialize()), raster: this.model.raster, imageSource: this.imageSource };
  }

  remember(dirty = null) {
    this.history.push({ snapshot: this.snapshot(), dirty });
    if (this.history.length > 25) this.history.shift();
    this.future.length = 0;
    return this.history.at(-1);
  }

  restore({ snapshot, dirty }) {
    this.model.replace(snapshot.data, snapshot.raster);
    this.imageSource = snapshot.imageSource;
    this.selected = null;
    this.configure();
    this.changed(dirty);
  }

  undo() {
    const entry = this.history.pop();
    if (!entry) return;
    this.future.push({ snapshot: this.snapshot(), dirty: entry.dirty });
    this.restore(entry);
  }

  redo() {
    const entry = this.future.pop();
    if (!entry) return;
    this.history.push({ snapshot: this.snapshot(), dirty: entry.dirty });
    this.restore(entry);
  }

  changed(bounds) {
    this.tiles.invalidate(bounds);
    this.dirty = this.dirty === null || !bounds ? null : this.dirty ?
      pointBounds([this.dirty, bounds].flatMap(b => [{ x: b.minX, z: b.minZ }, { x: b.maxX, z: b.maxZ }])) : bounds;
    const link = this.out('companion');
    if (link.href) URL.revokeObjectURL(link.href);
    link.removeAttribute('href');
    link.hidden = true;
    this.report();
    this.drawSoon();
  }

  setPoint(index, point) {
    const points = [...this.model.data.points];
    const previous = points[index];
    if (point && points.some((p, i) => i !== index && p.x === point.x && p.z === point.z)) {
      this.status('Vị trí này đã có điểm đo.');
      return;
    }
    const wasEmpty = !points.length;
    if (!point) points.splice(index, 1);
    else points[index] = point;
    if (wasEmpty && point && this.model.data.datum == null && !this.model.raster) {
      this.model.datum = point.h;
      this.model.data.datum = point.h;
      this.configure();
    }
    this.model.setPoints(points);
    const dirty = wasEmpty || !points.length ? null :
      pointBounds([previous, point, this.drag?.original].filter(Boolean), this.model.data.influenceRadius);
    const entry = this.history.at(-1);
    if (entry) entry.dirty = dirty;
    this.changed(dirty);
  }

  view() {
    const { width, height } = this.canvas.getBoundingClientRect();
    const scale = Math.min(width / (this.bounds.maxX - this.bounds.minX),
      height / (this.bounds.maxZ - this.bounds.minZ)) * this.zoom;
    return {
      width, height, scale,
      x: width / 2 - this.center.x * scale, z: height / 2 - this.center.z * scale
    };
  }

  position(event) {
    const view = this.view();
    const bounds = this.canvas.getBoundingClientRect();
    return { x: (event.clientX - bounds.left - view.x) / view.scale, z: (event.clientY - bounds.top - view.z) / view.scale };
  }

  closest(p, scale) {
    let index = -1, min = 12 / scale;
    this.model.data.points.forEach((point, i) => {
      const distance = Math.hypot(point.x - p.x, point.z - p.z);
      if (distance <= min) { index = i; min = distance; }
    });
    return index;
  }

  startPointer(e) {
    if (e.button !== 0 && e.button !== 2) return;
    const p = this.position(e);
    this.hover = p;
    if (e.button === 0 && !includes(this.bounds, p.x, p.z)) return;
    const index = this.closest(p, this.view().scale);
    if (e.button === 2) {
      this.drag = { pan: true, x: e.clientX, y: e.clientY };
    } else if (this.mode === 'measure') {
      if (this.measurements.length === 2) this.measurements = [];
      this.measurements.push(p);
    } else if (this.mode === 'add') {
      this.remember();
      const h = this.control('height').valueAsNumber;
      this.setPoint(this.model.data.points.length, {
        x: Number(p.x.toFixed(2)), z: Number(p.z.toFixed(2)), h: Number.isFinite(h) ? h : this.model.natural(p.x, p.z)
      });
    } else if (this.mode === 'delete' && index >= 0) {
      this.remember();
      this.setPoint(index, null);
      this.selected = null;
    } else if (isBrush(this.mode)) {
      const flatten = this.control('height').valueAsNumber;
      this.drag = { brush: true, flatten: Number.isFinite(flatten) ? flatten : this.model.natural(p.x, p.z), entry: this.remember() };
      this.paint(p);
    } else if (index >= 0 && (this.mode === 'select' || this.mode === 'move')) {
      const original = this.model.data.points[index];
      this.selected = { index };
      this.control('height').value = String(Number(original.h.toFixed(2)));
      this.drag = { index, original, y: e.clientY, entry: null };
    } else {
      this.selected = null;
    }
    if (this.drag) this.canvas.setPointerCapture(e.pointerId);
    this.drawSoon();
  }

  movePointer(e) {
    const p = this.position(e);
    this.hover = p;
    if (this.drag?.pan) {
      const { scale } = this.view();
      this.center.x -= (e.clientX - this.drag.x) / scale;
      this.center.z -= (e.clientY - this.drag.y) / scale;
      Object.assign(this.drag, { x: e.clientX, y: e.clientY });
    } else if (this.drag?.brush && includes(this.bounds, p.x, p.z)) {
      this.paint(p);
    } else if (this.drag && !this.drag.brush && (this.mode !== 'move' || includes(this.bounds, p.x, p.z))) {
      const { index, original, y } = this.drag;
      const point = this.mode === 'move' ? { ...original, x: Number(p.x.toFixed(2)), z: Number(p.z.toFixed(2)) } :
        { ...original, h: Number((original.h + (y - e.clientY) * 0.05).toFixed(2)) };
      if (!this.drag.entry) this.drag.entry = this.remember();
      this.setPoint(index, point);
      this.control('height').value = String(Number(point.h.toFixed(2)));
    }
    this.drawSoon();
  }

  paint(p) {
    const radius = Math.min(50, Math.max(2, this.control('radius').valueAsNumber || 8));
    const strength = Math.min(10, Math.max(0.01, this.control('strength').valueAsNumber || 0.2));
    const last = this.drag.last;
    const bounds = [];
    if (last) {
      const distance = Math.hypot(p.x - last.x, p.z - last.z);
      const spacing = Math.max(1, radius / 4);
      if (distance < spacing) return;
      const count = Math.ceil(distance / spacing);
      for (let i = 1; i <= count; i++) {
        bounds.push(this.model.paint(last.x + (p.x - last.x) * i / count, last.z + (p.z - last.z) * i / count,
          this.mode, radius, strength, this.drag.flatten));
      }
    } else {
      bounds.push(this.model.paint(p.x, p.z, this.mode, radius, strength, this.drag.flatten));
    }
    this.drag.last = p;
    const combined = boxes => pointBounds(boxes.flatMap(b => [{ x: b.minX, z: b.minZ }, { x: b.maxX, z: b.maxZ }]));
    const dirty = combined(bounds);
    const entry = this.drag.entry;
    entry.dirty = entry.dirty ? combined([entry.dirty, dirty]) : dirty;
    this.changed(dirty);
  }

  endPointer(e) {
    if (this.canvas.hasPointerCapture(e.pointerId)) this.canvas.releasePointerCapture(e.pointerId);
    this.drag = null;
  }

  wheel(e) {
    e.preventDefault();
    const before = this.position(e);
    this.zoom = Math.max(0.75, Math.min(20, this.zoom * Math.exp(-e.deltaY * 0.0015)));
    const after = this.position(e);
    this.center.x += before.x - after.x;
    this.center.z += before.z - after.z;
    this.drawSoon();
  }

  async loadSatellite() {
    try {
      this.satellite = await imageAt(publicImage('satellite.png'));
      this.drawSoon();
    } catch {
      this.control('satellite').disabled = true;
      this.control('satellite').parentElement.title = 'Thêm public/satellite.png để bật ảnh nền.';
    }
  }

  async importJSON(input) {
    const file = input.files[0];
    if (!file) return;
    try {
      const data = readTerrainData(JSON.parse(await file.text()));
      let raster = null;
      if (data.heightmap) {
        try {
          raster = rasterSampler(await imageAt(publicImage('heightmap.png')), data.heightmap);
        } catch {
          this.status('Đã đọc JSON. Hãy nhập PNG đi kèm để dùng lớp cao độ nền.');
        }
      }
      this.remember();
      this.model.replace(data, raster);
      this.imageSource = null;
      this.selected = null;
      this.configure();
      this.changed();
      if (!data.heightmap || raster) this.status(`Đã nhập ${data.points.length} điểm cao độ.`);
    } catch (error) { this.status(error.message); }
    finally { input.value = ''; }
  }

  async importPNG(input) {
    const file = input.files[0];
    if (!file) return;
    try {
      if (!this.model.data.heightmap) throw new Error('Nhập JSON có bounds, minH và maxH của PNG trước.');
      const imageSource = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result);
        reader.onerror = reject;
        reader.readAsDataURL(file);
      });
      const raster = rasterSampler(await imageAt(imageSource), this.model.data.heightmap);
      this.remember();
      this.imageSource = imageSource;
      this.model.replace(this.model.serialize(), raster);
      this.configure();
      this.changed();
      this.status('Đã nhập PNG. Các điểm đo được ưu tiên khi nội suy.');
    } catch (error) { this.status(error.message || 'Không đọc được PNG.'); }
    finally { input.value = ''; }
  }

  exportJSON() {
    const url = jsonUrl(this.model.serialize());
    download(url, 'elevation.json');
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  exportPNG() {
    const { canvas, metadata } = bakeHeightmap(this.model, this.bounds);
    canvas.toBlob(blob => {
      if (!blob) { this.status('Không tạo được PNG.'); return; }
      const url = URL.createObjectURL(blob);
      download(url, 'heightmap.png');
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      const link = this.out('companion');
      if (link.href) URL.revokeObjectURL(link.href);
      link.href = jsonUrl({ ...this.model.serialize(), brush: [], heightmap: metadata });
      link.hidden = false;
      this.status('Đã tạo PNG. Tải JSON đi kèm để lưu hệ tọa độ và dải cao độ của ảnh.');
    }, 'image/png');
  }

  apply() {
    if (!this.model.active) {
      this.status('Thêm điểm, chỉnh brush hoặc nhập PNG trước khi áp dụng.');
      return;
    }
    try {
      saveTerrainPreview(this.model.serialize(), this.imageSource);
    } catch {
      this.status('Trình duyệt không lưu được bản nháp trong phiên. Hãy xuất JSON và PNG.');
      return;
    }
    const model = new TerrainModel(this.model.serialize(), this.model.legacy, this.model.raster);
    this.game.applyTerrain(model, this.dirty);
    this.dirty = undefined;
    this.source.preview = true;
    this.dialog.querySelector('[data-action="reset"]').hidden = false;
    this.status('Đã áp dụng địa hình vào khuôn viên và lưu bản nháp trong phiên này.');
  }

  report() {
    const report = this.out('report');
    report.replaceChildren();
    const axes = compareAxes(this.model);
    if (!axes.length) {
      report.textContent = 'Chưa có mẫu trục đo có tọa độ. Trục ví dụ 340,6 m chênh +4,10 m, dốc trung bình +1,20%.';
      return;
    }
    for (const axis of axes) {
      const title = document.createElement('h3');
      title.textContent = axis.name || axis.id || 'Trục đo';
      const table = document.createElement('table');
      const header = table.createTHead().insertRow();
      for (const name of ['Lý trình (m)', 'Thực đo (m)', 'Mô hình (m)', 'Lệch (m)']) {
        const th = document.createElement('th');
        th.textContent = name;
        header.append(th);
      }
      const body = table.createTBody();
      for (const row of axis.rows) {
        const tr = body.insertRow();
        for (const field of ['distance', 'measured', 'modelH', 'difference']) tr.insertCell().textContent = format(row[field]);
      }
      report.append(title, table);
    }
  }

  drawSoon() {
    if (!this.dialog.open || this.frame) return;
    this.frame = requestAnimationFrame(() => { this.frame = null; this.draw(); });
  }

  draw() {
    const view = this.view();
    const { width, height, scale } = view;
    if (!width || !height) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = Math.round(width * dpr), h = Math.round(height * dpr);
    if (this.canvas.width !== w || this.canvas.height !== h) { this.canvas.width = w; this.canvas.height = h; }
    const ctx = this.ctx;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = '#142329';
    ctx.fillRect(0, 0, width, height);
    ctx.translate(view.x, view.z);
    ctx.scale(scale, scale);
    const tiles = this.tiles.tiles;
    for (const tile of tiles) if (tile.dirty) this.tiles.build(tile);
    const low = Math.min(...tiles.map(t => t.low)), high = Math.max(...tiles.map(t => t.high));
    const color = this.control('color').checked;
    if (color) {
      ctx.imageSmoothingEnabled = true;
      for (const tile of tiles) ctx.drawImage(this.tiles.colors(tile, low, high), tile.minX, tile.minZ,
        tile.maxX - tile.minX, tile.maxZ - tile.minZ);
    }
    if (this.satellite) {
      const b = this.model.data.satelliteBounds ?? this.bounds;
      ctx.globalAlpha = this.control('satellite').valueAsNumber / 100;
      ctx.drawImage(this.satellite, b.minX, b.minZ, b.maxX - b.minX, b.maxZ - b.minZ);
      ctx.globalAlpha = 1;
    }
    if (this.control('contour').checked) {
      for (const major of [false, true]) {
        ctx.beginPath();
        for (const tile of tiles) for (const [x, z, xx, zz, bold] of tile.contour) {
          if (bold !== major) continue;
          ctx.moveTo(x, z);
          ctx.lineTo(xx, zz);
        }
        ctx.strokeStyle = major ? '#182730c9' : '#18273075';
        ctx.lineWidth = (major ? 1.15 : 0.7) / scale;
        ctx.stroke();
      }
    }
    const line = (points, close = false) => {
      points.forEach(({ x, z }, i) => i ? ctx.lineTo(x, z) : ctx.moveTo(x, z));
      if (close) ctx.closePath();
    };
    ctx.beginPath();
    for (const road of this.map.roads) line(road.points);
    ctx.strokeStyle = '#f5dfb5a6';
    ctx.lineWidth = 1 / scale;
    ctx.stroke();
    ctx.beginPath();
    for (const pad of this.pads) line(pad.points, true);
    ctx.strokeStyle = '#f7fbffe0';
    ctx.stroke();
    this.drawPoints(ctx, scale, line);
    this.out('range').textContent = `${format(low)} m (xanh) → ${format(high)} m (đỏ)`;
    this.updateReadout();
  }

  drawPoints(ctx, scale, line) {
    const marker = (p, color) => {
      ctx.beginPath();
      ctx.arc(p.x, p.z, 4.5 / scale, 0, 2 * Math.PI);
      ctx.fillStyle = color;
      ctx.fill();
      ctx.strokeStyle = '#152228';
      ctx.stroke();
    };
    ctx.font = `bold ${11 / scale}px system-ui`;
    this.model.data.points.forEach((p, i) => {
      marker(p, i === this.selected?.index ? '#fbd46e' : '#e9fbff');
      ctx.lineWidth = 2.5 / scale;
      ctx.strokeText(format(p.h), p.x + 7 / scale, p.z - 4 / scale);
      ctx.fillText(format(p.h), p.x + 7 / scale, p.z - 4 / scale);
    });
    ctx.lineWidth = 1.5 / scale;
    if (this.measurements.length) {
      ctx.beginPath();
      line(this.measurements);
      ctx.strokeStyle = '#fbd46e';
      ctx.stroke();
      this.measurements.forEach(p => marker(p, '#fbd46e'));
    }
    if (this.hover && isBrush(this.mode)) {
      ctx.beginPath();
      ctx.arc(this.hover.x, this.hover.z, Math.min(50, Math.max(2, this.control('radius').valueAsNumber || 8)), 0, 2 * Math.PI);
      ctx.strokeStyle = '#fbd46e';
      ctx.stroke();
    }
  }

  updateReadout() {
    const sample = p => ({ ...p, h: this.model.height(p.x, p.z) + this.model.datum });
    if (this.hover) {
      const { x, z, h } = sample(this.hover);
      const dx = this.model.height(x + 0.5, z) - this.model.height(x - 0.5, z);
      const dz = this.model.height(x, z + 0.5) - this.model.height(x, z - 0.5);
      this.out('pointer').textContent = `X ${format(x)} m · Z ${format(z)} m · H ${format(h)} m · Dốc ${format(Math.hypot(dx, dz) * 100)}%`;
    } else this.out('pointer').textContent = 'Cuộn để thu phóng. Kéo chuột phải để dịch bản đồ.';
    if (this.measurements.length === 2) {
      const { distance, rise, grade } = measure(...this.measurements.map(sample));
      this.out('measure').textContent = `Ngang ${format(distance)} m · Chênh cao ${format(rise)} m · Dốc ${format(grade)}%`;
    } else {
      this.out('measure').textContent = this.measurements.length ? 'Chọn điểm thứ hai.' :
        'Chọn “Đo hai điểm” để đo khoảng cách ngang và chênh cao.';
    }
  }
}
