// Coral Archipelago Run — entry point. Wires the renderer, the seaplane,
// the world, the missions and the HUD into one loop, and owns the state
// machine: menu → flying → (landed | crashed) → complete.

import { FLIGHT, LEGS } from './config.js';
import { degToRad } from './rng.js';
import { createInput } from './input.js';
import { createAudio } from './audio.js';
import { buildPlaneMesh, createPlaneState, posePlaneMesh, stepPlane } from './plane.js';
import { animateWorld, buildWorld, islandByName, storminessAt, terrainHeightAt, windAt } from './world.js';
import { awardRing, createMissionState, currentLeg, currentTargetRing, missionSummary, nextObjective, registerCrash, showMessage, testLanding, testRingPass } from './missions.js';
import { createHud } from './hud.js';
import { applyShot, shotFromUrl } from './shots.js';

window.__errors = [];
window.addEventListener('error', (event) => {
  window.__errors.push(String(event.message || event.error));
});

const canvas = document.getElementById('scene');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
// Software rasterisers (SwiftShader/llvmpipe) pay for every shadow-casting
// mesh twice; drop shadows there and keep the game smooth instead.
try {
  const gl = renderer.getContext();
  const dbg = gl.getExtension('WEBGL_debug_renderer_info');
  const gpuName = dbg ? String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL)) : '';
  if (/swiftshader|llvmpipe|software/i.test(gpuName)) renderer.shadowMap.enabled = false;
} catch {
  // If the renderer string cannot be read, shadows stay on.
}
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(62, window.innerWidth / window.innerHeight, 0.5, 9000);
camera.position.set(0, 40, 120);

const world = buildWorld(scene);
const planeMesh = buildPlaneMesh();
scene.add(planeMesh.group);
const plane = createPlaneState();
const mission = createMissionState();
const input = createInput(canvas);
const audio = createAudio();
const hud = createHud();

let state = 'menu'; // menu | flying | crashed | complete
let paused = false;
let cameraMode = 'chase';
let virtualTime = 0;
let lastMs = 0;
let shotFrozen = false; // a ?shot= pose freezes the sim for the photograph
let cameraPos = new THREE.Vector3(0, 30, 130);
let cameraLook = new THREE.Vector3(0, 10, 0);
let shake = 0;
let crashTimer = 0;
let prevPos = plane.pos.clone();
let lastWarnAt = 0;

const overlays = {
  menu: document.getElementById('overlay-menu'),
  crash: document.getElementById('overlay-crash'),
  complete: document.getElementById('overlay-complete'),
  pause: document.getElementById('overlay-pause'),
};

function setState(next) {
  state = next;
  overlays.menu.style.display = next === 'menu' ? '' : 'none';
  overlays.crash.style.display = next === 'crashed' ? '' : 'none';
  overlays.complete.style.display = next === 'complete' ? '' : 'none';
  if (next === 'complete') fillCompleteOverlay();
  if (next === 'menu') audio.silenceEngine();
}

function fillCompleteOverlay() {
  const s = missionSummary(mission);
  const set = (id, text) => {
    const node = document.getElementById(id);
    if (node) node.textContent = text;
  };
  set('final-score', String(s.score));
  set('final-time', s.time);
  set('final-rings', `${s.rings} rings (${s.perfect} perfect)`);
  set('final-landings', String(s.landings));
  set('final-crashes', String(s.crashes));
}

function resetToLegStart() {
  const leg = currentLeg(mission);
  const home = islandByName(leg ? leg.from : 'Coral Bay');
  // Start at the north edge of the lagoon, facing south: the longest
  // possible water run before the plane must climb over the atoll rim.
  const runStart = (home.lagoon || 60) * 0.8;
  plane.pos.set(home.x, 0, home.z - runStart);
  plane.headingDeg = 180; // facing south, out of the lagoon to open sea
  plane.pitchDeg = 0;
  plane.rollDeg = 0;
  plane.speed = 0;
  plane.throttle = 0;
  plane.fuel = FLIGHT.fuelCapacity;
  plane.damage = 0;
  plane.onWater = true;
  plane.airborne = false;
  plane.vel.set(0, 0, 0);
  mission.ringIndex = 0;
  mission.legTime = 0;
  // Re-arm this leg's rings.
  let offset = 0;
  for (let li = 0; li < mission.legIndex; li += 1) offset += LEGS[li].rings.length;
  for (let i = 0; i < LEGS[mission.legIndex].rings.length; i += 1) {
    const ring = world.rings[offset + i];
    ring.passed = false;
    ring.mesh.material.color.setHex(0x7dd8e6);
    ring.mesh.material.emissive.setHex(0x7dd8e6);
  }
  cameraPos.copy(plane.pos).add(new THREE.Vector3(0, 26, 90));
  showMessage(mission, currentLeg(mission).brief, 5, virtualTime);
}

function startFlying() {
  audio.unlock();
  setState('flying');
  showMessage(mission, currentLeg(mission).brief, 5, virtualTime);
  input.consumeAll();
}

