// The seaplane: a coral-red floatplane built from primitives, and the
// arcade flight model that flies it. The mesh and the physics share one
// state object so the chase camera and the HUD always agree with the sim.

import { FLIGHT, PALETTE } from './config.js';
import { clamp, degToRad, radToDeg, wrapAngleDeg } from './rng.js';

function material(color, opts = {}) {
  return new THREE.MeshStandardMaterial({ color, roughness: 0.55, metalness: 0.15, ...opts });
}

function box(w, h, d, mat, x = 0, y = 0, z = 0) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  mesh.position.set(x, y, z);
  return mesh;
}

// Build the floatplane mesh. Forward is -z in local space.
export function buildPlaneMesh() {
  const group = new THREE.Group();
  const red = material(PALETTE.planeRed);
  const cream = material(PALETTE.planeCream);
  const dark = material(0x2b2f36, { roughness: 0.4, metalness: 0.4 });
  const glass = material(0x9fd8e8, { roughness: 0.1, metalness: 0.5 });

  // Fuselage: a stretched capsule, red belly, cream top.
  const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.85, 3.4, 6, 12), red);
  body.rotation.x = Math.PI / 2;
  body.position.set(0, 0.35, 0);
  group.add(body);
  const spine = new THREE.Mesh(new THREE.CapsuleGeometry(0.7, 3.0, 6, 12), cream);
  spine.rotation.x = Math.PI / 2;
  spine.position.set(0, 0.62, -0.1);
  spine.scale.set(1, 1, 0.9);
  group.add(spine);

  // Cockpit windows.
  const canopy = new THREE.Mesh(new THREE.SphereGeometry(0.62, 16, 12), glass);
  canopy.scale.set(1, 0.62, 1.5);
  canopy.position.set(0, 0.95, -1.15);
  group.add(canopy);

  // High wing with coral tips, slight dihedral.
  const wing = box(7.6, 0.14, 1.5, cream, 0, 1.15, -0.35);
  wing.rotation.z = 0;
  group.add(wing);
  const tipL = box(0.5, 0.16, 1.5, red, -3.85, 1.2, -0.35);
  const tipR = box(0.5, 0.16, 1.5, red, 3.85, 1.2, -0.35);
  group.add(tipL, tipR);
  // Wing struts.
  group.add(box(0.09, 0.85, 0.09, dark, -1.5, 0.7, -0.35));
  group.add(box(0.09, 0.85, 0.09, dark, 1.5, 0.7, -0.35));

  // Tail: horizontal stabiliser + fin, coral.
  group.add(box(2.6, 0.12, 0.9, red, 0, 0.75, 2.15));
  const fin = box(0.12, 1.15, 1.0, red, 0, 1.15, 2.15);
  fin.rotation.x = -0.18;
  group.add(fin);

  // Twin floats on struts, with a step under each.
  for (const side of [-1, 1]) {
    const float = new THREE.Mesh(new THREE.CapsuleGeometry(0.34, 2.6, 6, 10), cream);
    float.rotation.x = Math.PI / 2;
    float.position.set(side * 1.15, -0.85, -0.1);
    group.add(float);
    group.add(box(0.1, 0.55, 0.1, dark, side * 1.15, -0.35, -0.9));
    group.add(box(0.1, 0.55, 0.1, dark, side * 1.15, -0.35, 0.7));
  }

  // Propeller: spinner + two blades, spins with throttle.
  const prop = new THREE.Group();
  prop.position.set(0, 0.35, -2.35);
  const spinner = new THREE.Mesh(new THREE.ConeGeometry(0.28, 0.55, 12), red);
  spinner.rotation.x = -Math.PI / 2;
  prop.add(spinner);
  const bladeMat = material(0x1f2226, { roughness: 0.35, metalness: 0.5 });
  for (const a of [0, Math.PI]) {
    const blade = box(0.16, 1.5, 0.06, bladeMat, 0, 0, 0);
    blade.rotation.z = a;
    blade.position.y = 0;
    prop.add(blade);
  }
  // Faint disc so the prop reads at speed.
  const disc = new THREE.Mesh(
    new THREE.CircleGeometry(0.85, 24),
    new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.08, side: THREE.DoubleSide }),
  );
  prop.add(disc);
  group.add(prop);

  // Navigation lights.
  const navL = new THREE.Mesh(new THREE.SphereGeometry(0.09, 8, 8), new THREE.MeshBasicMaterial({ color: 0xff2a2a }));
  navL.position.set(-3.9, 1.2, -0.35);
  const navR = navL.clone();
  navR.material = new THREE.MeshBasicMaterial({ color: 0x2aff66 });
  navR.position.x = 3.9;
  group.add(navL, navR);

  group.traverse((child) => {
    if (child.isMesh) child.castShadow = true;
  });
  return { group, prop };
}

export function createPlaneState() {
  return {
    pos: new THREE.Vector3(0, 0, 60), // metres, y = height above the sea
    vel: new THREE.Vector3(0, 0, 0),
    headingDeg: 180, // 0 = north (-z); start heading out to sea, south
    pitchDeg: 0,
    rollDeg: 0,
    speed: 0, // m/s along the nose
    throttle: 0,
    fuel: FLIGHT.fuelCapacity,
    damage: 0,
    onWater: true,
    airborne: false,
    verticalSpeed: 0,
    propAngle: 0,
  };
}

