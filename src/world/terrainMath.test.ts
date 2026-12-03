import test from 'node:test';
import assert from 'node:assert/strict';
import {
  groundHeightAt,
  tunnelFloorHeightAt,
  isPointInTunnel,
  islandCoastRadius,
  isPointInPond,
  isPointInWater,
  getSurfaceType,
  getNearestSafeShore,
  isNearSchoolParking,
  SCHOOL_POS,
  SCHOOL_HEIGHT,
  PARKING_POS,
  POND_CENTER,
  POND_RADIUS,
  TUNNEL_FLOOR_Y,
  ROAD_PATHS,
  ROUNDABOUTS,
  SAMPLED_ROADS,
  PIANO_ZONE_POS,
  BLOCCO_MONOLITH_POS,
  LUNA_PARK_POS,
  BRIDGE_PEAK_Y,
  WATER_LEVEL,
  bridgeDeckInfoAt,
  roadSurfaceHeightAt,
} from './terrainMath';
import { GOKART_TRACK_SAMPLES, GOKART_TRACK_Y } from './gokartTrack';

test('school plateau sits accurately at 11.5m', () => {
  const h = groundHeightAt(SCHOOL_POS.x, SCHOOL_POS.z);
  assert.ok(Math.abs(h - SCHOOL_HEIGHT) < 0.25, `Expected ~11.5m, got ${h}`);
});

test('parking lot next to school is flat at ~11.5m and flagged as parking', () => {
  const h = groundHeightAt(PARKING_POS.x, PARKING_POS.z);
  assert.ok(Math.abs(h - SCHOOL_HEIGHT) < 0.35, `Expected ~11.5m, got ${h}`);
  assert.equal(getSurfaceType(PARKING_POS.x, PARKING_POS.z), 'parking');
  assert.equal(isNearSchoolParking(PARKING_POS.x, PARKING_POS.z, SCHOOL_HEIGHT), true);
  assert.equal(isNearSchoolParking(PARKING_POS.x, PARKING_POS.z, TUNNEL_FLOOR_Y), false);
});

test('intersecting underground tunnels sit flat at TUNNEL_FLOOR_Y beneath the school hill', () => {
  const floorCross = tunnelFloorHeightAt(SCHOOL_POS.x, SCHOOL_POS.z);
  assert.ok(Math.abs(floorCross - TUNNEL_FLOOR_Y) < 0.15, `Expected tunnel floor ~${TUNNEL_FLOOR_Y}m, got ${floorCross}`);
  assert.equal(isPointInTunnel(0, 3.0, -46), true);
  assert.equal(isPointInTunnel(0, 11.5, -46), false);
  assert.equal(isPointInTunnel(-30, 3.0, -46), true);
  assert.equal(isPointInTunnel(-30, 11.5, -46), false);
});

test('eastern pond is depressed and detected as water/pond', () => {
  assert.equal(isPointInPond(POND_CENTER.x, POND_CENTER.z), true);
  assert.equal(isPointInWater(POND_CENTER.x, POND_CENTER.z), true);
  assert.equal(getSurfaceType(POND_CENTER.x, POND_CENTER.z), 'pond');
});

test('far ocean is water and rescue shore returns dry point', () => {
  assert.equal(isPointInWater(210, 210), true);
  const safe = getNearestSafeShore(210, 210);
  assert.equal(isPointInWater(safe.x, safe.z), false);
});

test('south coastal roundabout and piano zone are dry', () => {
  assert.equal(isPointInWater(0, 142), false);
  assert.equal(getSurfaceType(0, 142), 'road');
  assert.equal(isPointInWater(PIANO_ZONE_POS.x, PIANO_ZONE_POS.z), false);
});

test('tunnel portal entrances sit flat at TUNNEL_FLOOR_Y without hill cover', () => {
  const portals: [number, number][] = [
    [0, -14], // South entrance approach
    [0, -82], // North entrance approach
    [44, -46], // East entrance approach
    [-54, -46], // West entrance approach
  ];
  for (const [px, pz] of portals) {
    const h = groundHeightAt(px, pz);
    assert.ok(Math.abs(h - TUNNEL_FLOOR_Y) < 0.35, `Portal (${px}, ${pz}) obstructed by hill height ${h}`);
  }
});

test('all open roads terminate cleanly at roundabouts or hubs with zero orphan dead-ends', () => {
  const validTerminals = [
    ...ROUNDABOUTS.map((r) => ({ x: r.x, z: r.z })),
    { x: PARKING_POS.x, z: -32 }, // Parking lot South entrance
    { x: 0, z: -182 }, // Go-Kart paddock
  ];
  for (const road of ROAD_PATHS) {
    if (road.closed) continue;
    for (const endPt of [road.points[0], road.points[road.points.length - 1]]) {
      const minD = Math.min(...validTerminals.map((t) => Math.hypot(endPt.x - t.x, endPt.z - t.z)));
      assert.ok(minD < 1.0, `Road ${road.id} endpoint (${endPt.x}, ${endPt.z}) disconnected (dist=${minD})`);
    }
  }
});

