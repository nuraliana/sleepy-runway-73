// Coral Archipelago Run — shared tuning and world layout.
// One source of truth for physics, scoring and the island chain so the
// flight model, the world builder and the missions can never disagree.

export const WORLD_SEED = 7;

export const SEA_LEVEL = 0;
export const WORLD_RADIUS = 2600;

// Flight model (arcade, knots shown on the HUD, metres inside).
export const FLIGHT = {
  maxSpeed: 96, // m/s at full throttle, level flight
  waterMaxSpeed: 58, // m/s planing on the lagoon before lift-off
  takeoffSpeed: 50, // m/s; pull up past this and the floats leave the water
  stallSpeed: 46, // m/s in the air; below this the wing stops flying
  cruiseClimb: 14, // m/s of climb at full power and best pitch
  maxPitchDeg: 28,
  maxRollDeg: 62,
  turnRate: 0.55, // rad/s at full bank and cruise speed
  gravity: 9.8,
  throttleRate: 0.55, // per second
  fuelCapacity: 100,
  fuelBurn: 0.55, // per second at full throttle
  fuelBurnIdle: 0.08,
  damagePerHit: 34,
};

// Scoring.
export const SCORE = {
  ring: 150,
  ringPerfect: 50, // dead-centre pass bonus
  buoy: 40,
  landing: 400,
  legTimeBonus: 300, // scaled by time left on the leg clock
  crash: -250,
};

// The island chain, hand-placed so every leg reads on the minimap and in
// the chase view. x east, z south; y is the island's peak height.
export const ISLANDS = [
  { name: 'Coral Bay', x: 0, z: 0, radius: 230, peak: 20, lagoon: 150, palms: 14, home: true },
  { name: 'Turtle Atoll', x: -880, z: -640, radius: 190, peak: 16, lagoon: 120, palms: 10 },
  { name: 'Palm Cay', x: 760, z: -820, radius: 170, peak: 18, lagoon: 110, palms: 12 },
  { name: 'Skull Rock', x: -80, z: -1640, radius: 210, peak: 26, lagoon: 130, palms: 6, rocky: true },
  { name: 'Frigate Islet', x: 1150, z: 420, radius: 90, peak: 14, lagoon: 0, palms: 5 },
  { name: 'Heron Islet', x: -1250, z: 380, radius: 80, peak: 12, lagoon: 0, palms: 4 },
  { name: 'Manta Sandbar', x: 420, z: 1080, radius: 70, peak: 6, lagoon: 0, palms: 2, sandbar: true },
];

// Ring course: each leg is a run of rings from one lagoon to the next.
// A ring is { x, y, z, r, yaw } — yaw faces the ring down the course.
export const LEGS = [
  {
    name: 'Leg 1 — Coral Bay to Turtle Atoll',
    brief: 'Thread the rings out of Coral Bay and set her down in Turtle Atoll lagoon.',
    from: 'Coral Bay',
    to: 'Turtle Atoll',
    parTime: 150,
    rings: [
      { x: -140, y: 42, z: -180, r: 16 },
      { x: -330, y: 55, z: -330, r: 16 },
      { x: -520, y: 62, z: -460, r: 15 },
      { x: -720, y: 48, z: -560, r: 16 },
    ],
  },
  {
    name: 'Leg 2 — Turtle Atoll to Palm Cay',
    brief: 'Cross the open water to Palm Cay. Mind the crosswind over the reef.',
    from: 'Turtle Atoll',
    to: 'Palm Cay',
    parTime: 170,
    rings: [
      { x: -560, y: 58, z: -760, r: 16 },
      { x: -120, y: 70, z: -880, r: 15 },
      { x: 300, y: 64, z: -900, r: 16 },
      { x: 580, y: 50, z: -860, r: 16 },
    ],
  },
  {
    name: 'Leg 3 — Palm Cay to Skull Rock',
    brief: 'Storm front ahead. Punch through the gap, thread the rock rings, land in the shadow lagoon.',
    from: 'Palm Cay',
    to: 'Skull Rock',
    parTime: 190,
    rings: [
      { x: 480, y: 60, z: -1080, r: 16 },
      { x: 220, y: 74, z: -1300, r: 15 },
      { x: -40, y: 66, z: -1480, r: 14 },
      { x: -90, y: 52, z: -1580, r: 14 },
    ],
  },
  {
    name: 'Leg 4 — Home to Coral Bay',
    brief: 'Final leg: ride the tailwind home and put her down gently in Coral Bay.',
    from: 'Skull Rock',
    to: 'Coral Bay',
    parTime: 180,
    rings: [
      { x: -60, y: 58, z: -1380, r: 16 },
      { x: 40, y: 66, z: -1000, r: 15 },
      { x: 60, y: 60, z: -560, r: 16 },
      { x: 10, y: 44, z: -220, r: 16 },
    ],
  },
];

// The storm front: a wall of cloud the third leg flies through.
export const STORM = {
  x: 0,
  z: -1250,
  width: 900,
  depth: 260,
  // A gap in the wall the rings lead through.
  gapX: 120,
  gapWidth: 260,
};

// Buoys mark each landing lagoon.
export const BUOY_COUNT = 5;

export const PALETTE = {
  seaDeep: 0x0b5e7a,
  seaShallow: 0x2ec4b6,
  sand: 0xf2e3b3,
  rock: 0x9c7b57,
  jungle: 0x3f9d5f,
  palmTrunk: 0x7a5230,
  palmLeaf: 0x3fae5a,
  planeRed: 0xe4572e,
  planeCream: 0xf6f1e3,
  ringNext: 0xffc53d,
  ringDone: 0x2ec4b6,
  ringFar: 0x7dd8e6,
};
