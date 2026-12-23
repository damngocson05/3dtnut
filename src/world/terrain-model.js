const CELL = 16;
export const BRUSH_SPACING = 2;
export const smooth = t => t * t * (3 - 2 * t);
export const clamp01 = n => Math.max(0, Math.min(1, n));
const finite = Number.isFinite;
const key = (x, z) => `${x},${z}`;

export function validBounds(bounds) {
  return bounds && [bounds.minX, bounds.minZ, bounds.maxX, bounds.maxZ].every(finite) &&
    bounds.maxX > bounds.minX && bounds.maxZ > bounds.minZ;
}

export function readTerrainData(input) {
  const cfg = Array.isArray(input) ? { points: input } : input;
  if (!cfg || !Array.isArray(cfg.points)) throw new Error('Tệp cần danh sách điểm {x, z, h}.');
  const points = new Map();
  for (const { x, z, h } of cfg.points) {
    if (![x, z, h].every(finite)) throw new Error('Điểm đo cần x, z và h hữu hạn.');
    const id = key(x, z);
    if (points.has(id) && points.get(id).h !== h) throw new Error('Trùng tọa độ nhưng khác cao độ.');
    points.set(id, { x, z, h });
  }
  const brush = new Map();
  for (const { x, z, delta } of cfg.brush ?? []) {
    if (![x, z, delta].every(finite) || x % BRUSH_SPACING || z % BRUSH_SPACING) {
      throw new Error('Dữ liệu brush cần x, z trên lưới 2 m và delta hữu hạn.');
    }
    brush.set(key(x, z), { x, z, delta });
  }
  const heightmap = cfg.heightmap;
  if (heightmap && (!validBounds(heightmap.bounds) || !finite(heightmap.minH) ||
      !finite(heightmap.maxH) || heightmap.maxH < heightmap.minH)) {
    throw new Error('Heightmap cần bounds, minH và maxH hợp lệ.');
  }
  const axes = cfg.axes ?? [];
  if (!Array.isArray(axes) || axes.some(axis => !Array.isArray(axis.points) || axis.points.length < 2 ||
      axis.points.some(p => ![p.x, p.z, p.h].every(finite)))) {
    throw new Error('Mỗi trục đo cần ít nhất hai điểm {x, z, h}.');
  }
  return {
    datum: finite(cfg.datum) ? cfg.datum : null,
    influenceRadius: Math.max(8, Math.min(500, cfg.influenceRadius || 80)),
    points: [...points.values()], brush: [...brush.values()], heightmap: heightmap ?? null,
    satelliteBounds: validBounds(cfg.satelliteBounds) ? cfg.satelliteBounds : null,
    axes, notes: typeof cfg.notes === 'string' ? cfg.notes : undefined
  };
}

function bucket(index, x, z, value) {
  const id = key(x, z);
  if (!index.has(id)) index.set(id, []);
  index.get(id).push(value);
}

export function polygonDistance(x, z, points) {
  let inside = false;
  let distance = Infinity;
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    const a = points[j], b = points[i];
    const dx = b.x - a.x, dz = b.z - a.z;
    const length = dx * dx + dz * dz;
    if (!length) continue;
    if ((a.z > z) !== (b.z > z) && x < a.x + dx * (z - a.z) / dz) inside = !inside;
    const t = clamp01(((x - a.x) * dx + (z - a.z) * dz) / length);
    distance = Math.min(distance, Math.hypot(x - a.x - t * dx, z - a.z - t * dz));
  }
  return inside ? -distance : distance;
}

export function pointBounds(points, margin = 0) {
  return points.reduce((b, p) => ({
    minX: Math.min(b.minX, p.x - margin), maxX: Math.max(b.maxX, p.x + margin),
    minZ: Math.min(b.minZ, p.z - margin), maxZ: Math.max(b.maxZ, p.z + margin)
  }), { minX: Infinity, maxX: -Infinity, minZ: Infinity, maxZ: -Infinity });
}

export const includes = (b, x, z) => x >= b.minX && x <= b.maxX && z >= b.minZ && z <= b.maxZ;
export const overlaps = (a, b) => a.minX <= b.maxX && a.maxX >= b.minX && a.minZ <= b.maxZ && a.maxZ >= b.minZ;

export class TerrainModel {
  constructor(data, legacy, raster = null) {
    this.legacy = legacy;
    this.raster = raster;
    this.pads = [];
    this.corridors = new Map();
    this.replace(data);
  }

