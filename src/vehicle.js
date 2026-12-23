import * as THREE from 'three';
import { getVehicleGroundElevation } from './mapBuilder.js';
import { playerConfig as cfg } from './character/config.js';
import { cameraRelativeMovement } from './mobileControls.js';

// The invisible player anchor is shared by outdoor and indoor navigation.
export class Vehicle {
  constructor(scene, bounds = null, groundElevation = getVehicleGroundElevation) {
    this.scene = scene;
    this.bounds = bounds;
    this.groundElevation = groundElevation;
    this.position = new THREE.Vector3();
    this.rotationY = 0;
    this.speed = 0;
    this.walkSpeed=cfg.walk;
    this.maxSpeed=cfg.run;
    this.radius=cfg.radius;
    this.height=cfg.height;
    this.stepHeight=cfg.step;
    this.gravity=cfg.gravity;
    this.jumpSpeed=Math.sqrt(2*cfg.gravity*cfg.jumpHeight);
    this.velocity=new THREE.Vector3();
    this.verticalSpeed=0;
    this.flying=false;
    this.onGround=true;
    this.flightCeiling=cfg.flight.ceiling;
    this.actualSpeed = 0;
    this.inputs = { forward: false, backward: false, left: false, right: false, brake: false, run: false, jump: false, descend: false };
    this.touchMove = { x: 0, y: 0, yaw: 0 };
    this.mesh = new THREE.Group();
    this.mesh.userData.isPlayer=true;
    this.mesh.visible=false;
    this.scene.add(this.mesh);
    this.resetPosition(-2.4, -20.9);
  }

  canStandAt(x, z) {
    const ground = this.groundElevation(x, z);
    const y = this.groundAt(x, z, ground + this.stepHeight);
    const position = new THREE.Vector3(x, y, z);
    const result = this.collisionWorld.resolve(position, this.radius, this.height);
    return result.position.distanceTo(position) < 0.01;
  }

  resetPosition(x = 0, z = 0) {
    const ground = this.groundElevation(x, z);
    this.position.set(x, this.groundAt(x, z, ground + this.stepHeight), z);
    this.rotationY = 0;
    this.speed = 0;
    this.velocity.set(0,0,0);
    this.visualY=this.position.y;
    this.verticalSpeed = 0;
    this.actualSpeed = 0;
    this.flying = false;
    this.onGround = true;
    this.jumpWasPressed = Boolean(this.inputs.jump);
    this.touchMove.x = 0;this.touchMove.y = 0;
    this.mesh.position.copy(this.position);
    this.mesh.rotation.set(0, 0, 0);
  }

  setCollisionWorld(world) {
    this.collisionWorld = world;
    this.position.y = this.groundAt(this.position.x, this.position.z, this.position.y + this.stepHeight);
    this.visualY=this.position.y;
    this.mesh.position.copy(this.position);
  }

  groundAt(x, z, ceiling, leadX = 0, leadZ = 0) {
    if (!this.collisionWorld) return this.groundElevation(x,z);
    // Sample the footprint so the leading foot can step onto a stair before
    // the centre of the capsule reaches its vertical riser.
    const points = [[0, 0], [this.radius, 0], [-this.radius, 0], [0, this.radius], [0, -this.radius]];
    if (leadX && leadZ) points.push([leadX * this.radius, leadZ * this.radius]);
    const heights=points.map(([dx,dz])=>this.collisionWorld.groundAt(x+dx,z+dz,ceiling,-Infinity));
    const [center,e,w,n,s]=heights;
    if(!Number.isFinite(center)) return Math.min(ceiling,this.groundElevation(x,z));
    if(Math.abs(e+w-2*center)<cfg.collision.skin && Math.abs(n+s-2*center)<cfg.collision.skin) {
      if(Math.max(...heights)-center<cfg.collision.skin) return center;
      // Halfway along the steepest axis distinguishes stairs from a plane.
      const alongX=Math.abs(e-w)>Math.abs(n-s);
      const mid=this.collisionWorld.groundAt(x+(alongX?this.radius/2:0),z+(alongX?0:this.radius/2),ceiling,-Infinity);
      if(Math.abs(mid-(center+(alongX?e:n))/2)<cfg.collision.skin) return center;
    }
    return Math.max(...heights);
  }

  toggleFlight() {
    if(this.flying) this.velocity.set(0,0,0);
    this.flying = !this.flying;
    this.verticalSpeed = 0;
    this.onGround = false;
    this.jumpWasPressed = Boolean(this.inputs.jump);
    return this.flying;
  }

