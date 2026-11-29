// The game itself: builds the scene, owns the run's state machine, and turns input into walking,
// breaking, placing, gravity flips and shard pickups. It also draws the shards, the flip pads and the
// block highlight, and drives the slow camera orbits behind the title and end screens.
import * as THREE from 'three';
import {
  BLOCKS,
  CRYSTALS,
  GRAVITY_DOWN,
  GRAVITY_UP,
  HOTBAR,
  PAD,
  PICKUP_RADIUS,
  PLAYER,
  RUN,
  SCORE,
  SEED,
  SAND,
  WORLD,
} from './config.js';
import { World } from './world.js';
import { Environment } from './sky.js';
import { Player } from './player.js';
import { Particles } from './particles.js';
import { Input } from './input.js';
import { Hud } from './hud.js';
import { Sfx } from './audio.js';

// The title camera sits south-east of the isles — the sun's side, so the meadow is lit rather than a
// silhouette — and low enough that the cloud sea shows under the island and the sky island hangs in
// the top of the frame.
const TITLE_CAMERA = {
  center: new THREE.Vector3(WORLD.CX + 3, 40, WORLD.CZ - 2),
  radius: 86,
  height: 4,
  speed: 0.075,
};

const CRYSTAL_GEOMETRY = new THREE.OctahedronGeometry(0.62, 0);

export class Game {
  constructor({ canvas, textures, hud, sfx }) {
    this.canvas = canvas;
    this.textures = textures;

    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    // Nothing in the world moves on its own, so the shadow map is redrawn only after an edit.
    this.renderer.shadowMap.autoUpdate = false;
    this.renderer.shadowMap.needsUpdate = true;

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(74, 16 / 9, 0.08, 780);
    this.camera.rotation.order = 'YXZ';

    this.env = new Environment(this.scene, textures);
    this.world = new World(this.scene, textures, SEED);
    this.player = new Player(this.camera, this.world);
    this.particles = new Particles(this.scene, textures);
    this.hud = hud || new Hud(textures);
    this.sfx = sfx || new Sfx();

    this.crystalGroup = new THREE.Group();
    this.crystalGroup.name = 'crystals';
    this.scene.add(this.crystalGroup);
    this.crystalViews = [];

    this.padGroup = new THREE.Group();
    this.padGroup.name = 'flip-pads';
    this.scene.add(this.padGroup);
    this.padViews = [];

    this.highlight = new THREE.LineSegments(
      new THREE.EdgesGeometry(new THREE.BoxGeometry(1.006, 1.006, 1.006)),
      new THREE.LineBasicMaterial({ color: '#ffe6a6', transparent: true, opacity: 0.9 }),
    );
    this.highlight.visible = false;
    this.scene.add(this.highlight);

    this.state = 'title';
    this.time = 0;
    this.clock = 0;
    this.score = 0;
    this.taken = 0;
    this.flipCount = 0;
    this.timeBonus = 0;
    this.selected = 0;
    this.breakCooldown = 0;
    this.placeCooldown = 0;
    this.padCooldown = 0;
    this.fovTarget = 74;
    this.cinematic = { angle: 0 };
    this.aimed = null;
    this.glintTimer = 0;
    this.landFlash = 0;
    this.tickTimer = 0;

    this.input = new Input(canvas, {
      onLockChange: (locked) => this.lockedChange(locked),
      onPause: () => this.hud.toast('Paused — click the world to keep playing', 2400),
    });

    this.player.reset(0, 0, 0, 0, 0);
    this.spawnPlayer();
    this.buildCrystals();
    this.buildPads();
    this.resize(window.innerWidth, window.innerHeight);

    const play = document.getElementById('playButton');
    if (play !== null) play.addEventListener('click', () => this.start());
    const winRestart = document.getElementById('winRestart');
    if (winRestart !== null) winRestart.addEventListener('click', () => this.restart());
    const loseRestart = document.getElementById('loseRestart');
    if (loseRestart !== null) loseRestart.addEventListener('click', () => this.restart());
    const mute = document.getElementById('muteButton');
    if (mute !== null) mute.addEventListener('click', () => this.toggleMute());

    this.showTitle();
  }

