// Every texture in the game is painted by hand on a tiny canvas: the block atlas, the sky's clouds and
// sun, the particle motes, the flip-pad rings, the water, the crystal beam and the hotbar icons. One
// call to `buildTextures()` returns a single object the rest of the game reads from.
import * as THREE from 'three';

const TILE = 64;
const COLS = 4;
const ROWS = 8;

function makeCanvas(width, height) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  return { canvas, ctx: canvas.getContext('2d') };
}

function colorString(r, g, b, a = 1) {
  return `rgba(${Math.round(r)},${Math.round(g)},${Math.round(b)},${a})`;
}

/** A 64x64 tile drawn into the atlas at (col, row). */
function paintTile(ctx, col, row, painter) {
  const x = col * TILE;
  const y = row * TILE;
  ctx.save();
  ctx.translate(x, y);
  painter(ctx, TILE);
  ctx.restore();
}

function fill(ctx, size, color) {
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, size, size);
}

function noise(ctx, size, count, range, base) {
  for (let i = 0; i < count; i += 1) {
    const x = Math.floor(Math.random() * size);
    const y = Math.floor(Math.random() * size);
    const n = base + (Math.random() * range - range / 2);
    ctx.fillStyle = colorString(n, n, n, 0.4);
    ctx.fillRect(x, y, 1, 1);
  }
}

