// Sky Courier — Aurora Run: route generation.
// A route is everything a level holds: its rings, fuel canisters, storm
// cells, birds, terrain features and the runway at each end. All of it is
// generated from one seeded RNG, so route N always builds the same route.

import {
  RING_SPACING_M,
  GATE_AFTER_LAST_RING_M,
  RINGS_PER_ROUTE,
  STORMS_PER_ROUTE,
  BIRDS_PER_ROUTE,
  CANS_PER_ROUTE,
  RING_ALT_SPREAD,
  ROUTE_CENTRE_ALT,
  ROUTE_SEED_BASE,
} from './config.js';
import { mulberry32, routeSeed, range, rangeInt, pick, makeNoise1D } from './random.js';

// Field patch colours for the valley floor, in one warm late-afternoon style.
export const FIELD_COLOURS = [
  '#7da05c', '#8fae62', '#a8a05e', '#6d9153', '#b5a55f',
  '#7c9a58', '#97ab63', '#5f8a52',
];

export function buildRoute(routeIndex) {
  const seed = routeSeed(ROUTE_SEED_BASE, routeIndex);
  const rng = mulberry32(seed);
  const ringCount = RINGS_PER_ROUTE[routeIndex] ?? 8;
  const altSpread = RING_ALT_SPREAD[routeIndex] ?? 700;

  // Rings march along the route, weaving in altitude and across the lane.
  const rings = [];
  let alt = ROUTE_CENTRE_ALT;
  let lane = 0;
  for (let i = 0; i < ringCount; i++) {
    alt = clamp(alt + range(rng, -420, 420), ROUTE_CENTRE_ALT - altSpread, ROUTE_CENTRE_ALT + altSpread);
    lane = clamp(lane + range(rng, -0.45, 0.45), -0.8, 0.8);
    rings.push({
      index: i,
      dist: 2200 + i * RING_SPACING_M,
      alt: Math.round(alt),
      lane: +lane.toFixed(3),
      passed: false,
      missed: false,
    });
  }

  const routeEnd = 2200 + (ringCount - 1) * RING_SPACING_M + GATE_AFTER_LAST_RING_M;
  const gate = {
    dist: routeEnd,
    alt: ROUTE_CENTRE_ALT,
    lane: 0,
  };

  // Fuel canisters drift near the ring line so a pilot who flies the
  // rings also finds fuel; a couple sit off-line as a detour reward.
  const cans = [];
  const canCount = CANS_PER_ROUTE[routeIndex] ?? 4;
  for (let i = 0; i < canCount; i++) {
    const near = rings[rangeInt(rng, 0, ringCount - 1)];
    const offLine = rng() < 0.3;
    cans.push({
      dist: near.dist + range(rng, -500, 500),
      alt: Math.round(clamp(near.alt + range(rng, offLine ? -500 : -180, offLine ? 500 : 180), 500, 2900)),
      lane: +clamp(near.lane + range(rng, offLine ? -0.5 : -0.18, offLine ? 0.5 : 0.18), -0.85, 0.85).toFixed(3),
      taken: false,
      bobPhase: rng() * Math.PI * 2,
    });
  }

  // Storm cells: dark thunderheads sitting on the route. Each has an
  // altitude band and a lane band; the pilot threads around or under them.
  const storms = [];
  const stormCount = STORMS_PER_ROUTE[routeIndex] ?? 3;
  for (let i = 0; i < stormCount; i++) {
    const centreDist = range(rng, 3000, routeEnd - 1500);
    const centreAlt = range(rng, 900, 2600);
    storms.push({
      dist: Math.round(centreDist),
      alt: Math.round(centreAlt),
      altHalf: range(rng, 320, 520),
      lane: +range(rng, -0.7, 0.7).toFixed(3),
      laneHalf: range(rng, 0.22, 0.4),
      radius: range(rng, 260, 420),
      flashPhase: rng() * Math.PI * 2,
      hit: false,
    });
  }

  // Birds: small flocks crossing the route at a steady altitude.
  const birds = [];
  const birdCount = BIRDS_PER_ROUTE[routeIndex] ?? 4;
  for (let i = 0; i < birdCount; i++) {
    birds.push({
      dist: Math.round(range(rng, 2500, routeEnd - 800)),
      alt: Math.round(range(rng, 700, 2400)),
      lane: +range(rng, -0.85, 0.85).toFixed(3),
      drift: range(rng, -0.12, 0.12), // lane drift per second
      flapPhase: rng() * Math.PI * 2,
      hit: false,
    });
  }

  // Terrain: the valley floor is a sequence of field patches, a river and
  // a road crossing the route, plus tree lines. All placed along the route
  // so the ground reads as recognisable countryside, not noise.
  const fields = [];
  let cursor = 0;
  while (cursor < routeEnd + 4000) {
    const width = range(rng, 500, 1400);
    fields.push({
      from: cursor,
      to: cursor + width,
      colour: pick(rng, FIELD_COLOURS),
      trees: rangeInt(rng, 0, 6),
    });
    cursor += width;
  }
  const riverAt = Math.round(range(rng, routeEnd * 0.3, routeEnd * 0.7));
  const roadAt = Math.round(range(rng, routeEnd * 0.15, routeEnd * 0.85));
  const townAt = Math.round(routeEnd * 0.55 + range(rng, -800, 800));

  // Clouds and mountain ridges, for the sky and the far horizon.
  const clouds = [];
  for (let i = 0; i < 26; i++) {
    clouds.push({
      x: rng(), // fraction across the sky
      y: range(rng, 0.04, 0.42), // fraction down from the top
      scale: range(rng, 0.5, 1.6),
      speed: range(rng, 0.002, 0.008),
      shade: pick(rng, [0, 0, 0, 1]), // most white, a few grey
    });
  }
  const ridgeFar = makeNoise1D(mulberry32(seed ^ 0x51ab), 9);
  const ridgeNear = makeNoise1D(mulberry32(seed ^ 0x77c2), 13);

  return {
    index: routeIndex,
    seed,
    rings,
    gate,
    cans,
    storms,
    birds,
    fields,
    riverAt,
    roadAt,
    townAt,
    clouds,
    ridgeFar,
    ridgeNear,
    routeEnd,
    ringCount,
  };
}

function clamp(v, min, max) {
  return v < min ? min : v > max ? max : v;
}
