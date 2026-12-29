// 沙暴前哨 — 启动入口与总控：菜单、关卡流程、指针锁定、主循环、调试接口。
import * as THREE from 'three';
import { CONFIG } from './config.js';
import { LEVELS } from './data/levels.js';
import { buildTextureLibrary } from './core/textures.js';
import { RenderSystem } from './core/renderer.js';
import { Environment, buildLevel } from './core/world.js';
import { CollisionWorld, NavGrid } from './core/collision.js';
import { InputManager } from './core/input.js';
import { AudioSystem } from './core/audio.js';
import { Player } from './core/player.js';
import { Weapon } from './core/weapon.js';
import { Effects } from './core/effects.js';
import { EnemyManager } from './core/enemies.js';
import { HUD } from './core/hud.js';
import { Campaign, loadSave } from './core/campaign.js';

/* ========================= 环境与设置 ========================= */

const params = new URLSearchParams(location.search);
const testMode = params.has('test') || params.has('debug');
const autostart = params.get('autostart') === '1' || params.has('autostart');
const levelParam = Math.max(1, Math.min(LEVELS.length, parseInt(params.get('level') || '1', 10)));

const SETTINGS_KEY = CONFIG.campaign.settingsKey;
const DEFAULT_SETTINGS = {
  sensitivity: 1,
  volume: 0.8,
  quality: 'high',
  fov: 75,
  invertY: false,
  shake: true,
};

function loadSettings() {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return { ...DEFAULT_SETTINGS };
    const s = JSON.parse(raw);
    return {
      sensitivity: clamp(Number(s.sensitivity) || 1, 0.4, 2.4),
      volume: clamp(Number(s.volume) ?? 0.8, 0, 1),
      quality: ['high', 'medium', 'low'].includes(s.quality) ? s.quality : 'high',
      fov: clamp(Number(s.fov) || 75, 65, 90),
      invertY: !!s.invertY,
      shake: s.shake !== false,
    };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }

let settings = loadSettings();
{
  const q = params.get('quality');
  if (q && ['high', 'medium', 'low'].includes(q)) settings.quality = q;
}
function saveSettings() {
  try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings)); } catch {}
}

/* ========================= 基础对象 ========================= */

const canvas = document.getElementById('game');
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(
  settings.fov,
  window.innerWidth / window.innerHeight,
  CONFIG.render.near,
  CONFIG.render.far,
);
camera.rotation.order = 'YXZ';
scene.add(camera);

const hud = new HUD();
const input = new InputManager(canvas, { testMode });
const audio = new AudioSystem();
const render = new RenderSystem(canvas, { testMode });
render.attach(scene, camera);

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  render.resize();
});

/* ========================= 全局状态 ========================= */

let state = 'boot';
let time = 0;
let frames = 0;
let last = performance.now();
let menuAngle = 0;
let pendingLevel = 0;
let currentLevelIndex = 0;
let menuLevelIndex = 0;
let lastStats = null;
let frameTimes = [];
let downgraded = false;
let debugTimeScale = 1;
let aiEnabled = true;
let gameErrors = [];
let save = loadSave();

let env = null;
let level = null;
let world = null;
let nav = null;
let player = null;
let weapon = null;
let enemies = null;
let campaign = null;

window.addEventListener('error', (e) => gameErrors.push(String(e.message || e)));
window.addEventListener('unhandledrejection', (e) => gameErrors.push(String(e.reason)));

/* ========================= 清理与构建 ========================= */

function clearSceneObjects() {
  audio.helicopter(false);
  effects?.clearTransient();
  if (campaign) { campaign.active = false; campaign = null; }
  if (enemies) { enemies.clear(); enemies = null; }
  if (weapon) {
    render.overlay = null;
    weapon.root.traverse((o) => { if (o.isMesh) o.geometry.dispose(); });
    weapon = null;
  }
  if (player) player = null;
  if (level) { level.dispose(); level = null; }
  if (env) { env.dispose(); env = null; }
  world = null;
  nav = null;
  scene.fog = null;
  scene.environment = null;
}

