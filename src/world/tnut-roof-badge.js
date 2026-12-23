import * as THREE from 'three';

export const tnutBadgeUrl = new URL('../assets/tnut-logo-official.png', import.meta.url);
export const TNUT_ROOF_BADGE = 'Logo TNUT trên mái Nhà Hiệu bộ';

export function buildTnutRoofBadge() {
  // The offline Blender exporter fills the same texture with its PNG decoder.
  const map = globalThis.document?.createElementNS
    ? new THREE.TextureLoader().load(tnutBadgeUrl.href) : new THREE.Texture();
  map.name = 'TNUT official crest';
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  const badge = new THREE.Mesh(new THREE.CircleGeometry(.455,48),
    new THREE.MeshBasicMaterial({map,alphaTest:.45,toneMapped:false}));
  badge.name = TNUT_ROOF_BADGE;
  badge.userData.collision = false;
  return badge;
}