  /** Where a new run begins: the meadow's south side, looking north at the hanging island. */
  spawnPlayer() {
    const x = WORLD.CX + 3;
    const z = WORLD.CZ + 14;
    const top = this.world.meadowTop(x, z);
    const y = (top < 0 ? WORLD.GROUND_TOP : top) + 1 + PLAYER.halfHeight + 0.02;
    this.player.reset(x + 0.5, y, z + 0.5, 0.12, 0.02);
  }

  /** Build one view per shard: a faceted crystal, a soft halo, a light shaft and maybe a point light. */
  buildCrystals() {
    for (const child of [...this.crystalGroup.children]) this.crystalGroup.remove(child);
    this.crystalViews = [];
    for (const crystal of this.world.crystals) {
      const group = new THREE.Group();
      group.position.set(crystal.x, crystal.y, crystal.z);
      const shard = new THREE.Mesh(
        CRYSTAL_GEOMETRY,
        new THREE.MeshStandardMaterial({
          color: '#b6f8ff',
          emissive: '#38d3ee',
          emissiveIntensity: 0.5,
          metalness: 0.1,
          roughness: 0.2,
          transparent: true,
          opacity: 0.95,
        }),
      );
      shard.scale.set(0.8, 1.9, 0.8);
      group.add(shard);

      const halo = new THREE.Sprite(new THREE.SpriteMaterial({
        map: this.textures.glow,
        color: '#a8f7ff',
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        opacity: 0.18,
      }));
      halo.scale.setScalar(2.5);
      group.add(halo);

      // The shaft of light hangs from a sky shard and stands up from a meadow one.
      const beam = new THREE.Sprite(new THREE.SpriteMaterial({
        map: this.textures.beam,
        color: crystal.sky ? '#b4f6ff' : '#dcfaff',
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        opacity: 0.14,
      }));
      beam.center.set(0.5, crystal.sky ? 1 : 0);
      beam.scale.set(1.6, crystal.sky ? 9 : 15, 1);
      group.add(beam);
      this.particles.addBeam(beam);

      if (!crystal.sky) {
        const light = new THREE.PointLight('#86edff', 4.5, 14, 2);
        light.position.set(0, 0.4, 0);
        group.add(light);
      }
      this.crystalGroup.add(group);
      this.crystalViews.push({ crystal, group, shard, halo, beam, baseY: crystal.y });
    }
  }

  /** Build one painted ring per flip pad, lying flat on whichever floor it belongs to. */
  buildPads() {
    for (const child of [...this.padGroup.children]) this.padGroup.remove(child);
    this.padViews = [];
    const geometry = new THREE.PlaneGeometry(2.9, 2.9);
    for (const pad of this.world.pads) {
      const up = pad.floor === 'sky';
      const material = new THREE.MeshBasicMaterial({
        map: up ? this.textures.padUp : this.textures.padDown,
        transparent: true,
        depthWrite: false,
        opacity: 0.92,
        side: THREE.DoubleSide,
      });
      const ring = new THREE.Mesh(geometry, material);
      // A sky pad is painted on the island's underside, so it faces down.
      ring.rotation.x = up ? Math.PI / 2 : -Math.PI / 2;
      ring.position.set(pad.x, pad.y + (up ? -0.04 : 0.04), pad.z);
      this.padGroup.add(ring);
      this.padViews.push({ pad, ring, up, phase: pad.x * 0.6 + pad.z * 0.4 });
    }
  }

  /** Throw away the shard views' materials before they are rebuilt. */
  disposeCrystals() {
    for (const view of this.crystalViews) {
      for (const child of view.group.children) {
        if (child.material !== undefined && child.material !== null) child.material.dispose();
      }
    }
    for (const child of [...this.crystalGroup.children]) this.crystalGroup.remove(child);
    this.crystalViews = [];
  }

  /** Throw away the pad ring materials before they are rebuilt. */
  disposePads() {
    for (const view of this.padViews) view.ring.material.dispose();
    for (const child of [...this.padGroup.children]) this.padGroup.remove(child);
    this.padViews = [];
  }

