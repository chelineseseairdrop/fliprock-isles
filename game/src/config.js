// Fliprock Isles' tuning numbers in one place: the world's size and its islands, the block kinds with
// their atlas tiles, the player's body and speeds, the run's clock, and the palette the interface
// shares with the world. One block is one cubic metre, and y grows upward.
export const STEP = 1 / 60;

export const WORLD = {
  W: 112,
  H: 96,
  D: 112,
  CX: 56,
  CZ: 56,
  GROUND_TOP: 29,
  MEADOW_CEILING: 38,
  SKY_BOTTOM: 58,
  WATER_Y: 25.6,
  LAKE: { x: 42, z: 65, radius: 7 },
};

export const CHUNK = 16;

export const AIR = 0;
export const GRASS = 1;
export const DIRT = 2;
export const STONE = 3;
export const SAND = 4;
export const LOG = 5;
export const LEAVES = 6;
export const SKYGRASS = 7;
export const CRYSTAL_ORE = 8;
export const EMBER = 9;
export const FLOWER_RED = 10;
export const FLOWER_BLUE = 11;
export const TUFT = 12;
export const PLANK = 13;

export const TILE = {
  GRASS_TOP: 0,
  GRASS_SIDE: 1,
  DIRT: 2,
  STONE: 3,
  SAND: 4,
  LOG_SIDE: 5,
  LOG_TOP: 6,
  LEAVES: 7,
  SKYGRASS_BOTTOM: 8,
  SKYGRASS_SIDE: 9,
  CRYSTAL_ORE: 10,
  EMBER: 11,
  FLOWER_RED: 12,
  FLOWER_BLUE: 13,
  TUFT: 14,
  PLANK: 15,
};

export const BLOCKS = [
  { id: AIR, name: 'Air', solid: false, plant: false, glow: false, tile: null, color: '#000000' },
  { id: GRASS, name: 'Meadow Grass', solid: true, plant: false, glow: false, tile: { top: TILE.GRASS_TOP, bottom: TILE.DIRT, side: TILE.GRASS_SIDE }, color: '#6cbe46' },
  { id: DIRT, name: 'Loam', solid: true, plant: false, glow: false, tile: { top: TILE.DIRT, bottom: TILE.DIRT, side: TILE.DIRT }, color: '#9a6440' },
  { id: STONE, name: 'Basalt Rock', solid: true, plant: false, glow: false, tile: { top: TILE.STONE, bottom: TILE.STONE, side: TILE.STONE }, color: '#8e93a0' },
  { id: SAND, name: 'Shell Sand', solid: true, plant: false, glow: false, loose: true, tile: { top: TILE.SAND, bottom: TILE.SAND, side: TILE.SAND }, color: '#ecdbab' },
  { id: LOG, name: 'Skywood Log', solid: true, plant: false, glow: false, tile: { top: TILE.LOG_TOP, bottom: TILE.LOG_TOP, side: TILE.LOG_SIDE }, color: '#966c3d' },
  { id: LEAVES, name: 'Canopy', solid: true, plant: false, glow: false, tile: { top: TILE.LEAVES, bottom: TILE.LEAVES, side: TILE.LEAVES }, color: '#4b8c3f' },
  { id: SKYGRASS, name: 'Hanging Sod', solid: true, plant: false, glow: false, tile: { top: TILE.STONE, bottom: TILE.SKYGRASS_BOTTOM, side: TILE.SKYGRASS_SIDE }, color: '#7fd6a3' },
  { id: CRYSTAL_ORE, name: 'Skyshard Vein', solid: true, plant: false, glow: true, tile: { top: TILE.CRYSTAL_ORE, bottom: TILE.CRYSTAL_ORE, side: TILE.CRYSTAL_ORE }, color: '#4ce6f7' },
  { id: EMBER, name: 'Emberstone', solid: true, plant: false, glow: true, tile: { top: TILE.EMBER, bottom: TILE.EMBER, side: TILE.EMBER }, color: '#ffab55' },
  { id: FLOWER_RED, name: 'Emberbell', solid: false, plant: true, glow: false, tile: { top: TILE.FLOWER_RED, bottom: TILE.FLOWER_RED, side: TILE.FLOWER_RED }, color: '#ec6154' },
  { id: FLOWER_BLUE, name: 'Skylark Bloom', solid: false, plant: true, glow: false, tile: { top: TILE.FLOWER_BLUE, bottom: TILE.FLOWER_BLUE, side: TILE.FLOWER_BLUE }, color: '#8aa4f7' },
  { id: TUFT, name: 'Reed Tuft', solid: false, plant: true, glow: false, tile: { top: TILE.TUFT, bottom: TILE.TUFT, side: TILE.TUFT }, color: '#9ccb57' },
  { id: PLANK, name: 'Skywood Plank', solid: true, plant: false, glow: false, tile: { top: TILE.PLANK, bottom: TILE.PLANK, side: TILE.PLANK }, color: '#d3a76c' },
];

export function isSolid(id) {
  return id !== AIR && BLOCKS[id].solid;
}
export function isBreakable(id) {
  return id !== AIR;
}
export function isGlowing(id) {
  return id !== AIR && BLOCKS[id].glow === true;
}

export const HOTBAR = [DIRT, STONE, SAND, PLANK, LOG, EMBER];

export const PLAYER = {
  halfWidth: 0.3,
  halfHeight: 0.85,
  eye: 0.55,
  walkSpeed: 5.6,
  sprintSpeed: 8.6,
  jumpSpeed: 9.2,
  gravity: 27,
  terminal: 46,
  reach: 6.5,
  voidFloor: -14,
  voidCeiling: 124,
  rollRate: 6.2,
};

export const CRYSTALS = 6;
export const PICKUP_RADIUS = 2.05;

export const GRAVITY_DOWN = 1;
export const GRAVITY_UP = -1;

export const PAD = {
  radius: 1.15,
  cooldown: 1.1,
  settle: 0.55,
};

export const RUN = {
  timeLimit: 300,
  warnAt: 30,
};

export const SCORE = { perCrystal: 500, timeBonusCap: 1200, timePenaltyPerSecond: 2, flipBonus: 25 };

export const PALETTE = {
  gold: '#ffd479',
  cyan: '#7df4ff',
  ink: '#081018',
};

export const SEED = 1337;
// Authored in this session.
// R2 retry: re-authored by Freebuff session 12.
