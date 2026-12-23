import { DatabaseSync } from 'node:sqlite';
import { mkdirSync, renameSync, rmSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { randomUUID } from 'node:crypto';
import { editorFields, flags } from '../src/editorSettings.js';
import { validZone, MAX_ZONES } from '../src/terrainZones.js';
import { validRoadEdit } from '../src/roadEdits.js';
import { validPart } from '../src/construction.js';
import { validAdministrationLayout } from '../src/world/administration-layout.js';

const fail = status => { throw Object.assign(new Error('Invalid campus request'), { status }); };
const record = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const validId = value => typeof value === 'string' && /^[a-zA-Z0-9_-]{1,128}$/.test(value)
  && !Object.hasOwn(Object.prototype, value);
const validPoint = p => record(p) && Number.isFinite(p.x) && Number.isFinite(p.z);
const validPosition = p => validPoint(p) && (p.y === undefined || Number.isFinite(p.y)) &&
  (p.rotY === undefined || Number.isFinite(p.rotY));
const validFloor = n => Number.isInteger(n) && n >= 1 && n <= 25;
const validLine = line => record(line) && validId(line.id) && Array.isArray(line.points) && line.points.every(validPoint);
const dictionary = (obj, check) => record(obj) && Object.entries(obj).every(([id, value]) => validId(id) && check(value));
const list = (items, check) => Array.isArray(items) && items.every(item => record(item) && validId(item.id) && check(item));

function validateSettings(s) {
  if (!record(s) || Object.keys(s).some(key => key !== 'flags' && !Object.hasOwn(editorFields, key)) ||
      !record(s.flags) || !Object.entries(s.flags).every(([key, value]) => flags.includes(key) && typeof value === 'string') ||
      !dictionary(s.positions, validPosition) || !dictionary(s.levels, validFloor) ||
      !dictionary(s.names, name => typeof name === 'string') ||
      !list(s.customBuildings, b => validPosition(b) && validFloor(b.levels) && b.width > 0 && b.depth > 0 && b.width <= 500 && b.depth <= 500) ||
      !list(s.customTrees, t => validPosition(t) && Number.isFinite(t.scale) && t.scale > 0) ||
      !list(s.customRoads, r => validLine(r) && Number.isFinite(r.width) && r.width > 0) ||
      (s.roadEdits !== undefined && (!dictionary(s.roadEdits,validRoadEdit) || Object.keys(s.roadEdits).length > 1000)) ||
      (s.administrationLayout !== undefined && !validAdministrationLayout(s.administrationLayout)) ||
      (s.terrainZones !== undefined && (!list(s.terrainZones, validZone) || s.terrainZones.length > MAX_ZONES ||
        new Set(s.terrainZones.map(zone => zone.id)).size !== s.terrainZones.length)) ||
      (s.construction !== undefined && (!list(s.construction, validPart) ||
        new Set(s.construction.map(item => item.id)).size !== s.construction.length)) ||
      (s.hiddenItems !== undefined && (!Array.isArray(s.hiddenItems) || !s.hiddenItems.every(validId))) ||
      (s.roadDraft != null && !validLine(s.roadDraft))) fail(400);
}

function checkRevision(expected, current) {
  if (!Number.isSafeInteger(expected) || expected < 0) fail(400);
  if (expected !== current) fail(409);
}

function checkSnapshot(db) {
  if (db.prepare('PRAGMA quick_check').get().quick_check !== 'ok' ||
      db.prepare('PRAGMA foreign_key_check').get()) throw new Error('SQLite không toàn vẹn');
  const row = db.prepare('SELECT settings FROM editor_state WHERE id=1').get();
  if (!row) throw new Error('Chưa có bố cục đã lưu trong SQLite');
  validateSettings(JSON.parse(row.settings));
}

// VACUUM INTO reads a consistent view, including committed WAL pages, without
// publishing deleted records, temporary journals or the working database.
export function exportCampusSnapshot(file, destination, { backup = false } = {}) {
  if (resolve(file) === resolve(destination)) throw new Error('Trùng đường dẫn SQLite');
  mkdirSync(dirname(destination), { recursive: true });
  const tmp = destination + '.' + randomUUID() + '.tmp';
  const live = new DatabaseSync(file, { readOnly: true });
  try {
    live.prepare('VACUUM INTO ?').run(tmp);
    if (!backup) {
      const copy = new DatabaseSync(tmp, { readOnly: true });
      try {
        checkSnapshot(copy);
        const extra = copy.prepare(`SELECT name FROM sqlite_schema WHERE name NOT LIKE 'sqlite_%'
          AND name NOT IN ('editor_state','building_info','building_photos')`).get();
        if (extra) throw new Error('Cần kiểm tra bảng ngoài dữ liệu khuôn viên trước khi xuất');
      } finally { copy.close(); }
    }
    renameSync(tmp, destination);
  } finally {
    live.close();
    rmSync(tmp, { force: true });
  }
}

export function openCampusDatabase(file, snapshot) {
  if (file !== ':memory:') mkdirSync(dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec(`
    PRAGMA busy_timeout = 3000;
    PRAGMA foreign_keys = ON;
    CREATE TABLE IF NOT EXISTS editor_state (
      id INTEGER PRIMARY KEY CHECK(id = 1),
      revision INTEGER NOT NULL, settings TEXT NOT NULL CHECK(json_valid(settings)), updated_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS building_info (
      building_id TEXT PRIMARY KEY, description TEXT NOT NULL, revision INTEGER NOT NULL, updated_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS building_photos (
      building_id TEXT NOT NULL REFERENCES building_info(building_id) ON DELETE CASCADE,
      ordinal INTEGER NOT NULL, caption TEXT NOT NULL, mime TEXT NOT NULL, content BLOB NOT NULL,
      PRIMARY KEY (building_id, ordinal)
    );
  `);
  function transaction(work) {
    db.exec('BEGIN IMMEDIATE');
    try {
      const result = work();
      db.exec('COMMIT');
      return result;
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
  }
  const editorRow = db.prepare('SELECT revision, settings, updated_at AS updatedAt FROM editor_state WHERE id=1');
  const buildingRow = db.prepare('SELECT description, revision, updated_at AS updatedAt FROM building_info WHERE building_id=?');
  const pictures = db.prepare('SELECT caption, mime, content FROM building_photos WHERE building_id=? ORDER BY ordinal');
  // Keep a machine's existing work even when it only contains building notes.
  function importSnapshot(source, replace) {
    const occupied = () => editorRow.get() || db.prepare('SELECT 1 FROM building_info LIMIT 1').get();
    if (!replace && occupied()) return;
    const copy = new DatabaseSync(source, { readOnly: true });
    try {
      copy.exec('BEGIN');
      checkSnapshot(copy);
      transaction(() => {
        if (!replace && occupied()) return;
        if (replace) db.exec('DELETE FROM building_info; DELETE FROM editor_state;');
        const transfer = (table, columns) => {
          const insert = db.prepare(`INSERT INTO ${table} (${columns}) VALUES (${columns.split(',').map(()=>'?').join(',')})`);
          for (const row of copy.prepare(`SELECT ${columns} FROM ${table}`).iterate()) insert.run(...Object.values(row));
        };
        transfer('editor_state', 'id,revision,settings,updated_at');
        transfer('building_info', 'building_id,description,revision,updated_at');
        transfer('building_photos', 'building_id,ordinal,caption,mime,content');
      });
    } finally { copy.close(); }
  }
  if (snapshot) {
    try { importSnapshot(snapshot, false); }
    catch (error) { db.close(); throw error; }
  }
  return {
    close: () => db.close(),
    restoreSnapshot(source, backup) {
      if (!backup || resolve(source) === resolve(backup) || resolve(source) === resolve(file)) {
        throw new Error('Đường dẫn bản sao SQLite không hợp lệ');
      }
      exportCampusSnapshot(file, backup, { backup:true });
      importSnapshot(source, true);
    },
    readEditor() {
      const row = editorRow.get();
      return row ? { ...row, settings: JSON.parse(row.settings) } : { revision: 0, settings: null };
    },
    writeEditor({ revision, settings }) {
      validateSettings(settings);
      const json = JSON.stringify(settings);
      return transaction(() => {
        const previous = editorRow.get();
        // Accept a retry if the first response was lost after commit.
        if (previous?.settings === json) return { revision: previous.revision, updatedAt: previous.updatedAt };
        checkRevision(revision, previous?.revision ?? 0);
        const updatedAt = Date.now();
        db.prepare('INSERT OR REPLACE INTO editor_state VALUES (1, ?, ?, ?)').run(revision + 1, json, updatedAt);
        return { revision: revision + 1, updatedAt };
      });
    },
    readBuilding(id) {
      const row = buildingRow.get(id);
      return row && { ...row, photos: pictures.all(id) };
    },
    writeBuilding(id, { description, revision, photos }) {
      if (!validId(id) || typeof description !== 'string' || !Array.isArray(photos) || photos.length > 6 ||
          photos.some(p => !['image/jpeg','image/png','image/webp','image/avif'].includes(p.mime) ||
            typeof p.caption !== 'string' || !p.content?.length || p.content.length > 8 * 1024 * 1024)) fail(400);
      return transaction(() => {
        checkRevision(revision, buildingRow.get(id)?.revision ?? 0);
        const updatedAt = Date.now();
        db.prepare('INSERT OR REPLACE INTO building_info VALUES (?,?,?,?)').run(id, description, revision + 1, updatedAt);
        // REPLACE cascades the old photos, including when the last photo is removed.
        const insert = db.prepare('INSERT INTO building_photos VALUES (?,?,?,?,?)');
        photos.forEach((p, i) => insert.run(id, i, p.caption, p.mime, p.content));
        return { revision: revision + 1, updatedAt };
      });
    }
  };
}