  /** Rebuild the isles, the shards, the pads and the player from the seed: a fresh run. */
  rebuild() {
    this.disposeCrystals();
    this.disposePads();
    this.world.dispose();
    this.world = new World(this.scene, this.textures, SEED);
    this.player.world = this.world;
    this.spawnPlayer();
    this.buildCrystals();
    this.buildPads();
    this.renderer.shadowMap.needsUpdate = true;
  }

  /** The run's counters back to zero; the isles are rebuilt so every pedestal is whole again. */
  beginRun() {
    this.hud.showScreen(null);
    this.hud.showHud(true);
    this.hud.setSelected(this.selected);
    this.hud.setGravity(this.player.gravity);
    this.hud.setCrystals(0, CRYSTALS);
    this.hud.setScore(0);
    this.hud.setTimer(0, RUN.timeLimit);
    this.hud.setObjective(`Find all ${CRYSTALS} skyshards — three in the meadow, three under the sky island.`);
    this.particles.clear();
  }

  /** Start (or restart) from the title screen. */
  start() {
    this.sfx.unlock();
    this.rebuild();
    this.state = 'play';
    this.time = 0;
    this.score = 0;
    this.taken = 0;
    this.flipCount = 0;
    this.timeBonus = 0;
    this.breakCooldown = 0;
    this.placeCooldown = 0;
    this.padCooldown = 0;
    this.tickTimer = 0;
    this.fovTarget = 74;
    this.camera.fov = 74;
    this.camera.updateProjectionMatrix();
    this.player.land();
    this.beginRun();
    this.hud.toast('WASD to walk · G to flip gravity · step on an ember pad', 2900);
    this.input.requestLock();
    this.sfx.play('ui');
  }

  /** Restart from a win or lose screen without going back to the title. */
  restart() {
    this.sfx.unlock();
    this.sfx.play('ui');
    this.start();
  }

  /** The title pose: no HUD, a slow orbit over the meadow with the sky island overhead. */
  showTitle() {
    this.state = 'title';
    this.hud.showScreen('title');
    this.hud.showHud(false);
    this.hud.showPointerHint(false);
    this.highlight.visible = false;
    this.cinematic.angle = -0.55;
    this.applyTitleCamera(0);
  }

  applyTitleCamera(dt) {
    const angle = this.cinematic.angle;
    const center = TITLE_CAMERA.center;
    this.camera.position.set(
      center.x + Math.cos(angle) * TITLE_CAMERA.radius,
      center.y + TITLE_CAMERA.height + Math.sin(this.clock * 0.25) * 2.2,
      center.z + Math.sin(angle) * TITLE_CAMERA.radius,
    );
    this.camera.lookAt(center.x, center.y - 7, center.z);
    this.camera.fov = 56;
    this.camera.updateProjectionMatrix();
    if (dt > 0) this.cinematic.angle += dt * TITLE_CAMERA.speed;
  }

  /** Free the pointer when the player leaves, and let go of every held key with it. */
  lockedChange(locked) {
    if (this.state !== 'play') {
      this.hud.showPointerHint(false);
      return;
    }
    this.hud.showPointerHint(!locked);
    if (!locked) this.input.clear();
  }

  toggleMute() {
    const on = this.sfx.toggle();
    this.hud.toast(on ? 'Sound on' : 'Sound off', 1400);
    const button = document.getElementById('muteButton');
    if (button !== null) button.classList.toggle('muted', !on);
  }

  /** Count one collected shard, and finish the run when the last one is taken. */
  collect(crystal) {
    crystal.taken = true;
    this.taken += 1;
    this.score += SCORE.perCrystal;
    const view = this.crystalViews.find((v) => v.crystal === crystal);
    if (view !== undefined) view.group.visible = false;
    this.particles.crystalBurst(crystal.x, crystal.y, crystal.z);
    this.hud.setCrystals(this.taken, CRYSTALS);
    this.hud.setScore(this.score);
    this.sfx.play('pickup');
    const left = CRYSTALS - this.taken;
    if (left > 0) {
      const where = crystal.sky ? 'under the sky island' : 'in the meadow';
      this.hud.toast(`Skyshard ${this.taken}/${CRYSTALS} — ${left} left, ${where}`, 2000);
      this.hud.setObjective(left === 1
        ? 'One shard left. The last one tells you which sky to search.'
        : `${left} skyshards still hidden — flip gravity and search the other island.`);
    } else {
      this.win();
    }
  }

