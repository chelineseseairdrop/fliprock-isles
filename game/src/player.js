// The player's body and eyes. A box walks and jumps along whichever way gravity points, so after a
// flip it stands on a ceiling: the camera rolls a half turn, the eye slides to the other end of the
// body, and strafing mirrors so "right" stays right on a rolled screen. The raycast reaches from the
// eye for breaking and placing.
import * as THREE from 'three';
import { AIR, GRAVITY_DOWN, GRAVITY_UP, PLAYER } from './config.js';

const EPS = 0.001;
const HALF_PI = Math.PI * 0.5;
/** Sub-steps of at most this many blocks keep a fast fall from tunnelling through the floor. */
const MAX_STEP = 0.2;

export class Player {
  constructor(camera, world) {
    this.camera = camera;
    this.world = world;
    this.position = new THREE.Vector3(0, 0, 0);
    this.velocity = new THREE.Vector3(0, 0, 0);
    this.gravity = GRAVITY_DOWN;
    this.grounded = false;
    this.yaw = 0;
    this.pitch = 0;
    this.roll = 0;
    this.eyeShift = PLAYER.eye;
    this.walkTime = 0;
    this.bob = 0;
    this.jumpHeld = false;
    this.jumpBuffer = 0;
    this.landed = 0;
    this.camera.rotation.order = 'YXZ';
  }

  /** Drop the player at a world position (its box's centre), facing `yaw` and `pitch`. */
  reset(x, y, z, yaw = 0, pitch = 0, gravity = GRAVITY_DOWN) {
    this.position.set(x, y, z);
    this.velocity.set(0, 0, 0);
    this.gravity = gravity;
    this.grounded = false;
    this.yaw = yaw;
    this.pitch = pitch;
    this.roll = gravity === GRAVITY_UP ? Math.PI : 0;
    this.eyeShift = PLAYER.eye * gravity;
    this.walkTime = 0;
    this.bob = 0;
    this.landed = 0;
    this.jumpHeld = false;
    this.jumpBuffer = 0;
    this.updateCamera(1);
  }

  /** True when the player's box at (x,y,z) overlaps a solid block. */
  collidesAt(x, y, z) {
    const hw = PLAYER.halfWidth - EPS;
    const hh = PLAYER.halfHeight - EPS;
    const x0 = Math.floor(x - hw);
    const x1 = Math.floor(x + hw);
    const y0 = Math.floor(y - hh);
    const y1 = Math.floor(y + hh);
    const z0 = Math.floor(z - hw);
    const z1 = Math.floor(z + hw);
    for (let by = y0; by <= y1; by += 1) {
      for (let bz = z0; bz <= z1; bz += 1) {
        for (let bx = x0; bx <= x1; bx += 1) {
          if (this.world.isBlocking(bx, by, bz)) return true;
        }
      }
    }
    return false;
  }

  /** Is there solid ground a hair beyond the player's feet, the way gravity points? */
  touchesGround() {
    return this.collidesAt(this.position.x, this.position.y + this.gravity * 0.05, this.position.z);
  }

  /** The soles of the player's box, in world y. */
  feetY() {
    return this.position.y - PLAYER.halfHeight * this.gravity;
  }

  /** Turn the view; both axes invert while upside-down so the mouse moves the world the same way. */
  look(dx, dy, sensitivity = 0.0021) {
    const sign = this.gravity === GRAVITY_UP ? -1 : 1;
    this.yaw -= dx * sensitivity * sign;
    this.pitch -= dy * sensitivity * sign;
    const limit = HALF_PI - 0.012;
    this.pitch = Math.max(-limit, Math.min(limit, this.pitch));
  }

  /** Flip gravity, and with it every surface the player can stand on. */
  flip(launch = 3.4) {
    this.gravity = this.gravity === GRAVITY_DOWN ? GRAVITY_UP : GRAVITY_DOWN;
    this.grounded = false;
    // A small push the new way, so the fall starts at once and reads as a launch, not a drift.
    this.velocity.y = this.gravity * launch;
    this.jumpBuffer = 0;
  }

