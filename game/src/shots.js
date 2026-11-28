// Canned scenes for the four storefront screenshots: the title, the gravity-flip twist, a build on the
// meadow and the win card. Each stage puts the camera, the player and the HUD exactly where it wants
// them, and returns how many frames to run so drifting particles and camera rolls settle before the
// capture.
//
// The build scene is the one that has to be careful. It used to be staged under the sky island, and
// its ziggurat was raised on `World.surfaceY` — which under the sky island is that island's crown,
// thirty blocks above the meadow. The camera then aimed almost straight up, and the shot was a dark
// slab of sky with four floating orbs in it. Everything here that has to stand on the meadow asks
// `meadowTop` instead, and the site is vetted for level, open meadow with no island overhead.
import { CRYSTALS, DIRT, EMBER, GRASS, GRAVITY_UP, PLANK, PLAYER, STONE, WORLD } from './config.js';
import { SKY_ISLE } from './world.js';

/** Where the build scene will look for a site: south of spawn, away from the sky island's shadow. */
const BUILD_SEARCH = { minX: -10, maxX: 12, minZ: 5, maxZ: 16, step: 2 };
/** The lawn the build is levelled onto: this far either side of the centre, and this far in front. */
const LAWN = { halfX: 5, back: 5, front: 15 };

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

/**
 * The MEADOW's height at a column — never the sky island's crown. `surfaceY` returns the topmost solid
 * block in the whole column, which over the build site would be the underside of the sky island; this
 * asks the world for the meadow-only scan instead.
 */
function meadowBase(game, x, z) {
  const top = game.world.meadowTop(x, z);
  return top < 0 ? WORLD.GROUND_TOP : top;
}

/** Put the HUD in its mid-run pose and open the screen for a staged frame. */
function enterPlay(game, gravity) {
  game.state = 'play';
  game.hud.showScreen(null);
  game.hud.showHud(true);
  game.hud.showPointerHint(false);
  game.hud.setGravity(gravity);
}

/**
 * Choose a spot for the staged build: open meadow close enough to spawn to read as the player's own
 * work, with no sky island overhead and room for the structure plus its camera. The meadow rolls too
 * much for any natural patch to be truly level, so candidates are scored on how little they would have
 * to be cut down and on how low they sit; the winner gets a lawn cut for it by `levelLawn`. Ties break
 * toward the nearer, lower site, which keeps the camera looking across grass rather than up a hill.
 */
function pickBuildSite(game) {
  const { CX, CZ } = WORLD;
  const world = game.world;
  let best = null;
  for (let dz = BUILD_SEARCH.minZ; dz <= BUILD_SEARCH.maxZ; dz += BUILD_SEARCH.step) {
    for (let dx = BUILD_SEARCH.minX; dx <= BUILD_SEARCH.maxX; dx += BUILD_SEARCH.step) {
      const x = CX + dx;
      const z = CZ + dz;
      // The middle has to be clean grass, clear of the pads and the meadow shards.
      if (!world.goodMeadowSite(x, z, 0.88)) continue;
      if (world.pads.some((pad) => Math.hypot(pad.x - (x + 0.5), pad.z - (z + 0.5)) < 9)) continue;
      if (world.crystals.some((c) => !c.sky && Math.hypot(c.x - (x + 0.5), c.z - (z + 0.5)) < 9)) continue;
      // The lawn has to sit inside the meadow, so sample its far corners as well as the middle.
      let low = Infinity;
      let high = -Infinity;
      let wet = false;
      for (const [sx, sz] of [[-LAWN.halfX, -LAWN.back], [LAWN.halfX, LAWN.front], [-LAWN.halfX, LAWN.front], [LAWN.halfX, -LAWN.back]]) {
        if (!world.goodMeadowSite(x + sx, z + sz, 0.9)) wet = true;
        const top = meadowBase(game, x + sx, z + sz);
        low = Math.min(low, top);
        high = Math.max(high, top);
      }
      if (wet || high - low > 5) continue;
      // Flatter is better, low is better (so the camera looks across the meadow), near is better.
      const score = (high - low) * 3 + Math.max(0, (high + low) / 2 - WORLD.GROUND_TOP) * 1.4 - Math.hypot(dx, dz) * 0.06;
      if (best === null || score < best.score) best = { x, z, top: Math.round((low + high) / 2), score };
    }
  }
  return best === null ? { x: CX + 3, z: CZ + 12, top: meadowBase(game, CX + 3, CZ + 12) } : best;
}

/**
 * Cut and fill a small rectangular lawn around the build so the ziggurat and the camera stand on one
 * honest level. Only the top layer is written: grass over loam at `baseY`, and everything growing
 * above it cleared away. This is the same thing the player does with the mouse, just staged.
 */
function levelLawn(game, cx, cz, baseY) {
  const world = game.world;
  for (let dz = -LAWN.back; dz <= LAWN.front; dz += 1) {
    for (let dx = -LAWN.halfX; dx <= LAWN.halfX; dx += 1) {
      const x = cx + dx;
      const z = cz + dz;
      for (let y = baseY + 1; y <= baseY + 7; y += 1) {
        if (world.get(x, y, z) !== 0) world.set(x, y, z, 0);
      }
      world.set(x, baseY, z, GRASS);
      world.set(x, baseY - 1, z, DIRT);
    }
  }
  world.rebuildDirty();
}

