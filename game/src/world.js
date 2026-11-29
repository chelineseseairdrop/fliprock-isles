// The isles themselves: one voxel grid holding a lush meadow island, an upside-down sky island above
// it and a few drifting rocks, grown from a seed and meshed in chunks. It also owns every edit the
// player makes (breaking and placing), the loose sand that falls the way gravity points, the six
// skyshards seeded for the player to find, and the flip pads set into the two floors.
//
// Two surface probes matter a great deal here. `surfaceY` is the topmost solid block in a column,
// which over most of the map is the meadow but under the sky island is its rocky crown, thirty blocks
// higher. Anything that must stand on the MEADOW — shard plinths, the staged build, the flip pads —
// asks `meadowTop` instead, which scans only the band the meadow lives in.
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

/** Where the sky island floats: its flat walkable ceiling, its footprint and its centre. */
export const SKY_ISLE = {
  cx: WORLD.CX + 7,
  cz: WORLD.CZ - 5,
  rx: 16,
  rz: 13,
  bottom: WORLD.SKY_BOTTOM,
};

/** The meadow's outline, shared by generation, planting and site picking. */
export const MEADOW = { cx: WORLD.CX, cz: WORLD.CZ, rx: 27, rz: 22 };

const CHUNKS_X = Math.ceil(WORLD.W / CHUNK);
const CHUNKS_Z = Math.ceil(WORLD.D / CHUNK);

