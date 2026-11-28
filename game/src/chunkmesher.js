// Turns one chunk of the voxel grid into merged buffer geometry: one mesh for the lit blocks, one for
// glowing blocks and one for the crossed plant sprites. Faces between two opaque blocks are dropped,
// and each visible face carries per-vertex ambient occlusion from the blocks around it, so the terrain
// reads as sculpted ground instead of flat cubes. Vertices stay local to the chunk, which the world
// places at its own origin, so every chunk mesh stays small and cheap to cull.
import * as THREE from 'three';
import { AIR, BLOCKS, CHUNK } from './config.js';
import { hash2 } from './rng.js';

// Each face: outward normal, the two axes that span it, a base shade, which tile it wears, and its
// four corners in counter-clockwise order seen from outside, each with its u,v within the tile.
const FACES = [
  {
    normal: [1, 0, 0],
    axes: [1, 2],
    shade: 0.88,
    tile: 'side',
    corners: [
      [1, 0, 1, 0, 0],
      [1, 0, 0, 1, 0],
      [1, 1, 0, 1, 1],
      [1, 1, 1, 0, 1],
    ],
  },
  {
    normal: [-1, 0, 0],
    axes: [1, 2],
    shade: 0.82,
    tile: 'side',
    corners: [
      [0, 0, 0, 0, 0],
      [0, 0, 1, 1, 0],
      [0, 1, 1, 1, 1],
      [0, 1, 0, 0, 1],
    ],
  },
  {
    normal: [0, 1, 0],
    axes: [0, 2],
    shade: 1.0,
    tile: 'top',
    corners: [
      [0, 1, 1, 0, 1],
      [1, 1, 1, 1, 1],
      [1, 1, 0, 1, 0],
      [0, 1, 0, 0, 0],
    ],
  },
  {
    normal: [0, -1, 0],
    axes: [0, 2],
    shade: 0.74,
    tile: 'bottom',
    corners: [
      [0, 0, 0, 0, 0],
      [1, 0, 0, 1, 0],
      [1, 0, 1, 1, 1],
      [0, 0, 1, 0, 1],
    ],
  },
  {
    normal: [0, 0, 1],
    axes: [0, 1],
    shade: 0.92,
    tile: 'side',
    corners: [
      [0, 0, 1, 0, 0],
      [1, 0, 1, 1, 0],
      [1, 1, 1, 1, 1],
      [0, 1, 1, 0, 1],
    ],
  },
  {
    normal: [0, 0, -1],
    axes: [0, 1],
    shade: 0.78,
    tile: 'side',
    corners: [
      [1, 0, 0, 0, 0],
      [0, 0, 0, 1, 0],
      [0, 1, 0, 1, 1],
      [1, 1, 0, 0, 1],
    ],
  },
];

/** Ambient occlusion, darkest to brightest: four levels a vertex can take. */
const AO_STEPS = [0.56, 0.73, 0.88, 1.0];
/** How each face's brightness is tinted: the sun's warm side, the cool shade side. */
const TINTS = [
  [1.0, 0.98, 0.93],
  [0.95, 0.98, 1.0],
  [1.0, 1.0, 1.0],
  [0.92, 0.96, 1.0],
  [1.0, 0.99, 0.97],
  [0.96, 0.98, 1.0],
];
/** The two quads of a plant, as fractions of its cell: a slight sway, so a meadow is not printed. */
const PLANT_LOW = 0.14;
const PLANT_HIGH = 0.86;

/** A growable pile of vertices and triangles for one kind of block. */
class MeshBuilder {
  constructor() {
    this.positions = [];
    this.normals = [];
    this.uvs = [];
    this.colors = [];
    this.indices = [];
    this.vertexCount = 0;
  }

  /** Append one quad: four [x,y,z,u,v] corners, a normal, brightness, tint, tile and AO levels. */
  quad(corners, normal, shade, tint, tile, colorScale, ao) {
    const base = this.vertexCount;
    for (let i = 0; i < 4; i += 1) {
      const c = corners[i];
      this.positions.push(c[0], c[1], c[2]);
      this.normals.push(normal[0], normal[1], normal[2]);
      this.uvs.push(tile.u0 + (tile.u1 - tile.u0) * c[3], tile.v0 + (tile.v1 - tile.v0) * c[4]);
      const b = shade * (ao === null ? 1 : AO_STEPS[ao[i]]) * colorScale;
      this.colors.push(b * tint[0], b * tint[1], b * tint[2]);
    }
    this.indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
    this.vertexCount += 4;
  }

  /** Append two crossed quads: a plant sprite standing in its cell. */
  plant(lx, y, lz, tile, tint) {
    const planes = [
      [
        [lx + PLANT_LOW, y, lz + 0.5, 0, 0],
        [lx + PLANT_HIGH, y, lz + 0.5, 1, 0],
        [lx + PLANT_HIGH, y + 1, lz + 0.5, 1, 1],
        [lx + PLANT_LOW, y + 1, lz + 0.5, 0, 1],
      ],
      [
        [lx + 0.5, y, lz + PLANT_HIGH, 0, 0],
        [lx + 0.5, y, lz + PLANT_LOW, 1, 0],
        [lx + 0.5, y + 1, lz + PLANT_LOW, 1, 1],
        [lx + 0.5, y + 1, lz + PLANT_HIGH, 0, 1],
      ],
    ];
    for (const plane of planes) {
      const base = this.vertexCount;
      for (const c of plane) {
        this.positions.push(c[0], c[1], c[2]);
        // Plant quads face up, so the sun lights their tops and the sky fill keeps them alive.
        this.normals.push(0, 1, 0);
        this.uvs.push(tile.u0 + (tile.u1 - tile.u0) * c[3], tile.v0 + (tile.v1 - tile.v0) * c[4]);
        this.colors.push(tint[0], tint[1], tint[2]);
      }
      this.indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
      this.vertexCount += 4;
    }
  }

