// The isles themselves: one voxel grid holding a lush meadow island, an upside-down sky island above
// it and a few drifting rocks, grown from a seed and meshed in chunks. It also owns every edit the
// player makes (breaking and placing), the loose sand that falls the way gravity points, and the six
// sky-crystals seeded for the player to find.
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
} from './config.js';
import { clamp, fbm, hash2, makeRng, randInt } from './rng.js';
import { meshChunk } from './chunkmesher.js';

/** Where the sky island floats: its flat walkable ceiling, radius and centre. */
export const SKY_ISLE = {
  cx: WORLD.CX + 7,
  cz: WORLD.CZ - 5,
  rx: 16,
  rz: 13,
  bottom: WORLD.SKY_BOTTOM,
};

const CHUNKS_X = Math.ceil(WORLD.W / CHUNK);
const CHUNKS_Z = Math.ceil(WORLD.D / CHUNK);

/** The island's outline: 0 in the middle, 1 at the shore, with a noisy wobble on the way out. */
function islandField(x, z, cx, cz, rx, rz, seed, wobble = 0.16) {
  const dx = (x - cx) / rx;
  const dz = (z - cz) / rz;
  return Math.sqrt(dx * dx + dz * dz) + (fbm(x * 0.07, z * 0.07, seed, 3) - 0.5) * wobble;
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
    const id = this.get(x, y, z);
    return id !== AIR && BLOCKS[id].solid;
  }

  /**
   * Write a block and mark its chunk (and a neighbour's, on a seam) for remeshing. `track` opts a
   * freshly placed sand block into the loose-sand simulation; world generation leaves it off.
   */
  set(x, y, z, id, track = false) {
    if (!this.inBounds(x, y, z)) return;
    this.data[(y * this.depth + z) * this.width + x] = id;
    const key = `${x},${y},${z}`;
    if (track && id === SAND) this.loose.add(key);
    else this.loose.delete(key);
    this.markDirty(x, z);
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
      mesh.castShadow = shadows;
      mesh.receiveShadow = shadows;
      holder.group.add(mesh);
      holder[kind] = mesh;
    };
    place('solid', geometry.solid, this.solidMaterial, true);
    place('glow', geometry.glow, this.glowMaterial, false);
    place('plants', geometry.plants, this.plantMaterial, false);
  }

  /** The topmost solid block's y at x,z (leaves and plants ignored), or -1 off the isle. */
  surfaceY(x, z) {
    if (x < 0 || z < 0 || x >= this.width || z >= this.depth) return -1;
    for (let y = this.height - 1; y >= 0; y -= 1) {
      const id = this.get(x, y, z);
      if (id !== AIR && id !== LEAVES && BLOCKS[id].solid) return y;
    }
    return -1;
  }

  /** The lowest solid block's y at x,z (used to hang things under the sky isle), or -1. */
  undersideY(x, z) {
    if (x < 0 || z < 0 || x >= this.width || z >= this.depth) return -1;
    for (let y = 0; y < this.height; y += 1) {
      const id = this.get(x, y, z);
      if (id !== AIR && BLOCKS[id].solid) return y;
    }
    return -1;
  }

  /** Grow the whole world: meadow island, sky island, drifting rocks, plants, trees and crystals. */
  generate() {
    this.growMeadow();
    this.growSkyIsle();
    const rng = makeRng(this.seed);
    this.scatterPlants(rng);
    this.growTrees(rng);
    this.growHangingTrees(rng);
    this.addDriftingRocks(rng);
    this.placeCrystals();
  }

  /** The meadow island: rolling grass on top, a bowl of basalt underneath, a lake in its basin. */
  growMeadow() {
    const { CX, CZ, GROUND_TOP, LAKE } = WORLD;
    const seed = this.seed;
    const rx = 27;
    const rz = 22;

    for (let z = 0; z < this.depth; z += 1) {
      for (let x = 0; x < this.width; x += 1) {
        const field = islandField(x, z, CX, CZ, rx, rz, seed, 0.18);
        if (field >= 0.99) continue;
        const inner = clamp(1 - field, 0, 1);

        // Rolling ground: broad hills, a finer ripple, and a slight dip toward the coast.
        const hills = (fbm(x * 0.045, z * 0.045, seed + 3, 3) - 0.5) * 4.6
          + (fbm(x * 0.14, z * 0.14, seed + 11, 2) - 0.5) * 1.4;
        let top = GROUND_TOP + Math.round(hills) - Math.round(Math.pow(field, 3) * 3);

        // The lake: a shallow sandy basin scooped out of the middle-west of the isle.
        const lakeDistance = Math.hypot(x - LAKE.x, z - LAKE.z);
        let shore = false;
        if (lakeDistance < LAKE.radius + 3) {
          const scoop = 1 - lakeDistance / (LAKE.radius + 3);
          top -= Math.round(scoop * 6.5);
          shore = lakeDistance < LAKE.radius + 3.2;
        }
        if (field > 0.86) shore = true;

        // The underside: thick in the middle, thinning to a ragged lip at the shore.
        const depth = Math.round(4 + 15 * Math.pow(inner, 0.9)
          + (fbm(x * 0.19, z * 0.19, seed + 21, 2) - 0.5) * 5 * inner);
        const bottom = Math.max(3, top - depth);

        for (let y = bottom; y <= top; y += 1) {
          let id = STONE;
          if (y === top) id = shore ? SAND : GRASS;
          else if (y > top - 4) id = DIRT;
          this.data[(y * this.depth + z) * this.width + x] = id;
        }
      }
    }
  }

  /** The sky island: a flat sod ceiling to walk on after a flip, and a rocky crown hanging above it. */
  growSkyIsle() {
    const seed = this.seed + 31;
    const { bottom } = SKY_ISLE;

    for (let z = 0; z < this.depth; z += 1) {
      for (let x = 0; x < this.width; x += 1) {
        const field = islandField(x, z, SKY_ISLE.cx, SKY_ISLE.cz, SKY_ISLE.rx, SKY_ISLE.rz, seed, 0.22);
        if (field >= 0.99) continue;
        const inner = clamp(1 - field, 0, 1);
        const rough = (fbm(x * 0.16, z * 0.16, seed + 9, 3) - 0.5) * 4;
        const crown = Math.round(2 + Math.pow(inner, 1.15) * 13 + rough * inner);
        const top = bottom + Math.max(2, crown);

        for (let y = bottom; y <= top; y += 1) {
          let id = STONE;
          if (y === bottom) id = SKYGRASS;
          else if (y < bottom + 3) id = DIRT;
          if (id === STONE && field > 0.3 && hash2(x, z * 3 + y, seed) > 0.975) id = CRYSTAL_ORE;
          this.data[(y * this.depth + z) * this.width + x] = id;
        }

        // A glowing ember seam around the rim of the ceiling, so its edge reads from below.
        if (field > 0.74 && field < 0.93 && hash2(x, z, seed + 5) > 0.82) {
          this.data[(bottom * this.depth + z) * this.width + x] = EMBER;
        }

        // Hanging rock spurs just outside the walkable rim: silhouette, not an obstacle.
        if (field > 0.56 && field < 0.86 && hash2(x, z, seed + 77) > 0.955) {
          const length = 2 + Math.floor(hash2(x, z, seed + 79) * 4);
          for (let d = 1; d <= length; d += 1) {
            if (this.get(x, bottom - d, z) !== AIR) break;
            this.data[((bottom - d) * this.depth + z) * this.width + x] = d === length ? DIRT : STONE;
          }
        }
      }
    }
  }

  /** Flowers and reeds over the meadow, each one only on a free patch of grass. */
  scatterPlants(rng) {
    const { CX, CZ, LAKE } = WORLD;
    for (let i = 0; i < 620; i += 1) {
      const x = CX - 26 + Math.floor(rng() * 53);
      const z = CZ - 21 + Math.floor(rng() * 43);
      const field = islandField(x, z, CX, CZ, 27, 22, this.seed);
      if (field > 0.84) continue;
      if (Math.hypot(x - LAKE.x, z - LAKE.z) < LAKE.radius + 1) continue;
      const top = this.surfaceY(x, z);
      if (top < 0 || this.get(x, top, z) !== GRASS || this.get(x, top + 1, z) !== AIR) continue;
      const roll = rng();
      const plant = roll < 0.22 ? FLOWER_RED : roll < 0.44 ? FLOWER_BLUE : TUFT;
      this.data[((top + 1) * this.depth + z) * this.width + x] = plant;
    }
  }

  /** Trunks with a leafy crown, standing clear of the lake, the shore and the crystal pedestals. */
  growTrees(rng) {
    const { CX, CZ, LAKE } = WORLD;
    const kept = [];
    let planted = 0;
    for (let attempt = 0; attempt < 700 && planted < 16; attempt += 1) {
      const x = CX - 23 + Math.floor(rng() * 47);
      const z = CZ - 19 + Math.floor(rng() * 39);
      const field = islandField(x, z, CX, CZ, 27, 22, this.seed);
      if (field > 0.74) continue;
      if (Math.hypot(x - LAKE.x, z - LAKE.z) < LAKE.radius + 4) continue;
      if (kept.some(([tx, tz]) => Math.hypot(tx - x, tz - z) < 7)) continue;
      const top = this.surfaceY(x, z);
      if (top < 0 || this.get(x, top, z) !== GRASS) continue;
      if (this.get(x, top + 1, z) !== AIR) continue;
      const trunk = randInt(rng, 4, 6);
      for (let h = 1; h <= trunk; h += 1) this.set(x, top + h, z, LOG);
      this.leafBlob(x, top + trunk + 1, z, 2.5 + rng() * 0.7, rng);
      kept.push([x, z]);
      planted += 1;
    }
  }

  /** Trees growing down from the sky island's ceiling: from the meadow they read as upside-down. */
  growHangingTrees(rng) {
    const spots = [[-10, 4], [8, 5], [2, -8], [-5, 7], [11, -6]];
    for (const [ox, oz] of spots) {
      const x = SKY_ISLE.cx + ox;
      const z = SKY_ISLE.cz + oz;
      if (this.get(x, SKY_ISLE.bottom, z) !== SKYGRASS) continue;
      const trunk = randInt(rng, 3, 5);
      for (let h = 1; h <= trunk; h += 1) this.set(x, SKY_ISLE.bottom - h, z, LOG);
      this.leafBlob(x, SKY_ISLE.bottom - trunk - 1, z, 2.4 + rng() * 0.6, rng);
    }
  }

  /** A rough sphere of leaves, skipping any cell already occupied. */
  leafBlob(cx, cy, cz, radius, rng) {
    const r = Math.ceil(radius);
    for (let dy = -r; dy <= r; dy += 1) {
      for (let dz = -r; dz <= r; dz += 1) {
        for (let dx = -r; dx <= r; dx += 1) {
          const d = Math.sqrt(dx * dx + dy * dy * 1.35 + dz * dz);
          if (d > radius - rng() * 0.4) continue;
          const x = cx + dx;
          const y = cy + dy;
          const z = cz + dz;
          if (this.get(x, y, z) !== AIR) continue;
          this.data[(y * this.depth + z) * this.width + x] = LEAVES;
        }
      }
    }
  }

  /** Small grass-capped rocks drifting between the two islands, for silhouette and depth. */
  addDriftingRocks(rng) {
    const rocks = [
      { x: WORLD.CX - 26, y: 42, z: WORLD.CZ + 16, r: 4.6 },
      { x: WORLD.CX + 26, y: 48, z: WORLD.CZ + 19, r: 3.6 },
      { x: WORLD.CX + 22, y: 35, z: WORLD.CZ - 24, r: 5.0 },
      { x: WORLD.CX - 30, y: 33, z: WORLD.CZ - 14, r: 3.2 },
    ];
    for (const rock of rocks) {
      const r = rock.r;
      const reach = Math.ceil(r);
      for (let dy = -reach; dy <= reach; dy += 1) {
        for (let dz = -reach; dz <= reach; dz += 1) {
          for (let dx = -reach; dx <= reach; dx += 1) {
            const dist = Math.sqrt(dx * dx + (dy * 1.35) ** 2 + dz * dz);
            if (dist > r - rng() * 0.9) continue;
            const x = Math.round(rock.x + dx);
            const y = Math.round(rock.y + dy);
            const z = Math.round(rock.z + dz);
            if (this.get(x, y, z) !== AIR) continue;
            const id = dy >= r * 0.55 ? GRASS : dy > r * 0.1 ? DIRT : STONE;
            this.data[(y * this.depth + z) * this.width + x] = id;
          }
        }
      }
      const top = this.surfaceY(Math.round(rock.x), Math.round(rock.z));
      if (top > 0 && this.get(Math.round(rock.x), top + 1, Math.round(rock.z)) === AIR) {
        this.data[((top + 1) * this.depth + Math.round(rock.z)) * this.width + Math.round(rock.x)] =
          rng() > 0.5 ? TUFT : FLOWER_BLUE;
      }
    }
  }

  /** Seed the six sky-crystals: three on meadow pedestals, three hanging under the sky isle. */
  placeCrystals() {
    const { CX, CZ } = WORLD;
    const groundSpots = [
      [CX - 14, CZ - 8],
      [CX + 16, CZ + 4],
      [CX - 2, CZ + 15],
    ];
    for (const [x, z] of groundSpots) {
      const top = this.surfaceY(x, z);
      if (top < 0) continue;
      // A basalt plinth with an ember core, so a crystal is a landmark from across the isle.
      for (let dx = -1; dx <= 1; dx += 1) {
        for (let dz = -1; dz <= 1; dz += 1) {
          this.set(x + dx, top + 1, z + dz, STONE);
        }
      }
      this.set(x, top + 1, z, EMBER);
      this.set(x, top + 2, z, PLANK);
      this.set(x, top + 3, z, EMBER);
      this.crystals.push({
        x: x + 0.5,
        y: top + 4.1,
        z: z + 0.5,
        taken: false,
        sky: false,
        phase: x * 0.7 + z * 0.3,
      });
    }

    const skySpots = [
      [SKY_ISLE.cx + 6, SKY_ISLE.cz - 3],
      [SKY_ISLE.cx - 7, SKY_ISLE.cz + 2],
      [SKY_ISLE.cx + 1, SKY_ISLE.cz + 8],
    ];
    for (const [x, z] of skySpots) {
      // A glowing vein in the ceiling right above each hanging crystal.
      this.set(x, SKY_ISLE.bottom, z, CRYSTAL_ORE);
      this.crystals.push({
        x: x + 0.5,
        y: SKY_ISLE.bottom - 1.15,
        z: z + 0.5,
        taken: false,
        sky: true,
        phase: x * 0.5 + z * 0.9,
      });
    }
  }

  /** Move every loose sand block one cell the way gravity points, if the cell ahead is free. */
  tickLoose(dt, gravitySign) {
    this.fallTimer += dt;
    if (this.fallTimer < 0.12 || this.loose.size === 0) return false;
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
      if (ahead !== AIR) continue;
      this.data[(y * this.depth + z) * this.width + x] = AIR;
      this.markDirty(x, z);
      this.set(x, y + dir, z, SAND, true);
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
