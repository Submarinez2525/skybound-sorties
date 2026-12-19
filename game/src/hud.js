// Heads-up display: compass tape, speed and altitude tapes, objective card,
// minimap, warnings, glide needles and score popups. Big, legible numbers —
// altitude, speed and heading are always on screen while flying.

import { compassDeg, headingDelta, RUNWAYS } from './world.js';
import { clamp } from './flight.js';

const PANEL = 'rgba(10,16,26,0.62)', EDGE = 'rgba(150,200,240,0.4)', INK = '#eaf3fc', DIM = '#9fb8d0';

export function panel(ctx, x, y, w, h, r = 12) {
  ctx.fillStyle = PANEL; ctx.strokeStyle = EDGE; ctx.lineWidth = 1.4;
  ctx.beginPath(); ctx.roundRect(x, y, w, h, r); ctx.fill(); ctx.stroke();
}

export function drawHud(ctx, w, h, state) {
  const { plane, mission, objective, score, elapsed } = state;
  drawCompassTape(ctx, w, plane);
  drawTape(ctx, 18, h * 0.3, h * 0.42, 'SPEED', Math.round(plane.speed * 1.94), 'kt',
    plane.speed < 30 ? '#ff5a4e' : '#7dffb0');
  drawTape(ctx, w - 104, h * 0.3, h * 0.42, 'ALT', Math.round(plane.alt * 3.28), 'ft', '#8fd0ff');
  drawObjectiveCard(ctx, w, state);
  if (state.camera !== 'cockpit') drawSystems(ctx, w, h, state);
  if (state.camera !== 'cockpit') drawMinimap(ctx, w, h, state);
  drawWarnings(ctx, w, h, state);
  drawObjectiveMarker(ctx, w, h, state);
  if (mission.kind === 'land' || objective?.kind === 'land') drawGlideNeedles(ctx, w, h, state);
  // Score and clock, top right under the compass.
  ctx.textAlign = 'right'; ctx.fillStyle = INK;
  ctx.font = '800 26px system-ui'; ctx.fillText(score.toLocaleString('en-US'), w - 22, 92);
  ctx.font = '600 14px system-ui'; ctx.fillStyle = DIM;
  const mm = String(Math.floor(elapsed / 60)).padStart(2, '0');
  const ss = String(Math.floor(elapsed % 60)).padStart(2, '0');
  ctx.fillText(`${mm}:${ss}${mission.parTime ? `  ·  par ${Math.floor(mission.parTime / 60)}:${String(mission.parTime % 60).padStart(2, '0')}` : ''}`, w - 22, 114);
  for (const pop of state.popups) {
    ctx.globalAlpha = clamp(pop.life, 0, 1);
    ctx.fillStyle = pop.colour; ctx.font = '800 30px system-ui'; ctx.textAlign = 'center';
    ctx.fillText(pop.text, w / 2, h * 0.34 - (1.6 - pop.life) * 46);
    ctx.globalAlpha = 1;
  }
}

