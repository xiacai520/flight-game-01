// Sky Courier — Aurora Run: the game loop and state machine.
// States: title → playing ⇄ paused → routeComplete → playing …
// → campaignWin | gameOver. This module owns scoring, collisions,
// particles and messages; the flight model owns the plane, the renderer
// owns the pixels.

import {
  ROUTE_COUNT,
  RING_POINTS,
  CAN_POINTS,
  COMBO_MAX,
  GATE_BONUS_FUEL,
  GATE_BONUS_LIFE,
  FUEL_CAN_GAIN,
  RING_HIT_ALT,
  RING_HIT_LANE,
  HAZARD_HIT_ALT,
  HAZARD_HIT_LANE,
  HAZARD_HIT_DIST,
  CAN_HIT_ALT,
  CAN_HIT_LANE,
  CAN_HIT_DIST,
  CRUISE_PER_ROUTE,
} from './config.js';
import { buildRoute } from './level.js';
import { createPlane, stepPlane, refuel, damagePlane, crashPlane } from './plane.js';
import { drawFrame } from './render.js';

export function createGame(canvas, input, audio) {
  const ctx = canvas.getContext('2d');
  const game = {
    canvas,
    ctx,
    input,
    audio,
    state: 'title',
    time: 0,
    routeIndex: 0,
    route: buildRoute(0),
    plane: createPlane(0),
    score: 0,
    combo: 0,
    ringsHit: 0,
    totalRingsHit: 0,
    totalDistance: 0,
    routesDone: 0,
    lastBonus: 0,
    message: '',
    messageSub: '',
    messageColour: '#ffffff',
    messageT: 0,
    particles: [],
    autopilot: false,
    soakStats: null,
  };
  return game;
}

export function nextRingOf(game) {
  return game.route.rings.find((r) => !r.passed && !r.missed) || null;
}

export function showMessage(game, text, sub, colour, seconds) {
  game.message = text;
  game.messageSub = sub || '';
  game.messageColour = colour || '#ffffff';
  game.messageT = seconds || 2.2;
}

function burst(game, x, y, colour, count, speed) {
  for (let i = 0; i < count; i++) {
    const angle = Math.random() * Math.PI * 2;
    const v = speed * (0.4 + Math.random() * 0.8);
    game.particles.push({
      x,
      y,
      vx: Math.cos(angle) * v,
      vy: Math.sin(angle) * v - 30,
      life: 0.7 + Math.random() * 0.5,
      maxLife: 1.2,
      size: 2 + Math.random() * 4,
      colour,
    });
  }
}

function stepParticles(game, dt) {
  for (const pt of game.particles) {
    pt.x += pt.vx * dt;
    pt.y += pt.vy * dt;
    pt.vy += 160 * dt;
    pt.life -= dt;
  }
  game.particles = game.particles.filter((pt) => pt.life > 0);
}

// --- Route flow -------------------------------------------------------------

function startRoute(game, routeIndex) {
  game.routeIndex = routeIndex;
  game.route = buildRoute(routeIndex);
  game.plane = createPlane(routeIndex);
  game.combo = 0;
  game.ringsHit = 0;
  game.particles = [];
  showMessage(
    game,
    `ROUTE ${routeIndex + 1} — AURORA VALLEY`,
    routeIndex === 0
      ? 'Take off from the valley strip and thread the rings'
      : routeIndex === 1
        ? 'Faster air, more storms — watch the fuel'
        : 'The long haul: storms, birds and thin fuel',
    '#ffc93c',
    3,
  );
  game.audio.startEngine();
}

function startGame(game) {
  game.score = 0;
  game.totalRingsHit = 0;
  game.totalDistance = 0;
  game.routesDone = 0;
  game.lastBonus = 0;
  startRoute(game, 0);
  game.state = 'playing';
  game.audio.unlock();
  game.audio.startEngine();
}

function completeRoute(game) {
  const plane = game.plane;
  const bonus =
    Math.round(plane.fuel) * GATE_BONUS_FUEL + plane.lives * GATE_BONUS_LIFE;
  game.score += bonus;
  game.lastBonus = bonus;
  game.routesDone += 1;
  game.totalDistance += plane.dist;
  game.audio.gate();
  game.audio.stopEngine();
  if (game.routeIndex + 1 >= ROUTE_COUNT) {
    game.state = 'campaignWin';
  } else {
    game.state = 'routeComplete';
  }
}

function endGame(game) {
  game.totalDistance += game.plane.dist;
  game.state = 'gameOver';
  game.audio.crash();
  game.audio.stopEngine();
}

// --- Collisions ---------------------------------------------------------------

