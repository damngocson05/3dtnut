import defaults from '../data/elevation.json';
import { TerrainModel, readTerrainData } from './terrain-model.js';
import { imageAt, rasterSampler } from './terrain-raster.js';

const KEY = 'tnut_terrain_preview_v1';
export const publicImage = name => `${import.meta.env?.BASE_URL ?? './'}${name}`;

export async function loadTerrain(legacy, usePreview = true) {
  let saved;
  let warning;
  try { saved = usePreview ? JSON.parse(sessionStorage.getItem(KEY) ?? 'null') : null; }
  catch { warning = 'Bản nháp địa hình trong phiên không đọc được.'; }
  let data;
  try { data = readTerrainData(saved?.data ?? defaults); }
  catch (error) {
    warning = error.message;
    data = readTerrainData(defaults);
  }
  const imageSource = saved?.imageSource || null;
  let raster = null;
  if (data.heightmap) {
    try { raster = rasterSampler(await imageAt(imageSource || publicImage('heightmap.png')), data.heightmap); }
    catch { warning = 'Thiếu hoặc không đọc được heightmap.png. Đang dùng các nguồn cao độ còn lại.'; }
  }
  return { model: new TerrainModel(data, legacy, raster), imageSource, warning, preview: Boolean(saved) };
}

export function saveTerrainPreview(data, imageSource) {
  sessionStorage.setItem(KEY, JSON.stringify({ data, imageSource }));
}

export function clearTerrainPreview() { sessionStorage.removeItem(KEY); }