function drawCompassTape(ctx, w, plane) {
  const tw = Math.min(470, w * 0.4), x = (w - tw) / 2, y = 14;
  panel(ctx, x, y, tw, 46, 10);
  const deg = compassDeg(plane.heading);
  ctx.save(); ctx.beginPath(); ctx.roundRect(x + 3, y + 3, tw - 6, 40, 8); ctx.clip();
  ctx.textAlign = 'center';
  for (let d = -60; d <= 60; d += 5) {
    const heading = ((Math.round((deg + d) / 5) * 5) % 360 + 360) % 360;
    const px = w / 2 + d * (tw / 130);
    const major = heading % 30 === 0;
    ctx.strokeStyle = major ? INK : DIM; ctx.lineWidth = major ? 2.4 : 1.2;
    ctx.beginPath(); ctx.moveTo(px, y + 34); ctx.lineTo(px, y + (major ? 22 : 28)); ctx.stroke();
    if (major) {
      const label = { 0: 'N', 360: 'N', 90: 'E', 180: 'S', 270: 'W' }[heading] || String(heading / 10).padStart(2, '0');
      ctx.fillStyle = label.length === 1 ? '#ffd23f' : INK;
      ctx.font = `800 ${label.length === 1 ? 17 : 13}px system-ui`;
      ctx.fillText(label, px, y + 18);
    }
  }
  ctx.restore();
  ctx.fillStyle = '#ffd23f';
  ctx.beginPath(); ctx.moveTo(w / 2 - 8, y + 46); ctx.lineTo(w / 2 + 8, y + 46); ctx.lineTo(w / 2, y + 56);
  ctx.closePath(); ctx.fill();
  panel(ctx, w / 2 - 34, y + 56, 68, 30, 8);
  ctx.fillStyle = INK; ctx.font = '800 18px system-ui'; ctx.textAlign = 'center';
  ctx.fillText(`${String(deg).padStart(3, '0')}°`, w / 2, y + 78);
}

function drawTape(ctx, x, y, height, label, value, unit, colour) {
  panel(ctx, x, y, 86, height, 12);
  ctx.textAlign = 'center'; ctx.fillStyle = DIM; ctx.font = '700 12px system-ui';
  ctx.fillText(label, x + 43, y + 22);
  ctx.fillStyle = colour; ctx.font = '800 34px system-ui';
  ctx.fillText(String(value), x + 43, y + 60);
  ctx.fillStyle = DIM; ctx.font = '600 13px system-ui';
  ctx.fillText(unit, x + 43, y + 80);
  // Moving tick ladder behind the readout.
  ctx.strokeStyle = 'rgba(160,195,230,0.5)';
  const step = label === 'ALT' ? 200 : 20;
  const base = Math.round(value / step) * step;
  ctx.font = '600 11px system-ui'; ctx.fillStyle = DIM;
  for (let i = -4; i <= 4; i++) {
    const v = base + i * step;
    if (v < 0) continue;
    const py = y + height / 2 + 26 - i * (height / 11) + ((value - base) / step) * (height / 11);
    if (py < y + 92 || py > y + height - 12) continue;
    ctx.beginPath(); ctx.moveTo(x + 12, py); ctx.lineTo(x + 30, py); ctx.stroke();
    ctx.textAlign = 'left'; ctx.fillText(String(v), x + 36, py + 4);
  }
  ctx.fillStyle = '#ffd23f';
  ctx.beginPath(); ctx.moveTo(x + 86, y + height / 2 + 26); ctx.lineTo(x + 74, y + height / 2 + 19);
  ctx.lineTo(x + 74, y + height / 2 + 33); ctx.closePath(); ctx.fill();
}

function drawObjectiveCard(ctx, w, state) {
  const { mission, objective, objectiveIndex, objectives } = state;
  const x = 18, y = 14, cw = Math.min(335, w * 0.3);
  panel(ctx, x, y, cw, objective ? 96 : 64, 12);
  ctx.textAlign = 'left'; ctx.fillStyle = '#ffd23f'; ctx.font = '800 16px system-ui';
  ctx.fillText(mission.name.toUpperCase(), x + 16, y + 26);
  ctx.fillStyle = INK; ctx.font = '600 15px system-ui';
  const text = objective ? objectiveText(objective, state) : mission.brief;
  wrapText(ctx, text, x + 16, y + 50, cw - 30, 19, 2);
  if (objectives.length > 1) {
    for (let i = 0; i < objectives.length; i++) {
      ctx.fillStyle = objectives[i].done ? '#37e08b' : i === objectiveIndex ? '#ffd23f' : 'rgba(160,190,220,0.4)';
      ctx.beginPath(); ctx.arc(x + 20 + i * 17, y + 84, 5, 0, 7); ctx.fill();
    }
  }
}

