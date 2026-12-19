// Skybound Sorties — game state, mission flow, input, menus and the main
// loop. A complete original flight game: six sorties plus free flight over
// an island archipelago, with weather, fuel, damage and judged landings.

import { MISSIONS, WEATHER, DIFFICULTIES, AIRCRAFT, gradeFor } from './config.js';
import { buildObjectives, buildScenery, terrainHeight, runwayAt, DROP_ZONE, BOAT } from './world.js';
import { newAircraft, stepFlight, clamp } from './flight.js';
import { PALETTES, makeCamera, drawSky, drawTerrain, drawRunways, drawScenery, drawRings, drawClouds, drawCargo } from './render-world.js';
import { drawAircraft, drawCockpit } from './render-plane.js';
import { drawHud, panel } from './hud.js';
import { SoundBank } from './audio-sfx.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const statusEl = document.getElementById('status');
const sound = new SoundBank();
const scenery = buildScenery();

let W = 0, H = 0, DPR = 1;
function resize() {
  DPR = Math.min(2, window.devicePixelRatio || 1);
  W = window.innerWidth; H = window.innerHeight;
  canvas.width = Math.round(W * DPR); canvas.height = Math.round(H * DPR);
}
window.addEventListener('resize', resize); resize();

const save = loadSave();
function loadSave() {
  try {
    const raw = localStorage.getItem('skybound-sorties');
    if (raw) return { difficulty: 'pilot', camera: 'chase', muted: false, best: {}, aircraft: 0, ...JSON.parse(raw) };
  } catch { /* private mode: play without saving */ }
  return { difficulty: 'pilot', camera: 'chase', muted: false, best: {}, aircraft: 0 };
}
function persist() {
  try { localStorage.setItem('skybound-sorties', JSON.stringify(save)); } catch { /* ignore */ }
}
sound.muted = save.muted;

const G = {
  screen: 'title', missionIndex: 0, mission: MISSIONS[0], objectives: [], objectiveIndex: 0,
  plane: newAircraft(MISSIONS[0].start, AIRCRAFT[0]), weather: WEATHER.clear, windDir: 0.8,
  camera: save.camera || 'chase', time: 0, elapsed: 0, score: 0, popups: [], toast: null,
  cargo: null, cargoDropped: false, finished: null, shake: 0, trail: [], project: null,
  groundAlt: 0, warnCooldown: 0, helpOpen: false, menuFocus: 0, shotMode: null,
  ghost: null, ghostRec: [], ghostTimer: 0, frameMs: 16,
  traffic: [
    { cx: 0, cz: 600, r: 1900, alt: 430, phase: 0.4, speed: 0.021, hue: '#e2483d' },
    { cx: 3000, cz: 2400, r: 1400, alt: 520, phase: 2.6, speed: -0.017, hue: '#2e7fd8' },
    { cx: -2800, cz: 2800, r: 1600, alt: 640, phase: 4.4, speed: 0.014, hue: '#37a05a' },
  ], nearMissCooldown: 0,
};
const keys = new Set();
const mouse = { x: 0, y: 0, down: false, steer: false };
const touch = { pitch: 0, roll: 0, throttle: 0 };

function announce(text) { if (statusEl) statusEl.textContent = text; }
function toast(text, seconds = 3.2) { G.toast = { text, life: seconds }; announce(text); }
function popup(text, colour = '#ffd23f') { G.popups.push({ text, colour, life: 1.6 }); }

function startMission(index) {
  G.missionIndex = index;
  G.mission = MISSIONS[index];
  G.objectives = buildObjectives(G.mission);
  G.objectiveIndex = 0;
  G.plane = newAircraft(G.mission.start, AIRCRAFT[save.aircraft] || AIRCRAFT[0]);
  G.weather = WEATHER[G.mission.weather];
  G.windDir = 0.6 + index * 0.7;
  G.elapsed = 0; G.score = 0; G.cargo = null; G.cargoDropped = false;
  G.finished = null; G.popups = []; G.trail = []; G.ghostRec = []; G.ghostTimer = 0;
  try { G.ghost = JSON.parse(localStorage.getItem('skybound-ghost-' + G.mission.id) || 'null'); } catch { G.ghost = null; }
  G.screen = 'briefing';
  sound.ensure(); sound.click();
  announce(`${G.mission.name}. ${G.mission.brief}`);
}

function launch() {
  G.screen = 'flying';
  toast(G.mission.objectives ? 'Objective marked in gold — good flying' : 'Free flight — ESC for menu');
}

function currentObjective() { return G.objectives[G.objectiveIndex] || null; }

