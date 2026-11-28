// Keyboard and mouse, gathered once a frame: held keys for walking, one-shot presses for breaking,
// placing and flipping, and the mouse's motion for looking. Pointer lock is opt-in from the title
// screen, and everything here is inert while the pointer is free so the menus stay clickable.
export class Input {
  constructor(canvas, { onLockChange, onSelect, onPause } = {}) {
    this.canvas = canvas;
    this.onLockChange = onLockChange || (() => {});
    this.onSelect = onSelect || (() => {});
    this.onPause = onPause || (() => {});
    this.keys = new Set();
    this.lookX = 0;
    this.lookY = 0;
    this.breakQueued = false;
    this.placeQueued = false;
    this.breakHeld = false;
    this.placeHeld = false;
    this.flipQueued = false;
    this.restartQueued = false;
    this.selectQueued = 0;
    this.muteQueued = false;
    this.locked = false;

    this.onKeyDown = (event) => this.keyDown(event);
    this.onKeyUp = (event) => this.keyUp(event);
    this.onMouseMove = (event) => this.mouseMove(event);
    this.onMouseDown = (event) => this.mouseDown(event);
    this.onMouseUp = (event) => this.mouseUp(event);
    this.onWheel = (event) => this.wheel(event);
    this.onContextMenu = (event) => event.preventDefault();
    this.onPointerLock = () => this.pointerLockChange();

    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('mousemove', this.onMouseMove);
    window.addEventListener('mousedown', this.onMouseDown);
    window.addEventListener('mouseup', this.onMouseUp);
    window.addEventListener('wheel', this.onWheel, { passive: true });
    window.addEventListener('contextmenu', this.onContextMenu);
    document.addEventListener('pointerlockchange', this.onPointerLock);
  }

  /** Ask for the pointer; the browser will only allow this from a click or a key press. */
  requestLock() {
    if (this.locked) return;
    const request = this.canvas.requestPointerLock || this.canvas.mozRequestPointerLock;
    if (request === undefined) return;
    try {
      const result = request.call(this.canvas);
      if (result !== undefined && typeof result.catch === 'function') result.catch(() => {});
    } catch {
      // Some browsers refuse pointer lock; the game still runs with the keyboard.
    }
  }

  /** Free the pointer so the end screens can be clicked. */
  exitLock() {
    if (document.pointerLockElement !== null) document.exitPointerLock();
  }

  pointerLockChange() {
    this.locked = document.pointerLockElement === this.canvas;
    if (!this.locked) {
      this.keys.clear();
      this.breakHeld = false;
      this.placeHeld = false;
    }
    this.onLockChange(this.locked);
  }

  keyDown(event) {
    if (event.repeat) {
      event.preventDefault();
      return;
    }
    const code = event.code;
    if (code === 'F5' || code === 'F12') return;
    if (this.locked) event.preventDefault();
    this.keys.add(code);
    if (code === 'KeyF') this.flipQueued = true;
    if (code === 'KeyR' && !this.locked) this.restartQueued = true;
    if (code === 'KeyM') this.muteQueued = true;
    if (code.startsWith('Digit')) {
      const n = Number(code.slice(5));
      if (n >= 1 && n <= 6) this.selectQueued = n - 1;
    }
    if (code === 'Escape' && this.locked) this.onPause();
  }

  keyUp(event) {
    this.keys.delete(event.code);
  }

  mouseMove(event) {
    if (!this.locked) return;
    this.lookX += event.movementX || 0;
    this.lookY += event.movementY || 0;
  }

  mouseDown(event) {
    if (!this.locked) return;
    if (event.button === 0) {
      this.breakQueued = true;
      this.breakHeld = true;
    } else if (event.button === 2) {
      this.placeQueued = true;
      this.placeHeld = true;
    } else if (event.button === 1) {
      this.selectQueued = -1;
    }
  }

  mouseUp(event) {
    if (event.button === 0) this.breakHeld = false;
    if (event.button === 2) this.placeHeld = false;
  }

  wheel(event) {
    if (!this.locked) return;
    this.selectQueued = event.deltaY > 0 ? 1000 : -1000;
  }

  /** The movement wish for this frame. */
  move() {
    const held = (code) => this.keys.has(code);
    return {
      forward: held('KeyW') || held('ArrowUp'),
      back: held('KeyS') || held('ArrowDown'),
      left: held('KeyA') || held('ArrowLeft'),
      right: held('KeyD') || held('ArrowRight'),
      jump: held('Space'),
      sprint: held('ShiftLeft') || held('ShiftRight'),
    };
  }

  /** The mouse motion collected since the last call. */
  takeLook() {
    const look = { x: this.lookX, y: this.lookY };
    this.lookX = 0;
    this.lookY = 0;
    return look;
  }

  /** The number of hotbar steps asked for this frame (wheel steps are ±1000), and forget it. */
  takeSelect() {
    const steps = this.selectQueued;
    this.selectQueued = 0;
    return steps;
  }

  /** Read and clear the one-shot action flags. */
  takeActions() {
    const actions = {
      break: this.breakQueued || this.breakHeld,
      place: this.placeQueued || this.placeHeld,
      flip: this.flipQueued,
      restart: this.restartQueued,
      mute: this.muteQueued,
    };
    this.breakQueued = false;
    this.placeQueued = false;
    this.flipQueued = false;
    this.restartQueued = false;
    this.muteQueued = false;
    return actions;
  }

  /** Forget any held key, e.g. when the window loses focus. */
  clear() {
    this.keys.clear();
    this.breakHeld = false;
    this.placeHeld = false;
  }

  dispose() {
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('mousemove', this.onMouseMove);
    window.removeEventListener('mousedown', this.onMouseDown);
    window.removeEventListener('mouseup', this.onMouseUp);
    window.removeEventListener('wheel', this.onWheel);
    window.removeEventListener('contextmenu', this.onContextMenu);
    document.removeEventListener('pointerlockchange', this.onPointerLock);
  }
}

// Authored in this session.
