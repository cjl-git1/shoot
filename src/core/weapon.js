// 玩家武器：程序化 M4 视图模型、射击/后坐力/ADS/换弹、曳光与命中反馈。
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { getTextureLibrary } from './textures.js';
import { CONFIG } from '../config.js';

const W = CONFIG.weapon;
const DEG = Math.PI / 180;

export class Weapon {
  constructor({ camera, scene, player, audio, effects }) {
    this.camera = camera;
    this.scene = scene;
    this.player = player;
    this.audio = audio;
    this.effects = effects;
    this.lib = getTextureLibrary();

    this.magSize = W.magSize;
    this.ammo = W.magSize;
    this.reserve = W.reserve;
    this.reloading = false;
    this.reloadT = 0;
    this.cooldown = 0;
    this.triggerReleased = true;
    this.adsT = 0;
    this.heat = 0;
    this.recoilZ = 0;
    this.recoilRot = 0;
    this.swayX = 0;
    this.swayY = 0;
    this.kickTime = 0;
    this.shots = 0;
    this.hits = 0;
    this.headshots = 0;
    this.lastShotTime = -10;
    this.lastMuzzleWorld = new THREE.Vector3();
    this.baseFov = CONFIG.render.fov;
    this.fovDirty = false;

    this.ctx = null; // 由 main 注入：raycastShot / onHit / hud
    this.buildViewScene();
    this.buildViewModel();
  }

  buildViewScene() {
    this.viewScene = new THREE.Scene();
    this.viewCamera = new THREE.PerspectiveCamera(55, this.camera.aspect || 1.6, 0.01, 5);
    this.viewScene.environment = this.scene.environment || null;
    this.viewScene.environmentIntensity = 0.45;
    // 主光
    const key = new THREE.DirectionalLight(0xffe2b8, 2.6);
    key.position.set(1.1, 1.4, 0.9);
    key.target.position.set(0, 0, -0.4);
    this.viewScene.add(key, key.target);
    // 冷色补光
    const fill = new THREE.HemisphereLight(0x9fb8dd, 0x3a2f22, 0.9);
    this.viewScene.add(fill);
    // 轮廓光
    const rim = new THREE.DirectionalLight(0xa9c6ff, 1.3);
    rim.position.set(-1.2, 0.6, -0.8);
    rim.target.position.set(0, 0, -0.4);
    this.viewScene.add(rim, rim.target);
  }

