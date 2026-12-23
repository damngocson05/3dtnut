import { editorKeys } from './editorSettings.js';

const databaseName = 'tnut-campus-info';
const infoStore = 'buildingInfo';
const editorStore = 'editorSettings';

async function withStore(storeName, mode, operation) {
  const database = await new Promise((resolve, reject) => {
    const request = indexedDB.open(databaseName, 2);
    let blocked = false;
    request.onupgradeneeded = event => {
      if (event.oldVersion < 1) request.result.createObjectStore(infoStore, { keyPath: 'buildingId' });
      if (event.oldVersion < 2) request.result.createObjectStore(editorStore, { keyPath: 'key' });
    };
    request.onblocked = () => {
      blocked = true;
      reject(new Error('Hãy đóng tab đang dùng phiên bản cũ rồi tải lại.'));
    };
    request.onsuccess = () => {
      if (blocked) request.result.close();
      else resolve(request.result);
    };
    request.onerror = () => reject(request.error);
  });
  try {
    return await new Promise((resolve, reject) => {
      const transaction = database.transaction(storeName, mode);
      let result, failure;
      transaction.oncomplete = () => resolve(result);
      transaction.onabort = () => reject(failure ?? transaction.error ?? new Error('Không thể lưu dữ liệu.'));
      operation(transaction.objectStore(storeName), value => { result = value; }, error => {
        failure = error;
        transaction.abort();
      });
    });
  } finally {
    database.close();
  }
}

const infoUrl = id => '/api/campus/buildings/' + encodeURIComponent(id);

export async function loadBuildingInfo(buildingId) {
  const response = await fetch(infoUrl(buildingId), { cache: 'no-store', signal: AbortSignal.timeout(15000) });
  if (!response.ok) throw new Error('Không kết nối được cơ sở dữ liệu.');
  if (response.headers.get('content-type')?.includes('application/json')) {
    if (await response.json() !== null) throw new Error('Dữ liệu công trình không hợp lệ.');
    if (typeof indexedDB === 'undefined') return;
    // Import a legacy record only if SQLite does not yet contain this building.
    const legacy = await withStore(infoStore, 'readonly', (store, complete) => {
      const request = store.get(buildingId);
      request.onsuccess = () => complete(request.result);
    }).catch(() => undefined);
    if (legacy) return saveBuildingInfo(buildingId, { ...legacy, revision: 0 });
    return;
  }
  const data = await response.formData();
  const { captions, ...record } = JSON.parse(data.get('record'));
  const photos = data.getAll('photo').map((blob, index) => ({ blob, caption: captions[index] }));
  return { ...record, buildingId, photos };
}

export async function saveBuildingInfo(buildingId, { description, photos, revision }) {
  const form = new FormData();
  form.set('record', JSON.stringify({ description, revision, captions: photos.map(photo => photo.caption) }));
  for (const photo of photos) form.append('photo', photo.blob, 'image');
  const response = await fetch(infoUrl(buildingId), { method: 'PUT', body: form, signal: AbortSignal.timeout(30000) });
  if (response.status === 409) throw new Error('Thông tin đã thay đổi ở tab khác. Hãy đóng và mở lại để tải bản mới nhất.');
  if (!response.ok) throw new Error('Không lưu được vào SQLite. Hãy kiểm tra kết nối và thử lại.');
  return { buildingId, description, photos, ...await response.json() };
}

export async function restoreEditorSettings() {
  const records = await withStore(editorStore, 'readonly', (store, complete) => {
    const request = store.getAll();
    request.onsuccess = () => complete(request.result);
  });
  for (const { key, value } of records) {
    if (editorKeys.includes(key) && localStorage.getItem(key) === null) localStorage.setItem(key, value);
  }
}

let backupTimer;
export function queueEditorBackup() {
  clearTimeout(backupTimer);
  backupTimer = setTimeout(backupEditorSettings, 250);
}

export async function backupEditorSettings() {
  clearTimeout(backupTimer);
  try {
    await withStore(editorStore, 'readwrite', store => {
      for (const key of editorKeys) {
        const value = localStorage.getItem(key);
        if (value !== null) store.put({ key, value });
        else store.delete(key);
      }
    });
  } catch (error) {
    console.warn('Không thể tạo bản sao cấu hình trong IndexedDB.', error);
  }
}
