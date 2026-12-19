// Rendering the world: sky, sun and moon, projected island terrain, sea,
// runways with lights, rings, landmarks, weather. Canvas 2D with a real
// perspective projection; painter's order from far to near.

import { terrainHeight, RUNWAYS, LIGHTHOUSE, BOAT, DROP_ZONE } from './world.js';
import { clamp, lerp } from './flight.js';

export const PALETTES = {
  day:    { skyTop: '#2e6fd8', skyMid: '#7db8ee', skyLow: '#cfe9f7', fog: [176, 214, 240], sun: '#fff3c4', light: 1 },
  golden: { skyTop: '#3a5a9e', skyMid: '#e8906a', skyLow: '#ffd9a0', fog: [238, 190, 150], sun: '#ffe9b0', light: 0.92 },
  dusk:   { skyTop: '#2c3566', skyMid: '#b85c7a', skyLow: '#f2a56b', fog: [206, 150, 140], sun: '#ffb37a', light: 0.8 },
  storm:  { skyTop: '#39434f', skyMid: '#5d6a76', skyLow: '#8b98a2', fog: [128, 142, 152], sun: '#c8d2da', light: 0.62 },
  night:  { skyTop: '#060b24', skyMid: '#12224d', skyLow: '#274069', fog: [30, 46, 78], sun: '#e8eefc', light: 0.42 },
};

export function makeCamera(plane, mode, time, shake) {
  const back = mode === 'cockpit' ? 0 : mode === 'tower' ? 0 : 34;
  const up = mode === 'cockpit' ? 3.2 : mode === 'tower' ? 26 : 10.5;
  const fx = Math.sin(plane.heading), fz = Math.cos(plane.heading);
  const cam = {
    x: plane.x - fx * back, z: plane.z - fz * back,
    alt: plane.alt + up, heading: plane.heading,
    pitch: plane.pitch * 0.55, bank: plane.bank * 0.72,
  };
  if (mode === 'tower') { // orbit slowly around the aircraft
    const a = plane.heading + Math.sin(time * 0.14) * 0.9 + 2.6;
    cam.x = plane.x + Math.sin(a) * 95; cam.z = plane.z + Math.cos(a) * 95;
    cam.heading = Math.atan2(plane.x - cam.x, plane.z - cam.z);
    cam.bank = 0; cam.pitch = -0.08;
  }
  if (shake > 0) {
    cam.alt += Math.sin(time * 47) * shake;
    cam.heading += Math.sin(time * 39) * shake * 0.004;
  }
  return cam;
}

export function projector(cam, w, h) {
  const focal = h * 0.92;
  const sinH = Math.sin(cam.heading), cosH = Math.cos(cam.heading);
  const cosB = Math.cos(cam.bank), sinB = Math.sin(cam.bank);
  return (x, alt, z) => {
    const dx = x - cam.x, dz = z - cam.z;
    const fwd = dx * sinH + dz * cosH;
    if (fwd < 2) return null;
    const right = dx * cosH - dz * sinH;
    let sx = right / fwd * focal;
    let sy = -(alt - cam.alt) / fwd * focal + cam.pitch * focal * 0.9;
    const rx = sx * cosB - sy * sinB, ry = sx * sinB + sy * cosB;
    return { x: w / 2 + rx, y: h * 0.52 + ry, fwd, scale: focal / fwd };
  };
}

function mix(c1, c2, t) {
  return [Math.round(lerp(c1[0], c2[0], t)), Math.round(lerp(c1[1], c2[1], t)), Math.round(lerp(c1[2], c2[2], t))];
}
function rgb(c, a = 1) { return `rgba(${c[0]},${c[1]},${c[2]},${a})`; }