export function buildTextures() {
  const result = {};
  const { canvas: atlasCanvas, ctx: atlasCtx } = makeCanvas(TILE * COLS, TILE * ROWS);
  atlasCtx.fillStyle = '#000000';
  atlasCtx.fillRect(0, 0, atlasCanvas.width, atlasCanvas.height);

  // Each painter fills a 64x64 tile; the atlas is 4 columns by 8 rows.
  const tiles = {
    grass: (ctx, s) => {
      fill(ctx, s, '#5a9e45');
      for (let i = 0; i < 140; i += 1) {
        const x = Math.floor(Math.random() * s);
        const y = Math.floor(Math.random() * s);
        ctx.fillStyle = Math.random() > 0.5 ? '#4a8a3a' : '#6bb35a';
        ctx.fillRect(x, y, 1, 1);
      }
      for (let i = 0; i < 18; i += 1) {
        const x = 4 + Math.floor(Math.random() * (s - 8));
        const y = Math.floor(Math.random() * (s - 6));
        ctx.fillStyle = '#3f7a30';
        ctx.fillRect(x, y, 1, 3 + Math.floor(Math.random() * 3));
      }
    },
    dirt: (ctx, s) => {
      fill(ctx, s, '#8c6238');
      noise(ctx, s, 220, 40, 120);
      for (let i = 0; i < 14; i += 1) {
        const x = Math.floor(Math.random() * (s - 6));
        const y = Math.floor(Math.random() * (s - 6));
        ctx.fillStyle = 'rgba(60,40,20,0.35)';
        ctx.fillRect(x, y, 3 + Math.floor(Math.random() * 3), 2);
      }
    },
    stone: (ctx, s) => {
      fill(ctx, s, '#7a7a7a');
      noise(ctx, s, 300, 50, 128);
      for (let i = 0; i < 6; i += 1) {
        const x = Math.floor(Math.random() * (s - 10));
        const y = Math.floor(Math.random() * (s - 10));
        ctx.strokeStyle = 'rgba(50,50,50,0.4)';
        ctx.lineWidth = 1;
        ctx.strokeRect(x, y, 6 + Math.floor(Math.random() * 6), 4 + Math.floor(Math.random() * 4));
      }
    },
    sand: (ctx, s) => {
      fill(ctx, s, '#e4d49a');
      noise(ctx, s, 260, 30, 210);
      for (let i = 0; i < 12; i += 1) {
        const x = Math.floor(Math.random() * (s - 4));
        const y = Math.floor(Math.random() * (s - 4));
        ctx.fillStyle = 'rgba(180,160,90,0.35)';
        ctx.fillRect(x, y, 4, 2);
      }
    },
    log: (ctx, s) => {
      fill(ctx, s, '#6b4a26');
      for (let y = 0; y < s; y += 2) {
        ctx.fillStyle = y % 4 === 0 ? '#7a5630' : '#5a3e1e';
        ctx.fillRect(0, y, s, 1);
      }
      // The end grain shows the rings of the trunk.
      for (let i = 0; i < 4; i += 1) {
        ctx.strokeStyle = 'rgba(40,28,14,0.55)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.arc(s / 2, s / 2, 4 + i * 6, 0, Math.PI * 2);
        ctx.stroke();
      }
    },
    leaves: (ctx, s) => {
      fill(ctx, s, '#3f8a3a');
      for (let i = 0; i < 360; i += 1) {
        const x = Math.floor(Math.random() * s);
        const y = Math.floor(Math.random() * s);
        ctx.fillStyle = Math.random() > 0.5 ? '#2f7028' : '#52a048';
        ctx.fillRect(x, y, 2, 2);
      }
      for (let i = 0; i < 24; i += 1) {
        const x = Math.floor(Math.random() * (s - 6));
        const y = Math.floor(Math.random() * (s - 6));
        ctx.fillStyle = 'rgba(20,50,18,0.5)';
        ctx.fillRect(x, y, 4, 4);
      }
    },
    planks: (ctx, s) => {
      fill(ctx, s, '#b58a52');
      for (let y = 0; y < s; y += 8) {
        ctx.fillStyle = y % 16 === 0 ? '#a07946' : '#c49860';
        ctx.fillRect(0, y, s, 7);
        ctx.fillStyle = 'rgba(60,40,20,0.3)';
        ctx.fillRect(0, y + 7, s, 1);
      }
      for (let x = 0; x < s; x += 16) {
        ctx.fillStyle = 'rgba(60,40,20,0.25)';
        ctx.fillRect(x, 0, 1, s);
      }
    },
    ember: (ctx, s) => {
      fill(ctx, s, '#ff7a2e');
      for (let i = 0; i < 180; i += 1) {
        const x = Math.floor(Math.random() * s);
        const y = Math.floor(Math.random() * s);
        ctx.fillStyle = Math.random() > 0.5 ? '#ff9a4a' : '#ff5a1e';
        ctx.fillRect(x, y, 2, 2);
      }
      for (let i = 0; i < 6; i += 1) {
        const x = 8 + Math.floor(Math.random() * (s - 16));
        const y = 8 + Math.floor(Math.random() * (s - 16));
        ctx.fillStyle = '#ffd27a';
        ctx.fillRect(x, y, 3, 3);
      }
    },
    skygrass: (ctx, s) => {
      fill(ctx, s, '#3fa89a');
      for (let i = 0; i < 160; i += 1) {
        const x = Math.floor(Math.random() * s);
        const y = Math.floor(Math.random() * s);
        ctx.fillStyle = Math.random() > 0.5 ? '#2f8a7e' : '#55bcaf';
        ctx.fillRect(x, y, 1, 1);
      }
      for (let i = 0; i < 20; i += 1) {
        const x = 4 + Math.floor(Math.random() * (s - 8));
        const y = Math.floor(Math.random() * (s - 6));
        ctx.fillStyle = '#2a6e65';
        ctx.fillRect(x, y, 1, 3 + Math.floor(Math.random() * 3));
      }
    },
    crystalOre: (ctx, s) => {
      fill(ctx, s, '#4a4a6a');
      noise(ctx, s, 180, 40, 80);
      for (let i = 0; i < 8; i += 1) {
        const x = 6 + Math.floor(Math.random() * (s - 12));
        const y = 6 + Math.floor(Math.random() * (s - 12));
        ctx.fillStyle = Math.random() > 0.5 ? '#8ff7ff' : '#b6f8ff';
        ctx.fillRect(x, y, 3, 3);
        ctx.fillStyle = 'rgba(140,250,255,0.4)';
        ctx.fillRect(x - 1, y - 1, 5, 5);
      }
    },
    tuft: (ctx, s) => {
      fill(ctx, s, 'rgba(0,0,0,0)');
      for (let i = 0; i < 18; i += 1) {
        const x = 4 + Math.floor(Math.random() * (s - 8));
        const y = 10 + Math.floor(Math.random() * (s - 14));
        const h = 6 + Math.floor(Math.random() * 8);
        ctx.fillStyle = Math.random() > 0.5 ? '#6bb35a' : '#7cc46a';
        ctx.fillRect(x, y - h, 1, h);
        ctx.fillStyle = '#4a8a3a';
        ctx.fillRect(x - 1, y - h - 1, 3, 1);
      }
    },
    flowerRed: (ctx, s) => {
      fill(ctx, s, 'rgba(0,0,0,0)');
      for (let i = 0; i < 14; i += 1) {
        const x = 6 + Math.floor(Math.random() * (s - 12));
        const y = 14 + Math.floor(Math.random() * (s - 18));
        const h = 8 + Math.floor(Math.random() * 6);
        ctx.fillStyle = '#5a9e45';
        ctx.fillRect(x, y - h, 1, h);
        ctx.fillStyle = '#e85a5a';
        ctx.fillRect(x - 1, y - h - 2, 3, 3);
        ctx.fillStyle = '#ffd27a';
        ctx.fillRect(x, y - h - 1, 1, 1);
      }
    },
    flowerBlue: (ctx, s) => {
      fill(ctx, s, 'rgba(0,0,0,0)');
      for (let i = 0; i < 14; i += 1) {
        const x = 6 + Math.floor(Math.random() * (s - 12));
        const y = 14 + Math.floor(Math.random() * (s - 18));
        const h = 8 + Math.floor(Math.random() * 6);
        ctx.fillStyle = '#5a9e45';
        ctx.fillRect(x, y - h, 1, h);
        ctx.fillStyle = '#5a8eff';
        ctx.fillRect(x - 1, y - h - 2, 3, 3);
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(x, y - h - 1, 1, 1);
      }
    },
  };

  // Tile indices in the atlas: row * COLS + col.
  const tileIndex = {
    grass: 0,
    dirt: 1,
    stone: 2,
    sand: 3,
    log: 4,
    leaves: 5,
    planks: 6,
    ember: 7,
    skygrass: 8,
    crystalOre: 9,
    tuft: 10,
    flowerRed: 11,
    flowerBlue: 12,
  };

  for (const [name, painter] of Object.entries(tiles)) {
    const index = tileIndex[name];
    const col = index % COLS;
    const row = Math.floor(index / COLS);
    paintTile(atlasCtx, col, row, painter);
  }

  const atlasTexture = new THREE.CanvasTexture(atlasCanvas);
  atlasTexture.magFilter = THREE.NearestFilter;
  atlasTexture.minFilter = THREE.NearestMipMapNearestFilter;
  atlasTexture.colorSpace = THREE.SRGBColorSpace;
  atlasTexture.wrapS = THREE.ClampToEdgeWrapping;
  atlasTexture.wrapT = THREE.ClampToEdgeWrapping;
  result.atlas = atlasTexture;
  result.atlasCanvas = atlasCanvas;

  // A 4x4 UV for a 64px tile inside a 256x256 atlas (4 cols, 4 rows).
  const TILE_UV = 1 / 4;
  result.uv = { cols: COLS, rows: ROWS, tile: TILE_UV };

  // ---- cloud: soft puffy disc with a bright core
  const { canvas: cloudCanvas, ctx: cloudCtx } = makeCanvas(128, 128);
  const grad = cloudCtx.createRadialGradient(64, 64, 4, 64, 64, 60);
  grad.addColorStop(0, 'rgba(255,255,255,0.95)');
  grad.addColorStop(0.5, 'rgba(255,255,255,0.7)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  cloudCtx.fillStyle = grad;
  cloudCtx.fillRect(0, 0, 128, 128);
  const cloudTexture = new THREE.CanvasTexture(cloudCanvas);
  cloudTexture.colorSpace = THREE.SRGBColorSpace;
  result.cloud = cloudTexture;

  // ---- sun: a bright disc with a hot core
  const { canvas: sunCanvas, ctx: sunCtx } = makeCanvas(128, 128);
  const sunGrad = sunCtx.createRadialGradient(64, 64, 2, 64, 64, 62);
  sunGrad.addColorStop(0, 'rgba(255,252,230,1)');
  sunGrad.addColorStop(0.35, 'rgba(255,235,190,0.85)');
  sunGrad.addColorStop(0.7, 'rgba(255,210,150,0.3)');
  sunGrad.addColorStop(1, 'rgba(255,200,130,0)');
  sunCtx.fillStyle = sunGrad;
  sunCtx.fillRect(0, 0, 128, 128);
  const sunTexture = new THREE.CanvasTexture(sunCanvas);
  sunTexture.colorSpace = THREE.SRGBColorSpace;
  result.sun = sunTexture;

  // ---- glow: soft radial, used for halos and light shafts
  const { canvas: glowCanvas, ctx: glowCtx } = makeCanvas(64, 64);
  const glowGrad = glowCtx.createRadialGradient(32, 32, 0, 32, 32, 32);
  glowGrad.addColorStop(0, 'rgba(255,255,255,1)');
  glowGrad.addColorStop(0.4, 'rgba(255,255,255,0.4)');
  glowGrad.addColorStop(1, 'rgba(255,255,255,0)');
  glowCtx.fillStyle = glowGrad;
  glowCtx.fillRect(0, 0, 64, 64);
  const glowTexture = new THREE.CanvasTexture(glowCanvas);
  glowTexture.colorSpace = THREE.SRGBColorSpace;
  result.glow = glowTexture;

  // ---- mote: a tiny bright dot
  const { canvas: moteCanvas, ctx: moteCtx } = makeCanvas(32, 32);
  const moteGrad = moteCtx.createRadialGradient(16, 16, 0, 16, 16, 15);
  moteGrad.addColorStop(0, 'rgba(255,255,255,1)');
  moteGrad.addColorStop(0.5, 'rgba(255,255,255,0.5)');
  moteGrad.addColorStop(1, 'rgba(255,255,255,0)');
  moteCtx.fillStyle = moteGrad;
  moteCtx.fillRect(0, 0, 32, 32);
  const moteTexture = new THREE.CanvasTexture(moteCanvas);
  moteTexture.colorSpace = THREE.SRGBColorSpace;
  result.mote = moteTexture;

  // ---- spark: a four-pointed star
  const { canvas: sparkCanvas, ctx: sparkCtx } = makeCanvas(32, 32);
  sparkCtx.fillStyle = 'rgba(0,0,0,0)';
  sparkCtx.fillRect(0, 0, 32, 32);
  sparkCtx.strokeStyle = '#ffffff';
  sparkCtx.lineWidth = 1.5;
  sparkCtx.beginPath();
  sparkCtx.moveTo(16, 2);
  sparkCtx.lineTo(16, 30);
  sparkCtx.moveTo(2, 16);
  sparkCtx.lineTo(30, 16);
  sparkCtx.stroke();
  const sparkTexture = new THREE.CanvasTexture(sparkCanvas);
  sparkTexture.colorSpace = THREE.SRGBColorSpace;
  result.spark = sparkTexture;

  // ---- confetti: a small coloured rectangle
  const { canvas: confettiCanvas, ctx: confettiCtx } = makeCanvas(16, 16);
  confettiCtx.fillStyle = '#ffffff';
  confettiCtx.fillRect(2, 4, 12, 8);
  const confettiTexture = new THREE.CanvasTexture(confettiCanvas);
  confettiTexture.colorSpace = THREE.SRGBColorSpace;
  result.confetti = confettiTexture;

  // ---- water: a tiled ripple
  const { canvas: waterCanvas, ctx: waterCtx } = makeCanvas(128, 128);
  waterCtx.fillStyle = '#bff6f6';
  waterCtx.fillRect(0, 0, 128, 128);
  for (let i = 0; i < 60; i += 1) {
    const x = Math.floor(Math.random() * 128);
    const y = Math.floor(Math.random() * 128);
    waterCtx.fillStyle = Math.random() > 0.5 ? 'rgba(255,255,255,0.45)' : 'rgba(100,180,200,0.35)';
    waterCtx.fillRect(x, y, 2 + Math.floor(Math.random() * 4), 1);
  }
  const waterTexture = new THREE.CanvasTexture(waterCanvas);
  waterTexture.wrapS = THREE.RepeatWrapping;
  waterTexture.wrapT = THREE.RepeatWrapping;
  waterTexture.colorSpace = THREE.SRGBColorSpace;
  result.water = waterTexture;

  // ---- beam: a vertical shaft of light
  const { canvas: beamCanvas, ctx: beamCtx } = makeCanvas(32, 128);
  const beamGrad = beamCtx.createLinearGradient(0, 0, 0, 128);
  beamGrad.addColorStop(0, 'rgba(255,255,255,0)');
  beamGrad.addColorStop(0.3, 'rgba(220,250,255,0.8)');
  beamGrad.addColorStop(0.7, 'rgba(180,240,255,0.6)');
  beamGrad.addColorStop(1, 'rgba(255,255,255,0)');
  beamCtx.fillStyle = beamGrad;
  beamCtx.fillRect(0, 0, 32, 128);
  const beamTexture = new THREE.CanvasTexture(beamCanvas);
  beamTexture.colorSpace = THREE.SRGBColorSpace;
  result.beam = beamTexture;

  // ---- padUp / padDown: rings that lie flat on the floor
  for (const [name, color, accent] of [['padDown', '#ffcf8a', '#ff7a2e'], ['padUp', '#9ef4ff', '#38d3ee']]) {
    const { canvas, ctx } = makeCanvas(128, 128);
    ctx.clearRect(0, 0, 128, 128);
    ctx.strokeStyle = color;
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.arc(64, 64, 56, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = accent;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(64, 64, 40, 0, Math.PI * 2);
    ctx.stroke();
    // Four studs at the corners, so the pad has a clear orientation.
    for (const [sx, sy] of [[24, 24], [104, 24], [24, 104], [104, 104]]) {
      ctx.fillStyle = accent;
      ctx.beginPath();
      ctx.arc(sx, sy, 5, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = color;
    ctx.font = 'bold 26px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(name === 'padUp' ? 'UP' : 'DN', 64, 64);
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    result[name] = texture;
  }

  return result;
}

// Authored in this session.
// R2 retry: re-authored by Freebuff session 12.