  buildViewModel() {
    const L = this.lib.materials;
    const root = new THREE.Group();
    root.position.set(0.15, -0.16, -0.55);
    root.scale.setScalar(0.46);
    this.viewCamera.add(root);
    this.viewScene.add(this.viewCamera);
    this.root = root;
    this.hipPos = new THREE.Vector3(0.15, -0.16, -0.55);
    this.adsPos = new THREE.Vector3(0, -0.0497, -0.5);

    const add = (geom, mat, x, y, z, rx = 0, ry = 0, rz = 0) => {
      const mesh = new THREE.Mesh(geom, mat);
      mesh.position.set(x, y, z);
      mesh.rotation.set(rx, ry, rz);
      mesh.castShadow = false;
      mesh.receiveShadow = false;
      root.add(mesh);
      return mesh;
    };

    // 机匣
    add(new RoundedBoxGeometry(0.072, 0.095, 0.30, 2, 0.012), L.gunmetal, 0, 0.01, -0.06);
    add(new THREE.BoxGeometry(0.056, 0.016, 0.34), L.darkSteel, 0, 0.064, -0.07);
    // 护木
    add(new RoundedBoxGeometry(0.064, 0.072, 0.30, 2, 0.01), L.polymer, 0, 0.008, -0.30);
    for (let i = 0; i < 6; i++) {
      add(new THREE.BoxGeometry(0.068, 0.006, 0.012), L.darkSteel, 0, 0.046, -0.18 - i * 0.045);
    }
    add(new THREE.BoxGeometry(0.068, 0.012, 0.2), L.tanPolymer, 0, 0.054, -0.30);
    // 枪管与枪口
    add(new THREE.CylinderGeometry(0.011, 0.011, 0.36, 10), L.darkSteel, 0, 0.012, -0.60, Math.PI / 2);
    add(new THREE.CylinderGeometry(0.018, 0.016, 0.06, 8), L.darkSteel, 0, 0.012, -0.79, Math.PI / 2);
    this.muzzleLocal = new THREE.Vector3(0, 0.012, -0.82);
    // 准星
    add(new THREE.BoxGeometry(0.006, 0.028, 0.01), L.darkSteel, 0, 0.056, -0.73);
    // 红点镜
    add(new THREE.BoxGeometry(0.05, 0.022, 0.075), L.darkSteel, 0, 0.084, -0.10);
    add(new THREE.CylinderGeometry(0.028, 0.028, 0.075, 12, 1, true), L.darkSteel, 0, 0.105, -0.10, Math.PI / 2);
    const glass = add(new THREE.CircleGeometry(0.026, 16), L.darkGlass, 0, 0.105, -0.135);
    glass.material.transparent = true;
    const dot = add(new THREE.SphereGeometry(0.008, 8, 8), L.sightDot, 0, 0.108, -0.129);
    dot.material = new THREE.MeshBasicMaterial({ color: 0xff3322 });
    this.sightDot = dot;
    const dotGlowMat = new THREE.SpriteMaterial({
      map: this.lib.particles.flash,
      color: 0xff2a18,
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.sightGlow = new THREE.Sprite(dotGlowMat);
    this.sightGlow.position.set(0, 0.108, -0.128);
    this.sightGlow.scale.set(0.02, 0.02, 1);
    root.add(this.sightGlow);
    // 枪托
    add(new RoundedBoxGeometry(0.05, 0.085, 0.14, 2, 0.012), L.polymer, 0, -0.002, 0.15);
    add(new THREE.BoxGeometry(0.052, 0.09, 0.025), L.polymer, 0, -0.002, 0.222);
    add(new THREE.BoxGeometry(0.056, 0.06, 0.08), L.polymer, 0, -0.02, 0.10);
    // 握把
    add(new RoundedBoxGeometry(0.042, 0.11, 0.055, 2, 0.01), L.polymer, 0, -0.075, 0.035, 0.28);
    // 弹匣
    this.mag = add(new RoundedBoxGeometry(0.045, 0.16, 0.08, 2, 0.008), L.polymer, 0, -0.115, -0.07, 0.18);
    this.magHome = this.mag.position.clone();
    // 拉机柄
    this.bolt = add(new THREE.BoxGeometry(0.05, 0.018, 0.02), L.darkSteel, 0.03, 0.045, 0.02);

    // 手与手臂
    add(new RoundedBoxGeometry(0.058, 0.075, 0.10, 2, 0.02), L.gloves, 0.008, -0.115, 0.05, 0.3);
    add(new RoundedBoxGeometry(0.062, 0.055, 0.13, 2, 0.02), L.gloves, -0.006, -0.055, -0.30);
    add(new THREE.CapsuleGeometry(0.035, 0.22, 4, 8), L.gloves, 0.075, -0.16, 0.13, 0.9, 0.35);
    add(new THREE.CapsuleGeometry(0.034, 0.24, 4, 8), L.gloves, -0.06, -0.13, -0.16, 0.7, -0.5);

    // 枪口火光
    const flashMat = new THREE.SpriteMaterial({
      map: this.lib.particles.flash,
      color: 0xffd9a0,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.flashSprite = new THREE.Sprite(flashMat);
    this.flashSprite.position.copy(this.muzzleLocal);
    this.flashSprite.scale.set(0.3, 0.3, 1);
    root.add(this.flashSprite);
    this.flashLife = 0;

    // 枪口补光由 effects 在世界场景中处理
  }

  setContext(ctx) {
    this.ctx = ctx; // { raycastShot, hud, onHit, enemies }
  }

  get isAds() { return this.adsT > 0.5; }

  startReload() {
    if (this.reloading || this.ammo >= this.magSize || this.reserve <= 0) return;
    this.reloading = true;
    this.reloadT = 0;
    this._reloadSnd = 0;
    this.audio.reloadStep(0);
  }

  refillReserve(amount = W.reserve) {
    this.reserve = Math.min(W.reserve, this.reserve + amount);
  }

  refillFull() {
    this.ammo = this.magSize;
    this.reserve = W.reserve;
  }

  resetStats() {
    this.shots = 0; this.hits = 0; this.headshots = 0;
    this.ammo = this.magSize; this.reserve = W.reserve;
    this.reloading = false; this.reloadT = 0;
  }

  _spreadAngle() {
    const base = this.adsT > 0.5 ? W.adsSpread : W.hipSpread;
    const move = this.player.movementFactor * 1.15 * DEG;
    return Math.min(W.maxSpread, base + this.heat + move - (this.player.crouching ? 0.2 * DEG : 0));
  }

  _flash() {
    this.flashLife = 0.05;
    this.flashSprite.material.opacity = 1;
    this.flashSprite.scale.setScalar(0.26 + Math.random() * 0.12);
    this.flashSprite.material.rotation = Math.random() * Math.PI * 2;
  }

  update(dt, time, { canFire = true, input } = {}) {
    if (!input) input = this.player.input;

    /* ---------- ADS ---------- */
    const wantAds = input.mouse.right && !this.reloading && canFire;
    const target = wantAds ? 1 : 0;
    this.adsT += (target - this.adsT) * Math.min(1, dt / Math.max(0.02, W.adsTime));
    this.adsT = Math.max(0, Math.min(1, this.adsT));

    /* ---------- 冷却 / 散布 ---------- */
    this.cooldown = Math.max(0, this.cooldown - dt);
    this.heat = Math.max(0, this.heat - W.spreadRecover * dt);

    /* ---------- 射击 ---------- */
    if (canFire && input.mouse.left && !this.reloading && this.cooldown <= 0) {
      if (this.ammo > 0) this._fire(time);
      else if (this.triggerReleased) {
        this.audio.empty();
        this.triggerReleased = false;
        this._autoReloadTimer = 0.35;
      }
    }
    if (!input.mouse.left) this.triggerReleased = true;
    if (this._autoReloadTimer > 0) {
      this._autoReloadTimer -= dt;
      if (this._autoReloadTimer <= 0 && this.ammo === 0 && this.reserve > 0) this.startReload();
    }

    /* ---------- 换弹 ---------- */
    if (canFire && input.wasPressed('KeyR')) this.startReload();
    if (this.reloading) {
      this.reloadT += dt;
      const p = this.reloadT / W.reloadTime;
      if (this._reloadSnd === 0 && p > 0.32) { this._reloadSnd = 1; this.audio.reloadStep(1); }
      if (this._reloadSnd === 1 && p > 0.52) { this._reloadSnd = 2; this.audio.reloadStep(2); this.mag.position.set(this.magHome.x, this.magHome.y - 0.22, this.magHome.z + 0.12); }
      if (this._reloadSnd === 2 && p > 0.72) { this._reloadSnd = 3; this.audio.reloadStep(3); this.mag.position.copy(this.magHome); }
      if (p >= 1) {
        const need = this.magSize - this.ammo;
        const take = Math.min(need, this.reserve);
        this.ammo += take;
        this.reserve -= take;
        this.reloading = false;
        this.reloadT = 0;
        this._reloadSnd = 0;
      }
    }

    /* ---------- 后坐力 / 摆动 ---------- */
    this.recoilZ *= Math.exp(-dt * 14);
    this.recoilRot *= Math.exp(-dt * 13);
    this.swayX += (this.player.lastLook.dx * 0.00016 - this.swayX) * Math.min(1, dt * 8);
    this.swayY += (this.player.lastLook.dy * 0.00016 - this.swayY) * Math.min(1, dt * 8);
    this.swayX = Math.max(-0.02, Math.min(0.02, this.swayX));
    this.swayY = Math.max(-0.02, Math.min(0.02, this.swayY));

    // 视图模型位置：hip → ads
    const aa = this.adsT * this.adsT * (3 - 2 * this.adsT);
    const pos = new THREE.Vector3().lerpVectors(this.hipPos, this.adsPos, aa);
    const speedFrac = this.player.movementFactor;
    pos.x += Math.cos(this.player.bobPhase * 0.5) * 0.012 * speedFrac * (1 - aa) + this.swayX;
    pos.y += Math.abs(Math.sin(this.player.bobPhase)) * 0.012 * speedFrac * (1 - aa) + this.swayY - this.player.landDip * 0.25;
    pos.z += this.recoilZ;
    this.root.position.copy(pos);

    this.root.rotation.set(
      this.recoilRot + this.swayY * 6 - (this.player.sprinting ? 0.06 : 0),
      this.swayX * 8 + 0.055 * (1 - aa),
      (this.player.sprinting ? -0.22 : 0) + this.swayX * 4,
    );

    // 换弹动画
    if (this.reloading) {
      const p = Math.min(1, this.reloadT / W.reloadTime);
      const dip = Math.sin(Math.min(1, p * 1.6) * Math.PI);
      this.root.rotation.z += dip * 0.42;
      this.root.rotation.x += dip * 0.28;
      this.root.position.y -= dip * 0.09;
      if (p > 0.35 && p < 0.5) {
        const k = (p - 0.35) / 0.15;
        this.mag.position.y = this.magHome.y - k * 0.18;
      }
    } else {
      this.mag.position.lerp(this.magHome, Math.min(1, dt * 12));
    }

    // 红点镜：开镜时显示光点
    if (this.sightGlow) {
      const show = this.adsT > 0.35;
      this.sightGlow.visible = show;
      this.sightDot.visible = this.adsT > 0.2;
    }

    // 枪口火光
    if (this.flashLife > 0) {
      this.flashLife -= dt;
      this.flashSprite.material.opacity = Math.max(0, this.flashLife / 0.05);
      if (this.flashLife <= 0) this.flashSprite.material.opacity = 0;
    }

    // FOV
    const targetFov = this.baseFov + (W.adsFov - this.baseFov) * aa;
    if (Math.abs(this.camera.fov - targetFov) > 0.01) {
      this.camera.fov = targetFov;
      this.camera.updateProjectionMatrix();
    }

    // HUD
    this.ctx?.hud?.setAmmo?.(this.ammo, this.reserve, this.reloading);
    this.ctx?.hud?.setSpread?.(this._spreadAngle());
    this.ctx?.hud?.setAds?.(this.adsT);
  }

  _fire(time) {
    const s = this.ctx;
    this.shots++;
    this.ammo--;
    this.cooldown = 60 / W.rpm;
    this.lastShotTime = time;

    // 视角后坐力
    this.player.addRecoil(W.recoilPitch * (0.7 + Math.random() * 0.6), (Math.random() - 0.5) * W.recoilYaw * 2);
    this.player.addShake(0.12, 0.08);
    this.recoilZ = 0.045;
    this.recoilRot = 0.05;
    this.heat = Math.min(W.maxSpread, this.heat + W.spreadPerShot);
    this._flash();

    this.root.updateWorldMatrix(true, false);
    // 视图模型在独立场景中，先求视图坐标，再映射回主相机世界
    const muzzleView = this.root.localToWorld(this.muzzleLocal.clone());
    const muzzleWorld = muzzleView.clone().applyMatrix4(this.camera.matrixWorld);
    this.lastMuzzleWorld.copy(muzzleWorld);

    // 射线：相机中心 + 散布
    const origin = new THREE.Vector3();
    this.camera.getWorldPosition(origin);
    const dir = new THREE.Vector3();
    this.camera.getWorldDirection(dir);
    const spread = this._spreadAngle();
    const right = new THREE.Vector3().crossVectors(dir, new THREE.Vector3(0, 1, 0)).normalize();
    const up = new THREE.Vector3().crossVectors(right, dir).normalize();
    const r = Math.sqrt(Math.random()) * Math.tan(spread);
    const ang = Math.random() * Math.PI * 2;
    dir.addScaledVector(right, Math.cos(ang) * r).addScaledVector(up, Math.sin(ang) * r).normalize();

    this.audio.gunshot();
    this.effects.muzzleFlashLight(muzzleWorld, 18);
    this.effects.sparks.spawn(muzzleWorld, { life: 0.06, size: 0.28, opacity: 0.9, color: 0xffc070 });
    this.effects.smoke.spawn(muzzleWorld, {
      vel: dir.clone().multiplyScalar(1.2),
      life: 0.5, size: 0.1, grow: 3, gravity: -0.3, opacity: 0.35,
    });

    if (!s?.raycastShot) return;
    const hit = s.raycastShot(origin, dir, W.range, muzzleWorld);

    if (!hit) {
      this.effects.tracer(muzzleWorld, origin.clone().addScaledVector(dir, Math.min(W.range, 120)));
    } else {
      this.effects.tracer(muzzleWorld, hit.point);
      if (hit.enemy) {
        this.hits++;
        const headshot = hit.part === 'head';
        if (headshot) this.headshots++;
        let dmg = headshot ? W.damageHead : (hit.part === 'legs' ? W.damageBody * 0.75 : W.damageBody);
        const t = Math.max(0, Math.min(1, (hit.dist - W.falloffStart) / (W.falloffEnd - W.falloffStart)));
        dmg *= 1 - t * (1 - W.falloffMin);
        this.effects.impact(hit.point, hit.normal, 'blood');
        this.effects.impact(hit.point, hit.normal, 'dust');
        this.audio.hitmarker(headshot);
        s.hud?.hitmarker?.(headshot);
        s.onHit?.(hit.enemy, hit.part, dmg, hit.point);
      } else {
        const metal = /container|barrel|fuelTank|tower|mast|fence|floodlight|wreck|helipad/.test(hit.collider?.type || '');
        this.effects.impact(hit.point, hit.normal, metal ? 'metal' : 'dust');
        if (!metal) this.effects.decal(hit.point, hit.normal);
        this.audio.impact(metal ? 'metal' : 'dust');
      }
    }

    // 抛壳
    const rightVec = new THREE.Vector3().crossVectors(dir, new THREE.Vector3(0, 1, 0)).normalize();
    this.effects.shell(muzzleWorld.clone().addScaledVector(rightVec, -0.08).add(new THREE.Vector3(0, 0.12, 0)), rightVec, dir);
    // 枪声惊动敌人
    s.enemies?.()?.alertNoise?.(this.player.pos, 32);
  }
}
