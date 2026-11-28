// Everything the game paints by hand: one 4x4 texture atlas for the blocks and plants, and the soft
// sprites for sun, clouds, water and glowing motes. Each tile is drawn on a canvas at load time, so
// the game ships no image files and makes no network request.
import * as THREE from 'three';
import { makeRng } from './rng.js';
import { TILE } from './config.js';

const TILE_PX = 64;
const COLS = 4;
const ATLAS_PX = TILE_PX * COLS;
const INSET = 0.6 / ATLAS_PX;

const clamp255 = (v) => (v < 0 ? 0 : v > 255 ? 255 : v | 0);

/** Fill tile `index` with a noisy base colour, opaque. */
function noisyBase(img, index, rgb, variance, rng) {
  const col = index % COLS;
  const row = Math.floor(index / COLS);
  for (let y = 0; y < TILE_PX; y += 1) {
    for (let x = 0; x < TILE_PX; x += 1) {
      const n = (rng() - 0.5) * 2 * variance;
      const at = ((row * TILE_PX + y) * ATLAS_PX + (col * TILE_PX + x)) * 4;
      img.data[at] = clamp255(rgb[0] + n);
      img.data[at + 1] = clamp255(rgb[1] + n);
      img.data[at + 2] = clamp255(rgb[2] + n);
      img.data[at + 3] = 255;
    }
  }
}

