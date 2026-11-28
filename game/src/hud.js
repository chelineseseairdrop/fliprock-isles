// The interface layer: the crystal counter, the gravity badge, the compass, the timer, the hotbar and
// the title/win/lose screens. It only reads game state and writes DOM, so the 3D loop stays free of
// page concerns.
import { BLOCKS, CRYSTALS, GRAVITY_UP, HOTBAR, SCORE } from './config.js';

const CARDINALS = [
  { label: 'N', bearing: 0 },
  { label: 'E', bearing: 90 },
  { label: 'S', bearing: 180 },
  { label: 'W', bearing: 270 },
];

const normalizeDegrees = (deg) => {
  let d = deg;
  while (d > 180) d -= 360;
  while (d < -180) d += 360;
  return d;
};

/** Seconds as m:ss. */
export function clockText(seconds) {
  const total = Math.max(0, Math.floor(seconds));
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
}

/** The run's score: crystals gathered, plus the time still on the clock. */
export function scoreOf(crystals, seconds) {
  return crystals * SCORE.perCrystal + Math.max(0, SCORE.timeBonusCap - Math.floor(seconds) * SCORE.timePenaltyPerSecond);
}

export class Hud {
  constructor() {
    const byId = (id) => document.getElementById(id);
    this.root = byId('hud');
    this.titleScreen = byId('titleScreen');
    this.winScreen = byId('winScreen');
    this.loseScreen = byId('loseScreen');
    this.crystalCount = byId('crystalCount');
    this.pips = byId('crystalPips');
    this.objective = byId('objectiveText');
    this.timer = byId('timer');
    this.gravityBadge = byId('gravityBadge');
    this.gravityArrow = byId('gravityArrow');
    this.gravityLabel = byId('gravityLabel');
    this.compassTrack = byId('compassTrack');
    this.toast = byId('toast');
    this.hotbar = byId('hotbar');
    this.crosshair = byId('crosshair');
    this.winTime = byId('winTime');
    this.winScore = byId('winScore');
    this.loseTime = byId('loseTime');
    this.loseCrystals = byId('loseCrystals');
    this.loseDetail = byId('loseDetail');

    this.pipEls = [];
    for (let i = 0; i < CRYSTALS; i += 1) {
      const pip = document.createElement('i');
      this.pips.appendChild(pip);
      this.pipEls.push(pip);
    }

    this.slotEls = [];
    HOTBAR.forEach((id, index) => {
      const slot = document.createElement('div');
      slot.className = 'slot';
      slot.innerHTML = `<span class="num">${index + 1}</span><span class="swatch"></span>`;
      slot.querySelector('.swatch').style.background = `linear-gradient(160deg, ${BLOCKS[id].color}, ${shade(BLOCKS[id].color, -34)})`;
      slot.title = BLOCKS[id].name;
      this.hotbar.appendChild(slot);
      this.slotEls.push(slot);
    });

    this.cardinalEls = CARDINALS.map((cardinal) => {
      const mark = document.createElement('div');
      mark.className = 'compass-mark cardinal';
      mark.textContent = cardinal.label;
      this.compassTrack.appendChild(mark);
      return { mark, bearing: cardinal.bearing };
    });
    this.targetMark = document.createElement('div');
    this.targetMark.className = 'compass-mark target';
    this.targetMark.textContent = '◆';
    this.compassTrack.appendChild(this.targetMark);

    this.toastTimer = 0;
    this.selected = -1;
    this.setGravity(1);
    this.setCrystals(0);
  }

  /** Show or hide the whole in-play HUD. */
  setVisible(visible) {
    this.root.classList.toggle('hidden', !visible);
  }

  /** Show the title screen (and hide the end screens). */
  showTitle() {
    this.titleScreen.classList.remove('hidden');
    this.winScreen.classList.add('hidden');
    this.loseScreen.classList.add('hidden');
    this.root.classList.add('hidden');
  }

