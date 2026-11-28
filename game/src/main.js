// Boot and the one loop: the game builds the scene, reads input, advances in frames and paints.
// ?seed=N fixes the world. ?shot=start|play|build|end (with &seed=N) stages that scene instead of
// running the loop, paints it twice and sets window.__shotReady for a screenshot.
import * as THREE from 'three';
import { Game } from './game.js';
import { stageShot } from './shots.js';

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : 1337;

const canvas = document.getElementById('view');
const game = new Game(canvas, { seed });

function runShot(name) {
  game.shotMode = true;
  stageShot(name, game);
  let painted = 0;
  function paint() {
    game.frame(1 / 60);
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paint);
}

function runGame() {
  let last = performance.now();
  function frame(now) {
    requestAnimationFrame(frame);
    const dt = Math.min((now - last) / 1000, 0.05);
    last = now;
    game.frame(dt);
  }
  requestAnimationFrame(frame);
}

if (shot) runShot(shot);
else runGame();

// Authored in this session.
