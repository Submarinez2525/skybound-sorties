// The aircraft herself: chase view with bank, pitch, gear, flaps, spinning
// prop, nav lights and a goggled pilot (goggles, never eyes), plus the
// cockpit with lit instruments and a moving yoke.

import { clamp } from './flight.js';

const HULL = '#e8e4da', DARK = '#23272e';
let ACCENT = '#c93b31', TRIM = '#274b73';

export function drawAircraft(ctx, w, h, plane, time, trail) {
  ACCENT = plane.spec?.paint || '#c93b31'; TRIM = plane.spec?.trim || '#274b73';
  const cx = w / 2, cy = h * 0.56 + plane.pitch * h * 0.1;
  const s = Math.min(w, h) / 620;
  // Contrail / exhaust puffs behind her.
  for (const puff of trail) {
    ctx.fillStyle = `rgba(255,255,255,${puff.a})`;
    ctx.beginPath(); ctx.arc(puff.x, puff.y, puff.r, 0, 7); ctx.fill();
  }
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(plane.bank * 0.92);
  ctx.scale(s, s * 0.6 * (1 - Math.abs(plane.pitch) * 0.18)); // foreshortened chase view
  const gearDrop = plane.gear ? 1 : 0;

  // Tailplane and fin first, behind the fuselage.
  ctx.fillStyle = ACCENT;
  poly(ctx, [[-58, 26], [58, 26], [44, 40], [-44, 40]]);
  ctx.fillStyle = TRIM;
  poly(ctx, [[-7, 30], [7, 30], [5, -34], [-5, -34]]);
  ctx.fillStyle = '#ffd23f'; ctx.fillRect(-5, -36, 10, 7);
  // Rudder flash.
  ctx.fillStyle = ACCENT; poly(ctx, [[5, -30], [13, -8], [6, 24], [5, 24]]);

  // Main wing with dihedral, ailerons deflect against the bank.
  const ail = clamp(plane.bank, -1, 1) * 9;
  ctx.fillStyle = HULL;
  poly(ctx, [[-168, -6 - ail], [-24, 16], [24, 16], [168, -6 + ail], [160, 12 + ail * 0.6], [22, 34], [-22, 34], [-160, 12 - ail * 0.6]]);
  ctx.fillStyle = ACCENT;
  poly(ctx, [[-168, -6 - ail], [-128, -1 - ail * 0.8], [-126, 12 - ail * 0.5], [-160, 12 - ail * 0.6]]);
  poly(ctx, [[168, -6 + ail], [128, -1 + ail * 0.8], [126, 12 + ail * 0.5], [160, 12 + ail * 0.6]]);
  // Flaps droop when selected.
  if (plane.flaps) {
    ctx.fillStyle = '#c9c2b2';
    poly(ctx, [[-96, 22], [-26, 33], [-26, 46], [-94, 36]]);
    poly(ctx, [[96, 22], [26, 33], [26, 46], [94, 36]]);
  }
  if (plane.spec?.id === 'kestrel') { // second wing + struts: the stunt biplane
    ctx.fillStyle = ACCENT;
    poly(ctx, [[-150, -34 - ail], [-20, -16], [20, -16], [150, -34 + ail], [144, -20 + ail * 0.6], [20, -2], [-20, -2], [-144, -20 - ail * 0.6]]);
    ctx.strokeStyle = '#5a4632'; ctx.lineWidth = 4;
    for (const sx of [-96, -44, 44, 96]) { ctx.beginPath(); ctx.moveTo(sx, -22); ctx.lineTo(sx * 1.06, 8); ctx.stroke(); }
  }
  // Nav lights: red left, green right, white strobe on the tail.
  glowDot(ctx, -166, 2 - ail, '#ff4b3e', 5);
  glowDot(ctx, 166, 2 + ail, '#37e08b', 5);
  if (Math.sin(time * 6) > 0.86) glowDot(ctx, 0, 34, '#ffffff', 7);

  // Fuselage: tapered body with a cheatline.
  const body = ctx.createLinearGradient(-30, 0, 30, 0);
  body.addColorStop(0, '#b9b2a2'); body.addColorStop(0.42, HULL); body.addColorStop(1, '#9d9687');
  ctx.fillStyle = body;
  ctx.beginPath();
  ctx.moveTo(0, -74);
  ctx.bezierCurveTo(25, -66, 30, -18, 24, 30);
  ctx.bezierCurveTo(19, 62, 9, 78, 0, 80);
  ctx.bezierCurveTo(-9, 78, -19, 62, -24, 30);
  ctx.bezierCurveTo(-30, -18, -25, -66, 0, -74);
  ctx.fill();
  ctx.fillStyle = ACCENT;
  ctx.beginPath(); ctx.ellipse(0, 44, 21, 9, 0, 0, 7); ctx.fill();
  ctx.fillStyle = TRIM;
  ctx.beginPath(); ctx.ellipse(0, -52, 20, 12, 0, 0, 7); ctx.fill();

  // Canopy and the pilot: helmet, scarf, goggles. No eyes, ever.
  ctx.fillStyle = 'rgba(140,200,235,0.82)';
  ctx.beginPath(); ctx.ellipse(0, -16, 17, 27, 0, 0, 7); ctx.fill();
  ctx.fillStyle = '#7a4a2b';
  ctx.beginPath(); ctx.arc(0, -12, 10.5, 0, 7); ctx.fill();           // helmet
  ctx.fillStyle = '#e8b48c';
  ctx.beginPath(); ctx.ellipse(0, -6, 7.5, 6, 0, 0, 7); ctx.fill();   // face under goggles
  ctx.fillStyle = DARK;
  ctx.beginPath(); ctx.ellipse(-4.6, -11, 4.6, 3.6, 0, 0, 7); ctx.fill();
  ctx.beginPath(); ctx.ellipse(4.6, -11, 4.6, 3.6, 0, 0, 7); ctx.fill();
  ctx.strokeStyle = '#5a3a22'; ctx.lineWidth = 2.4;
  ctx.beginPath(); ctx.moveTo(-11, -12); ctx.lineTo(11, -12); ctx.stroke();
  ctx.fillStyle = 'rgba(255,255,255,0.75)';
  ctx.beginPath(); ctx.ellipse(-5.6, -12.4, 1.7, 1.1, -0.5, 0, 7); ctx.fill();
  ctx.beginPath(); ctx.ellipse(3.6, -12.4, 1.7, 1.1, -0.5, 0, 7); ctx.fill();
  // Scarf streaming in the slipstream.
  ctx.strokeStyle = '#ffd23f'; ctx.lineWidth = 5; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(6, -2);
  ctx.quadraticCurveTo(20 + Math.sin(time * 9) * 5, 16, 14 + Math.sin(time * 7) * 8, 38);
  ctx.stroke();

  // Landing gear legs and wheels.
  if (gearDrop > 0) {
    ctx.strokeStyle = '#444a52'; ctx.lineWidth = 5;
    for (const sx of [-34, 34]) {
      ctx.beginPath(); ctx.moveTo(sx * 0.6, 26); ctx.lineTo(sx, 58); ctx.stroke();
      ctx.fillStyle = DARK;
      ctx.beginPath(); ctx.ellipse(sx, 66, 8, 13, 0, 0, 7); ctx.fill();
      ctx.fillStyle = '#8b929c';
      ctx.beginPath(); ctx.arc(sx, 66, 3.6, 0, 7); ctx.fill();
    }
    ctx.strokeStyle = '#444a52';
    ctx.beginPath(); ctx.moveTo(0, -38); ctx.lineTo(0, -16); ctx.stroke();
  }

  // Propeller disc, blurred by speed, with two blade ghosts.
  const propR = 46;
  ctx.fillStyle = 'rgba(40,44,52,0.16)';
  ctx.beginPath(); ctx.ellipse(0, -72, propR, propR * 0.94, 0, 0, 7); ctx.fill();
  ctx.strokeStyle = 'rgba(40,44,52,0.4)'; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.ellipse(0, -72, propR, propR * 0.94, 0, 0, 7); ctx.stroke();
  for (let i = 0; i < 2; i++) {
    const a = plane.propAngle + i * Math.PI;
    ctx.strokeStyle = 'rgba(30,33,40,0.55)'; ctx.lineWidth = 7; ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * 8, -72 + Math.sin(a) * 8);
    ctx.lineTo(Math.cos(a) * propR * 0.96, -72 + Math.sin(a) * propR * 0.9);
    ctx.stroke();
  }
  ctx.fillStyle = ACCENT;
  ctx.beginPath(); ctx.arc(0, -72, 8, 0, 7); ctx.fill();
  ctx.fillStyle = '#ffd23f';
  ctx.beginPath(); ctx.arc(0, -72, 3.4, 0, 7); ctx.fill();

  // Damage smoke when she is hurt.
  if (plane.damage > 45) {
    for (let i = 0; i < 6; i++) {
      const t = (time * 1.6 + i / 6) % 1;
      ctx.fillStyle = `rgba(45,45,50,${0.4 * (1 - t)})`;
      ctx.beginPath(); ctx.arc(Math.sin(i * 7 + time * 3) * 8, -60 + t * 120, 7 + t * 22, 0, 7); ctx.fill();
    }
  }
  ctx.restore();
}

