import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CAR_MAX_CRUISE_SPEED_KMH,
  CAR_MAX_CRUISE_SPEED_MS,
  STREET_LAMP_COLORS,
  clampVerticalVelocitySpike,
  computeElectricDriveForce,
  computeElectricTorqueFactor,
  computeWheelDownforce,
  nextStreetLampColor,
} from './vehiclePhysics';
import {
  BLOCCO_MONOLITH_POS,
  NORTH_BEACH_RAMP,
  ROUNDABOUTS,
  TUNNEL_EXIT_POINTS,
  distanceToRoadCenterline,
  distanceToRoadNetwork,
  groundHeightAt,
  isPointInWater,
  isPointOnAnyRamp,
  isPoleOutsideRoads,
  isTreeLocationClear,
} from './terrainMath';
import {
  GalleryColliderRect,
  SchedulableVisitor,
  VisitorTargetSpot,
  assignNextVisitorTarget,
  countPausedArtworkWatchers,
  resolveVisitorPauseExpiry,
} from './visitorScheduler';

test('electric drive delivers maximum standstill punch and converges smoothly to 130 km/h', () => {
  assert.equal(CAR_MAX_CRUISE_SPEED_KMH, 130);
  const f0 = computeElectricTorqueFactor(0, CAR_MAX_CRUISE_SPEED_MS);
  const fMid = computeElectricTorqueFactor(CAR_MAX_CRUISE_SPEED_MS * 0.5, CAR_MAX_CRUISE_SPEED_MS);
  const fMax = computeElectricTorqueFactor(CAR_MAX_CRUISE_SPEED_MS, CAR_MAX_CRUISE_SPEED_MS);
  assert.equal(f0, 1);
  assert.ok(fMid > 0.45 && fMid < 0.7);
  assert.equal(fMax, 0);

  const launchForce = computeElectricDriveForce({
    forwardSpeedMs: 0,
    maxSpeedMs: CAR_MAX_CRUISE_SPEED_MS,
    baseForce: 2950,
    accelInput: 1,
  });
  const cruiseForce = computeElectricDriveForce({
    forwardSpeedMs: CAR_MAX_CRUISE_SPEED_MS * 0.9,
    maxSpeedMs: CAR_MAX_CRUISE_SPEED_MS,
    baseForce: 2950,
    accelInput: 1,
  });
  assert.equal(launchForce, 2950);
  assert.ok(cruiseForce > 0 && cruiseForce < launchForce * 0.3);
});

test('anti-bounce wheel downforce scales with speed and clamps non-ramp vertical spikes', () => {
  assert.equal(computeWheelDownforce(0, 4), 0);
  assert.equal(computeWheelDownforce(25, 0), 0);
  const dfSlow = computeWheelDownforce(10, 4);
  const dfFast = computeWheelDownforce(30, 4);
  assert.ok(dfFast > dfSlow);

  assert.equal(clampVerticalVelocitySpike(6.8, false), 3.5);
  assert.equal(clampVerticalVelocitySpike(2.1, false), 2.1);
  assert.equal(clampVerticalVelocitySpike(8.4, true), 8.4);
});

test('streetlamp hits cycle across 6 vivid saturated unique colors', () => {
  assert.equal(STREET_LAMP_COLORS.length, 6);
  assert.equal(new Set(STREET_LAMP_COLORS).size, 6);

  let color = nextStreetLampColor(0xffffff, false);
  assert.equal(color, STREET_LAMP_COLORS[0]);
  const seen: number[] = [color];
  for (let i = 1; i < 6; i++) {
    color = nextStreetLampColor(color, true);
    seen.push(color);
  }
  assert.equal(new Set(seen).size, 6);
  // Cycles back cleanly to first color
  assert.equal(nextStreetLampColor(color, true), STREET_LAMP_COLORS[0]);
});

test('trees stay >=7m from road centerlines and >=10m from tunnel exits, and poles stay off asphalt', () => {
  for (const exit of TUNNEL_EXIT_POINTS) {
    assert.equal(isTreeLocationClear(exit.x, exit.z), false);
    assert.equal(isTreeLocationClear(exit.x + 5, exit.z), false);
    assert.equal(isPoleOutsideRoads(exit.x, exit.z), false);
  }

  // Sample grid across the island to verify invariant on accepted tree & pole spots
  let clearTrees = 0;
  let clearPoles = 0;
  for (let x = -180; x <= 180; x += 20) {
    for (let z = -340; z <= 180; z += 20) {
      if (isTreeLocationClear(x, z)) {
        clearTrees++;
        assert.ok(distanceToRoadCenterline(x, z) >= 7.0);
        assert.ok(distanceToRoadNetwork(x, z).dist >= 3.0);
      }
      if (isPoleOutsideRoads(x, z, 1.8)) {
        clearPoles++;
        assert.ok(distanceToRoadNetwork(x, z).dist >= 1.8);
      }
    }
  }
  assert.ok(clearTrees > 10);
  assert.ok(clearPoles > 10);
});

