// 世界与场景：天空、光照、环境反射、地面、远景，以及程序化道具库与关卡装配。
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { getTextureLibrary } from './textures.js';
import { PROP_CATALOG } from '../data/props.js';
import { CONFIG } from '../config.js';

const TAU = Math.PI * 2;

/* =====================================================================
   天空
   ===================================================================== */

function makeRoadTexture() {
  const w = 256, h = 512;
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const ctx = c.getContext('2d');
  const img = ctx.createImageData(w, h);
  const d = img.data;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const u = x / w, v = y / h;
      const n = fbmRoad(u * 6, v * 13, 7, 4, 51);
      const edge = Math.min(1, Math.min(u, 1 - u) / 0.16);
      const alpha = Math.pow(Math.max(0, edge), 1.3) * 255;
      let base = 120 + (n - 0.5) * 46;
      // 车辙
      const rut1 = Math.exp(-Math.pow((u - 0.32) * 16, 2));
      const rut2 = Math.exp(-Math.pow((u - 0.68) * 16, 2));
      base -= (rut1 + rut2) * 26;
      // 碎石
      const speck = hashRoad(x, y, 9) > 0.985 ? 26 : 0;
      const i = (y * w + x) * 4;
      d[i] = base + 10 + speck;
      d[i + 1] = base + 5 + speck;
      d[i + 2] = base - 10 + speck;
      d[i + 3] = alpha;
    }
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1, 30);
  tex.anisotropy = 4;
  return tex;
}

function hashRoad(x, y, seed) {
  let h = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(seed, 1442695041);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967295;
}

function fbmRoad(u, v, period, octaves, seed) {
  let sum = 0, amp = 0.5, norm = 0, p = period;
  for (let i = 0; i < octaves; i++) {
    sum += amp * glide(u * p, v * p, p, seed + i * 31);
    norm += amp; amp *= 0.5; p *= 2;
  }
  return sum / norm;
}

function glide(x, y, period, seed) {
  const x0 = Math.floor(x), y0 = Math.floor(y);
  const fx = x - x0, fy = y - y0;
  const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
  const xa = ((x0 % period) + period) % period, ya = ((y0 % period) + period) % period;
  const xb = (xa + 1) % period, yb = (ya + 1) % period;
  const a = hashRoad(xa, ya, seed), b = hashRoad(xb, ya, seed);
  const c2 = hashRoad(xa, yb, seed), d2 = hashRoad(xb, yb, seed);
  return (a + (b - a) * sx) * (1 - sy) + (c2 + (d2 - c2) * sx) * sy;
}