function completeObjective(points, message) {
  const o = currentObjective();
  if (o) o.done = true;
  G.score += points;
  popup(`+${points}`, '#7dffb0');
  toast(message);
  G.objectiveIndex++;
  if (G.objectiveIndex >= G.objectives.length && G.mission.kind !== 'free') {
    if (G.mission.kind === 'ring' || G.mission.kind === 'tour' || G.mission.kind === 'drop' || G.mission.kind === 'lowpass') {
      // Sorties end with a landing home, unless the last objective was one.
      G.objectives.push({ kind: 'land', x: 0, z: 0, alt: 14, r: 220, done: false });
      toast('Objectives complete — bring her home to Larkspur Field');
    }
  }
}

function finishSortie(success, reason) {
  if (G.screen === 'debrief') return;
  const m = G.mission;
  let ratio = 0;
  if (success && m.reward > 0) {
    const timeRatio = m.parTime ? clamp(m.parTime / Math.max(30, G.elapsed), 0.35, 1.25) : 1;
    const fuelRatio = G.plane.fuel / 100;
    const hullRatio = 1 - G.plane.damage / 100;
    const landing = G.plane.landingQuality ?? 0.6;
    ratio = clamp((G.score / m.reward) * 0.55 + timeRatio * 0.18 + fuelRatio * 0.1 + hullRatio * 0.1 + landing * 0.12, 0, 1.05);
    G.score += Math.round(m.reward * 0.35 * ratio);
  }
  const grade = success ? gradeFor(Math.min(1, ratio)) : '—';
  G.finished = { success, reason, grade, ratio };
  G.screen = 'debrief';
  if (success) {
    sound.fanfare();
    const prev = save.best[m.id];
    if (!prev || G.score > prev.score) {
      save.best[m.id] = { score: G.score, grade }; persist();
      try { localStorage.setItem('skybound-ghost-' + m.id, JSON.stringify(G.ghostRec.slice(0, 3600))); } catch { /* full */ }
    }
  }
  announce(success ? `Sortie complete. Grade ${grade}. Score ${G.score}.` : `Sortie failed. ${reason}`);
}

function dropCargo() {
  if (G.cargo || G.cargoDropped || G.plane.onGround) return;
  const p = G.plane;
  G.cargo = {
    x: p.x, z: p.z, alt: p.alt - 4,
    vx: Math.sin(p.heading) * p.speed, vz: Math.cos(p.heading) * p.speed,
    vy: p.vspeed, chute: false, landed: false,
  };
  G.cargoDropped = true;
  sound.dropRelease();
  toast('Crate away');
}

function stepCargo(dt) {
  const c = G.cargo;
  if (!c || c.landed) return;
  if (!c.chute && c.vy < -9) c.chute = true;
  const drag = c.chute ? 0.55 : 0.06;
  c.vx += (Math.sin(G.windDir) * G.weather.wind - c.vx) * drag * dt;
  c.vz += (Math.cos(G.windDir) * G.weather.wind - c.vz) * drag * dt;
  c.vy = Math.max(c.chute ? -11.5 : -46, c.vy - 9.8 * dt * (c.chute ? 0.5 : 1));
  c.x += c.vx * dt; c.z += c.vz * dt; c.alt += c.vy * dt;
  const ground = Math.max(terrainHeight(c.x, c.z), 0);
  if (c.alt <= ground + 1) {
    c.alt = ground + 1; c.landed = true;
    const dist = Math.hypot(c.x - DROP_ZONE.x, c.z - DROP_ZONE.z);
    if (dist <= DROP_ZONE.radius) {
      const points = Math.round(500 + (1 - dist / DROP_ZONE.radius) * 700);
      sound.cargoHit(true);
      completeObjective(points, dist < 30 ? 'Bullseye! The keepers send their thanks' : 'Delivered inside the circle');
    } else if (dist <= DROP_ZONE.radius * 2.1) {
      sound.cargoHit(false);
      completeObjective(260, 'Close — the keepers will walk for it');
    } else {
      sound.cargoHit(false);
      finishSortie(false, 'The crate missed the island drop zone entirely.');
    }
  }
}

