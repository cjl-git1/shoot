// 纯 Node 关卡数据校验：边界、出生点、碰撞体、导航连通性、敌人数量与目标一致性。
// 用法：npm run validate
import { LEVELS, totalEnemyCount } from '../src/data/levels.js';
import { PROP_CATALOG } from '../src/data/props.js';
import { CollisionWorld, NavGrid } from '../src/core/collision.js';

let failures = 0;
const fail = (lv, msg) => { failures++; console.error(`  ✗ [${lv}] ${msg}`); };
const ok = (msg) => console.log(`  ✓ ${msg}`);

function buildColliders(level) {
  const colliders = [];
  for (const spec of level.props || []) {
    const type = spec.type;
    const cat = PROP_CATALOG[type];
    if (!cat || !cat.collider) continue;
    const [w, h, d] = cat.size;
    const rot = ((spec.rot || 0) % 360 + 360) % 360;
    if (rot % 90 !== 0) throw new Error(`道具旋转必须为 90° 的倍数: ${type}`);
    const swap = rot === 90 || rot === 270;
    const hw = (swap ? d : w) / 2;
    const hd = (swap ? w : d) / 2;
    const px = spec.pos[0];
    const pz = spec.pos[1];
    const py = spec.pos[2] || 0;
    colliders.push({
      minX: px - hw, maxX: px + hw,
      minY: py, maxY: py + h,
      minZ: pz - hd, maxZ: pz + hd,
      type,
    });
  }
  const b = level.bounds;
  colliders.push(
    { minX: b.minX - 2, maxX: b.minX, minY: 0, maxY: 12, minZ: b.minZ - 2, maxZ: b.maxZ + 2, type: 'bound' },
    { minX: b.maxX, maxX: b.maxX + 2, minY: 0, maxY: 12, minZ: b.minZ - 2, maxZ: b.maxZ + 2, type: 'bound' },
    { minX: b.minX - 2, maxX: b.maxX + 2, minY: 0, maxY: 12, minZ: b.minZ - 2, maxZ: b.minZ, type: 'bound' },
    { minX: b.minX - 2, maxX: b.maxX + 2, minY: 0, maxY: 12, minZ: b.maxZ, maxZ: b.maxZ + 2, type: 'bound' },
  );
  return colliders;
}

function insideAnyCollider(x, z, colliders, pad = 0) {
  for (const c of colliders) {
    if (c.type === 'bound') continue;
    if (x > c.minX - pad && x < c.maxX + pad && z > c.minZ - pad && z < c.maxZ + pad) return c;
  }
  return null;
}

console.log('沙暴前哨 · 关卡数据校验\n');

