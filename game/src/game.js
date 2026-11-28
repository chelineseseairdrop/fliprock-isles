// The game itself: builds the scene, owns the run's state (title, play, win, lose), routes input into
// breaking, placing and flipping gravity, and animates the crystals, particles and camera each frame.
import * as THREE from 'three';
import { buildTextures } from './textures.js';
import { Environment, SUN_DIRECTION } from './sky.js';
import { World, SKY_ISLE } from './world.js';
import { Player } from './player.js';
import { Input } from './input.js';
import { Sfx } from './audio.js';
import { Hud, clockText, scoreOf } from './hud.js';
import { BurstPool, Confetti, DustMotes } from './particles.js';
import {
  AIR,
  BLOCKS,
  CRYSTALS,
  GRAVITY_DOWN,
  GRAVITY_UP,
  HOTBAR,
  PICKUP_RADIUS,
  PLAYER,
  SAND,
  SEED,
  WORLD,
  isSolid,
} from './config.js';

const GOLD = 0xffd479;
const CYAN = 0x6ff2ff;

export class Game {
  constructor(canvas, options = {}) {
    this.canvas = canvas;
    this.seed = options.seed ?? SEED;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
    this.renderer.setSize(window.innerWidth, window.innerHeight, false);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.06;

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(62, window.innerWidth / window.innerHeight, 0.1, 760);
    this.camera.rotation.order = 'YXZ';

    this.textures = buildTextures();
    this.environment = new Environment(this.scene, this.textures);
    this.world = new World(this.scene, this.textures, this.seed);
    this.player = new Player(this.camera, this.world);
    this.dust = new DustMotes(this.scene, this.textures.mote, this.seed);
    this.bursts = new BurstPool(this.scene, this.textures.spark);
    this.confetti = new Confetti(this.scene);
    this.hud = new Hud();
    this.sfx = new Sfx();
    this.input = new Input(canvas);

    this.mode = 'title';
    this.cameraMode = 'title';
    this.titleAngle = 2.35;
    this.elapsed = 0;
    this.clock = 0;
    this.collected = 0;
    this.selected = 0;
    this.shotMode = false;
    this.spawn = this.findSpawn();
    this.cinematic = { position: new THREE.Vector3(), target: new THREE.Vector3(), roll: 0, drift: 0 };
    this.crystalObjects = this.buildCrystals();
    this.bindInput();
    this.resetRun();
    this.hud.showTitle();
    this.hud.setHotbar(0);
  }

  /** A flat, open patch of meadow to start on. */
  findSpawn() {
    const x = WORLD.CX;
    const z = WORLD.CZ + 16;
    const top = this.world.surfaceY(x, z);
    return new THREE.Vector3(x + 0.5, (top < 0 ? WORLD.GROUND_TOP : top) + 1 + PLAYER.halfHeight, z + 0.5);
  }

  /** The six crystal meshes: a spinning octahedron, a soft glow sprite and a small cool light. */
  buildCrystals() {
    const geometry = new THREE.OctahedronGeometry(0.46, 0);
    const objects = [];
    for (const crystal of this.world.crystals) {
      const group = new THREE.Group();
      group.position.set(crystal.x, crystal.y, crystal.z);
      const material = new THREE.MeshStandardMaterial({
        color: '#b7fbff',
        emissive: '#37d8ee',
        emissiveIntensity: 1.9,
        roughness: 0.12,
        metalness: 0.15,
        flatShading: true,
      });
      const mesh = new THREE.Mesh(geometry, material);
      mesh.scale.set(1, 1.4, 1);
      group.add(mesh);
      const sprite = new THREE.Sprite(new THREE.SpriteMaterial({
        map: this.textures.spark,
        color: '#9ff6ff',
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }));
      sprite.scale.setScalar(3.1);
      group.add(sprite);
      const light = new THREE.PointLight('#5ee6f6', 7, 9, 2);
      group.add(light);
      this.scene.add(group);
      objects.push({ crystal, group, mesh, sprite, light, material });
    }
    return objects;
  }

