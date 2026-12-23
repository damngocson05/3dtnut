import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as THREE from 'three';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import { createCanvas, CanvasElement, Image, ImageData, loadImage } from '@napi-rs/canvas';
import { marbleUrl } from '../src/world/hall-monolith.js';
import { tnutBadgeUrl, TNUT_ROOF_BADGE } from '../src/world/tnut-roof-badge.js';
import validator from 'gltf-validator';
import { buildWorld } from '../src/mapBuilder.js';
import { compactMap } from '../src/mapGeometry.js';
import { CampusEditor } from '../src/editor.js';
import { applyCampusLayout } from '../src/campusLayout.js';
import { campusExportMap } from '../src/world/campus-materials.js';

const projectRoot = fileURLToPath(new URL('../', import.meta.url));
const output = path.resolve(projectRoot, 'exports/TNUT_Blender');
await fs.mkdir(output, { recursive: true });

// Real Canvas rasterization preserves the generated stone, tiles and gate signs.
globalThis.HTMLCanvasElement = CanvasElement;
globalThis.HTMLImageElement = Image;
globalThis.ImageData = ImageData;
globalThis.document = {
  createElement(tag) {
    if (tag !== 'canvas') throw new Error(`Unsupported offline element: ${tag}`);
    return createCanvas(1, 1);
  },
  getElementById() { return null; }
};
globalThis.FileReader = class {
  readAsArrayBuffer(blob) {
    blob.arrayBuffer().then(result => { this.result = result;this.onloadend?.(); });
  }
  readAsDataURL(blob) {
    blob.arrayBuffer().then(result => {
      this.result = `data:${blob.type};base64,${Buffer.from(result).toString('base64')}`;
      this.onloadend?.();
    });
  }
};
const store = new Map();
globalThis.localStorage = {
  getItem: key => store.get(key) ?? null,
  setItem: (key, value) => store.set(key, String(value))
};
const layout = JSON.parse(await fs.readFile(path.join(projectRoot, 'src/data/campus_layout.json'), 'utf8'));
const mapData = compactMap(JSON.parse(await fs.readFile(path.join(projectRoot, 'src/data/tnut_map.json'), 'utf8')));
applyCampusLayout(localStorage, layout);
const scene = new THREE.Scene();scene.name = 'TNUT Campus';
console.time('Build campus');
const world = buildWorld(scene, mapData);
const marble = world.worldGroup.getObjectByName('Đá thần TNUT')?.material.map;
if (marble) {
  marble.image = await loadImage(fileURLToPath(marbleUrl));
  marble.needsUpdate = true;
}
const roofBadge = world.worldGroup.getObjectByName(TNUT_ROOF_BADGE)?.material.map;
if (roofBadge) {
  roofBadge.image = await loadImage(fileURLToPath(tnutBadgeUrl));
  roofBadge.needsUpdate = true;
}
world.worldGroup.name = 'Khuôn viên TNUT';

// Reuse the game's own loaders, without UI, so custom buildings, trees, poses
// and floor counts match the approved shared layout rather than raw map data.
const editor = Object.assign(Object.create(CampusEditor.prototype), {
  editableObjects: world.editableObjects, scene, mapData, minimap: null,
  storageKey: 'tnut_campus_custom_positions', levelsStorageKey: 'tnut_campus_custom_levels',
  customBldStorageKey: 'tnut_campus_custom_buildings', customRoadsStorageKey: 'tnut_campus_custom_roads',
  customTreesStorageKey: 'tnut_campus_custom_trees', hiddenStorageKey: 'tnut_campus_hidden_items',
  customBuildings: [], customRoads: [], customTrees: [], updateHighlightBox() {}
});
for (const method of ['loadSavedCustomBuildings', 'loadSavedCustomRoads', 'loadSavedCustomTrees',
  'loadHiddenItems', 'loadSavedNames', 'loadSavedPositions', 'loadSavedLevels']) editor[method]();
console.timeEnd('Build campus');

const categoryFor = (id, item) => item.isTree ? 'Cây xanh' : id.startsWith('gate-') ? 'Cổng và hàng rào'
  : id.includes('de-xe') ? 'Nhà để xe' : id.includes('tuong-bao') ? 'Cổng và hàng rào'
  : id.includes('road-') ? 'Đường và sân' : item.levels ? 'Tòa nhà' : 'Công trình khác';
