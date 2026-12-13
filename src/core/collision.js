// 纯 JS 碰撞与导航（零 three 依赖，Node 测试可直接复用）。
// 设计：AABB 静态碰撞体 + 均匀网格宽相；玩家用轴分离 AABB 扫掠 + 台阶；导航网格 + A*。

const EPS = 1e-4;

export class CollisionWorld {
  constructor(colliders, bounds, { cellSize = 4 } = {}) {
    this.colliders = colliders;
    this.bounds = bounds || { minX: -200, maxX: 200, minZ: -200, maxZ: 200 };
    this.cellSize = cellSize;
    this.grid = new Map();
    this._buildGrid();
  }

  _key(ix, iz) { return ix + ',' + iz; }

  _buildGrid() {
    for (let i = 0; i < this.colliders.length; i++) {
      const c = this.colliders[i];
      const x0 = Math.floor(c.minX / this.cellSize);
      const x1 = Math.floor(c.maxX / this.cellSize);
      const z0 = Math.floor(c.minZ / this.cellSize);
      const z1 = Math.floor(c.maxZ / this.cellSize);
      for (let ix = x0; ix <= x1; ix++) {
        for (let iz = z0; iz <= z1; iz++) {
          const k = this._key(ix, iz);
          let arr = this.grid.get(k);
          if (!arr) { arr = []; this.grid.set(k, arr); }
          arr.push(i);
        }
      }
    }
  }

  query(minX, minZ, maxX, maxZ) {
    const out = new Set();
    const x0 = Math.floor(minX / this.cellSize);
    const x1 = Math.floor(maxX / this.cellSize);
    const z0 = Math.floor(minZ / this.cellSize);
    const z1 = Math.floor(maxZ / this.cellSize);
    for (let ix = x0; ix <= x1; ix++) {
      for (let iz = z0; iz <= z1; iz++) {
        const arr = this.grid.get(this._key(ix, iz));
        if (arr) for (const i of arr) out.add(i);
      }
    }
    const res = [];
    for (const i of out) res.push(this.colliders[i]);
    return res;
  }

  // 射线 vs 所有碰撞体（AABB slab），返回最近命中
  raycast(ox, oy, oz, dx, dy, dz, maxDist, ignoreTypes) {
    let bestT = maxDist;
    let bestHit = null;
    const list = this.colliders;
    for (let i = 0; i < list.length; i++) {
      const c = list[i];
      if (ignoreTypes && ignoreTypes.has(c.type)) continue;
      const hit = rayAABB(ox, oy, oz, dx, dy, dz, c, bestT);
      if (hit && hit.t < bestT) {
        bestT = hit.t;
        bestHit = { t: hit.t, normal: hit.normal, collider: c };
      }
    }
    return bestHit;
  }

  // 地形/道具顶面高度（用于支撑与落地）
  supportHeight(x, z, radius, maxY) {
    let support = 0;
    const list = this.query(x - radius, z - radius, x + radius, z + radius);
    for (const c of list) {
      if (c.maxY > maxY) continue;
      if (x + radius > c.minX && x - radius < c.maxX && z + radius > c.minZ && z - radius < c.maxZ) {
        if (c.maxY > support) support = c.maxY;
      }
    }
    return support;
  }