  replace(data, raster = this.raster) {
    this.data = readTerrainData(data);
    this.raster = raster;
    this.datum = this.data.datum ?? this.data.points[0]?.h ?? this.data.heightmap?.minH ?? 0;
    this.brush = new Map(this.data.brush.map(p => [key(p.x, p.z), p]));
    this.setPoints(this.data.points);
  }

  setPoints(points) {
    this.data.points = points;
    this.samples = new Map();
    this.cells = new Map();
    this.neighborhoods = new Map();
    for (const point of points) {
      this.samples.set(key(point.x, point.z), point);
      bucket(this.cells, Math.floor(point.x / CELL), Math.floor(point.z / CELL), {
        ...point, residual: point.h - this.base(point.x, point.z)
      });
    }
  }

  get active() { return Boolean(this.samples.size || this.brush.size || this.raster); }

  serialize() { return { ...this.data, brush: [...this.brush.values()] }; }

  base(x, z) {
    return this.raster?.(x, z) ?? this.datum + (this.data.points.length || this.raster ? 0 : this.legacy(x, z));
  }

  neighbors(x, z) {
    const cx = Math.floor(x / CELL), cz = Math.floor(z / CELL);
    const id = key(cx, cz);
    if (!this.neighborhoods.has(id)) {
      const span = Math.ceil(this.data.influenceRadius / CELL);
      const nearby = [];
      for (let j = cz - span; j <= cz + span; j++) {
        for (let i = cx - span; i <= cx + span; i++) {
          const points = this.cells.get(key(i, j));
          if (points) nearby.push(...points);
        }
      }
      this.neighborhoods.set(id, nearby);
    }
    return this.neighborhoods.get(id);
  }

  natural(x, z) {
    const radius2 = this.data.influenceRadius ** 2;
    let sum = 0, weight = 1 / radius2, nearest2 = Infinity;
    if (this.cells.size) {
      for (const p of this.neighbors(x, z)) {
        const d2 = (x - p.x) ** 2 + (z - p.z) ** 2;
        if (!d2) return p.h;
        if (d2 >= radius2) continue;
        nearest2 = Math.min(nearest2, d2);
        const w = (1 - d2 / radius2) ** 2 / Math.max(d2, 1e-16);
        weight += w;
        sum += w * p.residual;
      }
    }
    return this.base(x, z) + sum / weight +
      (this.brush.size ? this.brushAt(x, z) * smooth(clamp01(Math.sqrt(nearest2) / BRUSH_SPACING)) : 0);
  }

  brushAt(x, z) {
    const a = Math.floor(x / BRUSH_SPACING) * BRUSH_SPACING;
    const b = Math.floor(z / BRUSH_SPACING) * BRUSH_SPACING;
    const u = smooth((x - a) / BRUSH_SPACING), v = smooth((z - b) / BRUSH_SPACING);
    const delta = (dx, dz) => this.brush.get(key(a + dx, b + dz))?.delta ?? 0;
    return (delta(0, 0) * (1 - u) + delta(BRUSH_SPACING, 0) * u) * (1 - v) +
      (delta(0, BRUSH_SPACING) * (1 - u) + delta(BRUSH_SPACING, BRUSH_SPACING) * u) * v;
  }

  paint(x, z, mode, radius, strength, target) {
    const spacing = BRUSH_SPACING;
    const updates = [];
    for (let a = Math.ceil((x - radius) / spacing) * spacing; a <= x + radius; a += spacing) {
      for (let b = Math.ceil((z - radius) / spacing) * spacing; b <= z + radius; b += spacing) {
        const factor = 1 - smooth(clamp01(Math.hypot(a - x, b - z) / radius));
        if (!factor || this.samples.has(key(a, b))) continue;
        const h = this.natural(a, b);
        const avg = mode === 'smooth' ? [[-spacing, 0], [spacing, 0], [0, -spacing], [0, spacing]]
          .reduce((sum, [dx, dz]) => sum + this.natural(a + dx, b + dz) / 4, 0) : target;
        const change = mode === 'raise' ? strength : mode === 'lower' ? -strength :
          Math.max(-strength, Math.min(strength, avg - h));
        updates.push({ x: a, z: b, delta: (this.brush.get(key(a, b))?.delta ?? 0) + change * factor });
      }
    }
    for (const p of updates) {
      if (Math.abs(p.delta) > 1e-6) this.brush.set(key(p.x, p.z), p);
      else this.brush.delete(key(p.x, p.z));
    }
    return pointBounds([{ x, z }], radius + spacing);
  }

