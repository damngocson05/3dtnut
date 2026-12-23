import { clamp01, overlaps } from './terrain-model.js';

const CONTOUR_INTERVAL = 0.5;
const STOPS = [[26, 120, 179], [36, 161, 111], [229, 190, 75], [195, 61, 49]];

function elevationColor(h, low, high) {
  const t = clamp01((h - low) / Math.max(0.5, high - low)) * (STOPS.length - 1);
  const a = Math.floor(t), b = Math.min(a + 1, STOPS.length - 1);
  return STOPS[a].map((value, i) => Math.round(value + (STOPS[b][i] - value) * (t - a)));
}

export function contourSegments(values, level) {
  const corners = [[0, 0], [1, 0], [1, 1], [0, 1]];
  const crossings = [];
  for (let i = 0; i < 4; i++) {
    const j = (i + 1) % 4;
    if ((values[i] < level) === (values[j] < level)) continue;
    const t = (level - values[i]) / (values[j] - values[i]);
    crossings.push(corners[i].map((v, axis) => v + (corners[j][axis] - v) * t));
  }
  if (crossings.length === 2) return [crossings];
  if (crossings.length !== 4) return [];
  const centerLow = values.reduce((sum, h) => sum + h, 0) / 4 < level;
  const same = centerLow === (values[0] < level);
  return same ? [[crossings[0], crossings[1]], [crossings[2], crossings[3]]] :
    [[crossings[0], crossings[3]], [crossings[1], crossings[2]]];
}

export class TerrainPreviewTiles {
  constructor(model, tiles) {
    this.model = model;
    this.tiles = tiles.map(tile => ({ ...tile, dirty: true }));
  }

  invalidate(bounds) {
    for (const tile of this.tiles) {
      if (!bounds || overlaps(tile, bounds)) tile.dirty = true;
    }
  }

  build(tile) {
    const { minX, minZ, maxX, maxZ, step } = tile;
    const n = (maxX - minX) / step;
    const m = (maxZ - minZ) / step;
    const samples = new Float32Array((n + 1) * (m + 1));
    const stride = n + 1;
    const contour = [];
    let low = Infinity, high = -Infinity;
    for (let j = 0; j <= m; j++) {
      for (let i = 0; i <= n; i++) {
        const h = this.model.height(minX + i * step, minZ + j * step) + this.model.datum;
        samples[j * stride + i] = h;
        low = Math.min(low, h);
        high = Math.max(high, h);
      }
    }
    for (let j = 0; j < m; j++) {
      for (let i = 0; i < n; i++) {
        const offset = j * stride + i;
        const values = [samples[offset], samples[offset + 1], samples[offset + stride + 1], samples[offset + stride]];
        const first = Math.ceil(Math.min(...values) / CONTOUR_INTERVAL);
        const last = Math.floor(Math.max(...values) / CONTOUR_INTERVAL);
        for (let k = first; k <= last; k++) {
          for (const [[x, z], [xx, zz]] of contourSegments(values, k * CONTOUR_INTERVAL)) {
            contour.push([minX + (i + x) * step, minZ + (j + z) * step,
              minX + (i + xx) * step, minZ + (j + zz) * step, k % 4 === 0]);
          }
        }
      }
    }
    Object.assign(tile, { dirty: false, samples, low, high, n, m, contour, palette: null });
  }

  colors(tile, low, high) {
    const palette = `${low},${high}`;
    if (tile.palette === palette) return tile.image;
    const { n, m, samples } = tile;
    const canvas = tile.image ?? document.createElement('canvas');
    canvas.width = n;
    canvas.height = m;
    const ctx = canvas.getContext('2d');
    const image = ctx.createImageData(n, m);
    for (let j = 0; j < m; j++) {
      for (let i = 0; i < n; i++) {
        const h = samples[j * (n + 1) + i];
        const offset = (j * n + i) * 4;
        image.data.set([...elevationColor(h, low, high), 255], offset);
      }
    }
    ctx.putImageData(image, 0, 0);
    tile.image = canvas;
    tile.palette = palette;
    return canvas;
  }
}
