// 菜单流程测试：主菜单 → 简报 → 进入游戏；并截图。
// 用法：node test/menu.js
import { chromium } from 'playwright-core';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'test', 'artifacts');
fs.mkdirSync(OUT, { recursive: true });
const PORT = 8094;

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
const errors = [];
try {
  await waitServer(`http://127.0.0.1:${PORT}/`);
  browser = await chromium.launch({
    executablePath: findChrome(), headless: true,
    args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader', '--ignore-gpu-blocklist', '--disable-dev-shm-usage', '--no-sandbox'],
  });
  const page = await browser.newPage({ viewport: { width: 1600, height: 900 }, deviceScaleFactor: 1 });
  page.on('pageerror', (e) => errors.push('PAGEERROR: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push('CONSOLE: ' + m.text()); });

  await page.goto(`http://127.0.0.1:${PORT}/?quality=high`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__game?.ready === true, null, { timeout: 120000 });
  await page.waitForTimeout(1800);

  const state0 = await page.evaluate(() => window.__game.state());
  console.log('菜单状态:', state0);
  if (state0 !== 'menu') errors.push('启动后未进入主菜单');
  await page.screenshot({ path: path.join(OUT, 'menu.png') });

  await page.click('#btn-start');
  await page.waitForTimeout(700);
  const briefingVisible = await page.evaluate(() => !document.getElementById('screen-briefing').classList.contains('hidden'));
  console.log('简报可见:', briefingVisible);
  if (!briefingVisible) errors.push('简报界面未显示');
  await page.screenshot({ path: path.join(OUT, 'briefing.png') });

  await page.click('#btn-enter');
  await page.waitForTimeout(1600);
  const state1 = await page.evaluate(() => ({
    state: window.__game.state(),
    snap: window.__game.snapshot(),
  }));
  console.log('进入任务:', JSON.stringify({ state: state1.state, enemies: state1.snap.enemiesAlive, ammo: state1.snap.ammo }));
  if (state1.state !== 'playing') errors.push('未能进入游戏');
  await page.screenshot({ path: path.join(OUT, 'game-start.png') });

  if (errors.length) {
    console.error('错误:');
    for (const e of errors) console.error(' ', e);
    process.exitCode = 1;
  } else {
    console.log('菜单流程通过 ✓');
  }
} catch (e) {
  console.error('菜单测试失败:', e);
  if (errors.length) for (const err of errors) console.error(' ', err);
  process.exitCode = 1;
} finally {
  await browser?.close();
  server.kill();
}