test('Via delle Fontanelle climbs monotonically from 2.4m to 11.5m without intersecting tunnel cuts', () => {
  const font = SAMPLED_ROADS.find((r) => r.id === 'fontanelle');
  assert.ok(font && font.samples.length > 10);
  const heights = font.samples.map((p) => groundHeightAt(p.x, p.z));
  assert.ok(Math.abs(heights[0] - TUNNEL_FLOOR_Y) < 0.35, `Start height ${heights[0]}`);
  assert.ok(Math.abs(heights[heights.length - 1] - SCHOOL_HEIGHT) < 0.35, `End height ${heights[heights.length - 1]}`);
  for (let i = 1; i < heights.length; i++) {
    assert.ok(
      heights[i] >= heights[i - 1] - 0.15,
      `Fontanelle dipped unexpectedly at step ${i}: ${heights[i - 1].toFixed(2)} -> ${heights[i].toFixed(2)}`
    );
  }
});

test('Go-Kart 1000m circuit on North peninsula is completely dry and flat at ~2.6m', () => {
  for (const s of GOKART_TRACK_SAMPLES) {
    const h = groundHeightAt(s.x, s.z);
    assert.ok(Math.abs(h - GOKART_TRACK_Y) < 0.45, `Go-Kart sample (${s.x.toFixed(1)}, ${s.z.toFixed(1)}) height ${h}`);
    assert.equal(isPointInWater(s.x, s.z), false);
    assert.equal(getSurfaceType(s.x, s.z), 'road');
  }
});

test('inland hills and terrain waves never drop below zero outside the pond and coastline', () => {
  for (let x = -200; x <= 200; x += 8) {
    for (let z = -200; z <= 200; z += 8) {
      const r = Math.hypot(x, z);
      const coastR = islandCoastRadius(Math.atan2(z, x));
      const dPond = Math.hypot(x - POND_CENTER.x, z - POND_CENTER.z);
      if (r < coastR - 5 && dPond > POND_RADIUS + 2) {
        const h = groundHeightAt(x, z);
        assert.ok(h > 0, `Inland point (${x}, ${z}) dipped below zero: ${h}`);
        assert.equal(isPointInWater(x, z), false);
      }
    }
  }
});

import { ISLAND_ATTRACTIONS } from './islandAttractions';

test('all ISLAND_ATTRACTIONS have dry airlift targets inside the island coast', () => {
  assert.ok(ISLAND_ATTRACTIONS.length >= 18);
  const ids = new Set(ISLAND_ATTRACTIONS.map((a) => a.id));
  for (const requiredId of [
    'school',
    'gokart',
    'ferris',
    'omnichord',
    'bowling',
    'cans',
    'ghigliottina',
    'ruota',
    'chianine',
    'slot',
    'risograph',
    'ramp_ball',
    'pond',
    'crystal_1',
    'crystal_2',
    'crystal_3',
    'tunnel_n',
    'tunnel_s',
    'tunnel_e',
    'tunnel_w',
  ]) {
    assert.ok(ids.has(requiredId), `Missing attraction ${requiredId}`);
  }
  for (const attr of ISLAND_ATTRACTIONS) {
    const { x, z } = attr.airliftTarget;
    const onBridge = bridgeDeckInfoAt(x, z).onBridge;
    if (onBridge) {
      assert.equal(
        isPointInWater(x, z, BRIDGE_PEAK_Y),
        false,
        `Attraction ${attr.id} bridge target should stay dry above sea level`
      );
    } else {
      assert.equal(isPointInWater(x, z), false, `Attraction ${attr.id} airliftTarget (${x}, ${z}) is in water`);
      const r = Math.hypot(x, z);
      const coastR = islandCoastRadius(Math.atan2(z, x));
      assert.ok(r < coastR - 2, `Attraction ${attr.id} airliftTarget (${x}, ${z}) outside coast`);
    }
  }
});

test('Panoramic Sea Bridge arches smoothly over SE ocean and widens coastal ring well clear of Luna Park', () => {
  const mid = bridgeDeckInfoAt(186, 146);
  assert.equal(mid.onBridge, true);
  assert.ok(mid.deckY > 4.2 && mid.deckY <= BRIDGE_PEAK_Y + 0.05, `Expected peak bridge height, got ${mid.deckY}`);
  assert.ok(groundHeightAt(186, 146) < WATER_LEVEL - 0.35, 'Sea Bridge center must span over ocean seabed');
  assert.equal(isPointInWater(186, 146, -1.0), true);
  assert.equal(isPointInWater(186, 146, mid.deckY), false);
  assert.ok(Math.abs(roadSurfaceHeightAt(186, 146) - mid.deckY) < 0.05);

  const coastalRing = SAMPLED_ROADS.find((r) => r.id === 'coastal_ring')!;
  const ferrisPos = { x: LUNA_PARK_POS.x + 18, z: LUNA_PARK_POS.z - 15 };
  for (const pt of coastalRing.samples) {
    const dLuna = Math.hypot(pt.x - LUNA_PARK_POS.x, pt.z - LUNA_PARK_POS.z);
    const dFerris = Math.hypot(pt.x - ferrisPos.x, pt.z - ferrisPos.z);
    assert.ok(dLuna >= 40, `Outer coastal road entered Luna Park zone (dist=${dLuna.toFixed(1)})`);
    assert.ok(dFerris >= 40, `Outer coastal road passed too close to Ferris Wheel (dist=${dFerris.toFixed(1)})`);
  }
});

test('BLOCCO CREATIVO monolith sits in the North Sea while its airlift view point stays dry', () => {
  assert.equal(isPointInWater(BLOCCO_MONOLITH_POS.x, BLOCCO_MONOLITH_POS.z), true);
  const monolithAttr = ISLAND_ATTRACTIONS.find((a) => a.id === 'blocco_monolith')!;
  assert.ok(monolithAttr);
  assert.equal(isPointInWater(monolithAttr.airliftTarget.x, monolithAttr.airliftTarget.z), false);
});

