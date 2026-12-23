import { surveyPart, surveyWestMedian } from './campusSurvey.js';
import { administrationRise, getTerraceElevation } from './mapBuilder.js';
import * as THREE from 'three';
import { CampusEditor } from './editor.js';
import { MAIN_GATE_POSE } from './mapGeometry.js';
import { captureEditor } from './editorSettings.js';
import { makePart, administrationReferenceCarports, migrateAdministrationCarport } from './construction.js';
import { initialParts, buildPart, kioskRow, splitKiosk, alignKiosk, removePart } from './constructionModels.js';
import { ConstructionTerrain } from './constructionTerrain.js';
import { isAdministrationSurface } from './world/administration-site.js';
import { campusLayout, alignPlazaFixture, OFFICE_LIFT, throughLandings, administrationCorners } from './world/administration-layout.js';
import { makeGroundSampler } from './world/administration-ground.js';
import { isPlanterTree, sidewalkPlantingSampler, syncTreePlanter } from './world/sidewalk-planter.js';

import { WEST_GATE_POSE } from './mapGeometry.js';
import { boulevardRoads } from './boulevard.js';
import { reconnectDormitoryWalks, westDormitoryEntrances } from './dormitory-access.js';
import { editRoads, isWalkway } from './roadEdits.js';

export function rebuildSavedRoads(ed,original,edits) {
  const game=ed.game;
  ed.terrain?.restore();
  const visible = editRoads(original,edits);
  const driveable = boulevardRoads(visible).filter(road => !isWalkway(road));
  const buildings = ed.baseBuildings ?? [];
  const connected = reconnectDormitoryWalks(buildings,visible,driveable,WEST_GATE_POSE,edits);
  ed.baseRoads = westDormitoryEntrances(buildings,connected,edits);
  // Old recorded routes can also be individual scene children. Once incorporated
  // into the network they must not be drawn or hit a second time.
  const ids = new Set(original.map(r => r.id));
  for (const child of [...game.scene.children]) {
    if (child.isMesh && ids.has(child.name)) {
      child.removeFromParent();
      child.geometry.dispose();
      child.material.dispose();
      if (ed.view?.ground) ed.view.ground = ed.view.ground.filter(node => node !== child);
    }
  }
  game.world.rebuildRoads(ed.baseRoads);
  ed.updateMap();
  game.surveyTerrain?.refreshRoads();
  if (ed.terrain) ed.terrain.apply(ed.zones,true);
  if (ed.view) ed.view.dirty = true;
}

export class CampusScene extends CampusEditor {
  constructor(game, mapData, kioskSite) {
    super(game.world.editableObjects, game.vehicle, game.scene, game.minimap, mapData, game.camera, { frameOnly: true });
    this.game = game;
    this.nodes = new Map();
    this.items = new Map();
    this.baseRoads = [...mapData.roads];
    this.baseBuildings = [...mapData.buildings];
    const legacy = captureEditor(localStorage);
    this.administrationLayout = campusLayout(legacy.administrationLayout);
    this.carportLift = throughLandings(administrationCorners(this.administrationLayout))
      ? () => OFFICE_LIFT : administrationRise;
    const officeRecord=this.editableObjects['nha-hieu-bo'];
    const office=officeRecord?.group;
    const officePose=office && {x:office.position.x,z:office.position.z,
      y:office.position.y-this.carportLift(office.position.x,office.position.z),rotY:office.rotation.y};
    const oldRoofPoses=officePose ? [officePose,{x:119.4,y:1.5,z:66.9,rotY:-2.214}] : [];
    const a9 = this.baseBuildings.find(b=>b.id==='978670588');
    for (const saved of legacy.construction ?? initialParts(this.editableObjects, legacy)) {
      const part = surveyPart(saved,legacy.positions?.['hoi-truong-lon'],a9,getTerraceElevation);
      const item = alignPlazaFixture(part,this.administrationLayout);
      if (/^kiosk-t1-[1-6]$/.test(item.id)) {
        for (const unit of splitKiosk(kioskSite ? alignKiosk(item,kioskSite.points) : item)) this.replace(unit);
      } else if (item.kind === 'carport' && item.id.startsWith('admin-carport-')) {
        const roof=migrateAdministrationCarport(item,oldRoofPoses,officePose);
        this.replace({...roof, y:roof.y + this.carportLift(roof.x,roof.z)});
      } else this.replace(item);
    }
    this.carportIds = [];
    if (office) {
      for (const baseRoof of administrationReferenceCarports(officePose)) {
        const roof={...baseRoof,y:baseRoof.y+this.carportLift(baseRoof.x,baseRoof.z)};
        this.carportIds.push(roof.id);
        if (!this.items.has(roof.id) && !legacy.hiddenItems?.includes(roof.id)) this.replace(roof);
      }
    }
    // Retire the legacy gate once so later moves and deletions survive reloads.
    if (!legacy.hiddenItems?.includes('gate-main')) {
      this.retiredGate = 'gate-main';
      if (![...this.items.values()].some(p => p.kind === 'gate-main')) {
        this.replace(makePart('gate-main', this.items.has('gate-main') ? 'gate-main-'+crypto.randomUUID() : 'gate-main', MAIN_GATE_POSE));
      }
    }
    // Save the retired footprint together with the individual units on the next edit.
    // Later deletions and moves then survive reloads, even if all units are removed.
    if (kioskSite && !legacy.hiddenItems?.includes(kioskSite.id)) {
      this.retiredSite = kioskSite.id;
      for (const kiosk of kioskRow()) {
        if (!this.items.has(kiosk.id)) this.replace(kiosk);
      }
    }
    // Keep saved terrain edits in storage, but do not apply them to the scene.
    this.zones = [];
    this.updateMap();
    const westGate = [...this.items.values()].find(p=>p.kind==='gate-west');
    this.loadRoads(surveyWestMedian(this.baseRoads,legacy.roadEdits ?? {},westGate));
  }