function checkRingPass(game) {
  const plane = game.plane;
  for (const ring of game.route.rings) {
    if (ring.passed || ring.missed) continue;
    if (plane.dist < ring.dist) continue;
    // The plane has flown past this ring: judge the pass.
    const altOk = Math.abs(plane.alt - ring.alt) <= RING_HIT_ALT;
    const laneOk = Math.abs(plane.lane - ring.lane) <= RING_HIT_LANE;
    if (altOk && laneOk) {
      ring.passed = true;
      game.combo = Math.min(game.combo + 1, COMBO_MAX);
      const points = RING_POINTS * game.combo;
      game.score += points;
      game.ringsHit += 1;
      game.totalRingsHit += 1;
      game.audio.ring();
      burst(game, 640, 470, '#ffc93c', 22, 260);
      showMessage(game, `RING! +${points}`, game.combo > 1 ? `Combo ×${game.combo}` : '', '#ffc93c', 1.4);
    } else {
      ring.missed = true;
      if (game.combo > 0) {
        showMessage(game, 'RING MISSED', 'Combo lost — line up the next one', '#ff8a7a', 1.6);
      }
      game.combo = 0;
    }
  }
}

function checkGate(game) {
  const plane = game.plane;
  const gate = game.route.gate;
  if (plane.dist < gate.dist) return;
  if (nextRingOf(game)) return; // rings remain: the gate is not open yet
  const altOk = Math.abs(plane.alt - gate.alt) <= 380;
  const laneOk = Math.abs(plane.lane - gate.lane) <= 0.42;
  if (altOk && laneOk) {
    completeRoute(game);
  } else {
    // Flew past the gate wide: circle back is impossible, so count the
    // route as flown — the pilot still landed the delivery late.
    showMessage(game, 'GATE MISSED — ROUTE FLOWN', 'Delivery late, but the parcels are in', '#ff8a7a', 2);
    completeRoute(game);
  }
}

function checkPickupsAndHazards(game) {
  const plane = game.plane;
  for (const can of game.route.cans) {
    if (can.taken) continue;
    if (Math.abs(plane.dist - can.dist) > CAN_HIT_DIST) continue;
    if (Math.abs(plane.alt - can.alt) > CAN_HIT_ALT) continue;
    if (Math.abs(plane.lane - can.lane) > CAN_HIT_LANE) continue;
    can.taken = true;
    refuel(plane, FUEL_CAN_GAIN);
    game.score += CAN_POINTS;
    game.audio.fuel();
    burst(game, 640, 470, '#ff9a3c', 12, 180);
    showMessage(game, `FUEL +${FUEL_CAN_GAIN}`, '', '#ffb35c', 1.2);
  }

  if (plane.invuln > 0) return;
  for (const storm of game.route.storms) {
    if (storm.hit) continue;
    if (Math.abs(plane.dist - storm.dist) > HAZARD_HIT_DIST) continue;
    if (Math.abs(plane.alt - storm.alt) > storm.altHalf + HAZARD_HIT_ALT) continue;
    if (Math.abs(plane.lane - storm.lane) > storm.laneHalf + HAZARD_HIT_LANE) continue;
    storm.hit = true;
    if (damagePlane(plane)) {
      game.audio.hit();
      burst(game, 640, 470, '#8a8aa0', 26, 320);
      showMessage(game, 'CAUGHT IN THE STORM!', `Lives left: ${plane.lives}`, '#ff8a7a', 1.8);
      if (plane.lives <= 0) endGame(game);
    }
  }
  if (game.state !== 'playing') return;
  for (const bird of game.route.birds) {
    if (bird.hit) continue;
    if (Math.abs(plane.dist - bird.dist) > 90) continue;
    if (Math.abs(plane.alt - bird.alt) > HAZARD_HIT_ALT) continue;
    if (Math.abs(plane.lane - bird.lane) > HAZARD_HIT_LANE) continue;
    bird.hit = true;
    if (damagePlane(plane)) {
      game.audio.hit();
      burst(game, 640, 470, '#5a5a6a', 18, 260);
      showMessage(game, 'BIRD STRIKE!', `Lives left: ${plane.lives}`, '#ff8a7a', 1.8);
      if (plane.lives <= 0) endGame(game);
    }
  }
}

function checkGround(game) {
  const plane = game.plane;
  if (plane.alt > 0 || plane.invuln > 0) return;
  crashPlane(plane);
  game.combo = 0;
  game.audio.crash();
  burst(game, 640, 500, '#ff7a3c', 34, 380);
  burst(game, 640, 500, '#5a5a6a', 20, 220);
  if (plane.lives <= 0) {
    endGame(game);
  } else {
    showMessage(game, 'CRASH! TERRAIN', `Lives left: ${plane.lives} — back in the air`, '#ff8a7a', 2);
  }
}

// --- Autopilot (soak test): steers at the next ring or the gate ------------
// A proportional controller, not bang-bang: it steers against the lane
// error and damps the heading, so the plane settles onto the ring line
// instead of swinging wall to wall. Boost is saved for long straight
// stretches while the tank is healthy.