function readControls() {
  const c = { pitch: 0, roll: 0, yaw: 0, throttleDelta: 0, brake: false };
  if (keys.has('arrowup')) c.pitch += 1; // up arrow climbs, casual-friendly
  if (keys.has('arrowdown')) c.pitch -= 1;
  if (keys.has('arrowleft') || keys.has('a')) c.roll -= 1;
  if (keys.has('arrowright') || keys.has('d')) c.roll += 1;
  if (keys.has('q')) c.yaw -= 1;
  if (keys.has('e')) c.yaw += 1;
  if (keys.has('shift')) c.throttleDelta += 1;
  if (keys.has('control')) c.throttleDelta -= 1;
  if (keys.has('b')) c.brake = true;
  // W/S are throttle when the mouse is not steering; arrows always pitch.
  if (!mouse.steer) {
    if (keys.has('w')) c.throttleDelta += 1;
    if (keys.has('s')) c.throttleDelta -= 1;
  }
  if (mouse.steer && mouse.down) {
    c.roll += clamp(mouse.x * 1.6, -1, 1);
    c.pitch += clamp(-mouse.y * 1.6, -1, 1);
  }
  c.pitch += touch.pitch; c.roll += touch.roll; c.throttleDelta += touch.throttle;
  const pad = navigator.getGamepads?.().find(Boolean);
  if (pad) {
    const dead = (v) => Math.abs(v) < 0.14 ? 0 : v;
    c.roll += dead(pad.axes[0] || 0);
    c.pitch += dead(-(pad.axes[1] || 0));
    c.yaw += dead(pad.axes[2] || 0);
    if (pad.buttons[7]?.pressed) c.throttleDelta += 1;
    if (pad.buttons[6]?.pressed) c.throttleDelta -= 1;
    if (pad.buttons[0]?.pressed && !G.padGear) { G.plane.gear = !G.plane.gear; sound.gearClunk(); }
    G.padGear = !!pad.buttons[0]?.pressed;
  }
  c.pitch = clamp(c.pitch, -1, 1); c.roll = clamp(c.roll, -1, 1);
  return c;
}

function update(dt) {
  G.time += dt;
  for (const pop of G.popups) pop.life -= dt;
  G.popups = G.popups.filter((p) => p.life > 0);
  if (G.toast) G.toast.life -= dt;
  if (G.screen !== 'flying') { sound.update(G.plane, G.weather, false); return; }

  G.elapsed += dt;
  G.ghostTimer += dt;
  if (G.ghostTimer > 0.25) { G.ghostTimer = 0; G.ghostRec.push([Math.round(G.plane.x), Math.round(G.plane.z), Math.round(G.plane.alt)]); }
  const distHome = Math.hypot(G.plane.x, G.plane.z);
  if (distHome > 8200 && G.time > G.warnCooldown) { toast('Edge of the chart — turn back toward the archipelago'); G.warnCooldown = G.time + 6; }
  const diff = DIFFICULTIES[save.difficulty];
  const env = {
    weather: G.weather, windDir: G.windDir, time: G.time,
    windScale: diff.windScale, fuelScale: diff.fuelScale, damageScale: diff.damageScale, assist: diff.assist,
  };
  const controls = readControls();
  G.controls = controls;
  const events = stepFlight(G.plane, controls, env, dt);
  G.groundAlt = Math.max(terrainHeight(G.plane.x, G.plane.z), 0);
  G.shake = G.plane.stalled ? 0.5 : G.weather.gust > 8 ? 0.28 : G.plane.speed > 120 ? 0.35 : 0;
  stepCargo(dt);
  checkTraffic();
  checkObjectives();
  handleEvents(events);
  // Exhaust trail puffs in screen space behind the aircraft.
  if (G.camera === 'chase' && G.plane.throttle > 0.25 && Math.random() < 0.65) {
    G.trail.push({ x: W / 2 + (Math.random() - 0.5) * 26, y: H * 0.56 + 34, r: 4, a: 0.16 });
  }
  for (const puff of G.trail) { puff.y += dt * 66; puff.r += dt * 26; puff.a -= dt * 0.22; }
  G.trail = G.trail.filter((p) => p.a > 0).slice(-42);
  if (G.plane.stalled && G.time > G.warnCooldown) { sound.warning(); G.warnCooldown = G.time + 0.85; }
  sound.update(G.plane, G.weather, true);
}

function handleEvents(events) {
  for (const ev of events) {
    if (ev === 'landed') {
      const q = G.plane.landingQuality ?? 0.5;
      sound.touchdown(q);
      const label = q > 0.88 ? 'Silk-smooth landing' : q > 0.7 ? 'Fine landing' : q > 0.5 ? 'Firm arrival' : 'Heavy touchdown';
      toast(`${label} — brake with B, stop on the strip`);
      G.score += Math.round(q * 320);
      popup(`LANDING +${Math.round(q * 320)}`, '#8fd0ff');
    } else if (ev === 'scrape') {
      sound.crash(); G.shake = 1.4;
      toast('That scraped something expensive — hull damaged');
    } else if (ev === 'destroyed') {
      sound.crash();
      finishSortie(false, G.plane.alt <= 3 && terrainHeight(G.plane.x, G.plane.z) < 1.5
        ? 'She went into the sea. The archipelago keeps her.' : 'The aircraft was wrecked on impact.');
    } else if (ev === 'takeoff') {
      toast('Airborne');
    } else if (ev === 'stopped-on-runway') {
      const strip = runwayAt(G.plane.x, G.plane.z);
      const objective = currentObjective();
      if (objective?.kind === 'land' && strip?.runway.name === 'Larkspur Field') {
        completeObjective(420, 'Home and stopped');
        finishSortie(true, 'Sortie complete.');
      } else if (G.mission.kind === 'free') {
        G.plane.fuel = 100; G.plane.damage = Math.max(0, G.plane.damage - 60);
        toast(`Refuelled and patched at ${strip.runway.name}`);
      } else {
        G.plane.fuel = 100;
        toast(`Refuelled at ${strip.runway.name} — throttle up to depart`);
      }
    }
  }
}

