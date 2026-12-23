import { campusLayout } from './world/administration-layout.js';
import * as THREE from 'three';
import tnutMapData from './data/tnut_map.json';
import { buildWorld, getPlayableElevation, getTerraceElevation, setAdministrationGradeLayout } from './mapBuilder.js';
import { editorFields } from './editorSettings.js';
import terrainGrading from './data/campus.json';
import { applySurveyTerrain } from './world/terrain-mesh.js';
import { loadTerrain } from './world/terrain-session.js';
import { Vehicle } from './vehicle.js';
import { GameplayManager } from './gameplay.js';
import { Minimap } from './minimap.js';
import { CampusScene } from './campusScene.js';
import './construction.css';
import { WorldCollision } from './worldCollision.js';
import { createCampusCars } from './world/campus-cars.js';
import { BuildingInfo } from './buildingInfo.js';
import { footprintDistanceSquared, getBuildingApproaches } from './buildingProximity.js';
import { BuildingVisit } from './world/building-visit.ts';
import { CampusTour } from './world/campus-tour.ts';
import { CampusDaylight, campusPixelRatio } from './world/campus-daylight.js';
import { configureSun, installEnvironment } from './environment/index.js';
import { frameStats, walkingPass } from './environment/frameStats.js';
import { createDistanceDetail } from './environment/distanceDetail.js';
import { downloadCampus, prepareCampus } from './environment/preload.js';
import { installCampusSky } from './world/campus-sky.js';
import { updateSouthGate } from './world/southGateMotion.js';
import { CampusCamera } from './world/campus-camera.js';
import './world/building-visit.css';
import { backupEditorSettings, restoreEditorSettings } from './buildingInfoStore.js';
import { EditorSync } from './editorSync.js';
import { restoreEditor } from './editorSettings.js';
import { MobileControls, requiresLandscape, enterLandscape as requestLandscape } from './mobileControls.js';

function setHudText(element, text) {
  if (element && element.textContent !== text) element.textContent = text;
}

class Game {
  constructor() {
    this.publicVisit = location.hostname === 'tnut.damngocson.id.vn';
    this.container = document.getElementById('game-container');
    this.touchDevice = window.matchMedia('(pointer: coarse)');
    this.updateOrientation();

    this.cameraRig = new CampusCamera();
    this.collisionSyncTime = 0;
    this.viewYaw = 0;

    // Clock
    this.clock = new THREE.Clock();

    this.initScene();
    this.initLights();
  }

  build(terrainSource) {
    this.terrainSource = terrainSource;
    this.onResize();
    this.initWorld();
    this.initUI();
    this.buildingVisit = new BuildingVisit(this, tnutMapData.buildings);
    this.campusTour = new CampusTour(this, tnutMapData.buildings);
    this.updateEnvironment = installEnvironment(this, tnutMapData);
    this.reportFrame = frameStats(this);
    this.distanceDetail = createDistanceDetail(this.scene);
  }

  start() {
    this.initInputs();
    this.onResize();
    this.started = true;
    this.walkingPass = walkingPass(this);
    window.addEventListener('resize', () => this.onResize());
    window.visualViewport?.addEventListener('resize', () => this.onResize());
    window.addEventListener('orientationchange', () => this.onResize());
    document.addEventListener('fullscreenchange', () => this.onResize());
    document.addEventListener('webkitfullscreenchange', () => this.onResize());
    this.clock.start();
    this.animate();
  }

  initScene() {
    this.scene = new THREE.Scene();

    this.camera = new THREE.PerspectiveCamera(60, this.width / this.height, 0.08, 850);

    const quality = new URLSearchParams(location.search).get('quality');
    this.renderer = new THREE.WebGLRenderer({ antialias: quality === 'high' || quality === 'medium', powerPreference: 'high-performance' });
    this.renderer.setSize(this.width, this.height);
    const touch = this.touchDevice.matches;
    const ratio = campusPixelRatio(window.devicePixelRatio, touch, this.width, this.height, quality);
    this.renderer.setPixelRatio(touch || quality === 'high' ? ratio : Math.min(1,ratio));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = quality === 'high' ? THREE.PCFSoftShadowMap : THREE.BasicShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.1;
    this.container.appendChild(this.renderer.domElement);
  }

