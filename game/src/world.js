// The archipelago: sea, sky, islands, palms, rings, buoys and the storm
// front. Everything is built from primitives with one tropical palette so
// the whole scene reads as a single place.

import { BUOY_COUNT, ISLANDS, LEGS, PALETTE, STORM, WORLD_RADIUS, WORLD_SEED } from './config.js';
import { makeRng, range, clamp } from './rng.js';

// Island ground height (metres above the sea) for collision and landing.
// Atolls are a ring of land around a water lagoon: 0 inside the lagoon,
// a smooth rim in between, 0 again past the shore. Islands without a
// lagoon are a simple dome.
export function terrainHeightAt(x, z) {
  let h = 0;
  for (const island of ISLANDS) {
    const dx = x - island.x;
    const dz = z - island.z;
    const d = Math.sqrt(dx * dx + dz * dz);
    if (d >= island.radius) continue;
    if (island.lagoon && d < island.lagoon) continue; // lagoon water
    let shape;
    if (island.lagoon) {
      const t = (d - island.lagoon) / (island.radius - island.lagoon); // 0..1 across the ring
      shape = Math.pow(Math.sin(t * Math.PI), 1.1);
    } else {
      const t = d / island.radius;
      shape = Math.pow(Math.cos((t * Math.PI) / 2), 1.1);
    }
    h = Math.max(h, island.peak * shape + 1.0 * shape);
  }
  return h;
}

export function islandByName(name) {
  return ISLANDS.find((i) => i.name === name);
}

function makePalm(rng) {
  const palm = new THREE.Group();
  const trunkH = range(rng, 5, 8);
  const trunk = new THREE.Mesh(
    new THREE.CylinderGeometry(0.14, 0.26, trunkH, 6),
    new THREE.MeshStandardMaterial({ color: PALETTE.palmTrunk, roughness: 0.9 }),
  );
  trunk.position.y = trunkH / 2;
  trunk.rotation.z = range(rng, -0.16, 0.16);
  palm.add(trunk);
  // Three fronds read as a palm crown at flight distance, at a third of
  // the mesh cost of a full six-frond crown.
  const leafMat = new THREE.MeshStandardMaterial({ color: PALETTE.palmLeaf, roughness: 0.8 });
  for (let i = 0; i < 3; i += 1) {
    const leaf = new THREE.Mesh(new THREE.ConeGeometry(0.85, 3.6, 4), leafMat);
    const a = (i / 3) * Math.PI * 2 + range(rng, -0.3, 0.3);
    leaf.position.set(Math.cos(a) * 0.9, trunkH + 0.5, Math.sin(a) * 0.9);
    leaf.rotation.set(Math.sin(a) * 1.05, 0, -Math.cos(a) * 1.05);
    leaf.scale.set(1, 1, 0.3);
    palm.add(leaf);
  }
  return palm;
}