export function objectiveText(objective, state) {
  const { plane } = state;
  const dist = Math.round(Math.hypot(objective.x - plane.x, objective.z - plane.z));
  const distTxt = dist > 1000 ? `${(dist / 1000).toFixed(1)} km` : `${dist} m`;
  switch (objective.kind) {
    case 'ring': return `Fly through the gold ring · ${distTxt}`;
    case 'drop': return state.cargoDropped ? 'Crate away — watch it fall' : `Drop the crate in the circle (SPACE) · ${distTxt}`;
    case 'lowpass': return `Low pass over the boat, below 140 m · ${distTxt}`;
    case 'land': return `Land at Larkspur Field · ${distTxt}`;
    default: return `${distTxt}`;
  }
}

function wrapText(ctx, text, x, y, maxW, lineH, maxLines) {
  const words = text.split(' '); let line = '', lines = 0;
  for (const word of words) {
    if (ctx.measureText(line + word).width > maxW && line) {
      ctx.fillText(line.trim(), x, y + lines * lineH); lines++;
      if (lines >= maxLines) return;
      line = '';
    }
    line += word + ' ';
  }
  if (line.trim() && lines < maxLines) ctx.fillText(line.trim(), x, y + lines * lineH);
}

function drawSystems(ctx, w, h, state) {
  const { plane } = state;
  const x = 18, y = h - 150, cw = 230;
  panel(ctx, x, y, cw, 132, 12);
  const bar = (label, value, colour, yy, text) => {
    ctx.textAlign = 'left'; ctx.fillStyle = DIM; ctx.font = '700 12px system-ui';
    ctx.fillText(label, x + 14, yy + 4);
    ctx.fillStyle = 'rgba(255,255,255,0.14)';
    ctx.beginPath(); ctx.roundRect(x + 82, yy - 7, 92, 12, 6); ctx.fill();
    ctx.fillStyle = colour;
    ctx.beginPath(); ctx.roundRect(x + 82, yy - 7, 92 * clamp(value, 0, 1), 12, 6); ctx.fill();
    ctx.fillStyle = INK; ctx.font = '700 12px system-ui'; ctx.fillText(text, x + 182, yy + 4);
  };
  bar('THROTTLE', plane.throttle, '#ffd23f', y + 28, `${Math.round(plane.throttle * 100)}%`);
  bar('FUEL', plane.fuel / 100, plane.fuel < 18 ? '#ff5a4e' : '#37e08b', y + 56, `${Math.round(plane.fuel)}`);
  bar('HULL', 1 - plane.damage / 100, plane.damage > 55 ? '#ff5a4e' : '#8fd0ff', y + 84, `${Math.round(100 - plane.damage)}%`);
  ctx.font = '800 13px system-ui';
  const chip = (label, on, cx, colour) => {
    ctx.fillStyle = on ? colour : 'rgba(255,255,255,0.12)';
    ctx.beginPath(); ctx.roundRect(cx, y + 100, 62, 22, 7); ctx.fill();
    ctx.fillStyle = on ? '#10151d' : DIM; ctx.textAlign = 'center';
    ctx.fillText(label, cx + 31, y + 115);
  };
  chip('GEAR G', plane.gear, x + 14, '#37e08b');
  chip('FLAP F', plane.flaps, x + 84, '#ffd23f');
  chip(state.camera.toUpperCase(), true, x + 154, '#8fd0ff');
}