  /** Wire the input events to the game's actions. */
  bindInput() {
    const input = this.input;
    input.on('look', (dx, dy) => {
      if (this.mode === 'play' && this.cameraMode === 'player') this.player.look(dx, dy);
    });
    input.on('break', () => this.breakBlock());
    input.on('place', () => this.placeBlock());
    input.on('flip', () => this.flipGravity());
    input.on('restart', () => {
      if (this.mode === 'win' || this.mode === 'lose') this.restart();
    });
    input.on('select', (index) => {
      this.selected = index;
      this.hud.setHotbar(index);
      this.hud.toastMessage(BLOCKS[HOTBAR[index]].name, 1.2);
    });
    input.on('scroll', (step) => {
      this.selected = (this.selected + step + HOTBAR.length) % HOTBAR.length;
      this.hud.setHotbar(this.selected);
    });
    input.on('lockchange', (locked) => {
      if (!locked && this.mode === 'play' && !this.shotMode) this.hud.toastMessage('Click to keep playing', 2.6);
    });
    document.getElementById('playButton').addEventListener('click', () => this.start());
    document.getElementById('winRestart').addEventListener('click', () => this.restart());
    document.getElementById('loseRestart').addEventListener('click', () => this.restart());
    this.canvas.addEventListener('click', () => {
      if (this.mode === 'play' && !this.shotMode) {
        this.sfx.unlock();
        this.input.lock();
      }
    });
    window.addEventListener('resize', () => this.resize());
  }

  resize() {
    this.renderer.setSize(window.innerWidth, window.innerHeight, false);
    this.camera.aspect = window.innerWidth / window.innerHeight;
    this.camera.updateProjectionMatrix();
  }

  /** Put the player back at the spawn and reset the run's counters and crystals. */
  resetRun() {
    this.elapsed = 0;
    this.collected = 0;
    this.selected = 0;
    this.player.reset(this.spawn.x, this.spawn.y, this.spawn.z, Math.PI, -0.06, GRAVITY_DOWN);
    this.player.roll = 0;
    for (const object of this.crystalObjects) {
      object.crystal.taken = false;
      object.group.visible = true;
      object.mesh.position.y = 0;
      object.mesh.rotation.set(0, 0, 0);
    }
    this.hud.setGravity(GRAVITY_DOWN);
    this.hud.setCrystals(0);
    this.hud.setTime(0);
    this.hud.setHotbar(0);
    this.cameraMode = 'player';
    this.confetti.celebrate(0, -9999, 0, 1);
  }

  /** Leave the title screen and begin a run. */
  start() {
    this.sfx.unlock();
    this.resetRun();
    this.mode = 'play';
    this.cameraMode = 'player';
    this.hud.hideTitle();
    this.hud.setVisible(true);
    this.hud.toastMessage('Find the meadow crystals — press G when you are ready to fall up', 4);
    this.input.lock();
    this.renderer.domElement.focus();
  }

  /** Clear the run and start again. */
  restart() {
    this.resetRun();
    this.mode = 'play';
    this.hud.hideTitle();
    this.hud.setVisible(true);
    this.hud.toastMessage('A fresh run — the isles are waiting', 2.2);
    this.input.lock();
  }

  /** Break the block under the crosshair. */
  breakBlock() {
    if (this.mode !== 'play') return;
    const hit = this.player.raycast();
    if (hit === null) return;
    const id = this.world.get(hit.x, hit.y, hit.z);
    if (id === AIR) return;
    const def = BLOCKS[id];
    this.world.set(hit.x, hit.y, hit.z, AIR);
    this.world.rebuildDirty();
    const color = parseInt(def.color.slice(1), 16);
    this.bursts.emit(hit.x + 0.5, hit.y + 0.5, hit.z + 0.5, color, 18, 3.6, 0.8, 1.1);
    this.bursts.emit(hit.x + 0.5, hit.y + 0.5, hit.z + 0.5, 0xfff3d6, 6, 2.4, 0.5, 0.8);
    this.sfx.breakBlock();
  }

  /** Place the selected block against the face under the crosshair. */
  placeBlock() {
    if (this.mode !== 'play') return;
    const hit = this.player.raycast();
    if (hit === null) return;
    const x = hit.x + hit.nx;
    const y = hit.y + hit.ny;
    const z = hit.z + hit.nz;
    if (!this.world.inBounds(x, y, z)) return;
    const there = this.world.get(x, y, z);
    if (there !== AIR && !BLOCKS[there].plant) return;
    if (this.blockOverlapsPlayer(x, y, z)) return;
    const id = HOTBAR[this.selected];
    this.world.set(x, y, z, id);
    this.world.rebuildDirty();
    this.bursts.emit(x + 0.5, y + 0.5, z + 0.5, parseInt(BLOCKS[id].color.slice(1), 16), 8, 2.0, 0.5, 0.9);
    this.sfx.placeBlock();
  }