  /** Settle the body where it is, e.g. when a staged scene puts the player down. */
  land() {
    this.velocity.y = 0;
    this.grounded = true;
  }

  /**
   * The horizontal velocity the held keys ask for, in world space. The camera's forward is
   * (-sin, -cos) and its right is (cos, -sin); when the screen is rolled, the body's right mirrors so
   * that `D` still walks to the right of what the player sees.
   */
  wishVelocity(move, speed) {
    let ix = 0;
    let iz = 0;
    if (move.forward) iz -= 1;
    if (move.back) iz += 1;
    if (move.left) ix -= 1;
    if (move.right) ix += 1;
    const length = Math.hypot(ix, iz);
    if (length === 0) return { x: 0, z: 0 };
    ix /= length;
    iz /= length;
    if (this.gravity === GRAVITY_UP) ix = -ix;
    const sin = Math.sin(this.yaw);
    const cos = Math.cos(this.yaw);
    return {
      x: (-sin * -iz + cos * ix) * speed,
      z: (-cos * -iz - sin * ix) * speed,
    };
  }

  /**
   * Advance the body: `move` holds the four directions wanted and whether jump is held, `dt` seconds.
   * Movement is resolved one axis at a time against the block grid.
   */
  step(dt, move) {
    const speed = move.sprint ? PLAYER.sprintSpeed : PLAYER.walkSpeed;
    const wish = this.wishVelocity(move, speed);
    // Grip is much stronger on the ground than in the air, so a jump keeps its momentum.
    const blend = 1 - Math.exp(-dt * (this.grounded ? 20 : 8));
    this.velocity.x += (wish.x - this.velocity.x) * blend;
    this.velocity.z += (wish.z - this.velocity.z) * blend;

    // A short coyote-time on the buffer, so a jump pressed just before landing still fires.
    if (this.grounded) this.jumpBuffer = 0.12;
    else this.jumpBuffer = Math.max(0, this.jumpBuffer - dt);
    if (move.jump && !this.jumpHeld) this.jumpBuffer = 0.12;
    this.jumpHeld = move.jump;
    if (this.jumpBuffer > 0 && this.grounded) {
      this.velocity.y = this.gravity * PLAYER.jumpSpeed;
      this.jumpBuffer = 0;
      this.grounded = false;
    }

    this.velocity.y -= PLAYER.gravity * this.gravity * dt;
    const terminal = PLAYER.terminal;
    this.velocity.y = Math.max(-terminal, Math.min(terminal, this.velocity.y));

    const horizontal = Math.hypot(this.velocity.x, this.velocity.z);
    if (horizontal > 0.6 && this.grounded) this.walkTime += dt * (horizontal / PLAYER.walkSpeed) * 9;
    this.bob += (Math.min(1, horizontal / 4) * (this.grounded ? 1 : 0) - this.bob) * Math.min(1, dt * 6);

    const wasAirborne = !this.grounded;
    const fallSpeed = Math.abs(this.velocity.y);
    this.moveAxis('x', this.velocity.x * dt);
    this.moveAxis('z', this.velocity.z * dt);
    this.moveAxis('y', this.velocity.y * dt);

    this.grounded = this.touchesGround() && Math.abs(this.velocity.y) < 8;
    if (this.grounded) {
      if (this.velocity.y * this.gravity > 0) this.velocity.y = 0;
      if (wasAirborne && fallSpeed > 4) this.landed = Math.min(1, fallSpeed * 0.05 + 0.3);
    }
    this.landed = Math.max(0, this.landed - dt * 4);
  }

  /** Try one axis of motion in small steps, backing out on the first block hit. */
  moveAxis(axis, delta) {
    if (delta === 0) return;
    const steps = Math.max(1, Math.ceil(Math.abs(delta) / MAX_STEP));
    const part = delta / steps;
    for (let i = 0; i < steps; i += 1) {
      const before = this.position[axis];
      this.position[axis] += part;
      if (this.collidesAt(this.position.x, this.position.y, this.position.z)) {
        this.position[axis] = before;
        if (axis === 'y') {
          // Stopped by a floor or a ceiling: whichever it was, the body is resting on it.
          if (part * this.gravity > 0) this.grounded = true;
          this.velocity.y = 0;
        } else {
          this.velocity[axis] = 0;
        }
        return;
      }
    }
  }

