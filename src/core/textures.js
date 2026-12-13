// 程序化贴图工厂：全部贴图由 Canvas 生成，无外部素材。
// 每种表面同时生成 albedo / roughness / 高度图 → 法线贴图，供 MeshStandardMaterial 使用。
import * as THREE from 'three';

let maxAniso = 4;
let lib = null;

/* ---------------- 基础工具 ---------------- */

const TAU = Math.PI * 2;

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hash2(ix, iy, seed) {
  let h = Math.imul(ix, 374761393) + Math.imul(iy, 668265263) + Math.imul(seed, 1442695041);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967295;
}

function smooth(t) { return t * t * (3 - 2 * t); }

// 周期性 value noise，返回 0..1
function vnoise(x, y, period, seed) {
  const x0 = Math.floor(x), y0 = Math.floor(y);
  const fx = smooth(x - x0), fy = smooth(y - y0);
  const xa = ((x0 % period) + period) % period;
  const ya = ((y0 % period) + period) % period;
  const xb = (xa + 1) % period;
  const yb = (ya + 1) % period;
  const a = hash2(xa, ya, seed), b = hash2(xb, ya, seed);
  const c = hash2(xa, yb, seed), d = hash2(xb, yb, seed);
  return (a + (b - a) * fx) * (1 - fy) + (c + (d - c) * fx) * fy;
}

// fbm：u,v 为 0..1；period 为基础格数
function fbm(u, v, period, octaves, seed) {
  let sum = 0, amp = 0.5, norm = 0, p = period;
  for (let i = 0; i < octaves; i++) {
    sum += amp * vnoise(u * p, v * p, p, seed + i * 131);
    norm += amp;
    amp *= 0.5;
    p *= 2;
  }
  return sum / norm;
}

function makeCanvas(size) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  return c;
}

function putPixels(canvas, fn) {
  const s = canvas.width;
  const ctx = canvas.getContext('2d');
  const img = ctx.createImageData(s, s);
  const d = img.data;
  for (let y = 0; y < s; y++) {
    for (let x = 0; x < s; x++) {
      const out = fn(x, y, s);
      const i = (y * s + x) * 4;
      d[i] = out.r; d[i + 1] = out.g; d[i + 2] = out.b; d[i + 3] = out.a === undefined ? 255 : out.a;
    }
  }
  ctx.putImageData(img, 0, 0);
}

function putGray(canvas, fn) {
  putPixels(canvas, (x, y, s) => {
    const v = Math.max(0, Math.min(255, fn(x, y, s)));
    return { r: v, g: v, b: v };
  });
}

function wrapped(size, ctx, drawFn) {
  for (const ox of [-size, 0, size]) {
    for (const oy of [-size, 0, size]) {
      drawFn(ctx, ox, oy);
    }
  }
}

function canvasTexture(canvas, { srgb = false, repeat = [1, 1] } = {}) {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeat[0], repeat[1]);
  tex.anisotropy = maxAniso;
  tex.needsUpdate = true;
  return tex;
}

