// Keyboard, mouse and pointer lock, read once per frame and reported to the game through callbacks:
// movement state for walking, and events for breaking, placing, flipping, choosing a block and restarting.
const MOVE_KEYS = {
  KeyW: 'forward',
  ArrowUp: 'forward',
  KeyS: 'back',
  ArrowDown: 'back',
  KeyA: 'left',
  ArrowLeft: 'left',
  KeyD: 'right',
  ArrowRight: 'right',
  Space: 'jump',
  ShiftLeft: 'sprint',
  ShiftRight: 'sprint',
};

export class Input {
  constructor(canvas) {
    this.canvas = canvas;
    this.keys = new Set();
    this.handlers = {};
    this.enabled = false;

    window.addEventListener('keydown', (event) => {
      if (event.code === 'Space') event.preventDefault();
      if (event.repeat) return;
      this.keys.add(event.code);
      const digit = /^Digit([1-5])$/.exec(event.code);
      if (digit !== null) this.emit('select', Number(digit[1]) - 1);
      if (event.code === 'KeyG') this.emit('flip');
      if (event.code === 'KeyF') this.emit('place');
      if (event.code === 'KeyR') this.emit('restart');
    });
    window.addEventListener('keyup', (event) => this.keys.delete(event.code));
    window.addEventListener('blur', () => this.keys.clear());

    document.addEventListener('mousemove', (event) => {
      if (document.pointerLockElement !== canvas) return;
      this.emit('look', event.movementX, event.movementY);
    });

    canvas.addEventListener('mousedown', (event) => {
      if (document.pointerLockElement !== canvas) return;
      if (event.button === 0) this.emit('break');
      if (event.button === 2) this.emit('place');
    });
    canvas.addEventListener('contextmenu', (event) => event.preventDefault());
    canvas.addEventListener('wheel', (event) => {
      if (document.pointerLockElement !== canvas) return;
      event.preventDefault();
      this.emit('scroll', Math.sign(event.deltaY));
    }, { passive: false });

    document.addEventListener('pointerlockchange', () => this.emit('lockchange', this.locked));
  }

  /** Register the game's callback for one event name. */
  on(name, handler) {
    this.handlers[name] = handler;
  }

  emit(name, ...args) {
    const handler = this.handlers[name];
    if (handler !== undefined) handler(...args);
  }

  get locked() {
    return document.pointerLockElement === this.canvas;
  }

  /** Ask for pointer lock; the browser only grants it from a user gesture. */
  lock() {
    if (!this.locked) this.canvas.requestPointerLock();
  }

  unlock() {
    if (this.locked) document.exitPointerLock();
  }

  /** What the player is holding down this frame. */
  get movement() {
    const state = { forward: false, back: false, left: false, right: false, jump: false, sprint: false };
    for (const code of this.keys) {
      const action = MOVE_KEYS[code];
      if (action !== undefined) state[action] = true;
    }
    return state;
  }
}

// Authored in this session.
