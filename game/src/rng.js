// A small deterministic PRNG and a couple of noise helpers, so every run looks the same from a seed.
// `makeRng` returns a function that hands out floats in [0, 1); `hash2` is a cheaper hash for the
// per-column lookups the terrain makes millions of times.

/** A deterministic 32-bit LCG wrapped in a closure. */
export function makeRng(seed) {
  let state = (seed >>> 0) || 1;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

/** A random integer in [min, max], inclusive. */
export function randInt(rng, min, max) {
  return min + Math.floor(rng() * (max - min + 1));
}

/** Clamp a value between two bounds. */
export function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

/** A 2D hash for cheap pseudo-random per-column values. */
export function hash2(x, z, seed) {
  let h = (seed + Math.imul(x, 374761393) + Math.imul(z, 668265263)) >>> 0;
  h = (h ^ (h >>> 13)) >>> 0;
  h = Math.imul(h, 1274126177) >>> 0;
  h = (h ^ (h >>> 16)) >>> 0;
  return h / 4294967296;
}

/** Smoothstep with clamped inputs. */
export function smoothstep(a, b, x) {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
}

/** One octave of value noise: a smooth lattice with bilinear interpolation. */
function valueNoise(x, z, seed) {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fz = z - iz;
  const sx = fx * fx * (3 - 2 * fx);
  const sz = fz * fz * (3 - 2 * fz);
  const a = hash2(ix, iz, seed);
  const b = hash2(ix + 1, iz, seed);
  const c = hash2(ix, iz + 1, seed);
  const d = hash2(ix + 1, iz + 1, seed);
  return a + (b - a) * sx + (c - a) * sz + (a - b - c + d) * sx * sz;
}

/** Fractal Brownian motion: several octaves of value noise summed with falling amplitude. */
export function fbm(x, z, seed, octaves = 4) {
  let value = 0;
  let amplitude = 0.5;
  let frequency = 1;
  let total = 0;
  for (let i = 0; i < octaves; i += 1) {
    value += valueNoise(x * frequency, z * frequency, seed + i * 101) * amplitude;
    total += amplitude;
    amplitude *= 0.5;
    frequency *= 2;
  }
  return value / total;
}

// Authored in this session.
// R2 retry: re-authored by Freebuff session 12.
