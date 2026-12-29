// HUD 与界面：血量/弹药/准星/罗盘/受击方向/交互、菜单、简报、设置、结算。
const TAU = Math.PI * 2;

function wrapDeg(d) {
  d = ((d % 360) + 540) % 360 - 180;
  return d;
}

export class HUD {
  constructor() {
    this.el = {
      hud: document.getElementById('hud'),
      crosshair: document.getElementById('crosshair'),
      hitmarker: document.getElementById('hitmarker'),
      objective: document.getElementById('objective-text'),
      compassStrip: document.getElementById('compass-strip'),
      compassObjective: document.getElementById('compass-objective'),
      healthFill: document.getElementById('health-fill'),
      healthNum: document.getElementById('health-num'),
      health: document.getElementById('health'),
      ammoMag: document.getElementById('ammo-mag'),
      ammoReserve: document.getElementById('ammo-reserve'),
      ammo: document.getElementById('ammo'),
      reloadHint: document.getElementById('reload-hint'),
      interact: document.getElementById('interact'),
      interactText: document.getElementById('interact-text'),
      interactFill: document.getElementById('interact-fill'),
      damageArcs: document.getElementById('damage-arcs'),
      toast: document.getElementById('toast'),
      lowHealth: document.getElementById('low-health'),
      sandstorm: document.getElementById('sandstorm-overlay'),
      fps: document.getElementById('fps'),
      loadingFill: document.getElementById('loading-fill'),
      loadingText: document.getElementById('loading-text'),
    };
    this.screens = {
      loading: document.getElementById('screen-loading'),
      menu: document.getElementById('screen-menu'),
      levels: document.getElementById('screen-levels'),
      briefing: document.getElementById('screen-briefing'),
      pause: document.getElementById('screen-pause'),
      settings: document.getElementById('screen-settings'),
      controls: document.getElementById('screen-controls'),
      death: document.getElementById('screen-death'),
      complete: document.getElementById('screen-complete'),
      victory: document.getElementById('screen-victory'),
    };
    this.settingsReturn = 'menu';
    this.onSettingsChange = null;
    this.onLevelPick = null;
    this._toastTimer = null;
    this._fpsTimer = 0;
    this._lastFps = 0;
    this._buildCompass();
    this._wireSettings();
    this.screen = 'loading';
  }

  setLoading(pct, text) {
    if (this.el.loadingFill) this.el.loadingFill.style.width = pct + '%';
    if (text && this.el.loadingText) this.el.loadingText.textContent = text;
  }

  showScreen(name) {
    for (const [k, el] of Object.entries(this.screens)) {
      if (!el) continue;
      el.classList.toggle('hidden', k !== name);
    }
    this.screen = name;
    if (this.el.hud) this.el.hud.classList.toggle('hidden', name !== 'game');
  }

  showGame() {
    this.showScreen('game');
    if (this.el.hud) this.el.hud.classList.remove('hidden');
  }

  isGame() {
    return this.el.hud && !this.el.hud.classList.contains('hidden');
  }

  /* ---------------- HUD ---------------- */
  setHealth(hp, max = 100) {
    const pct = Math.max(0, Math.min(1, hp / max));
    if (this.el.healthFill) this.el.healthFill.style.width = (pct * 100) + '%';
    if (this.el.healthNum) this.el.healthNum.textContent = Math.ceil(hp);
    if (this.el.lowHealth) this.el.lowHealth.classList.toggle('on', pct < 0.42);
    if (this.el.healthFill) {
      this.el.healthFill.style.background = pct < 0.35
        ? 'linear-gradient(90deg,#a31c12,#d64b3c)'
        : 'linear-gradient(90deg,#d64b3c,#e8a33d)';
    }
  }

  setAmmo(mag, reserve, reloading = false) {
    if (this.el.ammoMag) this.el.ammoMag.textContent = mag;
    if (this.el.ammoReserve) this.el.ammoReserve.textContent = reserve;
    if (this.el.ammo) {
      this.el.ammo.classList.toggle('low', mag <= 5);
    }
    if (this.el.reloadHint) {
      this.el.reloadHint.classList.toggle('hidden', !(mag === 0 && reserve > 0) || reloading);
    }
  }

  setAds(t) {
    if (this.el.crosshair) this.el.crosshair.style.opacity = t > 0.55 ? '0' : '1';
  }