function poly(ctx, pts) {
  ctx.beginPath();
  pts.forEach(([x, y], i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y));
  ctx.closePath(); ctx.fill();
}
function glowDot(ctx, x, y, colour, r) {
  ctx.fillStyle = colour; ctx.shadowColor = colour; ctx.shadowBlur = 14;
  ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fill(); ctx.shadowBlur = 0;
}

export function drawCockpit(ctx, w, h, plane, controls, time) {
  const dashY = h * 0.695;
  // Windshield pillars and glareshield.
  ctx.fillStyle = '#1b1f26';
  poly(ctx, [[0, h], [0, h * 0.34], [w * 0.1, dashY], [w * 0.16, h]]);
  poly(ctx, [[w, h], [w, h * 0.34], [w * 0.9, dashY], [w * 0.84, h]]);
  ctx.fillRect(0, dashY - 14, w, 20);
  const panel = ctx.createLinearGradient(0, dashY, 0, h);
  panel.addColorStop(0, '#2b3038'); panel.addColorStop(1, '#14171d');
  ctx.fillStyle = panel; ctx.fillRect(0, dashY + 4, w, h - dashY);
  // Rivets.
  ctx.fillStyle = 'rgba(200,208,220,0.35)';
  for (let x = 26; x < w; x += 64) { ctx.beginPath(); ctx.arc(x, dashY + 18, 2.4, 0, 7); ctx.fill(); }

  const gauge = (cx, cy, r, label, value, min, max, unit, redFrom = null) => {
    ctx.fillStyle = '#0d0f13'; ctx.beginPath(); ctx.arc(cx, cy, r, 0, 7); ctx.fill();
    ctx.strokeStyle = '#4a515c'; ctx.lineWidth = 3; ctx.stroke();
    for (let i = 0; i <= 10; i++) {
      const a = Math.PI * 0.75 + i / 10 * Math.PI * 1.5;
      const inner = i % 5 === 0 ? r * 0.74 : r * 0.84;
      ctx.strokeStyle = redFrom !== null && min + (max - min) * i / 10 >= redFrom ? '#ff5a4e' : '#cfd8e2';
      ctx.lineWidth = i % 5 === 0 ? 3 : 1.6;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * inner, cy + Math.sin(a) * inner);
      ctx.lineTo(cx + Math.cos(a) * r * 0.92, cy + Math.sin(a) * r * 0.92);
      ctx.stroke();
    }
    const t = clamp((value - min) / (max - min), 0, 1);
    const a = Math.PI * 0.75 + t * Math.PI * 1.5;
    ctx.strokeStyle = '#ffd23f'; ctx.lineWidth = 3.4; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(cx, cy);
    ctx.lineTo(cx + Math.cos(a) * r * 0.8, cy + Math.sin(a) * r * 0.8); ctx.stroke();
    ctx.fillStyle = '#e8edf4'; ctx.beginPath(); ctx.arc(cx, cy, 4, 0, 7); ctx.fill();
    ctx.fillStyle = '#9fb2c8'; ctx.font = `600 ${Math.max(10, r * 0.24)}px system-ui`;
    ctx.textAlign = 'center'; ctx.fillText(label, cx, cy + r * 0.52);
    ctx.fillStyle = '#fff'; ctx.font = `700 ${Math.max(11, r * 0.3)}px system-ui`;
    ctx.fillText(`${Math.round(value)}${unit}`, cx, cy + r * 0.82);
  };

  const gy = dashY + (h - dashY) * 0.46, gr = Math.min(w, h) * 0.074;
  gauge(w * 0.2, gy, gr, 'AIRSPEED', plane.speed * 1.94, 0, 260, ' kt', 240);
  // Artificial horizon in the middle.
  const hx = w * 0.5, hy = gy, hr = gr * 1.12;
  ctx.save();
  ctx.beginPath(); ctx.arc(hx, hy, hr, 0, 7); ctx.clip();
  ctx.translate(hx, hy); ctx.rotate(-plane.bank);
  const pitchOff = plane.pitch * hr * 1.5;
  ctx.fillStyle = '#3a7bd5'; ctx.fillRect(-hr * 1.6, -hr * 1.6 + pitchOff, hr * 3.2, hr * 1.6);
  ctx.fillStyle = '#7a5a38'; ctx.fillRect(-hr * 1.6, pitchOff, hr * 3.2, hr * 1.6);
  ctx.strokeStyle = '#fff'; ctx.lineWidth = 2.4;
  ctx.beginPath(); ctx.moveTo(-hr, pitchOff); ctx.lineTo(hr, pitchOff); ctx.stroke();
  ctx.restore();
  ctx.strokeStyle = '#4a515c'; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.arc(hx, hy, hr, 0, 7); ctx.stroke();
  ctx.strokeStyle = '#ffd23f'; ctx.lineWidth = 3.4;
  ctx.beginPath(); ctx.moveTo(hx - hr * 0.55, hy); ctx.lineTo(hx - hr * 0.16, hy);
  ctx.lineTo(hx, hy + hr * 0.14); ctx.lineTo(hx + hr * 0.16, hy); ctx.lineTo(hx + hr * 0.55, hy); ctx.stroke();
  gauge(w * 0.8, gy, gr, 'ALTITUDE', plane.alt * 3.28, 0, 6000, ' ft');
  gauge(w * 0.35, gy + gr * 0.15, gr * 0.66, 'FUEL', plane.fuel, 0, 100, '%', null);
  gauge(w * 0.65, gy + gr * 0.15, gr * 0.66, 'VERT SPD', plane.vspeed * 197, -2000, 2000, '', null);

  // Gear and flap lamps.
  const lamp = (x, label, on, colour) => {
    ctx.fillStyle = on ? colour : '#2e343e';
    ctx.shadowColor = colour; ctx.shadowBlur = on ? 12 : 0;
    ctx.beginPath(); ctx.arc(x, dashY + 34, 8, 0, 7); ctx.fill(); ctx.shadowBlur = 0;
    ctx.fillStyle = '#c8d4e2'; ctx.font = '700 11px system-ui'; ctx.textAlign = 'center';
    ctx.fillText(label, x, dashY + 58);
  };
  lamp(w * 0.42, 'GEAR', plane.gear, '#37e08b');
  lamp(w * 0.5, 'FLAP', plane.flaps, '#ffd23f');
  lamp(w * 0.58, 'STALL', plane.stalled, '#ff5a4e');

  // Yoke that follows the stick.
  const yx = w / 2 + controls.roll * w * 0.03, yy = h * 0.97 - controls.pitch * h * 0.035;
  ctx.strokeStyle = '#0d0f13'; ctx.lineWidth = 13; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(w / 2, h + 10); ctx.lineTo(yx, yy); ctx.stroke();
  ctx.save(); ctx.translate(yx, yy); ctx.rotate(controls.roll * 0.5);
  ctx.strokeStyle = '#23272e'; ctx.lineWidth = 11;
  ctx.beginPath(); ctx.arc(0, 0, w * 0.055, Math.PI * 1.08, Math.PI * 1.92); ctx.stroke();
  ctx.restore();
  // Prop blur at the top of the windshield.
  ctx.fillStyle = 'rgba(30,33,40,0.13)';
  ctx.beginPath(); ctx.ellipse(w / 2, h * 0.42, w * 0.2, h * 0.3, 0, 0, 7); ctx.fill();
}
