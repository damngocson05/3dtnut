import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const STOREYS = 5;
const STOREY_HEIGHT = 3.5;
const SLAB = 0.20;
const LOBBY = 6.55;
const CORRIDOR_HALF = 1.12;
const WALL = 0.14;
const DOOR_HEIGHT = 2.25;
const WET_DEPTH = 1.55;
const STAIR_INNER = 0.69;
const STAIR_OUTER = 2.12;
const STAIR_AXIS_Z = -CORRIDOR_HALF - 2.24;
const LANDING_ANGLE = Math.PI / 5;
const STAIR_STEPS = 20;

const finishes = {
  facade: 0xf2f0e8, blue: 0x204bb2, wall: 0xece5d5, slab: 0xbdc2c5,
  corridor: 0xf1cda0, tile: 0x9bb9b7, wetWall: 0xe3f1ec, frame: 0x31545c,
  metal: 0x4b5961, wood: 0xb78c5b, linen: 0xf3efe4, blanket: 0x437c85,
  porcelain: 0xfcfaf4, rubber: 0x6c817e, stair: 0xb5b8b5, stripe: 0xe7bc68
};

function createBatch() {
  const buckets = new Map();
  function add(finish, geometry, x, y, z) {
    if (!buckets.has(finish)) buckets.set(finish, []);
    buckets.get(finish).push(geometry.translate(x, y, z));
  }
  return {
    box(finish, w, h, d, x, y, z) {
      add(finish, new THREE.BoxGeometry(w, h, d), x, y, z);
    },
    cylinder(finish, r, h, x, y, z, sx = 1, sz = 1) {
      add(finish, new THREE.CylinderGeometry(r, r, h, 12).scale(sx, 1, sz), x, y, z);
    },
    prism(finish, points, bottom, depth) {
      const shape = new THREE.Shape(points.map(([x, z]) => new THREE.Vector2(x, -z)));
      const geometry = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false });
      add(finish, geometry.rotateX(-Math.PI / 2), 0, bottom, 0);
    },
    rail(from, to) {
      const direction = to.clone().sub(from);
      const rotation = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), direction.clone().normalize());
      const middle = from.clone().lerp(to, 0.5);
      const bar = new THREE.CylinderGeometry(0.036, 0.036, direction.length(), 8);
      add('metal', bar.applyQuaternion(rotation), middle.x, middle.y, middle.z);
    },
    attach(group) {
      for (const [finish, parts] of buckets) {
        const material = new THREE.MeshStandardMaterial({
          color: finishes[finish] ?? 0x7fbbd2,
          roughness: finish === 'window' || finish === 'stairglass' ? 0.27 : 0.8,
          ...(finish === 'window' && { transparent: true, opacity: 0.55 }),
          ...(finish === 'stairglass' && { transparent: true, opacity: 0.28 }),
          ...(finish === 'light' && { color: 0xfff8df, emissive: 0xffedc5, emissiveIntensity: 0.6 })
        });
        const geometry = mergeGeometries(parts);
        parts.forEach(part => part.dispose());
        const mesh = new THREE.Mesh(geometry, material);
        mesh.name = 'KTX · ' + finish;
        mesh.castShadow = finish !== 'window' && finish !== 'stairglass' && finish !== 'light' && finish !== 'stripe';
        if (finish === 'stripe') mesh.userData.collision = false;
        mesh.receiveShadow = true;
        group.add(mesh);
      }
    }
  };
}

