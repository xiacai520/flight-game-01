// Sky Courier — Aurora Run: the flight model.
// One object holds the plane's state — altitude, speed, heading, lane,
// fuel, lives — and steps it forward. It knows nothing about drawing;
// the renderer reads this state, and the game loop feeds it input.

import {
  ALT_MIN,
  ALT_MAX,
  ALT_START,
  SPEED_MIN,
  SPEED_CRUISE,
  SPEED_MAX,
  SPEED_BOOST,
  FUEL_MAX,
  FUEL_START,
  FUEL_DRAIN_CRUISE,
  FUEL_DRAIN_BOOST,
  LIVES_START,
  LANE_HALF,
  CRUISE_PER_ROUTE,
} from './config.js';

const KNOTS_TO_MPS = 0.514444;
const DEG_TO_RAD = Math.PI / 180;

export function createPlane(routeIndex) {
  const cruise = CRUISE_PER_ROUTE[routeIndex] ?? SPEED_CRUISE;
  return {
    // Position and motion.
    dist: 0, // metres along the route
    alt: ALT_START, // feet
    lane: 0, // -1 .. +1 across the corridor
    heading: 0, // degrees, 0 is straight down the route
    speed: cruise, // knots
    cruise,
    // Resources.
    fuel: FUEL_START,
    lives: LIVES_START,
    // Flight feel: bank and pitch ease toward their targets.
    bank: 0, // degrees of roll, -38 .. +38
    pitch: 0, // degrees of nose pitch, -14 .. +14
    propAngle: 0,
    // Damage and recovery.
    invuln: 0, // seconds of grace left
    engineOut: false,
    shake: 0, // screen-shake magnitude, decays over time
    crashed: false,
  };
}

// Step the flight model one frame. `input` is the input object, `dt` is
// seconds since the last step (clamped by the caller).
export function stepPlane(plane, input, dt) {
  const steer = input.steer; // -1 .. +1
  const pitchIn = input.pitch; // -1 .. +1, +1 climbs
  const boosting = input.boost && plane.fuel > 0 && !plane.engineOut;

  // --- Throttle and speed -------------------------------------------------
  const targetSpeed = plane.engineOut
    ? SPEED_MIN
    : boosting
      ? SPEED_BOOST
      : plane.cruise;
  const accel = plane.engineOut ? 14 : 26;
  plane.speed += clamp(targetSpeed - plane.speed, -accel * dt, accel * dt);
  plane.speed = clamp(plane.speed, SPEED_MIN, SPEED_MAX);

  // --- Bank, heading and lane ---------------------------------------------
  // Banking turns the plane; the heading drifts the lane across the corridor.
  const targetBank = steer * 38;
  plane.bank += (targetBank - plane.bank) * Math.min(1, dt * 6);
  const turnRate = 22; // degrees of heading per second at full bank
  plane.heading += (plane.bank / 38) * turnRate * dt;
  plane.heading = clamp(plane.heading, -42, 42);
  // Stability: with the wings level the Kestrel trims herself back to
  // flying straight down the route, so releasing the keys stops the turn
  // instead of leaving the plane drifting sideways forever.
  if (Math.abs(plane.bank) < 3) {
    plane.heading += (0 - plane.heading) * Math.min(1, dt * 1.4);
  }
  // Lane drift follows heading: flying 20 degrees off-route slides sideways.
  // Full bank crosses the corridor in a few seconds, so rings stay reachable.
  plane.lane += Math.sin(plane.heading * DEG_TO_RAD) * (plane.speed * KNOTS_TO_MPS) * dt * 0.018;
  // The corridor walls push back gently instead of a hard wall.
  if (plane.lane > LANE_HALF) plane.lane = LANE_HALF;
  if (plane.lane < -LANE_HALF) plane.lane = -LANE_HALF;

  // --- Pitch and altitude ---------------------------------------------------
  const targetPitch = pitchIn * 13;
  plane.pitch += (targetPitch - plane.pitch) * Math.min(1, dt * 4);
  // Climbing bleeds speed; descending gains a little. With the engine out
  // there is no thrust to climb on: the wing can only trade a little
  // speed for lift, so the plane sinks whatever the pilot does.
  const climbAuthority = plane.engineOut ? 0.15 : 1;
  const climbRate = 420; // feet per second at full climb
  plane.alt += Math.sin((plane.pitch * DEG_TO_RAD)) * climbRate * dt * 3.2 * climbAuthority;
  if (!plane.engineOut) {
    plane.alt += plane.pitch * 2.2 * dt;
  }
  // Engine-out: the plane sinks no matter what the pilot does.
  if (plane.engineOut) {
    plane.alt -= 260 * dt;
  }

  // --- Along the route ------------------------------------------------------
  plane.dist += plane.speed * KNOTS_TO_MPS * dt;

  // --- Fuel ------------------------------------------------------------------
  if (!plane.engineOut) {
    const drain = boosting ? FUEL_DRAIN_BOOST : FUEL_DRAIN_CRUISE;
    plane.fuel -= drain * dt;
    if (plane.fuel <= 0) {
      plane.fuel = 0;
      plane.engineOut = true;
    }
  }

  // --- Ceiling, ground and timers --------------------------------------------
  if (plane.alt > ALT_MAX) plane.alt = ALT_MAX;
  if (plane.alt < ALT_MIN) plane.alt = ALT_MIN;
  if (plane.invuln > 0) plane.invuln -= dt;
  if (plane.shake > 0) plane.shake = Math.max(0, plane.shake - dt * 3);
  plane.propAngle += dt * (plane.engineOut ? 2 : 26);
  plane.crashed = false;
}

export function refuel(plane, amount) {
  plane.fuel = Math.min(FUEL_MAX, plane.fuel + amount);
  if (plane.fuel > 5) plane.engineOut = false;
}

export function damagePlane(plane) {
  if (plane.invuln > 0) return false;
  plane.lives -= 1;
  plane.invuln = 2.2;
  plane.shake = 1;
  return true;
}

export function crashPlane(plane) {
  plane.crashed = true;
  plane.lives -= 1;
  plane.invuln = 2.2;
  plane.shake = 1;
  // A crash bounces the plane back into the air at a safe altitude.
  plane.alt = 900;
  plane.speed = plane.cruise;
  plane.heading = 0;
  plane.bank = 0;
  plane.pitch = 0;
}

function clamp(v, min, max) {
  return v < min ? min : v > max ? max : v;
}
