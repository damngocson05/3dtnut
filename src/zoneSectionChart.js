import { MAX_SECTION_POINTS, MAX_ZONE_LIFT, SECTION_POINT_GAP, sectionOffsetAt } from './terrainZones.js';

const left = 27, right = 253, top = 22, bottom = 136;
const meters = n => n.toLocaleString('vi-VN',{ maximumFractionDigits:2 });
const clamp = (n,min,max) => Math.min(max,Math.max(min,n));
const lift = n => clamp(Number.isFinite(n) ? n : 0,-MAX_ZONE_LIFT,MAX_ZONE_LIFT);
const svgNS = 'http://www.w3.org/2000/svg';
const maxZoom = 8;

export class ZoneSectionChart {
  constructor(root, initial, onEdit, onRotate, actions) {
    root.innerHTML = `
      <button type="button" class="section-enlarge" aria-haspopup="dialog" aria-expanded="false" disabled>Phóng to biểu đồ</button>
      <div class="section-chart-layout">
      <div class="section-plot">
      <div class="section-zoom-tools" hidden>
        <button type="button" data-chart-out aria-label="Thu nhỏ đoạn biểu đồ">−</button>
        <output data-chart-scale>1×</output>
        <button type="button" data-chart-in aria-label="Phóng to đoạn biểu đồ">+</button>
        <button type="button" data-chart-fit>Toàn mặt cắt</button>
        <input type="range" data-chart-pan aria-label="Di chuyển dọc mặt cắt" min="0" max="1" step="any" value="0" disabled>
      </div>
      <svg viewBox="0 0 280 164" role="img" aria-label="Biểu đồ mặt cắt giữa A và B">
        <path class="section-grid" d="M27 22H253 M27 60H253 M27 98H253 M27 136H253 M27 22V136 M253 22V136"/>
        <path class="section-fill"/>
        <polyline class="section-current"/>
        <polyline class="section-preview"/>
        <g data-handles></g>
        <text data-chart-start class="section-a" x="27" y="154">A</text>
        <text data-chart-end class="section-b" x="253" y="154">B</text>
        <text data-width x="140" y="154"></text>
      </svg>
      <div class="section-caption"><span>– – Cao độ hiện tại</span><output data-chart-grade></output></div>
      </div>
      <div class="section-controls">
      <div class="fields">
        <label>Nâng/hạ A (m)<input type="number" data-ui="sectionA" min="-${MAX_ZONE_LIFT}" max="${MAX_ZONE_LIFT}" step="0.01"></label>
        <label>Nâng/hạ B (m)<input type="number" data-ui="sectionB" min="-${MAX_ZONE_LIFT}" max="${MAX_ZONE_LIFT}" step="0.01"></label>
      </div>
      <div class="actions section-tools">
        <button type="button" data-add>+ Thêm điểm</button>
        <button type="button" data-turn="-15" aria-label="Xoay mặt cắt trái 15 độ">↶ 15°</button>
        <button type="button" data-turn="15" aria-label="Xoay mặt cắt phải 15 độ">↷ 15°</button>
      </div>
      <div data-point-editor hidden>
        <div class="actions section-selection">
          <select aria-label="Chọn điểm giữa"></select>
          <button type="button" data-remove>Xóa điểm</button>
        </div>
        <div class="fields">
          <label>Cách A (m)<input type="number" data-position min="0" step="any"></label>
          <label>Nâng/hạ (m)<input type="number" data-lift min="-${MAX_ZONE_LIFT}" max="${MAX_ZONE_LIFT}" step="0.01"></label>
        </div>
      </div>
      </div>
      </div>
      <dialog class="section-chart-dialog" aria-label="Mặt cắt 2D">
        <div class="section-dialog-bar"><strong>Mặt cắt 2D</strong><button type="button" data-chart-close autofocus>Về biểu đồ nhỏ</button></div>
      </dialog>`;
    this.root = root;
    this.layout = root.querySelector('.section-chart-layout');
    this.dialog = root.querySelector('dialog');
    this.openButton = root.querySelector('.section-enlarge');
    this.actions = actions;
    this.actionsAnchor = actions.nextElementSibling;
    this.zoomTools = root.querySelector('.section-zoom-tools');
    this.zoomIn = root.querySelector('[data-chart-in]');
    this.zoomOut = root.querySelector('[data-chart-out]');
    this.zoomFit = root.querySelector('[data-chart-fit]');
    this.zoomScale = root.querySelector('[data-chart-scale]');
    this.pan = root.querySelector('[data-chart-pan]');
    this.zoom = 1;
    this.startAt = 0;
    this.openButton.onclick = () => this.expand();
    root.querySelector('[data-chart-close]').onclick = () => this.collapse();
    this.dialog.oncancel = e => { e.preventDefault(); this.collapse(); };
    this.zoomIn.onclick = () => this.setZoom(this.zoom*2);
    this.zoomOut.onclick = () => this.setZoom(this.zoom/2);
    this.zoomFit.onclick = () => this.setZoom(1);
    this.pan.oninput = () => {
      this.startAt = this.pan.valueAsNumber;
      this.render();
    };
    this.onEdit = onEdit;
    this.points = structuredClone(initial.points ?? []);
    this.selected = 0;
    const svg = this.svg = root.querySelector('svg');
    this.current = svg.querySelector('.section-current');
    this.preview = svg.querySelector('.section-preview');
    this.fill = svg.querySelector('.section-fill');
    this.handleLayer = svg.querySelector('[data-handles]');
    this.handles = [];
    this.width = svg.querySelector('[data-width]');
    this.startLabel = svg.querySelector('[data-chart-start]');
    this.endLabel = svg.querySelector('[data-chart-end]');
    this.grade = root.querySelector('[data-chart-grade]');
    this.a = root.querySelector('[data-ui=sectionA]');
    this.b = root.querySelector('[data-ui=sectionB]');
    this.a.value = initial.a;
    this.b.value = initial.b;
    this.a.oninput = this.b.oninput = onEdit;
    this.add = root.querySelector('[data-add]');
    this.pointEditor = root.querySelector('[data-point-editor]');
    this.select = this.pointEditor.querySelector('select');
    this.position = this.pointEditor.querySelector('[data-position]');
    this.lift = this.pointEditor.querySelector('[data-lift]');
    for (const button of root.querySelectorAll('[data-turn]')) button.onclick = () => onRotate(Number(button.dataset.turn));
    this.add.onclick = () => {
      const end = Math.min(1,this.startAt+1/this.zoom);
      const visible = this.points.map(p => p.t).filter(t => t>this.startAt && t<end);
      const divisions = [this.startAt,...visible,end];
      let widest = 0, middle;
      for (let i=1; i<divisions.length; i++) {
        const gap = divisions[i]-divisions[i-1];
        if (gap > widest) { widest = gap; middle = divisions[i-1]+gap/2; }
      }
      if (this.addPoint(middle)) this.onEdit();
    };
    this.select.onchange = () => {
      this.selected = Number(this.select.value);
      this.onEdit();
    };
    root.querySelector('[data-remove]').onclick = () => {
      this.points.splice(this.selected,1);
      this.selected = Math.max(0,Math.min(this.selected,this.points.length-1));
      this.onEdit();
    };
    this.position.onchange = () => {
      const value = this.position.valueAsNumber;
      if (this.samples && Number.isFinite(value)) {
        const previous = this.points[this.selected-1]?.t ?? 0;
        const next = this.points[this.selected+1]?.t ?? 1;
        const point = this.points[this.selected];
        point.t = clamp(value/this.samples.width,
          Math.min(point.t,previous+SECTION_POINT_GAP),Math.max(point.t,next-SECTION_POINT_GAP));
      }
      this.onEdit();
    };
    this.lift.onchange = () => {
      const value = this.lift.valueAsNumber;
      if (Number.isFinite(value)) this.points[this.selected].delta = lift(Number(value.toFixed(2)));
      this.onEdit();
    };
    svg.onpointerdown = e => this.start(e);
    svg.onpointermove = e => {
      if (e.pointerId !== this.drag?.id) return;
      const { index,y,delta,units } = this.drag;
      this.setLift(index,Number(lift(delta+(y-e.clientY)*units).toFixed(2)));
    };
    svg.onpointerup = e => this.finish(e);
    svg.onpointercancel = svg.onlostpointercapture = e => this.finish(e,true);
  }