// 由灰度高度图生成切线空间法线贴图
function normalFromHeight(heightCanvas, strength = 2.2) {
  const s = heightCanvas.width;
  const src = heightCanvas.getContext('2d').getImageData(0, 0, s, s).data;
  const cv = makeCanvas(s);
  const ctx = cv.getContext('2d');
  const img = ctx.createImageData(s, s);
  const d = img.data;
  const h = (x, y) => {
    x = ((x % s) + s) % s;
    y = ((y % s) + s) % s;
    return src[(y * s + x) * 4] / 255;
  };
  for (let y = 0; y < s; y++) {
    for (let x = 0; x < s; x++) {
      const dx = (h(x + 1, y) - h(x - 1, y)) * strength;
      const dy = (h(x, y + 1) - h(x, y - 1)) * strength;
      const len = Math.sqrt(dx * dx + dy * dy + 1);
      const i = (y * s + x) * 4;
      d[i] = ((-dx / len) * 0.5 + 0.5) * 255;
      d[i + 1] = ((-dy / len) * 0.5 + 0.5) * 255;
      d[i + 2] = ((1 / len) * 0.5 + 0.5) * 255;
      d[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return canvasTexture(cv);
}

/* ---------------- 表面生成 ---------------- */

function surfaceSand(size = 512, seed = 101) {
  const albedo = makeCanvas(size), height = makeCanvas(size), rough = makeCanvas(size);

  putPixels(albedo, (x, y) => {
    const u = x / size, v = y / size;
    const n = fbm(u, v, 4, 5, seed);
    const fine = fbm(u, v, 40, 2, seed + 5);
    const pebble = hash2(x >> 1, y >> 1, seed + 9) > 0.9965 ? -34 : 0;
    const g = (hash2(x, y, seed + 3) - 0.5) * 9;
    const base = 166 + (n - 0.5) * 52 + (fine - 0.5) * 18 + g + pebble;
    return { r: base + 18, g: base + 9, b: base - 18 };
  });

  putGray(height, (x, y) => {
    const u = x / size, v = y / size;
    const n = fbm(u, v, 4, 5, seed);
    const fine = fbm(u, v, 40, 2, seed + 5);
    const pebble = hash2(x >> 1, y >> 1, seed + 9) > 0.9965 ? 70 : 0;
    return 118 + (n - 0.5) * 96 + (fine - 0.5) * 34 + pebble;
  });

  putGray(rough, (x, y) => {
    const u = x / size, v = y / size;
    return 236 + (fbm(u, v, 8, 3, seed + 21) - 0.5) * 20;
  });

  return { albedo, height, rough };
}

function surfaceConcrete(size = 512, seed = 202) {
  const albedo = makeCanvas(size), height = makeCanvas(size), rough = makeCanvas(size);
  const rnd = mulberry32(seed);

  putPixels(albedo, (x, y) => {
    const u = x / size, v = y / size;
    const n = fbm(u, v, 5, 5, seed);
    const stain = fbm(u, v, 2, 3, seed + 11);
    const grain = (hash2(x, y, seed + 2) - 0.5) * 10;
    let base = 148 + (n - 0.5) * 34 + grain;
    if (stain < 0.36) base -= (0.36 - stain) * 90;
    return { r: base + 3, g: base + 1, b: base - 4 };
  });

  putGray(height, (x, y) => {
    const u = x / size, v = y / size;
    return 122 + (fbm(u, v, 5, 5, seed) - 0.5) * 46 + (hash2(x, y, seed + 2) - 0.5) * 12;
  });

  // 裂缝：在 albedo 上画暗线，在 height 上下压
  const cracks = [];
  for (let c = 0; c < 9; c++) {
    let x = rnd() * size, y = rnd() * size;
    let ang = rnd() * TAU;
    const pts = [[x, y]];
    const steps = 18 + Math.floor(rnd() * 30);
    for (let i = 0; i < steps; i++) {
      ang += (rnd() - 0.5) * 0.9;
      x += Math.cos(ang) * (3 + rnd() * 5);
      y += Math.sin(ang) * (3 + rnd() * 5);
      pts.push([x, y]);
    }
    cracks.push(pts);
  }

  const ac = albedo.getContext('2d');
  const hc = height.getContext('2d');
  for (const pts of cracks) {
    wrapped(size, ac, (ctx, ox, oy) => {
      ctx.strokeStyle = 'rgba(62,58,52,0.6)';
      ctx.lineWidth = 1.2 + rnd() * 1.2;
      ctx.beginPath();
      pts.forEach(([x, y], i) => { i ? ctx.lineTo(x + ox, y + oy) : ctx.moveTo(x + ox, y + oy); });
      ctx.stroke();
    });
    wrapped(size, hc, (ctx, ox, oy) => {
      ctx.strokeStyle = 'rgba(0,0,0,0.55)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      pts.forEach(([x, y], i) => { i ? ctx.lineTo(x + ox, y + oy) : ctx.moveTo(x + ox, y + oy); });
      ctx.stroke();
    });
  }

  putGray(rough, (x, y) => {
    const u = x / size, v = y / size;
    return 224 + (fbm(u, v, 6, 3, seed + 33) - 0.5) * 34;
  });

  return { albedo, height, rough };
}

function surfaceCorrugated(size = 256, base = [86, 94, 70], rust = 0.5, seed = 303) {
  const albedo = makeCanvas(size), height = makeCanvas(size), rough = makeCanvas(size);
  const ribs = 9;

  putPixels(albedo, (x, y) => {
    const u = x / size, v = y / size;
    const rib = Math.sin(u * TAU * ribs);
    const shade = 0.72 + 0.28 * (rib * 0.5 + 0.5);
    const n = fbm(u, v, 4, 4, seed);
    const streak = fbm(u * 4, v * 0.5, 3, 3, seed + 7);
    let r = base[0] * shade, g = base[1] * shade, b = base[2] * shade;
    const rusty = Math.max(0, (streak - 0.5) * 2) * rust;
    // 锈迹：偏红棕
    r = r * (1 - rusty) + 118 * rusty;
    g = g * (1 - rusty) + 58 * rusty;
    b = b * (1 - rusty) + 34 * rusty;
    // 底部积灰
    if (v > 0.86) { const k = (v - 0.86) / 0.14; r *= 1 - k * 0.22; g *= 1 - k * 0.22; b *= 1 - k * 0.22; }
    const grain = (hash2(x, y, seed + 1) - 0.5) * 12;
    return { r: r + grain, g: g + grain, b: b + grain };
  });

  putGray(height, (x, y) => {
    const u = x / size, v = y / size;
    const rib = Math.sin(u * TAU * ribs);
    return 120 + rib * 46 + (fbm(u, v, 6, 3, seed) - 0.5) * 18;
  });

  putGray(rough, (x, y) => {
    const u = x / size, v = y / size;
    const streak = fbm(u * 4, v * 0.5, 3, 3, seed + 7);
    return 150 + (streak - 0.5) * 80 + (hash2(x, y, seed + 4) - 0.5) * 22;
  });

  return { albedo, height, rough };
}

function surfaceWood(size = 256, seed = 404) {
  const albedo = makeCanvas(size), height = makeCanvas(size), rough = makeCanvas(size);
  const planks = 4;

  putPixels(albedo, (x, y) => {
    const u = x / size, v = y / size;
    const planksV = v * planks;
    const pi = Math.floor(planksV);
    const local = planksV - pi;
    const grain = fbm(u * 6, v * 2, 5, 3, seed + pi * 13);
    const ring = Math.sin((local * 2.2 + grain * 0.9) * TAU * 2) * 4;
    const seam = Math.min(local, 1 - local) < 0.035 ? -46 : 0;
    const base = 116 + pi * 3 + grain * 42 + ring + seam;
    const g2 = (hash2(x, y, seed) - 0.5) * 12;
    return { r: base + 32 + g2, g: base + 6 + g2, b: base - 28 + g2 };
  });

  putGray(height, (x, y) => {
    const u = x / size, v = y / size;
    const planksV = v * planks;
    const local = planksV - Math.floor(planksV);
    const seam = Math.min(local, 1 - local) < 0.035 ? -60 : 0;
    return 128 + (fbm(u * 6, v * 2, 5, 3, seed) - 0.5) * 40 + seam;
  });

  putGray(rough, (x, y) => 224 + (hash2(x, y, seed + 8) - 0.5) * 26);

  return { albedo, height, rough };
}

function surfaceSandbag(size = 256, seed = 505) {
  const albedo = makeCanvas(size);
  const height = makeCanvas(size);
  const rough = makeCanvas(size);
  const rows = 3;
  const bagH = size / rows;

  putPixels(albedo, (x, y) => {
    const u = x / size, v = y / size;
    const n = fbm(u, v, 6, 3, seed) * 20;
    return { r: 172 + n, g: 154 + n, b: 116 + n };
  });
  putGray(height, (x, y) => 110 + fbm(x / size, y / size, 8, 3, seed) * 20);
  putGray(rough, (x, y) => 230 + (hash2(x, y, seed + 2) - 0.5) * 20);

  const ctx = albedo.getContext('2d');
  const hc = height.getContext('2d');
  for (let r = 0; r < rows; r++) {
    const cy = r * bagH + bagH * 0.5;
    const offset = r % 2 ? bagH * 0.5 : 0;
    for (let c = -1; c < 4; c++) {
      const cx = c * bagH + offset + bagH * 0.5;
      const w = bagH * 1.02, h = bagH * 0.9;
      wrapped(size, ctx, (g, ox, oy) => {
        const grd = g.createLinearGradient(cx - w / 2 + ox, cy - h / 2 + oy, cx + w / 2 + ox, cy + h / 2 + oy);
        grd.addColorStop(0, 'rgba(214,198,158,0.55)');
        grd.addColorStop(0.55, 'rgba(178,160,120,0.18)');
        grd.addColorStop(1, 'rgba(96,82,58,0.55)');
        g.fillStyle = grd;
        g.beginPath();
        g.ellipse(cx + ox, cy + oy, w / 2, h / 2, 0, 0, TAU);
        g.fill();
        g.strokeStyle = 'rgba(72,62,44,0.55)';
        g.lineWidth = 2;
        g.stroke();
      });
      wrapped(size, hc, (g, ox, oy) => {
        g.fillStyle = 'rgba(255,255,255,0.22)';
        g.beginPath();
        g.ellipse(cx + ox, cy + oy, w / 2, h / 2, 0, 0, TAU);
        g.fill();
      });
    }
  }

  return { albedo, height, rough };
}

function surfaceBurlap(size = 256, seed = 1313) {
  const albedo = makeCanvas(size), height = makeCanvas(size), rough = makeCanvas(size);
  putPixels(albedo, (x, y) => {
    const u = x / size, v = y / size;
    const weave = Math.sin(u * TAU * 90) * Math.sin(v * TAU * 90) * 3.5;
    const n = fbm(u, v, 5, 4, seed);
    const stain = fbm(u, v, 2, 3, seed + 17);
    const base = 165 + (n - 0.5) * 32 + weave;
    const k = stain < 0.32 ? 0.86 : 1;
    return { r: (base + 6) * k, g: (base - 10) * k, b: (base - 44) * k };
  });
  putGray(height, (x, y) => {
    const u = x / size, v = y / size;
    return 128 + Math.sin(u * TAU * 90) * 7 + Math.sin(v * TAU * 90) * 7 + (fbm(u, v, 6, 2, seed) - 0.5) * 12;
  });
  putGray(rough, (x, y) => 234 + (hash2(x, y, seed + 5) - 0.5) * 18);
  return { albedo, height, rough };
}

function surfaceCamo(size = 256, seed = 606) {
  const albedo = makeCanvas(size), height = makeCanvas(size), rough = makeCanvas(size);
  const base = [172, 156, 122];
  const olive = [96, 104, 68];
  const brown = [117, 88, 62];

  putPixels(albedo, (x, y) => {
    const u = x / size, v = y / size;
    const n = fbm(u, v, 5, 4, seed);
    const n2 = fbm(u, v, 11, 3, seed + 31);
    const grain = (hash2(x, y, seed + 4) - 0.5) * 12;
    let c = base;
    if (n > 0.6 && n2 > 0.42) c = olive;
    else if (n < 0.42 && n2 > 0.5) c = brown;
    const k = 0.9 + n2 * 0.2;
    return { r: c[0] * k + grain, g: c[1] * k + grain, b: c[2] * k + grain };
  });

  putGray(height, (x, y) => 126 + (fbm(x / size, y / size, 7, 3, seed) - 0.5) * 22);
  putGray(rough, (x, y) => 232 + (hash2(x, y, seed + 6) - 0.5) * 20);

  return { albedo, height, rough };
}

function surfaceTent(size = 256, seed = 707) {
  const albedo = makeCanvas(size), height = makeCanvas(size), rough = makeCanvas(size);

  putPixels(albedo, (x, y) => {
    const u = x / size, v = y / size;
    const weave = (Math.sin(u * TAU * 90) * Math.sin(v * TAU * 90)) * 3;
    const stain = fbm(u, v, 3, 4, seed);
    const base = 118 + (stain - 0.5) * 30 + weave;
    return { r: base + 10, g: base + 6, b: base - 20 };
  });

  putGray(height, (x, y) => {
    const u = x / size, v = y / size;
    return 128 + Math.sin(u * TAU * 90) * 6 + Math.sin(v * TAU * 90) * 6;
  });
  putGray(rough, (x, y) => 228 + (fbm(x / size, y / size, 5, 2, seed) - 0.5) * 20);

  return { albedo, height, rough };
}

function surfaceAsphalt(size = 256, seed = 808) {
  const albedo = makeCanvas(size), height = makeCanvas(size), rough = makeCanvas(size);

  putPixels(albedo, (x, y) => {
    const u = x / size, v = y / size;
    const n = fbm(u, v, 8, 4, seed);
    const speck = hash2(x, y, seed + 3) > 0.97 ? 22 : 0;
    const base = 52 + n * 22 + speck;
    return { r: base, g: base, b: base + 3 };
  });
  putGray(height, (x, y) => 126 + (fbm(x / size, y / size, 8, 3, seed) - 0.5) * 40);
  putGray(rough, (x, y) => 230 + (hash2(x, y, seed + 5) - 0.5) * 20);

  return { albedo, height, rough };
}

function surfaceGunmetal(size = 256, seed = 909) {
  const albedo = makeCanvas(size), height = makeCanvas(size), rough = makeCanvas(size);
  const rnd = mulberry32(seed);

  putPixels(albedo, (x, y) => {
    const u = x / size, v = y / size;
    const n = fbm(u, v, 10, 3, seed);
    const base = 54 + n * 14 + (hash2(x, y, seed + 1) - 0.5) * 10;
    return { r: base, g: base + 1, b: base + 2 };
  });
  putGray(height, (x, y) => 128 + (hash2(x, y, seed + 2) - 0.5) * 18);
  putGray(rough, (x, y) => 128 + (fbm(x / size, y / size, 6, 3, seed + 3) - 0.5) * 70);

  // 划痕
  const c = albedo.getContext('2d');
  for (let i = 0; i < 40; i++) {
    const x = rnd() * size, y = rnd() * size;
    const len = 4 + rnd() * 22, ang = rnd() * TAU;
    wrapped(size, c, (ctx, ox, oy) => {
      ctx.strokeStyle = `rgba(${90 + rnd() * 40},${92 + rnd() * 40},${94 + rnd() * 40},0.35)`;
      ctx.lineWidth = 0.7;
      ctx.beginPath();
      ctx.moveTo(x + ox, y + oy);
      ctx.lineTo(x + ox + Math.cos(ang) * len, y + oy + Math.sin(ang) * len);
      ctx.stroke();
    });
  }

  return { albedo, height, rough };
}

function surfaceRock(size = 256, seed = 1010) {
  const albedo = makeCanvas(size), height = makeCanvas(size), rough = makeCanvas(size);
  putPixels(albedo, (x, y) => {
    const u = x / size, v = y / size;
    const n = fbm(u, v, 4, 5, seed);
    const base = 118 + (n - 0.5) * 60;
    return { r: base + 12, g: base + 4, b: base - 12 };
  });
  putGray(height, (x, y) => 110 + (fbm(x / size, y / size, 4, 5, seed) - 0.5) * 130);
  putGray(rough, (x, y) => 232 + (hash2(x, y, seed + 3) - 0.5) * 18);
  return { albedo, height, rough };
}

/* ---------------- 贴花 / 粒子 ---------------- */

function radialTexture(size, stops) {
  const c = makeCanvas(size);
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  for (const [k, col] of stops) g.addColorStop(k, col);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  return c;
}

function makeSmokeCanvas(size = 128) {
  return radialTexture(size, [
    [0, 'rgba(255,255,255,0.9)'],
    [0.35, 'rgba(255,255,255,0.45)'],
    [0.7, 'rgba(255,255,255,0.12)'],
    [1, 'rgba(255,255,255,0)'],
  ]);
}

function makeDustCanvas(size = 128) {
  return radialTexture(size, [
    [0, 'rgba(226,204,168,0.75)'],
    [0.4, 'rgba(206,182,140,0.34)'],
    [0.75, 'rgba(190,164,122,0.1)'],
    [1, 'rgba(190,164,122,0)'],
  ]);
}

function makeFlashCanvas(size = 128) {
  const c = makeCanvas(size);
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.25, 'rgba(255,220,150,0.95)');
  g.addColorStop(0.55, 'rgba(255,150,60,0.35)');
  g.addColorStop(1, 'rgba(255,120,30,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  // 十字星芒
  ctx.globalCompositeOperation = 'lighter';
  ctx.fillStyle = 'rgba(255,245,220,0.9)';
  ctx.beginPath();
  ctx.moveTo(size / 2, 4); ctx.lineTo(size / 2 + 9, size / 2); ctx.lineTo(size / 2, size - 4); ctx.lineTo(size / 2 - 9, size / 2);
  ctx.closePath(); ctx.fill();
  ctx.beginPath();
  ctx.moveTo(4, size / 2); ctx.lineTo(size / 2, size / 2 - 9); ctx.lineTo(size - 4, size / 2); ctx.lineTo(size / 2, size / 2 + 9);
  ctx.closePath(); ctx.fill();
  return c;
}

function makeBulletHoleCanvas(size = 128) {
  const c = makeCanvas(size);
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size * 0.28);
  g.addColorStop(0, 'rgba(8,7,6,0.95)');
  g.addColorStop(0.55, 'rgba(20,17,14,0.8)');
  g.addColorStop(1, 'rgba(40,34,26,0)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(size / 2, size / 2, size * 0.3, 0, TAU);
  ctx.fill();
  // 放射裂纹
  const rnd = mulberry32(77);
  ctx.strokeStyle = 'rgba(18,15,12,0.55)';
  for (let i = 0; i < 12; i++) {
    const a = rnd() * TAU;
    const r1 = size * 0.12, r2 = size * (0.22 + rnd() * 0.16);
    ctx.lineWidth = 1 + rnd();
    ctx.beginPath();
    ctx.moveTo(size / 2 + Math.cos(a) * r1, size / 2 + Math.sin(a) * r1);
    ctx.lineTo(size / 2 + Math.cos(a) * r2, size / 2 + Math.sin(a) * r2);
    ctx.stroke();
  }
  return c;
}

function makeBloodCanvas(size = 128) {
  const c = makeCanvas(size);
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size * 0.32);
  g.addColorStop(0, 'rgba(110,10,8,0.9)');
  g.addColorStop(0.6, 'rgba(80,8,6,0.5)');
  g.addColorStop(1, 'rgba(60,6,4,0)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(size / 2, size / 2, size * 0.34, 0, TAU);
  ctx.fill();
  return c;
}

/* ---------------- 材质组装 ---------------- */

function standard({ name, surface, repeat = [1, 1], metalness = 0, roughness = 0.9, color = 0xffffff, normalStrength = 2.2, normalScale = 1 }) {
  const map = canvasTexture(surface.albedo, { srgb: true, repeat });
  const normalMap = normalFromHeight(surface.height, normalStrength);
  const roughnessMap = canvasTexture(surface.rough, { repeat });
  const m = new THREE.MeshStandardMaterial({
    name,
    color,
    map,
    normalMap,
    roughnessMap,
    metalness,
    roughness,
  });
  m.normalScale.set(normalScale, normalScale);
  return m;
}

function colorMaterial(name, color, roughness, metalness, extra = {}) {
  return new THREE.MeshStandardMaterial({ name, color, roughness, metalness, ...extra });
}

export function buildTextureLibrary(renderer, onProgress) {
  maxAniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  const report = (pct, label) => onProgress && onProgress(pct, label);
  const mats = {};
  const particles = {};

  report(4, '生成沙地贴图');
  const sand = surfaceSand(512);
  mats.sandGround = standard({ name: 'sandGround', surface: sand, repeat: [42, 42], roughness: 0.96, normalStrength: 1.8 });

  report(16, '生成混凝土贴图');
  const concrete = surfaceConcrete(512);
  mats.concrete = standard({ name: 'concrete', surface: concrete, repeat: [2, 2], roughness: 0.92, normalStrength: 2.4 });

  report(28, '生成集装箱贴图');
  const contOlive = surfaceCorrugated(256, [84, 92, 68], 0.35, 311);
  const contBlue = surfaceCorrugated(256, [64, 84, 100], 0.5, 322);
  const contRust = surfaceCorrugated(256, [120, 74, 52], 0.7, 333);
  mats.containerOlive = standard({ name: 'containerOlive', surface: contOlive, repeat: [3, 1], roughness: 0.55, metalness: 0.35, normalStrength: 3 });
  mats.containerBlue = standard({ name: 'containerBlue', surface: contBlue, repeat: [3, 1], roughness: 0.55, metalness: 0.35, normalStrength: 3 });
  mats.containerRust = standard({ name: 'containerRust', surface: contRust, repeat: [3, 1], roughness: 0.72, metalness: 0.25, normalStrength: 3 });

  report(42, '生成木材贴图');
  const wood = surfaceWood(256);
  mats.wood = standard({ name: 'wood', surface: wood, repeat: [1, 2], roughness: 0.85, normalStrength: 2.4 });

  report(52, '生成沙袋贴图');
  const sandbag = surfaceSandbag(256);
  mats.sandbag = standard({ name: 'sandbag', surface: sandbag, repeat: [6, 3], roughness: 0.95, normalStrength: 3 });

  report(62, '生成迷彩与帆布');
  const camo = surfaceCamo(256);
  const burlap = surfaceBurlap(256);
  mats.burlap = standard({ name: 'burlap', surface: burlap, repeat: [1, 1], roughness: 0.97, normalStrength: 1.8 });
  mats.camo = standard({ name: 'camo', surface: camo, repeat: [1, 1], roughness: 0.94, normalStrength: 1.6 });
  mats.camoDark = standard({ name: 'camoDark', surface: camo, repeat: [1, 1], roughness: 0.94, color: 0x8a8a8a, normalStrength: 1.6 });
  const tent = surfaceTent(256);
  mats.tent = standard({ name: 'tent', surface: tent, repeat: [2, 1], roughness: 0.95, normalStrength: 1.4 });

  report(72, '生成沥青与岩石');
  const asphalt = surfaceAsphalt(256);
  mats.asphalt = standard({ name: 'asphalt', surface: asphalt, repeat: [4, 4], roughness: 0.95, normalStrength: 1.6 });
  const rock = surfaceRock(256);
  mats.rock = standard({ name: 'rock', surface: rock, repeat: [2, 2], roughness: 0.98, normalStrength: 3.4 });

  report(82, '生成金属材质');
  const gunmetal = surfaceGunmetal(256);
  mats.gunmetal = standard({ name: 'gunmetal', surface: gunmetal, repeat: [1, 1], roughness: 0.46, metalness: 0.45, normalStrength: 1.2 });
  mats.steel = colorMaterial('steel', 0x55595c, 0.45, 0.8);
  mats.darkSteel = colorMaterial('darkSteel', 0x3a3e41, 0.52, 0.75);
  mats.polymer = colorMaterial('polymer', 0x2c3033, 0.68, 0.1);
  mats.tanPolymer = colorMaterial('tanPolymer', 0x6f624c, 0.78, 0.05);
  mats.gloves = colorMaterial('gloves', 0x2f2b22, 0.92, 0.0);
  mats.skin = colorMaterial('skin', 0x8a6248, 0.85, 0.0);
  mats.darkGlass = new THREE.MeshStandardMaterial({
    name: 'darkGlass', color: 0x1b2a22, roughness: 0.12, metalness: 0.2,
    transparent: true, opacity: 0.45,
  });
  mats.sightDot = new THREE.MeshBasicMaterial({ color: 0xff3322 });
  mats.vest = colorMaterial('vest', 0x3a3b33, 0.95, 0.0);
  mats.helmet = colorMaterial('helmet', 0x4a4c42, 0.85, 0.05);
  mats.face = colorMaterial('face', 0x6e4c38, 0.9, 0.0);
  mats.bush = colorMaterial('bush', 0x5c6038, 1.0, 0.0);
  mats.bushDry = colorMaterial('bushDry', 0x8a7a4e, 1.0, 0.0);
  mats.flag = new THREE.MeshStandardMaterial({ color: 0x7d2a22, roughness: 0.92, metalness: 0, side: THREE.DoubleSide });

  report(88, '生成植被与细节');
  mats.chainlink = new THREE.MeshStandardMaterial({
    name: 'chainlink',
    map: canvasTexture(makeChainlinkCanvas(256), { srgb: true, repeat: [1, 1] }),
    roughness: 0.6,
    metalness: 0.7,
    transparent: true,
    alphaTest: 0.35,
    side: THREE.DoubleSide,
  });
  mats.blastMark = new THREE.MeshBasicMaterial({
    map: canvasTexture(makeScorchCanvas(256), { srgb: true }),
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -4,
  });
  mats.emissiveGreen = colorMaterial('emissiveGreen', 0x2a4020, 0.6, 0, { emissive: 0x39ff88, emissiveIntensity: 1.2 });
  mats.emissiveRed = colorMaterial('emissiveRed', 0x401410, 0.6, 0, { emissive: 0xff3a22, emissiveIntensity: 1.4 });
  mats.emissiveWarm = colorMaterial('emissiveWarm', 0x554433, 0.6, 0, { emissive: 0xffc875, emissiveIntensity: 2.2 });
  mats.ammoGlow = colorMaterial('ammoGlow', 0x2a2412, 0.7, 0, { emissive: 0xffb44a, emissiveIntensity: 0.7 });

  report(94, '生成粒子贴图');
  particles.smoke = canvasTexture(makeSmokeCanvas(128), { srgb: true });
  particles.dust = canvasTexture(makeDustCanvas(128), { srgb: true });
  particles.flash = canvasTexture(makeFlashCanvas(128), { srgb: true });
  particles.bulletHole = canvasTexture(makeBulletHoleCanvas(128), { srgb: true });
  particles.blood = canvasTexture(makeBloodCanvas(128), { srgb: true });

  report(100, '资源就绪');
  lib = { materials: mats, particles };
  return lib;
}

function makeChainlinkCanvas(size) {
  const c = makeCanvas(size);
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, size, size);
  ctx.strokeStyle = 'rgba(196,196,188,0.95)';
  ctx.lineWidth = 2.2;
  const step = size / 16;
  for (let i = -16; i < 32; i++) {
    ctx.beginPath();
    ctx.moveTo(i * step, 0);
    ctx.lineTo(i * step + size, size);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(i * step, size);
    ctx.lineTo(i * step + size, 0);
    ctx.stroke();
  }
  return c;
}

function makeScorchCanvas(size) {
  const c = makeCanvas(size);
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  g.addColorStop(0, 'rgba(10,8,6,0.85)');
  g.addColorStop(0.5, 'rgba(20,15,11,0.45)');
  g.addColorStop(1, 'rgba(20,15,11,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  return c;
}

export function getTextureLibrary() {
  return lib;
}