function terrainColour(hgt, slope, pal) {
  let base;
  if (hgt < 1.5) base = [26, 96, 140];                    // sea
  else if (hgt < 7) base = [222, 198, 140];               // sand
  else if (hgt < 90) base = [74, 142, 74];                // meadow
  else if (hgt < 210) base = [52, 112, 66];               // forest
  else if (hgt < 380) base = [112, 98, 88];               // rock
  else base = [232, 236, 240];                            // snowcap
  const shade = clamp(0.72 + slope * 1.5, 0.45, 1.18) * pal.light;
  return [clamp(base[0] * shade, 0, 255), clamp(base[1] * shade, 0, 255), clamp(base[2] * shade, 0, 255)];
}

export function drawSky(ctx, w, h, pal, cam, time, weather) {
  const grad = ctx.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0, pal.skyTop); grad.addColorStop(0.52, pal.skyMid); grad.addColorStop(0.78, pal.skyLow);
  ctx.fillStyle = grad; ctx.fillRect(0, 0, w, h);
  const horizonY = h * 0.52 + cam.pitch * h * 0.8;
  // Sun or moon placed by heading so turns swing it across the sky.
  const sunAz = pal === PALETTES.night ? 2.4 : -0.7;
  let rel = sunAz - cam.heading;
  while (rel > Math.PI) rel -= Math.PI * 2;
  while (rel < -Math.PI) rel += Math.PI * 2;
  if (Math.abs(rel) < 1.5) {
    const sx = w / 2 + Math.tan(rel) * h * 0.92;
    const sy = horizonY - h * (pal === PALETTES.night ? 0.3 : pal === PALETTES.dusk || pal === PALETTES.golden ? 0.1 : 0.34);
    const glow = ctx.createRadialGradient(sx, sy, 4, sx, sy, h * 0.34);
    glow.addColorStop(0, pal.sun); glow.addColorStop(0.12, pal.sun + 'cc'); glow.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = glow; ctx.beginPath(); ctx.arc(sx, sy, h * 0.34, 0, 7); ctx.fill();
    ctx.fillStyle = pal.sun; ctx.beginPath(); ctx.arc(sx, sy, pal === PALETTES.night ? 17 : 26, 0, 7); ctx.fill();
    if (pal === PALETTES.night) { // crescent shadow
      ctx.fillStyle = pal.skyTop; ctx.beginPath(); ctx.arc(sx + 9, sy - 5, 15, 0, 7); ctx.fill();
    }
  }
  if (pal === PALETTES.night) { // stars
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    for (let i = 0; i < 140; i++) {
      const sx = ((i * 7919) % 1000) / 1000 * w, sy = ((i * 104729) % 1000) / 1000 * h * 0.55;
      ctx.globalAlpha = 0.35 + ((i * 31) % 10) / 16;
      ctx.fillRect(sx, sy, 1.6, 1.6);
    }
    ctx.globalAlpha = 1;
  }
  if (weather.rain > 0) drawRain(ctx, w, h, time);
}

function drawRain(ctx, w, h, time) {
  ctx.strokeStyle = 'rgba(200,220,240,0.4)'; ctx.lineWidth = 1.2; ctx.beginPath();
  for (let i = 0; i < 150; i++) {
    const x = ((i * 613 + time * 900) % (w + 80)) - 40;
    const y = ((i * 389 + time * 1500) % (h + 40)) - 20;
    ctx.moveTo(x, y); ctx.lineTo(x - 7, y + 17);
  }
  ctx.stroke();
}

