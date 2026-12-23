import { clamp01, includes } from './terrain-model.js';

export function imageAt(url) {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('Không đọc được ảnh.'));
    image.src = url;
  });
}

export function rasterSampler(image, metadata) {
  const canvas = document.createElement('canvas');
  canvas.width = image.naturalWidth || image.width;
  canvas.height = image.naturalHeight || image.height;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(image, 0, 0);
  return samplerFromPixels(ctx.getImageData(0, 0, canvas.width, canvas.height), metadata);
}

export function samplerFromPixels({ width, height, data }, { bounds, minH, maxH, encoding }) {
  const rgb = encoding === 'rgb24';
  const decode = (x, z) => {
    const i = (z * width + x) * 4;
    return rgb ? (data[i] * 65536 + data[i + 1] * 256 + data[i + 2]) / 16777215 : data[i] / 255;
  };
  return (x, z) => {
    if (!includes(bounds, x, z)) return undefined;
    const u = (width - 1) * (x - bounds.minX) / (bounds.maxX - bounds.minX);
    const v = (height - 1) * (z - bounds.minZ) / (bounds.maxZ - bounds.minZ);
    const a = Math.floor(u), b = Math.floor(v);
    const c = Math.min(a + 1, width - 1), d = Math.min(b + 1, height - 1);
    const fx = u - a, fz = v - b;
    return minH + (maxH - minH) * (
      (decode(a, b) * (1 - fx) + decode(c, b) * fx) * (1 - fz) +
      (decode(a, d) * (1 - fx) + decode(c, d) * fx) * fz
    );
  };
}

export function bakeHeightmap(model, bounds) {
  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil(bounds.maxX - bounds.minX) + 1;
  canvas.height = Math.ceil(bounds.maxZ - bounds.minZ) + 1;
  const ctx = canvas.getContext('2d');
  const image = ctx.createImageData(canvas.width, canvas.height);
  const heights = new Float64Array(canvas.width * canvas.height);
  let minH = Infinity, maxH = -Infinity;
  for (let j = 0; j < canvas.height; j++) {
    const z = bounds.minZ + j * (bounds.maxZ - bounds.minZ) / (canvas.height - 1);
    for (let i = 0; i < canvas.width; i++) {
      const x = bounds.minX + i * (bounds.maxX - bounds.minX) / (canvas.width - 1);
      const h = model.natural(x, z);
      heights[j * canvas.width + i] = h;
      minH = Math.min(minH, h);
      maxH = Math.max(maxH, h);
    }
  }
  heights.forEach((h, i) => {
    const value = Math.round(clamp01((h - minH) / (maxH - minH || 1)) * 16777215);
    const offset = i * 4;
    image.data[offset] = value >> 16;
    image.data[offset + 1] = (value >> 8) & 255;
    image.data[offset + 2] = value & 255;
    image.data[offset + 3] = 255;
  });
  ctx.putImageData(image, 0, 0);
  return { canvas, metadata: { bounds, minH, maxH, encoding: 'rgb24' } };
}
