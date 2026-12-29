// 玩家：视角、移动、碰撞、跳跃/蹲/冲刺、生命与回血、相机反馈。
import * as THREE from 'three';
import { CONFIG } from '../config.js';

const P = CONFIG.player;

export class Player {
  constructor(camera, collisionWorld, input, callbacks = {}) {
    this.camera = camera;
    this.world = collisionWorld;
    this.input = input;
    this.cb = callbacks;

    this.pos = new THREE.Vector3(0, 0, 0);
    this.vel = new THREE.Vector3();
    this.yaw = 0;
    this.pitch = 0;
    this.height = P.height;
    this.targetHeight = P.height;
    this.eye = P.eyeHeight;

    this.health = P.health;
    this.alive = true;
    this.grounded = true;
    this.wasGrounded = true;
    this.coyote = 0;
    this.jumpBuffer = 0;
    this.fallingSpeed = 0;

    this.recoilPitch = 0;
    this.recoilYaw = 0;
    this.shake = 0;
    this.shakeTime = 0;

    this.bobPhase = 0;
    this.landDip = 0;
    this.stepDistance = 0;

    this.lastDamageTime = -999;
    this.lastLook = { dx: 0, dy: 0 };
    this.movementFactor = 0;
    this.sprinting = false;
    this.crouching = false;
    this.moving = false;
    this.sensitivityScale = 1;
    this.shakeEnabled = true;
    this.godMode = false;
    this.speed = 0;

    this._time = 0;
  }

  reset(x, y, z, yaw = 0) {
    this.pos.set(x, y, z);
    this.vel.set(0, 0, 0);
    this.yaw = yaw;
    this.pitch = 0;
    this.health = P.health;
    this.alive = true;
    this.grounded = true;
    this.coyote = 0;
    this.jumpBuffer = 0;
    this.recoilPitch = 0;
    this.recoilYaw = 0;
    this.shake = 0;
    this.landDip = 0;
    this.height = P.height;
    this.targetHeight = P.height;
    this.eye = P.eyeHeight;
    this.lastDamageTime = -999;
    this.updateCamera(0);
  }

  get eyePos() {
    return new THREE.Vector3(this.pos.x, this.pos.y + this.eye, this.pos.z);
  }

  get forward() {
    return new THREE.Vector3(
      -Math.sin(this.yaw) * Math.cos(this.pitch),
      Math.sin(this.pitch),
      -Math.cos(this.yaw) * Math.cos(this.pitch),
    );
  }

  addRecoil(pitchDelta, yawDelta) {
    this.recoilPitch += pitchDelta;
    this.recoilYaw += yawDelta;
  }

  addShake(amount, duration = 0.18) {
    if (!this.shakeEnabled) return;
    this.shake = Math.max(this.shake, amount);
    this.shakeTime = Math.max(this.shakeTime, duration);
  }

  damage(amount, sourcePos = null) {
    if (!this.alive || this.godMode) return;
    this.health = Math.max(0, this.health - amount);
    this.lastDamageTime = this._time;
    this.cb.onDamage?.(amount, sourcePos, this.health);
    this.addShake(0.6, 0.25);
    if (this.health <= 0) {
      this.alive = false;
      this.cb.onDeath?.();
    }
  }

  heal(amount) {
    this.health = Math.min(P.health, this.health + amount);
  }