function signWriter() {
  const signs = [];
  return {
    add(text, width, x, y, z, side) {
      signs.push({ text, width, x, y, z, side });
    },
    attach(group) {
      if (typeof document === 'undefined') return;
      const labels = [...new Set(signs.map(sign => sign.text))];
      const columns = 8;
      const rows = Math.ceil(labels.length / columns);
      const cellWidth = 256;
      const cellHeight = 64;
      const canvas = document.createElement('canvas');
      canvas.width = columns * cellWidth;
      canvas.height = rows * cellHeight;
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#234650';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.fillStyle = '#f6e5ba';
      ctx.font = 'bold 30px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const cells = new Map(labels.map((label, i) => {
        const col = i % columns;
        const row = Math.floor(i / columns);
        ctx.fillText(label, col * cellWidth + cellWidth / 2, row * cellHeight + cellHeight / 2, 240);
        return [label, { col, row }];
      }));
      const panels = signs.map(({ text, width, x, y, z, side }) => {
        const panel = new THREE.PlaneGeometry(width, width / 4);
        const { col, row } = cells.get(text);
        const uv = panel.getAttribute('uv');
        for (let i = 0; i < uv.count; i++) {
          uv.setXY(i,
            (col + (1 + uv.getX(i) * (cellWidth - 2)) / cellWidth) / columns,
            1 - (row + (1 + (1 - uv.getY(i)) * (cellHeight - 2)) / cellHeight) / rows);
        }
        return panel.rotateY(side === 1 ? 0 : Math.PI).translate(x, y, z);
      });
      const texture = new THREE.CanvasTexture(canvas);
      texture.colorSpace = THREE.SRGBColorSpace;
      const mesh = new THREE.Mesh(mergeGeometries(panels), new THREE.MeshBasicMaterial({ map: texture }));
      panels.forEach(panel => panel.dispose());
      mesh.name = 'KTX · Biển chỉ dẫn';
      mesh.userData.collision = false;
      group.add(mesh);
    }
  };
}

function wallWithOpening(box, finish, left, right, floor, height, z, openingX, width, openingHeight = DOOR_HEIGHT) {
  const openLeft = openingX - width / 2;
  const openRight = openingX + width / 2;
  box(finish, openLeft - left, height, WALL, (left + openLeft) / 2, floor + height / 2, z);
  box(finish, right - openRight, height, WALL, (right + openRight) / 2, floor + height / 2, z);
  box(finish, width, height - openingHeight, WALL, openingX, floor + (height + openingHeight) / 2, z);
  for (const x of [openLeft, openRight]) {
    box('frame', 0.045, openingHeight, WALL + 0.05, x, floor + openingHeight / 2, z);
  }
  box('frame', width + 0.045, 0.045, WALL + 0.05, openingX, floor + openingHeight, z);
}

function furnishRoom({ box, cylinder }, x, y, side, roomWidth, outer) {
  const near = CORRIDOR_HALF;
  const wet = outer - WET_DEPTH;
  const bedX = x - roomWidth / 2 + 0.7;
  const bedZ = side * (near + 1.055);

  // Two bunks share one frame, leaving the center aisle clear.
  for (const dx of [-0.48, 0.48]) {
    for (const dz of [-1.0, 1.0]) {
      box('metal', 0.065, 1.95, 0.065, bedX + dx, y + 0.975, bedZ + dz);
    }
  }
  for (const level of [0.38, 1.55]) {
    box('wood', 0.96, 0.12, 2.04, bedX, y + level, bedZ);
    box('linen', 0.90, 0.12, 1.96, bedX, y + level + 0.12, bedZ);
    box('blanket', 0.91, 0.055, 1.40, bedX, y + level + 0.205, bedZ - side * 0.23);
    box('linen', 0.59, 0.10, 0.32, bedX, y + level + 0.22, bedZ + side * 0.71);
  }
  box('metal', 0.06, 0.24, 1.68, bedX + 0.48, y + 1.84, bedZ + side * 0.16);
  for (const dz of [-1.0, -0.63]) {
    box('metal', 0.055, 1.69, 0.055, bedX + 0.53, y + 0.845, bedZ + dz * side);
  }
  for (let rung = 1; rung < 7; rung++) {
    box('metal', 0.055, 0.045, 0.38, bedX + 0.53, y + rung * 0.24, bedZ - side * 0.815);
  }

  const cabinetX = x + roomWidth / 2 - 0.40;
  const cabinetZ = side * (near + 1.14);
  box('wood', 0.61, 1.92, 1.24, cabinetX, y + 0.96, cabinetZ);
  for (const dz of [-0.306, 0.306]) {
    box('frame', 0.035, 1.80, 0.59, cabinetX - 0.31, y + 0.98, cabinetZ + dz);
    box('metal', 0.07, 0.17, 0.04, cabinetX - 0.34, y + 1.06, cabinetZ + dz * 0.26);
  }

  const wc = x - roomWidth / 4;
  const shower = x + roomWidth / 4;
  const fixtureZ = side * (outer - 0.46);
  // Separate WC with toilet and basin.
  box('tile', roomWidth - WALL, 0.025, WET_DEPTH - WALL, x, y + 0.0125, side * (wet + WET_DEPTH / 2));
  cylinder('porcelain', 0.23, 0.29, wc - 0.44, y + 0.17, fixtureZ, 0.73, 1.04);
  cylinder('porcelain', 0.26, 0.13, wc - 0.44, y + 0.38, fixtureZ, 0.86, 1.13);
  cylinder('rubber', 0.16, 0.012, wc - 0.44, y + 0.451, fixtureZ, 0.94, 1.13);
  box('porcelain', 0.41, 0.34, 0.20, wc - 0.44, y + 0.52, fixtureZ + side * 0.24);
  box('porcelain', 0.50, 0.12, 0.38, wc + 0.57, y + 0.81, fixtureZ);
  box('metal', 0.045, 0.15, 0.045, wc + 0.57, y + 0.93, fixtureZ + side * 0.13);

  // Walk-in shower with a low tray, drain and wall-mounted shower head.
  box('porcelain', 0.91, 0.055, 0.92, shower + 0.4, y + 0.035, fixtureZ - side * 0.18);
  box('metal', 0.13, 0.012, 0.13, shower + 0.40, y + 0.067, fixtureZ - side * 0.16);
  box('metal', 0.028, 1.05, 0.028, shower + 0.40, y + 1.56, fixtureZ + side * 0.27);
  box('metal', 0.035, 0.035, 0.25, shower + 0.40, y + 2.07, fixtureZ + side * 0.16);
  cylinder('metal', 0.115, 0.045, shower + 0.40, y + 2.03, fixtureZ + side * 0.05);
  box('light', 0.70, 0.035, 0.20, x, y + STOREY_HEIGHT - SLAB - 0.03, side * (near + wet) / 2);
}