  get values() {
    const { points } = this;
    return { a:this.a.valueAsNumber, b:this.b.valueAsNumber, ...(points.length ? { points } : {}) };
  }

  get valid() {
    return [this.a,this.b].every(input => Number.isFinite(input.valueAsNumber) && input.validity.valid);
  }

  get expanded() { return this.dialog.open; }

  expand() {
    if (!this.samples || this.expanded) return;
    this.zoomTools.hidden = false;
    this.dialog.append(this.layout,this.actions);
    this.dialog.showModal();
    this.openButton.setAttribute('aria-expanded','true');
    this.render();
  }

  collapse(restoreFocus = true) {
    if (!this.expanded) return;
    if (this.drag) this.finish({ pointerId:this.drag.id },true);
    this.dialog.close();
    this.dialog.before(this.layout);
    this.actionsAnchor.before(this.actions);
    this.openButton.setAttribute('aria-expanded','false');
    this.zoomTools.hidden = true;
    this.zoom = 1;
    this.startAt = 0;
    if (restoreFocus) {
      this.render();
      this.openButton.focus({ preventScroll:true });
    }
  }

  setZoom(value) {
    if (this.drag) return;
    const span = 1/this.zoom;
    const selected = this.points[this.selected]?.t;
    const center = selected >= this.startAt && selected <= this.startAt+span ? selected : this.startAt+span/2;
    this.zoom = clamp(value,1,maxZoom);
    this.startAt = clamp(center-0.5/this.zoom,0,1-1/this.zoom);
    this.render();
  }