  update(delta) {
    delta = THREE.MathUtils.clamp(delta, 0, 0.1);
    if (!delta) return;
    const start = this.position.clone();
    const stick=this.touchMove;
    const side=stick.x || Number(this.inputs.right)-Number(this.inputs.left);
    const forward=stick.y || Number(this.inputs.forward)-Number(this.inputs.backward);
    const yaw=this.viewYaw ?? (stick.x || stick.y ? stick.yaw : this.rotationY);
    const direction=cameraRelativeMovement(side,forward,yaw);
    const length=Math.hypot(side,forward);
    const limit=this.flying ? (this.inputs.run?cfg.flight.fast:cfg.flight.normal)
      : this.inputs.run?cfg.run:cfg.walk;
    const factor=this.inputs.brake?0:limit/Math.max(1,length);
    const targetX=direction.x*factor, targetZ=direction.z*factor;
    const dx=targetX-this.velocity.x,dz=targetZ-this.velocity.z;
    if (this.onGround || this.flying) {
      const change=(length && factor?cfg.acceleration:cfg.braking)*delta;
      const fraction=Math.min(1,change/(Math.hypot(dx,dz)||1));
      this.velocity.x+=dx*fraction;
      this.velocity.z+=dz*fraction;
    }
    this.speed=this.velocity.length();
    const moveX=this.velocity.x/(this.speed||1), moveZ=this.velocity.z/(this.speed||1);
    const angle=this.speed>.01?Math.atan2(moveX,moveZ)-this.rotationY:0;
    const turn=Math.atan2(Math.sin(angle),Math.cos(angle));
    this.rotationY+=turn*(1-Math.exp(-cfg.turn*delta));
    if (!this.flying && this.onGround && this.inputs.jump && !this.jumpWasPressed) {
      this.verticalSpeed=this.jumpSpeed;
      this.onGround=false;
    }
    this.jumpWasPressed = this.inputs.jump;

    // Small swept steps prevent running/flying through thin walls and fence bars.
    const steps = Math.max(1, Math.ceil(delta * cfg.collision.hz), Math.ceil(Math.max(Math.abs(this.speed), Math.abs(this.verticalSpeed), 10) * delta / cfg.collision.maxTravel));
    const dt = delta / steps;
    for (let i = 0; i < steps; i++) {
      const previous = this.position.clone();
      const wasGrounded = this.onGround;
      this.position.x += moveX * this.speed * dt;
      this.position.z += moveZ * this.speed * dt;
      const direction = wasGrounded && !this.flying ? Math.sign(this.speed) : 0;
      const floor = this.groundAt(this.position.x, this.position.z, previous.y + (wasGrounded ? this.stepHeight : 0.04),
        moveX * direction, moveZ * direction);
      if (this.flying) {
        this.verticalSpeed = (Number(this.inputs.jump) - Number(this.inputs.descend)) * (this.inputs.run ? cfg.flight.fastRise : cfg.flight.rise);
        this.position.y = Math.min(this.flightCeiling, this.position.y + this.verticalSpeed * dt);
      } else {
        if (wasGrounded && Math.abs(floor - previous.y) <= this.stepHeight) this.position.y = floor;
        else { this.position.y+=(this.verticalSpeed-this.gravity*dt/2)*dt;this.verticalSpeed-=this.gravity*dt; }
      }
      this.onGround = false;
      if (this.collisionWorld) {
        const result = this.collisionWorld.resolve(this.position, this.radius, this.height);
        // Walking may step up a curb/stair, but climbing a high wall requires a jump.
        const lifted=wasGrounded && !this.flying && result.position.y>floor+cfg.collision.skin;
        const lip=lifted && this.collisionWorld.groundAt(this.position.x+moveX*this.radius,
          this.position.z+moveZ*this.radius,previous.y+this.radius,-Infinity);
        if (wasGrounded && !this.flying && (result.position.y-previous.y>this.stepHeight+cfg.collision.skin ||
            (lifted && lip>previous.y+this.stepHeight+cfg.collision.skin))) {
          this.position.copy(previous);this.speed = 0;this.onGround = true;
        } else {
          this.position.copy(result.position);
          for (const normal of result.contacts) {
            if (normal.y > 0.5 && this.verticalSpeed <= 0) { this.onGround = true;this.verticalSpeed = 0; }
            if (normal.y < -0.5 && this.verticalSpeed > 0) this.verticalSpeed = 0;
          }
        }
      }
      if (this.position.y <= floor + 0.001 && this.verticalSpeed <= 0) {
        this.position.y = floor;this.verticalSpeed = 0;this.onGround = true;
      }
      // Standing/following a shallow step needs no downward penetration to register contact.
      if (!this.flying && wasGrounded && Math.abs(this.position.y - floor) < 0.002 && this.verticalSpeed <= 0) this.onGround = true;
    }
    if (this.bounds) {
      const { minX, maxX, minZ, maxZ } = this.bounds;
      const x = THREE.MathUtils.clamp(this.position.x, minX + 0.4, maxX - 0.4);
      const z = THREE.MathUtils.clamp(this.position.z, minZ + 0.4, maxZ - 0.4);
      if (x !== this.position.x || z !== this.position.z) this.speed = 0;
      this.position.x = x;this.position.z = z;
    }
    this.visualY=!this.flying && this.onGround && Math.abs(this.position.y-this.visualY)<=this.stepHeight*2
      ? THREE.MathUtils.damp(this.visualY,this.position.y,cfg.collision.stairDamping,delta) : this.position.y;
    this.mesh.position.copy(this.position);
    this.mesh.position.y=this.visualY;
    this.mesh.rotation.set(0, this.rotationY, 0);
    this.actualSpeed = Math.hypot(this.position.x - start.x, this.position.z - start.z) / delta;
  }

  getSpeedKmh() {
    return Math.round(this.actualSpeed * 3.6);
  }
}