function checkObjectives() {
  const o = currentObjective();
  if (!o || G.plane.onGround) return;
  const p = G.plane;
  const dist = Math.hypot(o.x - p.x, o.z - p.z);
  if (o.kind === 'ring') {
    const through = dist < o.r * 0.92 && Math.abs(p.alt - o.alt) < o.r * 0.92;
    if (through) {
      const centre = 1 - Math.hypot(dist, p.alt - o.alt) / (o.r * 1.3);
      const points = Math.round(150 + clamp(centre, 0, 1) * 220);
      sound.ringChime(centre > 0.72);
      completeObjective(points, centre > 0.72 ? 'Dead centre through the ring' : 'Through the ring');
    }
  } else if (o.kind === 'lowpass') {
    if (dist < o.r && p.alt < 145) {
      sound.ringChime(true);
      completeObjective(900, 'The boat crew saw you — flare answered, help is coming');
    } else if (dist < o.r * 2.2 && p.alt >= 145 && G.time > G.warnCooldown) {
      toast('Too high — they cannot see you. Below 140 m');
      G.warnCooldown = G.time + 4;
    }
  }
}

function trafficPos(t) {
  const a = t.phase + G.time * t.speed;
  return { x: t.cx + Math.cos(a) * t.r, z: t.cz + Math.sin(a) * t.r, alt: t.alt + Math.sin(G.time * 0.5 + t.phase) * 18,
           heading: a + (t.speed > 0 ? Math.PI / 2 : -Math.PI / 2) };
}
function drawTraffic(project) {
  for (const t of G.traffic) {
    const pos = trafficPos(t);
    const p = project(pos.x, pos.alt, pos.z);
    if (!p || p.fwd > 6500) continue;
    const s = clamp(16 * p.scale, 2, 54);
    ctx.save(); ctx.translate(p.x, p.y);
    ctx.fillStyle = t.hue;
    ctx.beginPath(); ctx.moveTo(0, -s * 0.4); ctx.lineTo(s, s * 0.34); ctx.lineTo(s * 0.24, s * 0.2);
    ctx.lineTo(0, s * 0.62); ctx.lineTo(-s * 0.24, s * 0.2); ctx.lineTo(-s, s * 0.34);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.beginPath(); ctx.arc(0, 0, Math.max(1.4, s * 0.14), 0, 7); ctx.fill();
    ctx.restore();
    if (Math.sin(G.time * 6 + t.phase) > 0.85) {
      ctx.fillStyle = '#fff'; ctx.shadowColor = '#fff'; ctx.shadowBlur = 10;
      ctx.beginPath(); ctx.arc(p.x, p.y, 2.6, 0, 7); ctx.fill(); ctx.shadowBlur = 0;
    }
  }
}
function drawGhost(project) {
  if (!G.ghost?.length || G.screen !== 'flying') return;
  const idx = Math.min(G.ghost.length - 1, Math.floor(G.elapsed / 0.25));
  const [gx, gz, galt] = G.ghost[idx];
  const p = project(gx, galt, gz);
  if (!p || p.fwd > 5000) return;
  const s = clamp(15 * p.scale, 2, 46);
  ctx.save(); ctx.translate(p.x, p.y); ctx.globalAlpha = 0.45;
  ctx.strokeStyle = '#bfe6ff'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(0, -s * 0.4); ctx.lineTo(s, s * 0.34); ctx.lineTo(0, s * 0.6); ctx.lineTo(-s, s * 0.34);
  ctx.closePath(); ctx.stroke(); ctx.restore(); ctx.globalAlpha = 1;
  ctx.fillStyle = 'rgba(191,230,255,0.85)'; ctx.font = '700 11px system-ui'; ctx.textAlign = 'center';
  ctx.fillText('GHOST', p.x, p.y - s - 4);
}
function checkTraffic() {
  if (G.time < G.nearMissCooldown || G.plane.onGround) return;
  for (const t of G.traffic) {
    const pos = trafficPos(t);
    const d = Math.hypot(pos.x - G.plane.x, pos.z - G.plane.z, pos.alt - G.plane.alt);
    if (d < 130) {
      G.nearMissCooldown = G.time + 20;
      if (d < 42) { G.plane.damage = Math.min(100, G.plane.damage + 22); toast('Mid-air scrape with traffic — hull damaged'); sound.crash(); }
      else { G.score += 180; popup('NEAR MISS +180', '#ffb37a'); toast('Traffic! That was close — near-miss bonus'); }
      return;
    }
  }
}