  // 玩家扫掠移动：delta 为位移；返回新位置与状态
  movePlayer(pos, delta, radius, height, { stepHeight = 0.42, grounded = false } = {}) {
    const p = { x: pos.x, y: pos.y, z: pos.z };
    let onGround = false;
    let hitCeiling = false;
    let stepped = false;

    const verticalOverlap = (c, y) => c.maxY > y + 0.03 && c.minY < y + height - 0.03;
    const horizOverlap = (x, z, c) =>
      x + radius > c.minX && x - radius < c.maxX &&
      z + radius > c.minZ && z - radius < c.maxZ;

    // X 轴
    let nx = p.x + delta.x;
    for (let iter = 0; iter < 3 && Math.abs(nx - p.x) > EPS; iter++) {
      let blocked = null;
      for (const c of this.query(nx - radius, p.z - radius, nx + radius, p.z + radius)) {
        if (!verticalOverlap(c, p.y)) continue;
        if (!horizOverlap(nx, p.z, c)) continue;
        // 低矮障碍可踏上
        const rise = c.maxY - p.y;
        if (grounded && rise > -0.02 && rise <= stepHeight + 0.02 && this._headroom(nx, p.z, radius, c.maxY, height)) {
          p.y = c.maxY;
          stepped = true;
          continue;
        }
        if (c.maxY <= p.y + 0.03) continue;
        blocked = c;
        break;
      }
      if (!blocked) break;
      nx = delta.x > 0 ? blocked.minX - radius - EPS : blocked.maxX + radius + EPS;
      if (Math.abs(nx - p.x) > Math.abs(delta.x)) nx = p.x;
    }
    p.x = nx;

    // Z 轴
    let nz = p.z + delta.z;
    for (let iter = 0; iter < 3 && Math.abs(nz - p.z) > EPS; iter++) {
      let blocked = null;
      for (const c of this.query(p.x - radius, nz - radius, p.x + radius, nz + radius)) {
        if (!verticalOverlap(c, p.y)) continue;
        if (!horizOverlap(p.x, nz, c)) continue;
        const rise = c.maxY - p.y;
        if (grounded && rise > -0.02 && rise <= stepHeight + 0.02 && this._headroom(p.x, nz, radius, c.maxY, height)) {
          p.y = c.maxY;
          stepped = true;
          continue;
        }
        if (c.maxY <= p.y + 0.03) continue;
        blocked = c;
        break;
      }
      if (!blocked) break;
      nz = delta.z > 0 ? blocked.minZ - radius - EPS : blocked.maxZ + radius + EPS;
      if (Math.abs(nz - p.z) > Math.abs(delta.z)) nz = p.z;
    }
    p.z = nz;

    // Y 轴
    if (delta.y <= 0) {
      const support = this.supportHeight(p.x, p.z, radius, p.y + 0.31);
      const newY = p.y + delta.y;
      if (newY <= support + 0.001) {
        p.y = support;
        onGround = true;
      } else if (grounded && p.y - support < 0.22) {
        // 下台阶/小坡的吸附
        p.y = support;
        onGround = true;
      } else {
        p.y = newY;
      }
    } else {
      let ceilingY = p.y + height + delta.y;
      for (const c of this.query(p.x - radius, p.z - radius, p.x + radius, p.z + radius)) {
        if (!horizOverlap(p.x, p.z, c)) continue;
        if (c.minY >= p.y + height - 0.05 && c.minY < ceilingY) {
          ceilingY = c.minY;
          hitCeiling = true;
        }
      }
      p.y = ceilingY - height;
    }

    if (p.y < -8) { p.y = 0; onGround = true; }

    return { x: p.x, y: p.y, z: p.z, grounded: onGround, ceiling: hitCeiling, stepped };
  }

  _headroom(x, z, radius, floorY, height) {
    for (const c of this.query(x - radius, z - radius, x + radius, z + radius)) {
      if (x + radius > c.minX && x - radius < c.maxX && z + radius > c.minZ && z - radius < c.maxZ) {
        if (c.minY < floorY + height - 0.05 && c.maxY > floorY + 0.05) return false;
      }
    }
    return true;
  }

  // 两点之间是否被遮挡（用于 AI 视线）
  lineOfSight(ax, ay, az, bx, by, bz, ignoreTypes) {
    const dx = bx - ax, dy = by - ay, dz = bz - az;
    const dist = Math.sqrt(dx * dx + dy * dy + dz * dz);
    if (dist < 1e-6) return true;
    const hit = this.raycast(ax, ay, az, dx / dist, dy / dist, dz / dist, dist - 0.05, ignoreTypes);
    return !hit;
  }
}

// 射线 vs AABB（slab 法），返回 {t, normal} 或 null
export function rayAABB(ox, oy, oz, dx, dy, dz, c, maxDist = Infinity) {
  let tmin = 0, tmax = maxDist;
  let nAxis = -1, nSign = 0;

  // X
  if (Math.abs(dx) < 1e-9) {
    if (ox < c.minX || ox > c.maxX) return null;
  } else {
    const inv = 1 / dx;
    let t1 = (c.minX - ox) * inv;
    let t2 = (c.maxX - ox) * inv;
    let sign = -1;
    if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; sign = 1; }
    if (t1 > tmin) { tmin = t1; nAxis = 0; nSign = sign; }
    if (t2 < tmax) tmax = t2;
    if (tmin > tmax) return null;
  }
  // Y
  if (Math.abs(dy) < 1e-9) {
    if (oy < c.minY || oy > c.maxY) return null;
  } else {
    const inv = 1 / dy;
    let t1 = (c.minY - oy) * inv;
    let t2 = (c.maxY - oy) * inv;
    let sign = -1;
    if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; sign = 1; }
    if (t1 > tmin) { tmin = t1; nAxis = 1; nSign = sign; }
    if (t2 < tmax) tmax = t2;
    if (tmin > tmax) return null;
  }
  // Z
  if (Math.abs(dz) < 1e-9) {
    if (oz < c.minZ || oz > c.maxZ) return null;
  } else {
    const inv = 1 / dz;
    let t1 = (c.minZ - oz) * inv;
    let t2 = (c.maxZ - oz) * inv;
    let sign = -1;
    if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; sign = 1; }
    if (t1 > tmin) { tmin = t1; nAxis = 2; nSign = sign; }
    if (t2 < tmax) tmax = t2;
    if (tmin > tmax) return null;
  }

  const normal = { x: 0, y: 0, z: 0 };
  if (nAxis === 0) normal.x = nSign;
  else if (nAxis === 1) normal.y = nSign;
  else if (nAxis === 2) normal.z = nSign;
  else return null;
  return { t: tmin, normal };
}