export function drawTerrain(ctx, w, h, cam, pal, fogDist, cols = 30) {
  const project = projector(cam, w, h);
  const fx = Math.sin(cam.heading), fz = Math.cos(cam.heading);
  const rx = Math.cos(cam.heading), rz = -Math.sin(cam.heading);
  const rows = [];
  for (let d = 26; d < 5600; d *= 1.24) rows.push(d);
  
  // Pre-project the grid, then paint far rows first.
  const grid = rows.map((d) => {
    const half = d * 1.35 + 60, pts = [];
    for (let c = 0; c <= cols; c++) {
      const lat = -half + (2 * half * c) / cols;
      const x = cam.x + fx * d + rx * lat, z = cam.z + fz * d + rz * lat;
      const hgt = Math.max(terrainHeight(x, z), 0);
      pts.push({ p: project(x, hgt, z), hgt, x, z });
    }
    return pts;
  });
  for (let r = grid.length - 2; r >= 0; r--) {
    const d = rows[r];
    const fogT = clamp(d / fogDist, 0, 1) ** 1.4;
    for (let c = 0; c < cols; c++) {
      const a = grid[r][c], b = grid[r][c + 1], e = grid[r + 1][c + 1], f = grid[r + 1][c];
      if (!a.p || !b.p || !e.p || !f.p) continue;
      if (a.p.y < -80 && b.p.y < -80) continue;
      const avgH = (a.hgt + b.hgt + e.hgt + f.hgt) / 4;
      const slope = clamp((a.hgt - f.hgt) / Math.max(30, rows[r + 1] - d), -0.6, 0.6);
      let col = terrainColour(avgH, slope, pal);
      if (avgH <= 0.2) { // sea sparkle bands
        const band = Math.sin(a.x * 0.02 + a.z * 0.017) > 0.72 ? 16 : 0;
        col = [col[0] + band, col[1] + band, col[2] + band];
      }
      col = mix(col, pal.fog, fogT);
      ctx.fillStyle = rgb(col);
      const cxq = (a.p.x + b.p.x + e.p.x + f.p.x) / 4, cyq = (a.p.y + b.p.y + e.p.y + f.p.y) / 4;
      const grow = (pt) => [cxq + (pt.x - cxq) * 1.03, cyq + (pt.y - cyq) * 1.03];
      const [ga, gb, ge, gf] = [grow(a.p), grow(b.p), grow(e.p), grow(f.p)];
      ctx.beginPath();
      ctx.moveTo(ga[0], ga[1]); ctx.lineTo(gb[0], gb[1]); ctx.lineTo(ge[0], ge[1]); ctx.lineTo(gf[0], gf[1]);
      ctx.closePath(); ctx.fill();
    }
  }
  return project;
}

export function drawRunways(ctx, project, pal, time) {
  const night = pal === PALETTES.night || pal === PALETTES.dusk;
  for (const rw of RUNWAYS) {
    const s = Math.sin(rw.heading), c = Math.cos(rw.heading);
    const corner = (along, across) => project(
      rw.x + s * along + c * across, rw.elev + 0.4, rw.z + c * along - s * across);
    const pts = [corner(-rw.length / 2, -rw.width / 2), corner(-rw.length / 2, rw.width / 2),
                 corner(rw.length / 2, rw.width / 2), corner(rw.length / 2, -rw.width / 2)];
    if (pts.some((p) => !p) || pts[0].fwd > 6200) continue;
    ctx.fillStyle = night ? '#23272e' : '#3c4148';
    ctx.beginPath(); pts.forEach((p, i) => i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y));
    ctx.closePath(); ctx.fill();
    // Centreline dashes and threshold bars.
    ctx.fillStyle = 'rgba(245,245,240,0.92)';
    for (let a = -rw.length / 2 + 40; a < rw.length / 2 - 30; a += 64) {
      const p1 = corner(a, -1.4), p2 = corner(a, 1.4), p3 = corner(a + 30, 1.4), p4 = corner(a + 30, -1.4);
      if (!p1 || !p2 || !p3 || !p4) continue;
      ctx.beginPath(); ctx.moveTo(p1.x, p1.y); ctx.lineTo(p2.x, p2.y); ctx.lineTo(p3.x, p3.y); ctx.lineTo(p4.x, p4.y);
      ctx.closePath(); ctx.fill();
    }
    // Edge lights: white, green at thresholds, red at the far end. Lit at dusk/night.
    for (let a = -rw.length / 2; a <= rw.length / 2; a += 82) {
      for (const side of [-1, 1]) {
        const p = corner(a, side * (rw.width / 2 + 3));
        if (!p) continue;
        const r = clamp(2.6 * p.scale * 0.12, 1, 5);
        ctx.fillStyle = a < -rw.length / 2 + 10 ? '#37e08b' : a > rw.length / 2 - 10 ? '#ff5a4e' : '#ffe9a8';
        if (night) { ctx.shadowColor = ctx.fillStyle; ctx.shadowBlur = 12; }
        ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, 7); ctx.fill(); ctx.shadowBlur = 0;
      }
    }
    // PAPI-style glide lights beside the near threshold.
    for (let i = 0; i < 4; i++) {
      const p = corner(-rw.length / 2 + 90, -rw.width / 2 - 14 - i * 7);
      if (!p) continue;
      ctx.fillStyle = i < 2 ? '#ffffff' : '#ff4b3e';
      ctx.shadowColor = ctx.fillStyle; ctx.shadowBlur = night ? 14 : 4;
      ctx.beginPath(); ctx.arc(p.x, p.y, clamp(3 * p.scale * 0.12, 1.2, 5), 0, 7); ctx.fill(); ctx.shadowBlur = 0;
    }
    drawTower(ctx, project, rw, pal, time);
  }
}

