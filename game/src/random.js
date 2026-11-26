// Sky Courier — Aurora Run: deterministic seeded random numbers.
// The routes are generated from a seed, so the same route number always
// builds the same route. Visual-only jitter may use Math.random, but
// anything that decides gameplay (ring placement, storms, birds, fuel)
// comes from here.

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Mix a route index into the base seed so each route gets its own stream.
export function routeSeed(baseSeed, routeIndex) {
  let h = (baseSeed ^ Math.imul(routeIndex + 1, 2654435761)) >>> 0;
  h = (h ^ (h >>> 16)) >>> 0;
  return h;
}

export function range(rng, min, max) {
  return min + rng() * (max - min);
}

export function rangeInt(rng, min, max) {
  return Math.floor(range(rng, min, max + 1));
}

export function pick(rng, list) {
  return list[Math.floor(rng() * list.length)];
}

// A smooth 1-D value-noise helper for ridge lines and cloud placement:
// deterministic for a given seed, smooth across neighbouring x.
export function makeNoise1D(rng, points) {
  const values = [];
  for (let i = 0; i < points; i++) values.push(rng());
  return function noise(x) {
    const scaled = ((x % 1) + 1) % 1 * points;
    const i0 = Math.floor(scaled) % points;
    const i1 = (i0 + 1) % points;
    const f = scaled - Math.floor(scaled);
    const smooth = f * f * (3 - 2 * f);
    return values[i0] * (1 - smooth) + values[i1] * smooth;
  };
}