/* =====================================================================
   导航网格 + A*
   ===================================================================== */

class MinHeap {
  constructor() { this.a = []; }
  push(item) {
    const a = this.a;
    a.push(item);
    let i = a.length - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (a[p].f <= a[i].f) break;
      [a[p], a[i]] = [a[i], a[p]];
      i = p;
    }
  }
  pop() {
    const a = this.a;
    if (!a.length) return null;
    const top = a[0];
    const last = a.pop();
    if (a.length) {
      a[0] = last;
      let i = 0;
      for (;;) {
        const l = i * 2 + 1, r = l + 1;
        let m = i;
        if (l < a.length && a[l].f < a[m].f) m = l;
        if (r < a.length && a[r].f < a[m].f) m = r;
        if (m === i) break;
        [a[m], a[i]] = [a[i], a[m]];
        i = m;
      }
    }
    return top;
  }
  get size() { return this.a.length; }
}

export class NavGrid {
  constructor(bounds, colliders, { cellSize = 1.0, agentRadius = 0.45 } = {}) {
    this.bounds = bounds;
    this.cellSize = cellSize;
    this.agentRadius = agentRadius;
    this.minX = bounds.minX + 1;
    this.minZ = bounds.minZ + 1;
    this.maxX = bounds.maxX - 1;
    this.maxZ = bounds.maxZ - 1;
    this.w = Math.max(1, Math.ceil((this.maxX - this.minX) / cellSize));
    this.h = Math.max(1, Math.ceil((this.maxZ - this.minZ) / cellSize));
    this.blocked = new Uint8Array(this.w * this.h);
    this._build(colliders);
    this._reach = null;
  }

  _build(colliders) {
    for (let i = 0; i < colliders.length; i++) {
      const c = colliders[i];
      const x0 = Math.floor((c.minX - this.agentRadius - this.minX) / this.cellSize);
      const x1 = Math.floor((c.maxX + this.agentRadius - this.minX) / this.cellSize);
      const z0 = Math.floor((c.minZ - this.agentRadius - this.minZ) / this.cellSize);
      const z1 = Math.floor((c.maxZ + this.agentRadius - this.minZ) / this.cellSize);
      for (let iz = Math.max(0, z0); iz <= Math.min(this.h - 1, z1); iz++) {
        for (let ix = Math.max(0, x0); ix <= Math.min(this.w - 1, x1); ix++) {
          this.blocked[iz * this.w + ix] = 1;
        }
      }
    }
  }

  _cellOf(x, z) {
    const ix = Math.floor((x - this.minX) / this.cellSize);
    const iz = Math.floor((z - this.minZ) / this.cellSize);
    return { ix, iz };
  }

  toWorld(ix, iz) {
    return {
      x: this.minX + (ix + 0.5) * this.cellSize,
      z: this.minZ + (iz + 0.5) * this.cellSize,
    };
  }

  isWalkable(x, z) {
    const { ix, iz } = this._cellOf(x, z);
    if (ix < 0 || iz < 0 || ix >= this.w || iz >= this.h) return false;
    return this.blocked[iz * this.w + ix] === 0;
  }

  nearestWalkable(x, z, maxRing = 8) {
    if (this.isWalkable(x, z)) return { x, z };
    const { ix, iz } = this._cellOf(x, z);
    for (let r = 1; r <= maxRing; r++) {
      for (let dz = -r; dz <= r; dz++) {
        for (let dx = -r; dx <= r; dx++) {
          if (Math.abs(dx) !== r && Math.abs(dz) !== r) continue;
          const cx = ix + dx, cz = iz + dz;
          if (cx < 0 || cz < 0 || cx >= this.w || cz >= this.h) continue;
          if (this.blocked[cz * this.w + cx] === 0) return this.toWorld(cx, cz);
        }
      }
    }
    return null;
  }