  /** Finish the run: freeze the clock, score the time bonus and pull back for the card. */
  win() {
    this.state = 'win';
    const seconds = this.time;
    const bonus = Math.max(0, Math.round(SCORE.timeBonusCap - seconds * SCORE.timePenaltyPerSecond));
    this.score += bonus;
    this.timeBonus = bonus;
    this.input.exitLock();
    this.hud.showHud(false);
    this.hud.showScreen(null);
    this.highlight.visible = false;
    this.hud.showWin({ time: seconds, score: this.score, crystals: this.taken, total: CRYSTALS });
    const bonusEl = document.getElementById('winBonus');
    if (bonusEl !== null) bonusEl.textContent = `+${bonus.toLocaleString('en-US')} time bonus`;
    const flipsEl = document.getElementById('winFlips');
    if (flipsEl !== null) flipsEl.textContent = String(this.flipCount);
    this.cinematic.angle = this.player.yaw + Math.PI;
    this.particles.celebrate(this.camera.position.clone());
    this.sfx.play('win');
  }

  /** End the run badly, with a reason the lose card can explain. */
  lose(reason) {
    if (this.state !== 'play') return;
    this.state = 'lose';
    this.input.exitLock();
    this.hud.showHud(false);
    this.hud.showScreen(null);
    this.highlight.visible = false;
    this.hud.showLose({ reason, crystals: this.taken, total: CRYSTALS, time: this.time });
    this.sfx.play('lose');
    this.cinematic.angle = this.player.yaw + Math.PI;
  }

  /** Break the block under the crosshair, if one is in reach. */
  breakBlock() {
    if (this.breakCooldown > 0) return false;
    const hit = this.player.raycast();
    if (hit === null) return false;
    const id = this.world.get(hit.x, hit.y, hit.z);
    if (id === 0) return false;
    this.breakCooldown = 0.17;
    this.world.set(hit.x, hit.y, hit.z, 0);
    this.particles.blockBurst(hit.x + 0.5, hit.y + 0.5, hit.z + 0.5, BLOCKS[id].color);
    this.sfx.play('break');
    return true;
  }

  /** Place the selected block against the face in view. */
  placeBlock() {
    if (this.placeCooldown > 0) return false;
    const hit = this.player.raycast();
    if (hit === null) return false;
    const x = hit.x + hit.nx;
    const y = hit.y + hit.ny;
    const z = hit.z + hit.nz;
    if (!this.world.inBounds(x, y, z) || this.world.get(x, y, z) !== 0) return false;
    // Never wall yourself in: the new block has to stay out of the player's own box.
    const body = this.player.position;
    const overlapsX = Math.abs(body.x - (x + 0.5)) < PLAYER.halfWidth + 0.5;
    const overlapsY = Math.abs(body.y - (y + 0.5)) < PLAYER.halfHeight + 0.5;
    const overlapsZ = Math.abs(body.z - (z + 0.5)) < PLAYER.halfWidth + 0.5;
    if (overlapsX && overlapsY && overlapsZ) return false;
    const id = HOTBAR[this.selected];
    this.placeCooldown = 0.17;
    this.world.set(x, y, z, id, id === SAND);
    this.particles.placePuff(x + 0.5, y + 0.5, z + 0.5, 7);
    this.sfx.play('place');
    return true;
  }

  /**
   * Turn gravity over: the launch, the camera roll and the ring of sparks all start here. `source`
   * says what asked for it, so a pad can use its own sound and a gentler launch.
   */
  flip(source = 'key') {
    this.player.flip(source === 'pad' ? 2.6 : 3.4);
    this.flipCount += 1;
    this.score += SCORE.flipBonus;
    this.hud.setScore(this.score);
    this.particles.flipBurst(
      this.player.position.x,
      this.player.position.y,
      this.player.position.z,
      this.player.gravity,
    );
    this.sfx.play(source === 'pad' ? 'pad' : 'flip');
    this.hud.setGravity(this.player.gravity);
    this.fovTarget = this.player.gravity === GRAVITY_UP ? 84 : 74;
    this.padCooldown = PAD.cooldown;
    this.hud.toast(
      this.player.gravity === GRAVITY_UP
        ? 'Gravity up — the sky island is your floor now'
        : 'Gravity down — back to the meadow',
      1900,
    );
  }