  addPoint(t) {
    if (!this.samples || this.points.length >= MAX_SECTION_POINTS || t <= SECTION_POINT_GAP || t >= 1-SECTION_POINT_GAP) return false;
    if (this.points.some(p => Math.abs(p.t-t) < SECTION_POINT_GAP)) return false;
    const after = this.points.findIndex(p => p.t > t);
    this.selected = after < 0 ? this.points.length : after;
    const delta = sectionOffsetAt({ ...this.values, a:lift(this.a.valueAsNumber), b:lift(this.b.valueAsNumber) },t);
    this.points.splice(this.selected,0,{ t,delta });
    return true;
  }

  start(e) {
    if (!e.isPrimary || e.button !== 0 || !this.samples || this.drag) return;
    const matrix = this.svg.getScreenCTM();
    const cursor = new DOMPoint(e.clientX,e.clientY).matrixTransform(matrix.inverse());
    const handle = e.target.closest('[data-point]');
    document.activeElement?.blur();
    let index, inserted = false;
    if (handle) {
      index = Number(handle.dataset.point);
      if (index > 0 && index <= this.points.length) this.selected = index-1;
    } else {
      if (cursor.x <= left || cursor.x >= right || cursor.y < top || cursor.y > bottom) return;
      inserted = this.addPoint(this.startAt+(cursor.x-left)/((right-left)*this.zoom));
      if (!inserted) return;
      index = this.selected+1;
    }
    e.preventDefault();
    const delta = index === 0 ? lift(this.a.valueAsNumber) :
      index === this.points.length+1 ? lift(this.b.valueAsNumber) : this.points[index-1].delta;
    const { min,max } = this.scale;
    this.drag = { id:e.pointerId, index, delta, inserted, y:e.clientY, units:(max-min)/((bottom-top)*matrix.d) };
    this.svg.setPointerCapture(e.pointerId);
    this.onEdit();
  }

  setLift(index,delta) {
    if (index === 0) this.a.value = delta;
    else if (index === this.points.length+1) this.b.value = delta;
    else this.points[index-1].delta = delta;
    this.onEdit();
  }

  finish(e,cancel = false) {
    if (e.pointerId !== this.drag?.id) return;
    const { index,delta,inserted } = this.drag;
    this.drag = null;
    if (cancel && inserted) {
      this.points.splice(index-1,1);
      this.selected = Math.max(0,Math.min(this.selected,this.points.length-1));
    } else if (cancel) {
      this.setLift(index,delta);
      return;
    }
    this.onEdit();
  }

  draw(samples,offsetAt) {
    this.samples = samples;
    this.offsetAt = offsetAt;
    this.render();
  }

