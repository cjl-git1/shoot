// 敌人：程序化士兵模型 + 巡逻/警觉/追击/战斗/掩体 AI + 命中判定与死亡。
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { getTextureLibrary } from './textures.js';
import { CONFIG } from '../config.js';
import { rayAABB } from './collision.js';

const DEG = Math.PI / 180;

function raySphere(ox, oy, oz, dx, dy, dz, cx, cy, cz, r) {
  const ocx = ox - cx, ocy = oy - cy, ocz = oz - cz;
  const b = 2 * (ocx * dx + ocy * dy + ocz * dz);
  const c = ocx * ocx + ocy * ocy + ocz * ocz - r * r;
  const disc = b * b - 4 * c;
  if (disc < 0) return null;
  const sq = Math.sqrt(disc);
  let t = (-b - sq) / 2;
  if (t < 0) t = (-b + sq) / 2;
  return t >= 0 ? t : null;
}

let ENEMY_ID = 0;

class Enemy {
  constructor(manager, type, pos, patrol = []) {
    this.id = ++ENEMY_ID;
    this.manager = manager;
    this.type = type;
    this.cfg = CONFIG.enemy[type] || CONFIG.enemy.rifleman;
    this.scale = type === 'heavy' ? 1.12 : type === 'commander' ? 1.22 : 1;
    this.position = new THREE.Vector3(pos[0], 0, pos[1]);
    this.spawnPos = this.position.clone();
    this.patrol = (patrol || []).map((p) => ({ x: p[0], z: p[1] }));
    this.patrolIndex = 0;

    this.maxHp = this.cfg.hp;
    this.hp = this.maxHp;
    this.alive = true;
    this.deadTimer = 0;
    this.state = this.patrol.length ? 'patrol' : 'idle';
    this.stateTimer = 0;
    this.alerted = false;
    this.lastSeen = this.position.clone();
    this.lastSeenTime = -999;
    this.lastDamageTime = -999;

    this.yaw = Math.random() * Math.PI * 2;
    this.path = null;
    this.pathIndex = 0;
    this.repathTimer = 0;
    this.targetPos = null;
    this.moveSpeed = 0;
    this.walkPhase = Math.random() * Math.PI * 2;

    this.burstLeft = 0;
    this.burstCooldown = 0.6 + Math.random() * 0.8;
    this.shotTimer = 0;
    this.reactionTimer = 0;
    this.coverTimer = 0;
    this.stuckTimer = 0;
    this.lastPos = this.position.clone();

    this.model = this.buildModel();
    this.group = this.model;
    this.group.position.copy(this.position);
    this.group.rotation.y = this.yaw;
    manager.scene.add(this.group);
  }

