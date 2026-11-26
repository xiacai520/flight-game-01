// Sky Courier — Aurora Run: all canvas drawing.
// One module owns every pixel: the chase view over the valley, the plane,
// the rings and hazards, the lit instruments and the menu screens. It reads
// game state and draws it; it never changes game state.

import { VIEW_W, VIEW_H, HORIZON_Y, PLANE_SCREEN_Y, ALT_MAX } from './config.js';

const TAU = Math.PI * 2;

// ---------------------------------------------------------------------------
// Small helpers
// ---------------------------------------------------------------------------

function clamp(v, min, max) {
  return v < min ? min : v > max ? max : v;
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

// A deterministic hash of two integers, for placing trees and field marks.
function hash2(a, b) {
  let h = (Math.imul(a, 374761393) + Math.imul(b, 668265263)) | 0;
  h = (h ^ (h >>> 13)) | 0;
  h = Math.imul(h, 1274126177);
  return (((h ^ (h >>> 16)) >>> 0) % 1000) / 1000;
}

// ---------------------------------------------------------------------------
// Sky, mountains and clouds
// ---------------------------------------------------------------------------

function drawSky(ctx, time) {
  const sky = ctx.createLinearGradient(0, 0, 0, HORIZON_Y);
  sky.addColorStop(0, '#2f5d8f');
  sky.addColorStop(0.45, '#7fb0d8');
  sky.addColorStop(0.8, '#f6c98a');
  sky.addColorStop(1, '#f2a56b');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, VIEW_W, HORIZON_Y + 1);

  // Low late-afternoon sun, upper left.
  const sunX = 1010;
  const sunY = 118;
  const glow = ctx.createRadialGradient(sunX, sunY, 8, sunX, sunY, 180);
  glow.addColorStop(0, 'rgba(255, 236, 180, 0.95)');
  glow.addColorStop(0.25, 'rgba(255, 205, 120, 0.55)');
  glow.addColorStop(1, 'rgba(255, 205, 120, 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(sunX - 190, sunY - 190, 380, 380);
  ctx.fillStyle = '#fff3c4';
  ctx.beginPath();
  ctx.arc(sunX, sunY, 34, 0, TAU);
  ctx.fill();
}

function drawClouds(ctx, route, time, plane) {
  for (const cloud of route.clouds) {
    // Clouds drift slowly and parallax with the plane's lane.
    const x = (((cloud.x + time * cloud.speed * 0.01 - plane.lane * 0.03) % 1) + 1) % 1;
    const cx = x * (VIEW_W + 320) - 160;
    const cy = cloud.y * HORIZON_Y;
    const s = cloud.scale;
    ctx.fillStyle = cloud.shade === 1 ? 'rgba(190, 198, 210, 0.75)' : 'rgba(255, 255, 255, 0.85)';
    ctx.beginPath();
    ctx.ellipse(cx, cy, 62 * s, 20 * s, 0, 0, TAU);
    ctx.ellipse(cx - 38 * s, cy + 8 * s, 40 * s, 15 * s, 0, 0, TAU);
    ctx.ellipse(cx + 40 * s, cy + 9 * s, 44 * s, 16 * s, 0, 0, TAU);
    ctx.fill();
  }
}

function drawRidge(ctx, noiseFn, baseY, height, colour, scroll) {
  ctx.fillStyle = colour;
  ctx.beginPath();
  ctx.moveTo(-4, HORIZON_Y + 2);
  for (let x = 0; x <= VIEW_W; x += 16) {
    const n = noiseFn(x / VIEW_W + scroll);
    ctx.lineTo(x, baseY - n * height);
  }
  ctx.lineTo(VIEW_W + 4, HORIZON_Y + 2);
  ctx.closePath();
  ctx.fill();
  // A thin snow line on the far ridge.
  ctx.strokeStyle = 'rgba(255,255,255,0.5)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  for (let x = 0; x <= VIEW_W; x += 16) {
    const n = noiseFn(x / VIEW_W + scroll);
    const y = baseY - n * height;
    if (x === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.stroke();
}

// ---------------------------------------------------------------------------
// Ground plane: perspective field bands, river, road, town, trees, runway
// ---------------------------------------------------------------------------

// Project a point on the ground (z metres ahead, o metres of lateral
// offset) to screen space. Returns null when it is behind the plane.
function groundPoint(z, o, lane) {
  if (z < 260) return null;
  const y = HORIZON_Y + (VIEW_H - HORIZON_Y) * (1 - 300 / z);
  const lateral = -lane * 220 * (1 - 300 / z);
  const x = VIEW_W / 2 + o * (1200 / z) + lateral;
  return { x, y };
}

function fieldAt(route, worldDist) {
  // Linear scan is fine: a route holds a few dozen field patches.
  for (const f of route.fields) {
    if (worldDist >= f.from && worldDist < f.to) return f;
  }
  return route.fields[route.fields.length - 1];
}

function drawGround(ctx, route, plane) {
  // Base ground fill below the horizon.
  const g = ctx.createLinearGradient(0, HORIZON_Y, 0, VIEW_H);
  g.addColorStop(0, '#8a9a5e');
  g.addColorStop(1, '#5d7a44');
  ctx.fillStyle = g;
  ctx.fillRect(0, HORIZON_Y, VIEW_W, VIEW_H - HORIZON_Y);

  // Perspective bands from near to far so near bands paint over far ones.
  const bands = 26;
  for (let i = bands - 1; i >= 0; i--) {
    const t0 = i / bands;
    const t1 = (i + 1) / bands;
    const z0 = 300 / (1 - t0 * 0.985);
    const z1 = 300 / (1 - t1 * 0.985);
    const y0 = HORIZON_Y + (VIEW_H - HORIZON_Y) * t0;
    const y1 = HORIZON_Y + (VIEW_H - HORIZON_Y) * t1;
    const wMid = plane.dist + (z0 + z1) / 2;
    const field = fieldAt(route, wMid);
    let colour = field.colour;

    // The river and the road cut across the route at fixed world distances.
    if (Math.abs(wMid - route.riverAt) < 90) colour = '#5d8fb5';
    else if (Math.abs(wMid - route.roadAt) < 34) colour = '#6f6a63';

    ctx.fillStyle = colour;
    ctx.fillRect(0, y0, VIEW_W, y1 - y0 + 1);

    // Field boundaries read as hedgerows.
    if (i % 3 === 0) {
      ctx.fillStyle = 'rgba(40, 60, 30, 0.35)';
      ctx.fillRect(0, y1 - 2, VIEW_W, 2);
    }

    // Town rooftops near the town centre.
    if (Math.abs(wMid - route.townAt) < 420) {
      const n = 7;
      for (let k = 0; k < n; k++) {
        const h = hash2(Math.floor(wMid / 120), k);
        const hx = 60 + h * (VIEW_W - 120) + (k % 2 === 0 ? 14 : -14);
        const hw = 16 + h * 14;
        const hh = 8 + h * 7;
        ctx.fillStyle = k % 3 === 0 ? '#b0573f' : '#8a6a4f';
        ctx.fillRect(hx, y1 - hh, hw, hh);
        ctx.fillStyle = '#5c4033';
        ctx.beginPath();
        ctx.moveTo(hx - 2, y1 - hh);
        ctx.lineTo(hx + hw / 2, y1 - hh - 6);
        ctx.lineTo(hx + hw + 2, y1 - hh);
        ctx.closePath();
        ctx.fill();
      }
    }

    // Trees along the field edges.
    if (field.trees > 0) {
      for (let k = 0; k < field.trees; k++) {
        const h = hash2(Math.floor(wMid / 300), k * 7 + 1);
        if (h < 0.45) continue;
        const tx = 30 + h * (VIEW_W - 60);
        const th = 10 + h * 16 * (1 - t0);
        ctx.fillStyle = '#2f5d33';
        ctx.beginPath();
        ctx.moveTo(tx, y1 - th);
        ctx.lineTo(tx - th * 0.45, y1);
        ctx.lineTo(tx + th * 0.45, y1);
        ctx.closePath();
        ctx.fill();
      }
    }
  }

  // River glints: a bright line where the river band sits.
  const riverZ = route.riverAt - plane.dist;
  if (riverZ > 300 && riverZ < 14000) {
    const p = groundPoint(riverZ, 0, plane.lane);
    if (p) {
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.35)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(0, p.y);
      ctx.lineTo(VIEW_W, p.y);
      ctx.stroke();
    }
  }
}

function drawRunway(ctx, route, plane) {
  // The takeoff strip at the route start and the destination strip at its
  // end. Each is a perspective strip on the ground, 30 m wide.
  const strips = [
    { from: 0, to: 1800 },
    { from: route.routeEnd - 1800, to: route.routeEnd },
  ];
  for (const strip of strips) {
    const zNear = strip.from - plane.dist;
    const zFar = strip.to - plane.dist;
    if (zFar < 300 || zNear > 14000) continue;
    const near = groundPoint(Math.max(300, zNear), 0, plane.lane);
    const far = groundPoint(zFar, 0, plane.lane);
    if (!near || !far) continue;
    const wNear = 15 * (1200 / Math.max(300, zNear));
    const wFar = 15 * (1200 / zFar);
    ctx.fillStyle = '#3d3d42';
    ctx.beginPath();
    ctx.moveTo(near.x - wNear, near.y);
    ctx.lineTo(far.x - wFar, far.y);
    ctx.lineTo(far.x + wFar, far.y);
    ctx.lineTo(near.x + wNear, near.y);
    ctx.closePath();
    ctx.fill();
    // Centreline dashes.
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.85)';
    ctx.lineWidth = Math.max(1, wNear * 0.08);
    ctx.beginPath();
    ctx.moveTo(near.x, near.y);
    ctx.lineTo(far.x, far.y);
    ctx.setLineDash([18, 22]);
    ctx.stroke();
    ctx.setLineDash([]);
    // Threshold bars at the far end.
    ctx.fillStyle = 'rgba(255,255,255,0.9)';
    ctx.fillRect(far.x - wFar * 0.8, far.y - 3, wFar * 1.6, 3);
  }
}

