// A tiny deterministic random number generator and the value noise the isles are grown from. No
// library, and one seed always makes the same isles, so a screenshot's seed always frames the same
// world. Every island, tree, flower and cloud placement in the game comes through here.

/** Keep `v` inside [lo, hi]. */
export function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

/** A seeded mulberry32 generator: a function returning floats in [0, 1). */
export function makeRng(seed) {
  let a = seed >>> 0;
  return function rng() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A whole number in [lo, hi] from `rng`. */
export function randInt(rng, lo, hi) {
  return lo + Math.floor(rng() * (hi - lo + 1));
}

/** A float in [lo, hi) from `rng`. */
export function randFloat(rng, lo, hi) {
  return lo + rng() * (hi - lo);
}

/** A stable hash of two integers and a seed, in [0, 1): the lattice underneath the noise. */
export function hash2(x, z, seed = 0) {
  let h = Math.imul(x | 0, 374761393) ^ Math.imul(z | 0, 668265263) ^ Math.imul(seed | 0, 2246822519);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

/** The fade curve that keeps value noise smooth across a lattice cell. */
const smooth = (t) => t * t * (3 - 2 * t);

/** Value noise in [0, 1] over a 2D lattice, smoothly interpolated. */
export function noise2(x, z, seed = 0) {
  const xi = Math.floor(x);
  const zi = Math.floor(z);
  const fx = smooth(x - xi);
  const fz = smooth(z - zi);
  const a = hash2(xi, zi, seed);
  const b = hash2(xi + 1, zi, seed);
  const c = hash2(xi, zi + 1, seed);
  const d = hash2(xi + 1, zi + 1, seed);
  return (a + (b - a) * fx) * (1 - fz) + (c + (d - c) * fx) * fz;
}

/** Fractal value noise in about [0, 1], `octaves` scales of detail. */
export function fbm(x, z, seed = 0, octaves = 4) {
  let sum = 0;
  let amp = 0.5;
  let norm = 0;
  let freq = 1;
  for (let i = 0; i < octaves; i += 1) {
    sum += noise2(x * freq, z * freq, seed + i * 101) * amp;
    norm += amp;
    amp *= 0.5;
    freq *= 2;
  }
  return sum / norm;
}

/** A smooth 0..1 ridge, sharp near 1: for the rocky creases of an island's underside. */
export function ridge(x, z, seed = 0) {
  return 1 - Math.abs(noise2(x, z, seed) * 2 - 1);
}

/** Smoothstep of `v` between `edge0` and `edge1`, in [0, 1]. */
export function smoothstep(edge0, edge1, v) {
  const t = clamp((v - edge0) / (edge1 - edge0 || 1), 0, 1);
  return t * t * (3 - 2 * t);
}

// Authored in this session.