  buildModel() {
    const L = getTextureLibrary().materials;
    const g = new THREE.Group();
    g.scale.setScalar(this.scale);
    const body = new THREE.Group();
    g.add(body);
    this.body = body;

    const add = (parent, geom, mat, x, y, z, rx = 0, ry = 0, rz = 0) => {
      const m = new THREE.Mesh(geom, mat);
      m.position.set(x, y, z);
      m.rotation.set(rx, ry, rz);
      m.castShadow = true;
      m.receiveShadow = true;
      parent.add(m);
      return m;
    };

    const uniform = this.type === 'commander' ? L.camoDark : L.camo;
    const vest = L.vest;

    // 腿
    this.legL = new THREE.Group();
    this.legL.position.set(-0.11, 0.88, 0);
    add(this.legL, new THREE.BoxGeometry(0.15, 0.52, 0.17), uniform, 0, -0.26, 0);
    add(this.legL, new THREE.BoxGeometry(0.13, 0.4, 0.15), uniform, 0, -0.68, 0.01);
    add(this.legL, new THREE.BoxGeometry(0.15, 0.12, 0.26), L.darkSteel, 0, -0.9, -0.04);
    body.add(this.legL);
    this.legR = this.legL.clone();
    this.legR.position.x = 0.11;
    body.add(this.legR);

    // 躯干
    add(body, new THREE.BoxGeometry(0.4, 0.56, 0.24), uniform, 0, 1.18, 0);
    add(body, new RoundedBoxGeometry(0.44, 0.46, 0.32, 2, 0.03), vest, 0, 1.2, 0);
    add(body, new THREE.BoxGeometry(0.34, 0.34, 0.14), L.darkSteel, 0, 1.2, 0.22); // 背包
    add(body, new THREE.BoxGeometry(0.1, 0.1, 0.08), L.steel, -0.28, 1.02, 0); // 挂包
    add(body, new THREE.BoxGeometry(0.1, 0.1, 0.08), L.steel, 0.28, 1.02, 0);

    // 头
    this.head = new THREE.Group();
    this.head.position.set(0, 1.56, 0);
    add(this.head, new THREE.SphereGeometry(0.115, 10, 8), L.face, 0, 0.06, 0);
    add(this.head, new THREE.SphereGeometry(0.145, 10, 6), L.helmet, 0, 0.11, 0.01);
    add(this.head, new THREE.BoxGeometry(0.2, 0.05, 0.05), L.darkSteel, 0, 0.06, -0.11); // 护目镜
    add(this.head, new THREE.BoxGeometry(0.03, 0.12, 0.1), L.darkSteel, 0.12, 0.06, 0); // 电台
    body.add(this.head);

    // 手臂
    this.armL = new THREE.Group();
    this.armL.position.set(-0.25, 1.38, 0);
    add(this.armL, new THREE.BoxGeometry(0.11, 0.5, 0.12), uniform, 0, -0.24, 0);
    add(this.armL, new THREE.BoxGeometry(0.1, 0.4, 0.1), uniform, 0.04, -0.58, -0.18, -0.9);
    add(this.armL, new RoundedBoxGeometry(0.09, 0.1, 0.1, 2, 0.02), L.gloves, 0.1, -0.62, -0.4);
    body.add(this.armL);
    this.armR = this.armL.clone();
    this.armR.position.x = 0.25;
    body.add(this.armR);

    // 步枪
    this.rifle = new THREE.Group();
    const rifle = this.rifle;
    const gm = L.gunmetal;
    add(rifle, new THREE.BoxGeometry(0.06, 0.08, 0.42), gm, 0, 0, 0);
    add(rifle, new THREE.CylinderGeometry(0.012, 0.012, 0.3, 8), L.darkSteel, 0, 0.01, -0.33, Math.PI / 2);
    add(rifle, new THREE.BoxGeometry(0.05, 0.1, 0.2), L.polymer, 0, -0.02, 0.24);
    add(rifle, new THREE.BoxGeometry(0.04, 0.13, 0.06), L.polymer, 0, -0.09, 0.03, 0.2);
    if (this.type === 'commander' || this.type === 'heavy') {
      add(rifle, new THREE.BoxGeometry(0.07, 0.09, 0.5), gm, 0, 0.02, -0.02);
      add(rifle, new THREE.CylinderGeometry(0.02, 0.02, 0.4, 8), L.darkSteel, 0, 0.01, -0.42, Math.PI / 2);
    }
    rifle.position.set(0.16, 1.2, -0.28);
    body.add(rifle);
    this.muzzleLocal = new THREE.Vector3(0.16, 1.21, -0.62);

    // 军衔标记（指挥官）
    if (this.type === 'commander') {
      add(body, new THREE.BoxGeometry(0.1, 0.04, 0.02), L.emissiveRed, 0.12, 1.4, -0.17);
    }

    this.walkBaseY = 0;
    return g;
  }

  get eyeWorld() {
    return new THREE.Vector3(this.position.x, this.position.y + 1.6 * this.scale, this.position.z);
  }

