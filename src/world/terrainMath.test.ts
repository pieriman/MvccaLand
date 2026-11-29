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
  PIANO_ZONE_POS,
} from './terrainMath';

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