function drawTower(ctx, project, rw, pal, time) {
  const bx = rw.x + 130, bz = rw.z - 60, base = terrainHeight(bx, bz);
  const foot = project(bx, base, bz), top = project(bx, base + 34, bz);
  if (!foot || !top || foot.fwd > 4200) return;
  const wdt = clamp(9 * foot.scale * 0.1, 2, 26);
  ctx.fillStyle = pal === PALETTES.night ? '#2a3040' : '#d8d2c4';
  ctx.fillRect(top.x - wdt / 2, top.y, wdt, foot.y - top.y);
  ctx.fillStyle = '#1d2733'; ctx.fillRect(top.x - wdt * 0.72, top.y - wdt * 0.5, wdt * 1.44, wdt * 0.55);
  ctx.fillStyle = pal === PALETTES.night ? '#ffd98a' : '#9fd4ef';
  ctx.fillRect(top.x - wdt * 0.62, top.y - wdt * 0.42, wdt * 1.24, wdt * 0.34);
  // Rotating beacon.
  const blink = Math.sin(time * 2.4) > 0.55;
  ctx.fillStyle = blink ? '#7dffb0' : '#1e5c38';
  ctx.shadowColor = '#7dffb0'; ctx.shadowBlur = blink ? 16 : 0;
  ctx.beginPath(); ctx.arc(top.x, top.y - wdt * 0.72, clamp(wdt * 0.16, 1.4, 4), 0, 7); ctx.fill(); ctx.shadowBlur = 0;
  // Windsleeve showing the wind honestly.
  const px = project(bx + 46, base, bz + 30), pt = project(bx + 46, base + 13, bz + 30);
  if (px && pt) {
    ctx.strokeStyle = '#555'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(px.x, px.y); ctx.lineTo(pt.x, pt.y); ctx.stroke();
    ctx.fillStyle = '#ff7a3c';
    ctx.beginPath(); ctx.moveTo(pt.x, pt.y);
    ctx.lineTo(pt.x + clamp(16 * px.scale * 0.1, 4, 30), pt.y + 3);
    ctx.lineTo(pt.x, pt.y + clamp(5 * px.scale * 0.1, 2, 9)); ctx.closePath(); ctx.fill();
  }
}

