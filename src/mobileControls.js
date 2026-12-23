export function joystickValue(dx, dy, radius, deadZone = 0.12) {
  const distance = Math.hypot(dx, dy);
  if (!distance || radius <= 0) return { x: 0, y: 0, knobX: 0, knobY: 0 };
  const travel = Math.min(distance, radius);
  const strength = Math.max(0, (travel / radius - deadZone) / (1 - deadZone));
  return { x: dx / distance * strength, y: -dy / distance * strength,
    knobX: dx / distance * travel, knobY: dy / distance * travel };
}

// Camera-forward and camera-right axes in the campus's +Z-forward coordinates.
export function cameraRelativeMovement(x, y, yaw) {
  return { x: Math.sin(yaw) * y - Math.cos(yaw) * x, z: Math.cos(yaw) * y + Math.sin(yaw) * x };
}

export function requiresLandscape(touch, width, height) { return touch && height > width; }

// Inverse of the clockwise quarter-turn used when the browser stays portrait.
export function gameDelta(x, y, rotated) {
  return rotated ? [y, -x] : [x, y];
}

// Separate pointer ownership lets the left thumb walk while the right thumb looks.
export class MobileControls {
  constructor({ joystick, knob, surface, player, enabled, onLook, onGesture = () => {}, rotated = () => false }) {
    this.rotated = rotated;
    Object.assign(this, { joystick, knob, surface, player, enabled, onLook, onGesture });
    this.stickPointer = null;this.lookPointer = null;this.engaged = false;
    joystick.addEventListener('pointerdown', e => {
      e.preventDefault();e.stopPropagation();
      if (!this.enabled() || this.stickPointer !== null) return;
      this.stickPointer = e.pointerId;this.engaged = true;this.onGesture();
      joystick.setPointerCapture(e.pointerId);joystick.classList.add('active');this.moveStick(e);
    });
    joystick.addEventListener('pointermove', e => {
      if (e.pointerId !== this.stickPointer) return;
      e.preventDefault();e.stopPropagation();this.moveStick(e);
    });
    const releaseStick = e => {
      if (e.pointerId !== this.stickPointer) return;
      const id = this.stickPointer;this.stickPointer = null;
      this.centerStick();this.release(joystick, id);
    };
    for (const event of ['pointerup', 'pointercancel', 'lostpointercapture']) joystick.addEventListener(event, releaseStick);

    surface.addEventListener('pointerdown', e => {
      if (!this.enabled() || this.lookPointer !== null) return;
      e.preventDefault();e.stopPropagation();
      this.lookPointer = e.pointerId;this.engaged = true;this.lastX = e.clientX;this.lastY = e.clientY;
      surface.setPointerCapture(e.pointerId);this.onGesture();
    });
    surface.addEventListener('pointermove', e => {
      if (e.pointerId !== this.lookPointer) return;
      e.preventDefault();e.stopPropagation();
      this.onLook(...gameDelta(e.clientX - this.lastX, e.clientY - this.lastY, this.rotated()));
      this.lastX = e.clientX;this.lastY = e.clientY;
    });
    const releaseLook = e => {
      if (e.pointerId !== this.lookPointer) return;
      const id = this.lookPointer;this.lookPointer = null;this.release(surface, id);
    };
    for (const event of ['pointerup', 'pointercancel', 'lostpointercapture']) surface.addEventListener(event, releaseLook);
  }

  moveStick(event) {
    const rect = this.joystick.getBoundingClientRect();
    const knobSize = this.knob.getBoundingClientRect().width;
    const radius = Math.max(12, (Math.min(rect.width, rect.height) - knobSize) / 2 - 5);
    const [dx,dy] = gameDelta(event.clientX - rect.left - rect.width / 2,
      event.clientY - rect.top - rect.height / 2, this.rotated());
    const value = joystickValue(dx, dy, radius);
    this.player.touchMove.x = value.x;this.player.touchMove.y = value.y;
    this.knob.style.setProperty('--stick-x', `${value.knobX}px`);
    this.knob.style.setProperty('--stick-y', `${value.knobY}px`);
  }

  centerStick() {
    this.player.touchMove.x = 0;this.player.touchMove.y = 0;
    this.knob.style.setProperty('--stick-x', '0px');this.knob.style.setProperty('--stick-y', '0px');
    this.joystick.classList.remove('active');
  }

  release(element, id) {
    if (id === null) return;
    try { if (element.hasPointerCapture(id)) element.releasePointerCapture(id); } catch { /* Pointer already ended. */ }
  }

  reset() {
    const stick = this.stickPointer, look = this.lookPointer;
    this.stickPointer = null;this.lookPointer = null;
    this.centerStick();this.release(this.joystick, stick);this.release(this.surface, look);
  }
}

export async function enterLandscape(element, doc, screenObject) {
  // Fullscreen requires a gesture. CSS keeps the game horizontal if either API fails.
  try {
    if (element && !doc.fullscreenElement && !doc.webkitFullscreenElement) {
      if (element.requestFullscreen) await element.requestFullscreen();
      else if (element.webkitRequestFullscreen) await element.webkitRequestFullscreen();
    }
  } catch { /* Some browsers allow locking without fullscreen. */ }
  try { if (screenObject.orientation?.lock) await screenObject.orientation.lock('landscape'); }
  catch { /* Keep the rotated viewport. */ }
}
