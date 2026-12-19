// Skybound Sorties — mission catalogue, aircraft constants and difficulty.
// Original game: every name, place and number here was invented for this entry.

export const PLANE = {
  stallSpeed: 24,        // m/s, below this the wing stops holding her up
  cruiseSpeed: 62,
  maxSpeed: 118,
  neverExceed: 132,      // overspeed starts bending things
  maxThrottleAccel: 13,
  dragBase: 0.0012,
  fuelCapacity: 100,
  fuelBurnCruise: 0.16,  // units per second at full throttle
  turnRateAtBank: 0.62,  // rad/s at full bank, scaled by speed
  maxBank: 1.15,
  maxPitch: 0.52,
};

export const DIFFICULTIES = {
  cadet:   { label: 'Cadet',   windScale: 0.45, damageScale: 0.5, fuelScale: 0.75, scoreScale: 0.8, assist: true },
  pilot:   { label: 'Pilot',   windScale: 1.0,  damageScale: 1.0, fuelScale: 1.0,  scoreScale: 1.0, assist: false },
  ace:     { label: 'Ace',     windScale: 1.45, damageScale: 1.5, fuelScale: 1.2,  scoreScale: 1.35, assist: false },
};

export const WEATHER = {
  clear:  { label: 'Clear',        wind: 2,  gust: 1,  rain: 0, fog: 5200, cloud: 0.25 },
  breeze: { label: 'Sea breeze',   wind: 7,  gust: 4,  rain: 0, fog: 4600, cloud: 0.45 },
  squall: { label: 'Squall',       wind: 13, gust: 11, rain: 1, fog: 2400, cloud: 0.95 },
  dusk:   { label: 'Dusk calm',    wind: 4,  gust: 3,  rain: 0, fog: 4200, cloud: 0.4 },
  night:  { label: 'Clear night',  wind: 3,  gust: 2,  rain: 0, fog: 3600, cloud: 0.2 },
};

// Each sortie is a chain of objectives. Kinds: ring, drop, lowpass, land, tour.
export const MISSIONS = [
  {
    id: 'first-rings', name: '1 · First Rings', kind: 'ring', weather: 'clear', time: 'day',
    brief: 'Thread eight training rings over Larkspur Bay, then bring her home.',
    detail: 'Rings reward a centred pass. Gear up, throttle smooth, eyes on the next ring.',
    start: { x: 0, z: -900, alt: 260, heading: 0, speed: 58 },
    objectives: 8, parTime: 210, reward: 800,
  },
  {
    id: 'cargo-drop', name: '2 · Cargo Drop', kind: 'drop', weather: 'breeze', time: 'day',
    brief: 'Carry medicine to the lighthouse keepers on Gull Rock. Drop it in the painted circle.',
    detail: 'Press SPACE to release. The crate keeps your speed and drifts with the wind — lead the target.',
    start: { x: 0, z: -900, alt: 300, heading: 0, speed: 60 },
    objectives: 1, parTime: 300, reward: 1200,
  },
  {
    id: 'canyon-run', name: '3 · Canyon Run', kind: 'ring', weather: 'dusk', time: 'dusk',
    brief: 'Nine gates low through Ember Canyon at dusk. The walls do not forgive.',
    detail: 'Stay below the gate line, watch the gusts off the ridges, and keep speed in hand.',
    start: { x: -2600, z: 2400, alt: 420, heading: 0.7, speed: 66 },
    objectives: 9, parTime: 260, reward: 1600,
  },
  {
    id: 'storm-rescue', name: '4 · Storm Rescue', kind: 'lowpass', weather: 'squall', time: 'storm',
    brief: 'A fishing boat is taking water south of the bay. Find her flare and make a low pass so she knows help is coming.',
    detail: 'Rain, gusts and poor visibility. Cross within 120 m of the boat below 140 m, then get home.',
    start: { x: 0, z: -900, alt: 340, heading: 3.14, speed: 62 },
    objectives: 1, parTime: 360, reward: 2000,
  },
  {
    id: 'night-landing', name: '5 · Night Landing', kind: 'land', weather: 'night', time: 'night',
    brief: 'Come home in the dark. Follow the runway lights and the glide needles to a gentle touchdown.',
    detail: 'Gear down (G), flaps (F), speed under 55 m/s, sink under 6 m/s. The needles centre on the glide path.',
    start: { x: 500, z: -4200, alt: 520, heading: 0.12, speed: 58 },
    objectives: 1, parTime: 300, reward: 2000,
  },
  {
    id: 'grand-tour', name: '6 · Grand Tour', kind: 'tour', weather: 'breeze', time: 'golden',
    brief: 'Twelve checkpoints around the whole archipelago on one tank. Fuel is the real opponent.',
    detail: 'Economy cruise near 55 m/s sips fuel; full throttle drinks it. Finish with a landing at Larkspur.',
    start: { x: 0, z: -900, alt: 320, heading: 0, speed: 58 },
    objectives: 12, parTime: 720, reward: 3200,
  },
  {
    id: 'free-flight', name: 'Free Flight', kind: 'free', weather: 'clear', time: 'day',
    brief: 'No orders, full tank, whole archipelago. Practice landings at either strip.',
    detail: 'Press ESC for the menu. Land anywhere on a runway to refuel and repair.',
    start: { x: 0, z: -900, alt: 300, heading: 0, speed: 58 },
    objectives: 0, parTime: 0, reward: 0,
  },
];

export const GRADE_BANDS = [
  { grade: 'S', min: 0.92 }, { grade: 'A', min: 0.78 }, { grade: 'B', min: 0.6 },
  { grade: 'C', min: 0.42 }, { grade: 'D', min: 0 },
];

export function gradeFor(ratio) {
  for (const band of GRADE_BANDS) if (ratio >= band.min) return band.grade;
  return 'D';
}

// Three airframes on the same flight model: pick with A on the mission board.
export const AIRCRAFT = [
  { id: 'lark', name: 'Lark', desc: 'Balanced trainer', paint: '#c93b31', trim: '#274b73',
    stallSpeed: 24, maxThrottleAccel: 13, dragBase: 0.0012, turnRateAtBank: 0.62, fuelBurnCruise: 0.16 },
  { id: 'kestrel', name: 'Kestrel', desc: 'Twitchy stunt biplane', paint: '#e07b24', trim: '#5a2d82',
    stallSpeed: 20, maxThrottleAccel: 12, dragBase: 0.0017, turnRateAtBank: 0.88, fuelBurnCruise: 0.14 },
  { id: 'albatross', name: 'Albatross', desc: 'Fast thirsty tourer', paint: '#1f7a8c', trim: '#173a5e',
    stallSpeed: 29, maxThrottleAccel: 16, dragBase: 0.00085, turnRateAtBank: 0.48, fuelBurnCruise: 0.23 },
];