  configure(pads, roadList, settings) {
    this.pads = pads.map(pad => {
      const grade = { ...settings.gradingDefaults, ...pad.grade };
      const run = Math.max(0.25, grade.runPerRise ?? 2);
      const apron = Math.max(0, grade.apron ?? (grade.type === 'wall' ? 0 : 0.6));
      const reach = Math.max(1, grade.maxWidth ?? 25);
      return { ...pad, grade, run, apron, reach, bounds: pointBounds(pad.points, apron + reach) };
    });
    this.corridors = new Map();
    for (const road of roadList) {
      const grades = settings.roads?.find(entry => entry.id === road.id)?.grades ?? road.grades ?? [];
      if (!grades.length) continue;
      let chainage = 0;
      const segments = [];
      const half = (road.id === 'road-boulevard-median' ? 16 : road.width || (road.isConcrete ? 5.5 : 12)) / 2;
      const width = half + Math.max(2, ...grades.map(g => g.blendWidth ?? 4));
      for (let i = 1; i < road.points.length; i++) {
        const a = road.points[i - 1], b = road.points[i];
        const dx = b.x - a.x, dz = b.z - a.z, length = Math.hypot(dx, dz);
        if (!length) continue;
        segments.push({ a, dx, dz, length, start: chainage, bounds: pointBounds([a, b], width) });
        chainage += length;
      }
      this.corridors.set(road.id, { segments, grades, half, width });
    }
  }

  roadOffset(x, z, corridor) {
    let distance = Infinity, station = 0;
    for (const { a, dx, dz, length, start, bounds } of corridor.segments) {
      if (!includes(bounds, x, z)) continue;
      const t = clamp01(((x - a.x) * dx + (z - a.z) * dz) / (length * length));
      const d = Math.hypot(x - a.x - t * dx, z - a.z - t * dz);
      if (d < distance) { distance = d; station = start + t * length; }
    }
    if (distance > corridor.width) return 0;
    return corridor.grades.reduce((sum, grade) => {
      const ramp = Math.max(0.1, grade.transition ?? 6);
      const blend = Math.max(0.25, grade.blendWidth ?? 4);
      const weight = smooth(clamp01(1 - Math.max(grade.from - station, station - grade.to, 0) / ramp));
      const cross = smooth(clamp01(1 - Math.max(0, distance - corridor.half) / blend));
      return sum + weight * cross * (grade.offset ?? 0);
    }, 0);
  }

  height(x, z, gradeSite = true) {
    const natural = this.natural(x, z) - this.datum;
    if (!gradeSite) return natural;
    let road = 0;
    for (const corridor of this.corridors.values()) {
      const offset = this.roadOffset(x, z, corridor);
      if (Math.abs(offset) > Math.abs(road)) road = offset;
    }
    let h = natural + road;
    let strongest = Infinity;
    for (const pad of this.pads) {
      if (!includes(pad.bounds, x, z)) continue;
      const edge = polygonDistance(x, z, pad.points);
      if (edge > strongest) continue;
      const level = pad.floorLevel - this.datum;
      const distance = Math.max(0, edge - pad.apron);
      const rise = Math.abs(natural + road - level);
      const reach = pad.grade.type === 'wall' ? 0 : Math.min(pad.reach, rise * pad.run);
      if (distance > reach) continue;
      let value = level + Math.sign(natural + road - level) * Math.min(rise, distance / pad.run);
      if (pad.grade.type === 'stairs') {
        const step = Math.max(0.05, pad.grade.stepHeight ?? 0.15);
        value = level + Math.sign(value - level) * Math.floor(Math.abs(value - level) / step) * step;
      }
      h = value;
      strongest = edge;
    }
    return h;
  }
}

export function measure(a, b) {
  const distance = Math.hypot(b.x - a.x, b.z - a.z);
  const rise = b.h - a.h;
  return { distance, rise, grade: distance ? 100 * rise / distance : null };
}

export function compareAxes(model) {
  return model.data.axes.map(axis => {
    let distance = 0;
    const rows = axis.points.map((point, i) => {
      const modelH = model.height(point.x, point.z) + model.datum;
      if (i) distance += measure(axis.points[i - 1], point).distance;
      return { distance, measured: point.h, modelH, difference: modelH - point.h };
    });
    return { ...axis, rows };
  });
}