  get muzzleWorld() {
    this.group.updateWorldMatrix(true, false);
    return this.group.localToWorld(this.muzzleLocal.clone());
  }

  faceTo(x, z) {
    const dx = x - this.position.x;
    const dz = z - this.position.z;
    this.yaw = Math.atan2(-dx, -dz);
  }

  moveAlongPath(dt, speed) {
    if (!this.path || this.pathIndex >= this.path.length) {
      this.moveSpeed = 0;
      return true;
    }
    const wp = this.path[this.pathIndex];
    const dx = wp.x - this.position.x;
    const dz = wp.z - this.position.z;
    const d = Math.hypot(dx, dz);
    if (d < 0.45) {
      this.pathIndex++;
      return this.pathIndex >= this.path.length;
    }
    const step = Math.min(d, speed * dt);
    this.position.x += (dx / d) * step;
    this.position.z += (dz / d) * step;
    this.moveSpeed = speed;
    this.faceTo(wp.x, wp.z);
    return false;
  }

  repathTo(x, z) {
    const grid = this.manager.navGrid;
    const path = grid.findPath(this.position.x, this.position.z, x, z);
    this.path = path;
    this.pathIndex = path && path.length > 1 ? 1 : 0;
    this.repathTimer = CONFIG.ai.repathInterval;
  }

  findCover() {
    const grid = this.manager.navGrid;
    const player = this.manager.player;
    let best = null;
    let bestScore = -Infinity;
    for (let i = 0; i < 16; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = 4 + Math.random() * (CONFIG.ai.coverSearchRadius - 4);
      const x = this.position.x + Math.cos(a) * r;
      const z = this.position.z + Math.sin(a) * r;
      if (!grid.isWalkable(x, z)) continue;
      const los = this.manager.world.lineOfSight(x, 1.2, z, player.pos.x, player.eyePos.y, player.pos.z);
      if (los) continue; // 需要能挡住视线
      const dPlayer = Math.hypot(player.pos.x - x, player.pos.z - z);
      const score = -Math.abs(dPlayer - 16) + Math.random();
      if (score > bestScore) { bestScore = score; best = { x, z }; }
    }
    return best;
  }

  die() {
    this.alive = false;
    this.state = 'dead';
    this.deadTimer = 0;
    this.path = null;
    this.moveSpeed = 0;
    this.manager.onKill?.(this);
  }

