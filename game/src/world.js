// The isles themselves: one voxel grid holding a lush ground island, an upside-down sky island above
// it and a few small drifting rocks, generated from a seed and meshed in chunks. It also owns every
// edit the player makes (breaking and placing), the loose sand that falls the way gravity points, and
// the crystals seeded for the player to find.
import * as THREE from 'three';
import {
  AIR,
  BLOCKS,
  CHUNK,
  CRYSTAL_ORE,
  DIRT,
  EMBER,
  FLOWER_BLUE,
  FLOWER_RED,
  GRASS,
  LEAVES,
  LOG,
  PLANK,
  SAND,
  SKYGRASS,
  STONE,
  TUFT,
  WORLD,
  isSolid,
} from './config.js';
import { fbm, hash2, makeRng, randInt } from './rng.js';
import { meshChunk } from './chunkmesher.js';

/** Where the sky island floats: its flat walkable underside, radius and centre. */
export const SKY_ISLE = {
  cx: WORLD.CX + 6,
  cz: WORLD.CZ - 4,
  rx: 17,
  rz: 14,
  bottom: WORLD.SKY_BOTTOM,
};

const CHUNKS_X = Math.ceil(WORLD.W / CHUNK);
const CHUNKS_Z = Math.ceil(WORLD.D / CHUNK);

/** The island's outline: 0 in the middle, 1 at the shore, a noisy wobble on the way. */
function islandField(x, z, cx, cz, rx, rz, seed, wobble = 0.16) {
  const dx = (x - cx) / rx;
  const dz = (z - cz) / rz;
  return Math.sqrt(dx * dx + dz * dz) + (fbm(x * 0.075, z * 0.075, seed, 3) - 0.5) * wobble;
}

export class World {
  constructor(scene, textures, seed) {
    this.scene = scene;
    this.textures = textures;
    this.seed = seed;
    this.width = WORLD.W;
    this.height = WORLD.H;
    this.depth = WORLD.D;
    this.data = new Uint8Array(this.width * this.height * this.depth);
    this.heightMap = new Int16Array(this.width * this.depth).fill(-1);
    this.chunks = new Map();
    this.dirty = new Set();
    this.loose = new Set();
    this.fallTimer = 0;
    this.crystals = [];
    this.group = new THREE.Group();
    this.group.name = 'isles';
    scene.add(this.group);

    this.solidMaterial = new THREE.MeshLambertMaterial({ map: textures.atlas, vertexColors: true });
    this.glowMaterial = new THREE.MeshBasicMaterial({ map: textures.atlas, vertexColors: true });
    this.plantMaterial = new THREE.MeshLambertMaterial({
      map: textures.atlas,
      vertexColors: true,
      alphaTest: 0.45,
      side: THREE.DoubleSide,
    });

    this.generate();
    this.buildAllChunks();
  }

  /** True inside the grid. */
  inBounds(x, y, z) {
    return x >= 0 && z >= 0 && y >= 0 && x < this.width && z < this.depth && y < this.height;
  }

  /** The block at a cell; air outside the grid. */
  get(x, y, z) {
    if (x < 0 || z < 0 || y < 0 || x >= this.width || z >= this.depth || y >= this.height) return AIR;
    return this.data[(y * this.depth + z) * this.width + x];
  }

  /** True when a block hides the face of its neighbour (so the mesher may cull it). */
  isOpaque(x, y, z) {
    const id = this.get(x, y, z);
    return id !== AIR && BLOCKS[id].solid;
  }

  /** True when the player's body would collide here. */
  isBlocking(x, y, z) {
    return isSolid(this.get(x, y, z));
  }

  /** Write a block and mark its chunk (and a neighbour's, on a seam) for remeshing. */
  set(x, y, z, id) {
    if (!this.inBounds(x, y, z)) return;
    this.data[(y * this.depth + z) * this.width + x] = id;
    if (id === SAND) this.loose.add(`${x},${y},${z}`);
    else this.loose.delete(`${x},${y},${z}`);
    this.markDirty(x, z);
    if (y > this.heightMap[z * this.width + x]) this.heightMap[z * this.width + x] = y;
  }