// One physics step. input: { pitch, roll, yaw, throttleDelta } each -1..1.
// wind: { x, z } lateral push in m/s. Returns events for the frame.
export function stepPlane(state, input, wind, dt, terrainHeightAt) {
  const events = { tookOff: false, touchedDown: false, splashed: false };
  const wasAirborne = state.airborne;

  state.throttle = clamp(state.throttle + input.throttleDelta * FLIGHT.throttleRate * dt, 0, 1);

  // Fuel burn follows the throttle lever.
  const burn = FLIGHT.fuelBurnIdle + (FLIGHT.fuelBurn - FLIGHT.fuelBurnIdle) * state.throttle;
  state.fuel = Math.max(0, state.fuel - burn * dt);
  const thrust = state.fuel <= 0 ? 0 : state.throttle;

  // Pitch and roll ease toward the stick, faster when slow on the water.
  const agility = state.onWater ? 2.6 : 1.6;
  const targetPitch = clamp(input.pitch * FLIGHT.maxPitchDeg, -FLIGHT.maxPitchDeg, FLIGHT.maxPitchDeg);
  const targetRoll = clamp(input.roll * FLIGHT.maxRollDeg, -FLIGHT.maxRollDeg, FLIGHT.maxRollDeg);
  state.pitchDeg += (targetPitch - state.pitchDeg) * Math.min(1, agility * dt);
  state.rollDeg += (targetRoll - state.rollDeg) * Math.min(1, agility * dt);
  state.headingDeg = wrapAngleDeg(
    state.headingDeg + radToDeg(Math.sin(degToRad(state.rollDeg)) * FLIGHT.turnRate * dt) * (state.speed / 60 + 0.25) + input.yaw * 12 * dt,
  );

  // Speed chases the throttle; drag grows with the square of speed.
  const targetSpeed = state.onWater
    ? thrust * FLIGHT.waterMaxSpeed
    : thrust * FLIGHT.maxSpeed * (1 - Math.abs(state.pitchDeg) / 220);
  const accel = state.onWater ? 6 : 9;
  state.speed += (targetSpeed - state.speed) * Math.min(1, (accel / Math.max(30, state.speed + 12)) * dt * 3.2);

  // Lift-off and stall.
  if (state.onWater && state.speed > FLIGHT.takeoffSpeed && state.pitchDeg > 4) {
    state.airborne = true;
    state.onWater = false;
    events.tookOff = true;
  }
  const stalled = state.airborne && state.speed < FLIGHT.stallSpeed;
  if (stalled) state.pitchDeg = Math.max(state.pitchDeg - 14 * dt, -18);

  // Velocity from heading, pitch and speed, plus wind and a stall sink.
  // Heading is a compass bearing: 0 = north (-z), 90 = east (+x).
  const heading = degToRad(state.headingDeg);
  const pitch = degToRad(state.pitchDeg);
  const forward = new THREE.Vector3(Math.sin(heading) * Math.cos(pitch), Math.sin(pitch), -Math.cos(heading) * Math.cos(pitch));
  state.vel.copy(forward).multiplyScalar(state.speed);
  state.vel.x += wind.x;
  state.vel.z += wind.z;
  if (stalled) state.vel.y -= (FLIGHT.stallSpeed - state.speed) * 0.9;
  if (state.airborne && thrust === 0) state.vel.y -= 4 * dt * 10 * 0.1;
  state.verticalSpeed = state.vel.y;

  state.pos.addScaledVector(state.vel, dt);
  state.propAngle += (4 + thrust * 46) * dt;

  // Water contact.
  if (state.pos.y <= 0) {
    state.pos.y = 0;
    if (state.airborne) {
      const gentle = Math.abs(state.vel.y) < 7 && Math.abs(state.pitchDeg) < 14 && state.speed < 62;
      if (gentle) {
        state.airborne = false;
        state.onWater = true;
        state.pitchDeg = 0;
        events.touchedDown = true;
        events.splashed = true;
      } else {
        events.splashed = true; // hard impact: the caller decides the crash
      }
    }
    state.vel.y = Math.max(0, state.vel.y);
  }

  // Terrain contact is checked by the caller through terrainHeightAt (an
  // island strike is a crash, not a clamp): the plane must be free to
  // descend to y = 0 over water, so nothing here holds it above the sea.
  // Beached: taxiing onto land at low speed just stops the floats.
  if (state.onWater && terrainHeightAt(state.pos.x, state.pos.z) > 1.5) {
    state.speed = 0;
  }
  if (!wasAirborne && state.airborne) events.tookOff = true;
  return events;
}

// Push the mesh to match the sim state; camera shake is added by main.js.
export function posePlaneMesh(mesh, prop, state, time) {
  mesh.group.position.copy(state.pos);
  mesh.group.rotation.set(
    degToRad(-state.pitchDeg),
    degToRad(-state.headingDeg),
    degToRad(-state.rollDeg),
    'YXZ',
  );
  // Bob gently on the water, bank a touch in the turn.
  if (state.onWater) {
    mesh.group.position.y = Math.sin(time * 1.4) * 0.12;
    mesh.group.rotation.z += Math.sin(time * 0.9) * 0.015;
  }
  prop.rotation.z = state.propAngle;
}
