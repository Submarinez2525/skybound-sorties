// The archipelago: analytic island heightfield, two airstrips, landmarks,
// objective placement and deterministic weather. No assets, all mathematics.

export const WORLD_RADIUS = 7600;

const ISLANDS = [
  { x: 0, z: 600, r: 2100, h: 210, name: 'Larkspur' },
  { x: -2800, z: 2800, r: 1900, h: 520, name: 'Ember' },
  { x: 3000, z: 2400, r: 1500, h: 300, name: 'Tern' },
  { x: 2600, z: -3200, r: 1300, h: 170, name: 'Gull Rock' },
  { x: -3200, z: -2600, r: 1600, h: 360, name: 'Slate' },
  { x: -600, z: 5200, r: 1700, h: 430, name: 'Farthing' },
  { x: 5200, z: -400, r: 1100, h: 240, name: 'Wick' },
  { x: -5400, z: 600, r: 1200, h: 290, name: 'Hollow' },
];

export const RUNWAYS = [
  { name: 'Larkspur Field', x: 0, z: 0, heading: 0, length: 980, width: 46, elev: 14 },
  { name: 'Gull Rock Strip', x: 2600, z: -3200, heading: 0.5, length: 760, width: 38, elev: 22 },
];

export const LIGHTHOUSE = { x: 3180, z: -3560 };
export const BOAT = { x: -900, z: -4300 };
export const DROP_ZONE = { x: 2920, z: -2980, radius: 90 };

function ridgeNoise(x, z) {
  return Math.sin(x * 0.0016 + Math.sin(z * 0.0011) * 2.1) * 0.5
       + Math.sin(z * 0.0023 + Math.sin(x * 0.0009) * 1.7) * 0.32
       + Math.sin((x + z) * 0.0042) * 0.18;
}

export function terrainHeight(x, z) {
  let h = -26;
  for (const isl of ISLANDS) {
    const dx = x - isl.x, dz = z - isl.z;
    const d2 = (dx * dx + dz * dz) / (isl.r * isl.r);
    if (d2 > 4) continue;
    const fall = Math.exp(-d2 * 1.65);
    const rugged = 0.72 + 0.55 * Math.abs(ridgeNoise(x, z));
    h = Math.max(h, -18 + isl.h * fall * rugged);
  }
  // Flatten a shelf around each runway so approaches are fair.
  for (const rw of RUNWAYS) {
    const dx = x - rw.x, dz = z - rw.z;
    const along = dx * Math.sin(rw.heading) + dz * Math.cos(rw.heading);
    const across = dx * Math.cos(rw.heading) - dz * Math.sin(rw.heading);
    const da = Math.max(0, Math.abs(along) - rw.length * 0.62) / 520;
    const dc = Math.max(0, Math.abs(across) - rw.width * 1.6) / 420;
    const t = Math.min(1, Math.sqrt(da * da + dc * dc));
    const blend = t * t * (3 - 2 * t);
    h = rw.elev * (1 - blend) + h * blend;
  }
  return h;
}

export function isWater(x, z) { return terrainHeight(x, z) < 1.5; }

export function runwayAt(x, z) {
  for (const rw of RUNWAYS) {
    const dx = x - rw.x, dz = z - rw.z;
    const along = dx * Math.sin(rw.heading) + dz * Math.cos(rw.heading);
    const across = dx * Math.cos(rw.heading) - dz * Math.sin(rw.heading);
    if (Math.abs(along) <= rw.length / 2 && Math.abs(across) <= rw.width / 2) {
      return { runway: rw, along, across };
    }
  }
  return null;
}

export function headingDelta(a, b) {
  let d = (a - b) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return d;
}

export function compassDeg(heading) {
  const deg = Math.round(((heading * 180 / Math.PI) % 360 + 360) % 360);
  return deg === 0 ? 360 : deg;
}

// Deterministic pseudo-random from a seed, so screenshot scenes are stable.
export function seeded(seed) {
  let s = seed >>> 0 || 1;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
}

export function buildObjectives(mission) {
  const rng = seeded(1234 + mission.id.length * 77);
  const list = [];
  if (mission.id === 'first-rings') {
    for (let i = 0; i < 8; i++) {
      const a = i * 0.62;
      list.push({ kind: 'ring', x: Math.sin(a) * 1500, z: -200 + i * 620, alt: 250 + Math.sin(i * 1.3) * 90, r: 62 });
    }
  } else if (mission.id === 'canyon-run') {
    for (let i = 0; i < 9; i++) {
      list.push({ kind: 'ring', x: -2600 + Math.sin(i * 0.9) * 620 + i * 210, z: 2600 + i * 430, alt: 330 + Math.sin(i * 1.7) * 70, r: 54 });
    }
  } else if (mission.id === 'grand-tour') {
    const stops = [[0, 900], [2200, 1900], [3300, 2600], [4600, 600], [5200, -400], [3900, -2200],
      [2600, -3200], [900, -3900], [-900, -4300], [-3200, -2600], [-3900, -200], [-1600, 900]];
    for (const [x, z] of stops) list.push({ kind: 'ring', x, z, alt: Math.max(240, terrainHeight(x, z) + 190), r: 78 });
  } else if (mission.kind === 'drop') {
    list.push({ kind: 'drop', x: DROP_ZONE.x, z: DROP_ZONE.z, alt: terrainHeight(DROP_ZONE.x, DROP_ZONE.z), r: DROP_ZONE.radius });
  } else if (mission.kind === 'lowpass') {
    list.push({ kind: 'lowpass', x: BOAT.x, z: BOAT.z, alt: 60, r: 130 });
  } else if (mission.kind === 'land') {
    list.push({ kind: 'land', x: 0, z: 0, alt: RUNWAYS[0].elev, r: 200 });
  }
  for (const o of list) o.done = false;
  return list;
}

export function buildScenery() {
  const rng = seeded(98765);
  const trees = [], houses = [], clouds = [], balloons = [];
  for (let i = 0; i < 900; i++) {
    const x = (rng() - 0.5) * 13000, z = (rng() - 0.5) * 13000;
    const h = terrainHeight(x, z);
    if (h > 8 && h < 260 && !runwayAt(x, z)) trees.push({ x, z, h, s: 0.7 + rng() * 0.9 });
  }
  for (let i = 0; i < 130; i++) {
    const a = rng() * Math.PI * 2, d = 500 + rng() * 1500;
    const x = Math.cos(a) * d, z = 500 + Math.sin(a) * d;
    const h = terrainHeight(x, z);
    if (h > 6 && h < 130 && Math.abs(x) > 160) houses.push({ x, z, h, s: 0.8 + rng() * 0.8, hue: rng() });
  }
  for (let i = 0; i < 110; i++) {
    clouds.push({ x: (rng() - 0.5) * 15000, z: (rng() - 0.5) * 15000, alt: 620 + rng() * 520, s: 260 + rng() * 620 });
  }
  for (let i = 0; i < 5; i++) {
    balloons.push({ x: (rng() - 0.5) * 7000, z: (rng() - 0.5) * 7000, alt: 380 + rng() * 260, hue: rng(), phase: rng() * 9 });
  }
  return { trees, houses, clouds, balloons };
}