  update(dt, { adsT = 0, enabled = true, time = 0 } = {}) {
    this._time = time;
    if (!enabled || !this.alive) {
      this.updateCamera(dt);
      return;
    }

    /* ---------- 视角 ---------- */
    const look = this.input.consumeLook();
    this.lastLook.dx = look.dx;
    this.lastLook.dy = look.dy;
    const sensScale = 1 - adsT * (1 - P.adsSensitivityScale);
    const sens = P.mouseSensitivity * this.sensitivityScale * sensScale;
    this.yaw -= look.dx * sens;
    const invert = this.cb.getInvertY?.() ? -1 : 1;
    this.pitch -= look.dy * sens * invert;
    this.pitch = Math.max(-1.45, Math.min(1.45, this.pitch));

    /* ---------- 蹲 ---------- */
    const wantCrouch = this.input.isDown('ControlLeft') || this.input.isDown('ControlRight') || this.input.isDown('KeyC');
    this.crouching = wantCrouch && adsT < 0.5;
    this.targetHeight = this.crouching ? P.crouchHeight : P.height;
    this.height += (this.targetHeight - this.height) * Math.min(1, dt * 12);
    const targetEye = this.crouching ? P.crouchEyeHeight : P.eyeHeight;
    this.eye += (targetEye - this.eye) * Math.min(1, dt * 12);

    /* ---------- 移动 ---------- */
    const mx = this.input.moveX;
    const mz = this.input.moveZ;
    const hasInput = mx !== 0 || mz !== 0;

    this.sprinting = this.input.isDown('ShiftLeft') || this.input.isDown('ShiftRight');
    if (adsT > 0.2 || this.crouching || !hasInput) this.sprinting = false;

    let speed = P.walkSpeed;
    if (this.crouching) speed = P.crouchSpeed;
    else if (adsT > 0.5) speed = P.adsSpeed;
    else if (this.sprinting) speed = P.sprintSpeed;

    const forward = new THREE.Vector3(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
    const right = new THREE.Vector3(Math.cos(this.yaw), 0, -Math.sin(this.yaw));
    const desired = new THREE.Vector3()
      .addScaledVector(forward, -mz)
      .addScaledVector(right, mx);
    if (desired.lengthSq() > 0) desired.normalize().multiplyScalar(speed);

    const accel = this.grounded ? P.acceleration : P.acceleration * P.airControl;
    this.vel.x += (desired.x - this.vel.x) * Math.min(1, accel * dt);
    this.vel.z += (desired.z - this.vel.z) * Math.min(1, accel * dt);
    if (hasInput && this.grounded) {
      const hs = Math.hypot(this.vel.x, this.vel.z);
      if (hs > speed) { this.vel.x *= speed / hs; this.vel.z *= speed / hs; }
    }

    // 跳跃（含缓冲与 coyote time）
    if (this.input.wasPressed('Space')) this.jumpBuffer = P.jumpBuffer;
    this.jumpBuffer = Math.max(0, this.jumpBuffer - dt);
    this.coyote = this.grounded ? P.coyoteTime : Math.max(0, this.coyote - dt);
    if (this.jumpBuffer > 0 && (this.grounded || this.coyote > 0)) {
      this.vel.y = P.jumpSpeed;
      this.grounded = false;
      this.coyote = 0;
      this.jumpBuffer = 0;
      this.cb.onJump?.();
    }

    // 重力
    this.vel.y -= P.gravity * dt;
    this.fallingSpeed = this.vel.y;

    // 积分与碰撞
    const delta = { x: this.vel.x * dt, y: this.vel.y * dt, z: this.vel.z * dt };
    const res = this.world.movePlayer(this.pos, delta, P.radius, this.height, {
      stepHeight: P.stepHeight,
      grounded: this.grounded,
    });

    const horizontalBlocked = Math.abs(res.x - (this.pos.x + delta.x)) > 1e-3 || Math.abs(res.z - (this.pos.z + delta.z)) > 1e-3;
    if (horizontalBlocked) {
      if (Math.abs(res.x - (this.pos.x + delta.x)) > 1e-3) this.vel.x = 0;
      if (Math.abs(res.z - (this.pos.z + delta.z)) > 1e-3) this.vel.z = 0;
    }
    this.pos.set(res.x, res.y, res.z);

    const wasGrounded = this.wasGrounded;
    this.grounded = res.grounded;
    if (this.grounded) {
      if (!wasGrounded && this.fallingSpeed < -4) {
        this.landDip = Math.min(0.16, Math.abs(this.fallingSpeed) * 0.012);
        this.cb.onLand?.(this.fallingSpeed);
      }
      if (this.vel.y < 0) this.vel.y = 0;
    }
    if (res.ceiling && this.vel.y > 0) this.vel.y = 0;
    this.wasGrounded = this.grounded;

    if (this.pos.y < -8) this.reset(0, 0, 0, this.yaw);

    /* ---------- 状态 ---------- */
    this.speed = Math.hypot(this.vel.x, this.vel.z);
    this.moving = this.speed > 0.35;
    const speedFrac = Math.min(1, this.speed / P.walkSpeed);
    this.movementFactor = speedFrac;

    // 脚步
    if (this.grounded && this.moving) {
      this.stepDistance += this.speed * dt;
      const interval = this.sprinting ? 1.75 : this.crouching ? 3.2 : 2.15;
      if (this.stepDistance > interval) {
        this.stepDistance = 0;
        this.cb.onFootstep?.(this.sprinting, this.speed);
      }
    }
    // 头部摆动
    if (this.grounded && this.moving) {
      this.bobPhase += dt * P.bobFrequency * (0.6 + speedFrac * 0.7);
    } else {
      this.bobPhase += dt * 1.2;
    }
    this.landDip = Math.max(0, this.landDip - dt * 0.9);

    /* ---------- 回血 ---------- */
    if (this.health > 0 && this.health < P.health && time - this.lastDamageTime > P.regenDelay) {
      this.health = Math.min(P.health, this.health + P.regenRate * dt);
    }

    // 后坐力回正
    const rec = Math.exp(-CONFIG.weapon.recoilRecover * dt);
    this.recoilPitch *= rec;
    this.recoilYaw *= rec;

    this.updateCamera(dt, speedFrac);
  }

  updateCamera(dt, speedFrac = 0) {
    const bobAmp = this.sprinting ? P.sprintBobAmount : P.bobAmount;
    const bobX = Math.cos(this.bobPhase * 0.5) * bobAmp * speedFrac;
    const bobY = Math.abs(Math.sin(this.bobPhase)) * bobAmp * speedFrac;

    let shakeZ = 0, shakeX = 0, shakeY = 0;
    if (this.shakeTime > 0) {
      this.shakeTime -= dt;
      const k = Math.max(0, this.shakeTime / 0.25) * this.shake;
      shakeX = (Math.random() - 0.5) * k * 0.05;
      shakeY = (Math.random() - 0.5) * k * 0.05;
      shakeZ = (Math.random() - 0.5) * k * 0.035;
      this.shake = Math.max(0, this.shake - dt * 3.5);
    }

    this.camera.position.set(
      this.pos.x + bobX,
      this.pos.y + this.eye + bobY - this.landDip,
      this.pos.z,
    );
    this.camera.rotation.set(
      this.pitch + this.recoilPitch + shakeY,
      this.yaw + this.recoilYaw + shakeX,
      shakeZ,
    );
  }

  // 交互：按住 E
  isInteracting() {
    return this.input.isDown('KeyE');
  }
}
