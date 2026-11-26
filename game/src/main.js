// Sky Courier — Aurora Run: bootstrap.
// Wires the canvas, input and audio together, starts the game loop, and
// honours the screenshot/soak query parameters (see shots.js).

import { VIEW_W, VIEW_H } from './config.js';
import { createInput } from './input.js';
import { createAudio } from './audio.js';
import { createGame, runGame, runSoak } from './game.js';
import { applyShotParams } from './shots.js';

// Catch anything unexpected so a headless test can see it instead of
// failing silently in the console.
window.__gameErrors = [];
window.addEventListener('error', (event) => {
  window.__gameErrors.push(String(event.message || event.error || 'unknown error'));
});
window.addEventListener('unhandledrejection', (event) => {
  window.__gameErrors.push('unhandled rejection: ' + String(event.reason));
});

const canvas = document.getElementById('game');
canvas.width = VIEW_W;
canvas.height = VIEW_H;

const input = createInput();
input.attach(canvas);
const audio = createAudio();
const game = createGame(canvas, input, audio);

// Screenshot presets (?shot=start|play|end) and the soak test (?soak=N)
// are applied before the first frame so a headless capture sees the
// composed scene immediately.
const shot = applyShotParams(game);
if (shot.soakSeconds > 0) {
  runSoak(game, shot.soakSeconds);
} else {
  runGame(game);
}
