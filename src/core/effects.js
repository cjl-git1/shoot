// 战场特效：命中粒子、弹孔贴花、曳光弹、抛壳、枪口补光、空气浮尘、爆炸。
import * as THREE from 'three';
import { getTextureLibrary } from './textures.js';

const V3 = THREE.Vector3;
const Q = THREE.Quaternion;

class SpritePool {
  constructor(scene, texture, max, { color = 0xffffff, additive = false } = {}) {
    this.scene = scene;
    this.items = [];
    this.cursor = 0;
    for (let i = 0; i < max; i++) {
      const mat = new THREE.SpriteMaterial({
        map: texture,
        color,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
      });
      const sprite = new THREE.Sprite(mat);
      sprite.visible = false;
      scene.add(sprite);
      this.items.push({
        sprite, mat,
        vel: new V3(),
        life: 0, maxLife: 1,
        size: 0.3, grow: 0, gravity: 0,
        baseOpacity: 1,
      });
    }
  }

  spawn(pos, {
    vel = new V3(), life = 0.5, size = 0.3, grow = 0, gravity = 0, opacity = 0.8, color = null,
  } = {}) {
    const it = this.items[this.cursor];
    this.cursor = (this.cursor + 1) % this.items.length;
    it.sprite.visible = true;
    it.sprite.position.copy(pos);
    it.sprite.scale.set(size, size, 1);
    if (color !== null) it.mat.color.set(color);
    it.mat.opacity = opacity;
    it.life = life;
    it.maxLife = life;
    it.size = size;
    it.grow = grow;
    it.gravity = gravity;
    it.baseOpacity = opacity;
    it.vel.copy(vel);
    return it;
  }

  update(dt) {
    for (const it of this.items) {
      if (it.life <= 0) continue;
      it.life -= dt;
      if (it.life <= 0) {
        it.sprite.visible = false;
        continue;
      }
      it.vel.y -= it.gravity * dt;
      it.sprite.position.addScaledVector(it.vel, dt);
      const t = it.life / it.maxLife;
      it.mat.opacity = it.baseOpacity * t;
      const s = it.size * (1 + it.grow * (1 - t));
      it.sprite.scale.set(s, s, 1);
    }
  }
}