  markDirty(x, z) {
    const cx = Math.floor(x / CHUNK);
    const cz = Math.floor(z / CHUNK);
    this.dirty.add(`${cx},${cz}`);
    if (x % CHUNK === 0 && cx > 0) this.dirty.add(`${cx - 1},${cz}`);
    if (x % CHUNK === CHUNK - 1 && cx < CHUNKS_X - 1) this.dirty.add(`${cx + 1},${cz}`);
    if (z % CHUNK === 0 && cz > 0) this.dirty.add(`${cx},${cz - 1}`);
    if (z % CHUNK === CHUNK - 1 && cz < CHUNKS_Z - 1) this.dirty.add(`${cx},${cz + 1}`);
  }

  /** Rebuild every chunk whose blocks changed since the last call. */
  rebuildDirty() {
    if (this.dirty.size === 0) return;
    for (const key of this.dirty) {
      const [cx, cz] = key.split(',').map(Number);
      this.rebuildChunk(cx, cz);
    }
    this.dirty.clear();
  }

  buildAllChunks() {
    for (let cz = 0; cz < CHUNKS_Z; cz += 1) {
      for (let cx = 0; cx < CHUNKS_X; cx += 1) this.rebuildChunk(cx, cz);
    }
  }

  /** Replace one chunk's three meshes with freshly merged ones. */
  rebuildChunk(cx, cz) {
    const key = `${cx},${cz}`;
    let holder = this.chunks.get(key);
    if (holder === undefined) {
      holder = { group: new THREE.Group(), solid: null, glow: null, plants: null };
      holder.group.name = `chunk-${key}`;
      holder.group.position.set(cx * CHUNK, 0, cz * CHUNK);
      this.group.add(holder.group);
      this.chunks.set(key, holder);
    }
    const geometry = meshChunk(this, cx, cz, this.textures.uv);
    const place = (kind, geo, material, shadows) => {
      const old = holder[kind];
      if (old !== null) {
        holder.group.remove(old);
        old.geometry.dispose();
        holder[kind] = null;
      }
      if (geo === null) return;
      const mesh = new THREE.Mesh(geo, material);
      mesh.position.set(0, 0, 0);
      mesh.castShadow = shadows;
      mesh.receiveShadow = shadows;
      holder.group.add(mesh);
      holder[kind] = mesh;
    };
    place('solid', geometry.solid, this.solidMaterial, true);
    place('glow', geometry.glow, this.glowMaterial, false);
    place('plants', geometry.plants, this.plantMaterial, false);
  }

  /** The topmost solid block's y at x,z, or -1 off the island. */
  surfaceY(x, z) {
    if (x < 0 || z < 0 || x >= this.width || z >= this.depth) return -1;
    for (let y = this.height - 1; y >= 0; y -= 1) if (this.isOpaque(x, y, z) && this.get(x, y, z) !== LEAVES) return y;
    return -1;
  }

  /** Raise `top` to a little ridge line so the island's silhouette is not a flat plate. */
  columnDepth(x, z, field) {
    const noise = fbm(x * 0.11 + 40, z * 0.11 - 20, this.seed + 9, 3);
    return Math.round(4 + 9 * Math.pow(Math.max(0, 1 - field), 1.25) + noise * 3);
  }