// ---------- rendering ----------
function palette() {
  if (G.mission.time === 'night') return PALETTES.night;
  if (G.mission.time === 'dusk') return PALETTES.dusk;
  if (G.mission.time === 'golden') return PALETTES.golden;
  if (G.mission.time === 'storm') return PALETTES.storm;
  return PALETTES.day;
}

function render() {
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  const pal = palette();
  const cam = makeCamera(G.plane, G.screen === 'title' ? 'tower' : G.camera, G.time, G.screen === 'flying' ? G.shake : 0);
  drawSky(ctx, W, H, pal, cam, G.time, G.weather);
  const project = drawTerrain(ctx, W, H, cam, pal, G.weather.fog, G.frameMs > 26 ? 20 : 30);
  G.project = project;
  drawRunways(ctx, project, pal, G.time);
  drawScenery(ctx, project, scenery, pal, G.time, G.plane);
  drawCargo(ctx, project, G.cargo);
  drawTraffic(project);
  drawGhost(project);
  if (G.screen !== 'title') drawRings(ctx, project, G.objectives, G.objectiveIndex, G.time);
  drawClouds(ctx, project, scenery, G.weather, pal, G.plane);
  if (G.camera === 'cockpit' && G.screen !== 'title') {
    drawCockpit(ctx, W, H, G.plane, G.controls || { pitch: 0, roll: 0 }, G.time);
  } else {
    drawAircraft(ctx, W, H, G.plane, G.time, G.trail);
  }
  if (G.screen === 'flying' || G.screen === 'paused') {
    drawHud(ctx, W, H, {
      plane: G.plane, mission: G.mission, objective: currentObjective(),
      objectives: G.objectives, objectiveIndex: G.objectiveIndex,
      score: G.score, elapsed: G.elapsed, popups: G.popups, toast: G.toast,
      camera: G.camera, groundAlt: G.groundAlt, time: G.time,
      project, cargoDropped: G.cargoDropped,
    });
  }
  if (G.screen === 'title') drawTitle();
  if (G.screen === 'briefing') drawBriefing();
  if (G.screen === 'paused') drawPaused();
  if (G.screen === 'debrief') drawDebrief();
  if (G.helpOpen) drawHelp();
  drawTouchControls();
}

function dim(alpha = 0.45) { ctx.fillStyle = `rgba(6,10,18,${alpha})`; ctx.fillRect(0, 0, W, H); }

function drawTitle() {
  dim(0.34);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffd23f'; ctx.font = '900 64px Georgia, serif';
  ctx.shadowColor = 'rgba(0,0,0,0.55)'; ctx.shadowBlur = 18;
  ctx.fillText('SKYBOUND SORTIES', W / 2, 92);
  ctx.shadowBlur = 0;
  ctx.fillStyle = '#eaf3fc'; ctx.font = '600 19px system-ui';
  ctx.fillText('Six sorties over the Larkspur archipelago — rings, cargo, canyon, storm, night, and one long tour home.', W / 2, 126);
  const cardW = Math.min(340, W * 0.3), cardH = 118, gap = 16;
  const cols = W > 980 ? 3 : 2;
  const rows = Math.ceil(MISSIONS.length / cols);
  const startX = (W - (cols * cardW + (cols - 1) * gap)) / 2;
  const startY = 156;
  G.missionCards = [];
  MISSIONS.forEach((m, i) => {
    const cx = startX + (i % cols) * (cardW + gap);
    const cy = startY + Math.floor(i / cols) * (cardH + gap);
    G.missionCards.push({ x: cx, y: cy, w: cardW, h: cardH, index: i });
    const hover = G.menuFocus === i;
    panel(ctx, cx, cy, cardW, cardH, 16);
    if (hover) { ctx.strokeStyle = '#ffd23f'; ctx.lineWidth = 2.6; ctx.beginPath(); ctx.roundRect(cx, cy, cardW, cardH, 16); ctx.stroke(); }
    ctx.textAlign = 'left';
    ctx.fillStyle = '#ffd23f'; ctx.font = '800 19px system-ui';
    ctx.fillText(m.name, cx + 18, cy + 32);
    ctx.fillStyle = '#eaf3fc'; ctx.font = '500 14.5px system-ui';
    wrap(ctx, m.brief, cx + 18, cy + 56, cardW - 34, 19, 2);
    const best = save.best[m.id];
    ctx.fillStyle = best ? '#7dffb0' : '#9fb8d0'; ctx.font = '700 13px system-ui';
    ctx.fillText(best ? `Best ${best.score.toLocaleString('en-US')} · grade ${best.grade}` : m.reward ? `Reward ${m.reward} · click to fly` : 'Click to fly', cx + 18, cy + cardH - 14);
  });
  const footY = startY + rows * (cardH + gap) + 26;
  ctx.textAlign = 'center'; ctx.fillStyle = '#eaf3fc'; ctx.font = '600 15px system-ui';
  ctx.fillText(`Aircraft: ${(AIRCRAFT[save.aircraft] || AIRCRAFT[0]).name} — ${(AIRCRAFT[save.aircraft] || AIRCRAFT[0]).desc} (A)   ·   Difficulty: ${DIFFICULTIES[save.difficulty].label} (TAB)   ·   Camera: ${G.camera} (C)   ·   Sound: ${sound.muted ? 'off' : 'on'} (M)   ·   Help (H)`, W / 2, footY);
  ctx.fillStyle = '#9fb8d0'; ctx.font = '500 14px system-ui';
  ctx.fillText('Arrows / A D steer · W S throttle · G gear · F flaps · SPACE drop cargo · P pause', W / 2, footY + 26);
}

