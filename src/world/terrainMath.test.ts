import test from 'node:test';
import assert from 'node:assert/strict';
import {
  groundHeightAt,
  isPointInPond,
  isPointInWater,
  getSurfaceType,
  getNearestSafeShore,
  isNearSchoolParking,
  SCHOOL_POS,
  SCHOOL_HEIGHT,
  PARKING_POS,
  POND_CENTER,
} from './terrainMath';

test('school plateau sits accurately at 11.5m', () => {
  const h = groundHeightAt(SCHOOL_POS.x, SCHOOL_POS.z);
  assert.ok(Math.abs(h - SCHOOL_HEIGHT) < 0.25, `Expected ~11.5m, got ${h}`);
});

test('parking lot next to school is flat at ~11.5m and flagged as parking', () => {
  const h = groundHeightAt(PARKING_POS.x, PARKING_POS.z);
  assert.ok(Math.abs(h - SCHOOL_HEIGHT) < 0.35, `Expected ~11.5m, got ${h}`);
  assert.equal(getSurfaceType(PARKING_POS.x, PARKING_POS.z), 'parking');
  assert.equal(isNearSchoolParking(PARKING_POS.x, PARKING_POS.z), true);
});

test('eastern pond is depressed and detected as water/pond', () => {
  assert.equal(isPointInPond(POND_CENTER.x, POND_CENTER.z), true);
  assert.equal(isPointInWater(POND_CENTER.x, POND_CENTER.z), true);
  assert.equal(getSurfaceType(POND_CENTER.x, POND_CENTER.z), 'pond');
});

test('far ocean is water and rescue shore returns dry point', () => {
  assert.equal(isPointInWater(170, 170), true);
  const safe = getNearestSafeShore(170, 170);
  assert.equal(isPointInWater(safe.x, safe.z), false);
});

test('south spawn roundabout is on road surface and dry', () => {
  assert.equal(isPointInWater(0, 96), false);
  assert.equal(getSurfaceType(0, 96), 'road');
});