test('superfluous non-intersection roundabouts removed and North beach ramp aims dry toward Blocco Monolith', () => {
  assert.equal(
    ROUNDABOUTS.some((r) => Math.hypot(r.x - 76, r.z - 146) < 6),
    false,
    'Bridge entry point (76,146) should not have a superfluous roundabout'
  );
  assert.equal(
    ROUNDABOUTS.some((r) => Math.hypot(r.x - 56, r.z - 12) < 6),
    false,
    'Mid-curve point (56,12) should not have a superfluous roundabout'
  );

  // North beach jump ramp sits on dry sand aligned on x=0 pointing straight north toward BLOCCO_MONOLITH_POS
  assert.equal(NORTH_BEACH_RAMP.x, BLOCCO_MONOLITH_POS.x);
  assert.equal(isPointInWater(NORTH_BEACH_RAMP.x, NORTH_BEACH_RAMP.zStart), false);
  assert.ok(groundHeightAt(NORTH_BEACH_RAMP.x, NORTH_BEACH_RAMP.zStart) > 0.25);
  assert.equal(isPointOnAnyRamp(NORTH_BEACH_RAMP.x, NORTH_BEACH_RAMP.centerZ), true);
});

test('museum visitor scheduler keeps >=1 visitor paused at an artwork and synchronizes couples', () => {
  const spots: VisitorTargetSpot[] = [
    { x: -4.2, z: 4.0, lookYaw: -Math.PI / 2, roomIdx: 1, isArtwork: true },
    { x: 4.2, z: -2.0, lookYaw: Math.PI / 2, roomIdx: 1, isArtwork: true },
    { x: -4.2, z: -12.0, lookYaw: -Math.PI / 2, roomIdx: 2, isArtwork: true },
    { x: 0.0, z: 16.5, lookYaw: 0, roomIdx: 0, isArtwork: false },
  ];
  const colliders: GalleryColliderRect[] = [];

  const makeVisitor = (x: number, z: number, extra?: Partial<SchedulableVisitor>): SchedulableVisitor => ({
    x,
    z,
    waypoints: [],
    waypointIdx: 0,
    targetLookYaw: 0,
    targetRoomIdx: 0,
    pauseTimer: 0,
    isAtArtwork: false,
    targetIsArtwork: false,
    pendingPauseDuration: 45,
    laneOffsetX: 0,
    ...extra,
  });

  const visitors: SchedulableVisitor[] = [
    makeVisitor(-4.2, 4.0, { pauseTimer: 4, isAtArtwork: true, targetIsArtwork: true, targetRoomIdx: 1 }),
    makeVisitor(0.0, 16.5, { pauseTimer: 2, isAtArtwork: false, targetIsArtwork: false, targetRoomIdx: 0 }),
    makeVisitor(-1.0, 14.0, { laneOffsetX: -0.6, pairFollowerIdx: 3 }),
    makeVisitor(-0.3, 14.0, { laneOffsetX: 0.2, pairLeaderIdx: 2 }),
  ];

  // Deterministic PRNG
  let seed = 42;
  const rng = () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
  };

  assignNextVisitorTarget(visitors, 2, spots, colliders, false, rng);
  assert.equal(visitors[3].targetRoomIdx, visitors[2].targetRoomIdx);
  assert.equal(visitors[3].pendingPauseDuration, visitors[2].pendingPauseDuration);
  assert.equal(visitors[3].targetLookYaw, visitors[2].targetLookYaw);

  // Simulate 250 steps of 2s each across pauses and arrivals
  for (let tick = 0; tick < 250; tick++) {
    for (let i = 0; i < visitors.length; i++) {
      const v = visitors[i];
      if (v.pauseTimer > 0) {
        v.pauseTimer = Math.max(0, v.pauseTimer - 2.0);
        if (v.pauseTimer <= 0) {
          resolveVisitorPauseExpiry(visitors, i, spots, colliders, rng);
        }
      } else if (v.waypoints.length > 0) {
        const dest = v.waypoints[v.waypoints.length - 1];
        v.x = dest.x;
        v.z = dest.z;
        v.waypoints = [];
        v.pauseTimer = v.pendingPauseDuration;
        v.isAtArtwork = v.targetIsArtwork;
      } else {
        assignNextVisitorTarget(visitors, i, spots, colliders, false, rng);
      }
    }
    assert.ok(
      countPausedArtworkWatchers(visitors) >= 1,
      `Invariant violated at tick ${tick}: zero paused artwork watchers`
    );
  }
});