function crash(reason) {
  if (state !== 'flying') return;
  plane.damage = 100;
  audio.crash();
  audio.silenceEngine();
  registerCrash(mission, virtualTime);
  setState('crashed');
  crashTimer = 0;
  const node = document.getElementById('crash-reason');
  if (node) node.textContent = reason;
  const scoreNode = document.getElementById('crash-score');
  if (scoreNode) scoreNode.textContent = String(mission.score);
}

function updateCamera(dt) {
  const heading = degToRad(plane.headingDeg);
  const forward = new THREE.Vector3(Math.sin(heading), 0, -Math.cos(heading));
  let desired;
  let look;
  if (cameraMode === 'orbit') {
    const a = virtualTime * 0.12;
    desired = plane.pos.clone().add(new THREE.Vector3(Math.sin(a) * 34, 9, Math.cos(a) * 34));
    look = plane.pos.clone().add(new THREE.Vector3(0, 12, 0)); // aim above the plane: it sits low in frame, under the title card
  } else if (cameraMode === 'chase-low') {
    desired = plane.pos.clone().addScaledVector(forward, -11).add(new THREE.Vector3(0, 2.6, 0));
    look = plane.pos.clone().addScaledVector(forward, 26).add(new THREE.Vector3(0, 1, 0));
  } else {
    desired = plane.pos.clone().addScaledVector(forward, -13.5).add(new THREE.Vector3(0, 4.6, 0));
    look = plane.pos.clone().addScaledVector(forward, 30).add(new THREE.Vector3(0, 1.2, 0));
  }
  const k = cameraMode === 'orbit' ? 1 - Math.pow(0.001, dt) : 1 - Math.pow(0.0001, dt);
  cameraPos.lerp(desired, Math.min(1, k));
  cameraLook.lerp(look, Math.min(1, 1 - Math.pow(0.0005, dt)));
  camera.position.copy(cameraPos);
  if (shake > 0.001) {
    camera.position.x += (Math.random() - 0.5) * shake;
    camera.position.y += (Math.random() - 0.5) * shake;
    camera.position.z += (Math.random() - 0.5) * shake;
    shake *= Math.pow(0.02, dt);
  }
  camera.lookAt(cameraLook);
  // Keep the sun and its shadow volume glued to the plane.
  world.sun.position.set(plane.pos.x + 600, 900, plane.pos.z + 300);
  world.sun.target.position.copy(plane.pos);
  world.sun.target.updateMatrixWorld();
}

// Ring colours: the next ring glows gold, flown rings turn teal, the rest
// stay pale so the course reads at a glance, in game and in screenshots.
function colourRings() {
  const target = currentTargetRing(mission, world.rings);
  for (const ring of world.rings) {
    if (ring.passed) {
      ring.mesh.material.color.setHex(0x2ec4b6);
      ring.mesh.material.emissive.setHex(0x2ec4b6);
      ring.mesh.material.emissiveIntensity = 0.5;
    } else if (ring === target) {
      ring.mesh.material.color.setHex(0xffc53d);
      ring.mesh.material.emissive.setHex(0xffc53d);
      ring.mesh.material.emissiveIntensity = 1.1;
    } else {
      ring.mesh.material.color.setHex(0x7dd8e6);
      ring.mesh.material.emissive.setHex(0x7dd8e6);
      ring.mesh.material.emissiveIntensity = 0.55;
    }
  }
}