  /** Would a block at this cell intersect the player's body? */
  blockOverlapsPlayer(x, y, z) {
    const p = this.player.position;
    const hw = PLAYER.halfWidth + 0.02;
    const hh = PLAYER.halfHeight + 0.02;
    return x + 1 > p.x - hw && x < p.x + hw
      && y + 1 > p.y - hh && y < p.y + hh
      && z + 1 > p.z - hw && z < p.z + hw;
  }

  /** Turn gravity over; the player falls up to the sky isle's underside and walks it upside-down. */
  flipGravity() {
    if (this.mode !== 'play') return;
    this.player.flip();
    this.sfx.flip();
    this.hud.setGravity(this.player.gravity);
    const eye = this.player.eyePosition();
    this.bursts.emit(eye.x, eye.y, eye.z, this.player.gravity === GRAVITY_UP ? CYAN : GOLD, 34, 5.2, 0.9, 1.2);
    this.hud.toastMessage(
      this.player.gravity === GRAVITY_UP
        ? 'GRAVITY FLIPPED — the sky isle is your floor now'
        : 'GRAVITY RESTORED — the meadow pulls you home',
      2.6,
    );
  }

  /** The nearest sky-crystal still waiting, for the compass and the HUD objective. */
  nearestCrystal() {
    let best = null;
    for (const crystal of this.world.crystals) {
      if (crystal.taken) continue;
      const dx = crystal.x - this.player.position.x;
      const dz = crystal.z - this.player.position.z;
      const dy = crystal.y - this.player.position.y;
      const distance = Math.sqrt(dx * dx + dy * dy + dz * dz);
      if (best === null || distance < best.distance) best = { crystal, distance, dx, dz, dy };
    }
    return best;
  }

  /** Take any crystal within reach of the player's body. */
  collectCrystals() {
    for (const object of this.crystalObjects) {
      const crystal = object.crystal;
      if (crystal.taken) continue;
      const dx = crystal.x - this.player.position.x;
      const dy = crystal.y - this.player.position.y;
      const dz = crystal.z - this.player.position.z;
      if (Math.hypot(dx, dy, dz) > PICKUP_RADIUS) continue;
      crystal.taken = true;
      object.group.visible = false;
      this.collected += 1;
      this.hud.setCrystals(this.collected);
      this.bursts.emit(crystal.x, crystal.y, crystal.z, CYAN, 30, 4.6, 1.0, 1.3);
      this.bursts.emit(crystal.x, crystal.y, crystal.z, GOLD, 14, 3.0, 0.8, 1.0);
      this.sfx.pickup();
      if (this.collected >= CRYSTALS) this.win();
      else this.hud.toastMessage(`SKY-CRYSTAL ${this.collected} / ${CRYSTALS}`, 2.2);
    }
  }

  /** All six gathered: stop the clock, celebrate, and show the score. */
  win() {
    if (this.mode !== 'play') return;
    this.mode = 'win';
    this.hud.showWin(this.elapsed, this.collected);
    this.input.unlock();
    this.sfx.win();
    const eye = this.player.eyePosition();
    const forward = new THREE.Vector3();
    this.camera.getWorldDirection(forward);
    this.confetti.celebrate(eye.x + forward.x * 7, eye.y + forward.y * 4 + 3, eye.z + forward.z * 7, 20);
  }

  /** The run is over: report how many crystals were found and where the fall ended. */
  lose(reason) {
    if (this.mode !== 'play') return;
    this.mode = 'lose';
    this.hud.showLose(this.elapsed, this.collected, reason);
    this.input.unlock();
    this.sfx.lose();
    this.bursts.emit(this.player.position.x, this.player.position.y, this.player.position.z, 0x8a5cf0, 40, 5, 1.1, 1.1);
  }

  /** Why a fall into the void reads as it does. */
  voidReason() {
    return this.player.gravity === GRAVITY_UP
      ? 'You rose past the sky isle and the stars took you.'
      : 'You fell past the edge of the isles into the dark below.';
  }

  /** A shot may fix the camera and the run state; this keeps a frame stable while it renders. */
  setCinematic(position, target, roll = 0) {
    this.cameraMode = 'cinematic';
    this.cinematic.position.copy(position);
    this.cinematic.target.copy(target);
    this.cinematic.roll = roll;
  }

