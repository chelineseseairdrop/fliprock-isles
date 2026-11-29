// Turns a CHUNK x CHUNK column of the voxel grid into three merged meshes: solid blocks, glowing
// blocks and plants. It runs per chunk, so only the blocks that changed need remeshing. Faces hidden
// by opaque neighbours are culled, and each block carries a vertex colour from its own texture tile.
import * as THREE from 'three';
import {
  AIR,
  BLOCKS,
  CHUNK,
  EMBER,
  FLOWER_BLUE,
  FLOWER_RED,
  LEAVES,
  TUFT,
} from './config.js';

const UP = 0;
const DOWN = 1;
const NORTH = 2;
const SOUTH = 3;
const WEST = 4;
const EAST = 5;

const NORMALS = [
  [0, 1, 0],
  [0, -1, 0],
  [0, 0, -1],
  [0, 0, 1],
  [-1, 0, 0],
  [1, 0, 0],
];

const POSITIONS = [
  // UP
  [0, 1, 0, 1, 1, 0, 1, 1, 1, 0, 1, 1],
  // DOWN
  [0, 0, 0, 0, 0, 1, 1, 0, 1, 1, 0, 0],
  // NORTH (z-)
  [0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0],
  // SOUTH (z+)
  [0, 0, 1, 0, 1, 1, 1, 1, 1, 1, 0, 1],
  // WEST (x-)
  [0, 0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1],
  // EAST (x+)
  [1, 0, 0, 1, 0, 1, 1, 1, 1, 1, 1, 0],
];

const UVS = [
  [0, 1, 1, 1, 1, 0, 0, 0],
  [0, 1, 1, 1, 1, 0, 0, 0],
  [0, 1, 1, 1, 1, 0, 0, 0],
  [0, 1, 1, 1, 1, 0, 0, 0],
  [0, 1, 1, 1, 1, 0, 0, 0],
  [0, 1, 1, 1, 1, 0, 0, 0],
];

/** Is this id a plant that renders as a crossed billboard? */
function isPlant(id) {
  return id === TUFT || id === FLOWER_RED || id === FLOWER_BLUE;
}

/** Is this id a glowing block that should use the glow material? */
function isGlowing(id) {
  return id === EMBER;
}

/** Does the block hide the face of its neighbour? */
function isOpaque(world, x, y, z) {
  return world.isOpaque(x, y, z);
}

/** A merged mesh's vertex arrays, grown one face at a time. */
class MeshBuilder {
  constructor() {
    this.positions = [];
    this.normals = [];
    this.uvs = [];
    this.colors = [];
  }

  /** Add one 12-number face (4 corners x 3), carrying the block's tile colour. */
  pushFace(face, x, y, z, color) {
    const pos = POSITIONS[face];
    const uv = UVS[face];
    const norm = NORMALS[face];
    const base = this.positions.length / 3;
    for (let i = 0; i < 4; i += 1) {
      this.positions.push(x + pos[i * 3], y + pos[i * 3 + 1], z + pos[i * 3 + 2]);
      this.normals.push(norm[0], norm[1], norm[2]);
      this.uvs.push(uv[i * 2], uv[i * 2 + 1]);
      this.colors.push(color.r, color.g, color.b);
    }
    // Two triangles make the quad, in a fixed winding.
    this.indices = this.indices || [];
    this.indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }

  /** Fold the accumulated arrays into a single indexed BufferGeometry. */
  toGeometry() {
    if (this.positions.length === 0) return null;
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(this.positions, 3));
    geometry.setAttribute('normal', new THREE.Float32BufferAttribute(this.normals, 3));
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(this.uvs, 2));
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(this.colors, 3));
    geometry.setIndex(this.indices);
    geometry.computeBoundingSphere();
    return geometry;
  }
}

/** A crossed-billboard builder for plants: two diagonal quads sharing one cell. */
class PlantBuilder {
  constructor() {
    this.positions = [];
    this.normals = [];
    this.uvs = [];
    this.colors = [];
    this.indices = [];
  }

