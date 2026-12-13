// 键鼠输入与 Pointer Lock。用 e.code（布局无关），支持测试模式旁路。
export class InputManager {
  constructor(canvas, { testMode = false } = {}) {
    this.canvas = canvas;
    this.testMode = testMode;
    this.keys = new Set();
    this.justPressed = new Set();
    this.mouse = { left: false, right: false, middle: false };
    this.mouseJust = { left: false, right: false };
    this.lookX = 0;
    this.lookY = 0;
    this.wheel = 0;
    this.locked = testMode;
    this.onLockChange = null;
    this.onEscape = null;

    this._onKeyDown = (e) => this._keyDown(e);
    this._onKeyUp = (e) => this._keyUp(e);
    this._onMouseMove = (e) => this._mouseMove(e);
    this._onMouseDown = (e) => this._mouseDown(e);
    this._onMouseUp = (e) => this._mouseUp(e);
    this._onWheel = (e) => { this.wheel += e.deltaY; };
    this._onLockChange = () => this._lockChange();
    this._onContext = (e) => e.preventDefault();
    this._onBlur = () => this._releaseAll();
    this._onError = () => {};

    this.attach();
  }

  attach() {
    window.addEventListener('keydown', this._onKeyDown);
    window.addEventListener('keyup', this._onKeyUp);
    window.addEventListener('mousemove', this._onMouseMove);
    window.addEventListener('mousedown', this._onMouseDown);
    window.addEventListener('mouseup', this._onMouseUp);
    window.addEventListener('wheel', this._onWheel, { passive: true });
    window.addEventListener('blur', this._onBlur);
    document.addEventListener('pointerlockchange', this._onLockChange);
    document.addEventListener('pointerlockerror', this._onError);
    this.canvas.addEventListener('contextmenu', this._onContext);
  }

  detach() {
    window.removeEventListener('keydown', this._onKeyDown);
    // 其余同理，页面生命周期内一般不需要
  }

  requestLock() {
    if (this.testMode) return;
    try {
      const p = this.canvas.requestPointerLock({ unadjustedMovement: false });
      if (p && p.catch) p.catch(() => {
        try { this.canvas.requestPointerLock(); } catch {}
      });
    } catch {
      try { this.canvas.requestPointerLock(); } catch {}
    }
  }

  exitLock() {
    if (document.pointerLockElement) document.exitPointerLock();
  }

  _lockChange() {
    const locked = document.pointerLockElement === this.canvas;
    this.locked = locked || this.testMode;
    if (!locked) this._releaseAll();
    this.onLockChange?.(this.locked);
  }

  _keyDown(e) {
    // 避免浏览器默认行为（空格滚动、Ctrl 等）
    if (['Space', 'ControlLeft', 'ControlRight', 'ShiftLeft', 'ShiftRight', 'Tab', 'KeyF3'].includes(e.code)) {
      e.preventDefault();
    }
    if (e.repeat) return;
    this.keys.add(e.code);
    this.justPressed.add(e.code);
    if (e.code === 'Escape') this.onEscape?.();
  }

  _keyUp(e) {
    this.keys.delete(e.code);
  }

  _mouseMove(e) {
    if (!this.locked) return;
    // movementX/Y 是像素单位；测试模式下由调试 API 直接设置视角
    this.lookX += e.movementX || 0;
    this.lookY += e.movementY || 0;
  }

  _mouseDown(e) {
    if (!this.locked) return;
    if (e.button === 0) { this.mouse.left = true; this.mouseJust.left = true; }
    if (e.button === 2) { this.mouse.right = true; this.mouseJust.right = true; }
    if (e.button === 1) this.mouse.middle = true;
  }

  _mouseUp(e) {
    if (e.button === 0) this.mouse.left = false;
    if (e.button === 2) this.mouse.right = false;
    if (e.button === 1) this.mouse.middle = false;
  }

  _releaseAll() {
    this.keys.clear();
    this.mouse.left = this.mouse.right = this.mouse.middle = false;
  }

  consumeLook() {
    const out = { dx: this.lookX, dy: this.lookY };
    this.lookX = 0;
    this.lookY = 0;
    return out;
  }

  consumeWheel() {
    const w = this.wheel;
    this.wheel = 0;
    return w;
  }

  wasPressed(code) {
    return this.justPressed.has(code);
  }

  endFrame() {
    this.justPressed.clear();
    this.mouseJust.left = false;
    this.mouseJust.right = false;
    this.wheel = 0;
  }

  isDown(code) {
    return this.keys.has(code);
  }

  get moveX() {
    return (this.isDown('KeyD') ? 1 : 0) - (this.isDown('KeyA') ? 1 : 0);
  }

  get moveZ() {
    return (this.isDown('KeyS') ? 1 : 0) - (this.isDown('KeyW') ? 1 : 0);
  }
}
