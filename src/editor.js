/**
 * CampusEditor - In-Game 3D Interactive Placement & Repositioning System
 * Comprehensive Campus Studio:
 * 1. Dịch chuyển & Căn chỉnh vị trí / Xoay / Cao độ (X, Y, Z, RotY) cho tất cả công trình, 4 Cổng, Tường bao.
 * 2. Tùy chỉnh số tầng (Floors / Levels) trực tiếp theo thời gian thực (co giãn tỉ lệ, đổi chiều cao).
 * 3. Thêm tòa nhà mới (Add Building) tại vị trí xe với các kiểu kiến trúc, số tầng, kích thước tùy chọn.
 * 4. Kẻ & Vẽ lại tuyến đường (Road Studio): Ghi mốc đường bằng xe / phím P, sinh mặt đường 3D, cập nhật radar minimap.
 * 5. Tự động lưu vào SQLite và giữ bản nháp cục bộ.
 */
import * as THREE from 'three';
import { SOUTH_GATE_POSE, WEST_GATE_POSE } from './mapGeometry.js';
import bundledLayout from './data/campus_layout.json' with { type: 'json' };
import { applyCampusLayout } from './campusLayout.js';
import { queueEditorBackup } from './buildingInfoStore.js';
import { createFloatingLabelTexture, buildTreeMesh, createTreePlanterPit, getTerraceElevation } from './mapBuilder.js';
import { RoadSurfaceIndex, clipRoadOverlaps } from './roadSurfaces.js';

export class CampusEditor {
  constructor(editableObjects, vehicle, scene, minimap, mapData, camera, { frameOnly = false } = {}) {
    this.editableObjects = editableObjects || {};
    this.vehicle = vehicle;
    this.scene = scene;
    this.minimap = minimap;
    this.mapData = mapData;
    this.camera = camera;

    this.isOpen = false;
    this.activeTab = 'obj'; // 'obj', 'add-bld', 'tree', 'road'
    this.selectedKey = 'soccer-pitches';

    // Storage Keys
    this.storageKey = 'tnut_campus_custom_positions';
    this.levelsStorageKey = 'tnut_campus_custom_levels';
    this.customBldStorageKey = 'tnut_campus_custom_buildings';
    this.customRoadsStorageKey = 'tnut_campus_custom_roads';
    this.customTreesStorageKey = 'tnut_campus_custom_trees';
    this.hiddenStorageKey = 'tnut_campus_hidden_items';
    this.roadDraftStorageKey = 'tnut_campus_road_draft';

    // State collections
    this.customBuildings = [];
    this.customRoads = [];
    this.customTrees = [];

    // Tree planting state
    this.isClickPlantingTree = false;
    this.plantTreeType = 'banyan';
    this.plantTreeScale = 1.0;
    this.plantTreeHasPit = true;

    // Road recording state
    this.isRecordingRoad = false;
    this.roadWaypoints = [];
    this.waypointMarkers = [];
    this.lastRecordedPos = null;

    this.highlightBox = null;
    if (!frameOnly) this.initHighlightBox();

    // Seed the approved shared layout once, preserving subsequent browser edits.
    try {
      this.upgradeLegacyLayout = localStorage.getItem('tnut_campus_bundled_layout_version') !== bundledLayout.version;
      applyCampusLayout(localStorage, bundledLayout);
    }
    catch (error) { console.warn('CampusEditor: Không thể đồng bộ cấu hình dùng chung', error); }

    // The mouse builder owns its own props and controls. Keep the old layout and roads intact.
    if (frameOnly) {
      this.loadSavedCustomRoads();
      this.loadHiddenItems();
      this.loadSavedNames();
      this.loadSavedPositions();
      this.loadSavedLevels();
      return;
    }

    // Load saved data
    this.loadSavedCustomBuildings();
    this.loadSavedCustomRoads();
    this.loadSavedCustomTrees();
    this.loadHiddenItems();
    this.loadSavedNames();
    this.loadSavedPositions();
    this.loadSavedLevels();

    this.createUI();
    this.loadRoadDraft();
    this.setupKeyboardShortcuts();
    this.setupClickToSelect();
    this.updateControlsForSelection();
  }

  loadHiddenItems() {
    try {
      const saved = localStorage.getItem(this.hiddenStorageKey);
      if (saved) {
        const hiddenIds = JSON.parse(saved);
        hiddenIds.forEach(id => {
          const item = this.editableObjects[id];
          if (item && item.group) {
            item.group.visible = false;
            if (item.group.parent) {
              item.group.parent.remove(item.group);
            } else {
              this.scene.remove(item.group);
            }
            delete this.editableObjects[id];
          }
        });
      }
    } catch (e) {
      console.warn('CampusEditor: Không thể tải danh sách ẩn', e);
    }
  }

  loadSavedNames() {
    try {
      const saved = localStorage.getItem('tnut_campus_custom_names');
      if (saved) {
        const names = JSON.parse(saved);
        Object.keys(names).forEach(key => {
          if ((key==='toa-a16' && names[key]==='🏙️ Tòa nhà A16 (9 Tầng)') ||
              (key==='978670582' && names[key]==='Thư viện T2') ||
              (key==='978670583' && names[key]==='Trung tâm Tuyển sinh')) return;
          if (this.editableObjects[key] && names[key]) {
            this.editableObjects[key].name = names[key];
            const grp = this.editableObjects[key].group;
            if (grp) {
              let sprite = grp.userData && grp.userData.floatingSprite;
              if (!sprite) {
                grp.traverse(child => {
                  if (child.isSprite && !sprite) sprite = child;
                });
              }
              if (sprite && sprite.material) {
                sprite.material.map = createFloatingLabelTexture(names[key]);
                sprite.material.needsUpdate = true;
              }
            }
          }
        });
      }
    } catch (e) {}
  }

  setupClickToSelect() {
    const raycaster = new THREE.Raycaster();
    const mouse = new THREE.Vector2();

    window.addEventListener('pointerdown', (e) => {
      if (!this.isOpen || !this.camera) return;
      if (e.target.closest('#campus-editor-panel, #mobile-controls, #mobile-actions, #rotate-screen, button, input, select, textarea')) return;

      mouse.x = (e.clientX / window.innerWidth) * 2 - 1;
      mouse.y = -(e.clientY / window.innerHeight) * 2 + 1;

      raycaster.setFromCamera(mouse, this.camera);

      // Collect all editable objects
      const roots = [];
      const rootMap = new Map();
      Object.keys(this.editableObjects).forEach(key => {
        const item = this.editableObjects[key];
        if (item && item.group && item.group.visible) {
          roots.push(item.group);
          rootMap.set(item.group, key);
        }
      });

      // 1. Raycast against existing editable objects FIRST (Click to Select)
      const hits = raycaster.intersectObjects(roots, true);
      if (hits.length > 0) {
        let obj = hits[0].object;
        while (obj) {
          if (rootMap.has(obj)) {
            const key = rootMap.get(obj);
            if (key) {
              this.selectedKey = key;
              this.refreshSelectDropdown();
              this.refreshTreeManageDropdown();
              this.updateControlsForSelection();
              this.showToast(`🎯 Đã chọn: ${this.editableObjects[key].name}`);
            }
            return; // Selected an existing object, do not plant!
          }
          obj = obj.parent;
        }
      }

      // 2. If NO object clicked AND in Click-to-Plant mode in Tree Studio
      if (this.isClickPlantingTree && this.activeTab === 'tree') {
        const allHits = raycaster.intersectObjects(this.scene.children, true);
        const groundHit = allHits.find(h => {
          if (h.object === this.highlightBox) return false;
          if (h.object.isSprite) return false;
          let p = h.object;
          while (p) {
            if (p === this.vehicle.mesh || (p.userData && p.userData.isTree)) return false;
            p = p.parent;
          }
          return h.point.y > -2 && h.point.y < 8;
        });

        if (groundHit) {
          const pt = groundHit.point;
          this.plantCustomTreeAt(pt.x, 0, pt.z, this.plantTreeType, this.plantTreeScale, this.plantTreeHasPit);
          return;
        }
      }
    });
  }

  initHighlightBox() {
    const boxGeo = new THREE.BoxGeometry(1, 1, 1);
    const boxMat = new THREE.MeshBasicMaterial({
      color: 0xf59e0b,
      wireframe: true,
      transparent: true,
      opacity: 0.65
    });
    this.highlightBox = new THREE.Mesh(boxGeo, boxMat);
    this.highlightBox.visible = false;
    this.scene.add(this.highlightBox);
  }

  getDefaultPositions() {
    const defaults = {
      'dai-phun-nuoc': { x: 76.0, y: 1.5, z: 35.5, rotY: -2.199 },
      'nha-hieu-bo': { x: 119.4, y: 1.5, z: 66.9, rotY: -2.214 },
      'toa-thi-nghiem': { x: 169.3, y: 1.5, z: 101.6, rotY: -2.214 },
      'toa-a16': { x: 232.7, y: 1.5, z: 148.6, rotY: -2.214 },
      'hoi-truong-lon': { x: -33.0, y: 0, z: -13.0, rotY: -3.787 },
      'soccer-pitches': { x: -4.0, y: 0, z: -151.0, rotY: -3.735 },
      'basketball-court': { x: -93.2, y: 0.12, z: -145.8, rotY: -5.323 },
      'pickleball-courts': { x: -161.4, y: 0.12, z: -27.3, rotY: -0.604 },
      'nha-de-xe-phan-tang': { x: 154.0, y: 0, z: -129.0, rotY: 0.954 },
      'monument-du-bi-bo-tuc': { x: -96.0, y: 0, z: -130.0, rotY: -2.175 },
      'bld-a-complex': { x: 4.0, y: 0, z: -14.0, rotY: 0 },
      'custom-bld-1793355427269': { x: 53.7, y: 0, z: -113.5, rotY: 0.96 },
      'gate-main': { x: 78.7, y: 0, z: -118.95, rotY: Math.PI - 0.785 },
      'gate-south': { ...SOUTH_GATE_POSE },
      'gate-west': { ...WEST_GATE_POSE },
      'bac-thang-canh-quan-khu-a': { x: 70.5, y: 0, z: -19.5, rotY: 2.5535900500422257 }
    };
    return { ...defaults, ...structuredClone(bundledLayout.positions) };
  }

  getDefaultBuildingLevels() {
    return bundledLayout.levels;
  }

  getDefaultCustomBuildings() {
    return structuredClone(bundledLayout.customBuildings);
  }

  getDefaultCustomTrees() {
    return structuredClone(bundledLayout.customTrees);
  }

  getDefaultStraightenedRoads() {
    return structuredClone(bundledLayout.customRoads);
  }