  /** Leave the title for play. */
  hideTitle() {
    this.titleScreen.classList.add('hidden');
    this.winScreen.classList.add('hidden');
    this.loseScreen.classList.add('hidden');
    this.root.classList.remove('hidden');
  }

  /** The gravity badge, gold and pointed up while the world is upside-down. */
  setGravity(sign) {
    const up = sign === GRAVITY_UP;
    this.gravityBadge.classList.toggle('up', up);
    this.gravityBadge.classList.toggle('down', !up);
    this.gravityArrow.textContent = up ? '▲' : '▼';
    this.gravityLabel.textContent = up ? 'GRAVITY UP' : 'GRAVITY DOWN';
  }

  /** Crystals taken, with a pip lit for each. */
  setCrystals(count) {
    this.crystalCount.textContent = `${count} / ${CRYSTALS}`;
    this.pipEls.forEach((pip, index) => pip.classList.toggle('on', index < count));
  }

  setTime(seconds) {
    this.timer.textContent = clockText(seconds);
  }

  setObjective(text) {
    if (this.objective.textContent !== text) this.objective.textContent = text;
  }

  setHotbar(index) {
    if (index === this.selected) return;
    this.selected = index;
    this.slotEls.forEach((slot, i) => slot.classList.toggle('active', i === index));
  }

  setCrosshairVisible(visible) {
    this.crosshair.style.display = visible ? '' : 'none';
  }

  toastMessage(message, seconds = 2.4) {
    this.toast.textContent = message;
    this.toast.classList.add('show');
    this.toastTimer = seconds;
  }

  tickToast(dt) {
    if (this.toastTimer <= 0) return;
    this.toastTimer -= dt;
    if (this.toastTimer <= 0) this.toast.classList.remove('show');
  }

  /** Place the compass letters and the diamond that points at the nearest waiting crystal. */
  updateCompass(cameraBearing, nearest) {
    for (const { mark, bearing } of this.cardinalEls) {
      const rel = normalizeDegrees(bearing - cameraBearing);
      if (Math.abs(rel) > 100) {
        mark.style.display = 'none';
        continue;
      }
      mark.style.display = '';
      mark.style.left = `${50 + (rel / 100) * 50}%`;
      mark.style.opacity = String(1 - Math.abs(rel) / 150);
    }
    if (nearest === null) {
      this.targetMark.style.display = 'none';
      return;
    }
    const rel = normalizeDegrees(nearest.bearing - cameraBearing);
    if (Math.abs(rel) > 100) {
      this.targetMark.style.display = 'none';
      return;
    }
    this.targetMark.style.display = '';
    this.targetMark.style.left = `${50 + (rel / 100) * 50}%`;
    this.targetMark.textContent = `◆ ${Math.round(nearest.distance)}m`;
  }

  showWin(seconds, crystals) {
    this.root.classList.add('hidden');
    this.titleScreen.classList.add('hidden');
    this.loseScreen.classList.add('hidden');
    this.winTime.textContent = clockText(seconds);
    this.winScore.textContent = String(scoreOf(crystals, seconds));
    this.winScreen.classList.remove('hidden');
  }

  showLose(seconds, crystals, detail) {
    this.root.classList.add('hidden');
    this.titleScreen.classList.add('hidden');
    this.winScreen.classList.add('hidden');
    this.loseTime.textContent = clockText(seconds);
    this.loseCrystals.textContent = `${crystals} / ${CRYSTALS}`;
    this.loseDetail.textContent = detail;
    this.loseScreen.classList.remove('hidden');
  }
}

/** Darken (or lighten, for a positive amount) a #rrggbb colour by `amount` per channel. */
function shade(hex, amount) {
  const value = parseInt(hex.slice(1), 16);
  const r = Math.max(0, Math.min(255, (value >> 16) + amount));
  const g = Math.max(0, Math.min(255, ((value >> 8) & 255) + amount));
  const b = Math.max(0, Math.min(255, (value & 255) + amount));
  return `rgb(${r}, ${g}, ${b})`;
}

// Authored in this session.