// ---------------------------------------------------------------------------
// Rings, fuel, storms, birds
// ---------------------------------------------------------------------------

// Project a point in the air (distAhead metres ahead, altitude in feet,
// lane offset) to screen space. The plane sits at the centre of the frame.
function airPoint(distAhead, alt, lane, plane) {
  const pxPerFoot = 1000 / Math.max(120, distAhead);
  const r = 150 * pxPerFoot; // ring radius in pixels at this depth
  const x = VIEW_W / 2 + (lane - plane.lane) * (r / 0.30);
  const y = PLANE_SCREEN_Y - (alt - plane.alt) * pxPerFoot;
  return { x, y, r, pxPerFoot };
}

function drawRing(ctx, ring, plane, isNext, time) {
  const ahead = ring.dist - plane.dist;
  if (ahead < 60 || ahead > 12000) return;
  const p = airPoint(ahead, ring.alt, ring.lane, plane);
  if (p.y < -80 || p.y > VIEW_H + 80 || p.x < -120 || p.x > VIEW_W + 120) return;
  const pulse = 1 + Math.sin(time * 3 + ring.index) * 0.04;
  const radius = p.r * pulse;
  const colour = isNext ? '#ffc93c' : '#39c6e8';
  const glow = ctx.createRadialGradient(p.x, p.y, radius * 0.4, p.x, p.y, radius * 1.5);
  glow.addColorStop(0, 'rgba(255,255,255,0)');
  glow.addColorStop(0.75, isNext ? 'rgba(255, 201, 60, 0.20)' : 'rgba(57, 198, 232, 0.16)');
  glow.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(p.x - radius * 1.6, p.y - radius * 1.6, radius * 3.2, radius * 3.2);

  ctx.lineWidth = Math.max(3, radius * 0.10);
  ctx.strokeStyle = colour;
  ctx.beginPath();
  ctx.ellipse(p.x, p.y, radius, radius * 0.92, 0, 0, TAU);
  ctx.stroke();
  ctx.lineWidth = Math.max(1.5, radius * 0.035);
  ctx.strokeStyle = 'rgba(255,255,255,0.9)';
  ctx.beginPath();
  ctx.ellipse(p.x, p.y, radius * 0.86, radius * 0.79, 0, 0, TAU);
  ctx.stroke();

  if (isNext) {
    // A chevron above the next ring points the way.
    const bob = Math.sin(time * 4) * 4;
    ctx.fillStyle = '#ffc93c';
    ctx.beginPath();
    ctx.moveTo(p.x, p.y - radius - 26 + bob);
    ctx.lineTo(p.x - 12, p.y - radius - 44 + bob);
    ctx.lineTo(p.x + 12, p.y - radius - 44 + bob);
    ctx.closePath();
    ctx.fill();
  }
}