  loadSavedPositions() {
    try {
      const saved = localStorage.getItem(this.storageKey);
      let data = saved ? JSON.parse(saved) : {};
      const defaults = this.getDefaultPositions();
      data = { ...defaults, ...data };

      if (localStorage.getItem('tnut_a11_parallel_v1') !== '1') {
        data['bld-a-complex'] = { ...data['bld-a-complex'], rotY: 0, y: 0 };
        localStorage.setItem('tnut_a11_parallel_v1', '1');
      }

      if (localStorage.getItem('tnut_plain_stairs_v2') !== '1') {
        delete data['bac-thang-canh-quan-khu-a'];
        delete data['bac-thang-canh-quan-dai-lo'];
        localStorage.setItem('tnut_plain_stairs_v2', '1');
      }

      if(localStorage.getItem('tnut_full_parking_v1')!=='1') {
        delete data['nha-de-xe-mai-ton-do-thu-vien'];
        localStorage.setItem('tnut_full_parking_v1','1');
      }

      if (localStorage.getItem('tnut_main_gate_facing_v2') !== '1') {
        data['gate-main'] = { ...data['gate-main'], rotY: Math.PI - 0.785 };
        localStorage.setItem('tnut_main_gate_facing_v2', '1');
      }

      if(localStorage.getItem('tnut_west_avenue_photo_v1')!=='1') {
        for(const key of ['dai-phan-cach-cong-tay'])data[key]=defaults[key];
        localStorage.setItem('tnut_west_avenue_photo_v1','1');
      }

      // Upgrade gate-west if saved at old coordinates (-234.6 or -236.3)
      if (this.upgradeLegacyLayout && data['gate-west'] && (Math.abs(data['gate-west'].x - (-236.3)) < 0.5 || Math.abs(data['gate-west'].x - (-234.6)) < 0.5)) {
        data['gate-west'].x = -233.7;
        data['gate-west'].y = 0.0;
        data['gate-west'].z = -196.6;
        data['gate-west'].rotY = 1.047;
      }

      if(localStorage.getItem('tnut_west_gate_axis_v4')!=='1') {
        for(const key of ['gate-west','dai-phan-cach-cong-tay'])if(defaults[key])data[key]={...defaults[key]};
        localStorage.setItem('tnut_west_gate_axis_v4','1');
      }

      if(localStorage.getItem('tnut_west_parking_extend_v2')!=='1') {
        data['nha-de-xe-ben-trai-cong-tay']={...defaults['nha-de-xe-ben-trai-cong-tay']};
        localStorage.setItem('tnut_west_parking_extend_v2','1');
      }

      if (localStorage.getItem('tnut_west_guardhouse_forecourt_v1') !== '1') {
        data['nha-bao-ve-cong-tay-k6'] = { ...defaults['nha-bao-ve-cong-tay-k6'] };
        localStorage.setItem('tnut_west_guardhouse_forecourt_v1', '1');
      }

      // Upgrade basketball-court if saved at old location
      if (this.upgradeLegacyLayout && data['basketball-court'] && Math.abs(data['basketball-court'].x - (-105.2)) < 1.0) {
        data['basketball-court'].x = -93.2;
        data['basketball-court'].y = 0.12;
        data['basketball-court'].z = -145.8;
        data['basketball-court'].rotY = -5.323;
      }

      // Upgrade nha-de-xe-phan-tang if saved at old location
      if (this.upgradeLegacyLayout && data['nha-de-xe-phan-tang'] && Math.abs(data['nha-de-xe-phan-tang'].x - (-142.0)) < 1.0) {
        data['nha-de-xe-phan-tang'].x = 154.0;
        data['nha-de-xe-phan-tang'].y = 0.0;
        data['nha-de-xe-phan-tang'].z = -129.0;
        data['nha-de-xe-phan-tang'].rotY = 0.954;
      }

      // Upgrade dai-phun-nuoc if saved at old location
      if (this.upgradeLegacyLayout && data['dai-phun-nuoc'] && Math.abs(data['dai-phun-nuoc'].x - 75.0) < 0.5) {
        data['dai-phun-nuoc'].x = 76.0;
        data['dai-phun-nuoc'].y = 0.0;
        data['dai-phun-nuoc'].z = 35.5;
        data['dai-phun-nuoc'].rotY = -2.199;
      }

      // Upgrade custom-bld-1793355427269 (Nhà Trực / Ban Đón Tiếp)
      if (this.upgradeLegacyLayout && data['custom-bld-1793355427269']) {
        if (Math.abs(data['custom-bld-1793355427269'].x - 46.7) < 1.0 || Math.abs(data['custom-bld-1793355427269'].rotY || 0) > 6 || data['custom-bld-1793355427269'].rotY === 0) {
          data['custom-bld-1793355427269'].x = 53.7;
          data['custom-bld-1793355427269'].y = 0.0;
          data['custom-bld-1793355427269'].z = -113.5;
          data['custom-bld-1793355427269'].rotY = 0.96;
        }
      }

      // Upgrade soccer-pitches to latest position
      if (this.upgradeLegacyLayout && data['soccer-pitches'] && (data['soccer-pitches'].x < -4.5 || data['soccer-pitches'].z > -148)) {
        data['soccer-pitches'].x = -4.0;
        data['soccer-pitches'].y = 0.0;
        data['soccer-pitches'].z = -151.0;
        data['soccer-pitches'].rotY = -3.735;
      }

      // Upgrade terrace landmarks to elevated plateau (+1.5m)
      ['dai-phun-nuoc', 'nha-hieu-bo', 'toa-thi-nghiem', 'toa-a16', 'gate-south'].forEach(k => {
        if (this.upgradeLegacyLayout && data[k] && (data[k].y === undefined || data[k].y < 1.0)) {
          data[k].y = 1.5;
        }
      });

      if (this.upgradeLegacyLayout) {
        for (const key of ['978670587','bld-a-complex']) if (data[key]) data[key].y = 0;
        for (const key of ['978670582','978670583','nha-de-xe-mai-ton-do-thu-vien']) if (data[key]) data[key].y = 0.75;
      }
      localStorage.setItem(this.storageKey, JSON.stringify(data));

      Object.keys(data).forEach(key => {
        const item = this.editableObjects[key];
        if (item && item.group) {
          const pos = data[key];
          if (pos.x !== undefined) item.group.position.x = pos.x;
          if (pos.y !== undefined) item.group.position.y = pos.y + (item.baseLift ?? 0);
          if (pos.z !== undefined) item.group.position.z = pos.z;
          if (pos.rotY !== undefined) item.group.rotation.y = pos.rotY;
          if(item.bed){
            for(const [axis,key] of [['x','width'],['z','depth']]){
              if(Number.isFinite(pos[key]) && pos[key]>=.5 && pos[key]<=80)
                item.group.scale[axis]=pos[key]/item.bed[key];
            }
          }
        }
      });
      console.log('CampusEditor: Đã khôi phục các vị trí đã lưu từ localStorage');
    } catch (e) {
      console.warn('CampusEditor: Không thể tải cấu hình đã lưu', e);
    }
  }

  loadSavedLevels() {
    try {
      const saved = localStorage.getItem(this.levelsStorageKey);
      let data = saved ? JSON.parse(saved) : {};
      const defaults = this.getDefaultBuildingLevels();
      data = { ...defaults, ...data };

      Object.keys(data).forEach(key => {
        const item = this.editableObjects[key];
        if (item && item.group) {
          const levels = data[key];
          if (levels) {
            this.applyBuildingLevels(item, levels, false);
          }
        }
      });
      console.log('CampusEditor: Đã khôi phục số tầng các tòa nhà từ localStorage');
    } catch (e) {
      console.warn('CampusEditor: Không thể tải số tầng đã lưu', e);
    }
  }

  loadSavedCustomBuildings() {
    try {
      const saved = localStorage.getItem(this.customBldStorageKey);
      let list = null;
      if (saved) {
        try { list = JSON.parse(saved); } catch (e) {}
      }
      // An empty list is a saved deletion, not a missing initial layout.
      if (!Array.isArray(list)) list = this.getDefaultCustomBuildings();
      localStorage.setItem(this.customBldStorageKey, JSON.stringify(list));

      this.customBuildings = [];
      list.forEach(bld => {
        this.instantiateCustomBuilding(bld, false);
        this.customBuildings.push(bld);
      });
      console.log(`CampusEditor: Đã khôi phục ${this.customBuildings.length} tòa nhà tự tạo`);
    } catch (e) {
      console.warn('CampusEditor: Không thể tải tòa nhà tự tạo', e);
    }
  }

  loadSavedCustomRoads() {
    try {
      const saved = localStorage.getItem(this.customRoadsStorageKey);
      let list = null;
      if (saved) {
        try { list = JSON.parse(saved); } catch (e) {}
      }

      // If user had raw roads from recording or old uncentered road-truc-tay-cong-tay, upgrade to centered
      const hasOldRawRoads = list && list.some(r => r.id && r.id.startsWith('custom-road-1793355'));
      const hasOldWestRoad = list && list.some(r => r.id === 'road-truc-tay-cong-tay' && r.points && r.points[0] && Math.abs(r.points[0].x - 3.8) < 0.5);
      const hasOldDaoBoRoad = list && list.some(r => r.id === 'road-dao-bo-canh-quan' && r.points && r.points[0] && Math.abs(r.points[0].x - 74.8) < 0.5);
      if (!Array.isArray(list) || (this.upgradeLegacyLayout && (hasOldRawRoads || hasOldWestRoad || hasOldDaoBoRoad))) {
        list = this.getDefaultStraightenedRoads();
        localStorage.setItem(this.customRoadsStorageKey, JSON.stringify(list));
      }

      this.customRoads = [];
      list.forEach(road => {
        this.instantiateCustomRoad(road, false);
        this.customRoads.push(road);
      });
      console.log(`CampusEditor: Đã khôi phục và nắn thẳng ${this.customRoads.length} tuyến đường`);
    } catch (e) {
      console.warn('CampusEditor: Không thể tải tuyến đường tự tạo', e);
    }
  }

  savePositions() {
    try {
      const data = {};
      Object.keys(this.editableObjects).forEach(key => {
        const item = this.editableObjects[key];
        if (item && item.group) {
          data[key] = {
            x: Number(item.group.position.x.toFixed(2)),
            y: Number((item.group.position.y - (item.baseLift ?? 0)).toFixed(2)),
            z: Number(item.group.position.z.toFixed(2)),
            rotY: Number(item.group.rotation.y.toFixed(3)),
            ...(item.bed && {width:item.bed.width*item.group.scale.x,depth:item.bed.depth*item.group.scale.z})
          };
        }
      });
      this.saveEditorValue(this.storageKey, data);
    } catch (e) {
      console.warn('CampusEditor: Không thể lưu vị trí', e);
    }
  }

  saveLevels() {
    try {
      const data = {};
      Object.keys(this.editableObjects).forEach(key => {
        const item = this.editableObjects[key];
        if (item && item.levels) {
          data[key] = item.levels;
        }
      });
      this.saveEditorValue(this.levelsStorageKey, data);
    } catch (e) {
      console.warn('CampusEditor: Không thể lưu số tầng', e);
    }
  }

  saveCustomBuildings() {
    return this.saveEditorValue(this.customBldStorageKey, this.customBuildings);
  }

  saveCustomRoads() {
    return this.saveEditorValue(this.customRoadsStorageKey, this.customRoads);
  }

  saveCustomTrees() {
    return this.saveEditorValue(this.customTreesStorageKey, this.customTrees);
  }

