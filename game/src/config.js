// Every tuning number of Fliprock Isles in one place: the world's size and the two islands, the
// block kinds and their tiles, the player's body and speeds, and the palette the UI reuses.
// A block is one cubic metre; the world is a grid of them, y growing upward.

/** The fixed simulation step, in seconds. */
export const STEP = 1 / 60;
/** The world grid, in blocks: width (x), height (y), depth (z), and the middle column. */
export const WORLD = {
  W: 112,
  H: 96,
  D: 112,
  CX: 56,
  CZ: 56,
  /** The ground island's highest ordinary surface block. */
  GROUND_TOP: 30,
  /** The sky island's walkable underside block. */
  SKY_BOTTOM: 56,
  /** The lake's water surface. */
  WATER_Y: 27.4,
  LAKE: { x: 45, z: 64, radius: 7 },
};
/** The chunk footprint each merged mesh covers (the full column height). */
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

/** The atlas tiles, in the 4x4 sheet textures.js paints. */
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

/**
 * Each block kind: its name, the tile of each of its three kinds of face (top, bottom, side), whether
 * it is solid ground, whether it is a crossed plant sprite, whether it glows unlit, and its HUD colour.
 */
export const BLOCKS = [
  { id: AIR, name: 'Air', solid: false, plant: false, glow: false, tile: null, color: '#000000' },
  { id: GRASS, name: 'Meadow Grass', solid: true, plant: false, glow: false, tile: { top: TILE.GRASS_TOP, bottom: TILE.DIRT, side: TILE.GRASS_SIDE }, color: '#63a83f' },
  { id: DIRT, name: 'Loam', solid: true, plant: false, glow: false, tile: { top: TILE.DIRT, bottom: TILE.DIRT, side: TILE.DIRT }, color: '#8b5a37' },
  { id: STONE, name: 'Basalt Rock', solid: true, plant: false, glow: false, tile: { top: TILE.STONE, bottom: TILE.STONE, side: TILE.STONE }, color: '#81858e' },
  { id: SAND, name: 'Shell Sand', solid: true, plant: false, glow: false, loose: true, tile: { top: TILE.SAND, bottom: TILE.SAND, side: TILE.SAND }, color: '#e2cf98' },
  { id: LOG, name: 'Skywood Log', solid: true, plant: false, glow: false, tile: { top: TILE.LOG_TOP, bottom: TILE.LOG_TOP, side: TILE.LOG_SIDE }, color: '#8a6337' },
  { id: LEAVES, name: 'Canopy', solid: true, plant: false, glow: false, tile: { top: TILE.LEAVES, bottom: TILE.LEAVES, side: TILE.LEAVES }, color: '#3f7a39' },
  { id: SKYGRASS, name: 'Hanging Sod', solid: true, plant: false, glow: false, tile: { top: TILE.STONE, bottom: TILE.SKYGRASS_BOTTOM, side: TILE.SKYGRASS_SIDE }, color: '#6fbf8d' },
  { id: CRYSTAL_ORE, name: 'Skyshard Vein', solid: true, plant: false, glow: true, tile: { top: TILE.CRYSTAL_ORE, bottom: TILE.CRYSTAL_ORE, side: TILE.CRYSTAL_ORE }, color: '#3fd8ea' },
  { id: EMBER, name: 'Emberstone', solid: true, plant: false, glow: true, tile: { top: TILE.EMBER, bottom: TILE.EMBER, side: TILE.EMBER }, color: '#ff9a4a' },
  { id: FLOWER_RED, name: 'Emberbell', solid: false, plant: true, glow: false, tile: { top: TILE.FLOWER_RED, bottom: TILE.FLOWER_RED, side: TILE.FLOWER_RED }, color: '#e5574b' },
  { id: FLOWER_BLUE, name: 'Skylark Bloom', solid: false, plant: true, glow: false, tile: { top: TILE.FLOWER_BLUE, bottom: TILE.FLOWER_BLUE, side: TILE.FLOWER_BLUE }, color: '#7f9cf0' },
  { id: TUFT, name: 'Reed Tuft', solid: false, plant: true, glow: false, tile: { top: TILE.TUFT, bottom: TILE.TUFT, side: TILE.TUFT }, color: '#8fbe4f' },
  { id: PLANK, name: 'Plank', solid: true, plant: false, glow: false, tile: { top: TILE.PLANK, bottom: TILE.PLANK, side: TILE.PLANK }, color: '#c49a63' },
];

/** Is block `id` something the player collides with? */
export function isSolid(id) {
  return id !== AIR && BLOCKS[id].solid;
}

/** Is block `id` something the player may break? */
export function isBreakable(id) {
  return id !== AIR;
}

/** The blocks the player can place, in hotbar order. */
export const HOTBAR = [DIRT, STONE, SAND, PLANK, LOG];
/** What each hotbar slot is called in the HUD. */
export const HOTBAR_NAMES = HOTBAR.map((id) => BLOCKS[id].name);

/** The player: a box 0.6 wide and 1.7 tall, its position at the box's centre. */
export const PLAYER = {
  halfWidth: 0.3,
  halfHeight: 0.85,
  eye: 0.55,
  walkSpeed: 5.4,
  sprintSpeed: 8.2,
  jumpSpeed: 8.6,
  gravity: 26,
  terminal: 42,
  reach: 6,
  /** How far a fall into the void may go before the run is lost. */
  voidFloor: -12,
  voidCeiling: 118,
};

/** How many sky-crystals the isles hold, and how near one must be to take it. */
export const CRYSTALS = 6;
export const PICKUP_RADIUS = 1.9;

/** Gravity's two states, as the player sees them. */
export const GRAVITY_DOWN = 1;
export const GRAVITY_UP = -1;

/** The run's clock, score and the shared UI palette. */
export const SCORE = { perCrystal: 500, timeBonusCap: 900, timePenaltyPerSecond: 2 };
export const PALETTE = {
  gold: '#ffd479',
  cyan: '#6ff2ff',
  ink: '#081018',
};
export const SEED = 1337;

// Authored in this session.
