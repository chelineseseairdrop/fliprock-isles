// The interface: shard counter, score, clock, gravity badge, compass, hotbar, toasts and the three
// full screens. It only touches the DOM when a value actually changes, so the game loop stays cheap,
// and it draws the hotbar's block icons straight out of the texture atlas.
import { BLOCKS, HOTBAR, RUN } from './config.js';

const DIRECTION_NAMES = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
const TILE_PX = 64;
const COLS = 4;
const MARK_WIDTH = 46;

/** Format seconds as m:ss. */
export function formatTime(seconds) {
  const whole = Math.max(0, Math.floor(seconds));
  const minutes = Math.floor(whole / 60);
  const rest = whole % 60;
  return `${minutes}:${rest.toString().padStart(2, '0')}`;
}

export class Hud {
  constructor(textures) {
    this.textures = textures;
    this.root = document.getElementById('hud');
    this.timerEl = document.getElementById('timer');
    this.timerBlock = document.getElementById('timerBlock');
    this.countEl = document.getElementById('crystalCount');
    this.pipsEl = document.getElementById('crystalPips');
    this.scoreEl = document.getElementById('scoreValue');
    this.objectiveEl = document.getElementById('objectiveText');
    this.gravityBadge = document.getElementById('gravityBadge');
    this.gravityArrow = document.getElementById('gravityArrow');
    this.gravityLabel = document.getElementById('gravityLabel');
    this.compassTrack = document.getElementById('compassTrack');
    this.hotbarEl = document.getElementById('hotbar');
    this.toastEl = document.getElementById('toast');
    this.crosshair = document.getElementById('crosshair');
    this.screens = {
      title: document.getElementById('screen-title'),
      win: document.getElementById('screen-win'),
      lose: document.getElementById('screen-lose'),
    };
    this.winTime = document.getElementById('winTime');
    this.winScore = document.getElementById('winScore');
    this.winCrystals = document.getElementById('winCrystals');
    this.loseDetail = document.getElementById('loseDetail');
    this.loseCrystals = document.getElementById('loseCrystals');
    this.loseTime = document.getElementById('loseTime');
    this.pointerHint = document.getElementById('pointerHint');

    // The last value written for each readout: a write only happens when one of these moves.
    this.cache = { timer: '', count: -1, score: -1, gravity: 0, objective: '', compass: 9999, selected: -1, urgent: false };
    this.toastTimer = 0;
    this.pips = [];
    this.slots = [];
    this.buildPips(6);
    this.buildHotbar();
    this.buildCompass();
  }

  /** One pip per shard in the run. */
  buildPips(total) {
    if (this.pipsEl === null) return;
    this.pipsEl.innerHTML = '';
    this.pips = [];
    for (let i = 0; i < total; i += 1) {
      const pip = document.createElement('span');
      pip.className = 'pip';
      this.pipsEl.appendChild(pip);
      this.pips.push(pip);
    }
  }

  /** Fill the hotbar with one drawn icon per placeable block. */
  buildHotbar() {
    if (this.hotbarEl === null) return;
    this.hotbarEl.innerHTML = '';
    this.slots = [];
    const atlas = this.textures.atlas.image;
    for (let i = 0; i < HOTBAR.length; i += 1) {
      const id = HOTBAR[i];
      const def = BLOCKS[id];
      const slot = document.createElement('div');
      slot.className = 'slot';
      const canvas = document.createElement('canvas');
      canvas.width = 48;
      canvas.height = 48;
      canvas.className = 'slot-icon';
      const ctx = canvas.getContext('2d');
      ctx.imageSmoothingEnabled = false;
      const tile = def.tile.side;
      const col = tile % COLS;
      const row = Math.floor(tile / COLS);
      // One pixel of crop, so the icon has no neighbouring tile's edge in it.
      ctx.drawImage(atlas, col * TILE_PX + 1, row * TILE_PX + 1, TILE_PX - 2, TILE_PX - 2, 0, 0, 48, 48);
      const key = document.createElement('span');
      key.className = 'slot-key';
      key.textContent = String(i + 1);
      const name = document.createElement('span');
      name.className = 'slot-name';
      name.textContent = def.name;
      slot.appendChild(canvas);
      slot.appendChild(key);
      slot.appendChild(name);
      this.hotbarEl.appendChild(slot);
      this.slots.push(slot);
    }
  }

  /** A tape of compass directions, three copies long, that slides under a fixed marker. */
  buildCompass() {
    if (this.compassTrack === null) return;
    this.compassTrack.innerHTML = '';
    const tape = document.createElement('div');
    tape.className = 'compass-tape';
    for (let copy = 0; copy < 3; copy += 1) {
      for (let i = 0; i < 8; i += 1) {
        const mark = document.createElement('span');
        mark.className = `compass-mark${i === 0 ? ' north' : ''}${i % 2 === 0 ? ' major' : ''}`;
        mark.textContent = DIRECTION_NAMES[i];
        tape.appendChild(mark);
      }
    }
    this.compassTrack.appendChild(tape);
    this.compassTape = tape;
  }