  /** Grow the whole world: ground island, sky island, drifting rocks, plants, trees and crystals. */
  generate() {
    const { CX, CZ, GROUND_TOP, LAKE, WATER_Y } = WORLD;
    const seed = this.seed;
    const lakeDistance = (x, z) => Math.hypot(x - LAKE.x, z - LAKE.z);

    // ---- the ground island
    for (let z = 0; z < this.depth; z += 1) {
      for (let x = 0; x < this.width; x += 1) {
        const field = islandField(x, z, CX, CZ, 27, 23, seed);
        if (field >= 1) continue;
        const hill = 6.5 * Math.exp(-((x - (CX - 12)) ** 2 + (z - (CZ - 11)) ** 2) / 150)
          + 3.2 * Math.exp(-((x - (CX + 15)) ** 2 + (z - (CZ + 9)) ** 2) / 120);
        let top = GROUND_TOP + Math.round((fbm(x * 0.05, z * 0.05, seed + 3, 3) - 0.5) * 4 + hill * 0.55);
        const lake = lakeDistance(x, z);
        const basin = lake < LAKE.radius + 1
          ? Math.round(2 + 6 * Math.pow(1 - lake / LAKE.radius, 0.8))
          : lake < LAKE.radius + 3.5
            ? Math.round(2 * (1 - (lake - LAKE.radius) / 3.5))
            : 0;
        top -= basin;
        const depth = this.columnDepth(x, z, field);
        const bottom = Math.max(2, top - depth);
        const shore = field > 0.84 || lake < LAKE.radius + 2.2;
        for (let y = bottom; y <= top; y += 1) {
          let id = STONE;
          if (y === top) id = shore ? SAND : GRASS;
          else if (y > top - 3) id = DIRT;
          this.data[(y * this.depth + z) * this.width + x] = id;
        }
        this.heightMap[z * this.width + x] = top;
        if (top < WATER_Y && lake < LAKE.radius + 1) {
          // The lake bed itself is sand and gravel, visible through the water.
          this.data[(top * this.depth + z) * this.width + x] = SAND;
        }
      }
    }

    // ---- the upside-down sky island: flat sod underneath, a peak pointing at the clouds
    for (let z = 0; z < this.depth; z += 1) {
      for (let x = 0; x < this.width; x += 1) {
        const field = islandField(x, z, SKY_ISLE.cx, SKY_ISLE.cz, SKY_ISLE.rx, SKY_ISLE.rz, seed + 31, 0.2);
        if (field >= 1) continue;
        const peak = Math.pow(1 - Math.min(1, field), 1.5);
        const rough = (fbm(x * 0.13, z * 0.13, seed + 44, 3) - 0.5) * 3;
        const top = SKY_ISLE.bottom + Math.max(2, Math.round(2 + peak * 11 + rough * peak));
        for (let y = SKY_ISLE.bottom; y <= top; y += 1) {
          let id = STONE;
          if (y === SKY_ISLE.bottom) id = SKYGRASS;
          else if (y < SKY_ISLE.bottom + 3) id = DIRT;
          if (id === STONE && field > 0.32 && hash2(x, z * 3 + y, seed) > 0.972) id = CRYSTAL_ORE;
          this.data[(y * this.depth + z) * this.width + x] = id;
        }
        this.heightMap[z * this.width + x] = Math.max(this.heightMap[z * this.width + x], top);
        // A glowing seam at the rim of the underside, so the sky isle has a warm edge.
        if (field > 0.72 && field < 0.9 && hash2(x, z, seed + 5) > 0.9) {
          this.data[(SKY_ISLE.bottom * this.depth + z) * this.width + x] = EMBER;
        }
      }
    }

    const rng = makeRng(seed);
    this.scatterPlants(rng);
    this.growTrees(rng);
    this.growHangingTrees(rng);
    this.addDriftingRocks(rng);
    this.placeCrystals();
  }

  /** Flowers and reeds over the meadow, each one only on a free patch of grass. */
  scatterPlants(rng) {
    const { CX, CZ, LAKE } = WORLD;
    for (let i = 0; i < 420; i += 1) {
      const x = CX - 26 + Math.floor(rng() * 53);
      const z = CZ - 22 + Math.floor(rng() * 45);
      const field = islandField(x, z, CX, CZ, 27, 23, this.seed);
      if (field > 0.8) continue;
      if (Math.hypot(x - LAKE.x, z - LAKE.z) < LAKE.radius + 1) continue;
      const top = this.surfaceY(x, z);
      if (top < 0 || this.get(x, top, z) !== GRASS || this.get(x, top + 1, z) !== AIR) continue;
      const roll = rng();
      const plant = roll < 0.24 ? FLOWER_RED : roll < 0.46 ? FLOWER_BLUE : TUFT;
      this.data[((top + 1) * this.depth + z) * this.width + x] = plant;
    }
  }