function wrap(ctx2, text, x, y, maxW, lineH, maxLines) {
  const words = text.split(' '); let line = '', lines = 0;
  for (const word of words) {
    if (ctx2.measureText(line + word).width > maxW && line) {
      ctx2.fillText(line.trim(), x, y + lines * lineH); lines++;
      if (lines >= maxLines) return;
      line = '';
    }
    line += word + ' ';
  }
  if (line.trim() && lines < maxLines) ctx2.fillText(line.trim(), x, y + lines * lineH);
}

function drawBriefing() {
  dim(0.42);
  const bw = Math.min(680, W * 0.86), bh = 360, x = (W - bw) / 2, y = (H - bh) / 2;
  panel(ctx, x, y, bw, bh, 20);
  ctx.textAlign = 'left';
  ctx.fillStyle = '#ffd23f'; ctx.font = '900 34px Georgia, serif';
  ctx.fillText(G.mission.name, x + 36, y + 58);
  ctx.fillStyle = '#eaf3fc'; ctx.font = '600 19px system-ui';
  wrap(ctx, G.mission.brief, x + 36, y + 98, bw - 72, 27, 3);
  ctx.fillStyle = '#b9cee4'; ctx.font = '500 16.5px system-ui';
  wrap(ctx, G.mission.detail, x + 36, y + 176, bw - 72, 24, 3);
  ctx.font = '700 15px system-ui'; ctx.fillStyle = '#9fb8d0';
  ctx.fillText(`Weather: ${G.weather.label} · wind ${G.weather.wind} m/s   Difficulty: ${DIFFICULTIES[save.difficulty].label}`, x + 36, y + 258);
  ctx.fillStyle = '#37e08b'; ctx.font = '800 21px system-ui'; ctx.textAlign = 'center';
  ctx.fillText('Press ENTER or click to take off', W / 2, y + bh - 42);
  ctx.fillStyle = '#9fb8d0'; ctx.font = '600 14px system-ui';
  ctx.fillText('ESC returns to the mission board', W / 2, y + bh - 16);
}

function drawPaused() {
  dim(0.5);
  ctx.textAlign = 'center'; ctx.fillStyle = '#eaf3fc';
  ctx.font = '900 44px Georgia, serif'; ctx.fillText('PAUSED', W / 2, H * 0.4);
  ctx.font = '600 18px system-ui';
  ctx.fillText('P or ESC resume · R restart sortie · Q mission board · H help', W / 2, H * 0.4 + 44);
}

function drawDebrief() {
  dim(0.52);
  const f = G.finished;
  const bw = Math.min(620, W * 0.88), bh = 400, x = (W - bw) / 2, y = (H - bh) / 2;
  panel(ctx, x, y, bw, bh, 20);
  ctx.textAlign = 'center';
  ctx.fillStyle = f.success ? '#7dffb0' : '#ff8a7a';
  ctx.font = '900 40px Georgia, serif';
  ctx.fillText(f.success ? 'SORTIE COMPLETE' : 'SORTIE LOST', W / 2, y + 62);
  if (f.success) {
    ctx.fillStyle = '#ffd23f'; ctx.font = '900 92px Georgia, serif';
    ctx.fillText(f.grade, W / 2, y + 168);
  }
  ctx.fillStyle = '#eaf3fc'; ctx.font = '600 18px system-ui';
  wrap(ctx, f.reason, x + 50, y + (f.success ? 206 : 120), bw - 100, 25, 3);
  ctx.font = '700 17px system-ui'; ctx.fillStyle = '#b9cee4';
  const mm = Math.floor(G.elapsed / 60), ss = Math.floor(G.elapsed % 60);
  ctx.fillText(`Score ${G.score.toLocaleString('en-US')} · Time ${mm}:${String(ss).padStart(2, '0')} · Fuel ${Math.round(G.plane.fuel)} · Hull ${Math.round(100 - G.plane.damage)}%`, W / 2, y + bh - 96);
  ctx.fillStyle = '#37e08b'; ctx.font = '800 19px system-ui';
  ctx.fillText('ENTER fly again · ESC mission board', W / 2, y + bh - 48);
}