  initLights() {
    this.daylight = new CampusDaylight(this.scene, this.touchDevice.matches);
    configureSun(this.daylight);
    this.sunLight = this.daylight.sunLight;
    installCampusSky(this.scene, this.renderer, this.daylight.sunDirection);
    this.renderer.domElement.addEventListener('webglcontextrestored', () => this.daylight.invalidate());
  }

  renderCampus() {
    this.updateEnvironment?.();
    this.distanceDetail?.prepare(this.camera, this.daylight.dirty);
    try {
      this.daylight.render(this);
    } finally {
      this.distanceDetail?.restore();
    }
    this.reportFrame?.(this.frameStart);
  }

  updateBuildingLabels() {
    if (!this.buildingLabels || (this.frameCount % 8 !== 0)) return;
    const position = this.buildingLabelPosition;
    const nearby = this.buildingLabels.map(label => {
      label.getWorldPosition(position);
      return { label, distanceSq: position.distanceToSquared(this.vehicle.position) };
    }).sort((a, b) => a.distanceSq - b.distanceSq);
    nearby.forEach(({ label, distanceSq }, index) => {
      label.visible = index < 2 && distanceSq < 58 ** 2;
    });
  }

  initWorld() {
    // 1. Dựng thế giới bản đồ 3D TNUT
    setAdministrationGradeLayout(campusLayout(JSON.parse(localStorage.getItem(editorFields.administrationLayout) || 'null')));
    const kioskSite = tnutMapData.buildings.find(b => b.id === '978670581');
    if (kioskSite) tnutMapData.buildings = tnutMapData.buildings.filter(b => b !== kioskSite);
    let a9Pose;
    try { a9Pose = JSON.parse(localStorage.getItem(editorFields.positions) ?? '{}')?.['978670588']; }
    catch { /* Use the bundled pose when local positions are unreadable. */ }
    this.world = buildWorld(this.scene, tnutMapData, { frameOnly: true, a9Pose });

    // 2. Xe của người chơi
    this.vehicle = new Vehicle(this.scene, tnutMapData.bounds,
      (x,z)=>getPlayableElevation(x,z,undefined,this.world.lectureApron));


    // 3. Gameplay Manager (Nhiệm vụ, điểm số, Web Audio)
    this.gameplay = new GameplayManager(this.scene, tnutMapData, this.vehicle);

    // 4. Minimap 2D
    this.minimap = new Minimap('minimap-canvas', tnutMapData, this.vehicle, this.gameplay, this.world.editableObjects);

    this.minimap.onToggle = () => this.clearInputs();
    this.minimap.arrivalFor = id => this.buildingVisit?.arrivalFor(id);
    this.minimap.onTravel = building => this.travelTo(building);

    // Restore the saved campus without loading editing controls.
    this.editor = new CampusScene(this, tnutMapData, kioskSite);
    this.buildingLabels = this.scene.getObjectsByProperty('name', 'floating-label-sprite')
      .filter(sprite => sprite.isSprite);
    this.buildingLabelPosition = new THREE.Vector3();
    if (this.terrainSource.model.active) {
      this.applyTerrain(this.terrainSource.model);
      this.vehicle.resetPosition(this.vehicle.position.x, this.vehicle.position.z);
    }
    this.editor.initTerrain();
    this.scene.add(createCampusCars(this.editor, this.scene));
    this.collisionWorld = new WorldCollision(this.scene);
    this.vehicle.setCollisionWorld(this.collisionWorld);
    this.buildingInfo = new BuildingInfo(() => this.clearInputs());
    this.buildingInfo.refresh(tnutMapData.buildings, this.world.editableObjects);
  }