  tick(dt, time) {
    if (!this.alive) return;
    const m = this.manager;
    const player = m.player;
    if (!player.alive) {
      this.moveSpeed = 0;
      return;
    }

    const toPlayer = new THREE.Vector3(
      player.pos.x - this.position.x,
      0,
      player.pos.z - this.position.z,
    );
    const dist = toPlayer.length();
    const fwd = new THREE.Vector3(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
    const angle = Math.acos(Math.max(-1, Math.min(1, fwd.dot(toPlayer.clone().normalize()))));
    let canSee = false;

    if (dist < this.cfg.sight && angle < (this.cfg.fov * DEG) / 2) {
      canSee = m.world.lineOfSight(
        this.position.x, this.position.y + 1.55 * this.scale, this.position.z,
        player.pos.x, player.pos.y + player.eye, player.pos.z,
      );
    }

    if (canSee) {
      this.lastSeen.set(player.pos.x, 0, player.pos.z);
      this.lastSeenTime = time;
      if (!this.alerted) {
        this.alerted = true;
        m.alertSquad(this);
      }
    }

    this.stateTimer -= dt;
    this.repathTimer -= dt;
    this.burstCooldown -= dt;
    this.coverTimer -= dt;

    switch (this.state) {
      case 'idle':
        this.moveSpeed = 0;
        if (canSee) {
          this.faceTo(player.pos.x, player.pos.z);
          this.state = 'alert';
          this.stateTimer = this.cfg.reaction;
        }
        break;

      case 'patrol': {
        if (canSee) {
          this.faceTo(player.pos.x, player.pos.z);
          this.state = 'alert';
          this.stateTimer = this.cfg.reaction;
          break;
        }
        if (!this.path || this.pathIndex >= this.path.length || this.repathTimer <= 0) {
          const p = this.patrol[this.patrolIndex];
          if (p) {
            this.repathTo(p.x, p.z);
            if (Math.hypot(p.x - this.position.x, p.z - this.position.z) < 1.2) {
              this.patrolIndex = (this.patrolIndex + 1) % this.patrol.length;
            }
          }
        }
        this.moveAlongPath(dt, this.cfg.speed * 0.55);
        break;
      }

      case 'alert':
        this.moveSpeed = 0;
        this.faceTo(this.lastSeen.x, this.lastSeen.z);
        if (this.stateTimer <= 0) {
          this.state = canSee ? 'combat' : 'chase';
          this.stateTimer = 0;
          this.burstCooldown = Math.max(this.burstCooldown, this.cfg.reaction * 0.5);
        }
        break;

      case 'chase': {
        if (canSee) {
          this.state = 'combat';
          break;
        }
        if (this.repathTimer <= 0) this.repathTo(this.lastSeen.x, this.lastSeen.z);
        const arrived = this.moveAlongPath(dt, this.cfg.speed);
        if (arrived) {
          this.moveSpeed = 0;
          if (time - this.lastSeenTime > CONFIG.ai.loseSightTime) {
            this.alerted = false;
            this.state = this.patrol.length ? 'patrol' : 'idle';
            this.repathTimer = 0;
          } else {
            this.faceTo(this.lastSeen.x, this.lastSeen.z);
          }
        }
        break;
      }

      case 'combat': {
        if (!canSee) {
          this.state = 'chase';
          this.repathTimer = 0;
          break;
        }
        this.faceTo(player.pos.x, player.pos.z);
        const hpFrac = this.hp / this.maxHp;
        if (hpFrac < 0.35 && this.coverTimer <= 0) {
          const cover = this.findCover();
          if (cover) {
            this.repathTo(cover.x, cover.z);
            this.state = 'cover';
            this.coverTimer = 4.5;
            this.moveSpeed = 0;
            break;
          }
          this.coverTimer = 5;
        }
        // 保持距离：太近后退，太远前进
        if (dist < 9) {
          this.moveSpeed = 0;
          if (this.repathTimer <= 0) {
            this.repathTo(
              this.position.x - (player.pos.x - this.position.x) * 0.4,
              this.position.z - (player.pos.z - this.position.z) * 0.4,
            );
          }
          this.moveAlongPath(dt, this.cfg.speed);
        } else if (dist > 24) {
          if (this.repathTimer <= 0) this.repathTo(player.pos.x, player.pos.z);
          this.moveAlongPath(dt, this.cfg.speed * 0.8);
        } else {
          // 小范围横向移动
          this.moveSpeed = 0;
        }
        this.tryShoot(dt, dist, time);
        break;
      }

      case 'cover': {
        const arrived = this.moveAlongPath(dt, this.cfg.speed);
        if (canSee) {
          this.faceTo(player.pos.x, player.pos.z);
          this.tryShoot(dt, dist, time);
        }
        if (arrived || this.coverTimer <= 0) {
          this.state = canSee ? 'combat' : 'chase';
          this.coverTimer = 6;
        }
        break;
      }
    }

    // 卡住检测
    if (this.state === 'chase' || this.state === 'patrol' || this.state === 'cover') {
      this.stuckTimer += dt;
      if (this.stuckTimer > CONFIG.ai.stuckTime) {
        if (this.position.distanceTo(this.lastPos) < CONFIG.ai.stuckDistance) {
          this.repathTimer = 0;
          if (this.state === 'patrol' && this.patrol.length) {
            this.patrolIndex = (this.patrolIndex + 1) % this.patrol.length;
          }
        }
        this.lastPos.copy(this.position);
        this.stuckTimer = 0;
      }
    }
  }

  tryShoot(dt, dist, time) {
    if (this.burstCooldown > 0) {
      this.burstLeft = 0;
      return;
    }
    if (this.burstLeft <= 0) {
      this.burstLeft = this.cfg.burst;
      this.shotTimer = 0;
    }
    this.shotTimer -= dt;
    if (this.shotTimer > 0) return;
    this.shotTimer = 1 / this.cfg.fireRate;
    this.burstLeft--;
    if (this.burstLeft <= 0) {
      this.burstCooldown = 1.2 + Math.random() * 1.4;
    }
    this.fireOne(dist, time);
  }

  fireOne(dist, time) {
    const m = this.manager;
    const player = m.player;
    const muzzle = this.muzzleWorld;
    const target = new THREE.Vector3(player.pos.x, player.pos.y + player.eye - 0.12, player.pos.z);
    const dir = target.clone().sub(muzzle).normalize();

    // 精度锥
    const spread = this.cfg.accuracy * (0.6 + dist / 40);
    const right = new THREE.Vector3().crossVectors(dir, new THREE.Vector3(0, 1, 0)).normalize();
    const up = new THREE.Vector3().crossVectors(right, dir).normalize();
    const r = Math.sqrt(Math.random()) * Math.tan(spread);
    const a = Math.random() * Math.PI * 2;
    dir.addScaledVector(right, Math.cos(a) * r).addScaledVector(up, Math.sin(a) * r).normalize();

    const maxDist = Math.min(dist + 4, 70);
    const worldHit = m.world.raycast(muzzle.x, muzzle.y, muzzle.z, dir.x, dir.y, dir.z, maxDist);
    let hitPlayer = false;
    let point;
    if (worldHit) {
      point = muzzle.clone().addScaledVector(dir, worldHit.t - 0.06);
    } else {
      const chest = new THREE.Vector3(player.pos.x, player.pos.y + 1.05, player.pos.z);
      const t = raySphere(muzzle.x, muzzle.y, muzzle.z, dir.x, dir.y, dir.z, chest.x, chest.y, chest.z, 0.42);
      if (t !== null && t < maxDist) {
        hitPlayer = true;
        point = muzzle.clone().addScaledVector(dir, t);
      } else {
        point = muzzle.clone().addScaledVector(dir, Math.min(maxDist, 45));
      }
    }

    m.effects.tracer(muzzle, point, 0xff7a50, 0.06);
    m.effects.sparks.spawn(muzzle, { life: 0.05, size: 0.16, opacity: 1, color: 0xffb070 });
    const pan = m.panFor(this.position);
    m.audio.enemyShot(pan, dist);

    if (hitPlayer) {
      const dmg = this.cfg.damage * (0.85 + Math.random() * 0.3);
      player.damage(dmg, this.position);
    }
    m.lastShotTime = time;
    // 枪声惊动附近同伴
    m.alertNoise(this.position, 18, this);
  }
}

export class EnemyManager {
  constructor(scene, world, navGrid, player, effects, audio) {
    this.scene = scene;
    this.world = world;
    this.navGrid = navGrid;
    this.player = player;
    this.effects = effects;
    this.audio = audio;
    this.enemies = [];
    this.killed = 0;
    this.totalSpawned = 0;
    this.onKill = null;
    this.onPlayerHit = null;
    this.enabled = true;
    this._acc = 0;
    this._time = 0;
    this.lastShotTime = -99;
    this.maxActive = CONFIG.ai.maxActive;
  }