  showHud(visible) {
    if (this.root !== null) this.root.classList.toggle('hidden', !visible);
  }

  /** Show one of title, win or lose, hiding the rest. `null` hides them all. */
  showScreen(name) {
    for (const [key, el] of Object.entries(this.screens)) {
      if (el === null) continue;
      el.classList.toggle('visible', key === name);
      el.setAttribute('aria-hidden', key === name ? 'false' : 'true');
    }
  }

  /** Show or hide the little "click to look around" prompt. */
  showPointerHint(visible) {
    if (this.pointerHint !== null) this.pointerHint.classList.toggle('hidden', !visible);
  }

  setCrystals(taken, total) {
    void total;
    if (this.cache.count === taken) return;
    this.cache.count = taken;
    if (this.countEl !== null) this.countEl.textContent = String(taken);
    for (let i = 0; i < this.pips.length; i += 1) this.pips[i].classList.toggle('lit', i < taken);
  }

  /** The score readout: shard points, flip points and the time bonus at the end. */
  setScore(score) {
    const value = Math.max(0, Math.round(score));
    if (this.cache.score === value) return;
    this.cache.score = value;
    if (this.scoreEl !== null) this.scoreEl.textContent = value.toLocaleString('en-US');
  }

  /** The clock, and the shout when the run is nearly out of time. */
  setTimer(seconds, limit = RUN.timeLimit) {
    const text = formatTime(seconds);
    const urgent = limit - seconds <= RUN.warnAt;
    if (this.cache.timer !== text) {
      this.cache.timer = text;
      if (this.timerEl !== null) this.timerEl.textContent = text;
    }
    if (this.cache.urgent !== urgent) {
      this.cache.urgent = urgent;
      if (this.timerBlock !== null) this.timerBlock.classList.toggle('urgent', urgent);
    }
  }

  setObjective(text) {
    if (this.cache.objective === text) return;
    this.cache.objective = text;
    if (this.objectiveEl !== null) this.objectiveEl.textContent = text;
  }

  setGravity(sign) {
    if (this.cache.gravity === sign) return;
    this.cache.gravity = sign;
    if (this.gravityBadge === null) return;
    const up = sign < 0;
    this.gravityBadge.classList.toggle('up', up);
    this.gravityBadge.classList.toggle('down', !up);
    if (this.gravityArrow !== null) this.gravityArrow.textContent = up ? '↑' : '↓';
    if (this.gravityLabel !== null) this.gravityLabel.textContent = up ? 'GRAVITY UP' : 'GRAVITY DOWN';
  }

  setSelected(index) {
    if (this.cache.selected === index) return;
    this.cache.selected = index;
    for (let i = 0; i < this.slots.length; i += 1) this.slots[i].classList.toggle('active', i === index);
  }

  /** Slide the compass tape to the camera's yaw, in degrees east of north. */
  setCompass(yaw) {
    if (this.compassTape === undefined) return;
    const degrees = ((-yaw * 180) / Math.PI % 360 + 360) % 360;
    if (Math.abs(degrees - this.cache.compass) < 0.35) return;
    this.cache.compass = degrees;
    const tapeWidth = MARK_WIDTH * 8;
    const offset = (degrees / 360) * tapeWidth;
    this.compassTape.style.transform = `translateX(${-tapeWidth - offset + MARK_WIDTH / 2}px)`;
  }

  /** A short message that fades itself out. */
  toast(text, ms = 2100) {
    if (this.toastEl === null) return;
    this.toastEl.textContent = text;
    this.toastEl.classList.remove('show');
    // Restart the fade even when two toasts arrive back to back.
    void this.toastEl.offsetWidth;
    this.toastEl.classList.add('show');
    this.toastTimer = ms / 1000;
  }

  tick(dt) {
    if (this.toastTimer <= 0) return;
    this.toastTimer -= dt;
    if (this.toastTimer <= 0 && this.toastEl !== null) this.toastEl.classList.remove('show');
  }

  /** Light the crosshair when a block is in reach. */
  setAiming(aiming) {
    if (this.crosshair !== null) this.crosshair.classList.toggle('aiming', aiming);
  }

  /** Fill in and show the win card. */
  showWin({ time, score, crystals, total }) {
    if (this.winTime !== null) this.winTime.textContent = formatTime(time);
    if (this.winScore !== null) this.winScore.textContent = Math.round(score).toLocaleString('en-US');
    if (this.winCrystals !== null) this.winCrystals.textContent = `${crystals}/${total}`;
    this.showScreen('win');
  }

  /** Fill in and show the lose card. */
  showLose({ reason, crystals, total, time }) {
    if (this.loseDetail !== null) this.loseDetail.textContent = reason;
    if (this.loseCrystals !== null) this.loseCrystals.textContent = `${crystals}/${total}`;
    if (this.loseTime !== null) this.loseTime.textContent = formatTime(time);
    this.showScreen('lose');
  }
}

// Authored in this session.
// R2 retry: re-authored by Freebuff session 12.
