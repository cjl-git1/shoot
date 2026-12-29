// 渲染与后处理：ACES 色调映射 + Bloom + 调色 + SMAA + OutputPass。
// OutputPass 是唯一做色调映射/色彩空间转换的地方，避免二次处理。
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { SMAAPass } from 'three/addons/postprocessing/SMAAPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { CONFIG } from '../config.js';

const GradeShader = {
  name: 'GradeShader',
  uniforms: {
    tDiffuse: { value: null },
    vignette: { value: 0.55 },
    grainAmount: { value: 0.022 },
    time: { value: 0 },
    saturation: { value: 1.1 },
    contrast: { value: 1.13 },
  },
  vertexShader: /* glsl */`
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */`
    uniform sampler2D tDiffuse;
    uniform float vignette;
    uniform float grainAmount;
    uniform float time;
    uniform float saturation;
    uniform float contrast;
    varying vec2 vUv;

    void main() {
      vec4 tex = texture2D(tDiffuse, vUv);
      vec3 c = tex.rgb;
      float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
      c = mix(vec3(l), c, saturation);
      c = (c - 0.5) * contrast + 0.5;
      // 轻微冷色提亮阴影
      c += vec3(0.006, 0.008, 0.014);
      float d = distance(vUv, vec2(0.5));
      float vig = smoothstep(0.95, 0.3, d);
      c *= mix(1.0, vig, vignette);
      float n = fract(sin(dot(vUv * (time * 60.0 + 1.0), vec2(12.9898, 78.233))) * 43758.5453);
      c += (n - 0.5) * grainAmount;
      gl_FragColor = vec4(max(c, 0.0), tex.a);
    }
  `,
};

export class RenderSystem {
  constructor(canvas, { testMode = false } = {}) {
    this.canvas = canvas;
    this.testMode = testMode;
    this.quality = 'high';
    this.onQualityChange = null;

    const r = new THREE.WebGLRenderer({
      canvas,
      antialias: false,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: testMode,
      stencil: false,
      alpha: false,
    });
    r.setClearColor(0x0b0c0d, 1);
    r.outputColorSpace = THREE.SRGBColorSpace;
    r.toneMapping = THREE.ACESFilmicToneMapping;
    r.toneMappingExposure = CONFIG.render.exposure;
    r.shadowMap.enabled = true;
    r.shadowMap.type = THREE.PCFSoftShadowMap;
    r.shadowMap.autoUpdate = true;
    r.info.autoReset = true;
    this.renderer = r;

    this.composer = null;
    this.scene = null;
    this.camera = null;
    this.bloomPass = null;
    this.gradePass = null;
    this.smaaPass = null;
    this.outputPass = null;
    this.renderPass = null;
    this.overlay = null;

    this.applyQuality('high', true);
    window.addEventListener('resize', () => this.resize());
    this.resize();
  }

  attach(scene, camera) {
    this.scene = scene;
    this.camera = camera;

    const size = this._size();
    const composer = new EffectComposer(this.renderer);
    composer.setPixelRatio(this.renderer.getPixelRatio());
    composer.setSize(size.w, size.h);

    const renderPass = new RenderPass(scene, camera);
    const bloomPass = new UnrealBloomPass(
      new THREE.Vector2(Math.max(1, Math.floor(size.w / 2)), Math.max(1, Math.floor(size.h / 2))),
      CONFIG.render.bloom.strength,
      CONFIG.render.bloom.radius,
      CONFIG.render.bloom.threshold,
    );
    const gradePass = new ShaderPass(GradeShader);
    const smaaPass = new SMAAPass(size.w, size.h);
    const outputPass = new OutputPass();

    composer.addPass(renderPass);
    composer.addPass(bloomPass);
    composer.addPass(gradePass);
    composer.addPass(smaaPass);
    composer.addPass(outputPass);

    this.composer = composer;
    this.renderPass = renderPass;
    this.bloomPass = bloomPass;
    this.gradePass = gradePass;
    this.smaaPass = smaaPass;
    this.outputPass = outputPass;

    this.applyQuality(this.quality, true);
    this.resize();
  }

  _size() {
    return {
      w: Math.max(1, Math.floor(this.canvas.clientWidth || window.innerWidth)),
      h: Math.max(1, Math.floor(this.canvas.clientHeight || window.innerHeight)),
    };
  }

  resize() {
    const { w, h } = this._size();
    this.camera?.updateProjectionMatrix?.();
    this.renderer.setSize(w, h, false);
    this.composer?.setSize(w, h);
    this.bloomPass?.setSize(w, h);
    this.smaaPass?.setSize(w, h);
  }

  applyQuality(name, force = false) {
    const q = CONFIG.render.quality[name] || CONFIG.render.quality.high;
    if (!force && name === this.quality) return;
    this.quality = name;

    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, q.pixelRatio));
    this.renderer.shadowMap.enabled = q.shadows;
    this.composer?.setPixelRatio(this.renderer.getPixelRatio());

    if (this.bloomPass) this.bloomPass.enabled = q.bloom;
    if (this.gradePass) this.gradePass.enabled = q.grade;
    if (this.smaaPass) this.smaaPass.enabled = q.smaa;
    if (this.renderPass) this.renderPass.enabled = true;
    if (this.outputPass) this.outputPass.enabled = true;

    this.resize();
    this.onQualityChange?.(q, name);
  }

  getQualityConfig() {
    return CONFIG.render.quality[this.quality] || CONFIG.render.quality.high;
  }

  setExposure(v) {
    this.renderer.toneMappingExposure = v;
  }

  update(time) {
    if (this.gradePass) this.gradePass.uniforms.time.value = time;
  }

  render(scene, camera) {
    const q = this.getQualityConfig();
    // 低画质：关闭后处理，直接渲染（由渲染器完成色调映射）
    if (!q.bloom && !q.grade && !q.smaa) {
      this.renderer.render(scene, camera);
    } else if (this.composer) {
      this.composer.render();
    } else {
      this.renderer.render(scene, camera);
    }

    // 独立场景渲染视图模型，避免穿插并独立打光
    if (this.overlay) {
      this.renderer.autoClear = false;
      this.renderer.clearDepth();
      this.renderer.render(this.overlay.scene, this.overlay.camera);
      this.renderer.autoClear = true;
    }
  }

  getInfo() {
    return {
      calls: this.renderer.info.render.calls,
      triangles: this.renderer.info.render.triangles,
      geometries: this.renderer.info.memory.geometries,
      textures: this.renderer.info.memory.textures,
    };
  }
}