  saveEditorValue(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
      queueEditorBackup();
      this.sync?.changed(key, value);
      return true;
    } catch (error) {
      console.warn('Không thể lưu cấu hình biên tập.', error);
      this.updateStatus('Không lưu được. Hãy kiểm tra bộ nhớ trình duyệt.');
      return false;
    }
  }

  loadSavedCustomTrees() {
    try {
      const saved = localStorage.getItem(this.customTreesStorageKey);
      let list = null;
      if (saved) {
        try { list = JSON.parse(saved); } catch (e) {}
      }
      if (!Array.isArray(list)) {
        list = this.getDefaultCustomTrees();
        localStorage.setItem(this.customTreesStorageKey, JSON.stringify(list));
      } else {
        list = list.filter(t => t && t.id !== 'tree-boulevard-5');
        localStorage.setItem(this.customTreesStorageKey, JSON.stringify(list));
      }
      this.customTrees = [];
      list.forEach(treeData => {
        const elev = getTerraceElevation(treeData.x, treeData.z);
        if (treeData.y === undefined || (this.upgradeLegacyLayout && elev > 0.05 && (!treeData.y || Math.abs(treeData.y - elev) > 0.05))) {
          treeData.y = Number(elev.toFixed(2));
        }
        this.instantiateCustomTree(treeData, false);
        this.customTrees.push(treeData);
      });
      console.log(`CampusEditor: Đã khôi phục ${this.customTrees.length} cây tự trồng`);
    } catch (e) {
      console.warn('CampusEditor: Không thể tải cây tự trồng', e);
    }
  }

  createUI() {
    // 1. Toggle Button in Top HUD
    let toggleBtn = document.getElementById('btn-toggle-editor');
    if (!toggleBtn) {
      toggleBtn = document.createElement('button');
      toggleBtn.id = 'btn-toggle-editor';
      toggleBtn.className = 'hud-editor-btn';
      toggleBtn.innerHTML = '🛠️ Biên Tập 3D <span class="hotkey-hint">[E]</span>';
      document.body.appendChild(toggleBtn);
    }
    toggleBtn.onclick = () => this.toggle();

    // 2. Editor Floating Panel
    let panel = document.getElementById('campus-editor-panel');
    if (!panel) {
      panel = document.createElement('div');
      panel.id = 'campus-editor-panel';
      panel.className = 'campus-editor-panel hidden';
      document.body.appendChild(panel);
    }

    panel.innerHTML = `
      <div class="ed-header">
        <div class="ed-title">
          <span class="ed-icon">🛠️</span>
          <div>
            <h3>Kiến Thiết Khuôn Viên 3D</h3>
            <span class="ed-subtitle">Biên tập vị trí, tầng lầu, cổng, đường & cây cối</span>
          </div>
        </div>
        <button id="ed-close-btn" class="ed-icon-btn" title="Đóng panel">✕</button>
      </div>

      <!-- Tab Navigation Bar -->
      <div class="ed-tab-nav">
        <button class="ed-tab-btn active" data-tab="obj">🏛️ Công Trình</button>
        <button class="ed-tab-btn" data-tab="add-bld">➕ Tòa Nhà</button>
        <button class="ed-tab-btn" data-tab="tree">🌲 Cây Cối</button>
        <button class="ed-tab-btn" data-tab="road">🛣️ Kẻ Đường</button>
      </div>

      <div class="ed-body">
        <!-- Live Car Position Info -->
        <div class="ed-car-pill">
          <span class="car-badge">🚶 Tọa độ nhân vật:</span>
          <span>X: <b id="ed-car-x">0.0</b></span>
          <span>Z: <b id="ed-car-z">0.0</b></span>
          <span>Góc: <b id="ed-car-rot">0°</b></span>
        </div>

        <!-- ================= TAB 1: CÔNG TRÌNH & TẦNG LẦU ================= -->
        <div id="tab-pane-obj" class="tab-pane">
          <!-- Object Selector -->
          <div class="ed-control-group">
            <label for="ed-obj-select" class="ed-label">CHỌN CÔNG TRÌNH / CỔNG ĐỂ CHỈNH:</label>
            <select id="ed-obj-select" class="ed-select">
              ${this.buildSelectOptionsHtml()}
            </select>
          </div>

          <!-- Rename / Edit Display Label -->
          <div class="ed-form-group" style="margin: 6px 0 10px 0;">
            <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:4px;">
              <label class="ed-label" for="ed-obj-name-input" style="margin:0;">🏷️ Tên Hiển Thị / Biển Tên 3D</label>
            </div>
            <input type="text" id="ed-obj-name-input" class="ed-input" maxlength="120" placeholder="Nhập tên mới cho công trình...">
          </div>

          <!-- Snap to Vehicle Button -->
          <div class="ed-quick-actions">
            <button id="btn-snap-car" class="ed-action-btn primary-action" title="Đưa công trình ngay lập tức đến vị trí nhân vật đang đứng">
              📍 Đặt Vào Vị Trí Nhân Vật
            </button>
            <button id="btn-view-obj" class="ed-action-btn" title="Đưa nhân vật tới công trình">
              🎯 Bay Tới Công Trình
            </button>
          </div>

          <!-- X Coordinate (Left / Right) -->
          <div class="ed-slider-block">
            <div class="slider-header">
              <span class="slider-title">↔️ Tọa độ X (Trái / Phải)</span>
              <span class="slider-val"><b id="val-x">0.0</b> m</span>
            </div>
            <div class="slider-row">
              <button class="step-btn" data-axis="x" data-delta="-5">-5m</button>
              <button class="step-btn" data-axis="x" data-delta="-1">-1m</button>
              <input type="range" id="slider-x" class="ed-slider" min="-300" max="300" step="0.5" value="0">
              <button class="step-btn" data-axis="x" data-delta="1">+1m</button>
              <button class="step-btn" data-axis="x" data-delta="5">+5m</button>
            </div>
          </div>

          <!-- Z Coordinate (Forward / Backward) -->
          <div class="ed-slider-block">
            <div class="slider-header">
              <span class="slider-title">↕️ Tọa độ Z (Lên / Xuống)</span>
              <span class="slider-val"><b id="val-z">0.0</b> m</span>
            </div>
            <div class="slider-row">
              <button class="step-btn" data-axis="z" data-delta="-5">-5m</button>
              <button class="step-btn" data-axis="z" data-delta="-1">-1m</button>
              <input type="range" id="slider-z" class="ed-slider" min="-300" max="300" step="0.5" value="0">
              <button class="step-btn" data-axis="z" data-delta="1">+1m</button>
              <button class="step-btn" data-axis="z" data-delta="5">+5m</button>
            </div>
          </div>

          <!-- Rotation Y -->
          <div class="ed-slider-block">
            <div class="slider-header">
              <span class="slider-title">🔄 Góc Xoay (Rotation)</span>
              <span class="slider-val"><b id="val-rot">0</b>°</span>
            </div>
            <div class="slider-row">
              <button class="step-btn" data-axis="rot" data-delta="-45">-45°</button>
              <button class="step-btn" data-axis="rot" data-delta="-1">-1°</button>
              <input type="range" id="slider-rot" class="ed-slider" min="-180" max="180" step="1" value="0">
              <button class="step-btn" data-axis="rot" data-delta="1">+1°</button>
              <button class="step-btn" data-axis="rot" data-delta="45">+45°</button>
            </div>
          </div>

          <!-- Height Y -->
          <div class="ed-slider-block">
            <div class="slider-header">
              <span class="slider-title">⏫ Cao Độ Y (Mặt đất)</span>
              <span class="slider-val"><b id="val-y">0.0</b> m</span>
            </div>
            <div class="slider-row">
              <button class="step-btn" data-axis="y" data-delta="-0.5">-0.5m</button>
              <input type="range" id="slider-y" class="ed-slider" min="-2" max="15" step="0.1" value="0">
              <button class="step-btn" data-axis="y" data-delta="0.5">+0.5m</button>
            </div>
          </div>

          <!-- Building Floors / Levels Controls (Sửa Số Tầng) -->
          <div id="ed-floors-container" class="ed-slider-block ed-floors-block">
            <div class="slider-header">
              <span class="slider-title">🏢 Số Tầng Tòa Nhà (Levels)</span>
              <span class="slider-val"><b id="val-floors">3</b> Tầng (<span id="val-bld-height">10.5</span>m)</span>
            </div>
            <div class="slider-row">
              <button id="btn-floor-minus" class="step-btn">-1 Tầng</button>
              <input type="range" id="slider-floors" class="ed-slider" min="1" max="20" step="1" value="3">
              <button id="btn-floor-plus" class="step-btn">+1 Tầng</button>
            </div>
          </div>

          <!-- Tree Specific Edit Controls (Chỉ hiện khi chọn Cây) -->
          <div id="ed-tree-edit-container" class="ed-slider-block hidden" style="border-left: 3px solid #10b981; padding-left: 8px;">
            <div class="slider-header">
              <span class="slider-title">🌲 Loại & Kích Thước Cây</span>
              <span class="slider-val"><b id="val-edit-tree-scale">1.0</b>x</span>
            </div>
            <div class="ed-form-group" style="margin: 4px 0;">
              <label class="ed-label">Đổi kiểu cây:</label>
              <select id="ed-change-tree-type" class="ed-select">
                <option value="banyan">🌳 Cây Đa Búp Đỏ (Cổ thụ)</option>
                <option value="staked">🌱 Cây Non Cọc Chống</option>
                <option value="flamboyant">🌺 Cây Phượng Vĩ (Hoa đỏ)</option>
                <option value="shade">🌿 Cây Xà Cừ / Bàng</option>
                <option value="palm">🌴 Cây Cọ Cảnh</option>
                <option value="bush">🌸 Bụi Hoa Ngũ Sắc</option>
              </select>
            </div>
            <div class="slider-row">
              <button id="btn-edit-scale-minus" class="step-btn">-0.2x</button>
              <input type="range" id="slider-edit-tree-scale" class="ed-slider" min="0.5" max="3.0" step="0.1" value="1.0">
              <button id="btn-edit-scale-plus" class="step-btn">+0.2x</button>
            </div>
          </div>

          <!-- Delete custom building button (only visible if custom building selected) -->
          <button id="btn-delete-custom-bld" class="ed-danger-btn hidden" title="Xóa tòa nhà do bạn tạo này">
            🗑️ Xóa Tòa Nhà Này
          </button>
        </div>

        <!-- ================= TAB 2: THÊM TÒA NHÀ MỚI ================= -->
        <div id="tab-pane-add-bld" class="tab-pane hidden">
          <div class="ed-sub-card">
            <h4 class="ed-card-heading">🏗️ Đặt Tòa Nhà Mới Tại Vị Trí Nhân Vật</h4>
            <div class="ed-form-group">
              <label class="ed-label">Tên tòa nhà:</label>
              <input type="text" id="add-bld-name" class="ed-input" value="Nhà Thực Hành Mới" placeholder="VD: Giảng đường A12, Căng tin...">
            </div>
            <div class="ed-form-grid">
              <div class="ed-form-group">
                <label class="ed-label">Số tầng:</label>
                <input type="number" id="add-bld-levels" class="ed-input" min="1" max="15" value="3">
              </div>
              <div class="ed-form-group">
                <label class="ed-label">Rộng (m):</label>
                <input type="number" id="add-bld-width" class="ed-input" min="8" max="60" value="24">
              </div>
              <div class="ed-form-group">
                <label class="ed-label">Sâu (m):</label>
                <input type="number" id="add-bld-depth" class="ed-input" min="8" max="60" value="14">
              </div>
            </div>
            <div class="ed-form-group">
              <label class="ed-label">Kiểu kiến trúc:</label>
              <select id="add-bld-style" class="ed-select">
                <option value="modern">🏛️ Giảng đường hiện đại (Trắng kem & viền đỏ)</option>
                <option value="ktx">🏫 Ký túc xá (Xanh dương TNUT & chỉ phào trắng)</option>
                <option value="brick">🏛️ Khối gạch đỏ truyền thống</option>
                <option value="glass">🏙️ Văn phòng kính cao cấp</option>
                <option value="workshop">🏭 Xưởng thực hành / Nhà vòm</option>
              </select>
            </div>
            <button id="btn-create-bld" class="ed-action-btn primary-action full-width" style="margin-top: 8px;">
              🏗️ Đặt Tòa Nhà Tại Vị Trí Nhân Vật
            </button>
          </div>
        </div>

        <!-- ================= TAB 3: TRỒNG & QUẢN LÝ CÂY CỐI ================= -->
        <div id="tab-pane-tree" class="tab-pane hidden">
          <div class="ed-sub-card">
            <h4 class="ed-card-heading">🌲 Thêm Cây Cối & Cảnh Quan</h4>
            <p class="ed-desc">Tự do trồng cây cổ thụ bóng mát, cây non cọc chống, phượng vĩ hoặc cây cảnh quanh khuôn viên.</p>

            <div class="ed-road-status-bar" style="margin-bottom:8px;">
              <span id="tree-status-badge" class="road-badge-idle">🌱 Đang có: <b id="count-custom-trees">0</b> cây tự trồng</span>
            </div>

            <!-- Planting Actions -->
            <div class="ed-quick-actions" style="margin-bottom: 8px;">
              <button id="btn-plant-tree-car" class="ed-action-btn primary-action" style="flex:1;">
                🚶 Trồng Tại Đây [T]
              </button>
              <button id="btn-toggle-click-plant" class="ed-action-btn" style="flex:1;" title="Bật chế độ nhấp chuột trực tiếp lên bản đồ 3D để trồng cây">
                🎯 Click Chuột Trồng
              </button>
            </div>

            <div id="click-plant-hint" class="ed-hotkeys-hint hidden" style="color:#10b981; font-weight:700; margin-bottom:8px; border:1px solid #10b981; background:rgba(16,185,129,0.1);">
              🟢 Đang bật Click: Nhấp chuột lên bản đồ 3D để trồng cây!
            </div>

            <!-- Tree Type Selector Grid -->
            <label class="ed-label">CHỌN LOẠI CÂY TRỒNG:</label>
            <div class="ed-tree-type-grid">
              <button class="ed-tree-btn selected" data-type="banyan">
                <span class="ed-tree-btn-icon">🌳</span>
                <div>
                  <div>Cây Đa Búp Đỏ</div>
                  <small style="color:#94a3b8;font-size:0.62rem;">Đại thụ cổ thụ</small>
                </div>
              </button>
              <button class="ed-tree-btn" data-type="staked">
                <span class="ed-tree-btn-icon">🌱</span>
                <div>
                  <div>Cây Non Cọc Chống</div>
                  <small style="color:#94a3b8;font-size:0.62rem;">Khung chống 3 chân</small>
                </div>
              </button>
              <button class="ed-tree-btn" data-type="flamboyant">
                <span class="ed-tree-btn-icon">🌺</span>
                <div>
                  <div>Cây Phượng Vĩ</div>
                  <small style="color:#94a3b8;font-size:0.62rem;">Hoa đỏ sân trường</small>
                </div>
              </button>
              <button class="ed-tree-btn" data-type="shade">
                <span class="ed-tree-btn-icon">🌿</span>
                <div>
                  <div>Cây Xà Cừ / Bàng</div>
                  <small style="color:#94a3b8;font-size:0.62rem;">Tán tròn bóng mát</small>
                </div>
              </button>
              <button class="ed-tree-btn" data-type="palm">
                <span class="ed-tree-btn-icon">🌴</span>
                <div>
                  <div>Cây Cọ Cảnh</div>
                  <small style="color:#94a3b8;font-size:0.62rem;">Dọc đại lộ đón tiếp</small>
                </div>
              </button>
              <button class="ed-tree-btn" data-type="bush">
                <span class="ed-tree-btn-icon">🌸</span>
                <div>
                  <div>Bụi Hoa Ngũ Sắc</div>
                  <small style="color:#94a3b8;font-size:0.62rem;">Tiểu cảnh vỉa hè</small>
                </div>
              </button>
            </div>

            <!-- Tree Scale (Kích thước) -->
            <div class="ed-slider-block" style="margin-top:6px;">
              <div class="slider-header">
                <span class="slider-title">📏 Kích thước / Tỉ lệ cây:</span>
                <span class="slider-val"><b id="val-plant-tree-scale">1.0</b>x</span>
              </div>
              <div class="slider-row">
                <button id="btn-scale-minus" class="step-btn">-0.2x</button>
                <input type="range" id="slider-plant-tree-scale" class="ed-slider" min="0.5" max="2.5" step="0.1" value="1.0">
                <button id="btn-scale-plus" class="step-btn">+0.2x</button>
              </div>
            </div>

            <!-- Tree Planter Pit Option -->
            <div class="ed-form-group" style="margin-top: 6px;">
              <label style="display:flex; align-items:center; gap:8px; font-size:0.75rem; color:#cbd5e1; cursor:pointer;">
                <input type="checkbox" id="chk-plant-tree-pit" checked style="accent-color:#10b981; width:16px; height:16px;">
                <span>Kèm bồn cây vỉa hè & đất mùn (1.2m x 1.2m)</span>
              </label>
            </div>

            <!-- Manage Trees Section -->
            <div style="border-top: 1px solid rgba(255,255,255,0.1); margin-top: 10px; padding-top: 8px;">
              <label class="ed-label">QUẢN LÝ CÂY ĐÃ TRỒNG:</label>
              <div style="display:flex; gap:6px; margin-bottom:8px;">
                <select id="ed-tree-select" class="ed-select" style="flex:1;">
                  <option value="">-- Chọn cây để sửa/xóa --</option>
                </select>
                <button id="btn-teleport-to-tree" class="step-btn" title="Đưa nhân vật tới cây đang chọn">🎯 Bay Tới</button>
              </div>
              <div style="display:flex; gap:6px;">
                <button id="btn-delete-selected-tree" class="ed-danger-btn" style="flex:1; margin:0;" title="Xóa cây đang chọn">
                  🗑️ Xóa Cây Này
                </button>
                <button id="btn-clear-all-trees" class="ed-secondary-btn" style="flex:1;" title="Xóa toàn bộ cây tự trồng">
                  🧹 Xóa Hết Cây
                </button>
              </div>

              <!-- Selected Tree Dedicated Action Card in Tab 3 -->
              <div id="tree-selected-card" class="hidden" style="background: rgba(16, 185, 129, 0.08); border: 1px solid rgba(16, 185, 129, 0.35); border-radius: 8px; padding: 10px; margin-top: 10px;">
                <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 6px;">
                  <span style="font-weight: 700; color: #10b981; font-size: 0.82rem;" id="tree-card-title">🌳 Cây Đang Chọn</span>
                  <span style="font-size: 0.72rem; color: #94a3b8;" id="tree-card-coords">X: 0 | Z: 0</span>
                </div>
                
                <!-- D-pad / Nudge Buttons -->
                <div style="margin-bottom: 8px;">
                  <label class="ed-label" style="margin-bottom: 4px;">Dịch Chuyển Vị Trí Cây (Nudge):</label>
                  <div style="display: grid; grid-template-columns: repeat(4, 1fr); gap: 4px;">
                    <button class="step-btn tree-nudge-btn" data-tree-axis="x" data-tree-delta="-1">◀ -1m X</button>
                    <button class="step-btn tree-nudge-btn" data-tree-axis="x" data-tree-delta="1">+1m X ▶</button>
                    <button class="step-btn tree-nudge-btn" data-tree-axis="z" data-tree-delta="-1">▲ -1m Z</button>
                    <button class="step-btn tree-nudge-btn" data-tree-axis="z" data-tree-delta="1">+1m Z ▼</button>
                  </div>
                  <div style="display: grid; grid-template-columns: repeat(2, 1fr); gap: 4px; margin-top: 4px;">
                    <button class="step-btn tree-nudge-btn" data-tree-axis="rot" data-tree-delta="-15">🔄 Xoay -15°</button>
                    <button class="step-btn tree-nudge-btn" data-tree-axis="rot" data-tree-delta="15">🔄 Xoay +15°</button>
                  </div>
                </div>

                <!-- Change Type & Scale in Tree Tab -->
                <div class="ed-form-group" style="margin-bottom: 6px;">
                  <label class="ed-label">Đổi kiểu cây:</label>
                  <select id="ed-tree-card-type" class="ed-select">
                    <option value="banyan">🌳 Cây Đa Búp Đỏ (Cổ thụ)</option>
                    <option value="staked">🌱 Cây Non Cọc Chống</option>
                    <option value="flamboyant">🌺 Cây Phượng Vĩ (Hoa đỏ)</option>
                    <option value="shade">🌿 Cây Xà Cừ / Bàng</option>
                    <option value="palm">🌴 Cây Cọ Cảnh</option>
                    <option value="bush">🌸 Bụi Hoa Ngũ Sắc</option>
                  </select>
                </div>

                <div class="ed-slider-block" style="margin-bottom: 8px;">
                  <div class="slider-header">
                    <span class="slider-title">Kích thước cây:</span>
                    <span class="slider-val"><b id="val-tree-card-scale">1.0</b>x</span>
                  </div>
                  <div class="slider-row">
                    <button id="btn-tree-card-scale-minus" class="step-btn">-0.2x</button>
                    <input type="range" id="slider-tree-card-scale" class="ed-slider" min="0.5" max="3.0" step="0.1" value="1.0">
                    <button id="btn-tree-card-scale-plus" class="step-btn">+0.2x</button>
                  </div>
                </div>

                <div style="display: flex; gap: 6px;">
                  <button id="btn-tree-card-snap-car" class="step-btn" style="flex: 1;" title="Dời cây này về vị trí nhân vật đang đứng">🚶 Đặt tại đây</button>
                  <button id="btn-tree-card-teleport" class="step-btn" style="flex: 1;" title="Đưa nhân vật đến vị trí cây này">🎯 Bay tới</button>
                  <button id="btn-tree-card-del" class="ed-danger-btn" style="flex: 1; margin: 0;" title="Xóa cây này">🗑️ Xóa</button>
                </div>
              </div>
            </div>
          </div>
        </div>

        <!-- ================= TAB 4: KẺ TUYẾN ĐƯỜNG MỚI ================= -->
        <div id="tab-pane-road" class="tab-pane hidden">
          <div class="ed-sub-card">
            <h4 class="ed-card-heading">🛣️ Ghi Mốc Tuyến Đường</h4>
            <p class="ed-desc">Di chuyển dọc tuyến đường thực tế để tự động cắm mốc định hình con đường.</p>

            <div class="ed-road-status-bar">
              <span id="road-status-badge" class="road-badge-idle">⚪ Chưa bắt đầu ghi</span>
              <span id="road-waypoint-count">📍 Đã ghi: <b>0</b> mốc</span>
            </div>

            <div class="ed-quick-actions" style="margin: 8px 0;">
              <button id="btn-toggle-record-road" class="ed-action-btn primary-action">
                🔴 Bắt Đầu Ghi Mốc Đường
              </button>
              <button id="btn-manual-waypoint" class="ed-action-btn" title="Ghim mốc thủ công tại vị trí nhân vật ngay lúc này">
                📍 Ghim Mốc [P]
              </button>
            </div>

            <div class="ed-quick-actions" style="margin-bottom: 8px;">
              <button id="btn-undo-waypoint" class="ed-secondary-btn" title="Xóa mốc vừa ghim">↩️ Xóa Mốc Trước</button>
              <button id="btn-clear-waypoints" class="ed-secondary-btn" title="Xóa toàn bộ mốc đang ghim">🧹 Xóa Toàn Bộ Mốc</button>
            </div>

            <div class="ed-form-group">
              <label class="ed-label">Tên tuyến đường:</label>
              <input type="text" id="add-road-name" class="ed-input" value="Đường nội bộ mới">
            </div>

            <div class="ed-form-grid">
              <div class="ed-form-group">
                <label class="ed-label">Bề rộng:</label>
                <select id="add-road-width" class="ed-select">
                  <option value="4">4m (Đường dạo bộ)</option>
                  <option value="6" selected>6m (Đường nội bộ)</option>
                  <option value="8">8m (Đường 2 làn xe)</option>
                  <option value="12">12m (Đại lộ chính)</option>
                </select>
              </div>
              <div class="ed-form-group">
                <label class="ed-label">Mặt đường:</label>
                <select id="add-road-material" class="ed-select">
                  <option value="concrete" selected>Bê tông xám</option>
                  <option value="asphalt">Nhựa Asphalt</option>
                </select>
              </div>
            </div>

            <button id="btn-finish-road" class="ed-action-btn primary-action full-width" style="margin-top: 10px;">
              🛣️ Hoàn Tất & Sinh Mặt Đường 3D
            </button>
          </div>
        </div>

        <!-- Keyboard Shortcut Hint -->
        <div class="ed-hotkeys-hint">
          ⌨️ <b>Phím tắt:</b> [I/K/J/L]: Dịch | [U/O]: Xoay 1° | [T]: Trồng Cây Tại Đây | [P]: Ghim Mốc | [E]: Bật/Tắt
        </div>

        <!-- Bottom Actions -->
        <div class="ed-footer-actions">
          <button id="btn-reset-pos" class="ed-secondary-btn" title="Khôi phục vị trí mặc định của đối tượng">
            🔄 Đặt Lại
          </button>
          <button id="btn-save-config" class="ed-primary-btn">Lưu</button>
        </div>

        <div id="ed-status" class="ed-status" role="status" aria-live="polite">Đang kết nối SQLite…</div>
      </div>
    `;

    this.bindEvents(panel);
  }

  buildSelectOptionsHtml() {
    const option = (id, name) => {
      const escape = value => String(value ?? '').replaceAll('&', '&amp;').replaceAll('<', '&lt;')
        .replaceAll('>', '&gt;').replaceAll('"', '&quot;');
      return `<option value="${escape(id)}" ${id === this.selectedKey ? 'selected' : ''}>${escape(name)}</option>`;
    };
    const specialKeys = [
      ...Object.keys(this.editableObjects).filter(key => key.startsWith('mai-che-ktx-')),
      'soccer-pitches', 'basketball-court', 'pickleball-courts',
      'nha-de-xe-phan-tang', 'nha-de-xe-mai-ton-do-thu-vien', 'monument-du-bi-bo-tuc', 'hoi-truong-lon',
      'nha-hieu-bo', 'toa-thi-nghiem', 'toa-a16', 'dai-phun-nuoc', 'tuong-bao-tnut',
      'nha-bao-ve-cong-tay-k6', 'nha-de-xe-ben-trai-cong-tay', 'bac-thang-canh-quan-khu-a'
    ];
    const gateKeys = ['gate-main', 'gate-south', 'gate-west'];

    let gatesHtml = '<optgroup label="⛩️ Cổng Trường TNUT (3 Cổng)">';
    gateKeys.forEach(k => {
      const item = this.editableObjects[k];
      if (item) {
        gatesHtml += option(k, item.name);
      }
    });
    gatesHtml += '</optgroup>';

    let specialHtml = '<optgroup label="🌟 Công trình chính & Cảnh quan">';
    specialKeys.forEach(k => {
      const item = this.editableObjects[k];
      if (item) {
        specialHtml += option(k, item.name);
      }
    });
    specialHtml += '</optgroup>';

    let ktxOptions = '<optgroup label="🏫 Ký Túc Xá TNUT">';
    let bldOptions = '<optgroup label="🎓 Giảng Đường & Thư Viện">';
    let customOptions = '<optgroup label="🏗️ Tòa Nhà Do Bạn Tạo">';
    let treeOptions = '<optgroup label="🌲 Cây Cối Tự Trồng">';
    let hasCustom = false;
    let hasTrees = false;

    Object.keys(this.editableObjects).forEach(k => {
      if (specialKeys.includes(k) || gateKeys.includes(k)) return;
      const item = this.editableObjects[k];
      if (item.isTree) {
        treeOptions += option(k, item.name);
        hasTrees = true;
      } else if (item.isCustom) {
        customOptions += option(k, item.name);
        hasCustom = true;
      } else if (item.name && item.name.includes('Ký túc xá')) {
        ktxOptions += option(k, item.name);
      } else {
        bldOptions += option(k, item.name);
      }
    });
    ktxOptions += '</optgroup>';
    bldOptions += '</optgroup>';
    customOptions += '</optgroup>';
    treeOptions += '</optgroup>';

    return gatesHtml + specialHtml + ktxOptions + bldOptions + (hasCustom ? customOptions : '') + (hasTrees ? treeOptions : '');
  }

  refreshSelectDropdown() {
    const sel = document.getElementById('ed-obj-select');
    if (sel) {
      sel.innerHTML = this.buildSelectOptionsHtml();
      sel.value = this.selectedKey;
    }
  }

  bindEvents(panel) {
    document.getElementById('ed-close-btn').onclick = () => this.close();

    // Tab buttons
    panel.querySelectorAll('.ed-tab-btn').forEach(btn => {
      btn.onclick = () => {
        const tab = btn.dataset.tab;
        this.switchTab(tab);
      };
    });

    // Object select
    const objSelect = document.getElementById('ed-obj-select');
    objSelect.onchange = (e) => {
      this.selectedKey = e.target.value;
      this.updateControlsForSelection();
    };

    // Rename Object / 3D Label
    const inputName = document.getElementById('ed-obj-name-input');
    inputName.oninput = event => {
      if (!event.isComposing) this.updateObjectName(this.selectedKey, inputName.value.trim());
    };
    inputName.oncompositionend = () => this.updateObjectName(this.selectedKey, inputName.value.trim());
    inputName.onblur = () => { inputName.value = this.getSelected()?.name ?? ''; };

    // Sliders
    const sX = document.getElementById('slider-x');
    const sZ = document.getElementById('slider-z');
    const sRot = document.getElementById('slider-rot');
    const sY = document.getElementById('slider-y');
    const sFloors = document.getElementById('slider-floors');

    sX.oninput = () => this.applyOffset('x', parseFloat(sX.value));
    sZ.oninput = () => this.applyOffset('z', parseFloat(sZ.value));
    sRot.oninput = () => this.applyOffset('rot', parseFloat(sRot.value));
    sY.oninput = () => this.applyOffset('y', parseFloat(sY.value));
    sFloors.oninput = () => this.applyBuildingLevels(this.getSelected(), parseInt(sFloors.value), true);

    // Floor step buttons
    document.getElementById('btn-floor-minus').onclick = () => {
      const item = this.getSelected();
      if (!item) return;
      const cur = item.levels || 3;
      this.applyBuildingLevels(item, Math.max(1, cur - 1), true);
    };
    document.getElementById('btn-floor-plus').onclick = () => {
      const item = this.getSelected();
      if (!item) return;
      const cur = item.levels || 3;
      this.applyBuildingLevels(item, Math.min(25, cur + 1), true);
    };

    // Step buttons
    panel.querySelectorAll('.step-btn[data-axis]').forEach(btn => {
      btn.onclick = () => {
        const axis = btn.dataset.axis;
        const delta = parseFloat(btn.dataset.delta);
        this.stepOffset(axis, delta);
      };
    });

    // Snap to Car
    document.getElementById('btn-snap-car').onclick = () => this.snapToCar();

    // Teleport Car to Object
    document.getElementById('btn-view-obj').onclick = () => this.teleportCarToObject();

    // Delete custom building
    document.getElementById('btn-delete-custom-bld').onclick = () => this.deleteSelectedCustomBuilding();

    // Reset
    document.getElementById('btn-reset-pos').onclick = () => this.resetSelection();

    document.getElementById('btn-save-config').onclick = () => {
      this.savePositions();
      this.sync?.flush();
    };

    // TAB 1 Tree Controls
    const sliderTreeScale = document.getElementById('slider-edit-tree-scale');
    if (sliderTreeScale) {
      sliderTreeScale.oninput = () => {
        const item = this.getSelected();
        if (item && item.isTree) {
          this.applyTreeScale(item, parseFloat(sliderTreeScale.value));
        }
      };
    }
    const btnScaleMinus = document.getElementById('btn-edit-scale-minus');
    if (btnScaleMinus) {
      btnScaleMinus.onclick = () => {
        const item = this.getSelected();
        if (item && item.isTree) {
          const cur = item.scale || 1.0;
          this.applyTreeScale(item, Math.max(0.4, Number((cur - 0.2).toFixed(1))));
          if (sliderTreeScale) sliderTreeScale.value = item.scale;
        }
      };
    }
    const btnScalePlus = document.getElementById('btn-edit-scale-plus');
    if (btnScalePlus) {
      btnScalePlus.onclick = () => {
        const item = this.getSelected();
        if (item && item.isTree) {
          const cur = item.scale || 1.0;
          this.applyTreeScale(item, Math.min(3.0, Number((cur + 0.2).toFixed(1))));
          if (sliderTreeScale) sliderTreeScale.value = item.scale;
        }
      };
    }
    const typeSelect = document.getElementById('ed-change-tree-type');
    if (typeSelect) {
      typeSelect.onchange = () => {
        const item = this.getSelected();
        if (item && item.isTree) {
          this.changeTreeType(item, typeSelect.value);
        }
      };
    }

    // TAB 2: Add Building
    document.getElementById('btn-create-bld').onclick = () => {
      const name = document.getElementById('add-bld-name').value.trim() || 'Tòa nhà mới';
      const levels = parseInt(document.getElementById('add-bld-levels').value) || 3;
      const width = parseFloat(document.getElementById('add-bld-width').value) || 24;
      const depth = parseFloat(document.getElementById('add-bld-depth').value) || 14;
      const style = document.getElementById('add-bld-style').value;

      this.createCustomBuildingAtCar(name, levels, width, depth, style);
    };

    // TAB 3: Tree Studio
    document.getElementById('btn-plant-tree-car').onclick = () => this.plantTreeAtCar();

    const btnClickPlant = document.getElementById('btn-toggle-click-plant');
    const clickPlantHint = document.getElementById('click-plant-hint');
    if (btnClickPlant) {
      btnClickPlant.onclick = () => {
        this.isClickPlantingTree = !this.isClickPlantingTree;
        btnClickPlant.classList.toggle('tree-planting-mode-active', this.isClickPlantingTree);
        if (clickPlantHint) clickPlantHint.classList.toggle('hidden', !this.isClickPlantingTree);
        this.showToast(this.isClickPlantingTree ? '🟢 Đã BẬT Click Chuột Trồng Cây' : '⚪ Đã TẮT Click Chuột Trồng Cây');
      };
    }

    panel.querySelectorAll('.ed-tree-btn[data-type]').forEach(btn => {
      btn.onclick = () => {
        panel.querySelectorAll('.ed-tree-btn[data-type]').forEach(b => b.classList.remove('selected'));
        btn.classList.add('selected');
        this.plantTreeType = btn.dataset.type;
        this.showToast(`Đã chọn: ${this.getTreeTypeName(this.plantTreeType)}`);
      };
    });

    const plantScaleSlider = document.getElementById('slider-plant-tree-scale');
    const plantScaleVal = document.getElementById('val-plant-tree-scale');
    if (plantScaleSlider) {
      plantScaleSlider.oninput = () => {
        this.plantTreeScale = parseFloat(plantScaleSlider.value);
        if (plantScaleVal) plantScaleVal.textContent = this.plantTreeScale.toFixed(1);
      };
    }
    const btnPlScaleMinus = document.getElementById('btn-scale-minus');
    if (btnPlScaleMinus) {
      btnPlScaleMinus.onclick = () => {
        this.plantTreeScale = Math.max(0.4, Number((this.plantTreeScale - 0.2).toFixed(1)));
        if (plantScaleSlider) plantScaleSlider.value = this.plantTreeScale;
        if (plantScaleVal) plantScaleVal.textContent = this.plantTreeScale.toFixed(1);
      };
    }
    const btnPlScalePlus = document.getElementById('btn-scale-plus');
    if (btnPlScalePlus) {
      btnPlScalePlus.onclick = () => {
        this.plantTreeScale = Math.min(2.5, Number((this.plantTreeScale + 0.2).toFixed(1)));
        if (plantScaleSlider) plantScaleSlider.value = this.plantTreeScale;
        if (plantScaleVal) plantScaleVal.textContent = this.plantTreeScale.toFixed(1);
      };
    }

    const chkPit = document.getElementById('chk-plant-tree-pit');
    if (chkPit) {
      chkPit.onchange = (e) => {
        this.plantTreeHasPit = e.target.checked;
      };
    }

    const treeSelect = document.getElementById('ed-tree-select');
    if (treeSelect) {
      treeSelect.onchange = (e) => {
        if (!e.target.value) return;
        this.selectedKey = e.target.value;
        this.updateControlsForSelection();
        this.refreshSelectDropdown();
      };
    }

    const btnTeleportTree = document.getElementById('btn-teleport-to-tree');
    if (btnTeleportTree) {
      btnTeleportTree.onclick = () => {
        const item = this.getSelected();
        if (!item || !item.isTree) {
          this.showToast('⚠️ Vui lòng chọn 1 cây trong danh sách trước');
          return;
        }
        this.teleportCarToObject();
      };
    }

    const btnDelTree = document.getElementById('btn-delete-selected-tree');
    if (btnDelTree) {
      btnDelTree.onclick = () => {
        const item = this.getSelected();
        if (!item || !item.isTree) {
          this.showToast('⚠️ Vui lòng chọn 1 cây trước khi xóa');
          return;
        }
        this.deleteCustomTree(item.id);
      };
    }

    const btnClearTrees = document.getElementById('btn-clear-all-trees');
    if (btnClearTrees) {
      btnClearTrees.onclick = () => this.clearAllCustomTrees();
    }

    // TAB 3: Tree Selected Card Controls (Nudge D-pad, Type, Scale, Actions)
    panel.querySelectorAll('.tree-nudge-btn').forEach(btn => {
      btn.onclick = () => {
        const axis = btn.dataset.treeAxis;
        const delta = parseFloat(btn.dataset.treeDelta);
        this.stepOffset(axis, delta);
      };
    });

    const sliderTreeCardScale = document.getElementById('slider-tree-card-scale');
    if (sliderTreeCardScale) {
      sliderTreeCardScale.oninput = () => {
        const item = this.getSelected();
        if (item && item.isTree) {
          const val = parseFloat(sliderTreeCardScale.value);
          this.applyTreeScale(item, val);
          const valEl = document.getElementById('val-tree-card-scale');
          if (valEl) valEl.textContent = val.toFixed(1);
        }
      };
    }

    const btnTreeCardScaleMinus = document.getElementById('btn-tree-card-scale-minus');
    if (btnTreeCardScaleMinus) {
      btnTreeCardScaleMinus.onclick = () => {
        const item = this.getSelected();
        if (item && item.isTree) {
          const cur = item.scale || 1.0;
          const next = Math.max(0.4, Number((cur - 0.2).toFixed(1)));
          this.applyTreeScale(item, next);
          if (sliderTreeCardScale) sliderTreeCardScale.value = next;
          const valEl = document.getElementById('val-tree-card-scale');
          if (valEl) valEl.textContent = next.toFixed(1);
        }
      };
    }

    const btnTreeCardScalePlus = document.getElementById('btn-tree-card-scale-plus');
    if (btnTreeCardScalePlus) {
      btnTreeCardScalePlus.onclick = () => {
        const item = this.getSelected();
        if (item && item.isTree) {
          const cur = item.scale || 1.0;
          const next = Math.min(3.0, Number((cur + 0.2).toFixed(1)));
          this.applyTreeScale(item, next);
          if (sliderTreeCardScale) sliderTreeCardScale.value = next;
          const valEl = document.getElementById('val-tree-card-scale');
          if (valEl) valEl.textContent = next.toFixed(1);
        }
      };
    }

    const treeCardTypeSelect = document.getElementById('ed-tree-card-type');
    if (treeCardTypeSelect) {
      treeCardTypeSelect.onchange = () => {
        const item = this.getSelected();
        if (item && item.isTree) {
          this.changeTreeType(item, treeCardTypeSelect.value);
        }
      };
    }

    const btnTreeCardSnap = document.getElementById('btn-tree-card-snap-car');
    if (btnTreeCardSnap) btnTreeCardSnap.onclick = () => this.snapToCar();

    const btnTreeCardTeleport = document.getElementById('btn-tree-card-teleport');
    if (btnTreeCardTeleport) btnTreeCardTeleport.onclick = () => this.teleportCarToObject();

    const btnTreeCardDel = document.getElementById('btn-tree-card-del');
    if (btnTreeCardDel) {
      btnTreeCardDel.onclick = () => {
        const item = this.getSelected();
        if (item && item.isTree) {
          this.deleteCustomTree(item.id);
        }
      };
    }

    // TAB 4: Road Studio
    document.getElementById('btn-toggle-record-road').onclick = () => this.toggleRoadRecording();
    document.getElementById('btn-manual-waypoint').onclick = () => this.addWaypointManual();
    document.getElementById('btn-undo-waypoint').onclick = () => this.undoLastWaypoint();
    document.getElementById('btn-clear-waypoints').onclick = () => this.clearAllWaypoints();
    for (const id of ['add-road-name', 'add-road-width', 'add-road-material']) {
      document.getElementById(id).addEventListener('input', () => this.saveRoadDraft());
    }
    document.getElementById('btn-finish-road').onclick = () => {
      const name = document.getElementById('add-road-name').value.trim() || 'Đường nội bộ mới';
      const width = parseFloat(document.getElementById('add-road-width').value) || 6.0;
      const isConcrete = document.getElementById('add-road-material').value === 'concrete';
      this.finishCustomRoad(name, width, isConcrete);
    };
  }

  switchTab(tabName) {
    this.activeTab = tabName;
    const panel = document.getElementById('campus-editor-panel');
    panel.querySelectorAll('.ed-tab-btn').forEach(btn => {
      btn.classList.toggle('active', btn.dataset.tab === tabName);
    });
    panel.querySelectorAll('.tab-pane').forEach(pane => {
      pane.classList.add('hidden');
    });

    const targetPane = document.getElementById(`tab-pane-${tabName}`);
    if (targetPane) targetPane.classList.remove('hidden');

    if (tabName === 'obj') {
      this.updateControlsForSelection();
    } else if (tabName === 'tree') {
      this.refreshTreeManageDropdown();
      this.updateTreeCountDisplay();
    }
  }

  toggle() {
    this.isOpen = !this.isOpen;
    this.waypointMarkers.forEach(marker => { marker.visible = this.isOpen || this.isRecordingRoad; });
    const panel = document.getElementById('campus-editor-panel');
    const btn = document.getElementById('btn-toggle-editor');
    if (this.isOpen) {
      panel.classList.remove('hidden');
      btn.classList.add('active');
      this.updateControlsForSelection();
    } else {
      panel.classList.add('hidden');
      btn.classList.remove('active');
      if (this.highlightBox) this.highlightBox.visible = false;
    }
  }

  close() {
    this.isOpen = false;
    this.waypointMarkers.forEach(marker => { marker.visible = this.isRecordingRoad; });
    document.getElementById('campus-editor-panel').classList.add('hidden');
    document.getElementById('btn-toggle-editor').classList.remove('active');
    if (this.highlightBox) this.highlightBox.visible = false;
  }

  getSelected() {
    return this.editableObjects[this.selectedKey];
  }

  updateControlsForSelection() {
    const item = this.getSelected();
    if (!item || !item.group) return;

    const grp = item.group;
    const posX = grp.position.x;
    const posY = grp.position.y;
    const posZ = grp.position.z;
    const rotDeg = Math.round((grp.rotation.y * 180) / Math.PI);

    document.getElementById('slider-x').value = posX;
    document.getElementById('slider-z').value = posZ;
    document.getElementById('slider-y').value = posY;
    document.getElementById('slider-rot').value = rotDeg;

    document.getElementById('val-x').textContent = posX.toFixed(1);
    document.getElementById('val-z').textContent = posZ.toFixed(1);
    document.getElementById('val-y').textContent = posY.toFixed(1);
    document.getElementById('val-rot').textContent = rotDeg;

    // Floor controls vs Tree controls
    const floorsContainer = document.getElementById('ed-floors-container');
    const treeContainer = document.getElementById('ed-tree-edit-container');
    const isTree = item.isTree || (grp.userData && grp.userData.isTree);
    const isBuilding = !isTree && (item.levels !== undefined || (grp.userData && grp.userData.isBuilding) || item.isCustom);

    if (floorsContainer) {
      floorsContainer.style.display = isBuilding ? 'flex' : 'none';
      if (isBuilding) {
        const curLevels = item.levels || (grp.userData && grp.userData.currentLevels) || 3;
        document.getElementById('slider-floors').value = curLevels;
        for (const id of ['slider-floors','btn-floor-minus','btn-floor-plus']) {
          document.getElementById(id).disabled = Boolean(item.fixedLevels);
        }
        document.getElementById('val-floors').textContent = curLevels;
        const height = grp.userData?.baseHeight ? grp.userData.baseHeight * grp.scale.y : curLevels * 3.5;
        document.getElementById('val-bld-height').textContent = height.toFixed(1);
      }
    }

    if (treeContainer) {
      treeContainer.style.display = isTree ? 'block' : 'none';
      if (isTree) {
        const curScale = item.scale || (grp.userData && grp.userData.treeScale) || 1.0;
        const slider = document.getElementById('slider-edit-tree-scale');
        const valSpan = document.getElementById('val-edit-tree-scale');
        const typeSelect = document.getElementById('ed-change-tree-type');
        if (slider) slider.value = curScale;
        if (valSpan) valSpan.textContent = curScale.toFixed(1);
        if (typeSelect && item.treeType) typeSelect.value = item.treeType;
      }
    }

    // Delete object button
    const delBtn = document.getElementById('btn-delete-custom-bld');
    if (delBtn) {
      delBtn.classList.remove('hidden');
      const shortName = item.name ? item.name.replace(/^[^\s]+\s/, '') : (isTree ? 'Cây Này' : 'Công Trình Này');
      delBtn.textContent = isTree ? `🗑️ Xóa Cây "${shortName}"` : `🗑️ Xóa / Ẩn "${shortName}"`;
    }

    // Name input
    const nameInput = document.getElementById('ed-obj-name-input');
    if (nameInput) {
      nameInput.value = item.name || '';
    }

    // Sync Tree Selected Card in Tab 3
    const treeCard = document.getElementById('tree-selected-card');
    if (treeCard) {
      if (isTree) {
        treeCard.classList.remove('hidden');
        const cardTitle = document.getElementById('tree-card-title');
        const cardCoords = document.getElementById('tree-card-coords');
        const cardType = document.getElementById('ed-tree-card-type');
        const cardScaleSlider = document.getElementById('slider-tree-card-scale');
        const cardScaleVal = document.getElementById('val-tree-card-scale');

        if (cardTitle) cardTitle.textContent = item.name || '🌳 Cây Đang Chọn';
        if (cardCoords) cardCoords.textContent = `X: ${posX.toFixed(1)} | Z: ${posZ.toFixed(1)}`;
        if (cardType && item.treeType) cardType.value = item.treeType;
        const curScale = item.scale || 1.0;
        if (cardScaleSlider) cardScaleSlider.value = curScale;
        if (cardScaleVal) cardScaleVal.textContent = curScale.toFixed(1);
      } else {
        treeCard.classList.add('hidden');
      }
    }

    // Sync tree select dropdown in Tab 3
    const treeSelect = document.getElementById('ed-tree-select');
    if (treeSelect && isTree) {
      treeSelect.value = item.id;
    }

    this.updateHighlightBox(grp);
  }

  updateObjectName(key, newName) {
    const item = this.editableObjects[key];
    if (!item || !newName || newName === item.name) return;
    try {
      const namesKey = 'tnut_campus_custom_names';
      const savedNames = JSON.parse(localStorage.getItem(namesKey) || '{}');
      savedNames[key] = newName;
      if (!this.saveEditorValue(namesKey, savedNames)) return;
    } catch {
      this.updateStatus('Không lưu được tên công trình.');
      return;
    }
    item.name = newName;
    if (item.group) {
      let sprite = item.group.userData && item.group.userData.floatingSprite;
      if (!sprite) {
        item.group.traverse(child => {
          if (child.isSprite && !sprite) sprite = child;
        });
      }
      if (sprite && sprite.material) {
        const texture = createFloatingLabelTexture(newName);
        sprite.material.map?.dispose();
        sprite.material.map = texture;
        sprite.material.needsUpdate = true;
      }
    }
    this.refreshSelectDropdown();
  }

  updateHighlightBox(group) {
    if (!this.highlightBox || !this.isOpen) return;

    const box = new THREE.Box3().setFromObject(group);
    if (box.isEmpty()) {
      this.highlightBox.visible = false;
      return;
    }

    const size = new THREE.Vector3();
    const center = new THREE.Vector3();
    box.getSize(size);
    box.getCenter(center);

    this.highlightBox.scale.set(Math.max(size.x + 2, 4), Math.max(size.y + 2, 3), Math.max(size.z + 2, 4));
    this.highlightBox.position.copy(center);
    this.highlightBox.visible = true;
  }

  applyOffset(axis, value) {
    const item = this.getSelected();
    if (!item || !item.group) return;

    const grp = item.group;
    if (axis === 'x') {
      grp.position.x = value;
      document.getElementById('val-x').textContent = value.toFixed(1);
    } else if (axis === 'z') {
      grp.position.z = value;
      document.getElementById('val-z').textContent = value.toFixed(1);
    } else if (axis === 'y') {
      grp.position.y = value;
      document.getElementById('val-y').textContent = value.toFixed(1);
    } else if (axis === 'rot') {
      grp.rotation.y = (value * Math.PI) / 180;
      document.getElementById('val-rot').textContent = Math.round(value);
    }

    if (item.isTree) {
      const rec = this.customTrees.find(t => t.id === item.id);
      if (rec) {
        rec.x = Number(grp.position.x.toFixed(1));
        rec.y = Number(grp.position.y.toFixed(1));
        rec.z = Number(grp.position.z.toFixed(1));
        rec.rotY = Number(grp.rotation.y.toFixed(3));
        this.saveCustomTrees();
      }
      const cardCoords = document.getElementById('tree-card-coords');
      if (cardCoords) cardCoords.textContent = `X: ${grp.position.x.toFixed(1)} | Z: ${grp.position.z.toFixed(1)}`;
    }

    this.updateHighlightBox(grp);
    this.savePositions();
  }

  stepOffset(axis, delta) {
    const item = this.getSelected();
    if (!item || !item.group) return;

    const grp = item.group;
    if (axis === 'x') {
      grp.position.x += delta;
      document.getElementById('slider-x').value = grp.position.x;
      document.getElementById('val-x').textContent = grp.position.x.toFixed(1);
    } else if (axis === 'z') {
      grp.position.z += delta;
      document.getElementById('slider-z').value = grp.position.z;
      document.getElementById('val-z').textContent = grp.position.z.toFixed(1);
    } else if (axis === 'y') {
      grp.position.y += delta;
      document.getElementById('slider-y').value = grp.position.y;
      document.getElementById('val-y').textContent = grp.position.y.toFixed(1);
    } else if (axis === 'rot') {
      let currentDeg = Math.round((grp.rotation.y * 180) / Math.PI);
      currentDeg = ((currentDeg + delta + 180) % 360) - 180;
      grp.rotation.y = (currentDeg * Math.PI) / 180;
      document.getElementById('slider-rot').value = currentDeg;
      document.getElementById('val-rot').textContent = currentDeg;
    }

    if (item.isTree) {
      const rec = this.customTrees.find(t => t.id === item.id);
      if (rec) {
        rec.x = Number(grp.position.x.toFixed(1));
        rec.y = Number(grp.position.y.toFixed(1));
        rec.z = Number(grp.position.z.toFixed(1));
        rec.rotY = Number(grp.rotation.y.toFixed(3));
        this.saveCustomTrees();
      }
      const cardCoords = document.getElementById('tree-card-coords');
      if (cardCoords) cardCoords.textContent = `X: ${grp.position.x.toFixed(1)} | Z: ${grp.position.z.toFixed(1)}`;
    }

    this.updateHighlightBox(grp);
    this.savePositions();
  }

  applyBuildingLevels(item, newLevels, save = true) {
    if (!item || !item.group) return;
    newLevels = item.fixedLevels ?? Math.max(1, Math.min(25, newLevels));

    item.levels = newLevels;
    const grp = item.group;

    const baseLevels = (grp.userData && grp.userData.baseLevels) || 3;
    const scaleY = newLevels / baseLevels;
    grp.scale.y = scaleY;

    if (grp.userData) {
      grp.userData.currentLevels = newLevels;
    }

    const floorsSlider = document.getElementById('slider-floors');
    const floorsValue = document.getElementById('val-floors');
    const heightValue = document.getElementById('val-bld-height');
    if (floorsSlider) floorsSlider.value = newLevels;
    if (floorsValue) floorsValue.textContent = newLevels;
    const height = grp.userData?.baseHeight ? grp.userData.baseHeight * scaleY : newLevels * 3.5;
    if (heightValue) heightValue.textContent = height.toFixed(1);

    this.updateHighlightBox(grp);
    if (save) {
      this.saveLevels();
      this.showToast(`🏢 Đã đổi "${item.name}" thành ${newLevels} tầng`);
    }
  }

  snapToCar() {
    const item = this.getSelected();
    if (!item || !item.group || !this.vehicle) return;

    const grp = item.group;
    grp.position.x = Number(this.vehicle.position.x.toFixed(1));
    grp.position.z = Number(this.vehicle.position.z.toFixed(1));
    grp.rotation.y = Number(this.vehicle.rotationY.toFixed(3));

    if (item.isTree) {
      const rec = this.customTrees.find(t => t.id === item.id);
      if (rec) {
        rec.x = grp.position.x;
        rec.z = grp.position.z;
        rec.rotY = grp.rotation.y;
        this.saveCustomTrees();
      }
    }

    this.updateControlsForSelection();
    this.savePositions();
    this.showToast(`Đã đặt "${item.name}" tại vị trí nhân vật: (${grp.position.x}, ${grp.position.z})`);
  }

  teleportCarToObject() {
    const item = this.getSelected();
    if (!item || !item.group || !this.vehicle) return;

    const grp = item.group;
    if (item.id === 'gate-west') {
      const outside = grp.localToWorld(new THREE.Vector3(18, 0, -34));
      this.vehicle.resetPosition(outside.x, outside.z);
      this.vehicle.rotationY = grp.rotation.y + Math.atan2(7, 48);
      this.showToast('Đứng bên kia đường, nhìn vào cổng Tây và mặt sau khu K');
      return;
    }
    if (item.id === 'gate-main') {
      const approach = grp.localToWorld(new THREE.Vector3(0, 0, 20));
      this.vehicle.resetPosition(approach.x, approach.z);
      this.vehicle.rotationY = grp.rotation.y + Math.PI;
      this.showToast('Đã tới trước cổng chính');
      return;
    }
    if (item.id === 'nha-de-xe-mai-ton-do-thu-vien') {
      this.vehicle.resetPosition(91.64, -80.92);
      this.vehicle.rotationY = Math.atan2(16.61, 15.17);
      this.showToast('Đã tới chân dốc nhà xe');
      return;
    }
    const travelled = this.onTravelTo?.(item.id);
    if (travelled) return;
    if (travelled === false) {
      this.showToast(`Chưa tìm được điểm đứng gần "${item.name}".`);
      return;
    }
    this.vehicle.position.x = grp.position.x;
    this.vehicle.position.z = grp.position.z + 15;
    this.vehicle.speed = 0;
    this.showToast(`Đã đưa nhân vật đến gần "${item.name}"`);
  }

  resetSelection() {
    const item = this.getSelected();
    if (!item || !item.group) return;

    const init = item.initialPos || { x: 0, y: 0, z: 0, rotY: 0 };
    item.group.position.set(init.x, init.y, init.z);
    item.group.rotation.y = init.rotY;

    if (item.group.userData && item.group.userData.baseLevels) {
      this.applyBuildingLevels(item, item.group.userData.baseLevels, true);
    }

    this.updateControlsForSelection();
    this.savePositions();
    this.showToast(`Đã khôi phục vị trí mặc định cho "${item.name}"`);
  }

  // ========================================================
  // ➕ CUSTOM BUILDING GENERATION
  // ========================================================
  createCustomBuildingAtCar(name, levels, width, depth, style) {
    if (!this.vehicle) return;
    const posX = Number(this.vehicle.position.x.toFixed(1));
    const posZ = Number(this.vehicle.position.z.toFixed(1));
    const rotY = Number(this.vehicle.rotationY.toFixed(3));

    const id = `custom-bld-${Date.now()}`;
    const bldData = {
      id,
      name,
      levels,
      width,
      depth,
      style,
      x: posX,
      y: 0,
      z: posZ,
      rotY: rotY
    };

    this.instantiateCustomBuilding(bldData, true);
    this.customBuildings.push(bldData);
    this.saveCustomBuildings();

    // Select this new building
    this.selectedKey = id;
    this.refreshSelectDropdown();
    this.switchTab('obj');
    this.showToast(`🎉 Đã thêm tòa nhà mới: "${name}" (${levels} tầng)`);
  }

  instantiateCustomBuilding(bldData, isNew = false) {
    const { id, name, levels, width, depth, style, x, y, z, rotY } = bldData;
    const height = levels * 3.5;

    const bGroup = new THREE.Group();
    bGroup.name = name;
    bGroup.position.set(x || 0, y || 0, z || 0);
    bGroup.rotation.y = rotY || 0;

    // Architectural Style Materials
    let wallColor = 0xf8fafc;
    let roofColor = 0xb91c1c;
    if (style === 'ktx') {
      wallColor = 0x1d4ed8; // TNUT Blue
      roofColor = 0x1e3a8a;
    } else if (style === 'brick') {
      wallColor = 0xb45309;
      roofColor = 0x7c2d12;
    } else if (style === 'glass') {
      wallColor = 0x0284c7;
      roofColor = 0x0369a1;
    } else if (style === 'workshop') {
      wallColor = 0x94a3b8;
      roofColor = 0x475569;
    }

    const wallMat = new THREE.MeshStandardMaterial({ color: wallColor, roughness: 0.6 });
    const roofMat = new THREE.MeshStandardMaterial({ color: roofColor, roughness: 0.5 });
    const ledgeMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.4 });
    const glassMat = new THREE.MeshStandardMaterial({ color: 0x38bdf8, roughness: 0.1, metalness: 0.85 });

    // Main body
    const bodyMesh = new THREE.Mesh(new THREE.BoxGeometry(width, height, depth), wallMat);
    bodyMesh.position.set(0, height / 2, 0);
    bodyMesh.castShadow = true;
    bodyMesh.receiveShadow = true;
    bGroup.add(bodyMesh);

    // Floor ledges
    for (let f = 1; f < levels; f++) {
      const ledge = new THREE.Mesh(new THREE.BoxGeometry(width + 0.4, 0.25, depth + 0.4), ledgeMat);
      ledge.position.set(0, f * 3.5, 0);
      bGroup.add(ledge);
    }

    // Windows
    const winCols = Math.max(2, Math.floor(width / 4));
    for (let f = 0; f < levels; f++) {
      for (let c = -Math.floor(winCols / 2); c <= Math.floor(winCols / 2); c++) {
        const win = new THREE.Mesh(new THREE.BoxGeometry(2.0, 1.6, 0.15), glassMat);
        win.position.set(c * (width / (winCols + 1)), f * 3.5 + 1.8, depth / 2 + 0.08);
        bGroup.add(win);
      }
    }

    // Roof: Hipped roof
    const roofHeight = 3.5;
    const roofGeo = new THREE.ConeGeometry(Math.max(width, depth) * 0.72, roofHeight, 4);
    const roofMesh = new THREE.Mesh(roofGeo, roofMat);
    roofMesh.rotation.y = Math.PI / 4;
    roofMesh.position.set(0, height + roofHeight / 2, 0);
    roofMesh.castShadow = true;
    bGroup.add(roofMesh);

    // Floating 3D label
    this.createFloatingLabel(bGroup, `🏢 ${name}`, 0, height + roofHeight + 3.0, 0);

    bGroup.userData = {
      bldId: id,
      name: name,
      baseHeight: height,
      baseLevels: levels,
      currentLevels: levels,
      isBuilding: true
    };

    this.scene.add(bGroup);

    this.editableObjects[id] = {
      id: id,
      name: `🏗️ ${name} (${levels} tầng)`,
      group: bGroup,
      initialPos: { x, y: y || 0, z, rotY },
      levels: levels,
      isCustom: true,
      customData: bldData
    };

    // Update minimap with newly added building
    if (this.minimap && this.minimap.mapData && this.minimap.mapData.buildings) {
      const hw = width / 2;
      const hd = depth / 2;
      this.minimap.mapData.buildings.push({
        id: id,
        name: name,
        isUniversity: true,
        points: [
          { x: x - hw, z: z - hd },
          { x: x + hw, z: z - hd },
          { x: x + hw, z: z + hd },
          { x: x - hw, z: z + hd },
          { x: x - hw, z: z - hd }
        ]
      });
    }
  }

  deleteSelectedCustomBuilding() {
    const item = this.getSelected();
    if (!item) return;

    if (item.isTree) {
      if (!window.confirm(`Bạn có chắc muốn xóa "${item.name}" không?`)) return;
      this.deleteCustomTree(item.id);
      return;
    }

    if (!window.confirm(`Bạn có chắc muốn xóa / ẩn "${item.name}" khỏi khuôn viên?`)) return;

    if (!item.isCustom) {
      const hiddenItems = JSON.parse(localStorage.getItem(this.hiddenStorageKey) || '[]');
      if (!hiddenItems.includes(item.id) && !this.saveEditorValue(this.hiddenStorageKey, [...hiddenItems, item.id])) return;
    }

    // Remove mesh from scene
    if (item.group) {
      item.group.visible = false;
      if (item.group.parent) {
        item.group.parent.remove(item.group);
      } else {
        this.scene.remove(item.group);
      }
    }

    if (item.isCustom) {
      // Remove from customBuildings array
      this.customBuildings = this.customBuildings.filter(b => b.id !== item.id);
      this.saveCustomBuildings();
      if (this.minimap && this.minimap.mapData && this.minimap.mapData.buildings) {
        this.minimap.mapData.buildings = this.minimap.mapData.buildings.filter(b => b.id !== item.id);
      }
    }

    // Remove from editableObjects
    delete this.editableObjects[item.id];

    // Select default object
    const remaining = Object.keys(this.editableObjects);
    this.selectedKey = remaining.length > 0 ? remaining[0] : null;
    this.refreshSelectDropdown();
    this.updateControlsForSelection();
    this.showToast(`🗑️ Đã xóa / ẩn "${item.name}"`);
  }

  // ========================================================
  // 🌲 TREE STUDIO (PLANT, EDIT, SCALE, DELETE TREES)
  // ========================================================
  getTreeTypeName(type) {
    switch (type) {
      case 'banyan': return '🌳 Cây Đa búp đỏ';
      case 'staked': return '🌱 Cây non có cọc';
      case 'flamboyant': return '🌺 Cây Phượng Vĩ';
      case 'shade': return '🌿 Cây Xà Cừ / Bàng';
      case 'palm': return '🌴 Cây Cọ Cảnh';
      case 'bush': return '🌸 Bụi Hoa Ngũ Sắc';
      default: return '🌳 Cây Cảnh';
    }
  }

  plantTreeAtCar() {
    if (!this.vehicle) return;
    const carPos = this.vehicle.getPosition ? this.vehicle.getPosition() : this.vehicle.position;
    const rotY = this.vehicle.getRotation ? this.vehicle.getRotation() : 0;
    this.plantCustomTreeAt(carPos.x, carPos.y || 0, carPos.z, this.plantTreeType, this.plantTreeScale, this.plantTreeHasPit, rotY);
  }

  plantCustomTreeAt(x, y, z, type, scale, hasPit, rotY = 0) {
    const id = 'custom-tree-' + Date.now();
    const typeLabel = this.getTreeTypeName(type);
    const count = this.customTrees.length + 1;
    const name = `${typeLabel} #${count}`;

    const treeData = {
      id,
      name,
      type,
      scale,
      hasPit,
      x: Number(x.toFixed(1)),
      y: Number((y !== undefined ? y : getTerraceElevation(x, z)).toFixed(2)),
      z: Number(z.toFixed(1)),
      rotY: Number((rotY || 0).toFixed(3))
    };

    this.instantiateCustomTree(treeData, true);
    this.selectedKey = id;
    this.refreshSelectDropdown();
    this.refreshTreeManageDropdown();
    this.updateTreeCountDisplay();
    this.updateControlsForSelection();
    this.showToast(`🌱 Đã trồng ${name}`);
  }

  instantiateCustomTree(treeData, isNew = false) {
    const treeGroup = new THREE.Group();
    treeGroup.name = treeData.id;
    treeGroup.position.set(treeData.x, treeData.y || 0, treeData.z);
    treeGroup.rotation.y = treeData.rotY || 0;

    // Optional Planter Pit
    if (treeData.hasPit) {
      const pit = createTreePlanterPit();
      treeGroup.add(pit);
    }

    // Build the Tree Model
    const treeMesh = buildTreeMesh(treeData.type, treeData.scale || 1.0);
    treeMesh.name = 'tree-mesh';
    treeGroup.add(treeMesh);

    treeGroup.userData = {
      isTree: true,
      treeId: treeData.id,
      treeType: treeData.type,
      treeScale: treeData.scale || 1.0,
      hasPit: treeData.hasPit
    };

    this.scene.add(treeGroup);

    this.editableObjects[treeData.id] = {
      id: treeData.id,
      name: treeData.name,
      group: treeGroup,
      isTree: true,
      treeType: treeData.type,
      scale: treeData.scale || 1.0,
      hasPit: treeData.hasPit
    };

    if (isNew) {
      this.customTrees.push(treeData);
      this.saveCustomTrees();
    }
  }

  applyTreeScale(item, scale) {
    if (!item || !item.group) return;
    item.scale = scale;
    if (item.group.userData) {
      item.group.userData.treeScale = scale;
    }
    const treeMesh = item.group.getObjectByName('tree-mesh');
    if (treeMesh) {
      treeMesh.scale.setScalar(scale);
    }
    const rec = this.customTrees.find(t => t.id === item.id);
    if (rec) {
      rec.scale = scale;
      this.saveCustomTrees();
    }
    const editVal = document.getElementById('val-edit-tree-scale');
    if (editVal) editVal.textContent = scale.toFixed(1);
    const tab1ScaleSlider = document.getElementById('slider-edit-tree-scale');
    if (tab1ScaleSlider) tab1ScaleSlider.value = scale;
    const cardScaleVal = document.getElementById('val-tree-card-scale');
    if (cardScaleVal) cardScaleVal.textContent = scale.toFixed(1);
    const cardScaleSlider = document.getElementById('slider-tree-card-scale');
    if (cardScaleSlider) cardScaleSlider.value = scale;
    this.updateHighlightBox(item.group);
  }

  changeTreeType(item, newType) {
    if (!item || !item.group) return;
    const oldMesh = item.group.getObjectByName('tree-mesh');
    if (oldMesh) {
      item.group.remove(oldMesh);
    }
    const scale = item.scale || 1.0;
    const newMesh = buildTreeMesh(newType, scale);
    newMesh.name = 'tree-mesh';
    item.group.add(newMesh);

    item.treeType = newType;
    if (item.group.userData) {
      item.group.userData.treeType = newType;
    }
    const rec = this.customTrees.find(t => t.id === item.id);
    if (rec) {
      rec.type = newType;
      this.saveCustomTrees();
    }
    const tab1TypeSelect = document.getElementById('ed-change-tree-type');
    if (tab1TypeSelect) tab1TypeSelect.value = newType;
    const cardTypeSelect = document.getElementById('ed-tree-card-type');
    if (cardTypeSelect) cardTypeSelect.value = newType;
    this.updateHighlightBox(item.group);
    this.showToast(`🌿 Đã đổi thành: ${this.getTreeTypeName(newType)}`);
  }

  deleteCustomTree(id) {
    const item = this.editableObjects[id];
    if (!item || !item.group) return;

    if (this.highlightBox) this.highlightBox.visible = false;
    this.scene.remove(item.group);
    delete this.editableObjects[id];
    this.customTrees = this.customTrees.filter(t => t.id !== id);
    this.saveCustomTrees();

    if (this.selectedKey === id) {
      const remaining = Object.keys(this.editableObjects);
      this.selectedKey = remaining.length > 0 ? remaining[0] : null;
      this.updateControlsForSelection();
    }
    this.refreshSelectDropdown();
    this.refreshTreeManageDropdown();
    this.updateTreeCountDisplay();
    this.showToast('🗑️ Đã xóa cây thành công');
  }

  clearAllCustomTrees() {
    if (this.customTrees.length === 0) {
      this.showToast('Chưa có cây tự trồng nào');
      return;
    }
    if (!window.confirm(`Bạn có chắc muốn xóa toàn bộ ${this.customTrees.length} cây do bạn trồng không?`)) return;

    if (this.highlightBox) this.highlightBox.visible = false;
    this.customTrees.forEach(t => {
      const item = this.editableObjects[t.id];
      if (item && item.group) {
        this.scene.remove(item.group);
        delete this.editableObjects[t.id];
      }
    });
    this.customTrees = [];
    this.saveCustomTrees();
    this.selectedKey = 'soccer-pitches';
    this.refreshSelectDropdown();
    this.refreshTreeManageDropdown();
    this.updateTreeCountDisplay();
    this.updateControlsForSelection();
    this.showToast('🧹 Đã xóa toàn bộ cây tự trồng');
  }

  refreshTreeManageDropdown() {
    const sel = document.getElementById('ed-tree-select');
    if (!sel) return;
    sel.replaceChildren(new Option('-- Chọn cây để sửa/xóa --', ''));
    this.customTrees.forEach(t => {
      sel.add(new Option(`${t.name} (X:${t.x}, Z:${t.z})`, t.id, false, t.id === this.selectedKey));
    });
  }

  updateTreeCountDisplay() {
    const el = document.getElementById('count-custom-trees');
    if (el) el.textContent = this.customTrees.length;
  }

  // ========================================================
  // 🛣️ ROAD STUDIO (DRIVE & RECORD WAYPOINTS)
  // ========================================================
  loadRoadDraft() {
    try {
      const draft = JSON.parse(localStorage.getItem(this.roadDraftStorageKey) || 'null');
      if (!draft || this.customRoads.some(road => road.id === draft.id)) return;
      this.draftRoadId = draft.id;
      for (const [id, value] of [
        ['add-road-name', draft.name], ['add-road-width', draft.width], ['add-road-material', draft.material]
      ]) {
        if (typeof value === 'string') document.getElementById(id).value = value;
      }
      if (Array.isArray(draft.points)) {
        this.roadWaypoints = draft.points.filter(point => Number.isFinite(point?.x) && Number.isFinite(point?.z));
        for (const point of this.roadWaypoints) this.addWaypointMarker(point);
        this.lastRecordedPos = this.roadWaypoints.at(-1) ?? null;
        this.updateRoadDraftCount();
      }
    } catch (error) {
      console.warn('Không đọc được bản nháp tuyến đường.', error);
    }
  }

  saveRoadDraft() {
    this.draftRoadId ??= `custom-road-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    return this.saveEditorValue(this.roadDraftStorageKey, {
      id: this.draftRoadId,
      name: document.getElementById('add-road-name').value,
      width: document.getElementById('add-road-width').value,
      material: document.getElementById('add-road-material').value,
      points: this.roadWaypoints
    });
  }

  updateRoadDraftCount() {
    document.getElementById('road-waypoint-count').textContent = `📍 Đã ghi: ${this.roadWaypoints.length} mốc`;
  }

  toggleRoadRecording() {
    this.isRecordingRoad = !this.isRecordingRoad;
    const btn = document.getElementById('btn-toggle-record-road');
    const badge = document.getElementById('road-status-badge');

    if (this.isRecordingRoad) {
      btn.innerHTML = '⏹️ Dừng Ghi Mốc Đường';
      btn.classList.add('recording-pulse');
      badge.className = 'road-badge-recording';
      badge.textContent = '🔴 ĐANG GHI MỐC ĐƯỜNG (Di chuyển để tự động cắm mốc)';
      this.addWaypointManual(); // First point right here
      this.showToast('🔴 Bắt đầu ghi mốc đường! Hãy di chuyển dọc tuyến đường.');
    } else {
      btn.innerHTML = '🔴 Bắt Đầu Ghi Mốc Đường';
      btn.classList.remove('recording-pulse');
      badge.className = 'road-badge-idle';
      badge.textContent = '⚪ Đã tạm dừng ghi mốc';
      this.showToast(`⏹️ Đã dừng ghi. Đã có ${this.roadWaypoints.length} mốc.`);
    }
  }

  addWaypointManual() {
    if (!this.vehicle) return;
    const p = {
      x: Number(this.vehicle.position.x.toFixed(1)),
      z: Number(this.vehicle.position.z.toFixed(1))
    };

    // Prevent duplicate points too close
    if (this.roadWaypoints.length > 0) {
      const last = this.roadWaypoints[this.roadWaypoints.length - 1];
      if (Math.hypot(p.x - last.x, p.z - last.z) < 2.0) return;
    }

    this.roadWaypoints.push(p);
    this.lastRecordedPos = { ...p };
    this.addWaypointMarker(p);
    this.updateRoadDraftCount();
    this.saveRoadDraft();
  }

  addWaypointMarker(p) {
    // Spawn 3D Fluorescent Traffic Cone at waypoint
    const coneGeo = new THREE.CylinderGeometry(0.12, 0.38, 1.1, 8);
    const coneMat = new THREE.MeshStandardMaterial({
      color: 0xf97316,
      roughness: 0.4,
      emissive: 0xea580c,
      emissiveIntensity: 0.35
    });
    const coneMesh = new THREE.Mesh(coneGeo, coneMat);
    coneMesh.userData.collision = false; // Temporary editor marker, not a campus obstacle.
    coneMesh.visible = this.isOpen || this.isRecordingRoad;
    coneMesh.position.set(p.x, 0.55, p.z);

    // Reflective white stripe
    const band = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.28, 0.3, 8), new THREE.MeshBasicMaterial({ color: 0xffffff }));
    band.position.set(0, 0.05, 0);
    coneMesh.add(band);

    this.scene.add(coneMesh);
    this.waypointMarkers.push(coneMesh);

  }

  undoLastWaypoint() {
    if (this.roadWaypoints.length === 0) return;
    this.roadWaypoints.pop();
    const lastMarker = this.waypointMarkers.pop();
    if (lastMarker) this.scene.remove(lastMarker);
    this.lastRecordedPos = this.roadWaypoints.at(-1) ?? null;
    this.updateRoadDraftCount();
    this.saveRoadDraft();
    this.showToast(`↩️ Đã xóa 1 mốc. Còn ${this.roadWaypoints.length} mốc.`);
  }

  clearAllWaypoints() {
    this.waypointMarkers.forEach(m => this.scene.remove(m));
    this.waypointMarkers = [];
    this.roadWaypoints = [];
    this.lastRecordedPos = null;
    this.draftRoadId = null;
    this.updateRoadDraftCount();
    this.saveRoadDraft();
    this.showToast('🧹 Đã xóa toàn bộ mốc đường đang ghim');
  }

  finishCustomRoad(name, width, isConcrete) {
    if (this.roadWaypoints.length < 2) {
      this.showToast('⚠️ Cần ghi ít nhất 2 mốc để hoàn tất tuyến đường!');
      return;
    }

    if (this.isRecordingRoad) {
      this.toggleRoadRecording(); // Stop recording
    }

    const roadData = {
      id: this.draftRoadId,
      name,
      width,
      isConcrete,
      points: [...this.roadWaypoints]
    };

    this.customRoads.push(roadData);
    if (!this.saveCustomRoads()) {
      this.customRoads.pop();
      return;
    }
    this.instantiateCustomRoad(roadData, true);

    this.clearAllWaypoints();

    this.showToast(`🎉 Đã sinh mặt đường 3D thành công: "${name}"!`);
  }

  instantiateCustomRoad(roadData, isNew = false) {
    const { id, name, width, isConcrete, points } = roadData;
    if (!points || points.length < 2) return;

    // Skip building duplicate if road mesh already built by world loader
    if (!isNew && this.scene.getObjectByName(id)) return;

    const roadMat = new THREE.MeshStandardMaterial({
      color: isConcrete ? 0xd1d5db : 0x42484d,
      roughness: isConcrete ? 0.8 : 0.85,
      side: THREE.DoubleSide
    });

    const halfWidth = width / 2;
    const vertices = [];
    const indices = [];

    for (let i = 0; i < points.length; i++) {
      let dx = 0, dz = 0;
      if (i < points.length - 1) {
        dx = points[i + 1].x - points[i].x;
        dz = points[i + 1].z - points[i].z;
      } else {
        dx = points[i].x - points[i - 1].x;
        dz = points[i].z - points[i - 1].z;
      }
      const segLen = Math.hypot(dx, dz) || 1;
      const nx = -dz / segLen;
      const nz = dx / segLen;

      const p = points[i];
      const elev = getTerraceElevation(p.x, p.z);
      const yRoad = 0.16 + elev; // Elevated with terrace slope

      vertices.push(p.x + nx * halfWidth, yRoad, p.z + nz * halfWidth);
      vertices.push(p.x - nx * halfWidth, yRoad, p.z - nz * halfWidth);

      if (i < points.length - 1) {
        const base = i * 2;
        indices.push(base, base + 1, base + 2);
        indices.push(base + 1, base + 3, base + 2);
      }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
    geo.setIndex(indices);
    geo.computeVertexNormals();

    const existingRoads = new RoadSurfaceIndex(this.mapData.roads);
    const clipped = clipRoadOverlaps(geo, existingRoads);geo.dispose();
    if (!clipped.attributes.position.count) {
      clipped.dispose();
      roadMat.dispose();
      return;
    }
    const roadMesh = new THREE.Mesh(clipped, roadMat);
    roadMesh.name = id;
    roadMesh.receiveShadow = true;
    this.scene.add(roadMesh);

    // Update minimap with new road
    if (this.minimap && this.minimap.mapData && this.minimap.mapData.roads) {
      this.minimap.mapData.roads.push({
        id: id,
        name: name,
        isConcrete: isConcrete,
        width: width,
        points: points
      });
    }
  }


  setupKeyboardShortcuts() {
    window.addEventListener('keydown', (e) => {
      if (e.code === 'KeyE' && e.target.tagName !== 'INPUT' && e.target.tagName !== 'SELECT') {
        this.toggle();
        return;
      }

      // 'P' key drops road waypoint while recording
      if (e.code === 'KeyP' && e.target.tagName !== 'INPUT' && e.target.tagName !== 'SELECT') {
        if (this.isRecordingRoad) {
          this.addWaypointManual();
          e.preventDefault();
          return;
        }
      }

      // 'T' key plants tree at car position
      if (e.code === 'KeyT' && e.target.tagName !== 'INPUT' && e.target.tagName !== 'SELECT') {
        if (this.isOpen) {
          this.plantTreeAtCar();
          e.preventDefault();
          return;
        }
      }

      if (!this.isOpen) return;

      const step = e.shiftKey ? 5.0 : 1.0;
      switch (e.code) {
        case 'KeyI':
          this.stepOffset('z', -step);
          e.preventDefault();
          break;
        case 'KeyK':
          this.stepOffset('z', step);
          e.preventDefault();
          break;
        case 'KeyJ':
          this.stepOffset('x', -step);
          e.preventDefault();
          break;
        case 'KeyL':
          this.stepOffset('x', step);
          e.preventDefault();
          break;
        case 'KeyU':
          this.stepOffset('rot', e.shiftKey ? -5 : -1);
          e.preventDefault();
          break;
        case 'KeyO':
          this.stepOffset('rot', e.shiftKey ? 5 : 1);
          e.preventDefault();
          break;
      }
    });
  }

  update() {
    if (!this.isOpen && !this.isRecordingRoad) return;
    if (!this.vehicle) return;

    // 1. Live Car Position Info
    const carXEl = document.getElementById('ed-car-x');
    const carZEl = document.getElementById('ed-car-z');
    const carRotEl = document.getElementById('ed-car-rot');

    if (carXEl && carZEl && carRotEl) {
      carXEl.textContent = this.vehicle.position.x.toFixed(1);
      carZEl.textContent = this.vehicle.position.z.toFixed(1);
      const rotDeg = Math.round((this.vehicle.rotationY * 180) / Math.PI);
      carRotEl.textContent = `${rotDeg}°`;
    }

    // 2. Road Recording distance tracker (drop waypoint every ~8m)
    if (this.isRecordingRoad) {
      const curX = this.vehicle.position.x;
      const curZ = this.vehicle.position.z;
      if (this.lastRecordedPos) {
        const dist = Math.hypot(curX - this.lastRecordedPos.x, curZ - this.lastRecordedPos.z);
        if (dist >= 8.5) {
          this.addWaypointManual();
        }
      } else {
        this.addWaypointManual();
      }
    }
  }

  createFloatingLabel(parentGroup, text, x, y, z) {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 64;
    const ctx = canvas.getContext('2d');

    ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
    ctx.roundRect(4, 4, 248, 56, 12);
    ctx.fill();
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 3;
    ctx.stroke();

    ctx.font = 'bold 20px Arial, sans-serif';
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, 128, 32);

    const texture = new THREE.CanvasTexture(canvas);
    texture.minFilter = THREE.LinearFilter;
    const spriteMat = new THREE.SpriteMaterial({ map: texture, transparent: true });
    const sprite = new THREE.Sprite(spriteMat);
    sprite.position.set(x, y, z);
    sprite.scale.set(15, 3.75, 1);
    parentGroup.add(sprite);
  }

  updateStatus(msg) {
    const el = document.getElementById('ed-status');
    if (el) el.textContent = msg;
  }

  showToast(msg) {
    const toast = document.getElementById('toast');
    if (!toast) return;
    toast.textContent = msg;
    toast.classList.remove('hidden');
    clearTimeout(this.toastTimeout);
    this.toastTimeout = setTimeout(() => {
      toast.classList.add('hidden');
    }, 3500);
  }
}
