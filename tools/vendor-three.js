// 把 three.js 构建与所需 addons 复制到 vendor/three/，使游戏可离线运行、可直接部署 GitHub Pages。
// 注意：r187 起 build/three.module.js 会 import './three.core.js'，两个文件都必须复制。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const THREE_SRC = path.join(ROOT, 'node_modules', 'three');
const OUT = path.join(ROOT, 'vendor', 'three');

const BUILD_FILES = ['three.module.js', 'three.core.js'];

const ADDON_FILES = [
  'postprocessing/EffectComposer.js',
  'postprocessing/RenderPass.js',
  'postprocessing/ShaderPass.js',
  'postprocessing/Pass.js',
  'postprocessing/MaskPass.js',
  'postprocessing/UnrealBloomPass.js',
  'postprocessing/SMAAPass.js',
  'postprocessing/OutputPass.js',
  'shaders/CopyShader.js',
  'shaders/LuminosityHighPassShader.js',
  'shaders/SMAAShader.js',
  'shaders/OutputShader.js',
  'utils/BufferGeometryUtils.js',
  'geometries/RoundedBoxGeometry.js',
];

function copy(src, dest) {
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.copyFileSync(src, dest);
}

if (!fs.existsSync(THREE_SRC)) {
  console.error('未找到 node_modules/three，请先运行 npm install');
  process.exit(1);
}

for (const f of BUILD_FILES) {
  copy(path.join(THREE_SRC, 'build', f), path.join(OUT, f));
}

for (const f of ADDON_FILES) {
  copy(path.join(THREE_SRC, 'examples', 'jsm', f), path.join(OUT, 'addons', f));
}

console.log(`three.js 已复制到 vendor/three/（${BUILD_FILES.length + ADDON_FILES.length} 个文件）`);
