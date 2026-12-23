import test from 'node:test';
import assert from 'node:assert/strict';
import { Raycaster, Vector3 } from 'three';
import { boulevard, boulevardGradeAt } from '../src/boulevard.js';
import { buildA16Verge } from '../src/world/a16-verge.js';

function probe(verge) {
  verge.updateMatrixWorld(true);
  const solid = [];
  verge.traverseVisible(mesh => {
    if (mesh.isMesh && mesh.userData.collision) solid.push(mesh);
  });
  const ray = new Raycaster(new Vector3(), new Vector3(0, -1, 0));
  return (station, offset = 0) => {
    const { x, z } = boulevard.point(station);
    ray.ray.origin.set(x - boulevard.dz * offset, 10, z + boulevard.dx * offset);
    return ray.intersectObjects(solid)[0];
  };
}

test('the South Gate grass median follows the grade to A9 and leaves both lanes open', () => {
  const surface = probe(buildA16Verge());
  for (const s of [7.05, 325.95]) assert.ok(surface(s));
  for (const s of [6.95, 326.05]) assert.equal(surface(s), undefined);
  for (const s of [24, 79, 180, 270, 295]) {
    const { x, z } = boulevard.point(s);
    const expected = boulevardGradeAt(x, z).height + 0.2 + 0.133;
    assert.ok(Math.abs(surface(s, 1).point.y - expected) < 0.001);
    for (const side of [-1, 1]) {
      assert.equal(surface(s + 0.5, side * 2.3).object.material.color.getHex(), 0xd9bf6b);
      assert.equal(surface(s + 0.5, side * 2.4), undefined);
    }
  }
  for (let s = 7; s <= 326; s++) {
    for (const offset of [-4.1, 4.1]) assert.equal(surface(s, offset), undefined);
  }
});

test('the South Gate median accepts fractional dimensions and follows the supplied road surface', () => {
  const settings = { start: 46, length: 166.4, width: 2.7 };
  const roadY = station => 1 + station * 0.004;
  const surface = probe(buildA16Verge(settings, roadY));
  for (const s of [46.05, 212.35]) assert.ok(surface(s));
  for (const s of [45.95, 212.45]) assert.equal(surface(s), undefined);
  for (const s of [47.5, 111.5, 210.5]) {
    assert.ok(Math.abs(surface(s, 0.9).point.y - roadY(s) - 0.133) < 0.001);
    for (const side of [-1, 1]) {
      assert.ok(surface(s, side * 1.3));
      assert.equal(surface(s, side * 1.4), undefined);
    }
  }
  for (const key of ['length', 'width']) {
    const hidden = buildA16Verge({ ...settings, [key]: 0 }, roadY);
    hidden.traverseVisible(node => assert.ok(!node.isMesh));
  }
});

test('all five entrances remain clear between rounded yellow ends after resizing', () => {
  for (const width of [2.7, 4.7, 6]) {
    const verge = buildA16Verge({ start: 17, length: 300, width });
    const surface = probe(verge);
    const gaps = [[62, 74], [118, 130], [137, 149], [216, 228], [277, 292]];
    for (const [from, to] of gaps) {
      for (const [end, sign] of [[from, -1], [to, 1]]) {
        const nose = end + sign * 0.05;
        assert.equal(surface(nose).object.material.color.getHex(), 0xd9bf6b);
        for (const side of [-1, 1]) {
          assert.equal(surface(nose, side * width / 4), undefined);
          assert.ok(surface(end + sign * width / 2, side * (width / 2 - 0.05)));
        }
      }
      for (const mesh of verge.children) {
        const p = mesh.geometry.attributes.position;
        for (let i = 0; i < p.count; i++) {
          const station = 17 + p.getX(i);
          assert.ok(station <= from || station >= to, mesh.name);
        }
      }
      assert.equal(surface((from + to) / 2), undefined);
    }
  }
});