  spawn(type, pos, patrol, opts = {}) {
    const e = new Enemy(this, type, pos, patrol);
    if (opts.yaw !== undefined) {
      e.yaw = opts.yaw;
      e.group.rotation.y = e.yaw;
    }
    this.enemies.push(e);
    this.totalSpawned++;
    return e;
  }

  spawnMany(list) {
    const out = [];
    for (const item of list) {
      out.push(this.spawn(item.type, item.pos, item.patrol, item));
    }
    return out;
  }

  alertSquad(source) {
    for (const e of this.enemies) {
      if (e === source || !e.alive || e.alerted) continue;
      if (e.position.distanceTo(source.position) < CONFIG.ai.alertRadius) {
        e.alerted = true;
        e.lastSeen.copy(source.lastSeen);
        if (e.state === 'idle' || e.state === 'patrol') {
          e.state = 'alert';
          e.stateTimer = 0.4 + Math.random() * 0.5;
        }
      }
    }
  }

  // 玩家枪声：附近敌人进入警觉
  alertNoise(pos, radius = 30, source = null) {
    for (const e of this.enemies) {
      if (!e.alive || e === source) continue;
      const d = Math.hypot(e.position.x - pos.x, e.position.z - pos.z);
      if (d < radius) {
        e.alerted = true;
        e.lastSeen.set(pos.x, 0, pos.z);
        e.lastSeenTime = this._time;
        if (e.state === 'idle' || e.state === 'patrol') {
          e.state = 'alert';
          e.stateTimer = 0.5 + Math.random() * 0.7;
        }
      }
    }
  }