function autopilotInput(game) {
  const plane = game.plane;
  const target = nextRingOf(game) || game.route.gate;
  const altErr = target.alt - plane.alt;
  const laneErr = target.lane - plane.lane;
  const steer = clamp(laneErr * 3 - plane.heading * 0.06, -1, 1);
  const pitch = clamp(altErr / 150, -1, 1);
  const ahead = target.dist - plane.dist;
  return {
    steer,
    pitch,
    boost: ahead > 1800 && plane.fuel > 55,
  };
}

function clamp(v, min, max) {
  return v < min ? min : v > max ? max : v;
}

// --- The frame step -----------------------------------------------------------

export function stepGame(game, dt) {
  game.time += dt;
  if (game.messageT > 0) game.messageT -= dt;
  stepParticles(game, dt);

  const input = game.input;
  const plane = game.plane;

  // Global keys, whatever the state.
  if (input.wasPressed('KeyM')) {
    const muted = game.audio.toggleMute();
    showMessage(game, muted ? 'SOUND OFF' : 'SOUND ON', '', '#ffffff', 1);
  }

  if (game.state === 'title') {
    // A gentle idle: the plane sits on the strip, prop turning.
    plane.propAngle += dt * 8;
    if (input.wasPressed('Enter') || input.mouse.clicked) {
      game.audio.unlock();
      game.audio.click();
      startGame(game);
    }
    return;
  }

  if (game.state === 'paused') {
    if (input.wasPressed('KeyP') || input.wasPressed('Enter')) {
      game.state = 'playing';
      game.audio.click();
    }
    return;
  }

  if (game.state === 'routeComplete') {
    if (input.wasPressed('Enter') || input.mouse.clicked) {
      game.audio.click();
      startRoute(game, game.routeIndex + 1);
      game.state = 'playing';
    }
    return;
  }

  if (game.state === 'gameOver' || game.state === 'campaignWin') {
    if (input.wasPressed('Enter') || input.mouse.clicked) {
      game.audio.click();
      startGame(game);
    }
    return;
  }

  // Playing.
  if (input.wasPressed('KeyP')) {
    game.state = 'paused';
    game.audio.click();
    return;
  }

  const effectiveInput = game.autopilot ? autopilotInput(game) : input;
  stepPlane(plane, effectiveInput, dt);

  // Birds drift across the lane over time.
  for (const bird of game.route.birds) {
    bird.lane += bird.drift * dt;
    if (bird.lane > 0.95 || bird.lane < -0.95) bird.drift = -bird.drift;
  }

  checkRingPass(game);
  checkGate(game);
  if (game.state !== 'playing') return;
  checkPickupsAndHazards(game);
  if (game.state !== 'playing') return;
  checkGround(game);

  // Engine note follows the throttle.
  const throttle01 = plane.engineOut ? 0 : effectiveInput.boost ? 1 : (plane.speed - 60) / 185;
  game.audio.setEngine(!plane.engineOut, Math.max(0, Math.min(1, throttle01)));

  // Low-fuel warning chirp.
  if (plane.fuel < 15 && !plane.engineOut && Math.floor(game.time * 2) !== Math.floor((game.time - dt) * 2)) {
    game.audio.warning();
  }
}

export function renderGame(game) {
  drawFrame(game.ctx, game, game.time);
}

// --- Boot ---------------------------------------------------------------------

export function runGame(game) {
  let last = performance.now();
  function frame(now) {
    const dt = Math.min(0.05, Math.max(0.001, (now - last) / 1000));
    last = now;
    stepGame(game, dt);
    renderGame(game);
    game.input.endOfFrame();
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
}

// --- Soak test: run the autopilot headlessly for N simulated seconds --------
// Called by shots.js when ?soak=N is present. Steps the simulation in a
// tight loop (no rendering per step), then reports into the DOM so a
// headless run can read the result with --dump-dom.

export function runSoak(game, seconds) {
  game.autopilot = true;
  startGame(game);
  const dt = 1 / 60;
  const steps = Math.floor(seconds * 60);
  let frames = 0;
  let errors = 0;
  const before = window.__gameErrors ? window.__gameErrors.length : 0;
  for (let i = 0; i < steps; i++) {
    try {
      stepGame(game, dt);
      // Render every 30th step so the canvas stays exercised.
      if (i % 30 === 0) renderGame(game);
      frames++;
    } catch (err) {
      errors++;
      if (window.__gameErrors) window.__gameErrors.push(String(err && err.message));
      break;
    }
  }
  const after = window.__gameErrors ? window.__gameErrors.length : 0;
  const result = {
    seconds,
    frames,
    errors: errors + (after - before),
    state: game.state,
    score: game.score,
    ringsHit: game.totalRingsHit,
    distanceM: Math.round(game.totalDistance + game.plane.dist),
    lives: game.plane.lives,
    fuel: Math.round(game.plane.fuel),
    routeIndex: game.routeIndex,
  };
  const el = document.getElementById('soak-result');
  if (el) el.textContent = JSON.stringify(result);
  window.__soakResult = result;
  return result;
}