function drawHelp() {
  dim(0.62);
  const bw = Math.min(720, W * 0.9), bh = Math.min(560, H * 0.88), x = (W - bw) / 2, y = (H - bh) / 2;
  panel(ctx, x, y, bw, bh, 20);
  ctx.textAlign = 'left'; ctx.fillStyle = '#ffd23f'; ctx.font = '900 30px Georgia, serif';
  ctx.fillText('Flying the Lark', x + 34, y + 52);
  const lines = [
    ['↑ ↓ or mouse drag', 'Pitch — up climbs and slows, down dives and speeds'],
    ['← → or A D', 'Bank — the turn follows the bank; steep bank raises stall speed'],
    ['W / S or SHIFT / CTRL', 'Throttle up / down. Watch fuel: full power drinks it'],
    ['Q / E', 'Rudder — fine heading corrections, steering on the ground'],
    ['G / F', 'Landing gear / flaps. Flaps lower stall speed, add drag'],
    ['B', 'Wheel brake on the ground'],
    ['SPACE', 'Release the cargo crate (Cargo Drop)'],
    ['C', 'Camera: chase → cockpit → tower orbit'],
    ['P / ESC', 'Pause · R restart · M mute · H this help'],
    ['', ''],
    ['Landing', 'Gear down, under 55 m/s, sink under 6 m/s, aligned with the strip.'],
    ['Stall', 'Too slow and she mushes down: nose down first, then power.'],
    ['Fuel', 'Stop on any runway with throttle idle to refuel.'],
  ];
  ctx.font = '600 16px system-ui';
  lines.forEach(([key, text], i) => {
    const ly = y + 96 + i * 33;
    if (ly > y + bh - 30) return;
    ctx.fillStyle = '#ffd23f'; ctx.fillText(key, x + 34, ly);
    ctx.fillStyle = '#eaf3fc'; ctx.fillText(text, x + 230, ly);
  });
}

function drawTouchControls() {
  if (!('ontouchstart' in window) || G.screen !== 'flying') return;
  const btn = (x, y, r, label) => {
    ctx.fillStyle = 'rgba(10,16,26,0.5)'; ctx.strokeStyle = EDGE_COLOUR; ctx.lineWidth = 1.4;
    ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#eaf3fc'; ctx.font = '800 17px system-ui'; ctx.textAlign = 'center';
    ctx.fillText(label, x, y + 6);
  };
  btn(70, H - 230, 34, '◀'); btn(160, H - 230, 34, '▶');
  btn(115, H - 320, 34, '▲'); btn(115, H - 140, 34, '▼');
  btn(W - 70, H - 320, 34, '＋'); btn(W - 70, H - 230, 34, '－');
}
const EDGE_COLOUR = 'rgba(150,200,240,0.45)';

// ---------- input ----------
window.addEventListener('keydown', (e) => {
  const key = e.key.toLowerCase();
  if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(key)) e.preventDefault();
  keys.add(key);
  sound.ensure();
  if (key === 'h') { G.helpOpen = !G.helpOpen; return; }
  if (key === 'm') { sound.muted = !sound.muted; save.muted = sound.muted; persist(); toast(sound.muted ? 'Sound off' : 'Sound on'); return; }
  if (G.screen === 'title') {
    if (key === 'tab') {
      e.preventDefault();
      const order = ['cadet', 'pilot', 'ace'];
      save.difficulty = order[(order.indexOf(save.difficulty) + 1) % 3]; persist(); sound.click();
    }
    if (key === 'arrowdown' || key === 'arrowright') G.menuFocus = Math.min(MISSIONS.length - 1, G.menuFocus + 1);
    if (key === 'arrowup' || key === 'arrowleft') G.menuFocus = Math.max(0, G.menuFocus - 1);
    if (key === 'enter') startMission(G.menuFocus);
    if (key === 'c') cycleCamera();
    if (key === 'a') { save.aircraft = ((save.aircraft || 0) + 1) % AIRCRAFT.length; persist(); G.plane.spec = AIRCRAFT[save.aircraft]; sound.click(); }
    return;
  }
  if (G.screen === 'briefing') {
    if (key === 'enter' || key === ' ') launch();
    if (key === 'escape') G.screen = 'title';
    return;
  }
  if (G.screen === 'debrief') {
    if (key === 'enter') startMission(G.missionIndex);
    if (key === 'escape') G.screen = 'title';
    return;
  }
  if (key === 'p' || key === 'escape') {
    G.screen = G.screen === 'paused' ? 'flying' : 'paused';
    return;
  }
  if (G.screen === 'paused') {
    if (key === 'r') startMission(G.missionIndex);
    if (key === 'q') G.screen = 'title';
    return;
  }
  if (key === 'c') cycleCamera();
  if (key === 'g') { G.plane.gear = !G.plane.gear; sound.gearClunk(); toast(G.plane.gear ? 'Gear down' : 'Gear up'); }
  if (key === 'f') { G.plane.flaps = !G.plane.flaps; sound.click(); toast(G.plane.flaps ? 'Flaps down' : 'Flaps up'); }
  if (key === ' ') dropCargo();
  if (key === 'r') startMission(G.missionIndex);
});
window.addEventListener('keyup', (e) => keys.delete(e.key.toLowerCase()));
window.addEventListener('blur', () => { keys.clear(); if (G.screen === 'flying') G.screen = 'paused'; });

