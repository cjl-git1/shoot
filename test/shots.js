// 视觉迭代用截图脚本：高质量加载每关，传送到若干观察点截图。
// 用法：node test/shots.js [level]
import { chromium } from 'playwright-core';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'test', 'artifacts');
fs.mkdirSync(OUT, { recursive: true });
const PORT = 8092;
const LEVEL = Number(process.argv[2] || 0);

const VANTAGES = {
  1: [
    { name: 'spawn', pos: [0, 48], yaw: 0, pitch: 0 },
    { name: 'gate', pos: [0, 26], yaw: 0, pitch: 0 },
    { name: 'ads', pos: [0, 26], yaw: 0, pitch: 0, ads: true },
    { name: 'court', pos: [0, 4], yaw: 0.4, pitch: 0 },
    { name: 'radio', pos: [-2, -2], yaw: 0.9, pitch: 0.05 },
  ],
  2: [
    { name: 'spawn', pos: [-40, 46], yaw: 0, pitch: 0 },
    { name: 'aisle', pos: [-4, 18], yaw: 0, pitch: 0 },
    { name: 'fuel', pos: [18, 30], yaw: -0.4, pitch: 0 },
  ],
  3: [
    { name: 'spawn', pos: [0, 12], yaw: 0, pitch: 0 },
    { name: 'ring', pos: [0, 2], yaw: 0.5, pitch: 0 },
  ],
  4: [
    { name: 'spawn', pos: [-46, 48], yaw: 0, pitch: 0 },
    { name: 'yard', pos: [0, 12], yaw: 0, pitch: 0 },
    { name: 'helipad', pos: [0, -32], yaw: 0, pitch: 0 },
  ],
};

function findChrome() {
  const list = [process.env.CHROME_PATH, 'C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Microsoft/Edge/Application/msedge.exe'].filter(Boolean);
  for (const c of list) if (fs.existsSync(c)) return c;
  throw new Error('未找到 Chrome');
}

async function waitServer(url) {
  const start = Date.now();
  while (Date.now() - start < 20000) {
    try { const r = await fetch(url); if (r.ok) return; } catch {}
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error('server timeout');
}

const server = spawn(process.execPath, [path.join(ROOT, 'tools', 'server.js')], {
  env: { ...process.env, PORT: String(PORT) }, stdio: 'ignore',
});
let browser;
try {
  await waitServer(`http://127.0.0.1:${PORT}/`);
  browser = await chromium.launch({
    executablePath: findChrome(), headless: true,
    args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader', '--ignore-gpu-blocklist', '--disable-dev-shm-usage', '--no-sandbox'],
  });
  const levels = LEVEL ? [LEVEL] : [1, 2, 3, 4];
  for (const lv of levels) {
    const page = await browser.newPage({ viewport: { width: 1600, height: 900 }, deviceScaleFactor: 1 });
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(`http://127.0.0.1:${PORT}/?test=1&autostart=1&level=${lv}&quality=high`, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => window.__game?.ready === true, null, { timeout: 120000 });
    await page.waitForTimeout(1500);
    await page.evaluate(() => window.__game.setGod(true));
    for (const v of VANTAGES[lv] || []) {
      await page.evaluate(({ x, z, yaw, pitch }) => {
        window.__game.teleport(x, z);
        window.__game.setLook(yaw, pitch);
      }, { x: v.pos[0], z: v.pos[1], yaw: v.yaw, pitch: v.pitch });
      if (v.ads) {
        await page.mouse.move(800, 450);
        await page.mouse.down({ button: 'right' });
      }
      await page.waitForTimeout(900);
      const file = path.join(OUT, `shot-l${lv}-${v.name}.png`);
      await page.screenshot({ path: file });
      if (v.ads) await page.mouse.up({ button: 'right' });
      console.log('截图:', file);
    }
    if (errors.length) console.log('页面错误:', errors);
    await page.close();
  }
} catch (e) {
  console.error('截图失败:', e);
} finally {
  await browser?.close();
  server.kill();
}
