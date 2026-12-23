// Apply an approved layout once, then allow later edits to remain user-controlled.
export function applyCampusLayout(storage, layout) {
  const marker='tnut_campus_bundled_layout_version';
  const installedVersion=storage.getItem(marker);
  const buildingUpdate=layout.buildingUpdate;
  const changedBuildings=buildingUpdate && installedVersion===buildingUpdate.from ? new Set(buildingUpdate.ids) : null;
  const read=(key,fallback)=>{
    try {return JSON.parse(storage.getItem(key))??fallback;} catch {return fallback;}
  };
  const keys={positions:'tnut_campus_custom_positions',levels:'tnut_campus_custom_levels',
    customBuildings:'tnut_campus_custom_buildings',customTrees:'tnut_campus_custom_trees',customRoads:'tnut_campus_custom_roads',names:'tnut_campus_custom_names'};
  // Carry the removed shelter into pre-existing installations without resetting their own deletions.
  const hiddenKey = 'tnut_campus_hidden_items';
  const hidden = read(hiddenKey, []);
  if (Array.isArray(hidden) && layout.hiddenItems?.some(id => !hidden.includes(id))) {
    storage.setItem(hiddenKey, JSON.stringify([...new Set([...hidden, ...layout.hiddenItems])]));
  }
  const numberingMarker = 'tnut_dormitory_numbering_v1';
  const renumber = layout.renumberedDormitories?.length && storage.getItem(numberingMarker) !== '1';
  if (installedVersion === layout.version && !renumber) return false;
  if (installedVersion === layout.version) {
    const names = { ...read(keys.names, {}) };
    for (const id of layout.renumberedDormitories) names[id] = layout.positions[id].name;
    storage.setItem(keys.names, JSON.stringify(names));
    storage.setItem(numberingMarker, '1');
    return true;
  }
  const previous={};
  for(const key of Object.values(keys))previous[key]=storage.getItem(key);
  storage.setItem(`tnut_layout_backup_${layout.version}`,JSON.stringify(previous));
  const levels={...read(keys.levels,{})};
  for(const [id,level] of Object.entries(layout.levels)) {
    if(!changedBuildings || changedBuildings.has(id))levels[id]=level;
  }
  storage.setItem(keys.levels,JSON.stringify(levels));
  const namesKey=keys.names;
  const names={...read(namesKey,{})};
  for(const [id,position] of Object.entries(layout.positions)) {
    if(position.name && (!changedBuildings || changedBuildings.has(id)))names[id]=position.name;
  }
  if (renumber) {
    for (const id of layout.renumberedDormitories) names[id] = layout.positions[id].name;
  }
  storage.setItem(namesKey,JSON.stringify(names));
  if(!changedBuildings) {
    storage.setItem(keys.positions,JSON.stringify({...read(keys.positions,{}),...layout.positions}));
    for(const field of ['customBuildings','customTrees','customRoads']) {
      const old=read(keys[field],[]);
      const records=new Map((Array.isArray(old)?old:[]).filter(r=>r?.id).map(r=>[r.id,r]));
      for(const record of layout[field])records.set(record.id,record);
      storage.setItem(keys[field],JSON.stringify([...records.values()]));
    }
  }
  if (renumber) storage.setItem(numberingMarker, '1');
  storage.setItem(marker,layout.version);
  return true;
}
