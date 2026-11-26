// Screenshot poses: deterministic states the game can be put in from a
// URL query (?shot=cover&seed=7) so the maker can photograph the real game
// without playing it by hand. The game itself renders every pixel.

import { ISLANDS, LEGS } from './config.js';
import { degToRad } from './rng.js';

export const SHOTS = {
  // Chase view mid-flight: banked seaplane, the gold ring dead ahead.
  // Posed 20 m east / 40 m north of the first framing so the gold ring
  // stays centred at ~126 m while the storm front's western cloud clears
  // the top-right corner of the frame.
  cover: {
    state: 'flying',
    pos: [-400, 60, -420],
    heading: 288,
    pitch: 2,
    roll: -12,
    speed: 68,
    throttle: 0.72,
    fuel: 74,
    leg: 0,
    ring: 2, // target ring (-520, 62, -460) sits dead ahead of this pose
    camera: 'chase',
    time: 6,
  },
  // Title screen: the floatplane at rest in Coral Bay lagoon at dawn light.
  start: {
    state: 'menu',
    pos: [40, 0, 90],
    heading: 160,
    pitch: 0,
    roll: 0,
    speed: 0,
    throttle: 0,
    fuel: 100,
    leg: 0,
    ring: 0,
    camera: 'orbit',
    time: 3,
  },
  // Storm front: dark wall ahead, rain on, gusts shaking the airframe.
  storm: {
    state: 'flying',
    pos: [180, 74, -950],
    heading: 6,
    pitch: 3,
    roll: 8,
    speed: 72,
    throttle: 0.8,
    fuel: 51,
    leg: 2,
    ring: 1,
    camera: 'chase',
    time: 9,
  },
  // Water landing: low inside the lagoon, buoys ahead, settling onto the water.
  landing: {
    state: 'flying',
    pos: [30, 10, 130],
    heading: 347,
    pitch: -2,
    roll: -3,
    speed: 50,
    throttle: 0.35,
    fuel: 88,
    leg: 3,
    ring: 4,
    camera: 'chase',
    time: 12,
  },
};

export function shotFromUrl() {
  const params = new URLSearchParams(window.location.search);
  const name = params.get('shot');
  if (!name || !SHOTS[name]) return null;
  return { name, pose: SHOTS[name] };
}

// Put the sim into a pose. game is the object main.js returns.
export function applyShot(game, pose) {
  const { plane, mission, world } = game;
  plane.pos.set(pose.pos[0], pose.pos[1], pose.pos[2]);
  plane.headingDeg = pose.heading;
  plane.pitchDeg = pose.pitch;
  plane.rollDeg = pose.roll;
  plane.speed = pose.speed;
  plane.throttle = pose.throttle;
  plane.fuel = pose.fuel;
  plane.onWater = pose.pos[1] <= 0.5;
  plane.airborne = !plane.onWater;
  plane.vel.set(0, 0, 0);
  plane.verticalSpeed = Math.sin(degToRad(pose.pitch)) * pose.speed;
  plane.damage = 0;
  mission.message = '';
  mission.messageUntil = 0;
  mission.legIndex = pose.leg;
  mission.ringIndex = pose.ring;
  // A title/menu pose is a fresh run: the HUD behind the title card must
  // read a clean slate (score 0, time 0:00, fuel from the pose), not the
  // mid-flight tally the flying poses use.
  if (pose.state === 'menu') {
    mission.score = 0;
    mission.totalTime = 0;
    mission.legTime = 0;
  } else {
    mission.score = pose.leg * 620 + pose.ring * 150 + 240;
    mission.totalTime = 96 + pose.leg * 140;
    mission.legTime = 42;
  }
  // Mark earlier rings of earlier legs as flown so the course reads right.
  let offset = 0;
  for (let li = 0; li < pose.leg; li += 1) {
    const count = LEGS[li].rings.length;
    for (let i = 0; i < count; i += 1) world.rings[offset + i].passed = true;
    offset += count;
  }
  for (let i = 0; i < pose.ring; i += 1) {
    const ring = world.rings[offset + i];
    if (ring) ring.passed = true;
  }
  game.setState(pose.state);
  game.setVirtualTime(pose.time);
  game.setCameraMode(pose.camera);
  // Light the HUD as if mid-flight.
  game.hud.update({
    plane,
    mission,
    wind: { x: 2, z: -1, storm: pose.name === 'storm' ? 0.8 : 0 },
    storm: pose.name === 'storm' ? 0.8 : 0,
    now: pose.time,
    objective: game.nextObjective(),
  });
  // Let a few frames render, then signal the photographer.
  let frames = 0;
  const tick = () => {
    frames += 1;
    if (frames >= 24) {
      window.__shotReady = true;
      return;
    }
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}

export function homeIsland() {
  return ISLANDS[0];
}

export function headingTo(from, to) {
  return (Math.atan2(to.x - from.x, -(to.z - from.z)) * 180) / Math.PI;
}

export { degToRad };