  /** Trunks with a leafy crown, standing clear of the lake and the shore. */
  growTrees(rng) {
    const { CX, CZ, LAKE } = WORLD;
    let planted = 0;
    for (let attempt = 0; attempt < 400 && planted < 15; attempt += 1) {
      const x = CX - 22 + Math.floor(rng() * 45);
      const z = CZ - 19 + Math.floor(rng() * 39);
      const field = islandField(x, z, CX, CZ, 27, 23, this.seed);
      if (field > 0.72) continue;
      if (Math.hypot(x - LAKE.x, z - LAKE.z) < LAKE.radius + 4) continue;
      const top = this.surfaceY(x, z);
      if (top < 0 || this.get(x, top, z) !== GRASS) continue;
      if (this.get(x, top + 1, z) !== AIR) continue;
      const trunk = randInt(rng, 4, 6);
      for (let h = 1; h <= trunk; h += 1) this.set(x, top + h, z, LOG);
      this.leafBlob(x, top + trunk + 1, z, 2.4 + rng() * 0.6, rng);
      planted += 1;
    }
  }

  /** Trees growing down from the sky isle's underside: they read as upside-down from the ground. */
  growHangingTrees(rng) {
    const spots = [[-11, 3], [9, 6], [1, -9], [-4, 8]];
    for (const [ox, oz] of spots) {
      const x = SKY_ISLE.cx + ox;
      const z = SKY_ISLE.cz + oz;
      if (this.get(x, SKY_ISLE.bottom, z) !== SKYGRASS) continue;
      const trunk = randInt(rng, 3, 5);
      for (let h = 1; h <= trunk; h += 1) this.set(x, SKY_ISLE.bottom - h, z, LOG);
      this.leafBlob(x, SKY_ISLE.bottom - trunk - 1, z, 2.3 + rng() * 0.5, rng);
    }
  }

  /** A rough sphere of leaves, skipping any cell already occupied. */
  leafBlob(cx, cy, cz, radius, rng) {
    const r = Math.ceil(radius);
    for (let dy = -r; dy <= r; dy += 1) {
      for (let dz = -r; dz <= r; dz += 1) {
        for (let dx = -r; dx <= r; dx += 1) {
          const d = Math.sqrt(dx * dx + dy * dy * 1.35 + dz * dz);
          if (d > radius - rng() * 0.35) continue;
          const x = cx + dx;
          const y = cy + dy;
          const z = cz + dz;
          if (this.get(x, y, z) !== AIR) continue;
          this.data[(y * this.depth + z) * this.width + x] = LEAVES;
        }
      }
    }
  }

  /** Three little grass-capped rocks drifting between the two islands, for silhouette and depth. */
  addDriftingRocks(rng) {
    const rocks = [
      { x: WORLD.CX - 30, y: 41, z: WORLD.CZ + 18, r: 4.2 },
      { x: WORLD.CX + 28, y: 47, z: WORLD.CZ + 20, r: 3.4 },
      { x: WORLD.CX + 24, y: 34, z: WORLD.CZ - 26, r: 4.8 },
    ];
    for (const rock of rocks) {
      const r = rock.r;
      for (let dy = -Math.ceil(r); dy <= Math.ceil(r); dy += 1) {
        for (let dz = -Math.ceil(r); dz <= Math.ceil(r); dz += 1) {
          for (let dx = -Math.ceil(r); dx <= Math.ceil(r); dx += 1) {
            const dist = Math.sqrt(dx * dx + (dy * 1.5) ** 2 + dz * dz);
            if (dist > r - rng() * 0.8) continue;
            const x = Math.round(rock.x + dx);
            const y = Math.round(rock.y + dy);
            const z = Math.round(rock.z + dz);
            if (this.get(x, y, z) !== AIR) continue;
            const id = dy > r * 0.7 ? GRASS : dy > r * 0.2 ? DIRT : STONE;
            this.data[(y * this.depth + z) * this.width + x] = id;
          }
        }
      }
      // A tuft or bloom perched on top of the rock.
      const top = this.surfaceY(Math.round(rock.x), Math.round(rock.z));
      if (top > 0 && this.get(Math.round(rock.x), top + 1, Math.round(rock.z)) === AIR) {
        this.data[((top + 1) * this.depth + Math.round(rock.z)) * this.width + Math.round(rock.x)] = rng() > 0.5 ? TUFT : FLOWER_BLUE;
      }
    }
  }

