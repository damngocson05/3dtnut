import { captureEditor, editorFields, restoreEditor } from './editorSettings.js';

const endpoint = '/api/campus/editor';
const pendingKey = 'tnut_editor_pending_v1';
const revisionKey = 'tnut_editor_revision_v1';
const saved = 'Đã lưu vào SQLite';
const offline = 'Chưa kết nối được SQLite. Đang giữ bản cục bộ và sẽ thử lại.';
const conflict = 'Có bản mới ở tab khác. Đã giữ bản nháp riêng, hãy tải lại trang.';
// A newly added field is appended to the draft but restored in editorFields order.
// Compare each record independently so opening a saved layout never writes it again.
const same = (a, b) => a === b || Boolean(a && b && Object.keys(a).length === Object.keys(b).length &&
  Object.keys(a).every(key => Object.hasOwn(b,key) && JSON.stringify(a[key]) === JSON.stringify(b[key])));

export class EditorSync {
  constructor(storage, notify, request = (...args) => fetch(...args)) {
    this.storage = storage;
    this.notify = notify;
    this.request = request;
    this.revision = Number(storage.getItem(revisionKey) ?? 0);
  }

  async restore() {
    const pending = JSON.parse(this.storage.getItem(pendingKey) || 'null');
    this.draft = pending;
    let remote;
    try {
      const result = await this.request(endpoint, { cache: 'no-store', signal: AbortSignal.timeout(4000) });
      if (!result.ok) throw new Error(String(result.status));
      remote = await result.json();
    } catch {
      this.unavailable = true;
      if (pending) restoreEditor(this.storage, pending.settings);
      return;
    }
    this.revision = remote.revision;
    this.remote = remote.settings;
    if (pending && !same(pending.settings, this.remote)) {
      if (!this.remote || this.revision === pending.revision) {
        restoreEditor(this.storage, pending.settings);
        return;
      }
      // A previously offline tab may not overwrite a newer layout on reload.
      this.storage.setItem('tnut_editor_conflict_' + Date.now(), JSON.stringify(pending));
      this.recoveredConflict = true;
    }
    if (pending) this.clearDraft(pending);
    if (this.remote) {
      if (this.storage.getItem(revisionKey) === null && this.storage.getItem(editorFields.positions)) {
        this.storage.setItem('tnut_layout_before_sqlite', JSON.stringify(captureEditor(this.storage)));
      }
      restoreEditor(this.storage, this.remote);
      this.storage.setItem(revisionKey, String(this.revision));
    }
  }

  // Called after CampusEditor has applied one-time layout migrations.
  start() {
    this.state = captureEditor(this.storage);
    if (this.unavailable) {
      this.notify(offline);
      this.retry();
    } else if (!same(this.state, this.remote)) {
      this.queue();
      return this.flush();
    } else {
      this.notify(this.recoveredConflict ? 'Đã tải bản SQLite mới hơn. Bản nháp xung đột được giữ trên máy.' : 'Đã tải từ SQLite');
    }
  }

  changed(key, value) { this.changedTogether({ [key]: value }); }

  changedTogether(values) {
    for (const [key, value] of Object.entries(values)) {
      const field = Object.keys(editorFields).find(field => editorFields[field] === key);
      if (!field) throw new Error('Unknown editor field');
      this.state[field] = structuredClone(value);
    }
    this.queue();
  }

  queue() {
    this.draft = { revision: this.revision, settings: { ...this.state } };
    this.storage.setItem(pendingKey, JSON.stringify(this.draft));
    this.notify(this.blocked ? conflict : 'Đang lưu vào SQLite…');
    clearTimeout(this.timer);
    if (!this.blocked) this.timer = setTimeout(() => this.flush(), 180);
  }

  clearDraft(draft) {
    if (this.storage.getItem(pendingKey) === JSON.stringify(draft)) this.storage.removeItem(pendingKey);
    if (this.draft === draft) this.draft = null;
  }

  retry() {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.flush(), 5000);
  }

  async flush() {
    clearTimeout(this.timer);
    if (this.blocked || this.saving || !this.state) return;
    this.saving = true;
    try {
      if (this.unavailable) {
        const response = await this.request(endpoint, { cache: 'no-store', signal: AbortSignal.timeout(6000) });
        if (!response.ok) throw new Error();
        const remote = await response.json();
        this.unavailable = false;
        if (!this.draft && remote.settings && !same(remote.settings, this.state)) {
          this.blocked = true;
          this.notify('Đã kết nối lại. Hãy tải lại trang để mở bản lưu SQLite.');
          return;
        }
        if (!remote.settings) this.revision = 0;
        if (!this.draft) this.queue();
      }
      while (this.draft) {
        const draft = this.draft;
        const body = JSON.stringify({ ...draft, revision: this.revision });
        const response = await this.request(endpoint, {
          method: 'PUT', headers: { 'Content-Type': 'application/json' }, body,
          keepalive: new Blob([body]).size < 60000, signal: AbortSignal.timeout(10000)
        });
        if (response.status === 409) {
          this.blocked = true;
          this.notify(conflict);
          return;
        }
        if (response.status === 400 || response.status === 413) {
          this.notify('SQLite từ chối dữ liệu. Đã giữ bản nháp trên máy.');
          return;
        }
        if (!response.ok) throw new Error();
        const result = await response.json();
        this.revision = result.revision;
        this.storage.setItem(revisionKey, String(result.revision));
        this.clearDraft(draft);
        if (this.draft) {
          this.draft.revision = this.revision;
          this.storage.setItem(pendingKey, JSON.stringify(this.draft));
        } else this.notify(saved);
      }
    } catch {
      this.notify(offline);
      this.retry();
    } finally {
      this.saving = false;
    }
  }
}
