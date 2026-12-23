import { MathUtils, Vector3 } from 'three';

// The editor can replace the gate or clone its template. Cache panels per instance.
const gates = new WeakMap();

export function updateSouthGate(root, playerPosition, delta) {
  if (!root?.visible) return false;
  let state = gates.get(root);
  if (!state) {
    const panels = [];
    root.traverse(node => {
      if (node.userData.southSlide) panels.push(node);
    });
    state = { panels, local: new Vector3(), opening: false, progress: 0 };
    gates.set(root, state);
  }
  if (!state.panels.length) return false;

  // Distance to the span between the piers, in the gate's own scaled coordinates.
  const { x, y, z } = root.worldToLocal(state.local.copy(playerPosition));
  const distance = Math.hypot(Math.max(0, Math.abs(x) - 8.2), y, z);
  if (distance <= 10) state.opening = true;
  if (distance >= 13) state.opening = false;

  // A jump directly into either lane must clear the panels on the first frame.
  const step = delta / 0.85;
  const progress = distance <= 3 ? 1 : MathUtils.clamp(state.progress + (state.opening ? step : -step), 0, 1);
  if (progress === state.progress) return false;
  state.progress = progress;
  const fraction = MathUtils.smoothstep(progress, 0, 1);
  for (const panel of state.panels) {
    const { closed, open } = panel.userData.southSlide;
    panel.position.x = MathUtils.lerp(closed, open, fraction);
  }
  return true;
}