LEVELS.forEach((level, idx) => {
  console.log(`第 ${idx + 1} 关：${level.name}（${level.id}）`);
  const b = level.bounds;
  if (!b) { fail(level.id, '缺少 bounds'); return; }

  const colliders = buildColliders(level);
  const world = new CollisionWorld(colliders, b);
  const nav = new NavGrid(b, colliders, { cellSize: 1.0, agentRadius: 0.45 });

  // 道具范围
  for (const spec of level.props || []) {
    const x = spec.pos[0], z = spec.pos[1];
    if (!PROP_CATALOG[spec.type]) fail(level.id, `未知道具类型 ${spec.type}`);
    if (x < b.minX || x > b.maxX || z < b.minZ || z > b.maxZ) {
      fail(level.id, `道具 ${spec.type} 超出边界 (${x}, ${z})`);
    }
  }

  // 出生点
  const [sx, sz] = level.spawn.pos;
  if (sx < b.minX || sx > b.maxX || sz < b.minZ || sz > b.maxZ) fail(level.id, '玩家出生点在边界外');
  if (insideAnyCollider(sx, sz, colliders, 0.4)) fail(level.id, '玩家出生点卡在碰撞体内');
  if (!nav.isWalkable(sx, sz)) fail(level.id, '玩家出生点不在可行走区域');
  nav.reachableFrom(sx, sz);

  // 敌人出生点
  const allEnemies = [
    ...(level.enemies || []),
    ...(level.waves || []).flatMap((w) => w.enemies),
    ...(level.reinforcements || []).flatMap((r) => r.enemies),
  ];
  let enemyProblems = 0;
  for (const e of allEnemies) {
    if (!PROP_CATALOG[e.type] && !['rifleman', 'scout', 'heavy', 'commander'].includes(e.type)) {
      fail(level.id, `未知敌人类型 ${e.type}`);
    }
    const [x, z] = e.pos;
    if (x < b.minX || x > b.maxX || z < b.minZ || z > b.maxZ) {
      fail(level.id, `敌人出生点越界 (${x}, ${z})`);
      enemyProblems++;
      continue;
    }
    if (insideAnyCollider(x, z, colliders, 0.45)) {
      fail(level.id, `敌人出生点 ${e.type} 卡在碰撞体内 (${x}, ${z})`);
      enemyProblems++;
      continue;
    }
    if (!nav.isWalkable(x, z)) {
      fail(level.id, `敌人出生点 ${e.type} 不可行走 (${x}, ${z})`);
      enemyProblems++;
      continue;
    }
    if (!nav.isReachable(sx, sz, x, z)) {
      fail(level.id, `敌人出生点 ${e.type} 从玩家出生点不可达 (${x}, ${z})`);
      enemyProblems++;
    }
  }
  if (!enemyProblems) ok(`敌人出生点可用（${allEnemies.length} 名）`);

  // 巡逻点
  for (const e of allEnemies) {
    for (const p of e.patrol || []) {
      const [x, z] = p;
      if (!nav.isWalkable(x, z)) fail(level.id, `巡逻点不可行走 (${x}, ${z})`);
    }
  }

  // 交互物
  for (const spec of level.props || []) {
    if (!['radioStation', 'ammoCache', 'flag'].includes(spec.type)) continue;
    if (spec.type === 'flag') continue;
    const [x, z] = spec.pos;
    const near = nav.nearestWalkable(x, z, 10);
    if (!near) {
      fail(level.id, `交互物 ${spec.id || spec.type} 附近没有可行走点`);
    } else if (!nav.isReachable(sx, sz, near.x, near.z)) {
      fail(level.id, `交互物 ${spec.id || spec.type} 从出生点不可达`);
    }
  }

  // 目标引用
  for (const o of level.objectives || []) {
    if (o.type === 'interact') {
      const found = (level.props || []).some((p) => p.id === o.id && (p.type === 'radioStation' || p.type === 'ammoCache'));
      if (!found) fail(level.id, `目标引用了不存在的交互物 ${o.id}`);
    }
    if (o.type === 'reach') {
      const [x, z] = o.pos;
      if (!nav.isWalkable(x, z)) fail(level.id, `撤离点不可行走 (${x}, ${z})`);
      if (!nav.isReachable(sx, sz, x, z)) fail(level.id, '撤离点从出生点不可达');
    }
    if (o.type === 'defend' && !(level.waves || []).length) fail(level.id, '防守目标缺少波次数据');
  }

  // 弹药箱
  for (const c of level.ammoCrates || []) {
    const [x, z] = c.pos;
    if (!nav.isWalkable(x, z)) fail(level.id, `弹药箱不可行走 (${x}, ${z})`);
    else if (!nav.isReachable(sx, sz, x, z)) fail(level.id, `弹药箱从出生点不可达 (${x}, ${z})`);
  }

  // 数量一致性
  const total = totalEnemyCount(level);
  const elim = (level.objectives || []).find((o) => o.type === 'eliminate');
  if (elim && elim.count !== total) {
    fail(level.id, `清剿目标 ${elim.count} 与总敌人数 ${total} 不一致`);
  }
  if (level.waves) {
    const waveTotal = level.waves.reduce((n, w) => n + w.enemies.length, 0);
    const defend = (level.objectives || []).find((o) => o.type === 'defend');
    if (defend && defend.waves !== level.waves.length) fail(level.id, '防守目标波次数与数据不一致');
    ok(`波次共 ${level.waves.length} 波 / ${waveTotal} 名敌人`);
  }

  // 电脑碰撞体不重叠（允许堆叠，只检查同层水平重叠）
  let overlaps = 0;
  for (let i = 0; i < colliders.length; i++) {
    const a = colliders[i];
    if (a.type === 'bound') continue;
    for (let j = i + 1; j < colliders.length; j++) {
      const c = colliders[j];
      if (c.type === 'bound') continue;
      const yOverlap = a.minY < c.maxY - 0.01 && c.minY < a.maxY - 0.01;
      const xOverlap = a.minX < c.maxX - 0.01 && c.minX < a.maxX - 0.01;
      const zOverlap = a.minZ < c.maxZ - 0.01 && c.minZ < a.maxZ - 0.01;
      if (yOverlap && xOverlap && zOverlap) {
        // 堆叠的集装箱允许（一个在另一个顶上）
        if (a.minY >= c.maxY - 0.02 || c.minY >= a.maxY - 0.02) continue;
        overlaps++;
        if (overlaps <= 4) {
          console.warn(`  ! 碰撞体重叠：${a.type} (${a.minX.toFixed(1)},${a.minZ.toFixed(1)}) 与 ${c.type} (${c.minX.toFixed(1)},${c.minZ.toFixed(1)})`);
        }
      }
    }
  }
  if (overlaps) fail(level.id, `发现 ${overlaps} 处碰撞体重叠`);
  else ok('碰撞体无重叠');

  ok(`校验完成：碰撞体 ${colliders.length} 个，可行走格 ${nav.blocked.length - nav.blocked.reduce((a, v) => a + v, 0)} / ${nav.blocked.length}`);
  console.log('');
});

if (failures) {
  console.error(`校验失败：${failures} 个问题\n`);
  process.exitCode = 1;
} else {
  console.log('全部关卡校验通过 ✓\n');
}
