// Turns one chunk of the voxel grid into merged buffer geometry: one mesh for the lit blocks, one for
// the glowing blocks and one for the crossed plant sprites. Faces between two solid blocks are dropped,
// and each visible face gets per-vertex ambient occlusion from the blocks around it, so the terrain
// reads as sculpted ground instead of flat cubes. Vertices are local to the chunk, which is placed at
// its own origin by the world, so a chunk mesh is small and easy to cull.
import * as THREE from 'three';
import { AIR, BLOCKS, CHUNK } from './config.js';
import { hash2 } from './rng.js';

// Each face: outward normal, the two axes that span it, a base shade, its four corners in
// counter-clockwise order seen from outside (with their u,v in the tile), and which tile it wears.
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

/** Ambient occlusion, brightest to darkest: four levels per vertex. */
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

/** The AO level of one corner, from the three blocks around it in the face's outer cell. */
function cornerOcclusion(world, x, y, z, face, corner) {
  const n = face.normal;
  const ax = face.axes[0];
  const az = face.axes[1];
  const nx = x + n[0];
  const ny = y + n[1];
  const nz = z + n[2];
  const da = corner[ax] === 0 ? -1 : 1;
  const db = corner[az] === 0 ? -1 : 1;
  const oax = ax === 0 ? [da, 0, 0] : ax === 1 ? [0, da, 0] : [0, 0, da];
  const oaz = az === 0 ? [db, 0, 0] : az === 1 ? [0, db, 0] : [0, 0, db];
  const side1 = world.isOpaque(nx + oax[0], ny + oax[1], nz + oax[2]) ? 1 : 0;
  if (side1 === 1 && world.isOpaque(nx + oaz[0], ny + oaz[1], nz + oaz[2])) return 0;
  const side2 = world.isOpaque(nx + oaz[0], ny + oaz[1], nz + oaz[2]) ? 1 : 0;
  const both = world.isOpaque(
    nx + oax[0] + oaz[0],
    ny + oax[1] + oaz[1],
    nz + oax[2] + oaz[2],
  ) ? 1 : 0;
  return 3 - (side1 + side2 + both);
}

/** Add the two crossed quads of a plant block, local to the chunk. */
function addPlant(plants, lx, y, lz, tile, tint) {
  const low = 0.14;
  const high = 0.86;
  const planes = [
    [
      [lx + low, y, lz + 0.5, 0, 0],
      [lx + high, y, lz + 0.5, 1, 0],
      [lx + high, y + 1, lz + 0.5, 1, 1],
      [lx + low, y + 1, lz + 0.5, 0, 1],
    ],
    [
      [lx + 0.5, y, lz + high, 0, 0],
      [lx + 0.5, y, lz + low, 1, 0],
      [lx + 0.5, y + 1, lz + low, 1, 1],
      [lx + 0.5, y + 1, lz + high, 0, 1],
    ],
  ];
  for (const plane of planes) {
    const base = plants.vertexCount;
    for (const c of plane) {
      plants.positions.push(c[0], c[1], c[2]);
      // Plant quads face up so the sun lights their tops and the sky fill keeps them alive.
      plants.normals.push(0, 1, 0);
      plants.uvs.push(tile.u0 + (tile.u1 - tile.u0) * c[3], tile.v0 + (tile.v1 - tile.v0) * c[4]);
      plants.colors.push(tint[0], tint[1], tint[2]);
    }
    plants.indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
    plants.vertexCount += 4;
  }
}

/**
 * Mesh one chunk: returns `{ solid, glow, plants }` geometries (null where nothing is drawn). `world`
 * must offer get(x,y,z) and isOpaque(x,y,z), and `uv` maps a tile index to its texture coordinates.
 */
export function meshChunk(world, chunkX, chunkZ, uv) {
  const solid = new MeshBuilder();
  const glow = new MeshBuilder();
  const plants = new MeshBuilder();
  const x0 = chunkX * CHUNK;
  const z0 = chunkZ * CHUNK;
  const height = world.height;

  // Only walk the band of the column that holds blocks: most of a chunk is empty air.
  let low = height;
  let high = -1;
  for (let z = z0; z < z0 + CHUNK; z += 1) {
    for (let x = x0; x < x0 + CHUNK; x += 1) {
      for (let y = 0; y < height; y += 1) {
        if (world.get(x, y, z) === AIR) continue;
        if (y < low) low = y;
        if (y > high) high = y;
        break;
      }
      for (let y = height - 1; y >= 0; y -= 1) {
        if (world.get(x, y, z) === AIR) continue;
        if (y > high) high = y;
        if (y < low) low = y;
        break;
      }
    }
  }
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
          addPlant(plants, lx, y, lz, uv(def.tile.top), [0.99, 1.0, 0.93]);
          continue;
        }
        const builder = def.glow ? glow : solid;
        const colorScale = 0.95 + hash2(x * 7 + y * 13, z * 5 + y * 3, 91) * 0.1;
        for (let f = 0; f < FACES.length; f += 1) {
          const face = FACES[f];
          if (world.isOpaque(x + face.normal[0], y + face.normal[1], z + face.normal[2])) continue;
          const tile = uv(def.tile[face.tile]);
          const ao = def.glow
            ? null
            : [
                cornerOcclusion(world, x, y, z, face, face.corners[0]),
                cornerOcclusion(world, x, y, z, face, face.corners[1]),
                cornerOcclusion(world, x, y, z, face, face.corners[2]),
                cornerOcclusion(world, x, y, z, face, face.corners[3]),
              ];
          const c = face.corners;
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
