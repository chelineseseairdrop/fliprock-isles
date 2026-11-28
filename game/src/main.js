// The entry point: paint the textures, build the game, hide the loading veil and run the frame loop.
// A `?shot=` query stages one of the canned screenshots and freezes the frame once it has settled, so
// the capture is deterministic; without it, the game runs normally and resizes with the window.
import { buildTextures } from './textures.js';
import { Hud } from './hud.js';
import { Sfx } from './audio.js';
import { Game } from './game.js';
import { stageShot } from './shots.js';

const canvas = document.getElementById('view');
const boot = document.getElementById('boot');
const params = new URLSearchParams(window.location.search);
const shotName = params.get('shot');

const t0 = performance.now();
const textures = buildTextures();
console.log('timing textures', Math.round(performance.now() - t0));
const hud = new Hud(textures);
const sfx = new Sfx();
const game = new Game({ canvas, textures, hud, sfx });
console.log('timing game built', Math.round(performance.now() - t0));
window.fliprock = game;

const settleFrames = shotName ? stageShot(shotName, game) : 0;

let last = performance.now();
let stageFrame = 0;
let frozen = false;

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
  }, 620);
}

function ready() {
  if (shotName) {
    window.__shotReady = true;
  } else {
    window.__ready = true;
  }
}

function loop(now) {
  const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
  last = now;
  if (!frozen) {
    game.frame(dt);
    game.render();
    if (shotName) {
      stageFrame += 1;
      if (stageFrame >= settleFrames) {
        frozen = true;
        // Re-stage the camera once more so a settled roll can never drift during the capture.
        game.render();
        ready();
        window.setTimeout(finishBoot, 30);
        return;
      }
    } else {
      ready();
    }
  }
  window.requestAnimationFrame(loop);
}

// Draw one frame immediately so the canvas is never blank behind the loading veil.
game.frame(0);
game.render();
console.log('timing first render', Math.round(performance.now() - t0));
window.requestAnimationFrame(loop);
window.setTimeout(finishBoot, 90);
