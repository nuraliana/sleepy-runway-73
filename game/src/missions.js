// Missions: four island-to-island legs, ring passes, lagoon landings,
// fuel, damage and score. Pure logic — no THREE calls in here except
// the Vector3 math the ring test needs.

import { LEGS, SCORE, FLIGHT } from './config.js';
import { islandByName } from './world.js';

export function createMissionState() {
  return {
    legIndex: 0,
    ringIndex: 0,
    score: 0,
    legTime: 0,
    totalTime: 0,
    ringsHit: 0,
    landings: 0,
    crashes: 0,
    message: '',
    messageUntil: 0,
    complete: false,
    perfectRings: 0,
  };
}

export function currentLeg(mission) {
  return LEGS[mission.legIndex];
}

export function currentTargetRing(mission, worldRings) {
  const leg = currentLeg(mission);
  if (!leg) return null;
  // worldRings is flat in leg order; find this leg's slice.
  let offset = 0;
  for (let i = 0; i < mission.legIndex; i += 1) offset += LEGS[i].rings.length;
  return worldRings[offset + mission.ringIndex] || null;
}

export function showMessage(mission, text, seconds, now) {
  mission.message = text;
  mission.messageUntil = now + seconds;
}

// Ring pass test: the plane crossed the ring's plane within its radius.
// Returns 'hit' | 'perfect' | null.
export function testRingPass(ring, prevPos, pos) {
  if (ring.passed) return null;
  const c = ring.mesh.position;
  // Ring axis: the mesh's local +z after lookAt.
  const axis = new THREE.Vector3(0, 0, 1).applyQuaternion(ring.mesh.quaternion);
  const dPrev = prevPos.clone().sub(c).dot(axis);
  const dNow = pos.clone().sub(c).dot(axis);
  if (dPrev * dNow > 0) return null; // did not cross the plane this frame
  if (Math.abs(dNow) > 12) return null; // crossed far from the plane, ignore
  const closest = pos.clone().sub(c);
  const radial = closest.sub(axis.clone().multiplyScalar(closest.dot(axis))).length();
  const r = ring.def.r;
  if (radial > r) return null;
  return radial < r * 0.45 ? 'perfect' : 'hit';
}

export function awardRing(mission, ring, quality, now) {
  ring.passed = true;
  ring.mesh.material.color.setHex(0x2ec4b6);
  ring.mesh.material.emissive.setHex(0x2ec4b6);
  mission.ringsHit += 1;
  const points = SCORE.ring + (quality === 'perfect' ? SCORE.ringPerfect : 0);
  mission.score += points;
  if (quality === 'perfect') mission.perfectRings += 1;
  mission.ringIndex += 1;
  showMessage(
    mission,
    quality === 'perfect' ? `PERFECT RING! +${points}` : `RING +${points}`,
    1.6,
    now,
  );
  return points;
}

// A water landing counts when the plane is slow, level and inside the
// target lagoon. Returns the landing report or null.
export function testLanding(mission, plane, now) {
  const leg = currentLeg(mission);
  if (!leg) return null;
  if (mission.ringIndex < leg.rings.length) return null; // rings first
  const target = islandByName(leg.to);
  const dx = plane.pos.x - target.x;
  const dz = plane.pos.z - target.z;
  const dist = Math.sqrt(dx * dx + dz * dz);
  if (dist > target.lagoon) return null;
  const timeBonus = Math.max(0, Math.round((leg.parTime - mission.legTime) / leg.parTime * SCORE.legTimeBonus));
  const fuelBonus = Math.round(plane.fuel);
  const points = SCORE.landing + timeBonus;
  mission.score += points;
  mission.landings += 1;
  plane.fuel = FLIGHT.fuelCapacity; // the lagoon crew refuels the floats
  const finished = mission.legIndex >= LEGS.length - 1;
  if (finished) {
    mission.complete = true;
    showMessage(mission, `ROUTE COMPLETE! Final score ${mission.score}`, 6, now);
  } else {
    mission.legIndex += 1;
    mission.ringIndex = 0;
    mission.legTime = 0;
    showMessage(
      mission,
      `${leg.to} reached! +${points} (time bonus ${timeBonus}, fuel ${fuelBonus}) — ${currentLeg(mission).name}`,
      4,
      now,
    );
  }
  return { points, timeBonus, fuelBonus, finished };
}

export function registerCrash(mission, now) {
  mission.crashes += 1;
  mission.score = Math.max(0, mission.score + SCORE.crash);
  showMessage(mission, `CRASHED! ${SCORE.crash} points — press R to restart the leg`, 4, now);
}

// Distance and bearing to the next objective, for the HUD arrow.
export function nextObjective(mission, worldRings, plane) {
  const ring = currentTargetRing(mission, worldRings);
  if (ring) {
    return { kind: 'ring', x: ring.def.x, y: ring.def.y, z: ring.def.z, label: `RING ${mission.ringIndex + 1}/${currentLeg(mission).rings.length}` };
  }
  const leg = currentLeg(mission);
  if (leg) {
    const target = islandByName(leg.to);
    return { kind: 'lagoon', x: target.x, y: 2, z: target.z, label: `LAND IN ${leg.to.toUpperCase()} LAGOON` };
  }
  return { kind: 'done', x: plane.pos.x, y: 0, z: plane.pos.z, label: 'ROUTE COMPLETE' };
}

export function missionSummary(mission) {
  const mins = Math.floor(mission.totalTime / 60);
  const secs = Math.floor(mission.totalTime % 60).toString().padStart(2, '0');
  return {
    score: mission.score,
    time: `${mins}:${secs}`,
    rings: mission.ringsHit,
    perfect: mission.perfectRings,
    landings: mission.landings,
    crashes: mission.crashes,
  };
}