  /** Point the camera at a world point; used by the title orbit and staged shots. */
  aimCamera(dt) {
    if (this.cameraMode === 'player') {
      this.player.updateCamera(dt);
      return;
    }
    if (this.cameraMode === 'title') {
      const radius = 116;
      const height = 78;
      this.camera.position.set(
        WORLD.CX + Math.cos(this.titleAngle) * radius,
        height,
        WORLD.CZ + Math.sin(this.titleAngle) * radius,
      );
      this.camera.up.set(0, 1, 0);
      this.camera.lookAt(WORLD.CX, 42, WORLD.CZ);
      return;
    }
    this.camera.position.copy(this.cinematic.position);
    this.camera.up.set(0, 1, 0);
    this.camera.lookAt(this.cinematic.target);
    this.camera.rotateZ(this.cinematic.roll);
  }

  /** One frame: advance the world's clocks, physics and animation, then draw. */
  frame(dt) {
    const step = Math.min(dt, 0.05);
    this.clock += step;

    if (this.mode === 'play' && !this.shotMode) {
      this.elapsed += step;
      this.player.step(step, this.input.movement);
      this.world.tickLoose(step, this.player.gravity);
      this.collectCrystals();
      if (this.player.position.y < PLAYER.voidFloor || this.player.position.y > PLAYER.voidCeiling) {
        this.lose(this.voidReason());
      }
    }
    if (this.mode === 'title' && !this.shotMode) this.titleAngle += step * 0.045;

    this.aimCamera(step);
    this.world.rebuildDirty();
    this.environment.update(step, this.clock);
    this.dust.update(step, this.clock);
    this.bursts.update(step, this.player.gravity);
    if (this.mode === 'win') this.confetti.update(step, this.clock);
    this.updateCrystals(step);

    if (this.mode === 'play' || this.mode === 'win' || this.mode === 'lose') {
      this.hud.setTime(this.elapsed);
      this.updateHud();
    }
    this.hud.tickToast(step);
    this.renderer.render(this.scene, this.camera);
  }

  /** Spin, bob and pulse the crystals, and scatter the odd sparkle from each. */
  updateCrystals(dt) {
    for (const object of this.crystalObjects) {
      if (object.crystal.taken) continue;
      object.mesh.rotation.y += dt * 1.1;
      object.mesh.rotation.x = Math.sin(this.clock * 0.8 + object.crystal.phase) * 0.25;
      object.mesh.position.y = Math.sin(this.clock * 1.6 + object.crystal.phase) * 0.16;
      const pulse = 0.9 + Math.sin(this.clock * 2.4 + object.crystal.phase) * 0.16;
      object.material.emissiveIntensity = 1.7 * pulse;
      object.sprite.scale.setScalar(3.0 + Math.sin(this.clock * 2 + object.crystal.phase) * 0.4);
      object.light.intensity = 6.5 * pulse;
      if (Math.random() < dt * 2.2) {
        this.bursts.emit(object.crystal.x, object.crystal.y, object.crystal.z, CYAN, 2, 0.9, 0.9, 0.7);
      }
    }
  }

  /** Refresh the HUD text that depends on where the player stands and what waits. */
  updateHud() {
    const nearest = this.nearestCrystal();
    let objective = 'Collect the six sky-crystals';
    const groundLeft = this.world.crystals.filter((c) => !c.taken && !c.sky).length;
    const skyLeft = this.world.crystals.filter((c) => !c.taken && c.sky).length;
    if (this.collected >= CRYSTALS) objective = 'All six crystals are yours';
    else if (groundLeft > 0) objective = `Find the meadow crystals — ${this.collected} of ${CRYSTALS} taken`;
    else if (skyLeft > 0 && this.player.gravity === GRAVITY_DOWN) objective = 'Flip gravity with G — rise to the sky isle';
    else if (skyLeft > 0) objective = 'Walk the underside and take the hanging crystals';
    this.hud.setObjective(objective);

    const forward = new THREE.Vector3();
    this.camera.getWorldDirection(forward);
    const bearing = (Math.atan2(forward.x, -forward.z) * 180) / Math.PI;
    let marker = null;
    if (nearest !== null) {
      marker = {
        bearing: (Math.atan2(nearest.dx, -nearest.dz) * 180) / Math.PI,
        distance: nearest.distance,
      };
    }
    this.hud.updateCompass(bearing, marker);
    void SUN_DIRECTION;
    void SKY_ISLE;
    void isSolid;
    void scoreOf;
    void clockText;
    void SAND;
  }
}

// Authored in this session.