/** An island's outline: 0 in the middle, 1 at the shore, with a noisy wobble on the way out. */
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
    this.pads = [];
    this.treeSpots = [];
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

  /** The flat index of a cell in the voxel array. */
  indexOf(x, y, z) {
    return (y * this.depth + z) * this.width + x;
  }

  /** True inside the grid. */
  inBounds(x, y, z) {
    return x >= 0 && z >= 0 && y >= 0 && x < this.width && z < this.depth && y < this.height;
  }

  /** The block at a cell; air outside the grid. */
  get(x, y, z) {
    if (!this.inBounds(x, y, z)) return AIR;
    return this.data[this.indexOf(x, y, z)];
  }

  /** True when a block hides the face of its neighbour (so the mesher may cull it). */
  isOpaque(x, y, z) {
    const id = this.get(x, y, z);
    return id !== AIR && BLOCKS[id].solid;
  }

  /** True when the player's body would collide here. */
  isBlocking(x, y, z) {
    return this.isOpaque(x, y, z);
  }

  /** The meadow's outline value at a column: 0 in the middle, 1 at the shore. */
  meadowField(x, z) {
    return islandField(x, z, MEADOW.cx, MEADOW.cz, MEADOW.rx, MEADOW.rz, this.seed);
  }

  /** Is the lake's water (or its sandy basin) at this column? */
  inLake(x, z) {
    return Math.hypot(x - WORLD.LAKE.x, z - WORLD.LAKE.z) < WORLD.LAKE.radius + 3;
  }

  /**
   * Write a block and mark its chunk (and a neighbour's, on a seam) for remeshing. `track` opts a
   * freshly placed sand block into the loose-sand simulation; generation leaves it off.
   */
  set(x, y, z, id, track = false) {
    if (!this.inBounds(x, y, z)) return;
    this.data[this.indexOf(x, y, z)] = id;
    const key = `${x},${y},${z}`;
    if (track && id === SAND) this.loose.add(key);
    else this.loose.delete(key);
    this.markDirty(x, z);
  }

  /** Mark the chunks a column touches: its own, plus any neighbour across a chunk seam. */
  markDirty(x, z) {
    const cx = Math.floor(x / CHUNK);
    const cz = Math.floor(z / CHUNK);
    this.dirty.add(`${cx},${cz}`);
    if (x % CHUNK === 0 && cx > 0) this.dirty.add(`${cx - 1},${cz}`);
    if (x % CHUNK === CHUNK - 1 && cx < CHUNKS_X - 1) this.dirty.add(`${cx + 1},${cz}`);
    if (z % CHUNK === 0 && cz > 0) this.dirty.add(`${cx},${cz - 1}`);
    if (z % CHUNK === CHUNK - 1 && cz < CHUNKS_Z - 1) this.dirty.add(`${cx},${cz + 1}`);
  }

  /** Rebuild every chunk whose blocks changed since the last call; true when anything was rebuilt. */
  rebuildDirty() {
    if (this.dirty.size === 0) return false;
    // Copy first: rebuilding a chunk does not touch the set, but a break-and-place in one frame may.
    for (const key of this.dirty) {
      const [cx, cz] = key.split(',').map(Number);
      this.rebuildChunk(cx, cz);
    }
    this.dirty.clear();
    return true;
  }

  /** Mesh every chunk of the world once, at load. */
  buildAllChunks() {
    for (let cz = 0; cz < CHUNKS_Z; cz += 1) {
      for (let cx = 0; cx < CHUNKS_X; cx += 1) this.rebuildChunk(cx, cz);
    }
    this.dirty.clear();
  }

  /** Replace one chunk's meshes with freshly merged ones, keeping the chunk at its own origin. */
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

  /**
   * The MEADOW's surface at x,z: the topmost solid block below `WORLD.MEADOW_CEILING`, so a column
   * the sky island oversails still reports the ground under it instead of the island's crown.
   */
  meadowTop(x, z) {
    if (x < 0 || z < 0 || x >= this.width || z >= this.depth) return -1;
    const ceiling = Math.min(this.height - 1, WORLD.MEADOW_CEILING);
    for (let y = ceiling; y >= 0; y -= 1) {
      const id = this.get(x, y, z);
      if (id !== AIR && id !== LEAVES && BLOCKS[id].solid) return y;
    }
    return -1;
  }

  /**
   * Does the sky island (or a drifting rock) stand over this column? The meadow's own hills top out
   * below `MEADOW_CEILING`; anything solid above that band is something hanging overhead. Comparing
   * against the ceiling rather than a fixed margin keeps the meadow's tall ground from being mistaken
   * for the island — which used to disqualify half the good shard and pad sites.
   */
  skyOverhead(x, z) {
    return this.surfaceY(x, z) > WORLD.MEADOW_CEILING;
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

  /** Grow the whole world: meadow island, sky island, drifting rocks, plants, trees and shards. */
  generate() {
    this.growMeadow();
    this.growSkyIsle();
    const rng = makeRng(this.seed);
    this.scatterPlants(rng);
    this.growTrees(rng);
    this.growHangingTrees(rng);
    this.addDriftingRocks(rng);
    this.placeCrystals();
    this.placePads();
  }

  /** The meadow island: rolling grass on top, a bowl of basalt underneath, a lake in its basin. */
  growMeadow() {
    const { GROUND_TOP, LAKE } = WORLD;
    const seed = this.seed;

    for (let z = 0; z < this.depth; z += 1) {
      for (let x = 0; x < this.width; x += 1) {
        const field = this.meadowField(x, z);
        if (field >= 0.99) continue;
        const inner = clamp(1 - field, 0, 1);

        // Rolling ground: broad hills, a finer ripple, and a slight dip toward the coast.
        const hills = (fbm(x * 0.045, z * 0.045, seed + 3, 3) - 0.5) * 4.6
          + (fbm(x * 0.14, z * 0.14, seed + 11, 2) - 0.5) * 1.4;
        let top = GROUND_TOP + Math.round(hills) - Math.round(Math.pow(field, 3) * 3);

        // The lake: a shallow sandy basin scooped out of the meadow.
        const lakeDistance = Math.hypot(x - LAKE.x, z - LAKE.z);
        let shore = false;
        if (lakeDistance < LAKE.radius + 3) {
          const scoop = 1 - lakeDistance / (LAKE.radius + 3);
          top -= Math.round(scoop * 6.5);
          shore = true;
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
          this.data[this.indexOf(x, y, z)] = id;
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
          this.data[this.indexOf(x, y, z)] = id;
        }

        // A glowing ember seam around the rim of the ceiling, so its edge reads from below.
        if (field > 0.74 && field < 0.93 && hash2(x, z, seed + 5) > 0.82) {
          this.data[this.indexOf(x, bottom, z)] = EMBER;
        }

        // Hanging rock spurs just outside the walkable rim: silhouette, not an obstacle.
        if (field > 0.56 && field < 0.86 && hash2(x, z, seed + 77) > 0.955) {
          const length = 2 + Math.floor(hash2(x, z, seed + 79) * 4);
          for (let d = 1; d <= length; d += 1) {
            if (this.get(x, bottom - d, z) !== AIR) break;
            this.data[this.indexOf(x, bottom - d, z)] = d === length ? DIRT : STONE;
          }
        }
      }
    }
  }

  /** Flowers and reeds over the meadow, each one only on a free patch of grass. */
  scatterPlants(rng) {
    for (let i = 0; i < 620; i += 1) {
      const x = MEADOW.cx - 26 + Math.floor(rng() * 53);
      const z = MEADOW.cz - 21 + Math.floor(rng() * 43);
      if (this.meadowField(x, z) > 0.84) continue;
      if (this.inLake(x, z)) continue;
      const top = this.meadowTop(x, z);
      if (top < 0 || this.get(x, top, z) !== GRASS || this.get(x, top + 1, z) !== AIR) continue;
      const roll = rng();
      const plant = roll < 0.22 ? FLOWER_RED : roll < 0.44 ? FLOWER_BLUE : TUFT;
      this.data[this.indexOf(x, top + 1, z)] = plant;
    }
  }

  /** Trunks with a leafy crown, standing clear of the lake, the shore and the shard pedestals. */
  growTrees(rng) {
    const kept = [];
    let planted = 0;
    for (let attempt = 0; attempt < 700 && planted < 16; attempt += 1) {
      const x = MEADOW.cx - 23 + Math.floor(rng() * 47);
      const z = MEADOW.cz - 19 + Math.floor(rng() * 39);
      if (this.meadowField(x, z) > 0.74) continue;
      if (this.inLake(x, z)) continue;
      if (kept.some(([tx, tz]) => Math.hypot(tx - x, tz - z) < 7)) continue;
      const top = this.meadowTop(x, z);
      if (top < 0 || this.get(x, top, z) !== GRASS) continue;
      if (this.get(x, top + 1, z) !== AIR) continue;
      const trunk = randInt(rng, 4, 6);
      for (let h = 1; h <= trunk; h += 1) this.set(x, top + h, z, LOG);
      this.leafBlob(x, top + trunk + 1, z, 2.5 + rng() * 0.7, rng);
      kept.push([x, z]);
      planted += 1;
    }
    this.treeSpots = kept;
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
          this.data[this.indexOf(x, y, z)] = LEAVES;
        }
      }
    }
  }

  /** Small grass-capped rocks drifting between the two islands, for silhouette and depth. */
  addDriftingRocks(rng) {
    const rocks = [
      { x: MEADOW.cx - 26, y: 42, z: MEADOW.cz + 16, r: 4.6 },
      { x: MEADOW.cx + 26, y: 48, z: MEADOW.cz + 19, r: 3.6 },
      { x: MEADOW.cx + 22, y: 35, z: MEADOW.cz - 24, r: 5.0 },
      { x: MEADOW.cx - 30, y: 33, z: MEADOW.cz - 14, r: 3.2 },
    ];
    for (const rock of rocks) {
      const reach = Math.ceil(rock.r);
      for (let dy = -reach; dy <= reach; dy += 1) {
        for (let dz = -reach; dz <= reach; dz += 1) {
          for (let dx = -reach; dx <= reach; dx += 1) {
            const dist = Math.sqrt(dx * dx + (dy * 1.35) ** 2 + dz * dz);
            if (dist > rock.r - rng() * 0.9) continue;
            const x = Math.round(rock.x + dx);
            const y = Math.round(rock.y + dy);
            const z = Math.round(rock.z + dz);
            if (this.get(x, y, z) !== AIR) continue;
            // Grass on the cap, loam just under it, basalt below: the meadow's own layers, small.
            const id = dy >= rock.r * 0.55 ? GRASS : dy > rock.r * 0.1 ? DIRT : STONE;
            this.data[this.indexOf(x, y, z)] = id;
          }
        }
      }
      const cx = Math.round(rock.x);
      const cz = Math.round(rock.z);
      const top = this.meadowTop(cx, cz);
      if (top > 0 && this.get(cx, top + 1, cz) === AIR) {
        this.data[this.indexOf(cx, top + 1, cz)] = rng() > 0.5 ? TUFT : FLOWER_BLUE;
      }
    }
  }

  /**
   * Is this column a good place for something that must stand on the meadow? On the isle, clear of
   * the lake, with no sky island overhead, and with ground that is grass or sand rather than rock.
   */
  goodMeadowSite(x, z, maxField = 0.84) {
    if (this.meadowField(x, z) > maxField) return false;
    if (this.inLake(x, z)) return false;
    if (this.skyOverhead(x, z)) return false;
    const top = this.meadowTop(x, z);
    if (top < WORLD.GROUND_TOP - 8) return false;
    const id = this.get(x, top, z);
    return id === GRASS || id === SAND;
  }

  /**
   * True when every column of a square around x,z is flat, open meadow with no sky island above. The
   * plants and canopies over it are not consulted: staging clears those, and a meadow tree should not
   * disqualify an otherwise level patch of ground.
   */
  flatMeadowPatch(x, z, size = 2, tolerance = 1) {
    const top = this.meadowTop(x, z);
    if (top < 0) return false;
    for (let dz = -size; dz <= size; dz += 1) {
      for (let dx = -size; dx <= size; dx += 1) {
        const sx = x + dx;
        const sz = z + dz;
        if (!this.goodMeadowSite(sx, sz, 0.9)) return false;
        if (Math.abs(this.meadowTop(sx, sz) - top) > tolerance) return false;
      }
    }
    return true;
  }

  /** Cut every plant, leaf and log inside a box, leaving the ground itself alone. */
  clearFoliage(x, z, radius) {
    const top = this.meadowTop(x, z);
    if (top < 0) return;
    for (let dz = -radius; dz <= radius; dz += 1) {
      for (let dx = -radius; dx <= radius; dx += 1) {
        for (let y = top + 1; y <= WORLD.MEADOW_CEILING; y += 1) {
          const id = this.get(x + dx, y, z + dz);
          if (id === AIR) continue;
          // A solid, non-plant block ends the column: whatever is above it is not foliage.
          if (BLOCKS[id].solid && id !== LEAVES && id !== LOG) break;
          this.set(x + dx, y, z + dz, AIR);
        }
      }
    }
  }

  /**
   * Seed the six skyshards: three on meadow plinths, three hanging under the sky island. The meadow
   * sites are picked from candidate columns that pass `goodMeadowSite`, so a shard can never end up
   * perched on the sky island's crown again.
   */
  placeCrystals() {
    const { CX, CZ } = WORLD;
    // Candidate columns on a coarse lattice over the meadow, ordered by distance from the middle so
    // the shards spread out rather than cluster. Each is filtered by `goodMeadowSite`, then spaced,
    // with two widening retries in case the chosen band is unusually bare.
    const lattice = [];
    for (let dz = -18; dz <= 20; dz += 4) {
      for (let dx = -22; dx <= 22; dx += 4) {
        lattice.push([CX + dx, CZ + dz, Math.hypot(dx, dz * 1.15)]);
      }
    }
    lattice.sort((a, b) => a[2] - b[2]);
    const chosen = [];
    for (const maxField of [0.84, 0.9, 0.96]) {
      for (const [x, z] of lattice) {
        if (chosen.length >= 3) break;
        if (chosen.some(([cx, cz]) => Math.hypot(cx - x, cz - z) < 10)) continue;
        if (!this.goodMeadowSite(x, z, maxField)) continue;
        chosen.push([x, z]);
      }
      if (chosen.length >= 3) break;
    }

    for (const [x, z] of chosen) {
      const top = this.meadowTop(x, z);
      // A basalt plinth with an ember core, so a shard is a landmark from across the isle.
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
      if (this.get(x, SKY_ISLE.bottom, z) === AIR) continue;
      // A glowing vein in the ceiling right above each hanging shard.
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

  /**
   * Set the flip pads: ember rings on the meadow that throw the player skyward, and cyan rings in the
   * sky island's ceiling that drop them home. Each meadow pad levels its own patch of ground, so it
   * reads as a made thing rather than a stripe painted over a slope.
   */
  placePads() {
    const meadowPads = [
      [MEADOW.cx - 2, MEADOW.cz + 14],
      [MEADOW.cx - 10, MEADOW.cz - 12],
      [MEADOW.cx + 10, MEADOW.cz + 10],
    ];
    for (const [x, z] of meadowPads) {
      if (!this.goodMeadowSite(x, z, 0.8)) continue;
      const top = this.meadowTop(x, z);
      if (this.pads.some((pad) => Math.hypot(pad.x - (x + 0.5), pad.z - (z + 0.5)) < 7)) continue;
      let flat = true;
      for (let dx = -2; dx <= 2 && flat; dx += 1) {
        for (let dz = -2; dz <= 2; dz += 1) {
          const here = this.meadowTop(x + dx, z + dz);
          if (here < 0 || Math.abs(here - top) > 1) {
            flat = false;
            break;
          }
        }
      }
      if (!flat) continue;
      // A levelled apron of grass, clear above, and four ember studs on its corners.
      for (let dx = -2; dx <= 2; dx += 1) {
        for (let dz = -2; dz <= 2; dz += 1) {
          if (Math.abs(dx) === 2 && Math.abs(dz) === 2) continue;
          this.set(x + dx, top, z + dz, GRASS);
          for (let dy = 1; dy <= 2; dy += 1) this.set(x + dx, top + dy, z + dz, AIR);
        }
      }
      for (const [dx, dz] of [[-2, -2], [2, -2], [-2, 2], [2, 2]]) {
        this.set(x + dx, top + 1, z + dz, EMBER);
      }
      this.pads.push({ x: x + 0.5, y: top + 1, z: z + 0.5, floor: 'meadow' });
    }

    const skyPads = [
      [SKY_ISLE.cx - 4, SKY_ISLE.cz - 8],
      [SKY_ISLE.cx + 12, SKY_ISLE.cz + 2],
      [SKY_ISLE.cx - 2, SKY_ISLE.cz + 6],
    ];
    for (const [x, z] of skyPads) {
      // The underside is not a perfect plane: hang each pad on the lowest solid block of its own
      // column, so the player's feet really meet the ring wherever they land.
      const under = this.undersideY(x, z);
      if (under < SKY_ISLE.bottom - 5 || under > SKY_ISLE.bottom + 2) continue;
      if (this.pads.some((pad) => Math.hypot(pad.x - (x + 0.5), pad.z - (z + 0.5)) < 7)) continue;
      this.pads.push({ x: x + 0.5, y: under, z: z + 0.5, floor: 'sky' });
    }
  }

  /** Move every loose sand block one cell the way gravity points, if the cell ahead is free. */
  tickLoose(dt, gravitySign) {
    this.fallTimer += dt;
    if (this.fallTimer < 0.12 || this.loose.size === 0) return false;
    this.fallTimer = 0;
    let moved = false;
    const dir = gravitySign;
    // Falling sand moves one cell at a time; walking the cells in the direction of travel keeps a
    // stack from collapsing into itself in a single tick.
    const cells = [...this.loose].map((key) => key.split(',').map(Number));
    cells.sort((a, b) => (dir > 0 ? a[1] - b[1] : b[1] - a[1]));
    for (const [x, y, z] of cells) {
      if (this.get(x, y, z) !== SAND) {
        this.loose.delete(`${x},${y},${z}`);
        continue;
      }
      if (this.get(x, y + dir, z) !== AIR) continue;
      this.data[this.indexOf(x, y, z)] = AIR;
      this.markDirty(x, z);
      this.set(x, y + dir, z, SAND, true);
      moved = true;
    }
    return moved;
  }

  /** How many shards are still waiting in the isles. */
  remainingCrystals() {
    return this.crystals.filter((c) => !c.taken).length;
  }

  /** Let go of every GPU resource this world owns, so a restart can build a fresh one. */
  dispose() {
    this.scene.remove(this.group);
    for (const holder of this.chunks.values()) {
      holder.group.traverse((node) => {
        if (node.isMesh) node.geometry.dispose();
      });
    }
    this.chunks.clear();
    this.solidMaterial.dispose();
    this.glowMaterial.dispose();
    this.plantMaterial.dispose();
  }
}

// Authored in this session.
// R2 retry: re-authored by Freebuff session 12.