export function drawScenery(ctx, project, scenery, pal, time, plane) {
  const items = [];
  for (const t of scenery.trees) items.push({ ...t, kind: 'tree' });
  for (const hs of scenery.houses) items.push({ ...hs, kind: 'house' });
  items.sort((a, b) => dist2(b, plane) - dist2(a, plane));
  for (const it of items) {
    const p = project(it.x, it.h, it.z);
    if (!p || p.fwd > 3400 || p.x < -60 || p.x > innerWidth + 60) continue;
    const s = p.scale * 0.1;
    if (it.kind === 'tree') {
      const th = 15 * it.s * s;
      if (th < 1.2) continue;
      ctx.fillStyle = pal === PALETTES.night ? '#14301f' : '#2c6e3e';
      ctx.beginPath();
      ctx.moveTo(p.x, p.y - th); ctx.lineTo(p.x - th * 0.34, p.y); ctx.lineTo(p.x + th * 0.34, p.y);
      ctx.closePath(); ctx.fill();
    } else {
      const bw = 17 * it.s * s, bh = 10 * it.s * s;
      if (bw < 1.5) continue;
      ctx.fillStyle = ['#e8dcc8', '#d9b8a3', '#c8d4dc', '#e4c9c9'][Math.floor(it.hue * 4) % 4];
      if (pal === PALETTES.night) ctx.fillStyle = '#3a3f4c';
      ctx.fillRect(p.x - bw / 2, p.y - bh, bw, bh);
      ctx.fillStyle = pal === PALETTES.night ? '#22262f' : '#8a4a3a';
      ctx.beginPath(); ctx.moveTo(p.x - bw * 0.58, p.y - bh); ctx.lineTo(p.x, p.y - bh * 1.65);
      ctx.lineTo(p.x + bw * 0.58, p.y - bh); ctx.closePath(); ctx.fill();
      if (pal === PALETTES.night && bw > 6) {
        ctx.fillStyle = '#ffd98a'; ctx.fillRect(p.x - bw * 0.28, p.y - bh * 0.66, bw * 0.18, bh * 0.3);
        ctx.fillRect(p.x + bw * 0.12, p.y - bh * 0.66, bw * 0.18, bh * 0.3);
      }
    }
  }
  drawLighthouse(ctx, project, pal, time);
  drawBoat(ctx, project, time);
  drawDropZone(ctx, project, time);
  for (const b of scenery.balloons) {
    const bob = Math.sin(time * 0.4 + b.phase) * 12;
    const p = project(b.x, b.alt + bob, b.z);
    if (!p || p.fwd > 5200) continue;
    const r = clamp(26 * p.scale * 0.1, 2, 60);
    const cols = [['#e2483d', '#f6f0e6'], ['#2e7fd8', '#ffd94d'], ['#37a05a', '#f6f0e6']][Math.floor(b.hue * 3) % 3];
    for (let i = 0; i < 6; i++) {
      ctx.fillStyle = cols[i % 2];
      ctx.beginPath(); ctx.ellipse(p.x, p.y, r * (1 - Math.abs(i - 2.5) * 0.13), r * 1.12, 0, 0, 7);
      ctx.globalAlpha = 0.28; ctx.fill(); ctx.globalAlpha = 1;
    }
    ctx.fillStyle = '#6b4a2f'; ctx.fillRect(p.x - r * 0.22, p.y + r * 1.45, r * 0.44, r * 0.34);
  }
}

function dist2(it, plane) { const dx = it.x - plane.x, dz = it.z - plane.z; return dx * dx + dz * dz; }

function drawLighthouse(ctx, project, pal, time) {
  const base = terrainHeight(LIGHTHOUSE.x, LIGHTHOUSE.z);
  const foot = project(LIGHTHOUSE.x, base, LIGHTHOUSE.z);
  const top = project(LIGHTHOUSE.x, base + 52, LIGHTHOUSE.z);
  if (!foot || !top || foot.fwd > 6000) return;
  const wdt = clamp(11 * foot.scale * 0.1, 2, 30);
  for (let i = 0; i < 5; i++) {
    const y1 = lerp(foot.y, top.y, i / 5), y2 = lerp(foot.y, top.y, (i + 1) / 5);
    ctx.fillStyle = i % 2 ? '#c93b31' : '#f2ede2';
    ctx.fillRect(top.x - wdt / 2 * (1 - i * 0.07), y2, wdt * (1 - i * 0.07), y1 - y2 + 1);
  }
  ctx.fillStyle = '#22262e'; ctx.fillRect(top.x - wdt * 0.4, top.y - wdt * 0.5, wdt * 0.8, wdt * 0.5);
  const sweep = Math.sin(time * 0.8);
  ctx.fillStyle = 'rgba(255,240,180,0.2)';
  ctx.beginPath(); ctx.moveTo(top.x, top.y - wdt * 0.25);
  ctx.lineTo(top.x + sweep * wdt * 9, top.y - wdt * 0.25 - wdt * 1.6);
  ctx.lineTo(top.x + sweep * wdt * 9, top.y - wdt * 0.25 + wdt * 1.6);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#fff2b0'; ctx.shadowColor = '#ffe98a'; ctx.shadowBlur = 18;
  ctx.beginPath(); ctx.arc(top.x, top.y - wdt * 0.25, clamp(wdt * 0.2, 1.6, 5), 0, 7); ctx.fill(); ctx.shadowBlur = 0;
}