function drawMinimap(ctx, w, h, state) {
  const size = Math.min(196, w * 0.17), x = w - size - 18, y = h - size - 18;
  panel(ctx, x, y, size, size, 14);
  ctx.save(); ctx.beginPath(); ctx.roundRect(x + 3, y + 3, size - 6, size - 6, 11); ctx.clip();
  ctx.fillStyle = 'rgba(24,74,116,0.85)'; ctx.fillRect(x, y, size, size);
  const scale = size / 15000;
  const mx = (wx) => x + size / 2 + wx * scale;
  const mz = (wz) => y + size / 2 - wz * scale;
  // Island blobs.
  ctx.fillStyle = 'rgba(84,150,92,0.95)';
  for (const [ix, iz, r] of [[0, 600, 2100], [-2800, 2800, 1900], [3000, 2400, 1500], [2600, -3200, 1300],
      [-3200, -2600, 1600], [-600, 5200, 1700], [5200, -400, 1100], [-5400, 600, 1200]]) {
    ctx.beginPath(); ctx.ellipse(mx(ix), mz(iz), r * scale * 0.82, r * scale * 0.72, 0.4, 0, 7); ctx.fill();
  }
  for (const rw of RUNWAYS) {
    ctx.save(); ctx.translate(mx(rw.x), mz(rw.z)); ctx.rotate(rw.heading);
    ctx.fillStyle = '#e8edf4'; ctx.fillRect(-2, -rw.length * scale / 2, 4, rw.length * scale);
    ctx.restore();
  }
  state.objectives.forEach((o, i) => {
    ctx.fillStyle = o.done ? '#37e08b' : i === state.objectiveIndex ? '#ffd23f' : 'rgba(160,210,255,0.8)';
    ctx.beginPath(); ctx.arc(mx(o.x), mz(o.z), i === state.objectiveIndex ? 5 : 3.4, 0, 7); ctx.fill();
  });
  // Aircraft arrow.
  const px = mx(state.plane.x), py = mz(state.plane.z);
  ctx.save(); ctx.translate(px, py); ctx.rotate(state.plane.heading);
  ctx.fillStyle = '#fff'; ctx.strokeStyle = '#10151d'; ctx.lineWidth = 1.4;
  ctx.beginPath(); ctx.moveTo(0, -9); ctx.lineTo(6, 7); ctx.lineTo(0, 3); ctx.lineTo(-6, 7);
  ctx.closePath(); ctx.fill(); ctx.stroke(); ctx.restore();
  ctx.restore();
  ctx.fillStyle = INK; ctx.font = '800 12px system-ui'; ctx.textAlign = 'left';
  ctx.fillText('N ↑', x + 10, y + 18);
}

function drawWarnings(ctx, w, h, state) {
  const { plane } = state;
  const warnings = [];
  if (plane.stalled && !plane.onGround) warnings.push(['STALL — nose down, add power', '#ff5a4e']);
  if (plane.fuel <= 0) warnings.push(['FUEL EMPTY — glide to a strip', '#ff5a4e']);
  else if (plane.fuel < 15) warnings.push(['LOW FUEL', '#ffd23f']);
  if (plane.speed > 132) warnings.push(['OVERSPEED — throttle back', '#ff5a4e']);
  if (!plane.gear && plane.alt - state.groundAlt < 90 && plane.vspeed < -2 && !plane.onGround)
    warnings.push(['GEAR UP — press G', '#ffd23f']);
  if (plane.damage > 70) warnings.push(['HULL CRITICAL', '#ff5a4e']);
  warnings.slice(0, 2).forEach(([text, colour], i) => {
    const y = h * 0.22 + i * 44;
    const tw = ctx.measureText(text).width + 90;
    panel(ctx, (w - Math.max(320, tw)) / 2, y - 26, Math.max(320, tw), 38, 10);
    ctx.fillStyle = colour; ctx.font = '800 19px system-ui'; ctx.textAlign = 'center';
    if (Math.sin(state.time * 7) > -0.55) ctx.fillText(`⚠ ${text}`, w / 2, y);
  });
  if (state.toast && state.toast.life > 0) {
    ctx.globalAlpha = clamp(state.toast.life, 0, 1);
    panel(ctx, w / 2 - 260, h - 86, 520, 44, 12);
    ctx.fillStyle = INK; ctx.font = '700 17px system-ui'; ctx.textAlign = 'center';
    ctx.fillText(state.toast.text, w / 2, h - 58);
    ctx.globalAlpha = 1;
  }
}