function cycleCamera() {
  const order = ['chase', 'cockpit', 'tower'];
  G.camera = order[(order.indexOf(G.camera) + 1) % 3];
  save.camera = G.camera; persist();
  toast(`Camera: ${G.camera}`);
}

canvas.addEventListener('pointermove', (e) => {
  mouse.x = (e.clientX / W) * 2 - 1;
  mouse.y = (e.clientY / H) * 2 - 1;
  if (G.screen === 'title' && G.missionCards) {
    const card = G.missionCards.find((c) => e.clientX >= c.x && e.clientX <= c.x + c.w && e.clientY >= c.y && e.clientY <= c.y + c.h);
    if (card) G.menuFocus = card.index;
  }
  if (e.pointerType === 'touch' && G.screen === 'flying') {
    touch.roll = clamp(mouse.x * 1.4, -1, 1);
    touch.pitch = clamp(-mouse.y * 1.4, -1, 1);
  }
});
canvas.addEventListener('pointerdown', (e) => {
  sound.ensure();
  mouse.down = true; mouse.steer = true;
  if (G.screen === 'title' && G.missionCards) {
    const card = G.missionCards.find((c) => e.clientX >= c.x && e.clientX <= c.x + c.w && e.clientY >= c.y && e.clientY <= c.y + c.h);
    if (card) startMission(card.index);
  } else if (G.screen === 'briefing') launch();
  else if (G.screen === 'debrief') { /* buttons are keys; ignore stray clicks */ }
});
window.addEventListener('pointerup', () => { mouse.down = false; touch.pitch = 0; touch.roll = 0; });

// ---------- screenshot scenes (deterministic, for the dossier) ----------
function applyShot(name) {
  G.shotMode = name;
  const scenes = {
    cover: () => { startMission(0); launch(); place(-215, -635, 264, 0.46, 62); G.plane.bank = 0.26; G.score = 740; G.elapsed = 84; },
    cockpit: () => { startMission(4); launch(); G.camera = 'cockpit'; place(24, -2050, 238, 0.01, 50); G.plane.gear = true; G.plane.flaps = true; G.plane.throttle = 0.34; G.score = 410; G.elapsed = 132; },
    storm: () => { startMission(3); launch(); place(-840, -3680, 168, 3.05, 64); G.plane.bank = -0.24; G.score = 260; G.elapsed = 148; },
    canyon: () => { startMission(2); launch(); place(-2790, 2060, 356, 0.34, 70); G.plane.bank = 0.34; G.score = 980; G.elapsed = 96; },
    title: () => { G.screen = 'title'; place(0, -1400, 320, 0.1, 60); },
  };
  (scenes[name] || scenes.cover)();
  G.time = 12.4; G.toast = null;
  function place(x, z, alt, heading, speed) {
    Object.assign(G.plane, { x, z, alt, heading, speed, pitch: 0.04 });
  }
}
const shotParam = new URLSearchParams(location.search).get('shot');
if (shotParam) applyShot(shotParam);
else { G.plane = newAircraft({ x: 0, z: -1500, alt: 320, heading: 0.08, speed: 60 }); G.plane.bank = 0.3; }

// Test hook: lets the headless playthrough drive and inspect the game.
window.__skybound = { G, startMission, launch, dropCargo, MISSIONS };

let last = performance.now();
function frame(now) {
  const rawDt = (now - last) / 1000;
  G.frameMs = G.frameMs * 0.92 + Math.min(80, rawDt * 1000) * 0.08;
  const dt = Math.min(0.05, rawDt);
  last = now;
  if (!G.shotMode) {
    // Fixed substeps keep the flight model stable at any refresh rate.
    const steps = Math.max(1, Math.round(dt / (1 / 120)));
    for (let i = 0; i < steps; i++) update(dt / steps);
  } else {
    G.time += dt * 0.25; // gentle life in screenshot scenes
  }
  render();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
