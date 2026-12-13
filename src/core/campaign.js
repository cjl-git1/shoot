// 战役流程：目标状态机、交互、波次防守、检查点、进度存档。
import * as THREE from 'three';
import { CONFIG } from '../config.js';

const SAVE_KEY = CONFIG.campaign.saveKey;

export function loadSave() {
  const fallback = { unlocked: 0, best: {} };
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (!raw) return fallback;
    const data = JSON.parse(raw);
    if (!data || typeof data.unlocked !== 'number') return fallback;
    return {
      unlocked: Math.max(0, Math.min(3, data.unlocked | 0)),
      best: data.best && typeof data.best === 'object' ? data.best : {},
    };
  } catch {
    return fallback;
  }
}

export function saveResult(levelId, levelIndex, stats, levelCount) {
  const save = loadSave();
  save.unlocked = Math.max(save.unlocked, Math.min(levelCount - 1, levelIndex + 1));
  const prev = save.best[levelId];
  const better = !prev || stats.time < prev.time;
  if (better) {
    save.best[levelId] = { time: stats.time, accuracy: stats.accuracy };
  }
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify(save));
  } catch {}
  return save;
}

function fmtTime(sec) {
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}

export class Campaign {
  constructor({
    data, built, enemies, player, weapon, hud, effects, audio, input, levelIndex,
    onLevelComplete, onNeedRestart,
  }) {
    this.data = data;
    this.levelIndex = levelIndex ?? 0;
    this.built = built;
    this.enemies = enemies;
    this.player = player;
    this.weapon = weapon;
    this.hud = hud;
    this.effects = effects;
    this.audio = audio;
    this.input = input;
    this.onLevelComplete = onLevelComplete;
    this.onNeedRestart = onNeedRestart;

    this.active = false;
    this.stage = 0;
    this.progress = 0;
    this.checkpoint = null;
    this.waveIndex = 0;
    this.waveTimer = 0;
    this.betweenWaves = false;
    this.startTime = 0;
    this.objectiveDone = false;
    this.finishing = false;
  }

  start(time) {
    this.active = true;
    this.stage = 0;
    this.progress = 0;
    this.startTime = time;
    this.objectiveDone = false;
    this.finishing = false;
    this.waveIndex = 0;
    this.waveTimer = 0;
    this.betweenWaves = false;
    this.checkpoint = {
      stage: 0,
      pos: this.player.pos.clone(),
      health: CONFIG.player.health,
    };
    this.enemies.killed = 0;
    this.weapon.resetStats();
    this.player.health = CONFIG.player.health;
    this.applyObjective();
  }

  get objective() {
    return this.data.objectives[this.stage] || null;
  }

  get objectivePoint() {
    const o = this.objective;
    if (!o) return null;
    if (o.type === 'reach') return { x: o.pos[0], z: o.pos[1] };
    if (o.type === 'interact') {
      const it = this.built.interactables.find((i) => i.id === o.id);
      return it ? { x: it.position.x, z: it.position.z } : null;
    }
    if (o.type === 'defend' && this.built.extraction) {
      return { x: this.built.extraction.position.x, z: this.built.extraction.position.z };
    }
    return null;
  }

  applyObjective() {
    const o = this.objective;
    if (!o) return;
    this.hud.setObjective(o.text);
    this.hud.toast('新目标：' + o.text, 4);
    this.progress = 0;

    if (o.type === 'defend') {
      const remaining = this.data.waves.length - this.waveIndex;
      if (remaining > 0) {
        this.waveTimer = this.waveIndex === 0 ? 3.5 : 5.5;
        this.betweenWaves = false;
        this.hud.setObjective(`守住通讯站 · 第 ${this.waveIndex + 1}/${this.data.waves.length} 波`);
      } else {
        this.hud.setObjective('等待最后一批敌人被清除');
      }
    }
  }

  update(dt, time) {
    if (!this.active || this.finishing) return;
    const o = this.objective;
    if (!o) return;

    let interactPrompt = null;
    let interactProgress = 0;

    if (o.type === 'eliminate') {
      if (this.enemies.killed >= o.count) {
        this.completeStage(time);
        return;
      }
    } else if (o.type === 'reach') {
      const dx = this.player.pos.x - o.pos[0];
      const dz = this.player.pos.z - o.pos[1];
      if (Math.hypot(dx, dz) <= (o.radius || 4)) {
        this.completeStage(time);
        return;
      }
    } else if (o.type === 'defend') {
      this._updateDefend(dt, time);
    } else if (o.type === 'interact') {
      const it = this.built.interactables.find((i) => i.id === o.id && !i.destroyed);
      if (it) {
        const dist = Math.hypot(it.position.x - this.player.pos.x, it.position.z - this.player.pos.z);
        if (dist < it.radius + 0.8) {
          const label = it.kind === 'cache' ? '按住 E 摧毁弹药库'
            : it.id === 'intel' ? '按住 E 取回情报'
              : '按住 E 操作电台';
          interactPrompt = label;
          if (o.duration > 0) {
            if (this.player.isInteracting()) {
              this.progress += dt;
              interactProgress = this.progress / o.duration;
              if (this.progress >= o.duration) {
                this.completeStage(time);
                return;
              }
            } else {
              this.progress = Math.max(0, this.progress - dt * 2);
              interactProgress = this.progress / o.duration;
            }
          } else if (this.input.wasPressed('KeyE')) {
            this._useInteractable(it);
            this.completeStage(time);
            return;
          }
        }
      }
    }

    if (interactPrompt) this.hud.showInteract(interactPrompt, interactProgress);
    else this.hud.hideInteract();

    // 弹药补给箱
    for (const c of this.built.ammoCrates) {
      if (c.cooldown > 0) { c.cooldown -= dt; continue; }
      const d = Math.hypot(c.position.x - this.player.pos.x, c.position.z - this.player.pos.z);
      if (d < c.radius && this.weapon.reserve < CONFIG.weapon.reserve) {
        this.weapon.refillReserve(CONFIG.weapon.reserve);
        c.cooldown = 20;
        this.audio.uiConfirm();
        this.hud.toast('弹药已补充', 2);
      }
    }
  }

