// Everything the game paints by hand: one 4x4 atlas for blocks and plants, and the soft sprites for
// the sun, clouds, water, light motes, shard beams and flip pads. Every tile is painted into a canvas
// at load time, so the game ships no image files and fetches nothing over the network.
import * as THREE from 'three';
import { makeRng } from './rng.js';
import { TILE } from './config.js';

const TILE_PX = 64;
const COLS = 4;
const ATLAS_PX = TILE_PX * COLS;
/** A hair of inset, so mipmapping never bleeds a neighbouring tile in at the edges. */
const INSET = 0.75 / ATLAS_PX;

/** A byte of colour, clamped. */
const byte = (v) => (v < 0 ? 0 : v > 255 ? 255 : v | 0);

/** The atlas offset of a tile's first pixel. */
function tileOrigin(index) {
  return { col: index % COLS, row: Math.floor(index / COLS) };
}

/** Fill tile `index` with a noisy base colour, opaque. */
function noisyBase(img, index, rgb, variance, rng) {
  const { col, row } = tileOrigin(index);
  for (let y = 0; y < TILE_PX; y += 1) {
    for (let x = 0; x < TILE_PX; x += 1) {
      const n = (rng() - 0.5) * 2 * variance;
      const at = ((row * TILE_PX + y) * ATLAS_PX + (col * TILE_PX + x)) * 4;
      img.data[at] = byte(rgb[0] + n);
      img.data[at + 1] = byte(rgb[1] + n);
      img.data[at + 2] = byte(rgb[2] + n);
      img.data[at + 3] = 255;
    }
  }
}

