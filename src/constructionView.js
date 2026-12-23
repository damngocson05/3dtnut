import * as THREE from 'three';
import { positionPart } from './constructionModels.js';
import { drawnAxis, spanBetween } from './construction.js';

// The editing camera never changes the visitor's location or heading.
export class ConstructionView {
  constructor(editor, surface) {
    this.editor = editor;
    this.game = editor.game;
    this.surface = surface;
    this.camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 1800);
    this.center = new THREE.Vector3();
    this.span = 95;
    this.angle = 0;
    this.tilt = false;
    this.ray = new THREE.Raycaster();
    this.frame = new THREE.Box3Helper(new THREE.Box3(), 0x6fffea);
    this.frame.material.depthTest = false;
    this.frame.material.transparent = true;
    this.frame.renderOrder = 999;
    this.frame.visible = false;
    this.frame.userData.collision = false;
    this.pivot = new THREE.Group();
    this.pivot.userData.collision = false;
    this.pivot.add(this.frame);
    this.game.scene.add(this.pivot);
    surface.oncontextmenu = e => e.preventDefault();
    surface.onpointerdown = e => this.down(e);
    surface.onpointermove = e => this.move(e);
    surface.onpointerup = e => this.up(e);
    surface.onpointercancel = () => editor.cancel();
    surface.onlostpointercapture = () => { if (this.drag) editor.cancel(); };
    surface.onwheel = e => {
      e.preventDefault();
      if (this.drag) return;
      if (e.shiftKey && editor.current) editor.rotate(Math.sign(e.deltaY) * 5);
      else this.zoom(Math.exp(Math.sign(e.deltaY) * 0.16), e);
    };
  }

  open() {
    const { world, scene, vehicle, sunLight } = this.game;
    this.hidden = [];
    scene.traverseVisible(node => {
      if (node.isSprite || node === vehicle.mesh) { this.hidden.push(node); node.visible = false; }
    });
    this.fog = scene.fog;
    scene.fog = null;
    this.intensity = sunLight.shadow.intensity;
    sunLight.shadow.intensity = 0;
    const roads = new Set(this.editor.mapData.roads.map(r => r.id));
    this.ground = [...world.legacyTerrain, ...world.terrainSurfaces, this.game.surveyTerrain?.chunks.group,
      ...scene.children.filter(child => child.isMesh && roads.has(child.name))].filter(node => node?.visible);
    scene.updateMatrixWorld(true);
    if (!this.visited) this.focus(vehicle.position, 110);
    this.visited = true;
    this.project();
  }

  close() {
    for (const node of this.hidden) node.visible = true;
    this.game.scene.fog = this.fog;
    this.game.sunLight.shadow.intensity = this.intensity;
    this.frame.visible = false;
  }

  project() {
    const { width, height } = this.game;
    const offset = this.surface.getBoundingClientRect().left;
    const units = this.span / height;
    const pitch = this.tilt ? Math.PI / 3.7 : Math.PI / 2;
    const c = this.camera;
    c.left = -(width + offset)*units/2;
    c.right = (width - offset)*units/2;
    c.top = this.span/2;
    c.bottom = -c.top;
    c.up.set(-Math.sin(this.angle), 0, -Math.cos(this.angle));
    c.position.set(Math.sin(this.angle)*Math.cos(pitch), Math.sin(pitch), Math.cos(this.angle)*Math.cos(pitch))
      .multiplyScalar(800).add(this.center);
    c.lookAt(this.center);
    c.updateProjectionMatrix();
    c.updateMatrixWorld();
    this.editor.find('scale').textContent = this.span.toFixed(1) + ' m';
    this.editor.find('view').textContent = this.tilt ? 'Nhìn từ trên' : 'Góc nghiêng';
    this.highlight();
    this.editor.zoneEditor?.draw();
    this.editor.roadEditor?.draw();
    this.editor.terraceEditor?.draw();
  }

  focus(point, span) {
    this.center.set(point.x, point.y || 0, point.z);
    this.span = THREE.MathUtils.clamp(span, 5, this.maxSpan);
    this.project();
  }

  get maxSpan() {
    const tool = this.editor.terraceEditor;
    return tool?.active ? Math.max(1050, tool.fitSpan ?? 0) : 1050;
  }

  zoom(factor, event) {
    const before = event && this.plane(event);
    this.span = THREE.MathUtils.clamp(this.span * factor, 5, this.maxSpan);
    this.project();
    if (event) {
      this.center.add(before.sub(this.plane(event)));
      this.project();
      this.move(event);
    }
  }

  setRay(e) {
    const { width, height } = this.game;
    this.ray.setFromCamera({ x: e.clientX/width*2-1, y: 1-e.clientY/height*2 }, this.camera);
    return this.ray;
  }

  plane(e, y = this.center.y) {
    const ray = this.setRay(e).ray;
    return ray.at((y-ray.origin.y)/ray.direction.y, new THREE.Vector3());
  }

  hit(e) {
    const first = this.setRay(e).intersectObjects([...this.editor.nodes.values()], true)[0];
    let node = first?.object;
    while (node && !node.userData.partId) node = node.parent;
    return node?.userData.partId;
  }

  floors(skip) {
    return this.ground.concat(this.editor.terrain?.accessStairs ?? [],
      [...this.editor.nodes.values()].filter(g => g.userData.floor && g.userData.partId !== skip));
  }

  groundAt(x, z, skip) {
    this.ray.set(new THREE.Vector3(x, 400, z), new THREE.Vector3(0,-1,0));
    return this.ray.intersectObjects(this.floors(skip), true)[0]?.point.y;
  }

  highlight() {
    const node = this.editor.activeNode;
    this.frame.visible = !!node && node.visible;
    if (this.frame.visible) {
      // Measure the local geometry once. Follow its orientation, including while dragging.
      if (this.measured !== node) {
        this.measured = node;
        this.bounds = new THREE.Box3();
        const inverse = node.matrixWorld.clone().invert();
        node.traverseVisible(child => {
          if (!child.isMesh) return;
          if (!child.geometry.boundingBox) child.geometry.computeBoundingBox();
          const local = new THREE.Matrix4().multiplyMatrices(inverse, child.matrixWorld);
          this.bounds.union(child.geometry.boundingBox.clone().applyMatrix4(local));
        });
      }
      this.frame.box.copy(this.bounds).expandByScalar(Math.min(0.18, this.span/650));
      node.matrixWorld.decompose(this.pivot.position,this.pivot.quaternion,this.pivot.scale);
      this.pivot.updateMatrixWorld(true);
    }
    this.dirty = true;
  }

  stop() {
    this.drag = null;
    this.surface.classList.remove('dragging');
  }

  down(e) {
    const ed = this.editor;
    if (this.drag || !e.isPrimary) return;
    e.preventDefault();
    document.activeElement?.blur();
    this.surface.setPointerCapture(e.pointerId);
    const canPickBuilding = e.button === 0 && !e.altKey && !ed.preview &&
      !ed.zoneEditor.active && !ed.roadEditor.active && !ed.terraceEditor.active;
    const placed = canPickBuilding && this.hit(e);
    if (placed && ed.items.get(placed)?.kind === 'building') ed.lectures.close();
    if (canPickBuilding && (ed.lectures.pose || !placed)) {
      const id = ed.lectures.pick(this.setRay(e));
      if (id && id !== ed.lectures.pose?.lecture) ed.lectures.open(id,false);
    }
    if (ed.lectures.pose) {
      const before = ed.lectures.pose;
      const move = e.button === 0 && !e.altKey && this.setRay(e).intersectObject(ed.lectures.node,true).length;
      const origin = { id:e.pointerId, x:e.clientX, z:e.clientY };
      this.drag = move ? { ...origin, mode:'lecture', before, origin:this.plane(e,before.y) }
        : { ...origin, mode:'pan', origin:this.plane(e), center:this.center.clone(), button:e.button };
      this.surface.classList.add('dragging');
      return;
    }
    const placing = e.button === 0 && ed.preview;
    const vertex = e.button === 0 && !e.altKey ? ed.zoneEditor.handleAt(e) : -1;
    const handle = e.button === 0 && !e.altKey && ed.roadEditor.handleAt(e);
    const terrace = e.button === 0 && !e.altKey && ed.terraceEditor.handleAt(e);
    const id = !handle && !ed.zoneEditor.active && !ed.terraceEditor.active && e.button === 0 && !placing && !e.altKey && (canPickBuilding ? placed : this.hit(e));
    if (id) ed.select(id);
    const item = ed.current;
    const origin = { id: e.pointerId, x: e.clientX, z: e.clientY };
    if (vertex >= 0) {
      this.drag = { ...origin, mode:'vertex', vertex };
    } else if (handle) {
      this.drag = { ...origin, mode:'road', handle };
    } else if (terrace) {
      this.drag = { ...origin, mode:'terrace', handle:terrace };
      ed.terraceEditor.select(terrace.index);
    } else if (placing) {
      this.drag = { ...origin, mode: 'place' };
      this.move(e);
      if (drawnAxis[item.kind] && ed.activeNode.visible) this.drag.start = { ...item };
    } else if (id) {
      const p = this.plane(e, item.y);
      const base = this.groundAt(item.x, item.z, id);
      this.drag = { ...origin, mode: 'move', before: { ...item }, dx: item.x - p.x, dz: item.z - p.z,
        lift: base === undefined ? 0 : item.y - base };
    } else {
      this.drag = { ...origin, mode: 'pan', origin: this.plane(e), center: this.center.clone(), button: e.button };
    }
    this.surface.classList.add('dragging');
  }

  move(e) {
    const ed = this.editor, drag = this.drag;
    if (drag && e.pointerId !== drag.id) return;
    if (drag && Math.hypot(e.clientX-drag.x, e.clientY-drag.z) >= 3) drag.moved = true;
    if (drag?.mode === 'lecture') {
      if (!drag.moved) return;
      const {before,origin} = drag;
      const delta = this.plane(e,before.y).sub(origin);
      const step = Number(ed.find('snap').value);
      const snap = v => step ? Math.round(v/step)*step : v;
      ed.lectures.apply({...before,x:snap(before.x+delta.x),z:snap(before.z+delta.z)});
      return;
    }
    if (drag?.mode === 'vertex') {
      if (drag.moved) ed.zoneEditor.editPoint(e,drag.vertex);
      return;
    }
    if (!drag && ed.zoneEditor.active) {
      this.surface.classList.toggle('moving-vertex',ed.zoneEditor.handleAt(e) >= 0);
      return;
    }
    if (drag?.mode === 'road') {
      if (drag.moved) ed.roadEditor.resize(e,drag.handle);
      return;
    }
    if (drag?.mode === 'terrace') {
      if (drag.moved) ed.terraceEditor.resize(e,drag.handle);
      return;
    }
    if (drag?.mode === 'pan') {
      if (!drag.moved) return;
      this.center.add(drag.origin.clone().sub(this.plane(e)));
      this.project();
      return;
    }
    if (!drag && ed.terraceEditor.active) {
      this.surface.classList.toggle('resizing-terrace', Boolean(ed.terraceEditor.handleAt(e)));
      return;
    }
    if (!drag && !ed.preview) this.surface.classList.toggle('resizing-road',Boolean(ed.roadEditor.handleAt(e)));
    if (!ed.preview && (!drag || !drag.moved)) return;
    const data = ed.current, node = ed.activeNode;
    if (!data) return;
    const follow = ed.find('follow').checked;
    let point;
    if (ed.preview && follow) {
      point = this.setRay(e).intersectObjects(this.floors(), true)[0]?.point;
    } else {
      point = this.plane(e, drag?.before?.y ?? data.y);
      point.x += drag?.dx ?? 0;
      point.z += drag?.dz ?? 0;
    }
    const spacing = Number(ed.find('snap').value);
    const snap = v => spacing ? Math.round(v/spacing)*spacing : v;
    const x = point && snap(point.x), z = point && snap(point.z);
    const floor = point && this.groundAt(x, z, data.id);
    if (floor === undefined) {
      if (ed.preview) node.visible = false;
      this.highlight();
      return;
    }
    node.visible = true;
    if (drag?.start && drag.moved) {
      const axis = drawnAxis[data.kind];
      const segment = spanBetween(data.kind, drag.start, { x, z });
      if (!segment) { node.visible = false; this.highlight(); return; }
      Object.assign(data, segment);
      if (follow) data.y = this.groundAt(data.x,data.z,data.id) ?? floor;
      node.scale[axis === 'width' ? 'x' : 'z'] = data[axis] / drag.start[axis];
      ed.find(axis).value = Number(data[axis].toFixed(3));
      ed.find('rotY').value = Number(THREE.MathUtils.radToDeg(data.rotY).toFixed(3));
    } else {
      data.x = x;
      data.z = z;
      if (follow) data.y = floor + (drag?.lift ?? 0);
    }
    positionPart(node, data);
    ed.updateTreePlanter(node,data);
    if (node.children.length!==this.measuredChildren) {
      this.measured=null;
      this.measuredChildren=node.children.length;
    }
    if (drag?.start && drag.moved) {
      const axis = drawnAxis[data.kind];
      node.scale[axis === 'width' ? 'x' : 'z'] = data[axis] / drag.start[axis];
      node.updateMatrixWorld(true);
    }
    this.highlight();
    ed.readout();
  }

  up(e) {
    const ed = this.editor, drag = this.drag;
    if (!drag || e.pointerId !== drag.id) return;
    this.move(e);
    this.stop();
    if (ed.lectures.pose) {
      if (drag.mode === 'lecture' && drag.moved) ed.commit(drag.before,ed.lectures.pose);
      return;
    }
    if (ed.zoneEditor.active) {
      if (!drag.moved && drag.button === 0) ed.zoneEditor.editPoint(e);
      return;
    }
    if (drag.mode === 'road') {
      if (drag.moved) ed.roadEditor.finishResize();
      else ed.roadEditor.chooseHandle(drag.handle);
      return;
    }
    if (ed.terraceEditor.active) {
      if (drag.mode === 'terrace') ed.terraceEditor.finishResize();
      else if (!drag.moved && drag.button === 0 && !e.altKey) ed.terraceEditor.pick(e);
      return;
    }
    if (drag.mode === 'place' && ed.activeNode.visible) ed.place();
    else if (drag.start && drag.moved) ed.previewPart(drag.start);
    else if (drag.mode === 'move' && drag.moved) ed.commit(drag.before, ed.current);
    else if (drag.mode === 'pan' && !drag.moved && drag.button === 0 && !ed.preview) {
      const road = !e.altKey && ed.roadEditor.pick(e);
      if (road?.median) ed.roadEditor.inspectMedian(road.id);
      else if (road) ed.roadEditor.inspect(road.id,false,road.point);
      else ed.library();
    }
  }
}
