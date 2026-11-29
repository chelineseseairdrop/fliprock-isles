// The entry point: paint the textures, build the game, hide the loading veil and run the frame loop.
// A `?shot=` query stages one of the canned screenshots and freezes the frame once it has settled, so
// the capture is deterministic. Without it the game runs normally, pauses when the tab is hidden, and
// resizes with the window.
import { buildTextures } from './textures.js';
import { Hud } from './hud.js';
import { Sfx } from './audio.js';
import { Game } from './game.js';
import { stageShot } from './shots.js';

const canvas = document.getElementById('view');
const boot = document.getElementById('boot');
const params = new URLSearchParams(window.location.search);
const shotName = params.get('shot');
const staging = shotName !== null && shotName !== '';

if (staging) {
  // A staging run has no loading veil and no entrance animations: the frame must be final.
  document.documentElement.classList.add('staging');
  if (boot !== null) boot.style.display = 'none';
}

const textures = buildTextures();
const hud = new Hud(textures);
const sfx = new Sfx();
const game = new Game({ canvas, textures, hud, sfx });
window.fliprock = game;

// How many frames this staged scene wants before it is considered settled.
const settleFrames = staging ? stageShot(shotName, game) : 0;

let last = performance.now();
let stageFrame = 0;
let frozen = false;
let hidden = false;

function resize() {
  game.resize(window.innerWidth, window.innerHeight);
}
window.addEventListener('resize', resize);
window.addEventListener('blur', () => game.input.clear());
resize();

function finishBoot() {
  if (boot === null) return;
  boot.classList.add('done');
  window.setTimeout(() => {
    boot.style.display = 'none';
  }, 560);
}

function ready() {
  if (staging) {
    window.__shotReady = true;
  } else {
    window.__ready = true;
  }
}

/**
 * One animation frame. A staged shot counts down `settleFrames` and then stops drawing entirely, so
 * the capture cannot catch a half-settled particle or a camera still rolling over.
 */
function loop(now) {
  const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
  last = now;
  if (frozen || hidden) {
    if (!frozen) window.requestAnimationFrame(loop);
    return;
  }
  game.frame(dt);
  game.render();
  if (staging) {
    stageFrame += 1;
    if (stageFrame >= settleFrames) {
      frozen = true;
      // The last frame is drawn again after freezing, so nothing is left half-written.
      game.render();
      ready();
      return;
    }
  } else if (stageFrame === 0) {
    stageFrame = 1;
    ready();
  }
  window.requestAnimationFrame(loop);
}

// Keep the clock honest when the player tabs away: nothing should jump when they come back.
document.addEventListener('visibilitychange', () => {
  hidden = document.hidden;
  last = performance.now();
  if (!hidden) game.input.clear();
});

// Draw one frame immediately so the canvas is never blank behind the loading veil.
game.frame(0);
game.render();
window.requestAnimationFrame(loop);
if (!staging) window.setTimeout(finishBoot, 120);

// Authored in this session.
// R2 retry: re-authored by Freebuff session 12.
