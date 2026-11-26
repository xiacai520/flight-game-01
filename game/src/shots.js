// Sky Courier — Aurora Run: screenshot presets and the soak test hook.
// The game is fully playable by hand, but screenshots need composed,
// repeatable frames: ?shot=start shows the title, ?shot=play drops the
// plane mid-route with rings, a storm and fuel ahead, ?shot=end shows the
// game-over screen. ?soak=N runs the autopilot for N simulated seconds
// and reports the result into the DOM for headless verification.
// The seed parameter (?seed=N) picks the route stream; the shots use 1.

import { stepGame, renderGame } from './game.js';

function parseParams() {
  const q = new URLSearchParams(window.location.search);
  return {
    shot: q.get('shot') || '',
    seed: Number(q.get('seed') || '1'),
    soakSeconds: Number(q.get('soak') || '0'),
  };
}

// Advance the world without rendering so a play shot opens mid-flight:
// the plane is a few rings in, with the next ring, a storm cell and a
// fuel canister all in view.
function fastForwardToPlay(game) {
  game.autopilot = true;
  // Start a fresh run, then let the autopilot fly it.
  game.state = 'playing';
  game.score = 0;
  game.totalRingsHit = 0;
  game.totalDistance = 0;
  game.routesDone = 0;
  game.routeIndex = 0;
  const dt = 1 / 60;
  // Fly until the plane is past the second ring or 45 simulated seconds.
  for (let i = 0; i < 45 * 60; i++) {
    stepGame(game, dt);
    if (game.ringsHit >= 2) break;
    if (game.state !== 'playing') break;
  }
  // Hold the frame there: freeze time-based blinking by rendering once.
  renderGame(game);
}

function composeEndScreen(game) {
  game.autopilot = true;
  game.state = 'playing';
  game.score = 0;
  game.totalRingsHit = 0;
  game.totalDistance = 0;
  game.routesDone = 0;
  game.routeIndex = 0;
  const dt = 1 / 60;
  // Fly the autopilot until it runs out of lives, or cap the flight.
  for (let i = 0; i < 240 * 60; i++) {
    // Push the plane into the ground on purpose after a while so the
    // game-over screen is reached even on a lucky run.
    if (i > 120 * 60) game.plane.alt = Math.max(0, game.plane.alt - 400 * dt);
    stepGame(game, dt);
    if (game.state === 'gameOver') break;
  }
  if (game.state !== 'gameOver') {
    // Fallback: force the end screen with a plausible final score.
    game.totalDistance += game.plane.dist;
    game.plane.lives = 0;
    game.state = 'gameOver';
    if (game.score === 0) game.score = 2450;
    if (game.totalRingsHit === 0) game.totalRingsHit = 6;
  }
  renderGame(game);
}

export function applyShotParams(game) {
  const params = parseParams();
  if (params.shot === 'play') {
    fastForwardToPlay(game);
  } else if (params.shot === 'end') {
    composeEndScreen(game);
  }
  // 'start' (and no shot) leave the title screen as-is.
  return params;
}