  render() {
    const { samples,offsetAt } = this;
    this.openButton.disabled = !samples;
    this.svg.toggleAttribute('hidden',!samples);
    this.grade.parentElement.hidden = !samples;
    if (!samples) return;
    const { width, levels } = samples;
    const endAt = Math.min(1,this.startAt+1/this.zoom);
    const visible = t => t >= this.startAt && t <= endAt;
    const interpolate = (t,key) => {
      const at = t*(levels.length-1), index = Math.floor(at);
      const before = levels[index][key];
      const after = levels[index+1]?.[key] ?? before;
      return before+(after-before)*(at-index);
    };
    const heightAt = t => interpolate(t,'base')+offsetAt(t);
    const divisions = [0,...this.points.map(p => p.t),1];
    const positions = [this.startAt,...levels.map((_,i) => i/(levels.length-1)).filter(t => t>this.startAt && t<endAt),endAt];
    const draft = [...new Set([...positions,...divisions.filter(visible)])].sort((a,b) => a-b).map(t => [t,heightAt(t)]);
    const current = positions.map(t => [t,interpolate(t,'level')]);
    if (!this.drag) {
      const heights = [...current,...draft].map(([,h]) => h);
      const low = Math.min(...heights), high = Math.max(...heights);
      const pad = Math.max(0.2,(4/this.zoom-high+low)/2,(high-low)*0.12);
      this.scale = { min:low-pad, max:high+pad };
    }
    const { min,max } = this.scale;
    const x = t => left+(right-left)*(t-this.startAt)*this.zoom;
    const y = h => clamp(bottom-(bottom-top)*(h-min)/(max-min),top,bottom);
    const polyline = values => values.map(([t,h]) => `${x(t)},${y(h)}`).join(' ');
    this.current.setAttribute('points',polyline(current));
    const line = polyline(draft);
    this.preview.setAttribute('points',line);
    this.fill.setAttribute('d',`M${line} L${right},${bottom} H${left} Z`);
    if (divisions.length !== this.handles.length) {
      this.handles = divisions.map((_,i) => {
        const marker = document.createElementNS(svgNS,'g');
        marker.dataset.point = i;
        const endpoint = i === 0 || i === divisions.length-1;
        marker.classList.add(i === 0 ? 'section-a' : endpoint ? 'section-b' : 'section-middle');
        marker.innerHTML = `<circle r="${endpoint ? 15 : 12}" fill="transparent" stroke="none"/><circle r="${endpoint ? 7 : 5}"/>`;
        return marker;
      });
      this.handleLayer.replaceChildren(...this.handles);
    }
    this.handles.forEach((marker,i) => {
      const t = divisions[i];
      marker.toggleAttribute('hidden',!visible(t));
      marker.setAttribute('transform',`translate(${x(t)} ${y(heightAt(t))})`);
      marker.classList.toggle('selected',i === this.selected+1 && i <= this.points.length);
      marker.classList.toggle('dragging',i === this.drag?.index);
    });
    this.startLabel.textContent = this.startAt ? meters(this.startAt*width) + ' m' : 'A';
    this.startLabel.style.textAnchor = this.startAt ? 'start' : 'middle';
    this.endLabel.textContent = endAt < 1 ? meters(endAt*width) + ' m' : 'B';
    this.endLabel.style.textAnchor = endAt < 1 ? 'end' : 'middle';
    this.width.textContent = meters(width/this.zoom) + ' m';
    const grade = 100*(heightAt(1)-heightAt(0))/width;
    this.grade.textContent = (this.points.length ? 'Dốc đầu–cuối ' : 'Dốc A→B ') + (grade > 0 ? '+' : '') + meters(grade) + '%';
    this.add.disabled = this.points.length >= MAX_SECTION_POINTS;
    this.zoomScale.textContent = this.zoom + '×';
    this.zoomIn.disabled = this.zoom >= maxZoom;
    this.zoomOut.disabled = this.zoomFit.disabled = this.pan.disabled = this.zoom === 1;
    this.pan.max = 1-1/this.zoom;
    this.pan.value = this.startAt;
    this.pan.setAttribute('aria-valuetext',`${meters(this.startAt*width)}–${meters(endAt*width)} m`);
    this.pointEditor.hidden = this.points.length === 0;
    if (!this.points.length) return;
    // Keep the selector and numeric fields mounted while an elevation is dragged.
    while (this.select.options.length > this.points.length) this.select.remove(this.select.options.length-1);
    this.points.forEach((point,i) => {
      this.select.options[i] ??= new Option('',i);
      this.select.options[i].text = `Điểm ${i+1} · ${meters(point.t*width)} m`;
    });
    this.select.value = this.selected;
    const point = this.points[this.selected];
    this.position.value = Number((point.t*width).toFixed(4));
    this.position.max = width;
    this.lift.value = Number(point.delta.toFixed(2));
  }
}