  setSpread(angleRad) {
    const deg = angleRad * (180 / Math.PI);
    const px = 5 + deg * 9;
    if (this.el.crosshair) this.el.crosshair.style.setProperty('--spread', px + 'px');
  }

  setObjective(text) {
    if (this.el.objective) this.el.objective.textContent = text || '—';
  }

  hitmarker(headshot = false) {
    const el = this.el.hitmarker;
    if (!el) return;
    el.classList.remove('show', 'head');
    void el.offsetWidth;
    el.classList.toggle('head', headshot);
    el.textContent = headshot ? '✕' : '✕';
    el.classList.add('show');
  }

  damageDirection(relativeDeg) {
    if (!this.el.damageArcs) return;
    const d = document.createElement('div');
    d.className = 'damage-arc';
    d.style.setProperty('--rot', `${relativeDeg}deg`);
    this.el.damageArcs.appendChild(d);
    setTimeout(() => d.remove(), 1050);
  }

  toast(text, seconds = 3) {
    if (!this.el.toast) return;
    this.el.toast.textContent = text;
    this.el.toast.classList.add('show');
    clearTimeout(this._toastTimer);
    this._toastTimer = setTimeout(() => this.el.toast.classList.remove('show'), seconds * 1000);
  }

  showInteract(text, progress = 0) {
    if (!this.el.interact) return;
    this.el.interact.classList.remove('hidden');
    this.el.interact.classList.toggle('active', progress > 0);
    this.el.interactText.textContent = text;
    if (this.el.interactFill) {
      this.el.interactFill.style.display = progress > 0 ? 'block' : 'none';
      this.el.interactFill.style.background = progress > 0
        ? `conic-gradient(var(--amber) ${progress * 360}deg, rgba(232,163,61,0.15) 0deg)`
        : 'none';
    }
  }

  hideInteract() {
    this.el.interact?.classList.add('hidden');
  }

  setSandstorm(on) {
    this.el.sandstorm?.classList.toggle('hidden', !on);
  }

  updateFPS(dt) {
    this._fpsTimer += dt;
    if (this._fpsTimer > 0.35) {
      const fps = Math.round(1 / Math.max(0.0001, dt));
      this._lastFps = this._lastFps ? this._lastFps * 0.7 + fps * 0.3 : fps;
      if (this.el.fps) this.el.fps.textContent = 'FPS ' + Math.round(this._lastFps);
      this._fpsTimer = 0;
    }
  }

  toggleFps() {
    this.el.fps?.classList.toggle('hidden');
  }

  /* ---------------- 罗盘 ---------------- */
  _buildCompass() {
    if (!this.el.compassStrip) return;
    const labels = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
    this._compassSpans = [];
    for (let i = 0; i < 16; i++) {
      const bearing = i * 22.5;
      const span = document.createElement('span');
      const label = labels[Math.round(i / 2) % 8];
      if (i % 2 === 0) {
        span.textContent = label;
        if (i % 4 === 0) span.className = 'card';
      } else {
        span.textContent = '·';
      }
      span.dataset.bearing = String(bearing);
      this.el.compassStrip.appendChild(span);
      this._compassSpans.push({ el: span, bearing });
    }
  }

  updateCompass(yawRad, objective = null, playerPos = null) {
    if (!this._compassSpans) return;
    const playerBearing = wrapDeg(-yawRad * (180 / Math.PI));
    for (const { el, bearing } of this._compassSpans) {
      const rel = wrapDeg(bearing - playerBearing);
      if (Math.abs(rel) > 98) {
        el.style.display = 'none';
      } else {
        el.style.display = '';
        el.style.left = `${50 + (rel / 90) * 50}%`;
        el.style.opacity = String(1 - Math.abs(rel) / 140);
      }
    }
    if (objective && playerPos && this.el.compassObjective) {
      const dx = objective.x - playerPos.x;
      const dz = objective.z - playerPos.z;
      const bearing = wrapDeg(Math.atan2(dx, -dz) * (180 / Math.PI));
      const rel = wrapDeg(bearing - playerBearing);
      if (Math.abs(rel) > 95) {
        this.el.compassObjective.classList.add('hidden');
      } else {
        this.el.compassObjective.classList.remove('hidden');
        this.el.compassObjective.style.left = `${50 + (rel / 90) * 50}%`;
      }
    }
  }

