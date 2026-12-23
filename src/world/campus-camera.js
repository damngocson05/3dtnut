import { MathUtils, Vector3 } from 'three';
import { playerConfig } from '../character/config.js';

// Walking, jumping and flying share the same eye position and pitch.
export class CampusCamera {
  pitch = 0;
  eye = new Vector3();
  target = new Vector3();

  rotate(dy) {
    this.pitch = MathUtils.clamp(this.pitch + dy, -1.25, 1.25);
  }

  update(camera, player, { yaw, collision }) {
    const p = player.position;
    const x = Math.sin(yaw), z = Math.cos(yaw);
    this.eye.set(p.x, (player.visualY ?? p.y) + playerConfig.camera.eye, p.z);
    this.target.set(p.x + x * .13, this.eye.y, p.z + z * .13);
    camera.position.copy(collision?.cameraPosition(this.eye, this.target, .04) ?? this.target);
    const horizontal = Math.cos(this.pitch);
    this.target.set(x * horizontal, -Math.sin(this.pitch), z * horizontal).add(camera.position);
    camera.lookAt(this.target);
    if (camera.near !== .06) {
      camera.near = .06;
      camera.updateProjectionMatrix();
    }
  }
}
