// Only these editor records are shared. Never copy unrelated browser storage.
export const editorFields = {
  positions: 'tnut_campus_custom_positions',
  levels: 'tnut_campus_custom_levels',
  names: 'tnut_campus_custom_names',
  customBuildings: 'tnut_campus_custom_buildings',
  customRoads: 'tnut_campus_custom_roads',
  customTrees: 'tnut_campus_custom_trees',
  roadEdits: 'tnut_campus_road_edits_v1',
  administrationLayout: 'tnut_campus_administration_layout_v1',
  terrainZones: 'tnut_campus_terrain_zones_v1',
  construction: 'tnut_campus_construction_v1',
  hiddenItems: 'tnut_campus_hidden_items',
  roadDraft: 'tnut_campus_road_draft'
};

export const flags = [
  'tnut_campus_bundled_layout_version', 'tnut_dormitory_numbering_v1',
  'tnut_a11_parallel_v1', 'tnut_plain_stairs_v2', 'tnut_full_parking_v1', 'tnut_main_gate_facing_v2',
  'tnut_west_avenue_photo_v1', 'tnut_west_gate_axis_v4', 'tnut_west_parking_extend_v2',
  'tnut_west_guardhouse_forecourt_v1'
];

export const editorKeys = [...Object.values(editorFields), ...flags];

export function captureEditor(storage) {
  const state = { flags: {} };
  for (const [field, key] of Object.entries(editorFields)) {
    const raw = storage.getItem(key);
    if (raw !== null) state[field] = JSON.parse(raw);
  }
  for (const key of flags) {
    const value = storage.getItem(key);
    if (value !== null) state.flags[key] = value;
  }
  return state;
}

export function restoreEditor(storage, state) {
  for (const [field, key] of Object.entries(editorFields)) {
    if (Object.hasOwn(state, field)) storage.setItem(key, JSON.stringify(state[field]));
    else storage.removeItem(key);
  }
  for (const key of flags) {
    if (Object.hasOwn(state.flags, key)) storage.setItem(key, state.flags[key]);
    else storage.removeItem(key);
  }
}