  _updateDefend(dt, time) {
    const waves = this.data.waves;
    if (this.waveIndex < waves.length) {
      if (this.waveTimer > 0) {
        this.waveTimer -= dt;
        if (this.waveTimer <= 0) {
          this._spawnWave();
        }
      } else if (this.enemies.aliveCount === 0) {
        // 当前波清空 → 间歇并补给
        this.waveIndex++;
        this.weapon.refillReserve(CONFIG.weapon.reserve);
        this.audio.uiConfirm();
        if (this.waveIndex < waves.length) {
          this.hud.toast(`第 ${this.waveIndex + 1} 波即将来袭 · 弹药已补充`, 3);
          this.hud.setObjective(`守住通讯站 · 第 ${this.waveIndex + 1}/${waves.length} 波`);
          this.waveTimer = 6;
          this.betweenWaves = true;
          this.checkpoint = {
            stage: this.stage,
            pos: this.player.pos.clone(),
            health: CONFIG.player.health,
          };
        }
      }
    } else if (this.enemies.aliveCount === 0) {
      this.completeStage(time);
    }
  }

  _spawnWave() {
    const wave = this.data.waves[this.waveIndex];
    if (!wave) return;
    this.enemies.spawnMany(wave.enemies);
    this.audio.uiConfirm();
    this.hud.toast(`第 ${this.waveIndex + 1} 波敌人来袭！`, 3);
    this.waveTimer = 0;
    this.betweenWaves = false;
  }

  _useInteractable(it) {
    it.used = true;
    if (it.kind === 'cache') {
      this._destroyCache(it);
    } else {
      this.audio.uiConfirm();
      this.hud.toast(it.id === 'intel' ? '情报已取回' : '撤离信号已发送', 3);
    }
  }

  _destroyCache(it) {
    it.destroyed = true;
    it.object.visible = false;
    if (it.collider) {
      it.collider.maxY = it.collider.minY;
      it.collider.minX = it.collider.maxX;
      it.collider.minZ = it.collider.maxZ;
    }
    const p = it.position;
    this.effects.explosion(new THREE.Vector3(p.x, 0.6, p.z), 1.2);
    this.audio.explosion();
    this.player.addShake(1.4, 0.5);
    // 近距离自伤
    const d = Math.hypot(p.x - this.player.pos.x, p.z - this.player.pos.z);
    if (d < 5) this.player.damage(30 * (1 - d / 5), new THREE.Vector3(p.x, 0, p.z));
    // 触发增援
    const reinf = (this.data.reinforcements || []).find((r) => r.after === it.id);
    if (reinf) {
      this.enemies.spawnMany(reinf.enemies);
      this.hud.toast('弹药库爆炸！敌军增援已抵达', 4);
    } else {
      this.hud.toast('弹药库已被摧毁', 3);
    }
  }

  completeStage(time) {
    if (this.objectiveDone || this.finishing || this.stage >= this.data.objectives.length) return;
    this.objectiveDone = true;
    this.hud.hideInteract();

    const o = this.objective;
    if (o.type === 'interact') {
      const it = this.built.interactables.find((i) => i.id === o.id);
      if (it && it.kind !== 'cache' && !it.used) this._useInteractable(it);
    }

    this.stage++;
    this.objectiveDone = false;
    this.progress = 0;

    if (this.stage >= this.data.objectives.length) {
      this.finishLevel(time);
      return;
    }

    this.checkpoint = {
      stage: this.stage,
      pos: this.player.pos.clone(),
      health: CONFIG.player.health,
    };
    this.applyObjective();
  }

  finishLevel(time) {
    this.finishing = true;
    this.active = false;
    const elapsed = Math.max(0.1, time - this.startTime);
    const kills = this.enemies.killed;
    const accuracy = this.weapon.shots > 0
      ? Math.round((this.weapon.hits / this.weapon.shots) * 100)
      : 0;

    if (this.data.helicopter && this.built.helicopter) {
      this.built.showHelicopter(new THREE.Vector3(
        this.player.pos.x + 8, 0, this.player.pos.z - 10,
      ));
      this.audio.helicopter(true);
    }

    const stats = {
      time: Math.round(elapsed),
      timeText: fmtTime(elapsed),
      kills,
      headshots: this.weapon.headshots,
      accuracy,
      health: Math.ceil(this.player.health),
      levelName: this.data.name,
    };
    saveResult(this.data.id, this.levelIndex, stats, 4);
    setTimeout(() => {
      this.onLevelComplete?.(stats, this.data);
    }, this.data.helicopter ? 3200 : 900);
  }

  // 检查点重试
  retry() {
    if (this.objective?.type === 'defend' && !this.finishing) {
      return false; // 防守关失败直接重开本关
    }
    if (!this.checkpoint) return false;
    this.player.reset(
      this.checkpoint.pos.x,
      this.checkpoint.pos.y || 0,
      this.checkpoint.pos.z,
      this.player.yaw,
    );
    this.player.health = CONFIG.player.health;
    this.weapon.refillFull();
    this.progress = 0;
    this.objectiveDone = false;
    this.active = true;
    this.finishing = false;
    this.applyObjective();
    return true;
  }
}
