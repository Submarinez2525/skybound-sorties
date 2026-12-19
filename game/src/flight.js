// Arcade-but-honest flight model: lift, stall, banked turns, wind, fuel,
// damage and landing judgement. Pure state stepping, no rendering.

import { PLANE } from './config.js';
import { terrainHeight, runwayAt, headingDelta } from './world.js';

export function newAircraft(start, spec = PLANE) {
  return {
    x: start.x, z: start.z, alt: start.alt,
    heading: start.heading, pitch: 0, bank: 0,
    speed: start.speed, vspeed: 0, throttle: 0.62,
    fuel: PLANE.fuelCapacity, damage: 0,
    gear: false, flaps: false, onGround: false, stalled: false,
    propAngle: 0, gForce: 1, spec,
  };
}

// controls: { pitch:-1..1, roll:-1..1, yaw:-1..1, throttleDelta, brake }
export function stepFlight(p, controls, env, dt) {
  const events = [];
  if (p.onGround) return stepGround(p, controls, env, dt, events);

  // Attitude chases the stick; authority fades at low speed, bites at high.
  const authority = Math.min(1.25, Math.max(0.35, p.speed / 55));
  const targetBank = controls.roll * PLANE.maxBank;
  p.bank += (targetBank - p.bank) * Math.min(1, dt * 3.4 * authority);
  const targetPitch = controls.pitch * PLANE.maxPitch;
  p.pitch += (targetPitch - p.pitch) * Math.min(1, dt * 2.6 * authority);
  p.heading += Math.sin(p.bank) * (p.spec.turnRateAtBank ?? PLANE.turnRateAtBank) * authority * dt
             + controls.yaw * 0.22 * dt;

  // Throttle and energy: climbing trades speed, diving buys it back.
  p.throttle = clamp(p.throttle + controls.throttleDelta * dt * 0.55, 0, 1);
  const engine = p.fuel > 0 ? p.throttle * (p.spec.maxThrottleAccel ?? PLANE.maxThrottleAccel) : 0;
  const drag = (p.spec.dragBase ?? PLANE.dragBase) * p.speed * p.speed * (p.gear ? 1.32 : 1) * (p.flaps ? 1.28 : 1);
  const gravityAlongPath = -9.8 * Math.sin(p.pitch) * 0.82;
  p.speed = clamp(p.speed + (engine - drag + gravityAlongPath) * dt, 6, 150);

  // Lift: enough speed and the wing holds; too slow and she mushes down.
  const stall = (p.spec.stallSpeed ?? PLANE.stallSpeed) * (p.flaps ? 0.82 : 1) * (1 + Math.abs(p.bank) * 0.28);
  p.stalled = p.speed < stall;
  const liftFactor = clamp(p.speed / (stall * 1.55), 0, 1.12);
  const climb = Math.sin(p.pitch) * p.speed * liftFactor * 0.58;
  const sinkWhenStalled = p.stalled ? (stall - p.speed) * 0.55 + 3.5 : 0;
  const idleSink = p.throttle < 0.5 ? (0.5 - p.throttle) * 20 : 0; // power-off descent on approach
  let targetV = climb - sinkWhenStalled - (1 - liftFactor) * 4 - idleSink;
  const agl = p.alt - Math.max(terrainHeight(p.x, p.z), 0);
  if (env.assist && agl < 120) targetV = Math.max(targetV, -7);
  if (agl < 26 && p.pitch > -0.12 && !p.stalled) targetV = Math.max(targetV, -4.6); // ground-effect flare
  p.vspeed += (targetV - p.vspeed) * Math.min(1, dt * 2.2);
  p.gForce = 1 + Math.max(0, p.pitch) * p.speed / 42 + Math.abs(p.bank) * 0.7;

  // Wind: steady push plus a gusting cross component the pilot must correct.
  const gust = Math.sin(env.time * 0.9 + p.x * 0.001) * env.weather.gust
             + Math.sin(env.time * 2.7) * env.weather.gust * 0.4;
  const windX = Math.sin(env.windDir) * (env.weather.wind + gust) * env.windScale;
  const windZ = Math.cos(env.windDir) * (env.weather.wind + gust) * env.windScale;
  if (env.weather.gust > 6) { // turbulence shakes the airframe
    p.bank += Math.sin(env.time * 7.3) * 0.0035 * env.windScale;
    p.alt += Math.sin(env.time * 9.1) * 0.14 * env.windScale;
  }

  p.x += (Math.sin(p.heading) * p.speed + windX) * dt;
  p.z += (Math.cos(p.heading) * p.speed + windZ) * dt;
  p.alt += p.vspeed * dt;
  p.propAngle += dt * (6 + p.throttle * 46);

  // Fuel and overspeed damage.
  if (p.fuel > 0) p.fuel = Math.max(0, p.fuel - (p.spec.fuelBurnCruise ?? PLANE.fuelBurnCruise) * (0.25 + p.throttle) * env.fuelScale * dt);
  if (p.speed > PLANE.neverExceed) {
    p.damage = Math.min(100, p.damage + dt * 2.4 * env.damageScale);
    events.push('overspeed');
  }

  // Ground contact: a landing, a scrape, or the end of the sortie.
  const ground = Math.max(terrainHeight(p.x, p.z), 0);
  if (p.alt <= ground + 2.2) {
    const verdict = judgeTouchdown(p, ground);
    events.push(verdict.event);
    if (verdict.event === 'landed') {
      p.alt = ground + 2.2; p.onGround = true; p.vspeed = 0; p.pitch = 0; p.bank = 0;
      p.landingQuality = verdict.quality;
    } else if (verdict.event === 'scrape') {
      p.damage = Math.min(100, p.damage + verdict.damage * env.damageScale);
      p.alt = ground + 6; p.vspeed = Math.abs(p.vspeed) * 0.35; p.speed *= 0.82;
      if (p.damage >= 100) events.push('destroyed');
    } else {
      p.alt = ground + 2.2; p.onGround = true; p.crashed = true;
      events.push('destroyed');
    }
  }
  return events;
}