function makeIslandMesh(island, rng) {
  const group = new THREE.Group();
  group.position.set(island.x, 0, island.z);
  const sandMat = new THREE.MeshStandardMaterial({ color: PALETTE.sand, roughness: 0.95 });
  const rockMat = new THREE.MeshStandardMaterial({ color: PALETTE.rock, roughness: 1, flatShading: true });
  const jungleMat = new THREE.MeshStandardMaterial({ color: PALETTE.jungle, roughness: 0.9, flatShading: true });

  // Beach: a sand shelf ring around the island, open in the middle so the
  // lagoon stays water (a solid disc would bury the lagoon under sand).
  const lagoonR = island.lagoon || 0;
  const beachProfile = [
    new THREE.Vector2(Math.max(lagoonR * 0.98, 0.1), 1.0),
    new THREE.Vector2(island.radius * 0.9, 1.0),
    new THREE.Vector2(island.radius * 1.02, 0.4),
    new THREE.Vector2(island.radius * 1.06, -1.2),
  ];
  const beach = new THREE.Mesh(new THREE.LatheGeometry(beachProfile, 40), sandMat);
  group.add(beach);

  if (!island.sandbar) {
    // Ring hill (atoll rim) or dome, built as a lathe so the profile
    // matches terrainHeightAt exactly: water in the lagoon, land on the rim.
    const profile = [];
    const lagoon = island.lagoon || 0;
    const steps = 14;
    for (let i = 0; i <= steps; i += 1) {
      const d = (i / steps) * island.radius;
      let y;
      if (lagoon && d < lagoon) {
        y = 0.3;
      } else if (lagoon) {
        const t = (d - lagoon) / (island.radius - lagoon);
        y = 0.3 + island.peak * Math.pow(Math.sin(t * Math.PI), 1.1);
      } else {
        const t = d / island.radius;
        y = 0.3 + island.peak * Math.pow(Math.cos((t * Math.PI) / 2), 1.1);
      }
      profile.push(new THREE.Vector2(Math.max(d, 0.1), y));
    }
    const hill = new THREE.Mesh(new THREE.LatheGeometry(profile, 28), rockMat);
    group.add(hill);
    // Jungle band over the upper rim (rocky Skull Rock stays bare stone).
    // Lifted a metre clear of the rock shell so the green reads, not buried.
    if (!island.rocky) {
      const jungleProfile = profile.map((p) => new THREE.Vector2(p.x * 0.985, p.y + 1.0));
      const jungle = new THREE.Mesh(new THREE.LatheGeometry(jungleProfile, 28), jungleMat);
      group.add(jungle);
    }
  }

  // Shallow turquoise lagoon disc where the island has one.
  if (island.lagoon) {
    const lagoon = new THREE.Mesh(
      new THREE.CircleGeometry(island.lagoon, 32),
      new THREE.MeshBasicMaterial({ color: 0x5fe3d0, transparent: true, opacity: 0.5 }),
    );
    lagoon.rotation.x = -Math.PI / 2;
    lagoon.position.y = 0.25;
    group.add(lagoon);
  }

  // Palms scattered on the rim ring.
  for (let i = 0; i < island.palms; i += 1) {
    const a = rng() * Math.PI * 2;
    const lagoon = island.lagoon || 0;
    const inner = lagoon ? lagoon + (island.radius - lagoon) * 0.25 : island.radius * 0.3;
    const outer = island.radius * 0.92;
    const r = range(rng, inner, outer);
    const lx = Math.cos(a) * r;
    const lz = Math.sin(a) * r;
    const palm = makePalm(rng);
    palm.position.set(lx, terrainHeightAt(island.x + lx, island.z + lz) + 0.8, lz);
    palm.rotation.y = rng() * Math.PI * 2;
    const s = range(rng, 0.8, 1.5);
    palm.scale.set(s, s, s);
    group.add(palm);
  }
  group.traverse((child) => {
    if (child.isMesh) {
      child.castShadow = true;
      child.receiveShadow = true;
    }
  });
  return group;
}

function makeCloud(rng, dark) {
  const cloud = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({
    color: dark ? 0x4b5468 : 0xffffff,
    roughness: 1,
    flatShading: true,
    transparent: dark,
    opacity: dark ? 0.96 : 0.92,
  });
  const puffs = dark ? 6 : 4;
  for (let i = 0; i < puffs; i += 1) {
    const r = range(rng, dark ? 22 : 9, dark ? 46 : 20);
    const puff = new THREE.Mesh(new THREE.SphereGeometry(r, 10, 8), mat);
    puff.position.set(range(rng, -46, 46), range(rng, -6, 10), range(rng, -22, 22));
    puff.scale.y = 0.55;
    cloud.add(puff);
  }
  return cloud;
}