function drawBoat(ctx, project, time) {
  const bob = Math.sin(time * 1.3) * 1.1;
  const p = project(BOAT.x, 3 + bob, BOAT.z);
  if (!p || p.fwd > 6000) return;
  const s = clamp(p.scale * 0.1, 0.04, 2.4);
  ctx.fillStyle = '#7a3b2e';
  ctx.beginPath();
  ctx.moveTo(p.x - 34 * s, p.y); ctx.lineTo(p.x + 38 * s, p.y);
  ctx.lineTo(p.x + 26 * s, p.y + 11 * s); ctx.lineTo(p.x - 24 * s, p.y + 11 * s);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#e8e2d4'; ctx.fillRect(p.x - 8 * s, p.y - 15 * s, 20 * s, 15 * s);
  ctx.strokeStyle = '#333'; ctx.lineWidth = Math.max(1, 2 * s);
  ctx.beginPath(); ctx.moveTo(p.x + 18 * s, p.y); ctx.lineTo(p.x + 18 * s, p.y - 34 * s); ctx.stroke();
  // Distress flare, pulsing so the rescue target reads at distance.
  const pulse = 0.6 + Math.sin(time * 5) * 0.4;
  ctx.fillStyle = `rgba(255,90,60,${pulse})`;
  ctx.shadowColor = '#ff5a3c'; ctx.shadowBlur = 22 * pulse;
  ctx.beginPath(); ctx.arc(p.x + 18 * s, p.y - 40 * s, Math.max(2, 5 * s), 0, 7); ctx.fill(); ctx.shadowBlur = 0;
}

function drawDropZone(ctx, project, time) {
  const g = terrainHeight(DROP_ZONE.x, DROP_ZONE.z);
  ctx.strokeStyle = 'rgba(255,255,255,0.9)'; ctx.lineWidth = 3;
  for (const rr of [DROP_ZONE.radius, DROP_ZONE.radius * 0.55]) {
    ctx.beginPath(); let started = false;
    for (let i = 0; i <= 28; i++) {
      const a = i / 28 * Math.PI * 2;
      const p = project(DROP_ZONE.x + Math.cos(a) * rr, g + 1, DROP_ZONE.z + Math.sin(a) * rr);
      if (!p) { started = false; continue; }
      if (!started) { ctx.moveTo(p.x, p.y); started = true; } else ctx.lineTo(p.x, p.y);
    }
    ctx.stroke();
  }
  ctx.fillStyle = '#ffcf3f';
  const c = project(DROP_ZONE.x, g + 2, DROP_ZONE.z);
  if (c) { ctx.beginPath(); ctx.arc(c.x, c.y, clamp(4 * c.scale * 0.1, 2, 8), 0, 7); ctx.fill(); }
}