/**
 * Raise a stepped stone-and-plank ziggurat on the lawn. It returns the y of its apex so the camera can
 * aim at the top of the structure rather than into the sky.
 */
function buildZiggurat(game, cx, cz, baseY) {
  const levels = [
    { size: 7, block: PLANK },
    { size: 5, block: STONE },
    { size: 3, block: PLANK },
    { size: 1, block: EMBER },
  ];
  let apex = baseY + 1;
  for (let level = 0; level < levels.length; level += 1) {
    const { size, block } = levels[level];
    const half = Math.floor(size / 2);
    for (let dz = -half; dz <= half; dz += 1) {
      for (let dx = -half; dx <= half; dx += 1) {
        game.world.set(cx + dx, baseY + 1 + level, cz + dz, block);
        apex = Math.max(apex, baseY + 1 + level);
      }
    }
  }
  // Two ember lantern posts at the front corners of the plaza, and a plank path running out toward
  // the camera, three blocks wide so it reads as a path rather than a stray block.
  for (const side of [-1, 1]) {
    const x = cx + side * 5;
    const z = cz + 5;
    game.world.set(x, baseY + 1, z, STONE);
    game.world.set(x, baseY + 2, z, STONE);
    game.world.set(x, baseY + 3, z, EMBER);
  }
  for (let i = 4; i <= 10; i += 1) {
    for (let dx = -1; dx <= 1; dx += 1) {
      game.world.set(cx + dx, baseY + 1, cz + i, PLANK);
    }
  }
  game.world.rebuildDirty();
  return apex;
}

/** Stage one screenshot by name; returns the number of frames to settle before capture. */
export function stageShot(name, game) {
  if (name === 'start') {
    game.showTitle();
    game.cinematic.angle = 0.9;
    game.applyTitleCamera(0);
    return 12;
  }

  if (name === 'play') {
    // Stand the player on the sky island's ceiling with gravity up: the meadow hangs overhead.
    const crystal = game.world.crystals.find((c) => c.sky) || game.world.crystals[0];
    const x = crystal.x;
    const z = crystal.z + 5.5;
    const y = SKY_ISLE.bottom - PLAYER.halfHeight - 0.02;
    enterPlay(game, GRAVITY_UP);
    game.player.reset(x, y, z, 0, 0, GRAVITY_UP);
    game.hud.setSelected(4);
    game.hud.setCrystals(2, CRYSTALS);
    game.hud.setScore(1000);
    game.hud.setTimer(47);
    game.hud.setObjective('Skyshards hang under the sky island too — flip gravity to walk its ceiling.');
    game.fovTarget = 82;
    game.camera.fov = 82;
    lookAt(game, crystal.x, crystal.y - 2.4, crystal.z - 5);
    game.hud.setCompass(game.player.yaw);
    return 14;
  }

  if (name === 'build') {
    // A levelled lawn on open meadow south of spawn, well clear of the sky island's shadow, with its
    // canopies cut back so the structure reads against grass and sky.
    const site = pickBuildSite(game);
    game.world.clearFoliage(site.x, site.z, LAWN.front + 2);
    levelLawn(game, site.x, site.z, site.top);
    const apex = buildZiggurat(game, site.x, site.z, site.top);
    // The camera stands on the same lawn, thirteen blocks back, so the pitch to the apex stays shallow.
    const pz = site.z + 13;
    enterPlay(game, 1);
    game.player.reset(site.x + 0.5, site.top + 1 + PLAYER.halfHeight + 0.02, pz + 0.5, 0, 0);
    game.player.land();
    game.hud.setSelected(1);
    game.hud.setCrystals(4, CRYSTALS);
    game.hud.setScore(2000);
    game.hud.setTimer(128);
    game.hud.setObjective('Build a beacon with the blocks you break — then climb it.');
    game.fovTarget = 74;
    game.camera.fov = 74;
    lookAt(game, site.x + 0.5, apex - 0.9, site.z + 0.5);
    game.hud.setCompass(game.player.yaw);
    return 10;
  }

  if (name === 'end') {
    // A completed run, shown from a low hero angle with the win card over it.
    for (const view of game.crystalViews) view.group.visible = false;
    for (const crystal of game.world.crystals) crystal.taken = true;
    game.state = 'win';
    game.taken = CRYSTALS;
    game.time = 96;
    game.score = CRYSTALS * 500 + 1200 - 96 * 2;
    game.flipCount = 3;
    game.hud.showHud(false);
    game.hud.showScreen(null);
    game.hud.showWin({ time: game.time, score: game.score, crystals: CRYSTALS, total: CRYSTALS });
    const bonus = document.getElementById('winBonus');
    if (bonus !== null) bonus.textContent = '+1,008 time bonus';
    const flips = document.getElementById('winFlips');
    if (flips !== null) flips.textContent = '3';
    game.cinematic.angle = 1.05;
    game.particles.celebrate(game.camera.position.clone());
    return 14;
  }

  return 0;
}

// Authored in this session.