export function buildWorld(scene) {
  const rng = makeRng(WORLD_SEED);
  const animated = { sea: null, seaBase: null, clouds: [], rain: null, stormClouds: [] };

  // Lighting: warm tropical sun + sky bounce.
  const sun = new THREE.DirectionalLight(0xfff2d0, 2.4);
  sun.position.set(600, 900, 300);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  sun.shadow.camera.left = -260;
  sun.shadow.camera.right = 260;
  sun.shadow.camera.top = 260;
  sun.shadow.camera.bottom = -260;
  sun.shadow.camera.far = 2600;
  scene.add(sun);
  scene.add(new THREE.HemisphereLight(0x9fd8ff, 0x1d6f5c, 1.15));
  scene.add(new THREE.AmbientLight(0xffffff, 0.25));

  // Sky dome: a big sphere with a vertical colour gradient baked in.
  const skyGeo = new THREE.SphereGeometry(WORLD_RADIUS * 1.6, 24, 16);
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      top: { value: new THREE.Color(0x2f7fd0) },
      mid: { value: new THREE.Color(0x8ecfec) },
      low: { value: new THREE.Color(0xfdf0c8) },
    },
    vertexShader: 'varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader:
      'varying vec3 vP; uniform vec3 top; uniform vec3 mid; uniform vec3 low;' +
      'void main(){ float h = normalize(vP).y; vec3 c = h > 0.12 ? mix(mid, top, smoothstep(0.12, 0.7, h)) : mix(low, mid, smoothstep(-0.08, 0.12, h)); gl_FragColor = vec4(c, 1.0); }',
  });
  scene.add(new THREE.Mesh(skyGeo, skyMat));

  // Sun disc + a few bright gulls' worth of sky detail.
  const sunDisc = new THREE.Mesh(
    new THREE.CircleGeometry(46, 32),
    new THREE.MeshBasicMaterial({ color: 0xfff6c9, fog: false }),
  );
  sunDisc.position.set(900, 620, -1400);
  sunDisc.lookAt(0, 0, 0);
  scene.add(sunDisc);

  // Sea: a subdivided plane whose vertices roll in the animation loop.
  const seaGeo = new THREE.PlaneGeometry(WORLD_RADIUS * 2.4, WORLD_RADIUS * 2.4, 56, 56);
  seaGeo.rotateX(-Math.PI / 2);
  const seaMat = new THREE.MeshPhongMaterial({
    color: PALETTE.seaDeep,
    specular: 0x99ddff,
    shininess: 90,
    transparent: true,
    opacity: 0.96,
    flatShading: true, // waves move vertices; flat shading skips the per-frame normal rebuild
  });
  const sea = new THREE.Mesh(seaGeo, seaMat);
  sea.receiveShadow = true;
  scene.add(sea);
  animated.sea = sea;
  animated.seaBase = seaGeo.attributes.position.array.slice();

  // Islands.
  for (const island of ISLANDS) scene.add(makeIslandMesh(island, rng));

  // Drifting fair-weather clouds.
  for (let i = 0; i < 16; i += 1) {
    const cloud = makeCloud(rng, false);
    cloud.position.set(range(rng, -2400, 2400), range(rng, 170, 320), range(rng, -2400, 2400));
    scene.add(cloud);
    animated.clouds.push(cloud);
  }

  // The storm front: a wall of dark cloud across the third leg, with a gap.
  const stormGroup = new THREE.Group();
  for (let i = 0; i < 14; i += 1) {
    const x = STORM.x - STORM.width / 2 + (i / 13) * STORM.width;
    if (Math.abs(x - STORM.gapX) < STORM.gapWidth / 2) continue; // the gap the rings lead through
    const cloud = makeCloud(rng, true);
    cloud.position.set(x + range(rng, -30, 30), range(rng, 90, 190), STORM.z + range(rng, -STORM.depth / 2, STORM.depth / 2));
    const s = range(rng, 1.2, 2.1);
    cloud.scale.set(s, s * 0.8, s);
    stormGroup.add(cloud);
    animated.stormClouds.push(cloud);
  }
  scene.add(stormGroup);

  // Rain under the storm: one Points cloud, animated by falling.
  const rainCount = 900;
  const rainPos = new Float32Array(rainCount * 3);
  for (let i = 0; i < rainCount; i += 1) {
    rainPos[i * 3] = STORM.x + range(rng, -STORM.width / 2, STORM.width / 2);
    rainPos[i * 3 + 1] = range(rng, 0, 200);
    rainPos[i * 3 + 2] = STORM.z + range(rng, -STORM.depth / 2, STORM.depth / 2);
  }
  const rainGeo = new THREE.BufferGeometry();
  rainGeo.setAttribute('position', new THREE.BufferAttribute(rainPos, 3));
  const rain = new THREE.Points(
    rainGeo,
    new THREE.PointsMaterial({ color: 0xbfd9e8, size: 1.6, transparent: true, opacity: 0.55 }),
  );
  scene.add(rain);
  animated.rain = rain;

  // Rings: one torus per course ring, coloured by state in the loop.
  const rings = [];
  const ringGeo = new THREE.TorusGeometry(1, 0.14, 10, 40);
  for (const leg of LEGS) {
    const toIsland = islandByName(leg.to);
    for (let ri = 0; ri < leg.rings.length; ri += 1) {
      const def = leg.rings[ri];
      const next = leg.rings[ri + 1] || { x: toIsland.x, y: 46, z: toIsland.z };
      const mat = new THREE.MeshStandardMaterial({
        color: PALETTE.ringFar,
        emissive: PALETTE.ringFar,
        emissiveIntensity: 0.55,
        roughness: 0.3,
        metalness: 0.2,
      });
      const ring = new THREE.Mesh(ringGeo, mat);
      ring.scale.setScalar(def.r);
      ring.position.set(def.x, def.y, def.z);
      // Face the hole down the course so the plane flies straight through.
      ring.lookAt(next.x, next.y, next.z);
      scene.add(ring);
      // A small beacon light above the ring so it reads from far away.
      const beacon = new THREE.Mesh(
        new THREE.SphereGeometry(1.6, 10, 8),
        new THREE.MeshBasicMaterial({ color: 0xffffff }),
      );
      beacon.position.set(def.x, def.y + def.r + 4, def.z);
      scene.add(beacon);
      rings.push({ mesh: ring, beacon, def, leg, passed: false });
    }
  }

  // Buoys: orange markers bobbing in every landing lagoon.
  const buoys = [];
  const buoyGeo = new THREE.ConeGeometry(1.6, 3.4, 10);
  const buoyMat = new THREE.MeshStandardMaterial({ color: 0xff7a1a, emissive: 0x882200, emissiveIntensity: 0.4, roughness: 0.5 });
  for (const island of ISLANDS) {
    if (!island.lagoon) continue;
    for (let i = 0; i < BUOY_COUNT; i += 1) {
      const a = (i / BUOY_COUNT) * Math.PI * 2 + 0.4;
      const buoy = new THREE.Mesh(buoyGeo, buoyMat);
      buoy.position.set(island.x + Math.cos(a) * island.lagoon * 0.55, 1.2, island.z + Math.sin(a) * island.lagoon * 0.55);
      scene.add(buoy);
      buoys.push({ mesh: buoy, island, baseY: 1.2, phase: rng() * Math.PI * 2 });
    }
  }

  scene.fog = new THREE.Fog(0xa8d4e6, 700, 4200);
  return { animated, rings, buoys, sun };
}