  panFor(pos) {
    const p = this.player;
    const dx = pos.x - p.pos.x;
    const dz = pos.z - p.pos.z;
    const len = Math.hypot(dx, dz) || 1;
    const rightX = Math.cos(p.yaw);
    const rightZ = -Math.sin(p.yaw);
    const pan = (dx / len) * rightX + (dz / len) * rightZ;
    return Math.max(-0.9, Math.min(0.9, pan));
  }

  // 玩家射击命中检测：头（球）/ 躯干 / 腿（AABB）
  raycast(origin, dir, maxDist) {
    let best = null;
    for (const e of this.enemies) {
      if (!e.alive) continue;
      const s = e.scale;
      const px = e.position.x, py = e.position.y, pz = e.position.z;
      const head = { x: px, y: py + 1.62 * s, z: pz };
      let tHead = raySphere(origin.x, origin.y, origin.z, dir.x, dir.y, dir.z, head.x, head.y, head.z, 0.16 * s);

      const torso = {
        minX: px - 0.27 * s, maxX: px + 0.27 * s,
        minY: py + 0.95 * s, maxY: py + 1.5 * s,
        minZ: pz - 0.22 * s, maxZ: pz + 0.22 * s,
      };
      const legs = {
        minX: px - 0.22 * s, maxX: px + 0.22 * s,
        minY: py + 0.05 * s, maxY: py + 0.95 * s,
        minZ: pz - 0.18 * s, maxZ: pz + 0.18 * s,
      };
      const tTorsoHit = rayAABB(origin.x, origin.y, origin.z, dir.x, dir.y, dir.z, torso, maxDist);
      const tLegsHit = rayAABB(origin.x, origin.y, origin.z, dir.x, dir.y, dir.z, legs, maxDist);

      let t = null, part = null, normal = null;
      if (tHead !== null && tHead < maxDist) { t = tHead; part = 'head'; }
      if (tTorsoHit && tTorsoHit.t < maxDist && (!t || tTorsoHit.t < t)) { t = tTorsoHit.t; part = 'torso'; normal = tTorsoHit.normal; }
      if (tLegsHit && tLegsHit.t < maxDist && (!t || tLegsHit.t < t)) { t = tLegsHit.t; part = 'legs'; normal = tLegsHit.normal; }

      if (t !== null && (!best || t < best.dist)) {
        const point = new THREE.Vector3(
          origin.x + dir.x * t,
          origin.y + dir.y * t,
          origin.z + dir.z * t,
        );
        best = {
          enemy: e,
          part,
          dist: t,
          point,
          normal: normal ? new THREE.Vector3(normal.x, normal.y, normal.z) : dir.clone().multiplyScalar(-1),
        };
      }
    }
    return best;
  }