function applySettings(partial = {}) {
  Object.assign(settings, partial);
  settings.sensitivity = clamp(settings.sensitivity, 0.4, 2.4);
  settings.volume = clamp(settings.volume, 0, 1);
  settings.fov = clamp(settings.fov, 65, 90);
  saveSettings();

  audio.setVolume(settings.volume);
  if (player) {
    player.sensitivityScale = settings.sensitivity;
    player.shakeEnabled = settings.shake;
  }
  if (weapon) weapon.baseFov = settings.fov;
  if (partial.quality) {
    render.applyQuality(settings.quality, true);
    effects.setQuality(render.getQualityConfig());
    env?.setQuality(render.getQualityConfig(), settings.quality);
  }
}

function buildMenuScene(index) {
  clearSceneObjects();
  menuLevelIndex = index;
  const d = LEVELS[index];
  env = new Environment(scene, render.renderer, d.theme || {});
  env.setQuality(render.getQualityConfig(), 'menu');
  render.setExposure(d.theme?.exposure ?? CONFIG.render.exposure);
  level = buildLevel(scene, d);
  menuAngle = -1.1;
  state = 'menu';
  hud.showScreen('menu');
  hud.setSandstorm(!!(d.theme?.storm > 0.4));
  hud.renderLevelCards(LEVELS, save.unlocked, save.best);
  hud.setMenuProgress(`战役进度：已解锁 ${Math.min(save.unlocked + 1, LEVELS.length)} / ${LEVELS.length} 关`);
  hud.syncSettings(settings);
}

function makePlayerCallbacks() {
  return {
    onFootstep: (strong) => audio.footstep(strong),
    onLand: () => audio.footstep(true),
    onJump: () => audio.footstep(false),
    onDamage: (amount, sourcePos) => {
      if (sourcePos && player) {
        const dx = sourcePos.x - player.pos.x;
        const dz = sourcePos.z - player.pos.z;
        const bearing = Math.atan2(dx, -dz) * (180 / Math.PI);
        const playerBearing = -player.yaw * (180 / Math.PI);
        let rel = ((bearing - playerBearing) % 360 + 540) % 360 - 180;
        hud.damageDirection(rel);
      }
    },
    onDeath: () => onPlayerDeath(),
    getInvertY: () => settings.invertY,
  };
}

function makeRaycastShot() {
  const bound = new Set(['bound']);
  return (origin, dir, range) => {
    const eHit = enemies ? enemies.raycast(origin, dir, range) : null;
    const wHit = world ? world.raycast(origin.x, origin.y, origin.z, dir.x, dir.y, dir.z, range, bound) : null;
    let gHit = null;
    if (dir.y < -1e-5) {
      const t = -origin.y / dir.y;
      if (t > 0.05 && t < range) {
        gHit = {
          dist: t,
          point: origin.clone().addScaledVector(dir, t),
          normal: new THREE.Vector3(0, 1, 0),
          collider: { type: 'ground' },
        };
      }
    }
    let best = null;
    if (eHit) {
      best = {
        type: 'enemy', dist: eHit.dist, point: eHit.point, normal: eHit.normal,
        enemy: eHit.enemy, part: eHit.part,
      };
    }
    if (wHit && (!best || wHit.t < best.dist)) {
      best = {
        type: 'world', dist: wHit.t,
        point: origin.clone().addScaledVector(dir, wHit.t),
        normal: new THREE.Vector3(wHit.normal.x, wHit.normal.y, wHit.normal.z),
        collider: wHit.collider,
      };
    }
    if (gHit && (!best || gHit.dist < best.dist)) best = gHit;
    return best;
  };
}