function drawFuelCan(ctx, can, plane, time) {
  const ahead = can.dist - plane.dist;
  if (ahead < 60 || ahead > 9000) return;
  const bob = Math.sin(time * 2.5 + can.bobPhase) * 14;
  const p = airPoint(ahead, can.alt + bob, can.lane, plane);
  const s = clamp(60 * p.pxPerFoot, 6, 46);
  const glow = ctx.createRadialGradient(p.x, p.y, 2, p.x, p.y, s * 1.9);
  glow.addColorStop(0, 'rgba(255, 150, 60, 0.5)');
  glow.addColorStop(1, 'rgba(255, 150, 60, 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(p.x - s * 2, p.y - s * 2, s * 4, s * 4);
  ctx.fillStyle = '#e86a1c';
  roundRect(ctx, p.x - s * 0.55, p.y - s * 0.7, s * 1.1, s * 1.4, s * 0.18);
  ctx.fill();
  ctx.fillStyle = '#ffd9a8';
  ctx.fillRect(p.x - s * 0.18, p.y - s * 0.92, s * 0.36, s * 0.24);
  ctx.fillStyle = '#ffffff';
  ctx.font = `bold ${Math.max(9, s * 0.8)}px sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('F', p.x, p.y + s * 0.05);
}

function drawStorm(ctx, storm, plane, time) {
  const ahead = storm.dist - plane.dist;
  if (ahead < 80 || ahead > 11000) return;
  const p = airPoint(ahead, storm.alt, storm.lane, plane);
  const size = storm.radius * p.pxPerFoot;
  if (size < 8) return;
  const flashing = Math.sin(time * 2.2 + storm.flashPhase) > 0.82;
  // Billowing dark cloud: a cluster of ellipses.
  ctx.fillStyle = flashing ? 'rgba(74, 74, 92, 0.92)' : 'rgba(52, 52, 68, 0.92)';
  ctx.beginPath();
  ctx.ellipse(p.x, p.y, size * 1.15, size * 0.62, 0, 0, TAU);
  ctx.ellipse(p.x - size * 0.7, p.y + size * 0.18, size * 0.7, size * 0.45, 0, 0, TAU);
  ctx.ellipse(p.x + size * 0.7, p.y + size * 0.16, size * 0.75, size * 0.48, 0, 0, TAU);
  ctx.ellipse(p.x, p.y - size * 0.3, size * 0.7, size * 0.42, 0, 0, TAU);
  ctx.fill();
  // Rain streaks beneath the cell.
  ctx.strokeStyle = 'rgba(160, 190, 220, 0.5)';
  ctx.lineWidth = Math.max(1, size * 0.02);
  ctx.beginPath();
  for (let i = -3; i <= 3; i++) {
    const rx = p.x + i * size * 0.28;
    ctx.moveTo(rx, p.y + size * 0.55);
    ctx.lineTo(rx - size * 0.08, p.y + size * 1.05);
  }
  ctx.stroke();
  if (flashing) {
    // Lightning bolt from the cell's belly.
    ctx.strokeStyle = '#fff6b0';
    ctx.lineWidth = Math.max(2, size * 0.05);
    ctx.beginPath();
    const bx = p.x + size * 0.2;
    ctx.moveTo(bx, p.y + size * 0.5);
    ctx.lineTo(bx - size * 0.12, p.y + size * 0.95);
    ctx.lineTo(bx + size * 0.08, p.y + size * 1.25);
    ctx.lineTo(bx - size * 0.05, p.y + size * 1.7);
    ctx.stroke();
  }
  // Warning chevron when the cell is close.
  if (ahead < 1800) {
    ctx.fillStyle = '#ff5a4e';
    ctx.font = 'bold 15px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('⚠ STORM', p.x, p.y - size * 0.85);
  }
}

function drawBird(ctx, bird, plane, time) {
  const ahead = bird.dist - plane.dist;
  if (ahead < 60 || ahead > 8000) return;
  const p = airPoint(ahead, bird.alt, bird.lane, plane);
  const s = clamp(34 * p.pxPerFoot, 4, 26);
  const flap = Math.sin(time * 9 + bird.flapPhase) * 0.7;
  ctx.strokeStyle = '#2b2b33';
  ctx.lineWidth = Math.max(1.5, s * 0.14);
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(p.x - s, p.y - flap * s * 0.5);
  ctx.quadraticCurveTo(p.x - s * 0.4, p.y + s * 0.25, p.x, p.y);
  ctx.quadraticCurveTo(p.x + s * 0.4, p.y + s * 0.25, p.x + s, p.y - flap * s * 0.5);
  ctx.stroke();
}

// ---------------------------------------------------------------------------
// Particles (ring bursts, crash explosion, fuel sparkle)
// ---------------------------------------------------------------------------

export function drawParticles(ctx, particles) {
  for (const pt of particles) {
    const a = clamp(pt.life / pt.maxLife, 0, 1);
    ctx.globalAlpha = a;
    ctx.fillStyle = pt.colour;
    ctx.beginPath();
    ctx.arc(pt.x, pt.y, pt.size * a + 1, 0, TAU);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

// ---------------------------------------------------------------------------
// The plane, drawn as a small prop courier in chase view
// ---------------------------------------------------------------------------

function drawPlane(ctx, plane, time) {
  const cx = VIEW_W / 2;
  const cy = PLANE_SCREEN_Y;
  const blink = plane.invuln > 0 && Math.floor(time * 10) % 2 === 0;

  // Shadow on the ground far below, to sell the altitude.
  const groundY = HORIZON_Y + (VIEW_H - HORIZON_Y) * clamp(1 - plane.alt / 4200, 0.05, 1);
  const shadowScale = clamp(1 - plane.alt / 4200, 0.15, 0.9);
  ctx.save();
  ctx.globalAlpha = 0.22 * shadowScale;
  ctx.fillStyle = '#1d2b1a';
  ctx.beginPath();
  ctx.ellipse(cx - plane.lane * 130, groundY, 46 * shadowScale + 8, 8 * shadowScale + 2, 0, 0, TAU);
  ctx.fill();
  ctx.restore();

  ctx.save();
  ctx.translate(cx, cy);
  if (plane.shake > 0) {
    ctx.translate((Math.random() - 0.5) * plane.shake * 14, (Math.random() - 0.5) * plane.shake * 14);
  }
  ctx.rotate((plane.bank * Math.PI) / 180);
  ctx.globalAlpha = blink ? 0.35 : 1;

  // Tailplane and fin.
  ctx.fillStyle = '#c0392b';
  ctx.beginPath();
  ctx.moveTo(-58, -2);
  ctx.lineTo(-78, -14);
  ctx.lineTo(-74, 2);
  ctx.closePath();
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(-58, -2);
  ctx.lineTo(-78, 12);
  ctx.lineTo(-74, 0);
  ctx.closePath();
  ctx.fill();

  // Main wings (seen from behind-above): a wide trapezoid.
  ctx.fillStyle = '#e8e3d5';
  ctx.beginPath();
  ctx.moveTo(-14, -6);
  ctx.lineTo(-108, -30);
  ctx.lineTo(-100, -12);
  ctx.lineTo(-14, 6);
  ctx.closePath();
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(14, -6);
  ctx.lineTo(108, -30);
  ctx.lineTo(100, -12);
  ctx.lineTo(14, 6);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#c0392b';
  ctx.fillRect(-108, -30, 10, 18);
  ctx.fillRect(98, -30, 10, 18);

  // Fuselage: a rounded body, cream with a red cheatline.
  const body = ctx.createLinearGradient(0, -22, 0, 22);
  body.addColorStop(0, '#fdf6e3');
  body.addColorStop(0.55, '#f3e9cf');
  body.addColorStop(1, '#d9c9a3');
  ctx.fillStyle = body;
  ctx.beginPath();
  ctx.ellipse(0, 0, 66, 20, 0, 0, TAU);
  ctx.fill();
  ctx.fillStyle = '#c0392b';
  ctx.fillRect(-64, -3, 128, 6);
  ctx.fillStyle = '#2f5d8f';
  ctx.beginPath();
  ctx.ellipse(28, -8, 16, 9, -0.15, 0, TAU);
  ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.65)';
  ctx.beginPath();
  ctx.ellipse(30, -11, 8, 4, -0.15, 0, TAU);
  ctx.fill();

  // Nose and spinning propeller.
  ctx.fillStyle = '#8a2f24';
  ctx.beginPath();
  ctx.ellipse(64, 0, 8, 13, 0, 0, TAU);
  ctx.fill();
  const prop = plane.propAngle;
  ctx.strokeStyle = 'rgba(60, 60, 70, 0.85)';
  ctx.lineWidth = 5;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(70 + Math.cos(prop) * 30, Math.sin(prop) * 30);
  ctx.lineTo(70 - Math.cos(prop) * 30, -Math.sin(prop) * 30);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(60, 60, 70, 0.35)';
  ctx.beginPath();
  ctx.arc(70, 0, 30, 0, TAU);
  ctx.stroke();
  ctx.fillStyle = '#3a3a44';
  ctx.beginPath();
  ctx.arc(70, 0, 5, 0, TAU);
  ctx.fill();

  // Registration on the tail.
  ctx.fillStyle = '#5a2a22';
  ctx.font = 'bold 10px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('KESTREL', -46, -16);

  ctx.restore();
}

// ---------------------------------------------------------------------------
// HUD: instruments, tapes, gauges
// ---------------------------------------------------------------------------

function drawTopBar(ctx, game) {
  ctx.fillStyle = 'rgba(12, 20, 32, 0.72)';
  ctx.fillRect(0, 0, VIEW_W, 52);
  ctx.fillStyle = 'rgba(255,255,255,0.12)';
  ctx.fillRect(0, 52, VIEW_W, 2);

  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 20px sans-serif';
  ctx.fillText(`SCORE ${game.score.toLocaleString('en-US')}`, 18, 20);
  ctx.fillStyle = '#ffc93c';
  ctx.font = 'bold 15px sans-serif';
  ctx.fillText(`ROUTE ${game.routeIndex + 1}/3   RINGS ${game.ringsHit}/${game.route.ringCount}`, 18, 42);

  // Lives as little plane marks.
  for (let i = 0; i < game.plane.lives; i++) {
    const x = 300 + i * 26;
    ctx.fillStyle = '#ff6b5e';
    ctx.beginPath();
    ctx.moveTo(x, 14);
    ctx.lineTo(x + 18, 20);
    ctx.lineTo(x, 26);
    ctx.lineTo(x + 4, 20);
    ctx.closePath();
    ctx.fill();
  }

  // Compass strip, centre.
  const cx = VIEW_W / 2;
  const heading = game.plane.heading;
  ctx.save();
  ctx.beginPath();
  ctx.rect(cx - 190, 8, 380, 38);
  ctx.clip();
  ctx.fillStyle = 'rgba(255,255,255,0.08)';
  ctx.fillRect(cx - 190, 8, 380, 38);
  ctx.strokeStyle = 'rgba(255,255,255,0.75)';
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 13px sans-serif';
  ctx.textAlign = 'center';
  for (let d = -60; d <= 60; d += 10) {
    const h = Math.round(((heading + d) % 360) + 360) % 360;
    const x = cx + d * 3;
    const major = h % 30 === 0;
    ctx.beginPath();
    ctx.moveTo(x, 12);
    ctx.lineTo(x, major ? 26 : 20);
    ctx.stroke();
    if (major) {
      const label = h === 0 ? 'N' : h === 90 ? 'E' : h === 180 ? 'S' : h === 270 ? 'W' : String(h);
      ctx.fillText(label, x, 36);
    }
  }
  ctx.restore();
  ctx.fillStyle = '#ffc93c';
  ctx.beginPath();
  ctx.moveTo(cx, 8);
  ctx.lineTo(cx - 6, 2);
  ctx.lineTo(cx + 6, 2);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 14px sans-serif';
  ctx.textAlign = 'center';
  // Normalise after rounding: a heading a hair below zero must read 0°, not 360°.
  const headingDeg = ((Math.round(heading) % 360) + 360) % 360;
  ctx.fillText(`${headingDeg}°`, cx, 47);

  // Speed and altitude readouts, right.
  ctx.textAlign = 'right';
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 20px sans-serif';
  ctx.fillText(`${Math.round(game.plane.speed)} KT`, VIEW_W - 18, 18);
  ctx.fillStyle = '#9fd8ff';
  ctx.font = 'bold 15px sans-serif';
  ctx.fillText(`ALT ${Math.round(game.plane.alt).toLocaleString('en-US')} FT`, VIEW_W - 18, 40);
}

function drawTapes(ctx, game) {
  const plane = game.plane;
  // Altitude tape, left edge.
  ctx.fillStyle = 'rgba(12, 20, 32, 0.6)';
  roundRect(ctx, 12, 120, 92, 300, 8);
  ctx.fill();
  ctx.textAlign = 'left';
  ctx.font = 'bold 12px sans-serif';
  for (let d = -1000; d <= 1000; d += 250) {
    const alt = Math.round((plane.alt + d) / 250) * 250;
    const y = 270 - ((alt - plane.alt) / 1000) * 150;
    if (y < 128 || y > 412) continue;
    ctx.strokeStyle = 'rgba(255,255,255,0.6)';
    ctx.beginPath();
    ctx.moveTo(16, y);
    ctx.lineTo(alt % 500 === 0 ? 34 : 26, y);
    ctx.stroke();
    if (alt % 500 === 0) {
      ctx.fillStyle = '#ffffff';
      ctx.fillText(String(alt), 38, y);
    }
  }
  ctx.fillStyle = '#ffc93c';
  ctx.beginPath();
  ctx.moveTo(12, 270);
  ctx.lineTo(24, 262);
  ctx.lineTo(24, 278);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 11px sans-serif';
  ctx.fillText('ALT FT', 14, 110);

  // Speed tape, right edge.
  ctx.fillStyle = 'rgba(12, 20, 32, 0.6)';
  roundRect(ctx, VIEW_W - 104, 120, 92, 300, 8);
  ctx.fill();
  ctx.textAlign = 'right';
  for (let d = -60; d <= 60; d += 10) {
    const spd = Math.round((plane.speed + d) / 10) * 10;
    const y = 270 - ((spd - plane.speed) / 60) * 150;
    if (y < 128 || y > 412 || spd < 0) continue;
    ctx.strokeStyle = 'rgba(255,255,255,0.6)';
    ctx.beginPath();
    ctx.moveTo(VIEW_W - 16, y);
    ctx.lineTo(VIEW_W - (spd % 20 === 0 ? 34 : 26), y);
    ctx.stroke();
    if (spd % 20 === 0) {
      ctx.fillStyle = '#ffffff';
      ctx.fillText(String(spd), VIEW_W - 38, y);
    }
  }
  ctx.fillStyle = '#ffc93c';
  ctx.beginPath();
  ctx.moveTo(VIEW_W - 12, 270);
  ctx.lineTo(VIEW_W - 24, 262);
  ctx.lineTo(VIEW_W - 24, 278);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 11px sans-serif';
  ctx.textAlign = 'right';
  ctx.fillText('KT', VIEW_W - 14, 110);
}

function drawFuelGauge(ctx, game) {
  const plane = game.plane;
  const x = 18;
  const y = VIEW_H - 64;
  const w = 260;
  const h = 20;
  ctx.fillStyle = 'rgba(12, 20, 32, 0.65)';
  roundRect(ctx, x - 8, y - 26, w + 16, 52, 8);
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 13px sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText('FUEL', x, y - 14);
  const frac = clamp(plane.fuel / 100, 0, 1);
  const colour = frac > 0.5 ? '#58c96b' : frac > 0.2 ? '#ffc93c' : '#ff5a4e';
  ctx.fillStyle = 'rgba(255,255,255,0.18)';
  roundRect(ctx, x, y, w, h, 5);
  ctx.fill();
  ctx.fillStyle = colour;
  roundRect(ctx, x, y, Math.max(6, w * frac), h, 5);
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 13px sans-serif';
  ctx.fillText(`${Math.ceil(plane.fuel)}%`, x + w + 10, y + h / 2);
  if (plane.engineOut) {
    ctx.fillStyle = Math.floor(performance.now() / 300) % 2 === 0 ? '#ff5a4e' : '#ffffff';
    ctx.font = 'bold 16px sans-serif';
    ctx.fillText('ENGINE OUT — GLIDE!', x, y + 34);
  } else if (plane.fuel < 20) {
    ctx.fillStyle = Math.floor(performance.now() / 300) % 2 === 0 ? '#ffc93c' : '#ffffff';
    ctx.font = 'bold 16px sans-serif';
    ctx.fillText('LOW FUEL', x, y + 34);
  }
}

function drawArtificialHorizon(ctx, game) {
  const cx = VIEW_W - 92;
  const cy = VIEW_H - 92;
  const r = 62;
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, TAU);
  ctx.clip();
  ctx.translate(cx, cy);
  ctx.rotate((-game.plane.bank * Math.PI) / 180);
  const pitchPx = clamp(game.plane.pitch * 2.2, -30, 30);
  ctx.translate(0, pitchPx);
  ctx.fillStyle = '#5ea3d8';
  ctx.fillRect(-r - 4, -r - 40, r * 2 + 8, r + 40);
  ctx.fillStyle = '#8a6a45';
  ctx.fillRect(-r - 4, 0, r * 2 + 8, r + 40);
  ctx.strokeStyle = 'rgba(255,255,255,0.9)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(-r, 0);
  ctx.lineTo(r, 0);
  ctx.stroke();
  ctx.restore();
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, TAU);
  ctx.stroke();
  // Fixed aircraft symbol.
  ctx.fillStyle = '#ffc93c';
  ctx.beginPath();
  ctx.moveTo(cx, cy - 4);
  ctx.lineTo(cx - 5, cy + 6);
  ctx.lineTo(cx + 5, cy + 6);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 11px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('HORIZON', cx, cy + r + 14);
}

function drawRouteProgress(ctx, game) {
  const next = game.route.rings.find((r) => !r.passed && !r.missed) || null;
  const gate = game.route.gate;
  const target = next || gate;
  const ahead = target ? Math.max(0, target.dist - game.plane.dist) : 0;
  const label = next ? 'NEXT RING' : 'GATE';
  ctx.fillStyle = 'rgba(12, 20, 32, 0.65)';
  roundRect(ctx, VIEW_W / 2 - 110, VIEW_H - 52, 220, 34, 8);
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 15px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(`${label} ${(ahead / 1000).toFixed(1)} KM`, VIEW_W / 2, VIEW_H - 34);
}

function drawCombo(ctx, game) {
  if (game.combo < 2) return;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#ffc93c';
  ctx.font = 'bold 30px sans-serif';
  ctx.fillText(`COMBO ×${game.combo}`, VIEW_W / 2, 92);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 14px sans-serif';
  ctx.fillText('chain rings without a miss', VIEW_W / 2, 118);
}

function drawMessage(ctx, game) {
  if (!game.message || game.messageT <= 0) return;
  const a = clamp(game.messageT / 0.5, 0, 1);
  ctx.globalAlpha = a;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = game.messageColour || '#ffffff';
  ctx.font = 'bold 44px sans-serif';
  ctx.fillText(game.message, VIEW_W / 2, 200);
  if (game.messageSub) {
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 19px sans-serif';
    ctx.fillText(game.messageSub, VIEW_W / 2, 240);
  }
  ctx.globalAlpha = 1;
}

// ---------------------------------------------------------------------------
// Screens: title, pause, route complete, game over, campaign win
// ---------------------------------------------------------------------------

function dimScreen(ctx) {
  ctx.fillStyle = 'rgba(10, 16, 28, 0.55)';
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
}

function panel(ctx, x, y, w, h) {
  ctx.fillStyle = 'rgba(10, 18, 30, 0.78)';
  roundRect(ctx, x, y, w, h, 14);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 201, 60, 0.7)';
  ctx.lineWidth = 2;
  roundRect(ctx, x, y, w, h, 14);
  ctx.stroke();
}

export function drawTitle(ctx, game, time) {
  dimScreen(ctx);
  // The panel stops above the plane so the Kestrel stays in frame.
  panel(ctx, VIEW_W / 2 - 360, 56, 720, 404);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#ffc93c';
  ctx.font = 'bold 64px sans-serif';
  ctx.fillText('SKY COURIER', VIEW_W / 2, 118);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 26px sans-serif';
  ctx.fillText('— AURORA RUN —', VIEW_W / 2, 160);
  ctx.fillStyle = '#bcd8ee';
  ctx.font = '17px sans-serif';
  ctx.fillText('Fly the little prop plane Kestrel across Aurora Valley.', VIEW_W / 2, 196);
  ctx.fillText('Thread the rings, mind your fuel, dodge the storms.', VIEW_W / 2, 220);

  const rows = [
    ['← →  or  A / D', 'Bank and turn'],
    ['↑ ↓  or  W / S', 'Climb and descend'],
    ['SHIFT', 'Throttle boost (burns extra fuel)'],
    ['P', 'Pause      M  Mute'],
  ];
  ctx.font = '16px sans-serif';
  rows.forEach((row, i) => {
    const y = 256 + i * 28;
    ctx.fillStyle = '#ffc93c';
    ctx.textAlign = 'right';
    ctx.fillText(row[0], VIEW_W / 2 - 20, y);
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'left';
    ctx.fillText(row[1], VIEW_W / 2 + 10, y);
  });

  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 15px sans-serif';
  ctx.fillText('3 ROUTES  •  RINGS + COMBO  •  FUEL  •  STORMS & BIRDS', VIEW_W / 2, 382);
  if (Math.floor(time * 1.6) % 2 === 0) {
    ctx.fillStyle = '#ffc93c';
    ctx.font = 'bold 24px sans-serif';
    ctx.fillText('PRESS ENTER OR CLICK TO FLY', VIEW_W / 2, 416);
  }
  ctx.fillStyle = '#9fb8cc';
  ctx.font = '14px sans-serif';
  ctx.fillText('A complete original game — no network, no downloads, just flying.', VIEW_W / 2, 444);
}

export function drawPause(ctx) {
  dimScreen(ctx);
  panel(ctx, VIEW_W / 2 - 240, VIEW_H / 2 - 90, 480, 180);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 40px sans-serif';
  ctx.fillText('PAUSED', VIEW_W / 2, VIEW_H / 2 - 30);
  ctx.fillStyle = '#bcd8ee';
  ctx.font = '18px sans-serif';
  ctx.fillText('Press P to keep flying', VIEW_W / 2, VIEW_H / 2 + 26);
}

export function drawRouteComplete(ctx, game) {
  dimScreen(ctx);
  panel(ctx, VIEW_W / 2 - 320, 150, 640, 360);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#ffc93c';
  ctx.font = 'bold 44px sans-serif';
  ctx.fillText(`ROUTE ${game.routeIndex} COMPLETE`, VIEW_W / 2, 205);
  ctx.fillStyle = '#ffffff';
  ctx.font = '20px sans-serif';
  ctx.fillText(`Gate bonus  +${game.lastBonus.toLocaleString('en-US')} points`, VIEW_W / 2, 268);
  ctx.fillText(`Score  ${game.score.toLocaleString('en-US')}`, VIEW_W / 2, 302);
  if (Math.floor(performance.now() / 600) % 2 === 0) {
    ctx.fillStyle = '#ffc93c';
    ctx.font = 'bold 22px sans-serif';
    ctx.fillText(
      game.routeIndex < 3 ? `PRESS ENTER FOR ROUTE ${game.routeIndex + 1}` : 'PRESS ENTER',
      VIEW_W / 2,
      380,
    );
  }
  ctx.fillStyle = '#9fb8cc';
  ctx.font = '15px sans-serif';
  ctx.fillText('The Kestrel is refuelled and ready for the next valley.', VIEW_W / 2, 448);
}

export function drawGameOver(ctx, game) {
  dimScreen(ctx);
  panel(ctx, VIEW_W / 2 - 330, 120, 660, 430);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#ff6b5e';
  ctx.font = 'bold 48px sans-serif';
  ctx.fillText('THE KESTREL IS DOWN', VIEW_W / 2, 178);
  ctx.fillStyle = '#ffffff';
  ctx.font = '20px sans-serif';
  ctx.fillText('Out of lives — the valley keeps its parcels today.', VIEW_W / 2, 226);
  ctx.fillStyle = '#ffc93c';
  ctx.font = 'bold 30px sans-serif';
  ctx.fillText(`FINAL SCORE  ${game.score.toLocaleString('en-US')}`, VIEW_W / 2, 290);
  ctx.fillStyle = '#ffffff';
  ctx.font = '18px sans-serif';
  ctx.fillText(
    `Rings ${game.totalRingsHit}  •  Distance ${(game.totalDistance / 1000).toFixed(1)} km  •  Routes ${game.routesDone}/3`,
    VIEW_W / 2,
    336,
  );
  if (Math.floor(performance.now() / 600) % 2 === 0) {
    ctx.fillStyle = '#ffc93c';
    ctx.font = 'bold 22px sans-serif';
    ctx.fillText('PRESS ENTER TO FLY AGAIN', VIEW_W / 2, 420);
  }
  ctx.fillStyle = '#9fb8cc';
  ctx.font = '15px sans-serif';
  ctx.fillText('Tip: ease off the boost near storms, and chase the gold ring.', VIEW_W / 2, 486);
}

export function drawCampaignWin(ctx, game) {
  dimScreen(ctx);
  panel(ctx, VIEW_W / 2 - 340, 110, 680, 450);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#ffc93c';
  ctx.font = 'bold 46px sans-serif';
  ctx.fillText('CAMPAIGN COMPLETE', VIEW_W / 2, 168);
  ctx.fillStyle = '#ffffff';
  ctx.font = '20px sans-serif';
  ctx.fillText('All three routes delivered. Aurora Valley is served.', VIEW_W / 2, 216);
  ctx.fillStyle = '#ffc93c';
  ctx.font = 'bold 32px sans-serif';
  ctx.fillText(`TOTAL SCORE  ${game.score.toLocaleString('en-US')}`, VIEW_W / 2, 282);
  ctx.fillStyle = '#ffffff';
  ctx.font = '18px sans-serif';
  ctx.fillText(
    `Rings ${game.totalRingsHit}  •  Distance ${(game.totalDistance / 1000).toFixed(1)} km`,
    VIEW_W / 2,
    328,
  );
  if (Math.floor(performance.now() / 600) % 2 === 0) {
    ctx.fillStyle = '#ffc93c';
    ctx.font = 'bold 22px sans-serif';
    ctx.fillText('PRESS ENTER TO FLY AGAIN', VIEW_W / 2, 410);
  }
  ctx.fillStyle = '#9fb8cc';
  ctx.font = '15px sans-serif';
  ctx.fillText('The Kestrel lands, the parcels are home, the valley applauds.', VIEW_W / 2, 496);
}

// ---------------------------------------------------------------------------
// The frame: draw the whole world in chase view, then the HUD, then screens
// ---------------------------------------------------------------------------

export function drawFrame(ctx, game, time) {
  const plane = game.plane;
  const route = game.route;

  drawSky(ctx, time);
  drawClouds(ctx, route, time, plane);
  const scroll = plane.dist * 0.00002;
  drawRidge(ctx, route.ridgeFar, HORIZON_Y - 6, 120, '#6d7f9e', scroll * 0.4);
  drawRidge(ctx, route.ridgeNear, HORIZON_Y - 2, 70, '#55677f', scroll);
  drawGround(ctx, route, plane);
  drawRunway(ctx, route, plane);

  // Air objects, far to near so near ones paint over far ones.
  const nextIndex = route.rings.findIndex((r) => !r.passed && !r.missed);
  const sortedRings = [...route.rings].sort((a, b) => b.dist - a.dist);
  for (const ring of sortedRings) {
    if (ring.passed || ring.missed) continue;
    drawRing(ctx, ring, plane, ring.index === nextIndex, time);
  }
  // The golden gate at the route's end.
  const gateAhead = route.gate.dist - plane.dist;
  if (gateAhead > 60 && gateAhead < 12000 && nextIndex === -1) {
    drawRing(
      ctx,
      { ...route.gate, index: 99 },
      plane,
      true,
      time,
    );
  }
  for (const can of route.cans) {
    if (!can.taken) drawFuelCan(ctx, can, plane, time);
  }
  for (const storm of route.storms) {
    if (!storm.hit) drawStorm(ctx, storm, plane, time);
  }
  for (const bird of route.birds) {
    if (!bird.hit) drawBird(ctx, bird, plane, time);
  }

  drawParticles(ctx, game.particles);
  drawPlane(ctx, plane, time);

  // HUD over everything in the air.
  drawTopBar(ctx, game);
  drawTapes(ctx, game);
  drawFuelGauge(ctx, game);
  drawArtificialHorizon(ctx, game);
  drawRouteProgress(ctx, game);
  drawCombo(ctx, game);
  drawMessage(ctx, game);

  // Low-altitude warning: the ground is close.
  if (game.state === 'playing' && plane.alt < 260 && plane.alt > 0) {
    ctx.textAlign = 'center';
    ctx.fillStyle = Math.floor(time * 3) % 2 === 0 ? '#ff5a4e' : '#ffffff';
    ctx.font = 'bold 22px sans-serif';
    ctx.fillText('PULL UP — TERRAIN', VIEW_W / 2, 150);
  }

  if (game.state === 'title') drawTitle(ctx, game, time);
  else if (game.state === 'paused') drawPause(ctx);
  else if (game.state === 'routeComplete') drawRouteComplete(ctx, game);
  else if (game.state === 'gameOver') drawGameOver(ctx, game);
  else if (game.state === 'campaignWin') drawCampaignWin(ctx, game);
}
