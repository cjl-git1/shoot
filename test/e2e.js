// 无头浏览器端到端冒烟：启动服务器 → 系统 Chrome（SwiftShader）→ 加载 → 射击/换弹/目标流程/截图。
// 用法：node test/e2e.js [level=1..4]
import { chromium } from 'playwright-core';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ARTIFACTS = path.join(ROOT, 'test', 'artifacts');
fs.mkdirSync(ARTIFACTS, { recursive: true });

const PORT = 8091;
const LEVEL = Math.max(1, Math.min(4, Number(process.argv[2] || 1)));

function findChrome() {
  const candidates = [
    process.env.CHROME_PATH,
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
    'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
  ].filter(Boolean);
  for (const c of candidates) if (fs.existsSync(c)) return c;
  throw new Error('未找到 Chrome/Edge，可设置 CHROME_PATH 环境变量');
}

async function waitServer(url, timeout = 20000) {
  const start = Date.now();
  while (Date.now() - start < timeout) {
    try {
      const r = await fetch(url);
      if (r.ok) return;
    } catch {}
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error('本地服务器启动超时');
}

const server = spawn(process.execPath, [path.join(ROOT, 'tools', 'server.js')], {
  env: { ...process.env, PORT: String(PORT) },
  stdio: 'ignore',
});

let browser;
const errors = [];
const log = (...a) => console.log(...a);

async function snap(page) {
  return page.evaluate(() => window.__game.snapshot());
}

async function waitFor(page, fn, timeout = 15000, interval = 300) {
  const start = Date.now();
  while (Date.now() - start < timeout) {
    const val = await page.evaluate(fn);
    if (val) return val;
    await page.waitForTimeout(interval);
  }
  return false;
}

try {
  await waitServer(`http://127.0.0.1:${PORT}/`);
  browser = await chromium.launch({
    executablePath: findChrome(),
    headless: true,
    args: [
      '--enable-unsafe-swiftshader',
      '--use-angle=swiftshader',
      '--ignore-gpu-blocklist',
      '--disable-dev-shm-usage',
      '--disable-background-timer-throttling',
      '--no-sandbox',
    ],
  });
  const page = await browser.newPage({ viewport: { width: 1600, height: 900 }, deviceScaleFactor: 1 });
  page.on('pageerror', (e) => errors.push('PAGEERROR: ' + e.message + '\n' + (e.stack || '')));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push('CONSOLE: ' + m.text());
  });

  await page.goto(`http://127.0.0.1:${PORT}/?test=1&autostart=1&level=${LEVEL}&quality=high`, {
    waitUntil: 'domcontentloaded',
  });
  await page.waitForFunction(() => window.__game?.ready === true, null, { timeout: 120000 });
  await page.waitForTimeout(1600);
  await page.evaluate(() => window.__game.setGod(true));

  const info = await page.evaluate(() => ({
    info: window.__game.info(),
    webgl2: !!document.createElement('canvas').getContext('webgl2'),
  }));
  log('renderer info:', JSON.stringify(info));

  const initial = await snap(page);
  log('初始:', JSON.stringify(initial));
  if (!initial || initial.state !== 'playing') errors.push('未进入游戏');

  const shotPath = path.join(ARTIFACTS, `level-${LEVEL}-high.png`);
  await page.screenshot({ path: shotPath });
  log('截图:', shotPath);

  // 低画质做交互测试，软件渲染下提高帧率
  await page.evaluate(() => { window.__game.setQuality('low'); window.__game.setTimeScale(3); });
  await page.waitForTimeout(500);

  // ---- 射击 ----
  await page.evaluate(() => {
    window.__game.teleport(0, 12);
    window.__game.setLook(0, -0.02);
  });
  await page.mouse.down();
  await page.waitForTimeout(1500);
  await page.mouse.up();
  await page.waitForTimeout(300);
  const afterShoot = await snap(page);
  log('射击后:', JSON.stringify({
    ammo: afterShoot.ammo, shots: afterShoot.shots, hits: afterShoot.hits,
    enemiesAlive: afterShoot.enemiesAlive, health: afterShoot.player.health,
  }));
  if (afterShoot.shots <= 0 || afterShoot.ammo >= initial.ammo) errors.push('射击未生效');

  // ---- 换弹 ----
  await page.keyboard.press('r');
  const reloaded = await waitFor(page, () => {
    const s = window.__game.snapshot();
    return s.reloading === false && s.ammo === 30 ? s : false;
  }, 20000, 400);
  if (!reloaded) errors.push('换弹未完成');
  else log('换弹完成: 弹匣', reloaded.ammo, '备弹', reloaded.reserve);

  // ---- 命中判定：冻结 AI，生成定点敌人并射击 ----
  if (LEVEL === 1) {
    await page.evaluate(() => {
      window.__game.setAiEnabled(false);
      window.__game.spawnEnemy('rifleman', 0, 20);
      window.__game.teleport(0, 30);
      window.__game.setLook(0, -0.04);
    });
    await page.waitForTimeout(400);
    await page.mouse.down();
    await page.waitForTimeout(1500);
    await page.mouse.up();
    await page.waitForTimeout(300);
    const hitTest = await snap(page);
    log('命中测试:', JSON.stringify({ hits: hitTest.hits, killed: hitTest.killed, enemiesAlive: hitTest.enemiesAlive }));
    if (hitTest.hits <= 0 && hitTest.killed <= 0) errors.push('定点射击未命中敌人');
    await page.evaluate(() => window.__game.setAiEnabled(true));
  }

  // ---- 关卡目标 ----
  if (LEVEL === 1) {
    await page.evaluate(() => window.__game.killAllEnemies());
    await waitFor(page, () => window.__game.snapshot().stage >= 1, 8000);
    log('清场后:', JSON.stringify(await snap(page)));

    // 走到电台旁，按住 E
    await page.evaluate(() => {
      window.__game.teleport(-6, -7.2);
      window.__game.setLook(0, 0);
    });
    await page.waitForTimeout(400);
    await page.keyboard.down('e');
    const advanced = await waitFor(page, () => window.__game.snapshot().stage >= 2, 20000, 500);
    await page.keyboard.up('e');
    if (!advanced) errors.push('电台交互未推进目标');
    log('电台交互后:', JSON.stringify(await snap(page)));

    // 抵达撤离点
    await page.evaluate(() => window.__game.teleport(0, -43));
    const done = await waitFor(page, () => {
      const s = window.__game.snapshot();
      return (s.state === 'complete' || s.state === 'victory') ? s : false;
    }, 20000, 500);
    if (!done) errors.push('关卡未完成');
    else log('关卡完成:', JSON.stringify(done));
  } else if (LEVEL === 2) {
    // 真实摧毁两座弹药库 → 取情报 → 清场 → 撤离
    await page.evaluate(() => { window.__game.teleport(-18, 3); window.__game.setLook(0, 0); });
    await page.waitForTimeout(400);
    await page.keyboard.press('e');
    const s1 = await waitFor(page, () => {
      const s = window.__game.snapshot();
      return s.stage >= 1 ? s : false;
    }, 12000, 400);
    if (!s1) errors.push('一号弹药库交互失败');
    else log('一号弹药库:', JSON.stringify({ stage: s1.stage, enemiesAlive: s1.enemiesAlive }));

    await page.evaluate(() => { window.__game.teleport(20, 5); window.__game.setLook(0, 0); });
    await page.waitForTimeout(400);
    await page.keyboard.press('e');
    const s2 = await waitFor(page, () => {
      const s = window.__game.snapshot();
      return s.stage >= 2 ? s : false;
    }, 12000, 400);
    if (!s2) errors.push('二号弹药库交互失败');
    else log('二号弹药库:', JSON.stringify({ stage: s2.stage, enemiesAlive: s2.enemiesAlive }));

    await page.evaluate(() => { window.__game.teleport(0, -29); window.__game.setLook(0, 0); });
    await page.waitForTimeout(400);
    await page.keyboard.down('e');
    const s3 = await waitFor(page, () => {
      const s = window.__game.snapshot();
      return s.stage >= 3 ? s : false;
    }, 30000, 500);
    await page.keyboard.up('e');
    if (!s3) errors.push('情报终端交互失败');
    else log('情报:', JSON.stringify({ stage: s3.stage }));

    await page.evaluate(() => window.__game.killAllEnemies());
    await waitFor(page, () => window.__game.snapshot().stage >= 4, 12000);
    await page.evaluate(() => window.__game.teleport(0, -50));
    const done = await waitFor(page, () => {
      const s = window.__game.snapshot();
      return (s.state === 'complete' || s.state === 'victory') ? s : false;
    }, 20000, 500);
    if (!done) errors.push('关卡未完成');
    else log('关卡完成:', JSON.stringify(done));
  } else if (LEVEL === 3) {
    // 验证防守波次能正常刷新
    await page.evaluate(() => { window.__game.teleport(0, 6); window.__game.setLook(0, 0); });
    const wave = await waitFor(page, () => {
      const s = window.__game.snapshot();
      return s.enemiesAlive > 0 ? s : false;
    }, 40000, 500);
    if (!wave) errors.push('第一波敌人未刷新');
    else log('第一波刷新:', JSON.stringify({ enemiesAlive: wave.enemiesAlive, objective: wave.objective }));

    await page.evaluate(() => window.__game.killAllEnemies());
    await page.evaluate(() => window.__game.completeObjective());
    await waitFor(page, () => window.__game.snapshot().stage >= 1, 12000);
    await page.evaluate(() => window.__game.teleport(0, -38));
    const done = await waitFor(page, () => {
      const s = window.__game.snapshot();
      return (s.state === 'complete' || s.state === 'victory') ? s : false;
    }, 20000, 500);
    if (!done) errors.push('关卡未完成');
    else log('关卡完成:', JSON.stringify(done));
  } else {
    // 第 4 关：调试推进所有目标，验证直升机撤离与胜利结算
    let guard = 0;
    let s = await snap(page);
    while (s.state === 'playing' && s.stage < 3 && guard++ < 14) {
      await page.evaluate(() => window.__game.killAllEnemies());
      await page.evaluate(() => window.__game.completeObjective());
      await page.waitForTimeout(500);
      s = await snap(page);
      log('推进目标:', JSON.stringify({ stage: s.stage, objective: s.objective, state: s.state }));
    }
    const done = await waitFor(page, () => {
      const x = window.__game.snapshot();
      return (x.state === 'complete' || x.state === 'victory') ? x : false;
    }, 30000, 500);
    if (!done) errors.push('关卡未完成');
    else log('关卡完成:', JSON.stringify(done));
  }

  // 结算截图 + 存档检查
  await page.waitForTimeout(600);
  const saveInfo = await page.evaluate(() => localStorage.getItem('dust-outpost-save-v1'));
  log('存档:', saveInfo);
  if (!saveInfo) errors.push('未写入进度存档');
  await page.screenshot({ path: path.join(ARTIFACTS, `level-${LEVEL}-end.png`) });

  if (errors.length) {
    console.error('页面错误:');
    for (const e of errors) console.error(' ', e);
    process.exitCode = 1;
  } else {
    log('E2E 通过 · 无错误');
  }
} catch (e) {
  console.error('E2E 失败:', e);
  if (errors.length) {
    console.error('页面错误:');
    for (const err of errors) console.error(' ', err);
  }
  process.exitCode = 1;
} finally {
  await browser?.close();
  server.kill();
}