function beginLevel(index) {
  clearSceneObjects();
  currentLevelIndex = index;
  pendingLevel = index;
  const d = LEVELS[index];

  render.setExposure(d.theme?.exposure ?? CONFIG.render.exposure);
  env = new Environment(scene, render.renderer, d.theme || {});
  env.setQuality(render.getQualityConfig(), 'yes');
  level = buildLevel(scene, d);
  world = new CollisionWorld(level.colliders, d.bounds, { cellSize: 4 });
  nav = new NavGrid(d.bounds, level.colliders, { cellSize: 1.0, agentRadius: 0.45 });

  const callbacks = makePlayerCallbacks();
  player = new Player(camera, world, input, callbacks);
  player.sensitivityScale = settings.sensitivity;
  player.shakeEnabled = settings.shake;
  const spawn = d.spawn;
  player.reset(spawn.pos[0], 0, spawn.pos[1], spawn.yaw || 0);

  weapon = new Weapon({ camera, scene, player, audio, effects });
  weapon.baseFov = settings.fov;
  render.overlay = { scene: weapon.viewScene, camera: weapon.viewCamera };
  weapon.setContext({
    hud,
    enemies: () => enemies,
    raycastShot: makeRaycastShot(),
    onHit: (enemy, part, dmg, point) => enemies?.damage(enemy, dmg, part, point),
  });

  enemies = new EnemyManager(scene, world, nav, player, effects, audio);
  if (d.enemies?.length) enemies.spawnMany(d.enemies);

  campaign = new Campaign({
    data: d,
    built: level,
    enemies,
    player,
    weapon,
    hud,
    effects,
    audio,
    input,
    levelIndex: index,
    onLevelComplete: (stats) => onLevelComplete(stats),
    onNeedRestart: () => beginLevel(index),
  });
  campaign.start(time);

  hud.showGame();
  hud.setSandstorm(!!(d.theme?.storm > 0.4));
  hud.setHealth(CONFIG.player.health);
  hud.hideInteract();
  hud.setMenuProgress('');

  camera.fov = settings.fov;
  camera.updateProjectionMatrix();
  state = 'playing';
  frameTimes = [];
  downgraded = false;
  audio.resume();
  audio.helicopter(false);

  if (!testMode) input.requestLock();
}

function prepareBriefing(index) {
  if (menuLevelIndex !== index || state !== 'briefing') {
    if (menuLevelIndex !== index) buildMenuScene(index);
  }
  pendingLevel = index;
  state = 'briefing';
  hud.showBriefing(LEVELS[index]);
  input.exitLock();
}

function enterMenu() {
  input.exitLock();
  audio.resume();
  save = loadSave();
  buildMenuScene(Math.min(save.unlocked, LEVELS.length - 1));
}

/* ========================= 流程回调 ========================= */

function pauseGame() {
  if (state !== 'playing') return;
  state = 'paused';
  hud.showScreen('pause');
  audio.suspend();
  input.exitLock();
}

function resumeGame() {
  if (state !== 'paused') return;
  state = 'playing';
  hud.showGame();
  audio.resume();
  if (!testMode) input.requestLock();
}

function onPlayerDeath() {
  if (state !== 'playing') return;
  state = 'dead';
  input.exitLock();
  const el = document.getElementById('death-text');
  if (el) el.textContent = '你倒在了沙尘之中。检查点还在。';
  hud.showScreen('death');
}

function onLevelComplete(stats) {
  lastStats = stats;
  input.exitLock();
  const isLast = currentLevelIndex >= LEVELS.length - 1;
  if (isLast) {
    state = 'victory';
    hud.showScreen('victory');
  } else {
    state = 'complete';
    hud.showComplete(stats);
    const next = document.getElementById('btn-next');
    if (next) next.textContent = `继续：${LEVELS[currentLevelIndex + 1].name}`;
  }
}

/* ========================= 指针锁定 / 暂停 ========================= */

input.onLockChange = (locked) => {
  if (!locked && state === 'playing' && !testMode) pauseGame();
};
input.onEscape = () => {
  if (state === 'playing') pauseGame();
};
window.addEventListener('blur', () => {
  if (state === 'playing' && !testMode) pauseGame();
});
canvas.addEventListener('click', () => {
  if (state === 'playing' && !input.locked && !testMode) {
    audio.unlock();
    input.requestLock();
  }
});
document.addEventListener('pointerlockerror', () => {
  if (state === 'playing') hud.toast('点击画面以锁定鼠标', 2.5);
});

/* ========================= 界面按钮 ========================= */

function bind(id, fn) {
  const el = document.getElementById(id);
  if (el) el.addEventListener('click', fn);
}

