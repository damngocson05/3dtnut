import { loadBuildingInfo, saveBuildingInfo } from './buildingInfoStore.js';
import { getBuildingFootprints, nearestBuilding } from './buildingProximity.js';
import westDormPhoto from './assets/ktx-k6-cong-tay.png';

const photoLimit = 6;
const maxPhotoBytes = 8 * 1024 * 1024;
const imageTypes = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/avif']);
const referencePhoto = { src: westDormPhoto, caption: 'Mặt sau K6 nhìn từ ngoài Cổng Tây' };

function buildingType(name) {
  return name.match(/Ký túc xá|Giảng đường|Thư viện|Thí nghiệm|Hội trường|Nhà để xe|Nhà bảo vệ|Cổng/i)?.[0] ?? '';
}

async function checkPhoto(file) {
  if (!imageTypes.has(file.type) || file.size === 0 || file.size > maxPhotoBytes) {
    throw new Error('Chọn ảnh JPG, PNG, WebP hoặc AVIF, tối đa 8 MB mỗi ảnh.');
  }
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    return { blob: file, caption: '' };
  } catch {
    throw new Error('Không đọc được ảnh này.');
  } finally {
    URL.revokeObjectURL(url);
  }
}

export class BuildingInfo {
  constructor(onOpen) {
    this.onOpen = onOpen;
    this.button = document.getElementById('nearby-building');
    this.buttonName = this.button.querySelector('strong');
    this.dialog = document.getElementById('building-info');
    const find = id => this.dialog.querySelector(`#${id}`);
    this.title = find('building-info-title');
    this.facts = find('building-info-facts');
    this.view = find('building-info-view');
    this.description = find('building-info-description');
    this.gallery = find('building-info-gallery');
    this.status = find('building-info-status');
    this.editButton = find('building-info-edit');
    this.form = find('building-info-form');
    this.fields = this.form.querySelector('fieldset');
    this.notes = find('building-info-notes');
    this.fileInput = find('building-info-files');
    this.photoList = find('building-info-photo-list');
    this.closeButton = find('building-info-close');
    this.discardButton = find('building-info-discard');
    this.urls = [];
    this.buildings = [];

    this.button.addEventListener('click', () => this.show());
    this.closeButton.addEventListener('click', () => this.finishEditing(true));
    this.dialog.addEventListener('cancel', event => {
      event.preventDefault();
      this.finishEditing(true);
    });
    this.dialog.addEventListener('keydown', event => event.stopPropagation());
    this.dialog.addEventListener('close', () => {
      this.active = null;
      this.setStatus('');
      this.releasePhotos();
    });
    this.editButton.addEventListener('click', () => this.startEditing());
    this.discardButton.addEventListener('click', () => {
      clearTimeout(this.saveTimer);
      this.dirty = false;
      this.setStatus('');
      this.showDetails();
      this.editButton.focus();
    });
    this.notes.addEventListener('input', () => this.scheduleSave());
    this.form.addEventListener('focusout', () => { if (this.saveTimer) this.flushSave(); });
    this.fileInput.addEventListener('change', () => this.addPhotos());
    this.form.addEventListener('submit', event => {
      event.preventDefault();
      this.finishEditing(false);
    });
    document.addEventListener('visibilitychange', () => {
      if (document.hidden && this.open && this.dirty) this.flushSave();
    });
    window.addEventListener('beforeunload', event => {
      if (this.open && (this.dirty || this.saving || this.busy)) event.preventDefault();
    });
  }

  get open() {
    return this.dialog.open;
  }

  refresh(mapBuildings, editableObjects) {
    this.buildings = getBuildingFootprints(mapBuildings, editableObjects);
  }

  update(position, enabled) {
    const building = enabled ? nearestBuilding(position, this.buildings) : null;
    if (building === this.nearby) return;
    this.nearby = building;
    this.button.hidden = !building;
    if (building) this.buttonName.textContent = building.item?.name ?? building.name;
  }

  async show() {
    if (this.open || !this.nearby) return;
    const building = this.active = { ...this.nearby };
    const name = building.item?.name ?? building.name;
    const levels = building.item?.levels ?? building.levels;
    this.title.textContent = name;
    const type = buildingType(building.name);
    this.facts.textContent = [type, levels ? `${levels} tầng` : ''].filter(Boolean).join(' · ');
    this.facts.hidden = !this.facts.textContent;
    this.saved = { description: '', photos: [], revision: 0 };
    this.showDetails();
    this.editButton.disabled = true;
    this.setStatus('Đang tải thông tin…');
    this.onOpen();
    this.dialog.showModal();
    try {
      const record = await loadBuildingInfo(building.id);
      if (this.active !== building || !this.open) return;
      if (record) this.saved = record;
      this.showDetails();
      this.setStatus('');
      this.editButton.disabled = false;
    } catch {
      if (this.active === building && this.open) {
        this.setStatus('Không tải được dữ liệu công trình từ SQLite.', true);
      }
    }
  }