function stairPoint(x, radius, angle, y) {
  return new THREE.Vector3(x + radius * Math.sin(angle), y, STAIR_AXIS_Z + radius * Math.cos(angle));
}

function groundOutline(points) {
  return points.map(({ x, z }) => [x, z]);
}

function treadOutline(x, start, end, inner, outer) {
  const middle = (start + end) / 2;
  return groundOutline([
    stairPoint(x, inner, start), stairPoint(x, outer, start),
    stairPoint(x, outer, middle), stairPoint(x, outer, end),
    stairPoint(x, inner, end), stairPoint(x, inner, middle)
  ]);
}

function buildSpiral(batch, x, y) {
  const rise = STOREY_HEIGHT / STAIR_STEPS;
  const arc = (2 * Math.PI - 2 * LANDING_ANGLE) / STAIR_STEPS;
  for (let step = 0; step < STAIR_STEPS; step++) {
    const start = LANDING_ANGLE + step * arc;
    const end = start + arc;
    const top = y + (step + 1) * rise;
    const outline = treadOutline(x, start, end, STAIR_INNER, STAIR_OUTER);
    batch.prism('stair', outline, top - rise - 0.14, rise + 0.14);
    batch.prism('stripe', treadOutline(x, start + 0.022, start + 0.039, STAIR_INNER + 0.14, STAIR_OUTER - 0.10),
      top + 0.002, 0.008);

    const handrail = STAIR_OUTER - 0.035;
    const from = stairPoint(x, handrail, start, top - rise + 1.10);
    const to = stairPoint(x, handrail, end, top + 1.10);
    batch.rail(from, to);
    const midpoint = from.clone().lerp(to, 0.5);
    batch.rail(midpoint.clone().setY(top), midpoint);
  }
}