  loadRoads(edits) {
    if (Object.keys(edits).length) rebuildSavedRoads(this,this.baseRoads,edits);
  }

  initTerrain() {
    this.terrain = new ConstructionTerrain(this);
    for (const p of this.items.values()) this.terrain.fitRoad(p, this.nodes.get(p.id));
    this.terrain.installAdministrationSite();
  }

  refreshTreePlanters() {
    const {world,surveyTerrain}=this.game;
    this.scene.updateMatrixWorld(true);
    const roads=new Set(this.baseRoads.map(road=>road.id));
    const roots=[...world.legacyTerrain,...world.terrainSurfaces,surveyTerrain?.chunks.group,
      ...this.scene.children.filter(node=>node.isMesh && roads.has(node.name))].filter(node=>node?.visible);
    this.plantingSampler=sidewalkPlantingSampler(roots);
    const fixedMeshes=new Set();
    for(const root of roots.concat(this.terrain?.accessStairs??[])) root.traverseVisible(mesh=>{
      if(mesh.isMesh && mesh.geometry.attributes.position) fixedMeshes.add(mesh);
    });
    const fixedTop=makeGroundSampler([...fixedMeshes]);
    const ray=new THREE.Raycaster(), down=new THREE.Vector3(0,-1,0);
    this.plantingTopAt=(x,z,id)=>{
      const floors=[...this.nodes.values()].filter(n=>n.visible && n.userData.floor && n.userData.partId!==id);
      ray.set(new THREE.Vector3(x,400,z),down);
      const floor=ray.intersectObjects(floors,true)[0]?.point.y ?? -Infinity;
      const fixed=fixedTop(x,z,400) ?? -Infinity;
      return Math.max(floor,fixed);
    };
    for(const data of this.items.values()) this.updateTreePlanter(this.nodes.get(data.id),data);
    if(this.preview) this.updateTreePlanter(this.preview.node,this.preview.data);
    if(this.view){ this.view.measured=null; this.view.dirty=true; }
  }

  updateTreePlanter(node,data) {
    if(!this.plantingSampler || !isPlanterTree(data.kind)) return;
    syncTreePlanter(node,data,this.plantingSampler,this.plantingTopAt);
  }

  updateMap() {
    // These arrays are also read by the destination menu and the minimap.
    this.mapData.roads.splice(0, this.mapData.roads.length, ...this.baseRoads);
    this.mapData.buildings.splice(0, this.mapData.buildings.length, ...this.baseBuildings);
    for (const id of Object.keys(this.editableObjects)) if (this.editableObjects[id].placed) delete this.editableObjects[id];
    this.southGates = [];
    for (const p of this.items.values()) {
      const group = this.nodes.get(p.id);
      if (p.kind === 'gate-south') this.southGates.push(group);
      if (p.kind === 'road' || p.kind === 'path') {
        const points = [-1,1].map(sign => group.localToWorld(new THREE.Vector3(0,0,sign*p.depth/2)));
        this.mapData.roads.push({ id: p.id, points, width: p.width, isConcrete: p.kind === 'path' });
      } else if (p.kind === 'building') {
        const points = [[-1,-1],[1,-1],[1,1],[-1,1]].map(([x,z]) =>
          group.localToWorld(new THREE.Vector3(x*p.width/2,0,z*p.depth/2)));
        this.mapData.buildings.push({ id: p.id, name: p.name, isUniversity: true, customModel: true, points });
        this.editableObjects[p.id] = { id:p.id, name:p.name, group, placed:true, customData:p, levels:p.levels, isCustom:true };
      } else if (p.kind.startsWith('gate-') && !this.editableObjects[p.kind]) {
        this.editableObjects[p.kind] = { id:p.kind, name:p.name, group, placed:true };
      }
    }
  }

  replace(data, id = data.id) {
    const old = this.nodes.get(id);
    const remask = this.terrain && (isAdministrationSurface(data) || isAdministrationSurface(this.items.get(id)));
    if (remask) this.terrain.clearAdministrationSite();
    if (old) removePart(old);
    if (!data) {
      this.nodes.delete(id);
      this.items.delete(id);
      if (remask) this.terrain.installAdministrationSite();
      return;
    }
    const node = buildPart(data);
    this.scene.add(node);
    this.terrain?.fitRoad(data,node);
    this.nodes.set(id, node);
    this.items.set(id, { ...data });
    if (remask) this.terrain.installAdministrationSite();
    else this.updateTreePlanter(node,data);
  }

}