  /** The eye's world position: above the body's centre normally, below it when flipped. */
  eyePosition(target = new THREE.Vector3()) {
    return target.set(this.position.x, this.position.y + this.eyeShift, this.position.z);
  }

  /** Put the camera at the eye and turn it by yaw, pitch and the smoothed roll. */
  updateCamera(dt) {
    // The eye slides from one end of the body to the other as gravity turns over, at the same rate as
    // the roll, so the whole turn reads as one movement.
    const eyeTarget = PLAYER.eye * this.gravity;
    this.eyeShift += (eyeTarget - this.eyeShift) * Math.min(1, dt * PLAYER.rollRate);

    const rollTarget = this.gravity === GRAVITY_UP ? Math.PI : 0;
    let diff = rollTarget - this.roll;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    this.roll += diff * Math.min(1, dt * PLAYER.rollRate);

    const sway = Math.sin(this.walkTime) * 0.045 * this.bob;
    const lift = Math.abs(Math.cos(this.walkTime)) * 0.035 * this.bob;
    this.eyePosition(this.camera.position);
    // A little head bob along the body's own up, which is gravity's opposite.
    this.camera.position.y += (lift - this.landed * 0.16) * -this.gravity;
    this.camera.rotation.set(this.pitch, this.yaw, this.roll + sway * this.gravity);
  }

  /** What block the eye is looking at within reach: `{x,y,z,nx,ny,nz,distance}` or null. */
  raycast(maxDistance = PLAYER.reach) {
    const origin = this.eyePosition(new THREE.Vector3());
    const dir = new THREE.Vector3();
    this.camera.getWorldDirection(dir);
    return this.raycastAlong(origin, dir, maxDistance);
  }

  /** Walk the voxel grid with the DDA algorithm, returning the first cell that holds a block. */
  raycastAlong(origin, dir, maxDistance) {
    let x = Math.floor(origin.x);
    let y = Math.floor(origin.y);
    let z = Math.floor(origin.z);
    const stepX = dir.x > 0 ? 1 : -1;
    const stepY = dir.y > 0 ? 1 : -1;
    const stepZ = dir.z > 0 ? 1 : -1;
    const deltaX = dir.x === 0 ? Infinity : Math.abs(1 / dir.x);
    const deltaY = dir.y === 0 ? Infinity : Math.abs(1 / dir.y);
    const deltaZ = dir.z === 0 ? Infinity : Math.abs(1 / dir.z);
    let maxX = dir.x === 0 ? Infinity : (stepX > 0 ? x + 1 - origin.x : origin.x - x) * deltaX;
    let maxY = dir.y === 0 ? Infinity : (stepY > 0 ? y + 1 - origin.y : origin.y - y) * deltaY;
    let maxZ = dir.z === 0 ? Infinity : (stepZ > 0 ? z + 1 - origin.z : origin.z - z) * deltaZ;
    // The face the ray came in through, which placing uses: it is the empty cell beside the block.
    let nx = 0;
    let ny = 0;
    let nz = 0;
    let distance = 0;
    for (let guard = 0; guard < 256; guard += 1) {
      const id = this.world.get(x, y, z);
      if (id !== AIR) return { x, y, z, nx, ny, nz, distance };
      if (maxX < maxY && maxX < maxZ) {
        x += stepX;
        distance = maxX;
        maxX += deltaX;
        nx = -stepX;
        ny = 0;
        nz = 0;
      } else if (maxY < maxZ) {
        y += stepY;
        distance = maxY;
        maxY += deltaY;
        nx = 0;
        ny = -stepY;
        nz = 0;
      } else {
        z += stepZ;
        distance = maxZ;
        maxZ += deltaZ;
        nx = 0;
        ny = 0;
        nz = -stepZ;
      }
      if (distance > maxDistance) return null;
    }
    return null;
  }
}

// Authored in this session.
// R2 retry: re-authored by Freebuff session 12.