/** Clear one tile to fully transparent, for the plants to be painted over. */
function clearTile(img, index) {
  const { col, row } = tileOrigin(index);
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

/** Paint the whole block atlas, returning its canvas. */
function paintAtlas() {
  const canvas = document.createElement('canvas');
  canvas.width = ATLAS_PX;
  canvas.height = ATLAS_PX;
  const ctx = canvas.getContext('2d');
  const img = ctx.createImageData(ATLAS_PX, ATLAS_PX);
  const rng = makeRng(90210);

  const dirt = [152, 106, 68];
  const grass = [124, 196, 86];
  const stone = [146, 151, 162];
  const sand = [240, 224, 176];

  // The flat bases first, one per tile, then the details are painted over them in canvas space.
  noisyBase(img, TILE.GRASS_TOP, grass, 16, rng);
  noisyBase(img, TILE.GRASS_SIDE, dirt, 15, rng);
  noisyBase(img, TILE.DIRT, dirt, 17, rng);
  noisyBase(img, TILE.STONE, stone, 14, rng);
  noisyBase(img, TILE.SAND, sand, 11, rng);
  noisyBase(img, TILE.LOG_SIDE, [138, 98, 58], 13, rng);
  noisyBase(img, TILE.LOG_TOP, [186, 146, 92], 11, rng);
  noisyBase(img, TILE.LEAVES, [70, 138, 66], 15, rng);
  noisyBase(img, TILE.SKYGRASS_BOTTOM, [126, 218, 166], 16, rng);
  noisyBase(img, TILE.SKYGRASS_SIDE, dirt, 15, rng);
  noisyBase(img, TILE.CRYSTAL_ORE, [56, 66, 88], 11, rng);
  noisyBase(img, TILE.EMBER, [88, 62, 52], 13, rng);
  noisyBase(img, TILE.PLANK, [214, 172, 112], 11, rng);

  for (const index of [TILE.FLOWER_RED, TILE.FLOWER_BLUE, TILE.TUFT]) clearTile(img, index);
  ctx.putImageData(img, 0, 0);

  /** Run `draw` clipped to one tile and translated to its top-left corner. */
  const inTile = (index, draw) => {
    const { col, row } = tileOrigin(index);
    ctx.save();
    ctx.translate(col * TILE_PX, row * TILE_PX);
    ctx.beginPath();
    ctx.rect(0, 0, TILE_PX, TILE_PX);
    ctx.clip();
    draw(ctx);
    ctx.restore();
  };
  /** One flat rectangle of colour inside the tile being drawn. */
  const dot = (x, y, w, h, color) => {
    ctx.fillStyle = color;
    ctx.fillRect(x, y, w, h);
  };

  // Meadow grass from above: bright blades crawling over the speckled base.
  inTile(TILE.GRASS_TOP, () => {
    for (let i = 0; i < 54; i += 1) {
      const x = Math.floor(rng() * 62);
      const y = Math.floor(rng() * 62);
      dot(x, y, 1, 2 + Math.floor(rng() * 3), rng() > 0.5 ? '#9bda62' : '#5ea23e');
    }
    for (let i = 0; i < 8; i += 1) {
      dot(Math.floor(rng() * 60), Math.floor(rng() * 60), 3, 2, '#c2ec84');
    }
  });
  // Grass side: a green lip spilling over the loam in short teeth.
  inTile(TILE.GRASS_SIDE, () => {
    dot(0, 0, 64, 15, '#74b94b');
    for (let x = 0; x < 64; x += 1) {
      const h = 15 + Math.floor(rng() * 9);
      dot(x, 15, 1, h - 15, rng() > 0.35 ? '#68a943' : '#578f37');
    }
    for (let i = 0; i < 24; i += 1) {
      dot(Math.floor(rng() * 63), 20 + Math.floor(rng() * 42), 2, 2, rng() > 0.5 ? '#a97449' : '#6f4a2f');
    }
  });
  inTile(TILE.DIRT, () => {
    for (let i = 0; i < 32; i += 1) {
      dot(Math.floor(rng() * 62), Math.floor(rng() * 62), 2, 2, rng() > 0.5 ? '#b07c50' : '#7a5232');
    }
    for (let i = 0; i < 6; i += 1) dot(Math.floor(rng() * 60), Math.floor(rng() * 60), 3, 2, '#c8935f');
  });
  // Basalt: cool stone with pale seams, so cliffs read against the meadow.
  inTile(TILE.STONE, () => {
    ctx.strokeStyle = 'rgba(96,102,116,0.85)';
    ctx.lineWidth = 1;
    for (let i = 0; i < 4; i += 1) {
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
    for (let i = 0; i < 26; i += 1) dot(Math.floor(rng() * 63), Math.floor(rng() * 63), 2, 1, rng() > 0.5 ? '#b6bcc8' : '#7d8492');
  });
  inTile(TILE.SAND, () => {
    for (let i = 0; i < 44; i += 1) {
      dot(Math.floor(rng() * 63), Math.floor(rng() * 63), 1, 1, rng() > 0.5 ? '#fdf2c9' : '#d6bf8c');
    }
    for (let i = 0; i < 4; i += 1) dot(Math.floor(rng() * 62), Math.floor(rng() * 62), 3, 2, '#fffbe4');
  });
  inTile(TILE.LOG_SIDE, () => {
    for (let i = 0; i < 26; i += 1) {
      const x = Math.floor(rng() * 63);
      dot(x, 0, 1 + Math.floor(rng() * 2), 64, rng() > 0.5 ? 'rgba(96,64,34,0.5)' : 'rgba(178,132,76,0.45)');
    }
    dot(0, 0, 3, 64, 'rgba(78,50,26,0.5)');
    dot(61, 0, 3, 64, 'rgba(78,50,26,0.5)');
    ctx.fillStyle = '#54351d';
    ctx.beginPath();
    ctx.ellipse(30, 26, 5, 8, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#8a5c33';
    ctx.beginPath();
    ctx.ellipse(30, 26, 2.5, 4.5, 0, 0, Math.PI * 2);
    ctx.fill();
  });
  inTile(TILE.LOG_TOP, () => {
    ctx.strokeStyle = 'rgba(124,86,46,0.8)';
    for (let r = 5; r < 30; r += 5) {
      ctx.beginPath();
      ctx.arc(32, 32, r, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.fillStyle = '#66421f';
    ctx.beginPath();
    ctx.arc(32, 32, 4, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(84,56,30,0.9)';
    ctx.beginPath();
    ctx.arc(32, 32, 30, 0, Math.PI * 2);
    ctx.stroke();
  });
  inTile(TILE.LEAVES, () => {
    for (let i = 0; i < 100; i += 1) {
      const light = rng();
      dot(Math.floor(rng() * 61), Math.floor(rng() * 61), 3, 2, light > 0.66 ? '#93cf6b' : light > 0.33 ? '#4f9c46' : '#3a7a3c');
    }
    for (let i = 0; i < 8; i += 1) dot(Math.floor(rng() * 58), Math.floor(rng() * 58), 5, 4, 'rgba(30,66,34,0.5)');
  });
  // Hanging sod: the sky island's walkable ceiling, a cool bright meadow with the odd cyan fleck.
  inTile(TILE.SKYGRASS_BOTTOM, () => {
    for (let i = 0; i < 62; i += 1) {
      const x = Math.floor(rng() * 62);
      const y = Math.floor(rng() * 62);
      dot(x, y, 1, 2, rng() > 0.5 ? '#b6f0c6' : '#75cc95');
    }
    for (let i = 0; i < 12; i += 1) dot(Math.floor(rng() * 60), Math.floor(rng() * 60), 2, 2, '#e0fbd8');
    for (let i = 0; i < 5; i += 1) dot(Math.floor(rng() * 60), Math.floor(rng() * 60), 2, 2, '#7df4ff');
  });
  inTile(TILE.SKYGRASS_SIDE, () => {
    dot(0, 48, 64, 16, '#7fd8a2');
    for (let x = 0; x < 64; x += 1) {
      const h = 8 + Math.floor(rng() * 8);
      dot(x, 48 - h, 1, h + 1, rng() > 0.4 ? '#6cc891' : '#5cb382');
    }
    for (let i = 0; i < 22; i += 1) dot(Math.floor(rng() * 63), Math.floor(rng() * 42), 2, 2, rng() > 0.5 ? '#a97449' : '#6b4530');
  });
  // Skyshard vein: dark basalt with bright faceted crystals sunk into it.
  inTile(TILE.CRYSTAL_ORE, () => {
    for (let i = 0; i < 24; i += 1) dot(Math.floor(rng() * 63), Math.floor(rng() * 63), 2, 2, '#66718c');
    const shard = (cx, cy, w, h, hue, edge) => {
      ctx.fillStyle = hue;
      ctx.beginPath();
      ctx.moveTo(cx, cy - h);
      ctx.lineTo(cx + w, cy - h * 0.2);
      ctx.lineTo(cx + w * 0.55, cy + h);
      ctx.lineTo(cx - w * 0.6, cy + h * 0.7);
      ctx.lineTo(cx - w, cy - h * 0.3);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = edge;
      ctx.lineWidth = 1.5;
      ctx.stroke();
    };
    shard(20, 30, 11, 17, '#3ad2e8', 'rgba(220,255,255,0.95)');
    shard(43, 22, 9, 12, '#7bf7ff', 'rgba(240,255,255,0.95)');
    shard(40, 48, 12, 11, '#2ec6df', 'rgba(220,255,255,0.9)');
    shard(17, 51, 7, 8, '#a7fbff', 'rgba(255,255,255,0.95)');
    ctx.fillStyle = 'rgba(240,255,255,0.95)';
    for (let i = 0; i < 8; i += 1) dot(Math.floor(rng() * 62), Math.floor(rng() * 62), 2, 2, '#d6fdff');
  });
  // Emberstone: glowing cracks, so a lit block reads as lit even in shadow.
  inTile(TILE.EMBER, () => {
    ctx.strokeStyle = 'rgba(255,150,60,0.95)';
    ctx.shadowColor = 'rgba(255,150,70,0.9)';
    ctx.shadowBlur = 7;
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
    for (let i = 0; i < 8; i += 1) dot(Math.floor(rng() * 62), Math.floor(rng() * 62), 3, 2, '#ffd07a');
  });
  inTile(TILE.PLANK, () => {
    dot(0, 0, 64, 2, 'rgba(122,86,46,0.75)');
    dot(0, 31, 64, 2, 'rgba(122,86,46,0.75)');
    dot(0, 62, 64, 2, 'rgba(122,86,46,0.75)');
    dot(20, 3, 2, 28, 'rgba(122,86,46,0.55)');
    dot(47, 33, 2, 28, 'rgba(122,86,46,0.55)');
    for (let i = 0; i < 24; i += 1) dot(Math.floor(rng() * 63), Math.floor(rng() * 63), 2 + Math.floor(rng() * 4), 1, rng() > 0.5 ? '#eccb92' : '#bd955f');
  });

  // Emberbell: a red bell flower on a green stem.
  inTile(TILE.FLOWER_RED, () => {
    dot(31, 30, 2, 34, '#46893c');
    dot(33, 44, 8, 2, '#569c47');
    dot(23, 48, 8, 2, '#569c47');
    ctx.fillStyle = '#ef6152';
    for (let p = 0; p < 6; p += 1) {
      const a = (p / 6) * Math.PI * 2;
      ctx.beginPath();
      ctx.ellipse(32 + Math.cos(a) * 8, 22 + Math.sin(a) * 8, 6, 5, a, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = '#ffe08a';
    ctx.beginPath();
    ctx.arc(32, 22, 5, 0, Math.PI * 2);
    ctx.fill();
  });
  // Skylark bloom: a blue star flower on a taller stem.
  inTile(TILE.FLOWER_BLUE, () => {
    dot(31, 32, 2, 32, '#46893c');
    dot(33, 46, 8, 2, '#569c47');
    ctx.fillStyle = '#9db4ff';
    for (let p = 0; p < 5; p += 1) {
      const a = (p / 5) * Math.PI * 2;
      ctx.beginPath();
      ctx.ellipse(32 + Math.cos(a) * 9, 20 + Math.sin(a) * 9, 7, 4, a, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = '#fff6cf';
    ctx.beginPath();
    ctx.arc(32, 20, 4, 0, Math.PI * 2);
    ctx.fill();
  });
  // Reed tuft: a handful of tall blades, bent a little differently each time.
  inTile(TILE.TUFT, () => {
    ctx.strokeStyle = '#7cbc4d';
    ctx.lineWidth = 2;
    for (let i = 0; i < 7; i += 1) {
      const x = 12 + i * 6;
      ctx.beginPath();
      ctx.moveTo(x, 64);
      ctx.quadraticCurveTo(x + (rng() - 0.5) * 12, 40, x + (rng() - 0.5) * 18, 16 + rng() * 14);
      ctx.stroke();
    }
    ctx.strokeStyle = '#aade77';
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

/** A soft vertical shaft of light, brightest at the base: a shard's beam. */
function paintBeam() {
  const w = 64;
  const h = 256;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  const across = ctx.createLinearGradient(0, 0, w, 0);
  across.addColorStop(0, 'rgba(120,240,255,0)');
  across.addColorStop(0.5, 'rgba(215,255,255,0.95)');
  across.addColorStop(1, 'rgba(120,240,255,0)');
  ctx.fillStyle = across;
  ctx.fillRect(0, 0, w, h);
  const down = ctx.createLinearGradient(0, 0, 0, h);
  down.addColorStop(0, 'rgba(0,0,0,0)');
  down.addColorStop(0.55, 'rgba(0,0,0,0.35)');
  down.addColorStop(0.85, 'rgba(0,0,0,0.95)');
  down.addColorStop(1, 'rgba(0,0,0,1)');
  ctx.globalCompositeOperation = 'destination-out';
  ctx.fillStyle = down;
  ctx.fillRect(0, 0, w, h);
  return canvas;
}

/** A tileable water sheet: soft caustic ribbons on a translucent teal. */
function paintWater() {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#3f9fb2';
  ctx.fillRect(0, 0, size, size);
  const rng = makeRng(4242);
  for (let i = 0; i < 28; i += 1) {
    const y0 = rng() * size;
    ctx.strokeStyle = `rgba(${(190 + rng() * 60) | 0}, ${(240 + rng() * 15) | 0}, 255, ${0.1 + rng() * 0.22})`;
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

/** A soft cloud puff: many blurred blobs inside a 256 square, transparent to the edge. */
function paintCloud() {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const rng = makeRng(777);
  for (let i = 0; i < 30; i += 1) {
    const x = size * (0.16 + rng() * 0.68);
    const y = size * (0.34 + rng() * 0.34);
    const r = 22 + rng() * 46;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, 'rgba(255,252,246,0.6)');
    g.addColorStop(0.6, 'rgba(255,248,238,0.24)');
    g.addColorStop(1, 'rgba(255,248,238,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  return canvas;
}

/** A rounded confetti flake, so the win's paper squares read as soft colour, not blocks. */
function paintConfetti() {
  const size = 32;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = 'rgba(255,255,255,1)';
  ctx.beginPath();
  ctx.roundRect(7, 4, 18, 24, 4);
  ctx.fill();
  return canvas;
}

/**
 * A flip pad seen from straight above: a ring around a dark disc, with a chevron pointing the way
 * gravity will turn. `up` paints the cool cyan version for the sky island's ceiling.
 */
function paintPad(up) {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const c = size / 2;
  const glow = up ? 'rgba(132, 246, 255, ' : 'rgba(255, 196, 110, ';
  const rim = up ? '#8ff6ff' : '#ffcf87';
  const inner = up ? '#d9fdff' : '#fff0c6';

  // The soft pool of light the ring sits in.
  ctx.fillStyle = `${glow}0.30)`;
  ctx.beginPath();
  ctx.arc(c, c, 60, 0, Math.PI * 2);
  ctx.fill();

  ctx.lineWidth = 5;
  ctx.strokeStyle = rim;
  ctx.beginPath();
  ctx.arc(c, c, 44, 0, Math.PI * 2);
  ctx.stroke();

  ctx.lineWidth = 2;
  ctx.strokeStyle = `${glow}0.55)`;
  ctx.beginPath();
  ctx.arc(c, c, 33, 0, Math.PI * 2);
  ctx.stroke();

  // A ring of dashes, like the teeth of a key.
  ctx.lineWidth = 3;
  ctx.strokeStyle = inner;
  for (let i = 0; i < 12; i += 1) {
    const a = (i / 12) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(c + Math.cos(a) * 50, c + Math.sin(a) * 50);
    ctx.lineTo(c + Math.cos(a) * 56, c + Math.sin(a) * 56);
    ctx.stroke();
  }

  // The chevron: an arrow through the disc, pointing gravity's new way.
  const dir = up ? -1 : 1;
  ctx.fillStyle = inner;
  ctx.beginPath();
  ctx.moveTo(c, c + dir * 22);
  ctx.lineTo(c - 15, c - dir * 6);
  ctx.lineTo(c - 6, c - dir * 6);
  ctx.lineTo(c - 6, c - dir * 22);
  ctx.lineTo(c + 6, c - dir * 22);
  ctx.lineTo(c + 6, c - dir * 6);
  ctx.lineTo(c + 15, c - dir * 6);
  ctx.closePath();
  ctx.fill();
  return canvas;
}

/**
 * Build the block atlas and the sprites the scene reuses. Returns the atlas texture (with a `uv`
 * function giving a tile's four texture coordinates) and a bag of small textures.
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
    mote: sprite(radialSprite(64, 'rgba(255,240,200,1)', 'rgba(255,196,110,0)')),
    spark: sprite(radialSprite(64, 'rgba(235,255,255,1)', 'rgba(110,240,255,0)')),
    glow: sprite(radialSprite(128, 'rgba(210,255,255,0.95)', 'rgba(70,220,255,0)', 0.18)),
    sun: sprite(radialSprite(256, 'rgba(255,250,226,1)', 'rgba(255,178,84,0)', 0.16)),
    cloud: sprite(paintCloud()),
    beam: sprite(paintBeam()),
    confetti: sprite(paintConfetti()),
    padDown: sprite(paintPad(false)),
    padUp: sprite(paintPad(true)),
    water,
  };
}

// Authored in this session.