  applyTerrain(model, dirty) {
    this.daylight.invalidate();
    this.editor.terrain?.restore();
    if (this.surveyTerrain) this.surveyTerrain.update(model, dirty);
    else {
      const roadIds = new Set(tnutMapData.roads.map(road => road.id));
      const extraRoads = this.scene.children.filter(child => child.isMesh && roadIds.has(child.name));
      this.surveyTerrain = applySurveyTerrain(this.world, model, tnutMapData, terrainGrading, extraRoads);
    }
    this.terrainSource.model = model;
    this.vehicle.groundElevation = (x, z) => getPlayableElevation(x,z,(px,pz)=>this.terrainSource.model.height(px,pz),this.world.lectureApron);
    if (this.editor.terrain) this.editor.initTerrain();
    if (this.collisionWorld) {
      this.collisionWorld.sync();
      if (this.vehicle.onGround && !this.buildingVisit?.inside) {
        const { x, z } = this.vehicle.position;
        this.vehicle.position.y = this.vehicle.groundAt(x, z, this.vehicle.groundElevation(x, z) + this.vehicle.stepHeight);
        this.vehicle.visualY = this.vehicle.position.y;
        this.vehicle.mesh.position.copy(this.vehicle.position);
      }
    }
  }

  travelTo(building) {
    const arrival = this.buildingVisit?.arrivalFor(building.id);
    if (arrival === null) {
      this.gameplay.showToast('Lối vào ' + building.name + ' đang bị chắn');
      return false;
    }
    if (arrival) return this.faceDestination(arrival, arrival.aim, building.name);
    const footprints = this.buildingInfo.buildings;
    const target = footprints.find(entry => entry.id === building.id) ?? building;
    if (!target.points?.length) return false;
    const { center, candidates } = getBuildingApproaches(target, tnutMapData.roads);
    for (const { x, z } of candidates) {
      if (footprints.some(entry => footprintDistanceSquared(x, z, entry.points) < 0.16) ||
        this.minimap.insideBuilding(x, z) || !this.vehicle.canStandAt(x, z)) continue;
      return this.faceDestination({x,z}, center, target.item?.name ?? target.name);
    }
    return false;
  }

  faceDestination({x, z, pitch = 0}, target, name) {
    if (this.campusTour?.running) this.campusTour.stopTour();
    this.clearInputs();
    this.vehicle.resetPosition(x, z);
    this.viewYaw = this.vehicle.rotationY = Math.atan2(target.x - x, target.z - z);
    this.cameraRig.pitch = pitch;
    this.updateCamera(true);
    this.gameplay.showToast('Đã đến ' + name);
    return true;
  }

