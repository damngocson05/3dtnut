import { BufferGeometry, Vector3 } from 'three';

// Keep geometry for collision, editing and nearby views intact. A distant
// draw shares the original attribute buffers and only changes the index.
export function distantGeometry(source, foliage) {
  const p = source.attributes.position;
  const index = source.index?.array;
  const count = index?.length ?? p.count;
  const kept = [];
  const a = new Vector3(), b = new Vector3(), c = new Vector3();
  for (let i = 0; i < count; i += 3) {
    const ia = index ? index[i] : i;
    const ib = index ? index[i+1] : i+1;
    const ic = index ? index[i+2] : i+2;
    a.fromBufferAttribute(p, ia);
    b.fromBufferAttribute(p, ib).sub(a);
    c.fromBufferAttribute(p, ic).sub(a);
    const span = Math.max(b.lengthSq(), c.lengthSq(), b.distanceToSquared(c));
    // Keep long structural edges and large surfaces. Thin out leaf sprays
    // as complete pairs of triangles to avoid cutting cards in half.
    if (foliage && span < 1.5) {
      if (Math.floor(i / 6) % 3 !== 0) continue;
    } else if (span < 1.44 && b.cross(c).lengthSq() < .000225) continue;
    kept.push(ia,ib,ic);
  }
  if (!kept.length || kept.length > count * .82) return null;
  const result = new BufferGeometry();
  for (const [key,attr] of Object.entries(source.attributes)) result.setAttribute(key,attr);
  result.setIndex(kept);
  result.boundingSphere = source.boundingSphere;
  result.boundingBox = source.boundingBox;
  source.addEventListener('dispose', () => result.dispose());
  return result;
}

export function createDistanceDetail(scene) {
  const cache = new WeakMap();
  const records = [], swapped = [];
  const eye = new Vector3(Infinity,0,0);
  let distant = [];
  function refresh() {
    scene.updateMatrixWorld();
    records.length = 0;
    scene.traverseVisible(node => {
      if (!node.isMesh || node.isInstancedMesh || node.isSkinnedMesh ||
          node.children.length || node.morphTargetInfluences || Array.isArray(node.material)) return;
      const g = node.geometry;
      if (!g.attributes.position || g.drawRange.count !== Infinity ||
          (g.index?.count ?? g.attributes.position.count) < 2400) return;
      if (!g.boundingSphere) g.computeBoundingSphere();
      const sphere = g.boundingSphere.clone().applyMatrix4(node.matrixWorld);
      if (sphere.radius > 80 || sphere.radius < .1) return;
      const foliage = /tán cây|tùng xanh|bụi cây|tán lá|cành cây|lá cây|hoa lá/i.test(node.name);
      let entry = cache.get(g);
      if (!entry || entry.version !== g.attributes.position.version) {
        entry = {version:g.attributes.position.version, reduced:distantGeometry(g,foliage)};
        cache.set(g,entry);
      }
      if (entry.reduced) records.push({node, original:g, reduced:entry.reduced,
        center:sphere.center, radius:sphere.radius + (foliage ? 38 : 65)});
    });
  }
  return {
    prepare(camera, dirty) {
      if (dirty) refresh();
      if (dirty || eye.distanceToSquared(camera.position) > 4) {
        eye.copy(camera.position);
        distant = records.filter(r => eye.distanceToSquared(r.center) > r.radius*r.radius);
      }
      for (const item of distant) {
        if (item.node.geometry !== item.original) continue;
        item.node.geometry = item.reduced;
        swapped.push(item);
      }
    },
    restore() {
      for (const item of swapped) item.node.geometry = item.original;
      swapped.length = 0;
    }
  };
}