  showDetails() {
    this.form.hidden = true;
    this.view.hidden = false;
    this.description.textContent = this.saved.description || 'Chưa có mô tả.';
    const photos = this.active.id === '978670594' ? [referencePhoto, ...this.saved.photos] : this.saved.photos;
    this.renderPhotos(this.gallery, photos, false);
  }

  startEditing() {
    this.draftPhotos = this.saved.photos.map(photo => ({ ...photo }));
    this.notes.value = this.saved.description;
    this.fileInput.value = '';
    this.view.hidden = true;
    this.form.hidden = false;
    this.discardButton.hidden = true;
    this.setStatus('');
    this.renderPhotos(this.photoList, this.draftPhotos, true);
    this.notes.focus();
  }

  async addPhotos() {
    const files = Array.from(this.fileInput.files);
    this.fileInput.value = '';
    if (!files.length || this.busy) return;
    if (files.length + this.draftPhotos.length > photoLimit) {
      this.setStatus(`Mỗi công trình lưu tối đa ${photoLimit} ảnh bạn thêm.`, true);
      return;
    }
    this.setBusy(true, 'Đang đọc ảnh…');
    try {
      const photos = await Promise.all(files.map(checkPhoto));
      this.draftPhotos.push(...photos);
      this.renderPhotos(this.photoList, this.draftPhotos, true);
      this.scheduleSave(true);
    } catch (error) {
      this.setStatus(error.message, true);
    } finally {
      this.setBusy(false);
    }
  }

  scheduleSave(immediate = false) {
    this.dirty = true;
    this.discardButton.hidden = true;
    this.setStatus('Đang tự động lưu…');
    clearTimeout(this.saveTimer);
    if (immediate) this.flushSave();
    else this.saveTimer = setTimeout(() => this.flushSave(), 250);
  }

  async flushSave() {
    clearTimeout(this.saveTimer);
    this.saveTimer = null;
    if (this.saving) return this.saving;
    if (!this.dirty) return true;
    this.saving = this.persistDraft().finally(() => { this.saving = null; });
    return this.saving;
  }

  async persistDraft() {
    while (this.dirty) {
      this.dirty = false;
      try {
        this.saved = await saveBuildingInfo(this.active.id, {
          description: this.notes.value.trim(),
          photos: this.draftPhotos.map(photo => ({ ...photo })),
          revision: this.saved.revision
        });
      } catch (error) {
        this.dirty = true;
        this.discardButton.hidden = false;
        const message = error.name === 'QuotaExceededError'
          ? 'Bộ nhớ trình duyệt đã đầy. Hãy bỏ bớt ảnh và thử lại.'
          : error.name === 'Error' ? error.message : 'Không tự động lưu được.';
        this.setStatus(message, true);
        return false;
      }
    }
    this.setStatus('Đã lưu vào SQLite.');
    return true;
  }

  async finishEditing(close) {
    if (this.busy) return;
    if (this.form.hidden) {
      if (close) this.dialog.close();
      return;
    }
    this.setBusy(true);
    const saved = await this.flushSave();
    this.setBusy(false);
    if (!saved) return;
    if (close) this.dialog.close();
    else {
      this.showDetails();
      this.editButton.focus();
    }
  }

  setBusy(busy, message) {
    this.busy = busy;
    this.fields.disabled = busy;
    this.closeButton.disabled = busy;
    if (message) this.setStatus(message);
  }

  setStatus(message, error = false) {
    this.status.textContent = message;
    this.status.classList.toggle('is-error', error);
  }

  releasePhotos() {
    for (const url of this.urls) URL.revokeObjectURL(url);
    this.urls.length = 0;
  }

  renderPhotos(container, photos, editing) {
    this.releasePhotos();
    container.replaceChildren();
    photos.forEach((photo, index) => {
      const figure = document.createElement('figure');
      const image = document.createElement('img');
      image.src = photo.src ?? URL.createObjectURL(photo.blob);
      if (!photo.src) this.urls.push(image.src);
      image.alt = photo.caption || `Ảnh công trình ${index + 1}`;
      figure.append(image);
      if (editing) {
        const controls = document.createElement('div');
        const caption = document.createElement('input');
        caption.placeholder = 'Chú thích ảnh';
        caption.setAttribute('aria-label', `Chú thích ảnh ${index + 1}`);
        caption.maxLength = 120;
        caption.value = photo.caption;
        caption.addEventListener('input', () => {
          photo.caption = caption.value.trim();
          this.scheduleSave();
        });
        const remove = document.createElement('button');
        remove.type = 'button';
        remove.textContent = 'Bỏ ảnh';
        remove.setAttribute('aria-label', `Bỏ ảnh ${index + 1}`);
        remove.addEventListener('click', () => {
          photos.splice(index, 1);
          this.renderPhotos(container, photos, true);
          this.scheduleSave(true);
          this.fileInput.focus();
        });
        controls.append(caption, remove);
        figure.append(controls);
      } else if (photo.caption) {
        const caption = document.createElement('figcaption');
        caption.textContent = photo.caption;
        figure.append(caption);
      }
      container.append(figure);
    });
  }
}