  initInputs() {
    const inputs = this.vehicle.inputs;

    window.addEventListener('keydown', (e) => {
      if (this.buildingInfo.open) return;
      if (e.target.id === 'nearby-building' && ['Enter', 'Space'].includes(e.code)) return;
      if (e.target.closest?.('input, select, textarea, [contenteditable="true"]')) return;
      if (e.code === 'KeyM' && !e.ctrlKey && !e.metaKey && !e.altKey) {
        if (!e.repeat) this.minimap.setExpanded(!this.minimap.expanded);
        return;
      }
      if (this.minimap.expanded || this.campusTour?.running) return;
      this.gameplay.initAudio();
      if (['ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].includes(e.code)) e.preventDefault();
      switch (e.code) {
        case 'ShiftLeft':
        case 'ShiftRight':
          inputs.run = true;
          break;
        case 'KeyW':
        case 'ArrowUp':
          inputs.forward = true;
          break;
        case 'KeyS':
        case 'ArrowDown':
          inputs.backward = true;
          break;
        case 'KeyA':
        case 'ArrowLeft':
          inputs.left = true;
          break;
        case 'KeyD':
        case 'ArrowRight':
          inputs.right = true;
          break;
        case 'Space':
          inputs.jump = true;
          e.preventDefault();
          break;
        case 'ControlLeft':
        case 'ControlRight':
          inputs.descend = true;
          e.preventDefault();
          break;
        case 'KeyX':
          inputs.brake = true;
          break;
        case 'KeyF':
          e.preventDefault();
          if (!e.repeat) this.toggleFlight();
          break;
        case 'KeyR':
          this.vehicle.resetPosition(-2.4, -20.9);
          this.viewYaw = 0;
          this.gameplay.showToast('Đã về điểm xuất phát');
          break;
      }
    });

    window.addEventListener('keyup', (e) => {
      switch (e.code) {
        case 'ShiftLeft':
        case 'ShiftRight':
          inputs.run = false;
          break;
        case 'KeyW':
        case 'ArrowUp':
          inputs.forward = false;
          break;
        case 'KeyS':
        case 'ArrowDown':
          inputs.backward = false;
          break;
        case 'KeyA':
        case 'ArrowLeft':
          inputs.left = false;
          break;
        case 'KeyD':
        case 'ArrowRight':
          inputs.right = false;
          break;
        case 'Space':
          inputs.jump = false;
          break;
        case 'ControlLeft':
        case 'ControlRight':
          inputs.descend = false;
          break;
        case 'KeyX':
          inputs.brake = false;
          break;
      }
    });

    const runButton=document.getElementById('btn-run');
    runButton?.addEventListener('click',()=>{
      inputs.run=!inputs.run;
      runButton.setAttribute('aria-pressed',String(inputs.run));
    });
    this.clearInputs = () => {
      runButton?.setAttribute('aria-pressed','false');
      Object.keys(inputs).forEach(key => { inputs[key] = false; });
      this.mobileControls?.reset();this.vehicle.speed = 0;this.vehicle.velocity.set(0,0,0);
    };
    const clearInputs = this.clearInputs;
    window.addEventListener('blur', clearInputs);
    document.addEventListener('visibilitychange', () => { if (document.hidden) clearInputs(); });

    // Pointer capture releases walking even if a finger slides off a mobile button.
    const bindTouch = (btnId, keys) => {
      const btn = document.getElementById(btnId);
      if (!btn) return;
      const names = Array.isArray(keys) ? keys : [keys];
      const setTrue = (e) => {
        e.preventDefault();
        this.gameplay.initAudio();
        btn.setPointerCapture(e.pointerId);
        names.forEach(key => { inputs[key] = true; });
      };
      const setFalse = (e) => {
        e.preventDefault();
        names.forEach(key => { inputs[key] = false; });
      };
      btn.addEventListener('pointerdown', setTrue);
      btn.addEventListener('pointerup', setFalse);
      btn.addEventListener('pointercancel', setFalse);
      btn.addEventListener('lostpointercapture', setFalse);
    };

    this.mobileControls = new MobileControls({
      joystick: document.getElementById('move-joystick'), knob: document.getElementById('joystick-knob'),
      surface: this.renderer.domElement, player: this.vehicle,
      enabled: () => (this.touchDevice.matches || this.width <= 768) && !this.buildingInfo.open && !this.campusTour?.running,
      rotated: () => this.rotated,
      onGesture: () => this.gameplay.initAudio(),
      onLook: (dx, dy) => {
        this.rotateCamera(dx * 0.005, dy * 0.004);
        document.getElementById('mobile-look-hint')?.classList.add('used');
      }
    });
    bindTouch('btn-jump', 'jump');
    bindTouch('btn-descend', 'descend');
    document.getElementById('btn-fly')?.addEventListener('click', () => this.toggleFlight());
  }

  toggleFlight() {
    const flying = this.vehicle.toggleFlight();
    this.gameplay.showToast(flying ? (this.touchDevice.matches ? 'Đã bật bay · Joystick để di chuyển · Giữ LÊN/HẠ để đổi độ cao' : 'Đã bật bay · Space: lên · Ctrl: xuống · Shift: bay nhanh') : 'Đã tắt bay · Đang hạ xuống');
  }

  rotateCamera(yaw, pitch) {
    this.viewYaw -= yaw;
    this.cameraRig.rotate(pitch);
  }

  initUI() {
    this.speedElem = document.getElementById('speed-val');
    this.hudCarX = document.getElementById('hud-car-x');
    this.hudCarY = document.getElementById('hud-car-y');
    this.hudCarZ = document.getElementById('hud-car-z');
    this.mode = document.getElementById('movement-mode');
    this.flyButton = document.getElementById('btn-fly');
    this.jumpButton = document.getElementById('btn-jump');
    this.descendButton = document.getElementById('btn-descend');
    const canRequestLandscape = Boolean(document.documentElement.requestFullscreen || document.documentElement.webkitRequestFullscreen || window.screen.orientation?.lock);
    const button = document.getElementById('btn-fullscreen');
    button.hidden = !canRequestLandscape;
    button.addEventListener('click', () => this.enterLandscape());
    if (this.touchDevice.matches && window.screen.orientation?.lock) {
      // Installed apps may allow orientation lock before any touch.
      requestLandscape(null, document, window.screen);
      window.addEventListener('pointerup', event => {
        if (event.target !== button) this.enterLandscape();
      }, { once: true, capture: true });
    }
  }

  async enterLandscape() {
    await requestLandscape(document.documentElement, document, window.screen);
    this.onResize();
  }

  updateOrientation() {
    const { innerWidth: w, innerHeight: h } = window;
    this.rotated = requiresLandscape(this.touchDevice.matches, w, h);
    this.width = this.rotated ? h : w;
    this.height = this.rotated ? w : h;
    document.documentElement.classList.toggle('game-rotated', this.rotated);
  }

  updateCamera(snap = false, delta = 1/60, indoors = false) {
    this.cameraRig.update(this.camera, this.vehicle, {
      yaw: this.viewYaw,
      collision: this.vehicle.collisionWorld
    });
    // Returning from the editor or a room can replace outdoor casters.
    if (snap && !indoors) this.daylight.invalidate();
  }

  onResize() {
    this.updateOrientation();
    this.camera.aspect = this.width / this.height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(this.width, this.height);
    this.refreshMobileResolution?.();
    this.clearInputs?.();
    if (!this.touchDevice.matches && this.width > 768 && this.mobileControls) this.mobileControls.engaged = false;
  }

  animate() {
    if (this.reportFrame) this.frameStart = performance.now();
    requestAnimationFrame(() => this.animate());

    const delta = this.clock.getDelta();
    if (this.campusTour?.update(delta)) return;
    if (this.buildingVisit?.update(delta)) return;
    if (this.buildingInfo.open) return;
    if (this.minimap.expanded) {
      this.buildingInfo.update(this.vehicle.position, false);
      return;
    }
    this.vehicle.touchMove.yaw = this.viewYaw;



    // 1. Update vehicle physics
    this.walkingPass?.();
    this.campusTour?.prepareMovement();
    this.vehicle.update(delta);

    for (const gate of this.editor.southGates) {
      if (updateSouthGate(gate, this.vehicle.position, delta)) this.daylight.invalidate();
    }
    this.buildingInfo.update(this.vehicle.position,
      this.started && !this.vehicle.flying && this.vehicle.onGround);
    this.updateBuildingLabels();

    // 2. Update camera position
    this.updateCamera(false, delta);

    // 3. Update gameplay missions & pickups
    this.gameplay.update(delta);

    // The overlay does not need a full redraw at the display refresh rate.
    this.frameCount = (this.frameCount || 0) + 1;
    if (this.clock.elapsedTime >= (this.nextMapFrame ?? 0)) {
      this.minimap.update();
      this.nextMapFrame = this.clock.elapsedTime + 1/12;
    }

    // 5. Update Speedometer & Live HUD Coordinates
    const { position, flying, onGround } = this.vehicle;
    setHudText(this.speedElem, String(this.vehicle.getSpeedKmh()));
    setHudText(this.hudCarX, position.x.toFixed(1));
    setHudText(this.hudCarY, position.y.toFixed(1));
    setHudText(this.hudCarZ, position.z.toFixed(1));
    const touch = this.touchDevice.matches;
    setHudText(this.mode, flying ? (touch ? '🪽 ĐANG BAY' : '🪽 ĐANG BAY · F: đáp xuống')
      : onGround ? (touch ? '🚶 ĐI BỘ' : '🚶 ĐI BỘ · SPACE: nhảy · F: bay') : '↕ ĐANG TRÊN KHÔNG');
    if (this.hudFlying !== flying) {
      this.hudFlying = flying;
      setHudText(this.flyButton, flying ? 'TẮT BAY' : 'BAY');
      this.flyButton?.setAttribute('aria-pressed', String(flying));
      setHudText(this.jumpButton, flying ? 'LÊN ↑' : 'NHẢY ↑');
      if (this.descendButton) this.descendButton.disabled = !flying;
    }

    this.renderCampus();
  }
}

async function startCampus() {
  const blockInput = event => event.stopImmediatePropagation();
  window.addEventListener('keydown', blockInput, true);
  document.getElementById('hud').inert = true;
  document.getElementById('game-container').inert = true;
  const loading = (value, message) => {
    if (!document.getElementById('loading-retry').hidden) return;
    document.getElementById('loading-fill').style.width = value + '%';
    document.querySelector('.loading-track').setAttribute('aria-valuenow', String(value));
    document.getElementById('loading-status').textContent = message;
    document.getElementById('loading-percent').textContent = value + '%';
  };
  loading(8, 'Đang tải tài nguyên 3D…');
  const assets = downloadCampus(loading);
  // Terrain uses session storage. Only SQLite restoration depends on the IndexedDB backup.
  const backup = restoreEditorSettings().catch(error => {
    console.warn('Không thể khôi phục bản sao cấu hình trong IndexedDB.', error);
  });
  const terrain = loadTerrain(getTerraceElevation, false);
  // Set up WebGL and the sky while data loads, then build the world from restored settings.
  const game = new Game();
  const settings = backup.then(async () => {
    if (game.publicVisit) {
      const response = await fetch('/api/campus/layout', { cache: 'no-store', signal: AbortSignal.timeout(15000) });
      if (!response.ok) throw new Error('Không tải được bố cục khuôn viên');
      const layout = await response.json();
      restoreEditor(localStorage, layout.settings);
      return null;
    }
    const sync = new EditorSync(localStorage, () => {});
    await sync.restore();
    return sync;
  });
  const [terrainSource, sync, textures] = await Promise.all([terrain, settings, assets]);
  loading(55, 'Đang dựng khuôn viên 3D…');
  await new Promise(resolve => requestAnimationFrame(resolve));
  await prepareCampus(game,terrainSource,textures,loading);
  game.editor.sync = sync;
  if (sync) {
    sync.start();
    window.addEventListener('online', () => sync.flush());
    window.addEventListener('pagehide', () => sync.flush());
  }
  backupEditorSettings();
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) { sync?.flush(); backupEditorSettings(); }
  });
  await new Promise(resolve => requestAnimationFrame(resolve));
  loading(100, 'Đã sẵn sàng');
  window.removeEventListener('keydown', blockInput, true);
  document.getElementById('hud').inert = false;
  document.getElementById('game-container').inert = false;
  game.start();
  document.getElementById('intro-modal').style.display = 'none';
}

startCampus().catch(error => {
  console.error('Không tải được khuôn viên 3D', error);
  document.querySelector('.loading-box .modal-desc').textContent = 'Tài nguyên hoặc đồ họa chưa sẵn sàng.';
  document.getElementById('loading-status').textContent = 'Không tải được khuôn viên 3D. Vui lòng tải lại trang.';
  document.getElementById('loading-retry').hidden = false;
});