function frame(nowMs) {
  requestAnimationFrame(frame);
  // Real elapsed time, clamped: the game keeps pace on any display, and a
  // slow frame never teleports the plane. In a screenshot pose the sim is
  // frozen, so the frame is exactly the pose the maker chose.
  const dt = lastMs === 0 ? 0.016 : Math.min(0.05, Math.max(0.001, (nowMs - lastMs) / 1000));
  lastMs = nowMs;
  if (!shotFrozen) virtualTime += dt;
  const now = virtualTime;

  // Global keys, available in every state (not while a shot pose is frozen).
  if (!shotFrozen) {
  if (input.wasPressed('KeyM')) {
    const muted = audio.toggleMute();
    showMessage(mission, muted ? 'Sound muted' : 'Sound on', 1.5, now);
    input.consume('KeyM');
  }
  if (input.wasPressed('KeyC')) {
    cameraMode = cameraMode === 'chase' ? 'chase-low' : 'chase';
    input.consume('KeyC');
  }
  if (input.wasPressed('KeyP') && state === 'flying') {
    paused = !paused;
    overlays.pause.style.display = paused ? '' : 'none';
    input.consume('KeyP');
  }
  if (input.wasPressed('Enter') || input.wasPressed('Space')) {
    if (state === 'menu') startFlying();
    else if (state === 'crashed') {
      resetToLegStart();
      setState('flying');
    } else if (state === 'complete') {
      mission.legIndex = 0;
      mission.score = 0;
      mission.totalTime = 0;
      mission.complete = false;
      resetToLegStart();
      setState('flying');
    }
    input.consume('Enter');
    input.consume('Space');
  }
  if (input.wasPressed('KeyR') && (state === 'flying' || state === 'crashed')) {
    resetToLegStart();
    setState('flying');
    input.consume('KeyR');
  }
  }

  if (!paused && !shotFrozen) {
    const wind = windAt(plane.pos.x, plane.pos.z, now);
    const storm = wind.storm;

    if (state === 'flying') {
      mission.totalTime += dt;
      mission.legTime += dt;
      prevPos.copy(plane.pos);
      const events = stepPlane(
        plane,
        {
          pitch: input.pitchAxis(),
          roll: input.rollAxis(),
          yaw: input.yawAxis(),
          throttleDelta: input.throttleAxis(),
        },
        wind,
        dt,
        terrainHeightAt,
      );
      // Ring passes, tested against the segment flown this frame.
      const targetRing = currentTargetRing(mission, world.rings);
      if (targetRing) {
        const quality = testRingPass(targetRing, prevPos, plane.pos);
        if (quality) {
          awardRing(mission, targetRing, quality, now);
          audio.ringChime(quality === 'perfect');
        }
      }
      // Hard water impact first (a splash at speed is not an island clip).
      const ground = terrainHeightAt(plane.pos.x, plane.pos.z);
      if (events.splashed && plane.airborne && !events.touchedDown) {
        crash('You hit the water too hard — the floats dug in and flipped her.');
      } else if (plane.airborne && plane.pos.y < ground - 0.2) {
        crash('You clipped the island — the floats caught the rock.');
      } else if (plane.onWater && ground > 3 && plane.speed > 8) {
        crash('You ran aground on the beach at speed.');
      }
      if (events.touchedDown) {
        audio.splash();
        const report = testLanding(mission, plane, now);
        if (report) {
          audio.legComplete();
          if (report.finished) setState('complete');
        }
      }
      if (events.tookOff) showMessage(mission, 'Airborne! Gear up — floats are clear.', 2, now);
      if (plane.fuel <= 0 && plane.speed < 2 && plane.onWater) {
        showMessage(mission, 'Out of fuel, adrift. Press R to restart the leg.', 3, now);
      }
      if (plane.airborne && plane.speed < FLIGHT.stallSpeed && now - lastWarnAt > 2) {
        audio.warning();
        lastWarnAt = now;
      }
      audio.updateEngine(plane.throttle, plane.speed, plane.onWater);
      // Storm shake + fog.
      shake = storm * 0.55;
      scene.fog.near = 700 - storm * 580;
      scene.fog.far = 4200 - storm * 3300;
    } else if (state === 'menu') {
      // Idle bob in the lagoon; the camera orbits.
      plane.pos.y = 0;
      audio.silenceEngine();
    } else if (state === 'crashed') {
      crashTimer += dt;
      if (crashTimer > 1.2) plane.pos.y = Math.max(0, plane.pos.y - dt * 2);
    }

    posePlaneMesh(planeMesh, planeMesh.prop, plane, now);
    animateWorld(world, now, state === 'flying' ? storminessAt(plane.pos.x, plane.pos.z) : 0);
    input.resetMouseDelta();
  }

  if (shotFrozen) {
    // Frozen pose: no physics, no clock — just render the chosen frame.
    const storm = storminessAt(plane.pos.x, plane.pos.z);
    scene.fog.near = 700 - storm * 580;
    scene.fog.far = 4200 - storm * 3300;
    posePlaneMesh(planeMesh, planeMesh.prop, plane, now);
    animateWorld(world, now, storm);
  }

  colourRings();
  updateCamera(dt);
  hud.update({
    plane,
    mission,
    wind: windAt(plane.pos.x, plane.pos.z, now),
    storm: storminessAt(plane.pos.x, plane.pos.z),
    now,
    objective: nextObjective(
      mission,
      world.rings,
      plane,
    ),
  });
  renderer.render(scene, camera);
}

function resize() {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
}
window.addEventListener('resize', resize);

// First frame: put the plane in Coral Bay lagoon and show the title.
resetToLegStart();
mission.legIndex = 0;
mission.score = 0;
showMessage(mission, 'Welcome to the Coral Archipelago — press ENTER to fly.', 6, 0);
setState('menu');

// Deterministic screenshot poses (?shot=cover etc.) run before the loop.
const shot = shotFromUrl();
const game = {
  plane,
  mission,
  world,
  hud,
  legs: LEGS,
  setState,
  setVirtualTime(t) {
    virtualTime = t;
  },
  setCameraMode(mode) {
    cameraMode = mode;
  },
  nextObjective() {
    return nextObjective(mission, world.rings, plane);
  },
};
window.__game = game;
if (shot) {
  applyShot(game, shot.pose);
  if (shot.pose.state === 'menu') setState('menu');
  shotFrozen = true;
  // Start the camera near its chase spot so the first frames already frame it.
  const heading = degToRad(plane.headingDeg);
  const back = new THREE.Vector3(-Math.sin(heading), 0, Math.cos(heading));
  cameraPos.copy(plane.pos).addScaledVector(back, 13.5).add(new THREE.Vector3(0, 5, 0));
  cameraLook.copy(plane.pos);
}
requestAnimationFrame(frame);