const registry = new Map();
for (const [id, item] of Object.entries(world.editableObjects)) {
  if (!item.group) continue;
  registry.set(item.group, { id, name: item.name, category: categoryFor(id, item) });
  item.group.name = `${item.name} [${id}]`;
}
const roadNames = new Map(mapData.roads.map(road => [String(road.id), road.name || 'Đường']));
// Some ramps share their material with UV-mapped slabs but have no UVs.
const texturedMaterials = new Map();
function exportMaterial(mat) {
  const map = !mat.map && campusExportMap(mat.name);
  if (!map) return mat;
  if (!texturedMaterials.has(mat)) texturedMaterials.set(mat, Object.assign(mat.clone(), { map }));
  return texturedMaterials.get(mat);
}
const removed = [];
scene.traverse(object => {
  if (!object.visible || object.isSprite || (object.isMesh && !object.geometry.attributes.position?.count)) {
    removed.push(object);return;
  }
  const record = registry.get(object);
  const label = object.userData.labelText;
  // Floating label sprites contain cyclic references; retain plain metadata only.
  object.userData = record ? { tnut_id: record.id, tnut_category: record.category, tnut_name: record.name }
    : label ? { tnut_name: label } : {};
  if (object.isMesh) {
    const roadId = object.name;
    if (roadNames.has(roadId)) {
      object.name = `${roadNames.get(roadId)} [${roadId}]`;
      object.userData = { ...object.userData, tnut_id: roadId, tnut_category: 'Đường và sân' };
    }
    if (!object.name) object.name = `${object.geometry.type}_${String(object.id).padStart(5, '0')}`;
    if (object.geometry.attributes.uv) {
      object.material = Array.isArray(object.material) ? object.material.map(exportMaterial) : exportMaterial(object.material);
    }
    // Discard unused UV sets only on untextured objects, keeping export validation clean.
    const materials = Array.isArray(object.material) ? object.material : [object.material];
    if (!materials.some(mat => mat.map || mat.normalMap || mat.roughnessMap || mat.metalnessMap || mat.aoMap)) {
      object.geometry = object.geometry.clone();object.geometry.deleteAttribute('uv');
    }
  } else if (!object.name) object.name = `Nhóm_${String(object.id).padStart(5, '0')}`;
});
removed.forEach(object => object.removeFromParent());
scene.updateMatrixWorld(true);
const expectedMeshes = [];
const materials = new Set(), textures = new Set();
let triangles = 0;
scene.traverse(object => {
  if (!object.isMesh) return;
  expectedMeshes.push(object);
  triangles += (object.geometry.index?.count ?? object.geometry.attributes.position.count) / 3;
  for (const mat of Array.isArray(object.material) ? object.material : [object.material]) {
    materials.add(mat);if (mat.map) textures.add(mat.map);
    if (!mat.name) mat.name = `Vật liệu_${mat.id}_${mat.color?.getHexString() ?? 'texture'}`;
  }
});
const box = new THREE.Box3().setFromObject(scene);
const manifest = {
  source: 'Project source + approved shared campus_layout.json (not browser-only localStorage edits)',
  layoutVersion: layout.version, units: 'meters', sourceUpAxis: 'Y',
  meshes: expectedMeshes.length, triangles, materials: materials.size, textures: textures.size,
  bounds: { min: box.min.toArray(), max: box.max.toArray() },
  landmarks: [...registry].filter(([object]) => object.parent).map(([object, record]) => ({
    ...record, position: object.getWorldPosition(new THREE.Vector3()).toArray(), levels: world.editableObjects[record.id]?.levels
  }))
};
console.time('Export GLB');
const buffer = await new GLTFExporter().parseAsync(scene, { binary: true, onlyVisible: true, maxTextureSize: 2048 });
const target = path.join(output, 'TNUT_Campus.glb');
await fs.writeFile(target, Buffer.from(buffer));
console.timeEnd('Export GLB');
const report = await validator.validateBytes(new Uint8Array(buffer), { uri: 'TNUT_Campus.glb', maxIssues: 200 });
await fs.writeFile(path.join(output, 'gltf-validation.json'), JSON.stringify(report, null, 2));
const gltf = JSON.parse(Buffer.from(buffer).subarray(20, 20 + new DataView(buffer).getUint32(12, true)).toString('utf8'));
const meshNodes = gltf.nodes.filter(node => node.mesh !== undefined);
manifest.gltfMeshNodes = meshNodes.length;
// Count instantiated faces, not only unique meshes. Wireframe nets export as lines.
manifest.gltfTriangles = 0;manifest.gltfLineSegments = 0;
for (const node of meshNodes) for (const primitive of gltf.meshes[node.mesh].primitives) {
  const count = gltf.accessors[primitive.indices ?? primitive.attributes.POSITION].count;
  const mode = primitive.mode ?? 4;
  if (mode === 4) manifest.gltfTriangles += count / 3;
  else if (mode === 5 || mode === 6) manifest.gltfTriangles += count - 2;
  else if (mode === 1) manifest.gltfLineSegments += count / 2;
}
await fs.writeFile(path.join(output, 'manifest.json'), JSON.stringify(manifest, null, 2));
await fs.writeFile(path.join(output, 'campus-layout.json'), JSON.stringify(layout, null, 2));
console.log(JSON.stringify({ file: target, bytes: buffer.byteLength, meshes: manifest.meshes,
  triangles: manifest.gltfTriangles, materials: manifest.materials, textures: manifest.textures,
  errors: report.issues.numErrors, warnings: report.issues.numWarnings }, null, 2));
if (report.issues.numErrors) throw new Error('GLB failed validation; see gltf-validation.json');