  /** The finished BufferGeometry, or null when nothing was added. */
  build() {
    if (this.vertexCount === 0) return null;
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

/** One block's occupancy as a 0/1 weight, for the AO sum. */
function solidAt(world, x, y, z) {
  return world.isOpaque(x, y, z) ? 1 : 0;
}

/**
 * The AO level of one corner, from the three blocks around it in the face's outer cell: the two edge
 * neighbours and the diagonal. A corner between two walls is fully dark; a lone wall shades it once.
 */
function cornerOcclusion(world, x, y, z, face, corner) {
  const [nx0, ny0, nz0] = face.normal;
  const ax = face.axes[0];
  const az = face.axes[1];
  const nx = x + nx0;
  const ny = y + ny0;
  const nz = z + nz0;
  const da = corner[ax] === 0 ? -1 : 1;
  const db = corner[az] === 0 ? -1 : 1;
  const oax = ax === 0 ? [da, 0, 0] : ax === 1 ? [0, da, 0] : [0, 0, da];
  const oaz = az === 0 ? [db, 0, 0] : az === 1 ? [0, db, 0] : [0, 0, db];
  const side1 = solidAt(world, nx + oax[0], ny + oax[1], nz + oax[2]);
  const side2 = solidAt(world, nx + oaz[0], ny + oaz[1], nz + oaz[2]);
  // Two walls meeting at the corner close it off entirely, whatever the diagonal says.
  if (side1 === 1 && side2 === 1) return 0;
  const both = solidAt(world, nx + oax[0] + oaz[0], ny + oax[1] + oaz[1], nz + oax[2] + oaz[2]);
  return 3 - (side1 + side2 + both);
}

/** The band of a chunk's columns that can hold blocks, as {low, high}; high stays below low when empty. */
function occupiedBand(world, x0, z0) {
  const height = world.height;
  let low = height;
  let high = -1;
  for (let z = z0; z < z0 + CHUNK; z += 1) {
    for (let x = x0; x < x0 + CHUNK; x += 1) {
      for (let y = 0; y < height; y += 1) {
        if (world.get(x, y, z) === AIR) continue;
        if (y < low) low = y;
        break;
      }
      for (let y = height - 1; y >= 0; y -= 1) {
        if (world.get(x, y, z) === AIR) continue;
        if (y > high) high = y;
        break;
      }
    }
  }
  return { low, high };
}

/**
 * Mesh one chunk: returns `{ solid, glow, plants }` geometries (null where nothing is drawn). `world`
 * must offer get(x,y,z), isOpaque(x,y,z) and height, and `uv` maps a tile index to its coordinates.
 */
export function meshChunk(world, chunkX, chunkZ, uv) {
  const solid = new MeshBuilder();
  const glow = new MeshBuilder();
  const plants = new MeshBuilder();
  const x0 = chunkX * CHUNK;
  const z0 = chunkZ * CHUNK;

  // Most of a chunk is empty air, so only the band of rows that holds blocks is walked.
  const { low, high } = occupiedBand(world, x0, z0);
  if (high < 0) return { solid: null, glow: null, plants: null };

  for (let z = z0; z < z0 + CHUNK; z += 1) {
    for (let x = x0; x < x0 + CHUNK; x += 1) {
      for (let y = low; y <= high; y += 1) {
        const id = world.get(x, y, z);
        if (id === AIR) continue;
        const def = BLOCKS[id];
        const lx = x - x0;
        const lz = z - z0;
        if (def.plant === true) {
          const sway = 0.92 + hash2(x * 3 + z * 11, y * 7, 17) * 0.13;
          plants.plant(lx, y, lz, uv(def.tile.top), [sway, sway * 1.02, sway * 0.93]);
          continue;
        }
        const builder = def.glow ? glow : solid;
        // A shade of difference per block keeps a wall of one material from looking poured.
        const colorScale = 0.95 + hash2(x * 7 + y * 13, z * 5 + y * 3, 91) * 0.1;
        for (let f = 0; f < FACES.length; f += 1) {
          const face = FACES[f];
          const n = face.normal;
          if (world.isOpaque(x + n[0], y + n[1], z + n[2])) continue;
          const tile = uv(def.tile[face.tile]);
          const c = face.corners;
          const ao = def.glow
            ? null
            : [
                cornerOcclusion(world, x, y, z, face, c[0]),
                cornerOcclusion(world, x, y, z, face, c[1]),
                cornerOcclusion(world, x, y, z, face, c[2]),
                cornerOcclusion(world, x, y, z, face, c[3]),
              ];
          builder.quad(
            [
              [lx + c[0][0], y + c[0][1], lz + c[0][2], c[0][3], c[0][4]],
              [lx + c[1][0], y + c[1][1], lz + c[1][2], c[1][3], c[1][4]],
              [lx + c[2][0], y + c[2][1], lz + c[2][2], c[2][3], c[2][4]],
              [lx + c[3][0], y + c[3][1], lz + c[3][2], c[3][3], c[3][4]],
            ],
            face.normal,
            face.shade,
            TINTS[f],
            tile,
            colorScale,
            ao,
          );
        }
      }
    }
  }

  return { solid: solid.build(), glow: glow.build(), plants: plants.build() };
}

// Authored in this session.