// Per-frame world motion: waves, clouds, buoys, rain, ring pulse.
export function animateWorld(world, time, storminess) {
  const { animated, rings, buoys } = world;
  const pos = animated.sea.geometry.attributes.position;
  const base = animated.seaBase;
  for (let i = 0; i < pos.count; i += 1) {
    const bx = base[i * 3];
    const bz = base[i * 3 + 2];
    pos.array[i * 3 + 1] =
      Math.sin(bx * 0.012 + time * 0.9) * 0.55 +
      Math.cos(bz * 0.017 + time * 0.7) * 0.45 +
      Math.sin((bx + bz) * 0.006 + time * 0.5) * 0.35;
  }
  pos.needsUpdate = true;
  // No computeVertexNormals: the sea is flat-shaded, so the gentle wave
  // motion reads without rebuilding normals every frame.

  for (const cloud of animated.clouds) {
    cloud.position.x += 1.6 * 0.016;
    if (cloud.position.x > 2500) cloud.position.x = -2500;
  }
  for (const cloud of animated.stormClouds) {
    cloud.position.x += Math.sin(time * 0.2 + cloud.position.z) * 0.1;
  }
  for (const buoy of buoys) {
    buoy.mesh.position.y = buoy.baseY + Math.sin(time * 1.3 + buoy.phase) * 0.35;
    buoy.mesh.rotation.z = Math.sin(time * 0.9 + buoy.phase) * 0.12;
  }
  const rainPos = animated.rain.geometry.attributes.position;
  for (let i = 0; i < rainPos.count; i += 1) {
    let y = rainPos.array[i * 3 + 1] - 55 * 0.016;
    if (y < 0) y = 200;
    rainPos.array[i * 3 + 1] = y;
  }
  rainPos.needsUpdate = true;
  animated.rain.visible = storminess > 0.05;
  animated.rain.material.opacity = 0.25 + storminess * 0.4;

  // Pulse the next ring; dim the ones already flown.
  for (const ring of rings) {
    const pulse = 1 + Math.sin(time * 3.2) * 0.045;
    ring.mesh.scale.setScalar(ring.def.r * (ring.passed ? 1 : pulse));
    ring.beacon.material.color.setHex(ring.passed ? 0x2ec4b6 : 0xffe9a8);
  }
}

// Storm strength 0..1 from the plane's distance to the front.
export function storminessAt(x, z) {
  const dx = Math.abs(x - STORM.x);
  const dz = Math.abs(z - STORM.z);
  const inX = clamp(1 - Math.max(0, dx - STORM.width / 2) / 500, 0, 1);
  const inZ = clamp(1 - Math.max(0, dz - STORM.depth / 2) / 500, 0, 1);
  return inX * inZ;
}

// Wind vector (m/s) at a point: trade wind plus gusts inside the storm.
export function windAt(x, z, time) {
  const storm = storminessAt(x, z);
  const gust = Math.sin(time * 1.7) * 6 + Math.sin(time * 3.1 + 1.3) * 4;
  return {
    x: 2.5 + storm * gust,
    z: -1.5 + storm * gust * 0.6,
    storm,
  };
}