  /** Add one diagonal quad, tinted by the block's colour. */
  pushQuad(corners, color) {
    const base = this.positions.length / 3;
    for (const [px, py, pz, u, v] of corners) {
      this.positions.push(px, py, pz);
      this.normals.push(0, 1, 0);
      this.uvs.push(u, v);
      this.colors.push(color.r, color.g, color.b);
    }
    this.indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }

  toGeometry() {
    if (this.positions.length === 0) return null;
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(this.positions, 3));
    geometry.setAttribute('normal', new THREE.Float32BufferAttribute(this.normals, 3));
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(this.uvs, 2));
    geometry.setAttribute('color', new THREE.BufferAttribute(new Float32Array(this.colors), 3));
    geometry.setIndex(this.indices);
    geometry.computeBoundingSphere();
    return geometry;
  }
}

/** The tile's UV rectangle in the atlas, for a given tile index. */
function tileUV(tileIndex, uv) {
  const col = tileIndex % 4;
  const row = Math.floor(tileIndex / 4);
  const size = uv.tile;
  return {
    u0: col * size,
    v0: 1 - (row + 1) * size,
    u1: (col + 1) * size,
    v1: 1 - row * size,
  };
}

/** A face's UVs, mapped from the block's tile into the atlas. */
function faceUVs(tileIndex, uv) {
  const { u0, v0, u1, v1 } = tileUV(tileIndex, uv);
  return [u0, v1, u1, v1, u1, v0, u0, v0];
}

/** Write the face's UVs into the builder's last four corners. */
function applyUVs(builder, tileIndex, uv, face) {
  const uvs = faceUVs(tileIndex, uv);
  const start = builder.uvs.length - 8;
  for (let i = 0; i < 8; i += 1) builder.uvs[start + i] = uvs[i];
}

/** The block's colour, taken from its texture tile's average. */
function blockColor(id) {
  const def = BLOCKS[id];
  return new THREE.Color(def.color);
}

/** Mesh one chunk of the world: solid, glowing and plant geometry. */
export function meshChunk(world, cx, cz, uv) {
  const solid = new MeshBuilder();
  const glow = new MeshBuilder();
  const plants = new PlantBuilder();
  const baseX = cx * CHUNK;
  const baseZ = cz * CHUNK;

  for (let lz = 0; lz < CHUNK; lz += 1) {
    for (let lx = 0; lx < CHUNK; lx += 1) {
      const x = baseX + lx;
      const z = baseZ + lz;
      for (let y = 0; y < world.height; y += 1) {
        const id = world.get(x, y, z);
        if (id === AIR) continue;
        const def = BLOCKS[id];
        if (isPlant(id)) {
          // A crossed billboard: two diagonal quads, each tinted by the plant's colour.
          const color = blockColor(id);
          const { u0, v0, u1, v1 } = tileUV(def.tile.side, uv);
          const corners = [
            [x, y, z, u0, v1],
            [x + 1, y, z + 1, u1, v1],
            [x + 1, y + 1, z + 1, u1, v0],
            [x, y + 1, z, u0, v0],
          ];
          plants.pushQuad(corners, color);
          const corners2 = [
            [x + 1, y, z, u0, v1],
            [x, y, z + 1, u1, v1],
            [x, y + 1, z + 1, u1, v0],
            [x + 1, y + 1, z, u0, v0],
          ];
          plants.pushQuad(corners2, color);
          continue;
        }
        const target = isGlowing(id) ? glow : solid;
        const color = blockColor(id);
        for (let face = 0; face < 6; face += 1) {
          const [nx, ny, nz] = NORMALS[face];
          if (isOpaque(world, x + nx, y + ny, z + nz)) continue;
          target.pushFace(face, x, y, z, color);
          applyUVs(target, def.tile.side, uv, face);
        }
      }
    }
  }

  return {
    solid: solid.toGeometry(),
    glow: glow.toGeometry(),
    plants: plants.toGeometry(),
  };
}

// Authored in this session.
// R2 retry: re-authored by Freebuff session 12.