bind('btn-start', () => {
  audio.unlock(); audio.uiClick();
  save = loadSave();
  let next = 0;
  for (let i = 0; i < LEVELS.length; i++) {
    if (!save.best[LEVELS[i].id]) { next = i; break; }
    if (i === LEVELS.length - 1) next = i;
  }
  prepareBriefing(next);
});
bind('btn-levels', () => {
  audio.uiClick();
  save = loadSave();
  hud.renderLevelCards(LEVELS, save.unlocked, save.best);
  hud.showScreen('levels');
});
bind('btn-levels-back', () => { audio.uiClick(); hud.showScreen('menu'); });
bind('btn-settings-menu', () => {
  audio.uiClick();
  hud.settingsReturn = 'menu';
  hud.syncSettings(settings);
  hud.showScreen('settings');
});
bind('btn-controls', () => { audio.uiClick(); hud.showScreen('controls'); });
bind('btn-controls-back', () => { audio.uiClick(); hud.showScreen('menu'); });
bind('btn-enter', () => {
  audio.unlock(); audio.uiClick();
  beginLevel(pendingLevel);
});
bind('btn-resume', () => { audio.uiClick(); resumeGame(); });
bind('btn-pause-settings', () => {
  audio.uiClick();
  hud.settingsReturn = 'pause';
  hud.syncSettings(settings);
  hud.showScreen('settings');
});
bind('btn-restart', () => { audio.uiClick(); beginLevel(currentLevelIndex); });
bind('btn-quit', () => { audio.uiClick(); enterMenu(); });
bind('btn-settings-back', () => {
  audio.uiClick();
  if (hud.settingsReturn === 'pause') hud.showScreen('pause');
  else hud.showScreen('menu');
});
bind('btn-retry', () => {
  audio.uiClick();
  if (campaign && campaign.retry()) {
    state = 'playing';
    hud.showGame();
    if (!testMode) input.requestLock();
  } else {
    beginLevel(currentLevelIndex);
  }
});
bind('btn-death-quit', () => { audio.uiClick(); enterMenu(); });
bind('btn-next', () => {
  audio.uiClick();
  save = loadSave();
  prepareBriefing(Math.min(currentLevelIndex + 1, LEVELS.length - 1));
});
bind('btn-complete-menu', () => { audio.uiClick(); enterMenu(); });
bind('btn-victory-menu', () => { audio.uiClick(); enterMenu(); });

hud.onSettingsChange = (partial) => {
  applySettings(partial);
  if (partial.shake !== undefined) player && (player.shakeEnabled = partial.shake);
};
hud.onLevelPick = (index) => {
  if (index <= save.unlocked) {
    audio.uiClick();
    prepareBriefing(index);
  }
};

/* ========================= 主循环 ========================= */

function updateMenuCamera(dt) {
  menuAngle += dt * 0.045;
  camera.position.set(Math.cos(menuAngle) * 46, 13.5, Math.sin(menuAngle) * 46);
  camera.lookAt(0, 3.2, 0);
}

function frame(now) {
  const rawDt = Math.max(0.001, (now - last) / 1000);
  const dt = Math.min(0.05, rawDt) * debugTimeScale;
  last = now;
  lastFrameDt = dt;
  time += dt;
  frames++;

  if (input.wasPressed('KeyM')) {
    audio.setMuted(!audio.muted);
    hud.toast(audio.muted ? '已静音' : '声音已开启', 1.5);
  }
  if (input.wasPressed('F3')) hud.toggleFps();

  if (state === 'playing' && player) {
    player.update(dt, { adsT: weapon ? weapon.adsT : 0, enabled: true, time });
    weapon.update(dt, time, { canFire: true, input });
    hud.setHealth(player.health, CONFIG.player.health);
    if (player.alive) {
      enemies.update(dt, time, { enabled: aiEnabled });
      campaign.update(dt, time);
      hud.updateCompass(player.yaw, campaign?.objectivePoint, player.pos);
    }
    hud.updateFPS(rawDt);

    // 自动降档
    if (!downgraded && settings.quality !== 'low') {
      frameTimes.push(dt * 1000);
      if (frameTimes.length >= CONFIG.render.autoDowngradeSample) {
        const avg = frameTimes.reduce((a, b) => a + b, 0) / frameTimes.length;
        frameTimes = [];
        if (avg > CONFIG.render.autoDowngradeFrameMs) {
          const next = settings.quality === 'high' ? 'medium' : 'low';
          applySettings({ quality: next });
          downgraded = true;
          hud.toast(`性能不足，画质已自动调整为${next === 'medium' ? '中' : '低'}`, 4);
        }
      }
    }
  } else if (state === 'menu' || state === 'briefing') {
    updateMenuCamera(dt);
  }

  if (state === 'menu' || state === 'briefing' || state === 'playing' || state === 'paused' || state === 'dead' || state === 'complete' || state === 'victory') {
    env?.update(dt, state === 'playing' && player ? player.pos : camera.position, time);
    level?.update(dt, time);
    effects.update(dt, camera.position);
    render.update(time);
    render.render(scene, camera);
  }

  if (state === 'dead' || state === 'complete' || state === 'victory') {
    // 场景冻结但仍渲染
  }

  input.endFrame();
  requestAnimationFrame(frame);
}