function buildStairwell(batch, signs, center, bayWidth, outer, name) {
  const { box, cylinder } = batch;
  const height = STOREYS * STOREY_HEIGHT;
  const left = center - bayWidth / 2;
  const right = center + bayWidth / 2;
  const shaftFront = STAIR_AXIS_Z - STAIR_OUTER;
  const portal = stairPoint(center, STAIR_OUTER, LANDING_ANGLE).x - center;

  cylinder('blue', STAIR_INNER + 0.02, height, center, height / 2, STAIR_AXIS_Z);
  for (const x of [left, center, right]) {
    box('blue', 0.35, height, 0.42, x, height / 2, -outer);
  }

  for (let level = 0; level < STOREYS; level++) {
    const y = level * STOREY_HEIGHT;
    wallWithOpening(box, 'wall', left, right, y, STOREY_HEIGHT - SLAB,
      -CORRIDOR_HALF, center, 2 * portal + 0.04);
    signs.add('TẦNG ' + (level + 1) + ' · THANG ' + name, 1.75,
      center, y + 2.51, -CORRIDOR_HALF + 0.079, 1);

    // The slab ends at the corridor. A level wedge connects to both flights
    // without putting a ceiling in the walking path below.
    if (level > 0) {
      const landing = [
        [center - portal, -CORRIDOR_HALF], [center + portal, -CORRIDOR_HALF],
        ...groundOutline([
          stairPoint(center, STAIR_OUTER, LANDING_ANGLE),
          stairPoint(center, STAIR_INNER, LANDING_ANGLE),
          stairPoint(center, STAIR_INNER, 0),
          stairPoint(center, STAIR_INNER, -LANDING_ANGLE),
          stairPoint(center, STAIR_OUTER, -LANDING_ANGLE)
        ])
      ];
      batch.prism('stair', landing, y - SLAB, SLAB);
      box('slab', bayWidth, SLAB, shaftFront + outer,
        center, y - SLAB / 2, (shaftFront - outer) / 2);
    }
    // The blue facade bay remains a lightwell, with glazing and a low guard.
    box('facade', bayWidth, 0.42, WALL, center, y + 0.21, -outer);
    box('blue', bayWidth, 0.14, 0.24, center, y + 0.42, -outer);
    box('stairglass', bayWidth - 0.18, 2.94, 0.06, center, y + 1.9, -outer + 0.05);
    box('facade', bayWidth, 0.16, WALL, center, y + STOREY_HEIGHT - 0.08, -outer);
    if (level < STOREYS - 1) buildSpiral(batch, center, y);
  }
  // At the top floor, block the open side where there is no upward flight.
  const top = (STOREYS - 1) * STOREY_HEIGHT;
  for (const r of [STAIR_INNER + 0.06, STAIR_OUTER - 0.03]) {
    const pos = stairPoint(center, r, LANDING_ANGLE, top + 0.52);
    cylinder('metal', 0.036, 1.04, pos.x, pos.y, pos.z);
  }
  for (const railHeight of [0.52, 1.04]) {
    batch.rail(stairPoint(center, STAIR_INNER + 0.06, LANDING_ANGLE, top + railHeight),
      stairPoint(center, STAIR_OUTER - 0.03, LANDING_ANGLE, top + railHeight));
  }
}

function divideRooms(start, end, count) {
  const width = (end - start) / count;
  return Array.from({ length: count }, (_, i) => [start + i * width, start + (i + 1) * width]);
}