  /** Select a hotbar slot; wheel steps of ±1000 move one slot at a time. */
  selectSlot(steps) {
    const count = HOTBAR.length;
    if (Math.abs(steps) >= 1000) {
      this.selected = (this.selected + (steps > 0 ? 1 : -1) + count) % count;
    } else if (steps >= 0) {
      this.selected = steps % count;
    }
    this.hud.setSelected(this.selected);
    this.hud.toast(BLOCKS[HOTBAR[this.selected]].name, 850);
  }

  /** One frame: simulation and camera. `dt` is already clamped by the caller. */
  frame(dt) {
    this.clock += dt;
    this.env.update(dt, this.clock);
    this.particles.gravitySign = this.player.gravity;

    if (this.state === 'play') {
      const actions = this.input.takeActions();
      const look = this.input.takeLook();
      if (look.x !== 0 || look.y !== 0) this.player.look(look.x, look.y);
      const select = this.input.takeSelect();
      if (select !== 0) this.selectSlot(select);
      if (actions.flip) this.flip('key');
      if (actions.mute) this.toggleMute();
      // The run's own clock only advances while the pointer is captured, so a paused tab is safe.
      const running = this.input.locked;
      if (running) {
        this.time += dt;
        this.player.step(dt, this.input.move());
        this.breakCooldown -= dt;
        this.placeCooldown -= dt;
        this.padCooldown -= dt;
        if (actions.break) this.breakBlock();
        if (actions.place) this.placeBlock();
        if (this.player.landed > 0.55 && this.landFlash <= 0) {
          this.landFlash = 0.4;
          this.particles.placePuff(
            this.player.position.x,
            this.player.position.y - this.player.gravity * 0.8,
            this.player.position.z,
            5,
          );
          this.sfx.play('land');
        }
        this.checkPads();
        this.checkClock(dt);
        this.checkPickups();
        this.checkBounds();
        this.hud.setTimer(this.time, RUN.timeLimit);
        this.hud.setScore(this.score);
      }
      this.landFlash -= dt;
      this.player.updateCamera(dt);
      this.world.tickLoose(dt, this.player.gravity);
      this.hud.setCompass(this.player.yaw);
      this.hud.setGravity(this.player.gravity);
      this.updateAim();
      this.camera.fov += (this.fovTarget - this.camera.fov) * Math.min(1, dt * 5);
      this.camera.updateProjectionMatrix();
    } else if (this.state === 'title') {
      this.applyTitleCamera(dt);
    } else {
      // Behind the win and lose cards the camera drifts, so the isles stay in view.
      this.cinematic.angle += dt * 0.06;
      const center = new THREE.Vector3(
        this.player.position.x,
        this.player.position.y + 2,
        this.player.position.z,
      );
      this.camera.position.set(
        center.x + Math.cos(this.cinematic.angle) * 17,
        center.y + 7 + Math.sin(this.clock * 0.4) * 1.1,
        center.z + Math.sin(this.cinematic.angle) * 17,
      );
      this.camera.lookAt(center);
      this.camera.rotation.z = 0;
      this.camera.fov += (68 - this.camera.fov) * Math.min(1, dt * 2);
      this.camera.updateProjectionMatrix();
      if (this.state === 'win') this.particles.confettiTrickle(this.camera.position, dt);
    }

    if (this.world.rebuildDirty()) this.renderer.shadowMap.needsUpdate = true;
    this.particles.update(dt, this.clock);
    this.animateCrystals(dt);
    this.animatePads();
    this.hud.tick(dt);
  }