  /* ---------------- 菜单 ---------------- */
  renderLevelCards(levels, unlocked, bests = {}) {
    const box = document.getElementById('level-cards');
    if (!box) return;
    box.innerHTML = '';
    levels.forEach((lv, i) => {
      const card = document.createElement('div');
      card.className = 'level-card' + (i > unlocked ? ' locked' : '');
      const best = bests[lv.id];
      card.innerHTML = `
        <div class="lv-num">MISSION ${lv.code}</div>
        <div class="lv-name">${lv.name}</div>
        <div class="lv-desc">${lv.desc}</div>
        ${best ? `<div class="lv-best">最佳用时 ${best.time}s · 命中率 ${best.accuracy}%</div>` : ''}
      `;
      if (i <= unlocked) {
        card.addEventListener('click', () => this.onLevelPick?.(i));
      }
      box.appendChild(card);
    });
  }

  showBriefing(level) {
    document.getElementById('briefing-tag').textContent = `OPERATION DUSTLINE · MISSION ${level.code}`;
    document.getElementById('briefing-title').textContent = level.name;
    document.getElementById('briefing-text').textContent = level.briefing;
    const obj = document.getElementById('briefing-objectives');
    obj.innerHTML = '';
    level.objectives.forEach((o, i) => {
      const d = document.createElement('div');
      d.innerHTML = `<span class="num">0${i + 1}</span><span>${o.text}</span>`;
      obj.appendChild(d);
    });
    this.showScreen('briefing');
  }

  showComplete(stats) {
    const box = document.getElementById('complete-stats');
    box.innerHTML = `
      <div><span>用时</span><b>${stats.timeText}</b></div>
      <div><span>击杀</span><b>${stats.kills}</b></div>
      <div><span>爆头</span><b>${stats.headshots}</b></div>
      <div><span>命中率</span><b>${stats.accuracy}%</b></div>
      <div><span>剩余生命</span><b>${stats.health}</b></div>
      <div><span>关卡</span><b>${stats.levelName}</b></div>
    `;
    this.showScreen('complete');
  }

  setMenuProgress(text) {
    const el = document.getElementById('menu-progress');
    if (el) el.textContent = text;
  }

  /* ---------------- 设置 ---------------- */
  _wireSettings() {
    const map = [
      ['set-sensitivity', 'sensitivity', 'out-sensitivity', (v) => Number(v).toFixed(2)],
      ['set-volume', 'volume', 'out-volume', (v) => Math.round(v * 100) + '%'],
      ['set-fov', 'fov', 'out-fov', (v) => String(Math.round(v))],
    ];
    for (const [id, key, outId, fmt] of map) {
      const input = document.getElementById(id);
      const out = document.getElementById(outId);
      if (!input) continue;
      input.addEventListener('input', () => {
        if (out) out.textContent = fmt(input.value);
        this.onSettingsChange?.({ [key]: Number(input.value) });
      });
    }
    const q = document.getElementById('set-quality');
    q?.addEventListener('change', () => this.onSettingsChange?.({ quality: q.value }));
    const inv = document.getElementById('set-invert');
    inv?.addEventListener('change', () => this.onSettingsChange?.({ invertY: inv.checked }));
    const shake = document.getElementById('set-shake');
    shake?.addEventListener('change', () => this.onSettingsChange?.({ shake: shake.checked }));
  }

  syncSettings(s) {
    const set = (id, v) => { const el = document.getElementById(id); if (el) el.value = v; };
    set('set-sensitivity', s.sensitivity);
    set('set-volume', s.volume);
    set('set-fov', s.fov);
    const q = document.getElementById('set-quality');
    if (q) q.value = s.quality;
    const inv = document.getElementById('set-invert');
    if (inv) inv.checked = !!s.invertY;
    const sh = document.getElementById('set-shake');
    if (sh) sh.checked = s.shake !== false;
    const outs = {
      'out-sensitivity': Number(s.sensitivity).toFixed(2),
      'out-volume': Math.round(s.volume * 100) + '%',
      'out-fov': String(Math.round(s.fov)),
    };
    for (const [id, v] of Object.entries(outs)) {
      const el = document.getElementById(id);
      if (el) el.textContent = v;
    }
  }
}
