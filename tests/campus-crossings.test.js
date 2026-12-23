import { approachShift } from '../src/world/crossing-paths.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { campusLayout, administrationCorners, validAdministrationLayout, throughLandings } from '../src/world/administration-layout.js';
import { kioskPlots } from '../src/constructionModels.js';

test('campus paths run parallel from the two entrances and stay clear of A9 and kiosks', () => {
  for (const input of [null, {widths:[92.7,92.7,92.7],lengths:[45,20,20],offset:[1.852,8.106]}, { widths:[92.7,92.7,92.7], lengths:[49,23.25,23.25], offset:[1.852,1.606] }, {
    widths:[91.51,91.5,91.2], lengths:[54.32,20.63,20.28],
    corners:[[[1.26,1.19],[2.45,1.45],[2.75,-3.66],[1.41,-3.97]],
      [[1.43,-4.19],[2.45,-3.51],[3.23,-5.43],[1.51,-5.43]],
      [[.97,-4.39],[2.86,-4.13],[2.6,2.1],[1.102,1.56]]]
  }, {
    widths:[91.51,91.5,91.2], lengths:[54.32,20.63,20.28],
    corners:[[[3.47,-2.02],[4.45,-2.47],[4.49,-.3],[1.35,.67]],
      [[1.66,.07],[4.5,-1.26],[4.32,1.47],[2.21,2.16]],
      [[2.16,1.3],[4.41,.45],[4.29,3.33],[4.31,1.56]]]
  }]) {
    const layout = campusLayout(input);
    assert.ok(validAdministrationLayout(layout));
    assert.deepEqual(campusLayout(layout),layout);
    const courts = administrationCorners(layout);
    assert.ok(throughLandings(courts));
    assert.deepEqual(layout.lengths,[45,20,20]);
    assert.deepEqual(courts.map(q => q[3][1]-q[0][1]),layout.lengths);
    assert.equal(courts[0][0][1]+layout.offset[1],20);
    assert.equal(courts[2][2][1]-courts[0][0][1],88);
    const lines = courts.slice(0,2).map((q,i) => {
      const [a,b] = [q[3],q[2]];
      const slope = (b[1]-a[1])/(b[0]-a[0]);
      assert.equal(courts[i+1][0][1]-a[1],1.5);
      const centreZ = a[1]+.75+layout.offset[1]+(input ? 9.894 : 10.228);
      return x => centreZ+approachShift(i,x,centreZ)+slope*(x-a[0]-(input ? 2.198 : 0));
    });
    assert.ok(Math.abs(lines[0](-99.4)-88.5)<.01);
    assert.ok(Math.abs(lines[1](-101.6)-110.9)<6);
    for (const line of lines) assert.ok(Math.abs(line(-42)-line(50))<.001);
    assert.ok(lines[1](134)+2<108);
    for (const kiosk of kioskPlots()) {
      const x = -.6*(kiosk.x-119.4)+.8*(kiosk.z-66.9);
      const z = -.8*(kiosk.x-119.4)-.6*(kiosk.z-66.9);
      for(const line of lines) assert.ok(Math.abs(z-line(x)) > kiosk.depth/2 + .75,kiosk.name);
    }
  }
});