  /** Seed the six sky-crystals: three on the ground isle, three under the sky isle. */
  placeCrystals() {
    const { CX, CZ, LAKE } = WORLD;
    const groundSpots = [
      [CX - 15, CZ - 8],
      [CX + 16, CZ + 2],
      [CX + 2, CZ + 15],
    ];
    for (const [x, z] of groundSpots) {
      const top = this.surfaceY(x, z);
      if (top < 0) continue;
      // A pedestal of basalt with an ember core, so a crystal is a landmark from across the isle.
      for (let dx = -1; dx <= 1; dx += 1) {
        for (let dz = -1; dz <= 1; dz += 1) {
          if (Math.abs(dx) === 1 && Math.abs(dz) === 1) continue;
          this.set(x + dx, top + 1, z + dz, STONE);
        }
      }
      this.set(x, top + 1, z, EMBER);
      this.set(x, top + 2, z, PLANK);
      this.crystals.push({ x: x + 0.5, y: top + 3.2, z: z + 0.5, home: { x: x + 0.5, y: top + 3.2, z: z + 0.5 }, taken: false, sky: false, phase: x * 0.7 + z * 0.3 });
    }
    const skySpots = [
      [SKY_ISLE.cx + 6, SKY_ISLE.cz - 3],
      [SKY_ISLE.cx - 7, SKY_ISLE.cz + 2],
      [SKY_ISLE.cx + 1, SKY_ISLE.cz + 8],
    ];
    for (const [x, z] of skySpots) {
      this.crystals.push({
        x: x + 0.5,
        y: SKY_ISLE.bottom - 1.1,
        z: z + 0.5,
        home: { x: x + 0.5, y: SKY_ISLE.bottom - 1.1, z: z + 0.5 },
        taken: false,
        sky: true,
        phase: x * 0.5 + z * 0.9,
      });
    }
    // A crystal vein right above each sky crystal, so the underside glows where they hang.
    for (const crystal of this.crystals) {
      if (!crystal.sky) continue;
      this.set(Math.floor(crystal.x), SKY_ISLE.bottom, Math.floor(crystal.z), CRYSTAL_ORE);
    }
    void LAKE;
  }

  /** Move every loose sand block one cell the way gravity points, if the cell ahead is free. */
  tickLoose(dt, gravitySign) {
    this.fallTimer += dt;
    if (this.fallTimer < 0.13 || this.loose.size === 0) return false;
    this.fallTimer = 0;
    let moved = false;
    const dir = gravitySign;
    const cells = [...this.loose].map((key) => key.split(',').map(Number));
    cells.sort((a, b) => (dir > 0 ? a[1] - b[1] : b[1] - a[1]));
    for (const [x, y, z] of cells) {
      if (this.get(x, y, z) !== SAND) {
        this.loose.delete(`${x},${y},${z}`);
        continue;
      }
      const ahead = this.get(x, y + dir, z);
      if (ahead !== AIR && ahead !== TUFT && ahead !== FLOWER_RED && ahead !== FLOWER_BLUE) continue;
      this.data[(y * this.depth + z) * this.width + x] = AIR;
      this.loose.delete(`${x},${y},${z}`);
      this.set(x, y + dir, z, SAND);
      moved = true;
    }
    return moved;
  }

  /** How many crystals are still waiting in the isles. */
  remainingCrystals() {
    return this.crystals.filter((c) => !c.taken).length;
  }
}

// Authored in this session.