  /** Fire a pad if the player is standing on one that matches the way gravity already points. */
  checkPads() {
    if (this.padCooldown > 0 || !this.player.grounded) return;
    const feet = this.player.feetY();
    for (const pad of this.world.pads) {
      const wantsUp = pad.floor === 'sky';
      if ((wantsUp ? GRAVITY_UP : GRAVITY_DOWN) !== this.player.gravity) continue;
      if (Math.abs(feet - pad.y) > 0.45) continue;
      const dx = pad.x - this.player.position.x;
      const dz = pad.z - this.player.position.z;
      if (dx * dx + dz * dz > PAD.radius * PAD.radius) continue;
      this.particles.padBurst(pad.x, pad.y, pad.z, wantsUp);
      this.flip('pad');
      return;
    }
  }

  /** The run's clock: it counts up, and the sky closes the run when the limit is spent. */
  checkClock(dt) {
    const left = RUN.timeLimit - this.time;
    if (left <= 0) {
      this.lose('The sky closed over the isles, and the six shards stayed where they were.');
      return;
    }
    if (left <= RUN.warnAt) {
      this.tickTimer += dt;
      if (this.tickTimer >= 1) {
        this.tickTimer = 0;
        this.sfx.play('tick');
      }
    }
  }

  /** Bob and spin the shards, pulse their halos, and let the free ones glint now and then. */
  animateCrystals(dt) {
    for (const view of this.crystalViews) {
      if (view.crystal.taken) continue;
      const t = this.clock * 1.35 + view.crystal.phase;
      view.group.position.y = view.baseY + Math.sin(t) * 0.16;
      view.shard.rotation.y += dt * 0.85;
      view.shard.rotation.x = Math.sin(t * 0.6) * 0.12;
      view.halo.scale.setScalar(2.8 + Math.sin(t * 1.7) * 0.22);
      view.beam.material.opacity = 0.12 + 0.06 * Math.sin(t * 1.9);
    }
    if (this.state !== 'play') return;
    this.glintTimer += dt;
    if (this.glintTimer < 0.12) return;
    this.glintTimer = 0;
    for (const view of this.crystalViews) {
      if (view.crystal.taken) continue;
      // Only shards the camera could actually see get the idle sparkle.
      if (this.camera.position.distanceTo(view.group.position) > 48) continue;
      this.particles.crystalIdle(view.crystal.x, view.crystal.y, view.crystal.z);
    }
  }

  /** Let each pad breathe, so it reads as a live thing on the ground. */
  animatePads() {
    for (const view of this.padViews) {
      const t = this.clock * 1.9 + view.phase;
      view.ring.material.opacity = 0.74 + 0.2 * (0.5 + 0.5 * Math.sin(t));
      const scale = 1 + 0.02 * Math.sin(t * 1.3);
      view.ring.scale.set(scale, scale, 1);
    }
  }

  /** Take every shard the player is close enough to touch. */
  checkPickups() {
    for (const crystal of this.world.crystals) {
      if (crystal.taken) continue;
      const dx = crystal.x - this.player.position.x;
      const dy = crystal.y - this.player.position.y;
      const dz = crystal.z - this.player.position.z;
      if (dx * dx + dy * dy + dz * dz < PICKUP_RADIUS * PICKUP_RADIUS) this.collect(crystal);
    }
  }

  /** Falling off either side of the isles ends the run. */
  checkBounds() {
    if (this.player.position.y < PLAYER.voidFloor) {
      this.lose('You fell between the isles, down into the cloud sea.');
    } else if (this.player.position.y > PLAYER.voidCeiling) {
      this.lose('You drifted up past the sky island and out of reach.');
    }
  }

  /** Keep the block highlight on whatever the crosshair is over. */
  updateAim() {
    const hit = this.player.raycast();
    this.aimed = hit;
    if (hit === null) {
      this.highlight.visible = false;
      this.hud.setAiming(false);
      return;
    }
    this.highlight.visible = true;
    this.highlight.position.set(hit.x + 0.5, hit.y + 0.5, hit.z + 0.5);
    this.hud.setAiming(true);
  }

  /** Take the renderer and camera with the window. */
  resize(width, height) {
    const w = Math.max(1, width);
    const h = Math.max(1, height);
    this.renderer.setSize(w, h, true);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  render() {
    this.renderer.render(this.scene, this.camera);
  }
}

// Authored in this session.
// R2 retry: re-authored by Freebuff session 12.