function drawObjectiveMarker(ctx, w, h, state) {
  const o = state.objective;
  if (!o || !state.project) return;
  const p = state.project(o.x, o.alt + (o.kind === 'ring' ? 0 : 60), o.z);
  const dist = Math.hypot(o.x - state.plane.x, o.z - state.plane.z);
  let mx, my, offscreen = false;
  if (p && p.x > 70 && p.x < w - 70 && p.y > 90 && p.y < h - 90) { mx = p.x; my = p.y - 54; }
  else {
    offscreen = true;
    const bearing = Math.atan2(o.x - state.plane.x, o.z - state.plane.z);
    const rel = headingDelta(bearing, state.plane.heading);
    mx = clamp(w / 2 + Math.tan(clamp(rel, -1.2, 1.2)) * w * 0.42, 70, w - 70);
    my = rel > 2.4 || rel < -2.4 ? h - 130 : 150;
    if (Math.abs(rel) > 1.2 && Math.abs(rel) < 2.4) my = h / 2;
  }
  ctx.save(); ctx.translate(mx, my); ctx.rotate(Math.PI / 4);
  ctx.fillStyle = '#ffd23f'; ctx.shadowColor = '#ffd23f'; ctx.shadowBlur = 12;
  ctx.fillRect(-9, -9, 18, 18); ctx.restore(); ctx.shadowBlur = 0;
  ctx.fillStyle = '#10151d'; ctx.font = '900 13px system-ui'; ctx.textAlign = 'center';
  ctx.fillText('!', mx, my + 5);
  ctx.fillStyle = INK; ctx.font = '700 13px system-ui';
  ctx.fillText(dist > 1000 ? `${(dist / 1000).toFixed(1)} km` : `${Math.round(dist)} m`, mx, my + 34);
  if (offscreen) { /* marker clamps to the edge, distance still reads */ }
}

function drawGlideNeedles(ctx, w, h, state) {
  const rw = RUNWAYS[0], plane = state.plane;
  const dx = plane.x - rw.x, dz = plane.z - rw.z;
  const along = dx * Math.sin(rw.heading) + dz * Math.cos(rw.heading);
  const across = dx * Math.cos(rw.heading) - dz * Math.sin(rw.heading);
  const distToThreshold = Math.max(60, -along - rw.length / 2 + 300);
  const idealAlt = rw.elev + distToThreshold * 0.052;
  const glideErr = clamp((plane.alt - idealAlt) / 130, -1, 1);
  const localErr = clamp(across / 260, -1, 1);
  const cx = w * 0.72, cy = h * 0.4, r = 42;
  panel(ctx, cx - r - 26, cy - r - 34, (r + 26) * 2, (r + 26) * 2 + 16, 14);
  ctx.fillStyle = DIM; ctx.font = '700 11px system-ui'; ctx.textAlign = 'center';
  ctx.fillText('GLIDE · LOCALISER', cx, cy - r - 14);
  ctx.strokeStyle = 'rgba(180,210,240,0.55)'; ctx.lineWidth = 1.4;
  for (const t of [-0.66, -0.33, 0.33, 0.66]) {
    ctx.beginPath(); ctx.arc(cx + t * r, cy, 3, 0, 7); ctx.stroke();
    ctx.beginPath(); ctx.arc(cx, cy + t * r, 3, 0, 7); ctx.stroke();
  }
  ctx.strokeStyle = '#ffd23f'; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.moveTo(cx + localErr * r, cy - r); ctx.lineTo(cx + localErr * r, cy + r); ctx.stroke();
  ctx.strokeStyle = '#7dffb0';
  ctx.beginPath(); ctx.moveTo(cx - r, cy - glideErr * r); ctx.lineTo(cx + r, cy - glideErr * r); ctx.stroke();
  ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(cx, cy, 4, 0, 7); ctx.fill();
}
