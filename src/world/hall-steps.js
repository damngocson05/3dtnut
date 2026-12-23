import * as THREE from 'three';

export function hallStairCheeks(width, depth, height) {
  const thickness = Math.min(0.39, width * 0.08);
  const material = new THREE.MeshStandardMaterial({
    name: 'Đá sáng hai mép thềm', color: 0xc8c5b9, roughness: 0.88
  });
  return [-1, 1].map(side => {
    const geometry = new THREE.BoxGeometry(thickness, 1, depth);
    const positions = geometry.attributes.position;
    for (let i = 0; i < positions.count; i++) {
      const progress = (positions.getZ(i) + depth / 2) / depth;
      positions.setY(i, positions.getY(i) > 0 ? 0.11 + height * progress : 0);
    }
    geometry.computeVertexNormals();
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = 'Mé thềm đá';
    mesh.position.x = side * (width + thickness) / 2;
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.userData.collision = false;
    return mesh;
  });
}
