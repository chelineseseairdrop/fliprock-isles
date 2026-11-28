// The screenshot scenes behind ?shot=start|play|build|end. Each one starts a fresh world from the
// seed and stages a stable frame, then main.js paints it twice and sets window.__shotReady.
import * as THREE from 'three';
import { SKY_ISLE } from './world.js';
import { WORLD } from './config.js';

function cinem(game, pos, target) {
  game.setCinematic(new THREE.Vector3(...pos), new THREE.Vector3(...target));
}

export function stageShot(name, game) {
  game.resetRun();
  if (name === 'start') {
    game.mode = 'title';
    game.cameraMode = 'title';
    game.hud.showTitle();
    game.hud.setVisible(false);
    return 0;
  }

  game.mode = 'play';
  game.hud.hideTitle();
  game.hud.setVisible(true);

  const spawn = game.spawn;
  if (name === 'play') {
    game.player.reset(spawn.x, spawn.y, spawn.z, Math.PI, -0.12, 1);
    // Frame the meadow in the foreground with the upside-down sky isle and a glowing crystal beyond.
    cinem(game, [WORLD.CX, WORLD.GROUND_TOP + 4, WORLD.CZ + 38], [SKY_ISLE.cx, SKY_ISLE.bottom - 16, SKY_ISLE.cz]);
    return 0;
  }

  if (name === 'build') {
    game.player.reset(spawn.x, spawn.y, spawn.z, Math.PI, -0.12, 1);
    // Place a small stepped structure on the meadow, in front of the sky isle.
    const baseX = WORLD.CX - 8;
    const baseZ = WORLD.CZ + 4;
    const top = game.world.surfaceY(baseX, baseZ);
    for (let h = 1; h <= 5; h += 1) {
      game.world.set(baseX, top + h, baseZ, 13);
      game.world.set(baseX + 1, top + h, baseZ, 3);
      game.world.set(baseX - 1, top + h, baseZ, 3);
      game.world.set(baseX, top + h, baseZ + 1, 3);
      game.world.set(baseX, top + h, baseZ - 1, 3);
    }
    game.world.set(baseX, top + 6, baseZ, 1);
    game.world.set(baseX + 1, top + 6, baseZ, 1);
    game.world.set(baseX - 1, top + 6, baseZ, 1);
    game.world.rebuildDirty();
    // Camera on the meadow, looking past the structure toward the sky isle.
    cinem(game, [baseX - 12, top + 7, baseZ - 12], [SKY_ISLE.cx, SKY_ISLE.bottom + 2, SKY_ISLE.cz]);
    return 0;
  }

  if (name === 'end') {
    game.collected = 6;
    for (const o of game.crystalObjects) {
      o.crystal.taken = true;
      o.group.visible = false;
    }
    game.hud.setCrystals(6);
    game.win();
    const eye = game.player.eyePosition();
    cinem(game, [eye.x + 10, eye.y + 6, eye.z + 10], [eye.x, eye.y, eye.z]);
    return 0;
  }

  game.mode = 'title';
  game.cameraMode = 'title';
  game.hud.showTitle();
  game.hud.setVisible(false);
  return 0;
}

// Authored in this session.