/** Paint the whole atlas, returning its canvas. */
function paintAtlas() {
  const canvas = document.createElement('canvas');
  canvas.width = ATLAS_PX;
  canvas.height = ATLAS_PX;
  const ctx = canvas.getContext('2d');
  const img = ctx.createImageData(ATLAS_PX, ATLAS_PX);
  const rng = makeRng(90210);

  const dirt = [136, 92, 57];
  const grass = [94, 166, 63];
  const stone = [130, 134, 143];
  const sand = [228, 209, 154];

  noisyBase(img, TILE.GRASS_TOP, grass, 20, rng);
  noisyBase(img, TILE.GRASS_SIDE, dirt, 16, rng);
  noisyBase(img, TILE.DIRT, dirt, 18, rng);
  noisyBase(img, TILE.STONE, stone, 15, rng);
  noisyBase(img, TILE.SAND, sand, 13, rng);
  noisyBase(img, TILE.LOG_SIDE, [120, 84, 48], 14, rng);
  noisyBase(img, TILE.LOG_TOP, [168, 128, 78], 12, rng);
  noisyBase(img, TILE.LEAVES, [54, 112, 54], 16, rng);
  noisyBase(img, TILE.SKYGRASS_BOTTOM, [112, 196, 140], 18, rng);
  noisyBase(img, TILE.SKYGRASS_SIDE, dirt, 16, rng);
  noisyBase(img, TILE.CRYSTAL_ORE, [48, 55, 72], 12, rng);
  noisyBase(img, TILE.EMBER, [72, 50, 44], 14, rng);
  noisyBase(img, TILE.PLANK, [198, 155, 100], 12, rng);

  for (const index of [TILE.FLOWER_RED, TILE.FLOWER_BLUE, TILE.TUFT]) {
    const col = index % COLS;
    const row = Math.floor(index / COLS);
    for (let y = 0; y < TILE_PX; y += 1) {
      for (let x = 0; x < TILE_PX; x += 1) {
        const at = ((row * TILE_PX + y) * ATLAS_PX + (col * TILE_PX + x)) * 4;
        img.data[at] = 0;
        img.data[at + 1] = 0;
        img.data[at + 2] = 0;
        img.data[at + 3] = 0;
      }
    }
  }
  ctx.putImageData(img, 0, 0);

  /** Run `draw` clipped to one tile and translated to its top-left corner. */
  const inTile = (index, draw) => {
    const col = index % COLS;
    const row = Math.floor(index / COLS);
    ctx.save();
    ctx.translate(col * TILE_PX, row * TILE_PX);
    ctx.beginPath();
    ctx.rect(0, 0, TILE_PX, TILE_PX);
    ctx.clip();
    draw(ctx);
    ctx.restore();
  };
  const dot = (x, y, w, h, color) => {
    ctx.fillStyle = color;
    ctx.fillRect(x, y, w, h);
  };

  // Meadow grass: bright blades over the speckled base.
  inTile(TILE.GRASS_TOP, () => {
    for (let i = 0; i < 46; i += 1) {
      const x = Math.floor(rng() * 62);
      const y = Math.floor(rng() * 62);
      dot(x, y, 1, 2 + Math.floor(rng() * 3), rng() > 0.5 ? '#7fc454' : '#4f8c36');
    }
    for (let i = 0; i < 5; i += 1) {
      dot(Math.floor(rng() * 60), Math.floor(rng() * 60), 3, 2, '#a7d96a');
    }
  });
  // Grass side: a green lip that spills over the dirt in short teeth.
  inTile(TILE.GRASS_SIDE, () => {
    dot(0, 0, 64, 13, '#5da03f');
    for (let x = 0; x < 64; x += 1) {
      const h = 13 + Math.floor(rng() * 8);
      dot(x, 13, 1, h - 13, rng() > 0.35 ? '#568f3a' : '#4a7f32');
    }
    for (let i = 0; i < 26; i += 1) {
      dot(Math.floor(rng() * 63), 18 + Math.floor(rng() * 44), 2, 2, rng() > 0.5 ? '#9a6a43' : '#62402a');
    }
  });
  inTile(TILE.DIRT, () => {
    for (let i = 0; i < 34; i += 1) {
      const shade = rng() > 0.5 ? '#a2714a' : '#6d472b';
      dot(Math.floor(rng() * 62), Math.floor(rng() * 62), 2, 2, shade);
    }
    for (let i = 0; i < 6; i += 1) dot(Math.floor(rng() * 60), Math.floor(rng() * 60), 3, 2, '#b58357');
  });
  inTile(TILE.STONE, () => {
    ctx.strokeStyle = '#5f636c';
    ctx.lineWidth = 1;
    for (let i = 0; i < 3; i += 1) {
      ctx.beginPath();
      let x = rng() * 64;
      let y = rng() * 64;
      ctx.moveTo(x, y);
      for (let s = 0; s < 4; s += 1) {
        x += (rng() - 0.5) * 22;
        y += rng() * 12;
        ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
    for (let i = 0; i < 20; i += 1) dot(Math.floor(rng() * 63), Math.floor(rng() * 63), 2, 1, '#9ba0a9');
  });
  inTile(TILE.SAND, () => {
    for (let i = 0; i < 40; i += 1) {
      dot(Math.floor(rng() * 63), Math.floor(rng() * 63), 1, 1, rng() > 0.5 ? '#f4e8bd' : '#c9b37c');
    }
    for (let i = 0; i < 3; i += 1) dot(Math.floor(rng() * 62), Math.floor(rng() * 62), 3, 2, '#fff6d8');
  });
  inTile(TILE.LOG_SIDE, () => {
    for (let i = 0; i < 24; i += 1) {
      const x = Math.floor(rng() * 63);
      dot(x, 0, 1 + Math.floor(rng() * 2), 64, rng() > 0.5 ? 'rgba(92,60,32,0.55)' : 'rgba(158,114,64,0.5)');
    }
    dot(0, 0, 3, 64, 'rgba(70,45,24,0.55)');
    dot(61, 0, 3, 64, 'rgba(70,45,24,0.55)');
    ctx.fillStyle = '#4b2f1a';
    ctx.beginPath();
    ctx.ellipse(30, 26, 5, 8, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#7a512c';
    ctx.beginPath();
    ctx.ellipse(30, 26, 2.5, 4.5, 0, 0, Math.PI * 2);
    ctx.fill();
  });
  inTile(TILE.LOG_TOP, () => {
    ctx.strokeStyle = 'rgba(112,76,40,0.85)';
    for (let r = 5; r < 30; r += 5) {
      ctx.beginPath();
      ctx.arc(32, 32, r, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.fillStyle = '#5c3d22';
    ctx.beginPath();
    ctx.arc(32, 32, 4, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(74,48,26,0.9)';
    ctx.beginPath();
    ctx.arc(32, 32, 30, 0, Math.PI * 2);
    ctx.stroke();
  });
  inTile(TILE.LEAVES, () => {
    for (let i = 0; i < 90; i += 1) {
      const x = Math.floor(rng() * 61);
      const y = Math.floor(rng() * 61);
      const light = rng();
      dot(x, y, 3, 2, light > 0.66 ? '#79b45c' : light > 0.33 ? '#3d7b3a' : '#2c5f2f');
    }
    for (let i = 0; i < 7; i += 1) dot(Math.floor(rng() * 58), Math.floor(rng() * 58), 5, 4, 'rgba(26,56,28,0.55)');
  });
  // Hanging sod: the upside-down island's walkable face, a brighter, cooler meadow.
  inTile(TILE.SKYGRASS_BOTTOM, () => {
    for (let i = 0; i < 55; i += 1) {
      const x = Math.floor(rng() * 62);
      const y = Math.floor(rng() * 62);
      dot(x, y, 1, 2, rng() > 0.5 ? '#9ee2ac' : '#63b581');
    }
    for (let i = 0; i < 10; i += 1) dot(Math.floor(rng() * 60), Math.floor(rng() * 60), 2, 2, '#c8f2c0');
  });
  inTile(TILE.SKYGRASS_SIDE, () => {
    dot(0, 50, 64, 14, '#69bd8a');
    for (let x = 0; x < 64; x += 1) {
      const h = 6 + Math.floor(rng() * 8);
      dot(x, 50 - h, 1, h + 1, rng() > 0.4 ? '#58a878' : '#4f9a6d');
    }
    for (let i = 0; i < 24; i += 1) dot(Math.floor(rng() * 63), Math.floor(rng() * 44), 2, 2, rng() > 0.5 ? '#9a6a43' : '#5f3d28');
  });
  // Skyshard vein: basalt with bright crystal facets sunk into it.
  inTile(TILE.CRYSTAL_ORE, () => {
    for (let i = 0; i < 26; i += 1) dot(Math.floor(rng() * 63), Math.floor(rng() * 63), 2, 2, '#5b6478');
    const shard = (cx, cy, w, h, hue) => {
      ctx.fillStyle = hue;
      ctx.beginPath();
      ctx.moveTo(cx, cy - h);
      ctx.lineTo(cx + w, cy - h * 0.2);
      ctx.lineTo(cx + w * 0.55, cy + h);
      ctx.lineTo(cx - w * 0.6, cy + h * 0.7);
      ctx.lineTo(cx - w, cy - h * 0.3);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = 'rgba(214,255,255,0.9)';
      ctx.lineWidth = 1;
      ctx.stroke();
    };
    shard(20, 30, 11, 16, '#1fa7c4');
    shard(43, 22, 8, 11, '#42e6f2');
    shard(40, 48, 12, 10, '#2bc3d8');
    shard(17, 51, 7, 7, '#7bf7ff');
    ctx.fillStyle = 'rgba(240,255,255,0.95)';
    for (let i = 0; i < 5; i += 1) dot(Math.floor(rng() * 62), Math.floor(rng() * 62), 2, 2, '#bdfbff');
  });
  inTile(TILE.EMBER, () => {
    ctx.strokeStyle = 'rgba(255,132,54,0.95)';
    ctx.shadowColor = 'rgba(255,140,60,0.9)';
    ctx.shadowBlur = 6;
    ctx.lineWidth = 2;
    for (let i = 0; i < 4; i += 1) {
      ctx.beginPath();
      let x = rng() * 64;
      let y = rng() * 64;
      ctx.moveTo(x, y);
      for (let s = 0; s < 3; s += 1) {
        x += (rng() - 0.5) * 20;
        y += (rng() - 0.5) * 20;
        ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
    ctx.shadowBlur = 0;
    for (let i = 0; i < 6; i += 1) dot(Math.floor(rng() * 62), Math.floor(rng() * 62), 3, 2, '#ffc25e');
  });
  inTile(TILE.PLANK, () => {
    dot(0, 0, 64, 2, 'rgba(112,80,44,0.8)');
    dot(0, 31, 64, 2, 'rgba(112,80,44,0.8)');
    dot(0, 62, 64, 2, 'rgba(112,80,44,0.8)');
    dot(20, 3, 2, 28, 'rgba(112,80,44,0.6)');
    dot(47, 33, 2, 28, 'rgba(112,80,44,0.6)');
    for (let i = 0; i < 22; i += 1) dot(Math.floor(rng() * 63), Math.floor(rng() * 63), 2 + Math.floor(rng() * 4), 1, rng() > 0.5 ? '#d9b37c' : '#b08650');
  });

  // Emberbell: a red bell flower on a green stem.
  inTile(TILE.FLOWER_RED, () => {
    dot(31, 30, 2, 34, '#3d7a37');
    dot(33, 44, 8, 2, '#4b8c40');
    dot(23, 48, 8, 2, '#4b8c40');
    ctx.fillStyle = '#e2574a';
    for (let p = 0; p < 6; p += 1) {
      const a = (p / 6) * Math.PI * 2;
      ctx.beginPath();
      ctx.ellipse(32 + Math.cos(a) * 8, 22 + Math.sin(a) * 8, 6, 5, a, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = '#ffd479';
    ctx.beginPath();
    ctx.arc(32, 22, 5, 0, Math.PI * 2);
    ctx.fill();
  });
  // Skylark bloom: a blue star flower.
  inTile(TILE.FLOWER_BLUE, () => {
    dot(31, 32, 2, 32, '#3d7a37');
    dot(33, 46, 8, 2, '#4b8c40');
    ctx.fillStyle = '#8fa8f5';
    for (let p = 0; p < 5; p += 1) {
      const a = (p / 5) * Math.PI * 2;
      ctx.beginPath();
      ctx.ellipse(32 + Math.cos(a) * 9, 20 + Math.sin(a) * 9, 7, 4, a, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = '#fff3c4';
    ctx.beginPath();
    ctx.arc(32, 20, 4, 0, Math.PI * 2);
    ctx.fill();
  });
  // Reed tuft: a handful of tall blades.
  inTile(TILE.TUFT, () => {
    ctx.strokeStyle = '#6fae45';
    ctx.lineWidth = 2;
    for (let i = 0; i < 7; i += 1) {
      const x = 12 + i * 6;
      ctx.beginPath();
      ctx.moveTo(x, 64);
      ctx.quadraticCurveTo(x + (rng() - 0.5) * 12, 40, x + (rng() - 0.5) * 18, 16 + rng() * 14);
      ctx.stroke();
    }
    ctx.strokeStyle = '#9ad46a';
    ctx.lineWidth = 1;
    for (let i = 0; i < 5; i += 1) {
      const x = 16 + i * 8;
      ctx.beginPath();
      ctx.moveTo(x, 64);
      ctx.quadraticCurveTo(x + 4, 42, x - 4, 22 + rng() * 12);
      ctx.stroke();
    }
  });

  return canvas;
}

/** The radial soft sprite used by motes, sparkles and the sun. */
function radialSprite(size, inner, outer, softness = 0.25) {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const g = ctx.createRadialGradient(size / 2, size / 2, size * 0.04, size / 2, size / 2, size / 2);
  g.addColorStop(0, inner);
  g.addColorStop(softness, inner);
  g.addColorStop(1, outer);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  return canvas;
}

/** A tileable water sheet: soft caustic ribbons on a translucent teal. */
function paintWater() {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#2f7f92';
  ctx.fillRect(0, 0, size, size);
  const rng = makeRng(4242);
  for (let i = 0; i < 26; i += 1) {
    const y0 = rng() * size;
    ctx.strokeStyle = `rgba(${180 + rng() * 60 | 0}, ${235 + rng() * 20 | 0}, 255, ${0.10 + rng() * 0.22})`;
    ctx.lineWidth = 1 + rng() * 2;
    ctx.beginPath();
    for (let x = -8; x <= size + 8; x += 8) {
      const y = y0 + Math.sin((x / size) * Math.PI * 2 * (1 + Math.floor(rng() * 2)) + i) * 5;
      if (x === -8) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
  }
  return canvas;
}

/** A soft cloud puff: many blurred blobs inside a 256 square. */
function paintCloud() {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const rng = makeRng(777);
  for (let i = 0; i < 26; i += 1) {
    const x = size * (0.18 + rng() * 0.64);
    const y = size * (0.34 + rng() * 0.34);
    const r = 22 + rng() * 44;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, 'rgba(255,250,240,0.55)');
    g.addColorStop(0.6, 'rgba(255,246,232,0.22)');
    g.addColorStop(1, 'rgba(255,246,232,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  return canvas;
}

/**
 * Build the block atlas and the sprites the scene reuses. Returns the atlas texture (with a `uv`
 * function for a tile's four texture coordinates) and a bag of small textures.
 */
export function buildTextures() {
  const atlas = new THREE.CanvasTexture(paintAtlas());
  atlas.colorSpace = THREE.SRGBColorSpace;
  atlas.magFilter = THREE.NearestFilter;
  atlas.minFilter = THREE.LinearMipmapLinearFilter;
  atlas.generateMipmaps = true;
  atlas.anisotropy = 4;

  const uv = (index) => {
    const col = index % COLS;
    const row = Math.floor(index / COLS);
    const u0 = col / COLS + INSET;
    const u1 = (col + 1) / COLS - INSET;
    const v1 = 1 - row / COLS - INSET;
    const v0 = 1 - (row + 1) / COLS + INSET;
    return { u0, u1, v0, v1 };
  };

  const sprite = (canvas) => {
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  };
  const water = sprite(paintWater());
  water.wrapS = THREE.RepeatWrapping;
  water.wrapT = THREE.RepeatWrapping;
  water.repeat.set(3, 3);

  return {
    atlas,
    uv,
    mote: sprite(radialSprite(64, 'rgba(255,236,190,1)', 'rgba(255,186,90,0)')),
    spark: sprite(radialSprite(64, 'rgba(220,255,255,1)', 'rgba(90,230,255,0)')),
    sun: sprite(radialSprite(256, 'rgba(255,247,214,1)', 'rgba(255,168,74,0)', 0.16)),
    cloud: sprite(paintCloud()),
    water,
  };
}

// Authored in this session.