/* ========================= 启动 ========================= */

async function boot() {
  hud.setLoading(2, '初始化渲染器…');
  await new Promise((r) => setTimeout(r, 30));

  const lib = await buildTextureLibrary(render.renderer, (pct, label) => {
    hud.setLoading(pct, label);
  });
  hud.setLoading(100, '资源就绪');

  // 先把设置应用到渲染器
  applySettings({});

  const effectsInstance = new Effects(scene, render.getQualityConfig());
  effects = effectsInstance;
  applySettings({ quality: settings.quality });

  buildMenuScene(Math.min(save.unlocked, LEVELS.length - 1));

  if (autostart) {
    hud.settingsReturn = 'menu';
    beginLevel(levelParam - 1);
  }

  hud.setLoading(100, '完成');
  window.__game.ready = true;
  window.dispatchEvent(new Event('game-ready'));

  last = performance.now();
  requestAnimationFrame(frame);
}

/* 兼容闭包：effects 需要在 boot 前声明 */
var effects = null;
window.__game = {
  ready: false,
  frames: 0,
  errors: gameErrors,
  state: () => state,
  levelIndex: () => currentLevelIndex,
  snapshot: () => ({
    state,
    levelIndex: currentLevelIndex,
    player: player ? {
      x: player.pos.x, y: player.pos.y, z: player.pos.z,
      health: player.health, yaw: player.yaw, pitch: player.pitch, alive: player.alive,
    } : null,
    ammo: weapon?.ammo ?? 0,
    reserve: weapon?.reserve ?? 0,
    reloading: weapon?.reloading ?? false,
    enemiesAlive: enemies?.aliveCount ?? 0,
    killed: enemies?.killed ?? 0,
    objective: campaign?.objective?.text ?? '',
    stage: campaign?.stage ?? 0,
    shots: weapon?.shots ?? 0,
    hits: weapon?.hits ?? 0,
    quality: settings.quality,
    fps: Math.round(1 / Math.max(0.001, lastFrameDt)),
  }),
  startLevel: (n) => beginLevel(Math.max(0, Math.min(LEVELS.length - 1, n - 1))),
  restartLevel: () => beginLevel(currentLevelIndex),
  teleport: (x, z) => {
    if (!player) return;
    player.pos.set(x, 0, z);
    player.vel.set(0, 0, 0);
    player.updateCamera(0);
  },
  setLook: (yaw, pitch = 0) => {
    if (!player) return;
    player.yaw = yaw;
    player.pitch = pitch;
    player.updateCamera(0);
  },
  killAllEnemies: () => {
    if (!enemies) return;
    for (const e of enemies.aliveEnemies) enemies.damage(e, 99999, 'head');
  },
  spawnEnemy: (type, x, z) => enemies?.spawn(type, [x, z]),
  damagePlayer: (n) => player?.damage(n),
  completeObjective: () => {
    if (state === 'playing' && campaign && campaign.active && !campaign.finishing) campaign.completeStage(time);
  },
  debug: () => ({
    mouse: { left: input.mouse.left, right: input.mouse.right },
    locked: input.locked,
    weapon: weapon ? { cooldown: weapon.cooldown, heat: weapon.heat, reloading: weapon.reloading, adsT: weapon.adsT, ammo: weapon.ammo, shots: weapon.shots } : null,
    dt: lastFrameDt,
    frames,
    state,
  }),
  setTimeScale: (n) => { debugTimeScale = Math.max(0.1, Math.min(8, n)); },
  setGod: (v) => { if (player) player.godMode = !!v; },
  setAiEnabled: (v) => { aiEnabled = !!v; },
  setQuality: (q) => applySettings({ quality: q }),
  info: () => render.getInfo(),
  goMenu: () => enterMenu(),
};
let lastFrameDt = 0.016;

boot();
