// 全部可调数值集中在这里。改手感/难度/画质只改这个文件。
// 注意：本文件保持零 three 依赖，供 Node 校验脚本直接 import。

const DEG = Math.PI / 180;

export const CONFIG = {
  version: '0.1.0',

  render: {
    fov: 75,
    near: 0.03,
    far: 600,
    exposure: 1.05,
    maxPixelRatio: 2,
    shadows: {
      extent: 34,          // 阴影正交相机半宽（米）
      mapSize: 2048,
      bias: -0.0004,
      normalBias: 0.035,
    },
    bloom: { strength: 0.3, radius: 0.5, threshold: 1.0 },
    fogFar: 320,
    quality: {
      high:   { pixelRatio: 2,   shadow: 2048, bloom: true,  grade: true,  smaa: true,  shadows: true,  dust: 600, decals: 128 },
      medium: { pixelRatio: 1.5, shadow: 1024, bloom: true,  grade: true,  smaa: true,  shadows: true,  dust: 300, decals: 64 },
      low:    { pixelRatio: 1,   shadow: 1024, bloom: false, grade: false, smaa: false, shadows: false, dust: 120, decals: 32 },
    },
    autoDowngrade: true,
    autoDowngradeFrameMs: 22,
    autoDowngradeSample: 90,
  },

  player: {
    radius: 0.36,
    height: 1.8,
    crouchHeight: 1.25,
    eyeHeight: 1.62,
    crouchEyeHeight: 1.02,
    walkSpeed: 4.2,
    sprintSpeed: 6.7,
    crouchSpeed: 2.2,
    adsSpeed: 2.6,
    acceleration: 13,
    friction: 11,
    airControl: 0.35,
    jumpSpeed: 5.5,
    gravity: 18.5,
    stepHeight: 0.42,
    coyoteTime: 0.12,
    jumpBuffer: 0.12,
    health: 100,
    regenDelay: 6,
    regenRate: 18,
    fallDamageDistance: 8,
    bobFrequency: 9.5,
    bobAmount: 0.024,
    sprintBobAmount: 0.035,
    landDip: 0.075,
    mouseSensitivity: 0.0022,
    adsSensitivityScale: 0.7,
  },

  weapon: {
    name: 'M4A1',
    magSize: 30,
    reserve: 150,
    rpm: 700,
    reloadTime: 2.2,
    damageBody: 32,
    damageHead: 95,
    falloffStart: 28,
    falloffEnd: 90,
    falloffMin: 0.62,
    hipSpread: 1.55 * DEG,
    adsSpread: 0.28 * DEG,
    spreadPerShot: 0.5 * DEG,
    maxSpread: 4.5 * DEG,
    spreadRecover: 2.4 * DEG,
    recoilPitch: 0.55 * DEG,
    recoilYaw: 0.2 * DEG,
    recoilRecover: 11,
    adsFov: 55,
    adsTime: 0.18,
    range: 180,
    viewKick: 0.03,
  },

  enemy: {
    rifleman:  { hp: 100, speed: 2.5, sight: 34, fov: 110, burst: 3, fireRate: 6.5, damage: 9,  reaction: 0.5,  accuracy: 0.03,  spread: 0.6 },
    scout:     { hp: 70,  speed: 3.8, sight: 30, fov: 125, burst: 2, fireRate: 8,   damage: 7,  reaction: 0.35, accuracy: 0.045, spread: 1.0 },
    heavy:     { hp: 260, speed: 1.7, sight: 36, fov: 100, burst: 5, fireRate: 6,   damage: 12, reaction: 0.65, accuracy: 0.022, spread: 1.4 },
    commander: { hp: 500, speed: 1.7, sight: 40, fov: 115, burst: 8, fireRate: 8.5, damage: 10, reaction: 0.55, accuracy: 0.026, spread: 1.8 },
  },

  ai: {
    tickRate: 10,
    loseSightTime: 4.5,
    alertRadius: 24,
    searchTime: 7,
    repathInterval: 2.5,
    stuckTime: 1.2,
    stuckDistance: 0.18,
    coverSearchRadius: 14,
    aimErrorDecay: 2.2,
    maxActive: 12,
  },

  audio: {
    master: 0.8,
    gunshot: 0.55,
    enemyShot: 0.32,
    footstep: 0.22,
    ambience: 0.18,
  },

  campaign: {
    regenHealth: true,
    saveKey: 'dust-outpost-save-v1',
    settingsKey: 'dust-outpost-settings-v1',
  },

  debug: {
    enabled: true,
  },
};
