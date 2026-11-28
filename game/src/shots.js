// Canned scenes for the four storefront screenshots: the title, the gravity-flip twist, a build and
// the win card. Each stage puts the camera, the player and the HUD exactly where it wants them and
// returns how many frames to run so drifting particles and camera rolls settle before the capture.
import { BLOCKS, CRYSTALS, EMBER, GRAVITY_UP, PLANK, PICKUP_RADIUS, PLAYER, STONE, WORLD } from './config.js';
import { SKY_ISLE } from './world.js';

/** Point the player's camera at a world position. */
function lookAt(game, x, y, z) {
  const eye = game.player.eyePosition();
  const dx = x - eye.x;
  const dy = y - eye.y;
  const dz = z - eye.z;
  game.player.yaw = Math.atan2(-dx, -dz);
  game.player.pitch = Math.atan2(dy, Math.hypot(dx, dz));
  game.player.updateCamera(1);
}

/** The ground's height at a column, or the meadow's average top when the column is off the isle. */
function groundAt(game, x, z) {
  const top = game.world.surfaceY(x, z);
  return top < 0 ? WORLD.GROUND_TOP : top;
}

/** Raise a stepped stone-and-plank ziggurat on the meadow, following the ground under every column. */
function buildZiggurat(game, cx, cz) {
  const levels = [
    { size: 7, block: PLANK },
    { size: 5, block: STONE },
    { size: 3, block: PLANK },
    { size: 1, block: EMBER },
  ];
  let apex = 0;
  for (let level = 0; level < levels.length; level += 1) {
    const { size, block } = levels[level];
    const half = Math.floor(size / 2);
    for (let dz = -half; dz <= half; dz += 1) {
      for (let dx = -half; dx <= half; dx += 1) {
        const x = cx + dx;
        const z = cz + dz;
        const base = groundAt(game, x, z) + 1;
        game.world.set(x, base + level, z, block);
        apex = Math.max(apex, base + level);
      }
    }
  }
  // Two ember lamps at the front corners, and a plank walkway toward the camera.
  for (const side of [-1, 1]) {
    const x = cx + side * 4;
    const z = cz + 4;
    const base = groundAt(game, x, z) + 1;
    game.world.set(x, base, z, STONE);
    game.world.set(x, base + 1, z, EMBER);
  }
  for (let i = 1; i <= 4; i += 1) {
    const z = cz + 4 + i;
    game.world.set(cx, groundAt(game, cx, z) + 1, z, PLANK);
  }
  game.world.rebuildDirty();
  return apex;
}

/** Stage one screenshot by name; returns the number of frames to settle before capture. */
export function stageShot(name, game) {
  if (name === 'start') {
    game.showTitle();
    game.cinematic.angle = -0.62;
    game.applyTitleCamera(0);
    return 30;
  }

  if (name === 'play') {
    // Stand the player on the sky island's ceiling with gravity up: the meadow hangs overhead.
    const crystal = game.world.crystals.find((c) => c.sky) || game.world.crystals[0];
    const x = crystal.x;
    const z = crystal.z + 6.5;
    const y = SKY_ISLE.bottom - PLAYER.halfHeight - 0.02;
    game.state = 'play';
    game.player.reset(x, y, z, 0, 0, GRAVITY_UP);
    game.hud.showScreen(null);
    game.hud.showHud(true);
    game.hud.showPointerHint(false);
    game.hud.setGravity(GRAVITY_UP);
    game.hud.setSelected(4);
    game.hud.setCrystals(2, CRYSTALS);
    game.hud.setTimer(47);
    game.hud.setObjective('Skyshards hang beneath the sky island too — flip gravity to reach them.');
    game.hud.setCompass(game.player.yaw);
    game.camera.fov = 82;
    game.camera.updateProjectionMatrix();
    lookAt(game, crystal.x, crystal.y - 1.2, crystal.z - 3.5);
    game.player.updateCamera(1);
    game.camera.fov = 82;
    game.camera.updateProjectionMatrix();
    return 40;
  }

  if (name === 'build') {
    const cx = WORLD.CX + 3;
    const cz = WORLD.CZ + 2;
    const apex = buildZiggurat(game, cx, cz);
    const px = cx + 1;
    const pz = cz + 12;
    const groundTop = groundAt(game, px, pz);
    game.state = 'play';
    game.player.reset(px + 0.5, groundTop + 1 + PLAYER.halfHeight + 0.02, pz + 0.5, 0, 0);
    game.player.land();
    game.hud.showScreen(null);
    game.hud.showHud(true);
    game.hud.showPointerHint(false);
    game.hud.setGravity(1);
    game.hud.setSelected(1);
    game.hud.setCrystals(4, CRYSTALS);
    game.hud.setTimer(128);
    game.hud.setObjective('Build a beacon with the blocks you break — then climb it.');
    game.hud.setCompass(game.player.yaw);
    game.camera.fov = 74;
    game.camera.updateProjectionMatrix();
    lookAt(game, cx, apex - 1.2, cz);
    game.player.updateCamera(1);
    return 30;
  }

  if (name === 'end') {
    // A completed run, shown from a low hero angle with the win card over it.
    for (const view of game.crystalViews) view.group.visible = false;
    for (const crystal of game.world.crystals) crystal.taken = true;
    game.state = 'win';
    game.taken = CRYSTALS;
    game.time = 96;
    game.score = CRYSTALS * 500 + Math.max(0, 1200 - 96 * 2);
    game.flipCount = 3;
    game.hud.showHud(false);
    game.hud.showScreen('win');
    game.hud.showWin({
      time: game.time,
      score: game.score,
      crystals: CRYSTALS,
      total: CRYSTALS,
    });
    const bonus = document.getElementById('winBonus');
    if (bonus !== null) bonus.textContent = '+1,008 time bonus';
    const flips = document.getElementById('winFlips');
    if (flips !== null) flips.textContent = '3';
    game.cinematic.angle = 2.3;
    game.particles.celebrate(game.camera.position.clone());
    return 45;
  }

  return 0;
}

/** A tiny helper for the headless harness: is the crystal at `index` visible from the camera? */
export function crystalInView(game, index) {
  const crystal = game.world.crystals[index];
  if (crystal === undefined) return false;
  const view = game.crystalViews[index];
  if (view === undefined) return false;
  const eye = game.camera.position;
  const dx = crystal.x - eye.x;
  const dy = crystal.y - eye.y;
  const dz = crystal.z - eye.z;
  const distance = Math.hypot(dx, dy, dz);
  if (distance > 40 || distance < PICKUP_RADIUS) return false;
  const forward = game.camera.getWorldDirection(game.camera.getWorldDirection(new (Object.getPrototypeOf(game.camera.position).constructor)()));
  return (dx * forward.x + dy * forward.y + dz * forward.z) / distance > 0.4;
}

// Authored in this session.
