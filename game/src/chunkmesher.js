// Turns one chunk of the voxel grid into merged buffer geometry: one mesh for the lit blocks, one for
// the glowing blocks and one for the crossed plant sprites. Faces between two solid blocks are dropped,
// and each visible face gets per-vertex ambient occlusion from the blocks around it, so the terrain
// reads as sculpted ground instead of flat cubes.
import * as THREE from 'three';
import { AIR, BLOCKS, CHUNK } from './config.js';
import { hash2 } from './rng.js';

// Each face: outward normal, the two axes that span it, its four corners in counter-clockwise order seen
// from outside, and which of the block's three tiles it wears.
const FACES = [
  {
    normal: [1, 0, 0],
    axes: [1, 2],
    shade: 0.8,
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
    shade: 0.87,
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
    shade: 0.5,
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
    shade: 0.74,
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
    shade: 0.9,
    tile: 'side',
    corners: [
      [1, 0, 0, 0, 0],
      [0, 0, 0, 1, 0],
      [0, 1, 0, 1, 1],
      [1, 1, 0, 0, 1],
    ],
  },
];

// Ambient occlusion, brightest to darkest.
const AO_STEPS = [0.48, 0.66, 0.84, 1.0];
// How much each face's brightness is tinted toward the sun's warm side.
const TINTS = [
  [1.0, 0.99, 0.96],
  [0.97, 0.98, 1.0],
  [1.0, 1.0, 1.0],
  [0.92, 0.94, 1.0],
  [0.99, 1.0, 1.0],
  [0.96, 0.97, 1.0],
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

  /** Append one quad: four [x,y,z,u,v] corners and a vertex colour. */
  quad(corners, normal, shade, tint, uvBox, colorScale, ao) {
    const base = this.vertexCount;
    for (let i = 0; i < 4; i += 1) {
      const c = corners[i];
      this.positions.push(c[0], c[1], c[2]);
      this.normals.push(normal[0], normal[1], normal[2]);
      this.uvs.push(uvBox.u0 + (uvBox.u1 - uvBox.u0) * c[3], uvBox.v0 + (uvBox.v1 - uvBox.v0) * c[4]);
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

/** The AO level for one corner of a face, from the three blocks around it in the face's outer cell. */
function cornerOcclusion(world, x, y, z, face, corner) {
  const n = face.normal;
  const ax = face.axes[0];
  const az = face.axes[1];
  const nx = x + n[0];
  const ny = y + n[1];
  const nz = z + n[2];
  const d1 = corner[ax] === 0 ? -1 : 1;
  const d2 = corner[az] === 0 ? -1 : 1;
  const offset = (axis, d) => {
    if (axis === 0) return [d, 0, 0];
    if (axis === 1) return [0, d, 0];
    return [0, 0, d];
  };
  const o1 = offset(ax, d1);
  const o2 = offset(az, d2);
  const side1 = world.isOpaque(nx + o1[0], ny + o1[1], nz + o1[2]) ? 1 : 0;
  const side2 = world.isOpaque(nx + o2[0], ny + o2[1], nz + o2[2]) ? 1 : 0;
  if (side1 === 1 && side2 === 1) return 0;
  const cornerOccluded = world.isOpaque(nx + o1[0] + o2[0], ny + o1[1] + o2[1], nz + o1[2] + o2[2]) ? 1 : 0;
  return 3 - (side1 + side2 + cornerOccluded);
}

/** Add the two crossed quads of a plant block at x,y,z. */
function addPlant(plants, world, x, y, z, id, uvBox, tint) {
  const scale = 1.0;
  const low = 0.12;
  const high = 0.88;
  const normal = [0, 1, 0];
  const planes = [
    [
      [low, 0, 0.5, 0, 0],
      [high, 0, 0.5, 1, 0],
      [high, 1, 0.5, 1, 1],
      [low, 1, 0.5, 0, 1],
    ],
    [
      [0.5, 0, high, 0, 0],
      [0.5, 0, low, 1, 0],
      [0.5, 1, low, 1, 1],
      [0.5, 1, high, 0, 1],
    ],
  ];
  for (const plane of planes) {
    const base = plants.vertexCount;
    for (const c of plane) {
      plants.positions.push(x + c[0], y + c[1] * scale, z + c[2]);
      plants.normals.push(0, 1, 0);
      plants.uvs.push(uvBox.u0 + (uvBox.u1 - uvBox.u0) * c[3], uvBox.v0 + (uvBox.v1 - uvBox.v0) * c[4]);
      // Plants keep a little of the daylight so they never read as black when the sun is behind them.
      plants.colors.push(0.92 * tint[0], 0.92 * tint[1], 0.92 * tint[2]);
    }
    plants.indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
    plants.vertexCount += 4;
  }
  void normal;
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

  for (let z = z0; z < z0 + CHUNK; z += 1) {
    for (let x = x0; x < x0 + CHUNK; x += 1) {
      for (let y = 0; y < world.height; y += 1) {
        const id = world.get(x, y, z);
        if (id === AIR) continue;
        const def = BLOCKS[id];
        if (def.plant === true) {
          const uvBox = uv(def.tile.top);
          addPlant(plants, world, x, y, z, id, uvBox, TINTS[2]);
          continue;
        }
        const builder = def.glow ? glow : solid;
        const colorScale = 0.94 + hash2(x * 7 + y * 13, z * 5 + y * 3, 91) * 0.12;
        for (let f = 0; f < FACES.length; f += 1) {
          const face = FACES[f];
          const neighbour = world.get(x + face.normal[0], y + face.normal[1], z + face.normal[2]);
          if (world.isOpaque(x + face.normal[0], y + face.normal[1], z + face.normal[2])) continue;
          void neighbour;
          const uvBox = uv(def.tile[face.tile]);
          const ao = def.glow
            ? null
            : [
                cornerOcclusion(world, x, y, z, face, face.corners[0]),
                cornerOcclusion(world, x, y, z, face, face.corners[1]),
                cornerOcclusion(world, x, y, z, face, face.corners[2]),
                cornerOcclusion(world, x, y, z, face, face.corners[3]),
              ];
          const corners = face.corners.map((c) => [x + c[0], y + c[1], z + c[2], c[3], c[4]]);
          builder.quad(corners, face.normal, face.shade, TINTS[f], uvBox, colorScale, ao);
        }
      }
    }
  }

  return { solid: solid.build(), glow: glow.build(), plants: plants.build() };
}

// Authored in this session.
