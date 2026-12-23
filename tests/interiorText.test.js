import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const { TODO, buildings } = JSON.parse(
  readFileSync(new URL('../src/data/interiors.json', import.meta.url), 'utf8')
);

test('interior notes and room names contain no replacement characters', () => {
  const damaged = /[?\uFFFD]/;
  assert.doesNotMatch(TODO, damaged);
  for (const { rooms } of Object.values(buildings)) {
    for (const room of rooms) assert.doesNotMatch(room.name, damaged, room.id);
  }
});

test('A11 has Vietnamese room names on all eight floors', () => {
  const { levels, rooms } = buildings['bld-a-complex'];
  assert.equal(levels, 8);
  for (let floor = 1; floor <= levels; floor++) {
    const onFloor = rooms.filter(room => room.floor === floor);
    assert.equal(onFloor.length, 3);
    for (const room of onFloor) {
      assert.equal(room.name, room.number === '103' ? 'Giảng đường lớn' : 'Phòng học', room.id);
    }
  }
});