  damage(enemy, amount, part, point = null) {
    if (!enemy.alive) return;
    enemy.hp -= amount;
    enemy.lastDamageTime = this._time;
    enemy.alerted = true;
    if (enemy.state === 'idle' || enemy.state === 'patrol') {
      enemy.state = 'combat';
      enemy.lastSeen.copy(this.player.pos);
    }
    if (point) {
      this.effects.impact(point, new THREE.Vector3(0, 0, 0), 'blood');
    }
    if (enemy.hp <= 0) {
      enemy.die();
      this.killed++;
    }
  }

  update(dt, time, { enabled = true } = {}) {
    this._time = time;
    this.enabled = enabled;

    // AI 以固定 10Hz 运行
    this._acc += dt;
    const tick = 1 / CONFIG.ai.tickRate;
    let guard = 0;
    while (this._acc >= tick && guard++ < 6) {
      this._acc -= tick;
      if (enabled) {
        for (const e of this.enemies) {
          if (e.alive) e.tick(tick, time);
        }
        this._separate();
      }
    }

    // 每帧：同步位置、动画、死亡
    for (let i = this.enemies.length - 1; i >= 0; i--) {
      const e = this.enemies[i];
      e.group.position.copy(e.position);
      e.group.rotation.y = e.yaw;

      if (!e.alive) {
        e.deadTimer += dt;
        const t = Math.min(1, e.deadTimer / 0.6);
        e.body.rotation.x = -t * Math.PI * 0.5;
        e.body.position.y = -t * 0.12;
        if (e.deadTimer > 5.5) {
          e.group.position.y -= dt * 0.25;
        }
        if (e.deadTimer > 8) {
          this.scene.remove(e.group);
          e.group.traverse((o) => {
            if (o.isMesh) o.geometry.dispose();
          });
          this.enemies.splice(i, 1);
        }
        continue;
      }

      // 走路动画
      const aim = e.state === 'combat' || e.state === 'cover';
      const moving = e.moveSpeed > 0.1;
      if (moving) {
        e.walkPhase += dt * (5.5 + e.moveSpeed * 1.2);
      }
      const swing = moving ? Math.sin(e.walkPhase) * 0.6 : 0;
      e.legL.rotation.x = swing;
      e.legR.rotation.x = -swing;
      e.body.position.y = moving ? Math.abs(Math.sin(e.walkPhase)) * 0.035 : 0;
      if (aim) {
        e.armL.rotation.x = -1.25;
        e.armR.rotation.x = -1.1;
      } else {
        e.armL.rotation.x = -swing * 0.7;
        e.armR.rotation.x = swing * 0.7;
      }
    }
  }

  _separate() {
    for (let i = 0; i < this.enemies.length; i++) {
      const a = this.enemies[i];
      if (!a.alive) continue;
      for (let j = i + 1; j < this.enemies.length; j++) {
        const b = this.enemies[j];
        if (!b.alive) continue;
        const dx = b.position.x - a.position.x;
        const dz = b.position.z - a.position.z;
        const d = Math.hypot(dx, dz);
        if (d > 0.001 && d < 0.9) {
          const push = (0.9 - d) * 0.5;
          const nx = dx / d, nz = dz / d;
          a.position.x -= nx * push;
          a.position.z -= nz * push;
          b.position.x += nx * push;
          b.position.z += nz * push;
        }
      }
    }
  }

  get aliveCount() {
    return this.enemies.filter((e) => e.alive).length;
  }

  get aliveEnemies() {
    return this.enemies.filter((e) => e.alive);
  }

  clear() {
    for (const e of this.enemies) {
      this.scene.remove(e.group);
      e.group.traverse((o) => { if (o.isMesh) o.geometry.dispose(); });
    }
    this.enemies.length = 0;
    this.killed = 0;
    this.totalSpawned = 0;
  }
}