export function drawRings(ctx, project, objectives, activeIndex, time) {
  objectives.forEach((o, i) => {
    if (o.kind !== 'ring') return;
    const p = project(o.x, o.alt, o.z);
    if (!p || p.fwd > 7000) return;
    const r = clamp(o.r * p.scale, 3, 420);
    const active = i === activeIndex;
    ctx.lineWidth = clamp(r * 0.07, 2, 16);
    ctx.strokeStyle = o.done ? 'rgba(90,220,140,0.5)' : active ? '#ffd23f' : 'rgba(140,210,255,0.75)';
    if (active) { ctx.shadowColor = '#ffd23f'; ctx.shadowBlur = 18 + Math.sin(time * 4) * 7; }
    ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, 7); ctx.stroke(); ctx.shadowBlur = 0;
    ctx.lineWidth = Math.max(1.5, r * 0.025);
    ctx.strokeStyle = 'rgba(255,255,255,0.85)';
    ctx.beginPath(); ctx.arc(p.x, p.y, r * 0.88, 0, 7); ctx.stroke();
    if (active && r > 26) { // chevrons point the way through
      ctx.fillStyle = '#ffd23f';
      for (const sgn of [-1, 1]) {
        ctx.beginPath();
        ctx.moveTo(p.x + sgn * r * 0.42, p.y - r * 0.2);
        ctx.lineTo(p.x + sgn * r * 0.62, p.y);
        ctx.lineTo(p.x + sgn * r * 0.42, p.y + r * 0.2);
        ctx.closePath(); ctx.fill();
      }
    }
  });
}

export function drawClouds(ctx, project, scenery, weather, pal, plane) {
  const sorted = [...scenery.clouds].sort((a, b) => dist2(b, plane) - dist2(a, plane));
  for (const cl of sorted) {
    const p = project(cl.x, cl.alt, cl.z);
    if (!p || p.fwd > 6800) continue;
    const r = clamp(cl.s * p.scale * 0.34, 5, 300);
    const alpha = weather.cloud * clamp(1.25 - p.fwd / 5200, 0.1, 0.58);
    const dark = pal === PALETTES.storm || pal === PALETTES.night;
    ctx.fillStyle = dark ? `rgba(52,60,72,${alpha})` : `rgba(255,255,255,${alpha})`;
    for (const [ox, oy, rr] of [[0, 0, 1], [-0.55, 0.14, 0.68], [0.55, 0.12, 0.74], [0.1, -0.3, 0.62]]) {
      ctx.beginPath(); ctx.ellipse(p.x + ox * r, p.y + oy * r * 0.5, r * rr, r * rr * 0.42, 0, 0, 7); ctx.fill();
    }
    if (!dark) {
      ctx.fillStyle = `rgba(190,205,225,${alpha * 0.55})`;
      ctx.beginPath(); ctx.ellipse(p.x, p.y + r * 0.2, r * 0.92, r * 0.3, 0, 0, 7); ctx.fill();
    }
  }
}

export function drawCargo(ctx, project, cargo) {
  if (!cargo) return;
  const p = project(cargo.x, cargo.alt, cargo.z);
  if (!p) return;
  const s = clamp(3.2 * p.scale, 2, 30);
  if (cargo.chute) {
    ctx.fillStyle = '#e2483d';
    ctx.beginPath(); ctx.arc(p.x, p.y - s * 1.5, s * 1.7, Math.PI, 0); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = 'rgba(40,40,40,0.7)'; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(p.x - s * 1.6, p.y - s * 1.5); ctx.lineTo(p.x, p.y);
    ctx.moveTo(p.x + s * 1.6, p.y - s * 1.5); ctx.lineTo(p.x, p.y); ctx.stroke();
  }
  ctx.fillStyle = '#a9743c'; ctx.fillRect(p.x - s / 2, p.y - s / 2, s, s);
  ctx.strokeStyle = '#6e4a24'; ctx.strokeRect(p.x - s / 2, p.y - s / 2, s, s);
  ctx.fillStyle = '#fff'; ctx.font = `bold ${Math.max(8, s * 0.7)}px system-ui`;
  ctx.textAlign = 'center'; ctx.fillText('+', p.x, p.y + s * 0.26);
}