export class Effects {
  constructor(scene, quality) {
    const lib = getTextureLibrary();
    this.scene = scene;
    this.maxDecals = quality.decals;

    this.dust = new SpritePool(scene, lib.particles.dust, 220, { color: 0xcbb089 });
    this.smoke = new SpritePool(scene, lib.particles.smoke, 100, { color: 0x8b8378 });
    this.blood = new SpritePool(scene, lib.particles.blood, 48, { color: 0xaa1a14 });
    this.sparks = new SpritePool(scene, lib.particles.flash, 60, { color: 0xffb060, additive: true });

    /* ---------- 曳光 ---------- */
    this.tracers = [];
    const tracerGeo = new THREE.CylinderGeometry(0.012, 0.012, 1, 4, 1, true);
    for (let i = 0; i < 20; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0xffd9a0,
        transparent: true,
        opacity: 0.9,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });
      const mesh = new THREE.Mesh(tracerGeo, mat);
      mesh.visible = false;
      scene.add(mesh);
      this.tracers.push({ mesh, life: 0 });
    }
    this.tracerCursor = 0;

    /* ---------- 弹孔贴花 ---------- */
    this.decals = [];
    const decalGeo = new THREE.PlaneGeometry(1, 1);
    const decalMat = new THREE.MeshBasicMaterial({
      map: lib.particles.bulletHole,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -6,
      polygonOffsetUnits: -6,
    });
    for (let i = 0; i < 128; i++) {
      const mesh = new THREE.Mesh(decalGeo, decalMat);
      mesh.visible = false;
      mesh.renderOrder = 2;
      scene.add(mesh);
      this.decals.push(mesh);
    }
    this.decalCursor = 0;

    /* ---------- 抛壳 ---------- */
    this.shells = [];
    const shellGeo = new THREE.CylinderGeometry(0.013, 0.013, 0.052, 6);
    const shellMat = new THREE.MeshStandardMaterial({ color: 0xc9a24a, roughness: 0.35, metalness: 0.9 });
    for (let i = 0; i < 28; i++) {
      const mesh = new THREE.Mesh(shellGeo, shellMat);
      mesh.visible = false;
      mesh.castShadow = false;
      scene.add(mesh);
      this.shells.push({ mesh, vel: new V3(), life: 0, spin: new V3() });
    }
    this.shellCursor = 0;

    /* ---------- 枪口补光 ---------- */
    this.flashLight = new THREE.PointLight(0xffc070, 0, 12, 2);
    this.flashLight.position.set(0, 2, 0);
    scene.add(this.flashLight);
    this.flashLightLife = 0;

    /* ---------- 环境浮尘 ---------- */
    this.dustCount = quality.dust;
    this.maxDust = 600;
    const positions = new Float32Array(this.maxDust * 3);
    for (let i = 0; i < this.maxDust; i++) {
      positions[i * 3] = (Math.random() - 0.5) * 70;
      positions[i * 3 + 1] = Math.random() * 10 + 0.2;
      positions[i * 3 + 2] = (Math.random() - 0.5) * 70;
    }
    this.dustGeo = new THREE.BufferGeometry();
    this.dustGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    this.dustGeo.setDrawRange(0, this.dustCount);
    this.dustMat = new THREE.PointsMaterial({
      map: lib.particles.dust,
      color: 0xd8c4a0,
      size: 0.09,
      transparent: true,
      opacity: 0.5,
      depthWrite: false,
      sizeAttenuation: true,
    });
    this.dustPoints = new THREE.Points(this.dustGeo, this.dustMat);
    this.dustPoints.frustumCulled = false;
    scene.add(this.dustPoints);

    // 大气薄雾层
    this.haze = [];
    for (let i = 0; i < 7; i++) {
      const mat = new THREE.SpriteMaterial({
        map: lib.particles.dust,
        color: 0xbd9a6a,
        transparent: true,
        opacity: 0.05 + Math.random() * 0.04,
        depthWrite: false,
      });
      const spr = new THREE.Sprite(mat);
      const s = 16 + Math.random() * 18;
      spr.scale.set(s, s * 0.45, 1);
      spr.position.set((Math.random() - 0.5) * 90, 1.5 + Math.random() * 3, (Math.random() - 0.5) * 90);
      scene.add(spr);
      this.haze.push({ sprite: spr, mat, drift: 0.4 + Math.random() * 0.5 });
    }

    this._time = 0;
  }

  // 切关时清理上一关残留的曳光/弹孔/粒子/弹壳
  clearTransient() {
    for (const pool of [this.dust, this.smoke, this.blood, this.sparks]) {
      for (const it of pool.items) {
        it.life = 0;
        it.sprite.visible = false;
      }
    }
    for (const t of this.tracers) { t.life = 0; t.mesh.visible = false; }
    for (const d of this.decals) d.visible = false;
    for (const s of this.shells) { s.life = 0; s.mesh.visible = false; }
    this.decalCursor = 0;
    this.tracerCursor = 0;
    this.shellCursor = 0;
    this.flashLight.intensity = 0;
    this.flashLightLife = 0;
  }

  setQuality(q) {
    this.maxDecals = q.decals;
    this.dustCount = q.dust;
    this.dustGeo.setDrawRange(0, Math.min(this.dustCount, this.maxDust));
  }

  tracer(from, to, color = 0xffd9a0, life = 0.055) {
    const it = this.tracers[this.tracerCursor];
    this.tracerCursor = (this.tracerCursor + 1) % this.tracers.length;
    const dir = new V3().subVectors(to, from);
    const len = dir.length();
    if (len < 0.2) return;
    it.mesh.position.copy(from).addScaledVector(dir, 0.5);
    it.mesh.quaternion.setFromUnitVectors(new V3(0, 1, 0), dir.clone().normalize());
    it.mesh.scale.set(1, len, 1);
    it.mesh.material.color.set(color);
    it.mesh.material.opacity = 0.9;
    it.mesh.visible = true;
    it.life = life;
  }

  impact(point, normal, type = 'dust') {
    if (type === 'blood') {
      for (let i = 0; i < 5; i++) {
        const vel = new V3(
          normal.x * 1.5 + (Math.random() - 0.5) * 2.2,
          normal.y * 1.0 + Math.random() * 1.6,
          normal.z * 1.5 + (Math.random() - 0.5) * 2.2,
        );
        this.blood.spawn(point, {
          vel, life: 0.35 + Math.random() * 0.25, size: 0.12 + Math.random() * 0.12,
          gravity: 6, opacity: 0.75, grow: 0.7,
        });
      }
      return;
    }
    if (type === 'metal') {
      for (let i = 0; i < 6; i++) {
        const vel = new V3(
          normal.x * 3 + (Math.random() - 0.5) * 5,
          normal.y * 2 + Math.random() * 4,
          normal.z * 3 + (Math.random() - 0.5) * 5,
        );
        this.sparks.spawn(point, {
          vel, life: 0.15 + Math.random() * 0.15, size: 0.05 + Math.random() * 0.05,
          gravity: 9, opacity: 0.95,
        });
      }
      return;
    }
    for (let i = 0; i < 5; i++) {
      const vel = new V3(
        normal.x * (0.8 + Math.random() * 1.2) + (Math.random() - 0.5) * 0.9,
        normal.y * (0.8 + Math.random()) + Math.random() * 0.9,
        normal.z * (0.8 + Math.random() * 1.2) + (Math.random() - 0.5) * 0.9,
      );
      this.dust.spawn(point, {
        vel, life: 0.4 + Math.random() * 0.4, size: 0.16 + Math.random() * 0.18,
        gravity: 1.2, opacity: 0.55, grow: 1.2,
      });
    }
  }

  decal(point, normal) {
    const mesh = this.decals[this.decalCursor];
    this.decalCursor = (this.decalCursor + 1) % Math.max(1, this.maxDecals);
    mesh.visible = true;
    mesh.position.copy(point).addScaledVector(normal, 0.012);
    mesh.lookAt(point.clone().add(normal));
    mesh.rotateZ(Math.random() * Math.PI * 2);
    const s = 0.18 + Math.random() * 0.1;
    mesh.scale.set(s, s, s);
  }

  shell(pos, right, forward) {
    const it = this.shells[this.shellCursor];
    this.shellCursor = (this.shellCursor + 1) % this.shells.length;
    it.mesh.visible = true;
    it.mesh.position.copy(pos);
    it.vel.set(
      right.x * (1.6 + Math.random()) + forward.x * 0.4,
      1.4 + Math.random() * 0.8,
      right.z * (1.6 + Math.random()) + forward.z * 0.4,
    );
    it.spin.set(Math.random() * 12, Math.random() * 12, Math.random() * 12);
    it.life = 2.2;
  }

  muzzleFlashLight(pos, intensity = 14) {
    this.flashLight.position.copy(pos);
    this.flashLight.intensity = intensity;
    this.flashLightLife = 0.055;
  }

  explosion(pos, scale = 1) {
    for (let i = 0; i < 18; i++) {
      const dir = new V3(
        (Math.random() - 0.5) * 2,
        Math.random() * 1.2,
        (Math.random() - 0.5) * 2,
      ).normalize().multiplyScalar(4 + Math.random() * 7);
      this.smoke.spawn(pos, {
        vel: dir, life: 1.2 + Math.random() * 1.4, size: (0.7 + Math.random() * 0.9) * scale,
        gravity: -0.6, opacity: 0.75, grow: 2.2,
      });
    }
    for (let i = 0; i < 18; i++) {
      const dir = new V3(
        (Math.random() - 0.5) * 2,
        Math.random(),
        (Math.random() - 0.5) * 2,
      ).normalize().multiplyScalar(6 + Math.random() * 10);
      this.sparks.spawn(pos, {
        vel: dir, life: 0.35 + Math.random() * 0.5, size: 0.14 + Math.random() * 0.2,
        gravity: 7, opacity: 1,
      });
    }
    this.muzzleFlashLight(pos, 60);
    this.flashLight.distance = 30;
  }

  update(dt, playerPos) {
    this._time += dt;
    this.dust.update(dt);
    this.smoke.update(dt);
    this.blood.update(dt);
    this.sparks.update(dt);

    for (const t of this.tracers) {
      if (t.life > 0) {
        t.life -= dt;
        t.mesh.material.opacity = Math.max(0, t.life / 0.055) * 0.9;
        if (t.life <= 0) t.mesh.visible = false;
      }
    }

    for (const s of this.shells) {
      if (s.life <= 0) continue;
      s.life -= dt;
      if (s.life <= 0) { s.mesh.visible = false; continue; }
      s.vel.y -= 12 * dt;
      s.mesh.position.addScaledVector(s.vel, dt);
      s.mesh.rotation.x += s.spin.x * dt;
      s.mesh.rotation.y += s.spin.y * dt;
      s.mesh.rotation.z += s.spin.z * dt;
      if (s.mesh.position.y < 0.03) {
        s.mesh.position.y = 0.03;
        s.vel.y *= -0.35;
        s.vel.x *= 0.6;
        s.vel.z *= 0.6;
      }
    }

    if (this.flashLightLife > 0) {
      this.flashLightLife -= dt;
      this.flashLight.intensity *= Math.max(0, 1 - dt * 35);
      if (this.flashLightLife <= 0) {
        this.flashLight.intensity = 0;
        this.flashLight.distance = 12;
      }
    }

    // 薄雾漂移
    for (const h of this.haze) {
      h.sprite.position.x += h.drift * dt;
      h.sprite.position.z += 0.12 * dt;
      if (playerPos) {
        const dx = h.sprite.position.x - playerPos.x;
        const dz = h.sprite.position.z - playerPos.z;
        if (dx > 55) h.sprite.position.x -= 110;
        else if (dx < -55) h.sprite.position.x += 110;
        if (dz > 55) h.sprite.position.z -= 110;
        else if (dz < -55) h.sprite.position.z += 110;
      }
    }

    // 浮尘随风漂移，并围绕玩家循环
    if (playerPos) {
      const pos = this.dustGeo.attributes.position;
      const n = Math.min(this.dustCount, this.maxDust);
      const t = this._time;
      for (let i = 0; i < n; i++) {
        let x = pos.getX(i) + (0.35 + Math.sin(t * 0.3 + i) * 0.15) * dt;
        let y = pos.getY(i) + Math.sin(t * 0.7 + i * 0.7) * 0.03 * dt;
        let z = pos.getZ(i) + 0.12 * dt;
        const dx = x - playerPos.x, dz = z - playerPos.z;
        if (dx > 35) x -= 70; else if (dx < -35) x += 70;
        if (dz > 35) z -= 70; else if (dz < -35) z += 70;
        if (y < 0.1) y = 8 + Math.random() * 2;
        if (y > 10.5) y = 0.3;
        pos.setXYZ(i, x, y, z);
      }
      pos.needsUpdate = true;
    }
  }
}