function stepGround(p, controls, env, dt, events) {
  p.throttle = clamp(p.throttle + controls.throttleDelta * dt * 0.55, 0, 1);
  const accel = (p.fuel > 0 ? p.throttle * 11 : 0) - p.speed * 0.06 - (controls.brake ? 9 : 0);
  p.speed = clamp(p.speed + accel * dt, 0, 90);
  p.heading += controls.yaw * 0.5 * dt * Math.min(1, p.speed / 18 + 0.25)
             + controls.roll * 0.28 * dt * Math.min(1, p.speed / 25);
  p.x += Math.sin(p.heading) * p.speed * dt;
  p.z += Math.cos(p.heading) * p.speed * dt;
  p.alt = Math.max(terrainHeight(p.x, p.z), 0) + 2.2;
  p.propAngle += dt * (6 + p.throttle * 46);
  if (p.fuel > 0) p.fuel = Math.max(0, p.fuel - PLANE.fuelBurnCruise * (0.1 + p.throttle * 0.6) * dt);
  const onStrip = runwayAt(p.x, p.z);
  if (!onStrip && p.speed > 16) { // rough ground shakes her apart slowly
    p.damage = Math.min(100, p.damage + dt * 3 * env.damageScale);
    events.push('rough-ground');
  }
  if (p.speed > (p.spec.stallSpeed ?? PLANE.stallSpeed) * 1.12 && controls.pitch > 0.25 && onStrip) {
    p.onGround = false; p.vspeed = 4; p.pitch = 0.18;
    events.push('takeoff');
  }
  if (p.speed < 1.5 && onStrip && p.throttle < 0.08) events.push('stopped-on-runway');
  return events;
}

export function judgeTouchdown(p, ground) {
  const strip = runwayAt(p.x, p.z);
  const water = ground <= 0.5;
  if (water) return { event: p.speed < 34 && p.vspeed > -3 ? 'scrape' : 'crash', damage: 55, quality: 0 };
  if (!strip) {
    if (p.gear && p.speed < 40 && p.vspeed > -4.5 && Math.abs(p.bank) < 0.25)
      return { event: 'scrape', damage: 18, quality: 0.2 };
    return { event: 'crash', damage: 100, quality: 0 };
  }
  const align = Math.min(Math.abs(headingDelta(p.heading, strip.runway.heading)),
                         Math.abs(headingDelta(p.heading, strip.runway.heading + Math.PI)));
  if (!p.gear) return { event: 'scrape', damage: 34, quality: 0.1 };
  if (p.vspeed < -11 || p.speed > 86 || align > 0.5 || Math.abs(p.bank) > 0.55)
    return { event: 'crash', damage: 100, quality: 0 };
  // Quality 0..1: gentle sink, centred, aligned, sensible speed.
  const sinkScore = clamp(1 - Math.abs(p.vspeed) / 8, 0, 1);
  const centreScore = clamp(1 - Math.abs(strip.across) / (strip.runway.width / 2), 0, 1);
  const alignScore = clamp(1 - align / 0.4, 0, 1);
  const speedScore = clamp(1 - Math.abs(p.speed - 42) / 34, 0, 1);
  const quality = sinkScore * 0.4 + centreScore * 0.25 + alignScore * 0.2 + speedScore * 0.15;
  if (p.vspeed < -7.5) return { event: 'scrape', damage: 16, quality: quality * 0.5 };
  return { event: 'landed', damage: 0, quality };
}

export function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }
export function lerp(a, b, t) { return a + (b - a) * t; }