  findPath(sx, sz, gx, gz) {
    const start = this.nearestWalkable(sx, sz);
    const goal = this.nearestWalkable(gx, gz);
    if (!start || !goal) return null;
    const s = this._cellOf(start.x, start.z);
    const g = this._cellOf(goal.x, goal.z);
    if (s.ix === g.ix && s.iz === g.iz) return [{ x: goal.x, z: goal.z }];

    const w = this.w;
    const idx = (ix, iz) => iz * w + ix;
    const startIdx = idx(s.ix, s.iz);
    const goalIdx = idx(g.ix, g.iz);
    const open = new MinHeap();
    const gScore = new Float32Array(this.w * this.h).fill(Infinity);
    const came = new Int32Array(this.w * this.h).fill(-1);
    const closed = new Uint8Array(this.w * this.h);
    gScore[startIdx] = 0;
    const hDist = (ix, iz) => {
      const dx = Math.abs(ix - g.ix), dz = Math.abs(iz - g.iz);
      return (dx + dz) + (Math.SQRT2 - 2) * Math.min(dx, dz);
    };
    open.push({ i: startIdx, ix: s.ix, iz: s.iz, f: hDist(s.ix, s.iz) });

    const dirs = [
      [1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1],
      [1, 1, Math.SQRT2], [1, -1, Math.SQRT2], [-1, 1, Math.SQRT2], [-1, -1, Math.SQRT2],
    ];

    let found = false;
    let guard = 0;
    while (open.size && guard++ < 200000) {
      const cur = open.pop();
      if (cur.i === goalIdx) { found = true; break; }
      if (closed[cur.i]) continue;
      closed[cur.i] = 1;
      for (const [dx, dz, cost] of dirs) {
        const nx = cur.ix + dx, nz = cur.iz + dz;
        if (nx < 0 || nz < 0 || nx >= w || nz >= this.h) continue;
        const ni = idx(nx, nz);
        if (this.blocked[ni]) continue;
        // 防止斜穿墙角
        if (dx !== 0 && dz !== 0) {
          if (this.blocked[idx(cur.ix + dx, cur.iz)] || this.blocked[idx(cur.ix, cur.iz + dz)]) continue;
        }
        const ng = gScore[cur.i] + cost;
        if (ng < gScore[ni]) {
          gScore[ni] = ng;
          came[ni] = cur.i;
          open.push({ i: ni, ix: nx, iz: nz, f: ng + hDist(nx, nz) });
        }
      }
    }
    if (!found) return null;

    const cells = [];
    let ci = goalIdx;
    while (ci !== startIdx && ci !== -1) {
      const ix = ci % w;
      const iz = Math.floor(ci / w);
      cells.push(this.toWorld(ix, iz));
      ci = came[ci];
    }
    cells.push(start);
    if (!(start.x === sx && start.z === sz)) cells.push({ x: sx, z: sz });
    cells.reverse();

    // 视线平滑
    const smooth = [];
    let anchor = 0;
    smooth.push(cells[0]);
    for (let i = 2; i < cells.length; i++) {
      if (!this._lineWalkable(cells[anchor].x, cells[anchor].z, cells[i].x, cells[i].z)) {
        smooth.push(cells[i - 1]);
        anchor = i - 1;
      }
    }
    smooth.push(cells[cells.length - 1]);
    return smooth;
  }

  _lineWalkable(ax, az, bx, bz) {
    const dx = bx - ax, dz = bz - az;
    const dist = Math.hypot(dx, dz);
    const steps = Math.ceil(dist / (this.cellSize * 0.4));
    for (let i = 0; i <= steps; i++) {
      const t = steps ? i / steps : 0;
      if (!this.isWalkable(ax + dx * t, az + dz * t)) return false;
    }
    return true;
  }

  // 从一点可达的所有格子（用于测试连通性）
  reachableFrom(x, z) {
    const start = this.nearestWalkable(x, z);
    if (!start) return new Uint8Array(this.w * this.h);
    const seen = new Uint8Array(this.w * this.h);
    const s = this._cellOf(start.x, start.z);
    const stack = [s.iz * this.w + s.ix];
    seen[stack[0]] = 1;
    while (stack.length) {
      const ci = stack.pop();
      const ix = ci % this.w, iz = Math.floor(ci / this.w);
      const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]];
      for (const [dx, dz] of dirs) {
        const nx = ix + dx, nz = iz + dz;
        if (nx < 0 || nz < 0 || nx >= this.w || nz >= this.h) continue;
        const ni = nz * this.w + nx;
        if (seen[ni] || this.blocked[ni]) continue;
        seen[ni] = 1;
        stack.push(ni);
      }
    }
    return seen;
  }

  isReachable(fromX, fromZ, toX, toZ) {
    if (!this._reach) this._reach = this.reachableFrom(fromX, fromZ);
    const t = this.nearestWalkable(toX, toZ);
    if (!t) return false;
    const c = this._cellOf(t.x, t.z);
    return this._reach[c.iz * this.w + c.ix] === 1;
  }
}