const SkyShader = {
  uniforms: {
    uTop: { value: new THREE.Color() },
    uHorizon: { value: new THREE.Color() },
    uSunColor: { value: new THREE.Color() },
    uSunDir: { value: new THREE.Vector3(0, 0.2, -1) },
    uTime: { value: 0 },
    uStorm: { value: 0 },
    uNight: { value: 0 },
    uCloud: { value: 0.12 },
  },
  vertexShader: /* glsl */`
    varying vec3 vDir;
    void main() {
      vDir = position;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */`
    uniform vec3 uTop;
    uniform vec3 uHorizon;
    uniform vec3 uSunColor;
    uniform vec3 uSunDir;
    uniform float uTime;
    uniform float uStorm;
    uniform float uNight;
    uniform float uCloud;
    varying vec3 vDir;

    float hash21(vec2 p) {
      p = fract(p * vec2(123.34, 456.21));
      p += dot(p, p + 45.32);
      return fract(p.x * p.y);
    }

    void main() {
      vec3 dir = normalize(vDir);
      float up = clamp(dir.y, 0.0, 1.0);
      vec3 col = mix(uHorizon, uTop, pow(up, 0.78));

      // 地平线雾霾带
      float band = exp(-abs(dir.y) * 9.0);
      col = mix(col, uHorizon * 1.04, band * 0.32);

      // 太阳 / 月亮
      vec3 sd = normalize(uSunDir);
      float cosA = max(dot(dir, sd), 0.0);
      col += uSunColor * (pow(cosA, 3000.0) * 3.2 + pow(cosA, 180.0) * 0.15 + pow(cosA, 12.0) * 0.03) * (1.0 - uNight * 0.72);

      // 高层薄云（非沙暴时）
      if (uCloud > 0.01) {
        float cl = sin(dir.y * 22.0 + sin(dir.x * 2.3 + dir.z * 1.7) * 2.5 + uTime * 0.008);
        cl = smoothstep(0.25, 0.95, cl * 0.5 + 0.5);
        float bandMask = smoothstep(0.02, 0.22, dir.y) * (1.0 - smoothstep(0.55, 0.95, dir.y));
        col = mix(col, mix(uSunColor, uHorizon, 0.55), cl * bandMask * uCloud);
      }

      // 夜晚星星
      if (uNight > 0.01) {
        vec2 sp = dir.xz / max(dir.y + 0.35, 0.1);
        float star = step(0.9975, hash21(floor(sp * 220.0)));
        col += vec3(0.9, 0.95, 1.0) * star * smoothstep(0.03, 0.3, dir.y) * uNight * 0.55;
      }

      // 沙暴云层
      if (uStorm > 0.01) {
        vec2 p = dir.xz / max(dir.y + 0.2, 0.09);
        float cloud =
          sin(p.x * 0.55 + uTime * 0.06) * 0.35 +
          sin(p.y * 0.85 - uTime * 0.045) * 0.35 +
          sin((p.x + p.y) * 0.3 + uTime * 0.02) * 0.3 + 0.5;
        cloud = smoothstep(0.35, 0.95, cloud);
        col = mix(col, uHorizon * 1.02, cloud * uStorm * 0.75);
      }

      // 抖动，缓解渐变色带
      col += (hash21(gl_FragCoord.xy) - 0.5) / 255.0;
      gl_FragColor = vec4(col, 1.0);
    }
  `,
};

export class Environment {
  constructor(scene, renderer, theme) {
    const lib = getTextureLibrary();
    this.scene = scene;
    this.theme = theme;
    this.sunDir = new THREE.Vector3().fromArray(theme.sunDir || [0.5, 0.22, -0.8]).normalize();

    // 注意：three 的颜色管理会自动把十六进制颜色从 sRGB 转到线性空间，不要再手动转换一次。
    const lin = (hex) => new THREE.Color(hex);
    this.skyColors = {
      top: lin(theme.skyTop),
      horizon: lin(theme.skyHorizon),
      sun: lin(theme.sunColor || '#ffd9a0'),
    };

    // 天空穹顶
    const skyGeo = new THREE.SphereGeometry(520, 32, 20);
    const skyMat = new THREE.ShaderMaterial({
      uniforms: THREE.UniformsUtils.clone(SkyShader.uniforms),
      vertexShader: SkyShader.vertexShader,
      fragmentShader: SkyShader.fragmentShader,
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
    });
    skyMat.uniforms.uTop.value.copy(this.skyColors.top);
    skyMat.uniforms.uHorizon.value.copy(this.skyColors.horizon);
    skyMat.uniforms.uSunColor.value.copy(this.skyColors.sun);
    skyMat.uniforms.uSunDir.value.copy(this.sunDir);
    skyMat.uniforms.uStorm.value = theme.storm || 0;
    skyMat.uniforms.uCloud.value = theme.cloud ?? 0.12;
    skyMat.uniforms.uNight.value = theme.night || 0;

    this.sky = new THREE.Mesh(skyGeo, skyMat);
    this.sky.renderOrder = -1000;
    this.sky.frustumCulled = false;
    scene.add(this.sky);
    this.skyMat = skyMat;
    this.skyGeo = skyGeo;

    // 雾
    const fogColor = lin(theme.fogColor || theme.skyHorizon);
    scene.fog = new THREE.FogExp2(fogColor, theme.fogDensity ?? 0.008);

    // 阳光
    const sun = new THREE.DirectionalLight(lin(theme.sunColor || '#ffd9a0'), theme.sunIntensity ?? 2.6);
    sun.castShadow = true;
    const extent = CONFIG.render.shadows.extent;
    sun.shadow.camera.left = -extent;
    sun.shadow.camera.right = extent;
    sun.shadow.camera.top = extent;
    sun.shadow.camera.bottom = -extent;
    sun.shadow.camera.near = 1;
    sun.shadow.camera.far = 260;
    sun.shadow.bias = CONFIG.render.shadows.bias;
    sun.shadow.normalBias = CONFIG.render.shadows.normalBias;
    sun.shadow.mapSize.set(CONFIG.render.shadows.mapSize, CONFIG.render.shadows.mapSize);
    scene.add(sun);
    scene.add(sun.target);
    this.sun = sun;
    this.sunOffset = this.sunDir.clone().multiplyScalar(110);

    // 半球补光
    this.hemi = new THREE.HemisphereLight(
      lin(theme.hemiSky || '#8092b8'),
      lin(theme.hemiGround || '#6b5138'),
      theme.hemiIntensity ?? 0.45,
    );
    scene.add(this.hemi);

    // 冷色轮廓光：从太阳反方向补一点边缘，分离剪影
    this.rim = new THREE.DirectionalLight(lin('#9fc0ff'), theme.rimIntensity ?? 0.55);
    this.rim.position.set(-this.sunDir.x * 60, 45, -this.sunDir.z * 60);
    this.rim.castShadow = false;
    scene.add(this.rim);

    // 夜晚环境项：给一点底光
    if (theme.night) {
      this.ambient = new THREE.AmbientLight(lin('#33405c'), theme.ambientIntensity ?? 0.35);
      scene.add(this.ambient);
    }

    // 环境反射（PMREM）：用同一个天空 + 地面色生成
    this._buildEnvironment(renderer, lin(theme.groundEnvColor || theme.skyHorizon));

    // 地面：近处平整（保证玩法碰撞），远处隆起沙丘
    const groundMat = lib.materials.sandGround;
    groundMat.vertexColors = true;
    groundMat.needsUpdate = true;
    const groundGeo = new THREE.PlaneGeometry(520, 520, 96, 96);
    groundGeo.rotateX(-Math.PI / 2);
    const gp = groundGeo.attributes.position;
    const gc = new Float32Array(gp.count * 3);
    for (let i = 0; i < gp.count; i++) {
      const x = gp.getX(i), z = gp.getZ(i);
      const d = Math.hypot(x, z);
      const mask = smoothstep(82, 200, d);
      const h = mask * (
        Math.sin(x * 0.045 + z * 0.02) * 3.2 +
        Math.cos(z * 0.037 - x * 0.011) * 2.6 +
        Math.sin((x + z) * 0.09) * 1.1 + 1.6
      );
      gp.setY(i, h);
      const v = 0.8 + 0.22 * (Math.sin(x * 0.07) * 0.5 + Math.cos(z * 0.06) * 0.5 + 1) * 0.5;
      gc[i * 3] = v * 1.02;
      gc[i * 3 + 1] = v * 0.98;
      gc[i * 3 + 2] = v * 0.9;
    }
    groundGeo.setAttribute('color', new THREE.BufferAttribute(gc, 3));
    groundGeo.computeVertexNormals();
    this.ground = new THREE.Mesh(groundGeo, groundMat);
    this.ground.receiveShadow = true;
    this.ground.position.y = 0;
    scene.add(this.ground);

    // 道路（贯穿场地的土路）
    if (theme.road !== false) {
      const roadMat = new THREE.MeshStandardMaterial({
        map: makeRoadTexture(),
        color: 0xe6dcc8,
        roughness: 0.97,
        metalness: 0,
        transparent: true,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
      });
      const road = new THREE.Mesh(new THREE.PlaneGeometry(9, 220), roadMat);
      road.rotation.x = -Math.PI / 2;
      road.position.set(theme.roadX || 0, 0.025, 0);
      road.receiveShadow = true;
      scene.add(road);
      this.road = road;
    }

    // 远景山脊
    this.mesas = this._buildMesas(lib.materials.rock);

    // 太阳阴影相机跟随玩家
    this._shadowTarget = new THREE.Vector3(0, 0, 0);
    this._updateSun(0, 0);
  }

  _buildEnvironment(renderer, groundColor) {
    const pmrem = new THREE.PMREMGenerator(renderer);
    const envScene = new THREE.Scene();
    const envSky = new THREE.Mesh(this.skyGeo, this.skyMat);
    envScene.add(envSky);
    const ground = new THREE.Mesh(
      new THREE.CircleGeometry(400, 24),
      new THREE.MeshBasicMaterial({ color: groundColor }),
    );
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = -3;
    envScene.add(ground);
    const rt = pmrem.fromScene(envScene, 0, 0.1, 1200);
    this.scene.environment = rt.texture;
    this.scene.environmentIntensity = this.theme.envIntensity ?? 0.32;
    ground.geometry.dispose();
    ground.material.dispose();
    pmrem.dispose();
    this.envRT = rt;
  }

  _buildMesas(mat) {
    const group = new THREE.Group();
    const rnd = mulberry(1337);
    const geoms = [];
    for (let i = 0; i < 18; i++) {
      const a = (i / 18) * TAU + rnd() * 0.25;
      const r = 200 + rnd() * 120;
      const w = 26 + rnd() * 60;
      const h = 8 + rnd() * 26;
      // 平顶山（butte）与少量尖峰混合
      const g = rnd() > 0.35
        ? new THREE.CylinderGeometry(w * 0.28, w * 0.5, h, 5 + Math.floor(rnd() * 4))
        : new THREE.ConeGeometry(w * 0.5, h, 5 + Math.floor(rnd() * 3));
      const m = new THREE.Matrix4().compose(
        new THREE.Vector3(Math.cos(a) * r, h / 2 - 2, Math.sin(a) * r),
        new THREE.Quaternion().setFromEuler(new THREE.Euler(0, rnd() * TAU, 0)),
        new THREE.Vector3(1, 1, 0.6 + rnd() * 0.7),
      );
      g.applyMatrix4(m);
      geoms.push(g.toNonIndexed());
    }
    const merged = mergeGeometries(geoms, false);
    geoms.forEach((g) => g.dispose());
    const mesh = new THREE.Mesh(merged, new THREE.MeshStandardMaterial({
      color: 0x5f4f3e,
      roughness: 1,
      metalness: 0,
    }));
    mesh.receiveShadow = false;
    mesh.castShadow = false;
    group.add(mesh);
    this.scene.add(group);
    return group;
  }

  setQuality(q, name) {
    this.sun.castShadow = q.shadows;
    if (this.sun.shadow.mapSize.width !== q.shadow) {
      this.sun.shadow.mapSize.set(q.shadow, q.shadow);
      if (this.sun.shadow.map) {
        this.sun.shadow.map.dispose();
        this.sun.shadow.map = null;
      }
      this.sun.shadow.needsUpdate = true;
    }
  }

  _updateSun(px, pz) {
    // 量化阴影跟随，减少阴影边缘抖动
    const sx = Math.round(px / 2) * 2;
    const sz = Math.round(pz / 2) * 2;
    this.sun.position.set(sx + this.sunOffset.x, this.sunOffset.y, sz + this.sunOffset.z);
    this.sun.target.position.set(sx, 0, sz);
    this.sun.target.updateMatrixWorld();
  }

  update(dt, playerPos, time) {
    if (playerPos) this._updateSun(playerPos.x, playerPos.z);
    this.sky.position.set(playerPos ? playerPos.x : 0, 0, playerPos ? playerPos.z : 0);
    this.skyMat.uniforms.uTime.value = time;
    if (this.theme.storm) {
      this.skyMat.uniforms.uStorm.value =
        this.theme.storm * (0.8 + 0.2 * Math.sin(time * 0.35));
    }
  }

  dispose() {
    this.scene.remove(this.sky);
    this.skyGeo.dispose();
    this.skyMat.dispose();
    this.scene.remove(this.sun);
    this.scene.remove(this.sun.target);
    this.scene.remove(this.hemi);
    this.scene.remove(this.rim);
    if (this.ambient) this.scene.remove(this.ambient);
    this.scene.remove(this.ground);
    this.ground.geometry.dispose();
    if (this.road) {
      this.scene.remove(this.road);
      this.road.geometry.dispose();
      this.road.material.map?.dispose();
      this.road.material.normalMap?.dispose();
      this.road.material.dispose();
    }
    this.scene.remove(this.mesas);
    this.mesas.traverse((o) => {
      if (o.isMesh) { o.geometry.dispose(); o.material.dispose(); }
    });
    this.scene.environment = null;
    this.envRT?.dispose();
  }
}

function mulberry(a) {
  return function () {
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/* =====================================================================
   静态几何批处理
   ===================================================================== */

class Batcher {
  constructor() {
    this.groups = new Map();
  }

  add(geometry, material, matrix) {
    let g = geometry.index ? geometry.toNonIndexed() : geometry;
    if (matrix) g.applyMatrix4(matrix);
    if (!this.groups.has(material)) this.groups.set(material, []);
    this.groups.get(material).push(g);
    if (g !== geometry) geometry.dispose();
  }

  finalize(parent) {
    const meshes = [];
    for (const [material, geoms] of this.groups) {
      if (!geoms.length) continue;
      const merged = mergeGeometries(geoms, false);
      geoms.forEach((g) => g.dispose());
      if (!merged) continue;
      merged.computeBoundingSphere();
      const mesh = new THREE.Mesh(merged, material);
      mesh.castShadow = !material.transparent && material.name !== 'chainlink';
      mesh.receiveShadow = true;
      mesh.matrixAutoUpdate = false;
      parent.add(mesh);
      meshes.push(mesh);
    }
    this.groups.clear();
    return meshes;
  }
}

function m4(x = 0, y = 0, z = 0, ry = 0, rx = 0, rz = 0) {
  return new THREE.Matrix4().compose(
    new THREE.Vector3(x, y, z),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)),
    new THREE.Vector3(1, 1, 1),
  );
}

function scaleUV(geom, su, sv = su) {
  const uv = geom.attributes.uv;
  if (!uv) return;
  for (let i = 0; i < uv.count; i++) {
    uv.setXY(i, uv.getX(i) * su, uv.getY(i) * sv);
  }
}

/* ---------- 道具构建辅助 ---------- */

function part(b, base, mat, geometry, x, y, z, ry = 0, rx = 0, rz = 0) {
  b.add(geometry, mat, base.clone().multiply(m4(x, y, z, ry, rx, rz)));
}

function box(b, base, mat, w, h, d, x, y, z, ry = 0, uv = 1) {
  const g = new THREE.BoxGeometry(w, h, d);
  if (uv !== 1) scaleUV(g, uv);
  part(b, base, mat, g, x, y, z, ry);
}

function cyl(b, base, mat, rt, rb, h, seg, x, y, z, ry = 0, rx = 0, rz = 0) {
  part(b, base, mat, new THREE.CylinderGeometry(rt, rb, h, seg), x, y, z, ry, rx, rz);
}

function rbox(b, base, mat, w, h, d, r, x, y, z, ry = 0, rx = 0, rz = 0) {
  part(b, base, mat, new RoundedBoxGeometry(w, h, d, 2, r), x, y, z, ry, rx, rz);
}

/* ---------- 地面贴花材质 ---------- */

let _decalMats = null;
function makeCanvasTex(size, draw) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const ctx = c.getContext('2d');
  draw(ctx, size);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}
function decalMaterials() {
  if (_decalMats) return _decalMats;
  const oil = makeCanvasTex(256, (ctx, s) => {
    const rnd = mulberry(991);
    ctx.clearRect(0, 0, s, s);
    for (let i = 0; i < 26; i++) {
      const x = s / 2 + (rnd() - 0.5) * s * 0.42;
      const y = s / 2 + (rnd() - 0.5) * s * 0.42;
      const r = 10 + rnd() * 45;
      const g = ctx.createRadialGradient(x, y, 1, x, y, r);
      g.addColorStop(0, 'rgba(18,16,12,0.55)');
      g.addColorStop(1, 'rgba(18,16,12,0)');
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill();
    }
  });
  const track = makeCanvasTex(256, (ctx, s) => {
    ctx.clearRect(0, 0, s, s);
    const band = (y) => {
      const g = ctx.createLinearGradient(0, y - 16, 0, y + 16);
      g.addColorStop(0, 'rgba(60,48,34,0)');
      g.addColorStop(0.35, 'rgba(54,43,30,0.42)');
      g.addColorStop(0.65, 'rgba(54,43,30,0.42)');
      g.addColorStop(1, 'rgba(60,48,34,0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, y - 16, s, 32);
    };
    band(s * 0.3); band(s * 0.7);
  });
  _decalMats = {
    oil: new THREE.MeshBasicMaterial({ map: oil, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3, opacity: 0.85 }),
    track: new THREE.MeshBasicMaterial({ map: track, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, opacity: 0.7 }),
  };
  return _decalMats;
}

/* ---------- 各类道具 ---------- */

const builders = {
  container(b, base, spec, lib) {
    const mat = spec.variant === 'blue' ? lib.materials.containerBlue
      : spec.variant === 'rust' ? lib.materials.containerRust
        : lib.materials.containerOlive;
    const [w, h, d] = spec.type === 'containerSmall' ? [3, 2.6, 2.44] : [6, 2.6, 2.44];
    box(b, base, mat, w, h, d, 0, h / 2, 0);
    const steel = lib.materials.darkSteel;
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        box(b, base, steel, 0.17, h, 0.17, sx * (w / 2 - 0.085), h / 2, sz * (d / 2 - 0.085));
      }
    }
    for (const sy of [0.08, h - 0.08]) {
      for (const sz of [-1, 1]) {
        box(b, base, steel, w, 0.16, 0.12, 0, sy, sz * (d / 2 - 0.06));
      }
    }
    // 门端锁杆
    for (let i = 0; i < 4; i++) {
      box(b, base, steel, 0.07, h * 0.82, 0.07, w / 2 + 0.035, h / 2, -d / 2 + 0.35 + i * 0.5);
    }
    // 底部阴影板
    box(b, base, lib.materials.darkSteel, w * 0.94, 0.06, d * 0.96, 0, 0.03, 0);
  },

  hesco(b, base, spec, lib) {
    const mat = lib.materials.burlap;
    rbox(b, base, mat, 1.2, 1.5, 1.2, 0.05, 0, 0.75, 0);
    box(b, base, lib.materials.steel, 1.26, 0.06, 1.26, 0, 1.5, 0);
  },

  sandbag(b, base, spec, lib) {
    // 一块沙袋墙 = 4 层 × 5 袋 × 2 排，错缝堆叠 + 轻微随机，避免“砖墙感”
    const mat = lib.materials.burlap;
    const bw = 0.42, bh = 0.26, bd = 0.34;
    const jitter = (r, c, k) => {
      const v = Math.sin(r * 12.9898 + c * 78.233 + k * 37.719) * 43758.5453;
      return v - Math.floor(v);
    };
    for (let r = 0; r < 4; r++) {
      const off = (r % 2) ? bw * 0.25 : -bw * 0.25;
      for (let c = 0; c < 5; c++) {
        for (let k = 0; k < 2; k++) {
          const z = k ? 0.19 : -0.19;
          const f1 = jitter(r, c, k), f2 = jitter(c, r, k + 9);
          const x = (c - 2) * bw + off + (f1 - 0.5) * 0.05;
          rbox(
            b, base, mat,
            bw * (0.93 + f1 * 0.12), bh * (0.9 + f2 * 0.16), bd,
            0.06, x, 0.13 + r * bh + (f2 - 0.5) * 0.02, z + (f1 - 0.5) * 0.03,
            (f2 - 0.5) * 0.1, (f1 - 0.5) * 0.06, (f2 - 0.5) * 0.06,
          );
        }
      }
    }
  },

  jersey(b, base, spec, lib) {
    box(b, base, lib.materials.concrete, 2.0, 0.4, 0.64, 0, 0.2, 0);
    box(b, base, lib.materials.concrete, 2.0, 0.55, 0.36, 0, 0.72, 0);
  },

  jerseyRow(b, base, spec, lib) {
    for (let i = 0; i < 4; i++) {
      box(b, base, lib.materials.concrete, 2.0, 0.4, 0.64, -3 + i * 2, 0.2, 0);
      box(b, base, lib.materials.concrete, 2.0, 0.55, 0.36, -3 + i * 2, 0.72, 0);
    }
  },

  twall(b, base, spec, lib) {
    box(b, base, lib.materials.concrete, 5, 2.8, 0.6, 0, 1.4, 0);
    box(b, base, lib.materials.concrete, 5.1, 0.25, 0.7, 0, 2.95, 0);
  },

  crate(b, base, spec, lib) {
    box(b, base, lib.materials.wood, 1.1, 0.85, 1.1, 0, 0.425, 0);
    const s = lib.materials.darkSteel;
    box(b, base, s, 1.12, 0.06, 0.1, 0, 0.62, 0.55);
    box(b, base, s, 1.12, 0.06, 0.1, 0, 0.62, -0.55);
    box(b, base, s, 0.1, 0.06, 1.12, 0.55, 0.62, 0);
    box(b, base, s, 0.1, 0.06, 1.12, -0.55, 0.62, 0);
  },

  ammoCrate(b, base, spec, lib) {
    box(b, base, lib.materials.wood, 0.9, 0.55, 0.6, 0, 0.275, 0);
    box(b, base, lib.materials.darkSteel, 0.94, 0.05, 0.64, 0, 0.55, 0);
  },

  barrel(b, base, spec, lib) {
    const mat = spec.variant === 'blue' ? lib.materials.containerBlue : lib.materials.containerRust;
    cyl(b, base, mat, 0.32, 0.32, 0.95, 12, 0, 0.475, 0);
    cyl(b, base, lib.materials.darkSteel, 0.33, 0.33, 0.05, 12, 0, 0.05, 0);
    cyl(b, base, lib.materials.darkSteel, 0.33, 0.33, 0.05, 12, 0, 0.9, 0);
  },

  fuelTank(b, base, spec, lib) {
    cyl(b, base, lib.materials.steel, 1.1, 1.1, 2.2, 16, 0, 1.3, 0, 0, 0, Math.PI / 2);
    box(b, base, lib.materials.darkSteel, 2.0, 0.25, 1.6, 0, 0.13, 0);
    box(b, base, lib.materials.steel, 0.2, 0.5, 1.4, -0.9, 0.7, 0);
    box(b, base, lib.materials.steel, 0.2, 0.5, 1.4, 0.9, 0.7, 0);
  },

  tower(b, base, spec, lib) {
    const legMat = lib.materials.darkSteel;
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      box(b, base, legMat, 0.18, 5.6, 0.18, sx * 1.5, 2.8, sz * 1.5);
    }
    // 斜撑
    box(b, base, legMat, 0.12, 7.6, 0.12, -1.5, 2.8, -1.5, 0, Math.PI / 4);
    box(b, base, legMat, 0.12, 7.6, 0.12, 1.5, 2.8, 1.5, 0, -Math.PI / 4);
    // 平台
    box(b, base, lib.materials.wood, 3.8, 0.22, 3.8, 0, 5.7, 0);
    for (const sx of [-1, 1]) {
      box(b, base, lib.materials.wood, 0.08, 1.0, 3.8, sx * 1.9, 6.25, 0);
      box(b, base, lib.materials.wood, 3.8, 1.0, 0.08, 0, 6.25, sx * 1.9);
    }
    // 小屋
    box(b, base, lib.materials.wood, 2.7, 1.9, 2.6, 0, 6.75, 0);
    box(b, base, lib.materials.darkSteel, 3.1, 0.12, 3.0, 0, 7.75, 0);
    box(b, base, lib.materials.darkSteel, 3.0, 0.05, 2.9, 0, 5.82, 0);
    // 梯子
    for (let i = 0; i < 10; i++) {
      box(b, base, legMat, 0.9, 0.05, 0.08, 0, 0.55 + i * 0.55, 1.75);
    }
  },

  tent(b, base, spec, lib) {
    const mat = lib.materials.tent;
    // A 形屋顶两片
    box(b, base, mat, 5.5, 0.08, 2.75, 0, 1.72, -0.9, 0, Math.PI / 4 * 0.72);
    box(b, base, mat, 5.5, 0.08, 2.75, 0, 1.72, 0.9, 0, -Math.PI / 4 * 0.72);
    // 端面
    const shape = new THREE.Shape();
    shape.moveTo(-2.05, 0);
    shape.lineTo(2.05, 0);
    shape.lineTo(0, 2.55);
    shape.closePath();
    const g1 = new THREE.ExtrudeGeometry(shape, { depth: 0.05, bevelEnabled: false });
    part(b, base, mat, g1, 2.75, 0, 0, Math.PI / 2);
    const g2 = g1.clone();
    part(b, base, mat, g2, -2.75, 0, 0, Math.PI / 2);
    // 地布与支撑
    box(b, base, lib.materials.darkSteel, 5.4, 0.03, 4.0, 0, 0.02, 0);
    for (const sx of [-2.6, 2.6]) {
      box(b, base, lib.materials.wood, 0.08, 0.3, 0.08, sx, 0.15, -1.8);
      box(b, base, lib.materials.wood, 0.08, 0.3, 0.08, sx, 0.15, 1.8);
    }
  },

  building(b, base, spec, lib) {
    const [w, h, d] = [9, 3.4, 7];
    box(b, base, lib.materials.concrete, w, h, d, 0, h / 2, 0);
    box(b, base, lib.materials.concrete, w + 0.5, 0.3, d + 0.5, 0, h + 0.1, 0);
    // 门窗
    const dark = lib.materials.darkSteel;
    box(b, base, dark, 1.7, 2.4, 0.15, 0, 1.2, d / 2 + 0.03);
    for (const x of [-2.6, 2.6]) {
      box(b, base, dark, 1.5, 1.0, 0.1, x, 2.1, d / 2 + 0.02);
    }
    for (const z of [-1.8, 1.8]) {
      box(b, base, dark, 0.1, 1.0, 1.5, w / 2 + 0.02, 2.1, z);
    }
    // 屋顶设备
    box(b, base, lib.materials.steel, 1.2, 0.8, 1.0, -2.4, 3.9, 1.2);
    box(b, base, lib.materials.steel, 0.9, 0.5, 0.9, 2.8, 3.8, -1.4);
  },

  wall(b, base, spec, lib) {
    box(b, base, lib.materials.concrete, 4, 2.6, 0.4, 0, 1.3, 0);
    box(b, base, lib.materials.concrete, 4.1, 0.16, 0.5, 0, 2.68, 0);
  },

  adobeWall(b, base, spec, lib) {
    box(b, base, lib.materials.concrete, 6, 2.2, 0.6, 0, 1.1, 0, 0, 2);
    box(b, base, lib.materials.concrete, 6.2, 0.2, 0.7, 0, 2.3, 0);
  },

  fence(b, base, spec, lib) {
    const len = 10;
    for (let i = 0; i <= 4; i++) {
      box(b, base, lib.materials.darkSteel, 0.1, 1.95, 0.1, -len / 2 + i * (len / 4), 0.975, 0);
    }
    box(b, base, lib.materials.darkSteel, len, 0.06, 0.06, 0, 1.9, 0);
    box(b, base, lib.materials.darkSteel, len, 0.06, 0.06, 0, 0.08, 0);
    const g = new THREE.PlaneGeometry(len, 1.8);
    scaleUV(g, 8, 1.5);
    part(b, base, lib.materials.chainlink, g, 0, 0.95, 0);
  },

  mast(b, base, spec, lib) {
    cyl(b, base, lib.materials.steel, 0.1, 0.16, 12, 8, 0, 6, 0);
    for (let i = 0; i < 4; i++) {
      box(b, base, lib.materials.steel, 1.6, 0.07, 0.07, 0, 3 + i * 2.2, 0);
      box(b, base, lib.materials.steel, 0.07, 0.07, 1.6, 0, 3 + i * 2.2, 0);
    }
    box(b, base, lib.materials.steel, 2.6, 0.08, 0.08, 0, 9.4, 0);
    box(b, base, lib.materials.emissiveRed, 0.16, 0.16, 0.16, 0, 12.1, 0);
  },

  floodlight(b, base, spec, lib) {
    cyl(b, base, lib.materials.darkSteel, 0.12, 0.16, 7, 8, 0, 3.5, 0);
    box(b, base, lib.materials.darkSteel, 0.7, 0.45, 0.35, 0.28, 7, 0);
    box(b, base, lib.materials.emissiveWarm, 0.55, 0.3, 0.06, 0.5, 6.95, 0);
  },

  wreck(b, base, spec, lib) {
    const mat = lib.materials.containerRust;
    box(b, base, mat, 4.2, 0.75, 1.9, 0, 0.75, 0);
    box(b, base, mat, 1.8, 0.6, 1.8, 0.4, 1.35, 0);
    for (const sx of [-1.4, 1.4]) {
      for (const sz of [-1, 1]) {
        cyl(b, base, lib.materials.darkSteel, 0.36, 0.36, 0.25, 12, sx, 0.36, sz * 0.95, 0, Math.PI / 2, 0);
      }
    }
  },

  rock(b, base, spec, lib) {
    const rnd = mulberry((spec.pos[0] * 17 + spec.pos[1] * 31) | 0);
    const g = new THREE.DodecahedronGeometry(1, 0);
    g.scale(1.2 + rnd() * 0.9, 0.8 + rnd() * 0.7, 1.0 + rnd() * 0.8);
    part(b, base, lib.materials.rock, g, 0, 0.55, 0, rnd() * TAU);
  },

  tireStack(b, base, spec, lib) {
    for (let i = 0; i < 3; i++) {
      const g = new THREE.TorusGeometry(0.42, 0.2, 6, 14);
      part(b, base, lib.materials.darkSteel, g, 0, 0.2 + i * 0.34, 0, 0, Math.PI / 2, 0);
    }
  },

  pallet(b, base, spec, lib) {
    box(b, base, lib.materials.wood, 1.4, 0.08, 1.2, 0, 0.04, 0);
    for (const x of [-0.45, 0, 0.45]) {
      box(b, base, lib.materials.wood, 0.18, 0.12, 1.2, x, 0.02, 0);
    }
  },

  helipad(b, base, spec, lib) {
    const tex = makeHelipadTexture();
    const mat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.9, metalness: 0 });
    const g = new THREE.CircleGeometry(7, 40);
    part(b, base, mat, g, 0, 0.03, 0, 0, -Math.PI / 2, 0);
    // 边灯
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * TAU;
      box(b, base, lib.materials.emissiveGreen, 0.12, 0.1, 0.12, Math.cos(a) * 6.7, 0.06, Math.sin(a) * 6.7);
    }
  },

  oilStain(b, base, spec, lib) {
    const mats = decalMaterials();
    const g = new THREE.PlaneGeometry(3.2, 3.2);
    const rnd = mulberry((spec.pos[0] * 73 + spec.pos[1] * 131) | 0);
    g.rotateZ(rnd() * TAU);
    part(b, base, mats.oil, g, 0, 0.035, 0, 0, -Math.PI / 2, 0);
  },

  tireTrack(b, base, spec, lib) {
    const mats = decalMaterials();
    const g = new THREE.PlaneGeometry(8, 1.6);
    scaleUV(g, 1, 1);
    part(b, base, mats.track, g, 0, 0.032, 0, 0, -Math.PI / 2, 0);
  },

  flag(b, base, spec, lib) {
    // 动态旗帜，实际由 buildFlag 创建
  },

  helicopter(b, base, spec, lib) {
    // 直升机是动态对象，这里只登记占位（实际由 buildHelicopter 创建）
  },

  radioStation(b, base, spec, lib) {
    // 交互物，实际由 buildRadioStation 创建
  },

  ammoCache(b, base, spec, lib) {
    // 交互物
  },
};

function makeHelipadTexture() {
  const size = 512;
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#33322f';
  ctx.fillRect(0, 0, size, size);
  const g = ctx.createRadialGradient(size / 2, size / 2, size * 0.1, size / 2, size / 2, size * 0.5);
  g.addColorStop(0, 'rgba(90,86,78,0.25)');
  g.addColorStop(1, 'rgba(20,19,18,0.4)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  ctx.strokeStyle = '#e8c05a';
  ctx.lineWidth = 18;
  ctx.beginPath();
  ctx.arc(size / 2, size / 2, size * 0.36, 0, TAU);
  ctx.stroke();
  ctx.fillStyle = '#e8c05a';
  ctx.font = 'bold 220px Arial';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('H', size / 2, size / 2 + 10);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/* =====================================================================
   交互物与动态物
   ===================================================================== */

function buildRadioStation(lib) {
  const group = new THREE.Group();
  const concrete = lib.materials.concrete;
  const add = (geom, mat, x, y, z) => {
    const m = new THREE.Mesh(geom, mat);
    m.position.set(x, y, z);
    m.castShadow = true; m.receiveShadow = true;
    group.add(m);
    return m;
  };
  add(new THREE.BoxGeometry(3, 2.4, 2.2), concrete, 0, 1.2, 0);
  add(new THREE.BoxGeometry(3.3, 0.2, 2.5), concrete, 0, 2.5, 0);
  add(new THREE.BoxGeometry(1.2, 2.0, 0.12), lib.materials.darkSteel, 0, 1.0, 1.16);
  add(new THREE.BoxGeometry(0.9, 0.55, 0.08), lib.materials.emissiveGreen, 0, 1.55, 1.19);
  // 天线
  add(new THREE.CylinderGeometry(0.05, 0.07, 5, 8), lib.materials.steel, 1.1, 4.8, 0.6);
  add(new THREE.BoxGeometry(1.4, 0.06, 0.06), lib.materials.steel, 1.1, 6.3, 0.6);
  const beacon = add(new THREE.SphereGeometry(0.12, 8, 6), lib.materials.emissiveRed, 1.1, 7.35, 0.6);
  beacon.castShadow = false;
  return group;
}

function buildAmmoCache(lib) {
  const group = new THREE.Group();
  const add = (geom, mat, x, y, z, ry = 0) => {
    const m = new THREE.Mesh(geom, mat);
    m.position.set(x, y, z); m.rotation.y = ry;
    m.castShadow = true; m.receiveShadow = true;
    group.add(m);
    return m;
  };
  for (let i = 0; i < 3; i++) {
    add(new THREE.BoxGeometry(1.3, 0.7, 1.0), lib.materials.wood, -0.55 + (i % 2) * 1.1, 0.35 + Math.floor(i / 2) * 0.72, 0, (i * 0.3) - 0.3);
  }
  add(new THREE.BoxGeometry(2.0, 0.12, 1.4), lib.materials.emissiveRed, 0, 1.35, 0);
  add(new THREE.BoxGeometry(0.06, 1.2, 0.06), lib.materials.darkSteel, -0.9, 0.6, 0.75);
  add(new THREE.BoxGeometry(0.06, 1.2, 0.06), lib.materials.darkSteel, 0.9, 0.6, 0.75);
  return group;
}

function buildAmmoCratePickup(lib) {
  const group = new THREE.Group();
  const boxMesh = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.5, 0.6), lib.materials.ammoPickup || lib.materials.wood);
  boxMesh.position.y = 0.25; boxMesh.castShadow = true; boxMesh.receiveShadow = true;
  group.add(boxMesh);
  const glow = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.035, 0.62), lib.materials.ammoGlow);
  glow.position.y = 0.52;
  group.add(glow);
  return group;
}

function buildHelicopter(lib) {
  const group = new THREE.Group();
  const olive = lib.materials.containerOlive;
  const dark = lib.materials.darkSteel;
  const add = (geom, mat, x, y, z, ry = 0, rx = 0) => {
    const m = new THREE.Mesh(geom, mat);
    m.position.set(x, y, z); m.rotation.set(rx, ry, 0);
    m.castShadow = true; m.receiveShadow = true;
    group.add(m);
    return m;
  };
  // 机身
  add(new RoundedBoxGeometry(3.2, 2.0, 2.2, 2, 0.35), olive, 0, 2.2, 0);
  // 机头玻璃
  add(new THREE.SphereGeometry(1.0, 12, 8), lib.materials.darkGlass || dark, 1.6, 2.35, 0);
  // 尾梁
  add(new THREE.CylinderGeometry(0.28, 0.5, 6.4, 8), olive, -4.4, 2.5, 0, 0, 0, Math.PI / 2);
  add(new THREE.BoxGeometry(0.25, 1.6, 0.1), olive, -7.6, 2.9, 0);
  // 起落架
  for (const z of [-0.9, 0.9]) {
    add(new THREE.CylinderGeometry(0.07, 0.07, 3.2, 6), dark, -0.3, 0.9, z, 0, 0, Math.PI / 2);
  }
  // 主旋翼
  const rotor = new THREE.Group();
  rotor.position.set(0, 3.35, 0);
  const bladeMat = dark;
  const b1 = new THREE.Mesh(new THREE.BoxGeometry(9.6, 0.06, 0.34), bladeMat);
  const b2 = new THREE.Mesh(new THREE.BoxGeometry(9.6, 0.06, 0.34), bladeMat);
  b2.rotation.y = Math.PI / 2;
  b1.castShadow = b2.castShadow = true;
  rotor.add(b1, b2);
  rotor.add(new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.4, 8), dark));
  group.add(rotor);
  // 尾桨
  const tailRotor = new THREE.Group();
  tailRotor.position.set(-7.6, 3.0, 0.22);
  const t1 = new THREE.Mesh(new THREE.BoxGeometry(0.08, 1.8, 0.16), bladeMat);
  const t2 = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.16, 1.8), bladeMat);
  tailRotor.add(t1, t2);
  group.add(tailRotor);

  return {
    group,
    rotor, tailRotor,
    update(dt, t) {
      rotor.rotation.y += dt * 18;
      tailRotor.rotation.x += dt * 26;
    },
  };
}

function buildFlag(lib) {
  const group = new THREE.Group();
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.09, 7.2, 8), lib.materials.steel);
  pole.position.y = 3.6;
  pole.castShadow = true;
  group.add(pole);
  const cap = new THREE.Mesh(new THREE.SphereGeometry(0.09, 8, 6), lib.materials.steel);
  cap.position.y = 7.25;
  group.add(cap);
  const geom = new THREE.PlaneGeometry(2.2, 1.15, 14, 8);
  geom.translate(1.1, 0, 0);
  const base = geom.attributes.position.array.slice();
  const cloth = new THREE.Mesh(geom, lib.materials.flag);
  cloth.position.set(0.05, 6.35, 0);
  cloth.castShadow = false;
  group.add(cloth);
  return {
    group,
    update(dt, t) {
      const pos = geom.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        const x = base[i * 3];
        const y = base[i * 3 + 1];
        const k = x / 2.2;
        pos.setZ(i, Math.sin(x * 3.2 - t * 5.5 + y * 1.5) * 0.18 * k + Math.sin(t * 2.1 + x) * 0.03 * k);
      }
      pos.needsUpdate = true;
      geom.computeVertexNormals();
    },
  };
}

function buildSmokeColumn(lib, pos, scale = 1) {
  const group = new THREE.Group();
  group.position.set(pos[0], 0, pos[1]);
  const parts = [];
  for (let i = 0; i < 9; i++) {
    const mat = new THREE.SpriteMaterial({
      map: lib.particles.smoke,
      color: 0x4e4a44,
      transparent: true,
      opacity: 0,
      depthWrite: false,
    });
    const sprite = new THREE.Sprite(mat);
    sprite.scale.setScalar(1);
    group.add(sprite);
    parts.push({
      sprite, mat,
      phase: Math.random(),
      speed: 0.09 + Math.random() * 0.05,
      sway: 0.5 + Math.random() * 0.6,
      size: (1.2 + Math.random() * 1.2) * scale,
    });
  }
  return {
    group,
    update(dt, t) {
      for (const p of parts) {
        const u = (t * p.speed + p.phase) % 1;
        const rise = u * 9 * scale;
        const driftX = Math.sin(t * 0.12 + p.phase * 9) * 1.2 * u * scale;
        const driftZ = Math.cos(t * 0.1 + p.phase * 7) * 0.9 * u * scale;
        p.sprite.position.set(driftX, 0.4 + rise, driftZ);
        p.sprite.scale.setScalar(p.size * (1 + u * 2.2));
        p.mat.opacity = Math.sin(u * Math.PI) * 0.2;
        p.mat.rotation += dt * 0.15 * p.sway;
      }
    },
  };
}

function buildExtractionMarker() {
  const group = new THREE.Group();
  const mat = new THREE.MeshBasicMaterial({
    color: 0x3fbf7a,
    transparent: true,
    opacity: 0.08,
    side: THREE.DoubleSide,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const beam = new THREE.Mesh(new THREE.CylinderGeometry(1.2, 2.4, 7, 16, 1, true), mat);
  beam.position.y = 3.5;
  beam.visible = false; // 光柱在夜景中过于抢眼，改用地面光环 + 绿色信号灯
  group.add(beam);
  const ringMat = new THREE.MeshBasicMaterial({ color: 0x55ff99, transparent: true, opacity: 0.32, side: THREE.DoubleSide, depthWrite: false });
  const ring = new THREE.Mesh(new THREE.RingGeometry(2.2, 2.7, 32), ringMat);
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.04;
  group.add(ring);
  return {
    group,
    ring,
    update(dt, t) {
      beam.material.opacity = 0.06 + Math.sin(t * 2.4) * 0.025;
      ring.material.opacity = 0.22 + Math.sin(t * 2.4 + 1) * 0.1;
      ring.scale.setScalar(1 + Math.sin(t * 2.4) * 0.03);
    },
  };
}

function smoothstep(a, b, x) {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

function hashString(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}

function scatterDetails(batcher, level, lib, colliders) {
  const rng = mulberry(hashString(level.id || 'level'));
  const b = level.bounds;
  const roadX = level.theme?.roadX ?? 0;
  const hasRoad = level.theme?.road !== false;

  const free = (x, z, pad) => {
    for (const c of colliders) {
      if (x > c.minX - pad && x < c.maxX + pad && z > c.minZ - pad && z < c.maxZ + pad) return false;
    }
    return true;
  };

  // 灌木
  const bushGeoBase = mergeGeometries([
    new THREE.IcosahedronGeometry(0.42, 0).translate(-0.22, 0, 0),
    new THREE.IcosahedronGeometry(0.34, 0).translate(0.24, 0.05, 0.1),
    new THREE.IcosahedronGeometry(0.3, 0).translate(0.02, 0.16, -0.14),
  ], false);
  for (let i = 0; i < 46; i++) {
    const x = b.minX + 3 + rng() * (b.maxX - b.minX - 6);
    const z = b.minZ + 3 + rng() * (b.maxZ - b.minZ - 6);
    if (hasRoad && Math.abs(x - roadX) < 6 && rng() > 0.15) continue;
    if (!free(x, z, 1.2)) continue;
    const s = 0.5 + rng() * 0.9;
    const g = bushGeoBase.clone();
    g.scale(s, s * (0.6 + rng() * 0.5), s);
    const mat = rng() > 0.75 ? lib.materials.bushDry : lib.materials.bush;
    batcher.add(g, mat, m4(x, 0.05 + rng() * 0.1, z, rng() * TAU));
  }
  bushGeoBase.dispose?.();

  // 碎石
  for (let i = 0; i < 54; i++) {
    const x = b.minX + 2 + rng() * (b.maxX - b.minX - 4);
    const z = b.minZ + 2 + rng() * (b.maxZ - b.minZ - 4);
    if (hasRoad && Math.abs(x - roadX) < 5 && rng() > 0.2) continue;
    if (!free(x, z, 0.4)) continue;
    const s = 0.12 + rng() * 0.34;
    const g = new THREE.DodecahedronGeometry(s, 0);
    g.scale(1 + rng() * 0.6, 0.5 + rng() * 0.4, 1 + rng() * 0.5);
    batcher.add(g, lib.materials.rock, m4(x, s * 0.35, z, rng() * TAU));
  }

  // 散落木板/金属片
  for (let i = 0; i < 26; i++) {
    const x = b.minX + 3 + rng() * (b.maxX - b.minX - 6);
    const z = b.minZ + 3 + rng() * (b.maxZ - b.minZ - 6);
    if (!free(x, z, 0.3)) continue;
    const g = new THREE.BoxGeometry(0.5 + rng() * 0.5, 0.035, 0.1 + rng() * 0.08);
    batcher.add(g, rng() > 0.75 ? lib.materials.containerRust : lib.materials.wood,
      m4(x, 0.03, z, rng() * TAU));
  }
}

function addPowerLines(batcher, root, level, theme, lib) {
  if (theme?.road === false) return;
  const b = level.bounds;
  const x = (theme.roadX || 0) - 9;
  const poles = [];
  for (let z = Math.min(64, b.maxZ - 4); z >= b.minZ + 4; z -= 22) {
    cyl(batcher, m4(x, 0, z), lib.materials.wood, 0.13, 0.18, 8, 7, 0, 4, 0);
    box(batcher, m4(x, 0, z), lib.materials.wood, 2.2, 0.12, 0.12, 0, 7.7, 0);
    box(batcher, m4(x, 0, z), lib.materials.darkSteel, 0.1, 0.2, 0.1, 0, 7.85, -0.85);
    box(batcher, m4(x, 0, z), lib.materials.darkSteel, 0.1, 0.2, 0.1, 0, 7.85, 0.85);
    poles.push({ x, z });
  }
  if (poles.length < 2) return;
  const wireMat = new THREE.LineBasicMaterial({ color: 0x1c1c1c, transparent: true, opacity: 0.65 });
  for (const off of [-0.85, 0.85]) {
    for (let i = 0; i < poles.length - 1; i++) {
      const a = poles[i], c = poles[i + 1];
      const pts = [];
      for (let s = 0; s <= 10; s++) {
        const t = s / 10;
        const sag = Math.sin(t * Math.PI) * 0.55;
        pts.push(new THREE.Vector3(a.x + off, 7.9 - sag, a.z + (c.z - a.z) * t));
      }
      const geo = new THREE.BufferGeometry().setFromPoints(pts);
      const line = new THREE.Line(geo, wireMat);
      root.add(line);
    }
  }
}

/* =====================================================================
   关卡装配
   ===================================================================== */

export function buildLevel(scene, level) {
  const lib = getTextureLibrary();
  const batcher = new Batcher();
  const colliders = [];
  const interactables = [];
  const ammoCrates = [];
  const dynamic = [];
  const lights = [];
  const root = new THREE.Group();
  scene.add(root);

  const theme = level.theme || {};

  for (const spec of level.props || []) {
    const type = spec.type;
    const [w, h, d] = PROP_CATALOG[type]?.size || [1, 1, 1];
    const rotDeg = spec.rot || 0;
    const ry = (rotDeg * Math.PI) / 180;
    // 关卡数据里 pos 是 [x, z]，可选第三位作为离地高度
    const px = spec.pos[0];
    const pz = spec.pos[1];
    const py = spec.pos[2] || 0;
    const base = m4(px, py, pz, ry);
    let newInteractive = null;

    if (type === 'radioStation') {
      const obj = buildRadioStation(lib);
      obj.position.set(px, py, pz);
      obj.rotation.y = ry;
      root.add(obj);
      newInteractive = {
        id: spec.id || 'radio',
        kind: 'radio',
        object: obj,
        position: new THREE.Vector3(px, py + 1.4, pz),
        radius: 3.0,
        used: false,
      };
      interactables.push(newInteractive);
    } else if (type === 'ammoCache') {
      const obj = buildAmmoCache(lib);
      obj.position.set(px, py, pz);
      obj.rotation.y = ry;
      root.add(obj);
      newInteractive = {
        id: spec.id || 'cache',
        kind: 'cache',
        object: obj,
        position: new THREE.Vector3(px, py + 1.0, pz),
        radius: 2.6,
        used: false,
        destroyed: false,
      };
      interactables.push(newInteractive);
    } else if (type === 'flag') {
      const flag = buildFlag(lib);
      flag.group.position.set(px, py, pz);
      flag.group.rotation.y = ry;
      root.add(flag.group);
      dynamic.push(flag);
    } else if (type === 'helicopter') {
      // 由战役最终阶段放置
    } else {
      const build = builders[type];
      if (build) build(batcher, base, spec, lib);
    }

    if (PROP_CATALOG[type]?.collider) {
      const swap = rotDeg % 180 !== 0;
      const hw = (swap ? d : w) / 2;
      const hd = (swap ? w : d) / 2;
      const collider = {
        minX: px - hw, maxX: px + hw,
        minY: py, maxY: py + h,
        minZ: pz - hd, maxZ: pz + hd,
        type,
      };
      colliders.push(collider);
      if (newInteractive) newInteractive.collider = collider;
    }
  }

  // 环境散布物（无碰撞）：灌木、碎石、木板
  scatterDetails(batcher, level, lib, colliders);

  // 路边电线杆与电线
  addPowerLines(batcher, root, level, theme, lib);

  // 弹药补给箱
  for (const c of level.ammoCrates || []) {
    const obj = buildAmmoCratePickup(lib);
    obj.position.set(c.pos[0], 0, c.pos[1]);
    root.add(obj);
    ammoCrates.push({
      object: obj,
      position: new THREE.Vector3(c.pos[0], 0.4, c.pos[1]),
      radius: 2.2,
      cooldown: 0,
    });
  }

  // 烟柱
  for (const sm of level.smoke || []) {
    const col = buildSmokeColumn(lib, sm.pos || sm, sm.scale || 1);
    root.add(col.group);
    dynamic.push(col);
  }

  // 撤离点标记
  let extraction = null;
  if (level.extraction) {
    const marker = buildExtractionMarker();
    marker.group.position.set(level.extraction.pos[0], 0, level.extraction.pos[1]);
    root.add(marker.group);
    dynamic.push(marker);
    extraction = {
      position: new THREE.Vector3(level.extraction.pos[0], 0, level.extraction.pos[1]),
      radius: level.extraction.radius || 4,
      object: marker.group,
      marker,
    };
  }

  // 边界墙（不可见碰撞体）
  const bounds = level.bounds;
  if (bounds) {
    colliders.push(
      { minX: bounds.minX - 2, maxX: bounds.minX, minY: 0, maxY: 12, minZ: bounds.minZ - 2, maxZ: bounds.maxZ + 2, type: 'bound' },
      { minX: bounds.maxX, maxX: bounds.maxX + 2, minY: 0, maxY: 12, minZ: bounds.minZ - 2, maxZ: bounds.maxZ + 2, type: 'bound' },
      { minX: bounds.minX - 2, maxX: bounds.maxX + 2, minY: 0, maxY: 12, minZ: bounds.minZ - 2, maxZ: bounds.minZ, type: 'bound' },
      { minX: bounds.minX - 2, maxX: bounds.maxX + 2, minY: 0, maxY: 12, minZ: bounds.maxZ, maxZ: bounds.maxZ + 2, type: 'bound' },
    );
  }

  const meshes = batcher.finalize(root);

  // 夜景泛光灯：最多 4 盏真实聚光灯 + 柔光锥
  if (theme.night) {
    let count = 0;
    const coneGeo = new THREE.ConeGeometry(4.2, 7.2, 18, 1, true);
    const coneMat = new THREE.MeshBasicMaterial({
      color: 0xbfd4ff, transparent: true, opacity: 0.08,
      depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    });
    const glowMat = new THREE.SpriteMaterial({
      map: getTextureLibrary().particles.flash,
      color: 0xdbe8ff, transparent: true, opacity: 0.55, depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    for (const spec of level.props || []) {
      if (spec.type !== 'floodlight') continue;
      const cone = new THREE.Mesh(coneGeo, coneMat);
      cone.position.set(spec.pos[0] + 0.25, 3.6, spec.pos[1]);
      root.add(cone);
      const glow = new THREE.Sprite(glowMat);
      glow.position.set(spec.pos[0] + 0.45, 7.0, spec.pos[1]);
      glow.scale.set(1.6, 1.6, 1);
      root.add(glow);
      if (count >= 4) continue;
      const l = new THREE.SpotLight(0xbfd4ff, 420, 52, 0.8, 0.6, 1.3);
      l.position.set(spec.pos[0] + 0.4, 7.2, spec.pos[1]);
      l.target.position.set(spec.pos[0] + 6, 0, spec.pos[1] + 2);
      l.castShadow = false;
      scene.add(l);
      scene.add(l.target);
      lights.push(l);
      count++;
    }
  }

  const helicopter = level.helicopter ? buildHelicopter(lib) : null;
  if (helicopter) {
    helicopter.group.visible = false;
    root.add(helicopter.group);
  }

  return {
    colliders,
    interactables,
    ammoCrates,
    extraction,
    helicopter,
    meshes,
    lights,
    update(dt, t) {
      for (const d of dynamic) d.update(dt, t);
      if (helicopter && helicopter.group.visible) helicopter.update(dt, t);
    },
    showHelicopter(pos) {
      if (!helicopter) return;
      helicopter.group.visible = true;
      helicopter.group.position.set(pos.x, 0, pos.z);
    },
    dispose() {
      scene.remove(root);
      root.traverse((o) => {
        if (o.isMesh || o.isLine) {
          o.geometry?.dispose?.();
        }
        if (o.isSprite && o.material) {
          o.material.dispose?.();
        }
      });
      // 共享材质不销毁
      for (const l of lights) {
        scene.remove(l);
        scene.remove(l.target);
      }
    },
  };
}