export function createDormitoryInterior(length, width, code) {
  const group = new THREE.Group();
  group.name = code + ' · Nội thất';
  const batch = createBatch();
  const { box } = batch;
  const signs = signWriter();
  const height = STOREYS * STOREY_HEIGHT;
  const halfLength = length / 2;
  const section = halfLength - LOBBY;
  // The original blue columns are at axes 4–6 and 10–12 of 16 facade bays.
  const blueBay = length / 8;
  const centers = [-3 * length / 16, 3 * length / 16];
  const frontRooms = [
    ...divideRooms(-section, centers[0] - blueBay / 2, 2),
    ...divideRooms(centers[0] + blueBay / 2, centers[1] - blueBay / 2, 3),
    ...divideRooms(centers[1] + blueBay / 2, section, 2)
  ];
  const backRooms = divideRooms(-section, section, 10);
  const outer = width / 2;
  const roomHeight = STOREY_HEIGHT - SLAB;

  // A solid ground slab and roof. Intermediate slabs leave both stairwells open.
  box('slab', length, SLAB, width, 0, -SLAB / 2, 0);
  box('slab', length + 0.34, SLAB, width + 0.34, 0, height - SLAB / 2, 0);
  for (let level = 1; level < STOREYS; level++) {
    const y = level * STOREY_HEIGHT - SLAB / 2;
    box('slab', length, SLAB, outer + CORRIDOR_HALF, 0, y, (outer - CORRIDOR_HALF) / 2);
    for (const [left, right] of [...frontRooms, [-halfLength, -section], [section, halfLength]]) {
      box('slab', right - left, SLAB, outer - CORRIDOR_HALF, (left + right) / 2,
        y, -(outer + CORRIDOR_HALF) / 2);
    }
  }

  centers.forEach((center, index) => buildStairwell(batch, signs, center, blueBay, outer, index === 0 ? 'A' : 'B'));

  for (const side of [-1, 1]) {
    const endX = side * (section + LOBBY / 2);
    box('facade', WALL, height, width, side * halfLength, height / 2, 0);
    box('blue', 0.06, height - 0.3, width * 0.38, side * (halfLength + 0.095), height / 2, 0.48);
    box('facade', 0.18, 0.82, width, side * halfLength, height + 0.41, 0);
    // Two ground-level entrances on the corridor side of the stair cores.
    const left = endX - LOBBY / 2;
    const right = endX + LOBBY / 2;
    wallWithOpening(box, 'facade', left, right, 0, roomHeight, -outer, endX, 2.02);
    box('slab', 2.65, 0.30, 1.05, endX, -0.155, -outer - 0.52);
    box('slab', 2.65, 0.16, 0.73, endX, -0.22, -outer - 1.41);
    box('blue', 2.95, 0.18, 1.20, endX, 2.79, -outer - 0.43);
    signs.add(code + ' · LỐI VÀO', 2.12, endX, 2.53, -outer - 0.09, -1);
    box('facade', LOBBY, height - STOREY_HEIGHT, WALL, endX, (height + STOREY_HEIGHT) / 2, -outer);
    box('facade', LOBBY, height, WALL, endX, height / 2, outer);
  }

  for (const side of [-1, 1]) {
    box('blue', length + 0.36, 0.18, 0.27, 0, height + 0.82, side * outer);
    box('facade', length + 0.32, 0.68, WALL, 0, height + 0.34, side * outer);
  }
  for (let level = 0; level < STOREYS; level++) {
    const y = level * STOREY_HEIGHT;
    box('corridor', section * 2, 0.02, 2 * CORRIDOR_HALF, 0, y + 0.01, 0);
    for (const x of [-section * 0.8, -section * 0.4, 0, section * 0.4, section * 0.8]) {
      box('light', 0.28, 0.045, 1.12, x, y + roomHeight - 0.0225, 0);
    }
    for (const side of [-1, 1]) {
      const wet = outer - WET_DEPTH;
      const rooms = side === -1 ? frontRooms : backRooms;
      for (const [room, [left, right]] of rooms.entries()) {
        const roomWidth = right - left;
        const x = (left + right) / 2;
        const wc = (left + x) / 2;
        const shower = (x + right) / 2;
        wallWithOpening(box, 'wall', left, right, y, roomHeight, side * CORRIDOR_HALF, x, 1.23);
        signs.add((side === 1 ? 'A' : 'B') + ' · ' + (level + 1) + String(room + 1).padStart(2, '0'),
          0.80, x, y + 2.43, side * (CORRIDOR_HALF - 0.079), -side);
        wallWithOpening(box, 'wetWall', left, x, y, roomHeight, side * wet, wc, 1.16, 2.12);
        wallWithOpening(box, 'wetWall', x, right, y, roomHeight, side * wet, shower, 1.16, 2.12);
        box('wetWall', WALL, roomHeight, WET_DEPTH, x, y + roomHeight / 2, side * (wet + WET_DEPTH / 2));
        signs.add('VỆ SINH', 0.95, wc, y + 2.31, side * (wet - 0.079), -side);
        signs.add('PHÒNG TẮM', 0.95, shower, y + 2.31, side * (wet - 0.079), -side);
        furnishRoom(batch, x, y, side, roomWidth, outer);

        // Real window openings above the wet-area privacy sill.
        const windowBottom = 1.78;
        const windowHeight = 0.93;
        box('facade', roomWidth, windowBottom, WALL, x, y + windowBottom / 2, side * outer);
        wallWithOpening(box, 'facade', left, right, y + windowBottom,
          STOREY_HEIGHT - windowBottom, side * outer, x, roomWidth * 0.55, windowHeight);
        box('window', roomWidth * 0.55, windowHeight, 0.045, x, y + windowBottom + windowHeight / 2, side * outer);
        box('frame', 0.045, windowHeight, 0.075, x, y + windowBottom + windowHeight / 2, side * outer);
        box('blue', roomWidth - 0.06, 0.12, 0.27, x, y + 0.12, side * outer);
        const edge = left;
        box('wall', WALL, roomHeight, outer - CORRIDOR_HALF, edge,
          y + roomHeight / 2, side * (outer + CORRIDOR_HALF) / 2);
        if (!rooms[room + 1] || Math.abs(rooms[room + 1][0] - right) > 0.01) {
          box('wall', WALL, roomHeight, outer - CORRIDOR_HALF, right,
            y + roomHeight / 2, side * (outer + CORRIDOR_HALF) / 2);
        }
      }
    }
  }
  batch.attach(group);
  signs.attach(group);
  return group;
}
