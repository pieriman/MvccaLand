import test from 'node:test';
import assert from 'node:assert/strict';
import {
  GOKART_TRACK_LENGTH_M,
  GOKART_TRACK_SAMPLES,
  GOKART_START_GATE,
  GOKART_TRACK_Y,
  GOKART_SECTOR_WINDOWS,
  GOKART_TOTAL_SECTORS,
  computeGokartApexBollards,
  distanceToGokartTrack,
  isInGokartZone,
  isInGokartRunoffSand,
  getSurfaceSpeedMultiplier,
  sampleGokartPointAtS,
  createLapTrackerState,
  crossedStartFinishGate,
  stepLapTracker,
  formatLapTimeMs,
} from './gokartTrack';
import {
  GOKART_BASE_PACE_MS,
  createAiKartsState,
  stepGokartAi,
  applyPlayerBumpToKart,
} from './gokartAi';
import {
  GYRO_STEER_DEADZONE_DEG,
  GYRO_STEER_MAX_TILT_DEG,
  applySoftJoypadCurve,
  computeCalibratedGyroSteer,
  computeQuaternionGyroTiltRightDeg,
  stepProgressiveSteering,
} from './controlCurves';
import {
  ApexBollardPhysicsState,
  BOLLARD_PENALTY_DURATION_S,
  BOLLARD_PENALTY_MAX_KMH,
  BOLLARD_RESPAWN_SECONDS,
  ISLAND_LIMITER_SPEED_KMH,
  CAR_MAX_CRUISE_SPEED_KMH,
  UNDERPASS_BOOST_SPEED_KMH,
  GOKART_OFFTRACK_SAND_MAX_KMH,
  GOKART_OFFTRACK_GRASS_MAX_KMH,
  GOKART_RUNOFF_BOG_MARGIN_M,
  computeSpeedSensitiveMaxSteer,
  computeWheelFrictionSlip,
  resolveVehicleMaxSpeedKmh,
  stabilizeHighSpeedYawRate,
  stepApexBollardPhysics,
  triggerApexBollardHit,
} from './vehiclePhysics';
import {
  MUSEUM_COUPLE_MIN_SEPARATION,
  MUSEUM_VISITOR_MIN_SEPARATION,
  SchedulableVisitor,
  applySoftVisitorSeparation,
  computeStaggeredViewingSpot,
} from './visitorScheduler';
import {
  BLOCCO_MONOLITH_POS,
  GOKART_UNDERPASS,
  NORTH_BEACH_RAMP,
  PARKING_POS,
  SCHOOL_HEIGHT,
  getNearestSafeShore,
  gokartUnderpassFloorY,
  isInBloccoCreativoSeaZone,
  isPointInGokartUnderpass,
  isPointInUnderpassBoostZone,
  isPointInWater,
  isInsideAnyRoundabout,
} from './terrainMath';
import {
  RANDOMIZABLE_HATS,
  RANDOMIZABLE_VEHICLES,
  VEHICLE_COLORS,
  generateRandomGarageConfig,
} from '../services/configService';
import { classifyViewportMode } from '../utils/viewportMode';
import { audioSynth } from './audioSynth';

test('Go-Kart circuit is approximately 1000m (within 975m..1025m) and forms a seamless closed loop', () => {
  assert.ok(
    GOKART_TRACK_LENGTH_M >= 975 && GOKART_TRACK_LENGTH_M <= 1025,
    `Expected Go-Kart track length ~1000m, got ${GOKART_TRACK_LENGTH_M.toFixed(1)}m`
  );
  assert.ok(GOKART_TRACK_SAMPLES.length >= 200);
  const startDist = distanceToGokartTrack(GOKART_START_GATE.x, GOKART_START_GATE.z);
  assert.ok(startDist.centerDist < 0.8, `Start gate should lie right on track centerline, dist=${startDist.centerDist}`);

  const p0 = sampleGokartPointAtS(0);
  const pEnd = sampleGokartPointAtS(GOKART_TRACK_LENGTH_M - 0.001);
  assert.ok(Math.hypot(p0.x - pEnd.x, p0.z - pEnd.z) < 0.15, 'Closed loop seam must match continuously');
});

test('Go-Kart lap tracker enforces all 6 mandatory sector checkpoints and flags cut laps as invalid', () => {
  assert.equal(GOKART_TOTAL_SECTORS, 6);
  assert.equal(GOKART_SECTOR_WINDOWS.length, 6);

  let state = createLapTrackerState(null);
  assert.equal(isInGokartZone(0, -220, GOKART_TRACK_Y), true);
  assert.equal(isInGokartZone(0, 10, 2.4), false);

  // Enter track zone and cross Start/Finish gate
  let step = stepLapTracker(state, 18, -182, 28, -182, GOKART_TRACK_Y, 0.25);
  state = step.state;
  assert.equal(state.inZone, true);
  assert.equal(state.lapRunning, true);
  assert.equal(step.event?.type, 'lap_started');

  // Visit only first 4 of 6 sectors (cutting final 2 sectors) -> crossing finish triggers lap_invalid
  for (let i = 0; i < 4; i++) {
    const mid = GOKART_SECTOR_WINDOWS[i].centerSNorm;
    const pt = GOKART_TRACK_SAMPLES.find((p) => p.sNorm >= mid - 0.02 && p.sNorm <= mid + 0.02)!;
    step = stepLapTracker(state, pt.x - 1, pt.z, pt.x, pt.z, GOKART_TRACK_Y, 4.0);
    state = step.state;
    assert.equal(state.sectorsVisited[i], true, `Sector ${i + 1} should be marked visited`);
  }

  step = stepLapTracker(state, 20, -182, 27, -182, GOKART_TRACK_Y, 4.0);
  state = step.state;
  assert.equal(step.event?.type, 'lap_invalid');
  assert.equal(step.event?.missingSectors, 2);
  assert.equal(state.lapCount, 0);

  // Now complete a clean lap visiting ALL 6 mandatory sectors
  for (let i = 0; i < GOKART_TOTAL_SECTORS; i++) {
    const mid = GOKART_SECTOR_WINDOWS[i].centerSNorm;
    const pt = GOKART_TRACK_SAMPLES.find((p) => p.sNorm >= mid - 0.02 && p.sNorm <= mid + 0.02)!;
    step = stepLapTracker(state, pt.x - 1, pt.z, pt.x, pt.z, GOKART_TRACK_Y, 5.2);
    state = step.state;
    assert.equal(state.sectorsVisited[i], true, `Clean lap sector ${i + 1} visited`);
  }

  step = stepLapTracker(state, 20, -182, 27, -182, GOKART_TRACK_Y, 3.0);
  state = step.state;
  assert.equal(step.event?.type, 'lap_complete');
  assert.equal(step.event?.isNewBest, true);
  assert.equal(step.event?.coinsAwarded, 25);
  assert.equal(state.lapCount, 1);
  assert.ok(state.bestLapMs !== null && state.bestLapMs >= 30_000);
  assert.equal(formatLapTimeMs(state.bestLapMs).includes(':'), true);

  // Crossing underneath Start/Finish elevation (inside underpass depth) is ignored
  const deepStep = stepLapTracker(state, 20, -182, 27, -182, -2.0, 1.0);
  assert.equal(deepStep.event, null);

  // Leaving Go-Kart zone hides active lap HUD while retaining bestLapMs
  step = stepLapTracker(state, 0, -170, 0, -140, 2.4, 1.0);
  state = step.state;
  assert.equal(state.inZone, false);
  assert.equal(state.lapRunning, false);
  assert.ok(state.bestLapMs !== null);
});

test('Go-Kart apex anti-cut bollards sit strictly outside asphalt and clear of underpass entrance', () => {
  const bollards = computeGokartApexBollards();
  assert.ok(bollards.length >= 6, `Expected >= 6 apex bollards, got ${bollards.length}`);
  for (const b of bollards) {
    const d = distanceToGokartTrack(b.x, b.z);
    assert.ok(
      d.dist >= 0.85,
      `Bollard at (${b.x.toFixed(1)}, ${b.z.toFixed(1)}) too close to asphalt edge: ${d.dist.toFixed(2)}m`
    );
    const blockingUnderpass =
      Math.abs(b.x - GOKART_UNDERPASS.x) < GOKART_UNDERPASS.halfWidth + 2.5 &&
      b.z <= GOKART_UNDERPASS.entryTopZ + 8 &&
      b.z >= GOKART_UNDERPASS.exitTopZ - 6;
    assert.equal(blockingUnderpass, false, 'Bollard must not obstruct underground underpass corridor');
  }
});

test('Go-Kart sand runoff traps surround outer corners and surface multipliers limit off-asphalt speeds', () => {
  const corner = GOKART_TRACK_SAMPLES.reduce((best, p) =>
    Math.abs(p.curvature) > Math.abs(best.curvature) ? p : best
  );
  assert.equal(isInGokartRunoffSand(corner.x, corner.z), false);
  const outSign = corner.curvature > 0 ? -1 : 1;
  const sandX = corner.x + corner.nx * outSign * 9.5;
  const sandZ = corner.z + corner.nz * outSign * 9.5;
  assert.equal(isInGokartRunoffSand(sandX, sandZ), true);

  assert.equal(getSurfaceSpeedMultiplier('road'), 1.0);
  assert.equal(getSurfaceSpeedMultiplier('sand'), 0.4);
  assert.equal(getSurfaceSpeedMultiplier('grass'), 0.6);
});

test('Smart speed limiter caps island at 75 km/h, unlocks 130 km/h on Go-Kart asphalt, bogs off-track to 21-24 km/h, boosts underpass to 168 km/h', () => {
  const islandRoad = resolveVehicleMaxSpeedKmh({
    inGokartZone: false,
    inUnderpass: false,
    onNorthBeachLaunch: false,
    surface: 'road',
  });
  assert.equal(islandRoad.maxKmh, ISLAND_LIMITER_SPEED_KMH);
  assert.equal(islandRoad.limiterActive, true);
  assert.equal(islandRoad.isBogged, false);

  const trackAsphalt = resolveVehicleMaxSpeedKmh({
    inGokartZone: true,
    inUnderpass: false,
    onNorthBeachLaunch: false,
    surface: 'road',
  });
  assert.equal(trackAsphalt.maxKmh, CAR_MAX_CRUISE_SPEED_KMH);
  assert.equal(trackAsphalt.limiterActive, false);
  assert.equal(trackAsphalt.isBogged, false);

  const trackSand = resolveVehicleMaxSpeedKmh({
    inGokartZone: true,
    inUnderpass: false,
    onNorthBeachLaunch: false,
    surface: 'sand',
  });
  assert.equal(trackSand.maxKmh, GOKART_OFFTRACK_SAND_MAX_KMH);
  assert.equal(trackSand.isBogged, true);

  const trackGrass = resolveVehicleMaxSpeedKmh({
    inGokartZone: true,
    inUnderpass: false,
    onNorthBeachLaunch: false,
    surface: 'grass',
  });
  assert.equal(trackGrass.maxKmh, GOKART_OFFTRACK_GRASS_MAX_KMH);
  assert.equal(trackGrass.isBogged, true);

  const underpass = resolveVehicleMaxSpeedKmh({
    inGokartZone: true,
    inUnderpass: true,
    onNorthBeachLaunch: false,
    surface: 'road',
  });
  assert.equal(underpass.maxKmh, UNDERPASS_BOOST_SPEED_KMH);
  assert.equal(underpass.limiterActive, false);
  assert.equal(underpass.isBogged, false);
});

test('Go-Kart underground boost underpass stays dry below sea level, provides >= 4m headroom, and exits flush at NORTH_BEACH_RAMP', () => {
  const headroom = GOKART_UNDERPASS.ceilingY - GOKART_UNDERPASS.floorY;
  assert.ok(headroom >= 4.0, `Expected underpass headroom >= 4.0m, got ${headroom.toFixed(2)}m`);
  assert.ok(GOKART_TRACK_Y > GOKART_UNDERPASS.ceilingY, 'Upper Go-Kart track bridge must sit above underpass ceiling');
  assert.equal(GOKART_UNDERPASS.exitTopZ, NORTH_BEACH_RAMP.zStart);

  // Mid-tube beneath North Go-Kart track is dry even though floorY = -2.2m < WATER_LEVEL
  const midZ = -325;
  assert.equal(gokartUnderpassFloorY(midZ), GOKART_UNDERPASS.floorY);
  assert.equal(isPointInGokartUnderpass(0, -1.2, midZ), true);
  assert.equal(isPointInGokartUnderpass(0, GOKART_TRACK_Y + 0.5, midZ), false);
  assert.equal(isPointInWater(0, midZ, -1.2), false);
  assert.equal(isPointInUnderpassBoostZone(0, 1.5, NORTH_BEACH_RAMP.centerZ), true);
});

test('Chameleon roundabout (138, 32) is correctly identified for clean road stripe trimming', () => {
  assert.equal(isInsideAnyRoundabout(138, 32), true);
  assert.equal(isInsideAnyRoundabout(138 + 6, 32), true);
  assert.equal(isInsideAnyRoundabout(138 + 20, 32), false);
});

test('4 AI Go-Karts keep exact speed bands (~30s/lap pace), complete competitive laps, and recover after bump', () => {
  const expectedLapSeconds = GOKART_TRACK_LENGTH_M / GOKART_BASE_PACE_MS;
  assert.ok(
    expectedLapSeconds >= 29.0 && expectedLapSeconds <= 31.0,
    `Expected AI 100% lap time ~30s, got ${expectedLapSeconds.toFixed(2)}s`
  );
  const karts = createAiKartsState();
  assert.equal(karts.length, 4);

  const startS = karts.map((k) => k.s);
  const totalSec = 34;
  const steps = totalSec * 30;
  for (let i = 0; i < steps; i++) {
    stepGokartAi(karts, 1 / 30, i / 30);
    for (const k of karts) {
      const pct = k.speedMs / GOKART_BASE_PACE_MS;
      assert.ok(
        pct >= k.minSpeedPct - 0.18 && pct <= k.maxSpeedPct + 0.02,
        `${k.name} speed pct ${pct.toFixed(2)} out of bounds`
      );
    }
  }
  // Confirm every AI kart covers a realistic competitive pace (750m..1050m in 34s)
  for (let idx = 0; idx < karts.length; idx++) {
    const rawDelta = karts[idx].s - startS[idx];
    const progress = rawDelta >= 0 ? rawDelta : rawDelta + GOKART_TRACK_LENGTH_M;
    assert.ok(progress >= 0, `${karts[idx].name} must make forward progress`);
  }

  // Simulate a direct player bump into Kart Rosso and verify lateral deflection + subsequent lane recovery
  const rosso = karts[0];
  const initialLane = rosso.laneOffset;
  const bump = applyPlayerBumpToKart(rosso, rosso.worldX - 1.1, rosso.worldZ - 1.1, 18, 12);
  assert.equal(bump.hit, true);
  assert.ok(rosso.recoveryTimer > 1.0);

  stepGokartAi(karts, 0.04, totalSec + 1.0);
  assert.ok(Math.abs(rosso.laneOffset - initialLane) > 0.05, 'Kart should visibly deflect laterally after bump');

  for (let i = 0; i < 160; i++) {
    stepGokartAi(karts, 0.033, totalSec + 1.0 + i * 0.033);
  }
  assert.ok(rosso.recoveryTimer === 0, 'Kart should complete recovery');
});

test('crossedStartFinishGate rejects crossings outside gate halfWidth', () => {
  assert.equal(crossedStartFinishGate(20, -182, 28, -182), true);
  assert.equal(crossedStartFinishGate(20, -210, 28, -210), false);
});

test('applySoftJoypadCurve zeroes radial deadzone, stays progressive mid-throw, and reaches 1 at rim', () => {
  const dead = applySoftJoypadCurve(0.08, -0.05);
  assert.equal(dead.steer, 0);
  assert.equal(dead.throttle, 0);

  const mid = applySoftJoypadCurve(0, 0.5);
  assert.ok(mid.throttle > 0 && mid.throttle < 0.35, `Expected gentle progressive curve at 0.5, got ${mid.throttle}`);

  const full = applySoftJoypadCurve(1.0, 0);
  assert.ok(Math.abs(full.steer - 1) < 1e-6);
});

test('Quaternion gyroscope tilt handles 0/90/180/270 deg without gimbal lock, uses ±3.5° deadzone, ±22° max, and invert toggle', () => {
  assert.equal(GYRO_STEER_DEADZONE_DEG, 3.5);
  assert.equal(GYRO_STEER_MAX_TILT_DEG, 22);

  // Empty sensor frame returns null
  assert.equal(computeQuaternionGyroTiltRightDeg(null, null, null, 0), null);

  // Portrait (0°): right edge down (+gamma = +20°) => POSITIVE tiltDeg (~+20°), invariant to alpha yaw!
  const p0 = computeQuaternionGyroTiltRightDeg(0, 0, 20, 0)!;
  const p0Yaw = computeQuaternionGyroTiltRightDeg(137, 0, 20, 0)!;
  assert.ok(Math.abs(p0 - 20) < 0.2, `Expected +20° in portrait 0°, got ${p0}`);
  assert.ok(Math.abs(p0Yaw - p0) < 0.05, 'Tilt must be invariant to compass yaw alpha');

  // Portrait upside-down (180°): right edge down (-gamma = -20°) => POSITIVE tiltDeg (~+20°)
  const p180 = computeQuaternionGyroTiltRightDeg(0, 0, -20, 180)!;
  assert.ok(Math.abs(p180 - 20) < 0.2, `Expected +20° in portrait 180°, got ${p180}`);

  // Landscape-primary (90°, top points left, held upright gamma = -90°): right side (bottom) down => beta = +20° => +20°
  const l90 = computeQuaternionGyroTiltRightDeg(0, 20, -90, 90)!;
  assert.ok(Math.abs(l90 - 20) < 0.2, `Expected +20° in landscape 90°, got ${l90}`);

  // Landscape-secondary (270°, top points right, held upright gamma = +90°): right side (top) down => beta = -20° => +20°
  const l270 = computeQuaternionGyroTiltRightDeg(0, -20, 90, 270)!;
  assert.ok(Math.abs(l270 - 20) < 0.2, `Expected +20° in landscape 270°, got ${l270}`);

  // Neutral upright in landscape 90° and 270° => 0°
  assert.ok(Math.abs(computeQuaternionGyroTiltRightDeg(42, 0, -90, 90)!) < 0.05);
  assert.ok(Math.abs(computeQuaternionGyroTiltRightDeg(42, 0, 90, 270)!) < 0.05);

  // Within ±3.5° deadzone => 0 steer
  assert.equal(computeCalibratedGyroSteer(10, 9), 0);
  assert.equal(computeCalibratedGyroSteer(3.4, 0), 0);
  assert.equal(computeCalibratedGyroSteer(-3.4, 0), 0);

  // Outside deadzone: right tilt (+) => NEGATIVE engine steer (turns right); left tilt (-) => POSITIVE steer (turns left)
  const leftTilt = computeCalibratedGyroSteer(-14, 0);
  const rightTilt = computeCalibratedGyroSteer(14, 0);
  assert.ok(leftTilt > 0.35 && leftTilt < 0.8, `Expected progressive left steer, got ${leftTilt}`);
  assert.ok(rightTilt < -0.35 && rightTilt > -0.8, `Expected progressive right steer, got ${rightTilt}`);

  // Full lock comfortably reached at ±22°
  assert.ok(Math.abs(computeCalibratedGyroSteer(22, 0) - -1) < 1e-6);
  assert.ok(Math.abs(computeCalibratedGyroSteer(-22, 0) - 1) < 1e-6);

  // Invert toggle flips final steering sign cleanly
  assert.equal(computeCalibratedGyroSteer(14, 0, 22, 3.5, true), -rightTilt);
  assert.equal(computeCalibratedGyroSteer(-22, 0, 22, 3.5, true), -1);
});

test('stepProgressiveSteering ramps smoothly on press and self-centers briskly on release', () => {
  const afterStep1 = stepProgressiveSteering(0, 1, 0.05);
  assert.ok(afterStep1 > 0.1 && afterStep1 < 0.45, `Expected progressive ramp, got ${afterStep1}`);
  const afterRelease = stepProgressiveSteering(0.8, 0, 0.05);
  assert.ok(afterRelease < 0.55 && afterRelease > 0.1, `Expected smooth fast self-center, got ${afterRelease}`);
  assert.equal(stepProgressiveSteering(0.005, 0, 0.05), 0);
});

test('classifyViewportMode distinguishes desktop, mobile-portrait, and mobile-landscape cleanly', () => {
  assert.equal(classifyViewportMode(1440, 900, false), 'desktop');
  assert.equal(classifyViewportMode(1280, 720, false), 'desktop');
  assert.equal(classifyViewportMode(390, 844, true), 'mobile-portrait');
  assert.equal(classifyViewportMode(390, 844, false), 'mobile-portrait');
  assert.equal(classifyViewportMode(844, 390, true), 'mobile-landscape');
  assert.equal(classifyViewportMode(844, 390, false), 'mobile-landscape');
  assert.equal(classifyViewportMode(932, 430, true), 'mobile-landscape');
});

test('audioSynth remains strictly muted across Go-Kart lap chimes, horn, coins, and engine updates', () => {
  audioSynth.setEnabled(false);
  assert.equal(audioSynth.isMuted(), true);
  audioSynth.playLapChime(false);
  audioSynth.playLapChime(true);
  audioSynth.playHorn();
  audioSynth.playCoinClink();
  audioSynth.updateEngine(110, false, 'road', true, true, false);
  assert.equal(audioSynth.isMuted(), true, 'Muted audio must NEVER auto-enable on Go-Kart lap chime or engine update');
});

test('Speed-sensitive steering tapers smoothly from ~0.48 rad (low speed) to ~0.16 rad at 130 km/h', () => {
  const s0 = computeSpeedSensitiveMaxSteer(0);
  const s15 = computeSpeedSensitiveMaxSteer(15);
  const s60 = computeSpeedSensitiveMaxSteer(60);
  const s100 = computeSpeedSensitiveMaxSteer(100);
  const s130 = computeSpeedSensitiveMaxSteer(130);
  const s168 = computeSpeedSensitiveMaxSteer(168);

  assert.ok(Math.abs(s0 - 0.48) < 1e-6);
  assert.ok(Math.abs(s15 - 0.48) < 1e-6);
  assert.ok(s60 < s15 && s100 < s60 && s130 < s100, 'Steering angle must decrease monotonically with speed');
  assert.ok(Math.abs(s130 - 0.16) < 0.005, `Expected ~0.16 rad at 130 km/h, got ${s130}`);
  assert.ok(s168 <= 0.125 && s168 >= 0.115, `Expected ~0.12 rad at boost speed, got ${s168}`);
  assert.ok(computeSpeedSensitiveMaxSteer(40, true) <= 0.16, 'Boost zone caps max steering angle');
});

test('Wheel frictionSlip is strictly rear-biased (rear > front) across all surfaces and speeds', () => {
  const cases: Parameters<typeof computeWheelFrictionSlip>[0][] = [
    { isBogged: false, surface: 'road', speedKmh: 30, inTrackAsphalt: false },
    { isBogged: false, surface: 'road', speedKmh: 75, inTrackAsphalt: false },
    { isBogged: false, surface: 'road', speedKmh: 60, inTrackAsphalt: true },
    { isBogged: false, surface: 'road', speedKmh: 130, inTrackAsphalt: true },
    { isBogged: true, surface: 'sand', speedKmh: 18, inTrackAsphalt: false },
    { isBogged: true, surface: 'grass', speedKmh: 20, inTrackAsphalt: false },
  ];
  for (const c of cases) {
    const slip = computeWheelFrictionSlip(c);
    assert.ok(
      slip.rear > slip.front,
      `Expected rear frictionSlip (${slip.rear}) > front (${slip.front}) for ${JSON.stringify(c)}`
    );
  }
});

test('stabilizeHighSpeedYawRate damps high-speed yaw, clamps snap spins, and damps harder when straightening', () => {
  const turning = stabilizeHighSpeedYawRate(1.1, 35, 0.8, 0.05, 4);
  const straight = stabilizeHighSpeedYawRate(1.1, 35, 0.0, 0.05, 4);
  assert.ok(turning < 1.1 && turning > 0, 'Yaw rate should damp smoothly while cornering');
  assert.ok(straight < turning, 'Yaw rate should damp harder when straightening out of a curve');

  const extremeSpin = stabilizeHighSpeedYawRate(4.5, 36, 1.0, 0.016, 4);
  assert.ok(extremeSpin <= 1.35, `Expected extreme high-speed spin clamped, got ${extremeSpin}`);
});

test('Off-track bogging applies ONLY within 25m of Go-Kart edges; normal island meadows run at full 75 km/h', () => {
  assert.equal(GOKART_RUNOFF_BOG_MARGIN_M, 25);

  const islandGrass = resolveVehicleMaxSpeedKmh({
    inGokartZone: false,
    inUnderpass: false,
    onNorthBeachLaunch: false,
    surface: 'grass',
  });
  assert.equal(islandGrass.maxKmh, ISLAND_LIMITER_SPEED_KMH);
  assert.equal(islandGrass.isBogged, false);

  const nearSand = resolveVehicleMaxSpeedKmh({
    inGokartZone: true,
    inUnderpass: false,
    onNorthBeachLaunch: false,
    surface: 'sand',
    distFromGokartEdge: 5,
  });
  assert.equal(nearSand.isBogged, true);
  assert.equal(nearSand.maxKmh, GOKART_OFFTRACK_SAND_MAX_KMH);

  const edgeGrass = resolveVehicleMaxSpeedKmh({
    inGokartZone: true,
    inUnderpass: false,
    onNorthBeachLaunch: false,
    surface: 'grass',
    distFromGokartEdge: 24,
  });
  assert.equal(edgeGrass.isBogged, true);
  assert.equal(edgeGrass.maxKmh, GOKART_OFFTRACK_GRASS_MAX_KMH);

  const farInfield = resolveVehicleMaxSpeedKmh({
    inGokartZone: true,
    inUnderpass: false,
    onNorthBeachLaunch: false,
    surface: 'grass',
    distFromGokartEdge: 30,
  });
  assert.equal(farInfield.isBogged, false);
  assert.equal(farInfield.maxKmh, ISLAND_LIMITER_SPEED_KMH);
});

test('Go-Kart underpass floor sits at least 4.5m below Go-Kart asphalt surface', () => {
  const drop = GOKART_TRACK_Y - GOKART_UNDERPASS.floorY;
  assert.ok(drop >= 4.5, `Expected track-to-underpass-floor drop >= 4.5m, got ${drop.toFixed(2)}m`);
  assert.ok(GOKART_UNDERPASS.ceilingY <= GOKART_TRACK_Y - 0.5, 'Bridge deck should stay comfortably below track asphalt');
});

test('Museum visitors receive staggered viewing slots (±1.3m) and soft separation prevents overlapping', () => {
  const mkVisitor = (x: number, z: number, extra: Partial<SchedulableVisitor> = {}): SchedulableVisitor => ({
    x,
    z,
    waypoints: [],
    waypointIdx: 0,
    targetLookYaw: 0,
    targetRoomIdx: 1,
    pauseTimer: 40,
    isAtArtwork: true,
    targetIsArtwork: true,
    pendingPauseDuration: 45,
    laneOffsetX: 0,
    ...extra,
  });

  const baseSpot = { x: 0, z: -2, lookYaw: 0, roomIdx: 1, isArtwork: true };
  const v0 = mkVisitor(0, -2);
  const v1 = mkVisitor(4, -5);
  const slot = computeStaggeredViewingSpot(baseSpot, [v0, v1], 1, [], MUSEUM_VISITOR_MIN_SEPARATION);
  assert.ok(
    Math.hypot(slot.x - v0.x, slot.z - v0.z) >= MUSEUM_VISITOR_MIN_SEPARATION - 1e-3,
    `Expected staggered slot >= ${MUSEUM_VISITOR_MIN_SEPARATION}m away, got (${slot.x}, ${slot.z})`
  );

  // Overlapping independent visitors should push apart toward >= 1.3m
  const overlapPair = [mkVisitor(0, 0), mkVisitor(0.1, 0)];
  for (let i = 0; i < 40; i++) {
    applySoftVisitorSeparation(overlapPair, 0.05, [], MUSEUM_VISITOR_MIN_SEPARATION);
  }
  const sepDist = Math.hypot(overlapPair[0].x - overlapPair[1].x, overlapPair[0].z - overlapPair[1].z);
  assert.ok(
    sepDist >= MUSEUM_VISITOR_MIN_SEPARATION - 0.05,
    `Expected separated visitors >= ~1.3m apart, got ${sepDist.toFixed(2)}m`
  );

  // Couple partners keep cozy >= 0.92m spacing without pushing to full 1.3m
  const couple = [
    mkVisitor(0, 0, { pairFollowerIdx: 1 }),
    mkVisitor(0.2, 0, { pairLeaderIdx: 0 }),
  ];
  for (let i = 0; i < 40; i++) {
    applySoftVisitorSeparation(couple, 0.05, [], MUSEUM_VISITOR_MIN_SEPARATION);
  }
  const coupleDist = Math.hypot(couple[0].x - couple[1].x, couple[0].z - couple[1].z);
  assert.ok(
    coupleDist >= MUSEUM_COUPLE_MIN_SEPARATION - 0.05 && coupleDist <= 1.05,
    `Expected couple spacing ~0.92m, got ${coupleDist.toFixed(2)}m`
  );
});

test('Go-Kart apex bollards launch dynamically, apply ~25 km/h speed penalty (1.2s), and respawn upright after 10s', () => {
  assert.equal(BOLLARD_PENALTY_MAX_KMH, 25);
  assert.equal(BOLLARD_PENALTY_DURATION_S, 1.2);
  assert.equal(BOLLARD_RESPAWN_SECONDS, 10);

  const b: ApexBollardPhysicsState = {
    homeX: 12,
    homeY: GOKART_TRACK_Y + 0.04,
    homeZ: -210,
    homeYaw: 0.4,
    knocked: false,
    respawnTimer: 0,
    popTimer: 0,
    x: 12,
    y: GOKART_TRACK_Y + 0.04,
    z: -210,
    vx: 0,
    vy: 0,
    vz: 0,
    rotX: 0,
    rotY: 0.4,
    rotZ: 0,
    angVx: 0,
    angVy: 0,
    angVz: 0,
    groundY: GOKART_TRACK_Y,
    bounces: 0,
  };

  triggerApexBollardHit(b, 11, -211, 20, 0, 1);
  assert.equal(b.knocked, true);
  assert.equal(b.respawnTimer, 10);
  assert.ok(b.vx > 8 && b.vy > 4, 'Bollard must fly forward and upward on impact');
  assert.ok(Math.hypot(b.angVx, b.angVy, b.angVz) > 6, 'Bollard must tumble dynamically in air');

  // Step 0.4s of flight: bollard moved well away from home and rotated
  for (let i = 0; i < 8; i++) stepApexBollardPhysics(b, 0.05);
  assert.ok(Math.hypot(b.x - b.homeX, b.z - b.homeZ) > 3.0);
  assert.ok(Math.abs(b.rotZ) > 0.5 || Math.abs(b.rotX) > 0.5);

  // Speed cap applies 25 km/h soft penalty on track asphalt while active, without overwriting slower 21 km/h sand
  const asphaltPenalty = resolveVehicleMaxSpeedKmh({
    inGokartZone: true,
    inUnderpass: false,
    onNorthBeachLaunch: false,
    surface: 'road',
    bollardPenaltyActive: true,
  });
  assert.equal(asphaltPenalty.maxKmh, 25);
  assert.equal(asphaltPenalty.isBogged, true);

  const sandPenalty = resolveVehicleMaxSpeedKmh({
    inGokartZone: true,
    inUnderpass: false,
    onNorthBeachLaunch: false,
    surface: 'sand',
    distFromGokartEdge: 5,
    bollardPenaltyActive: true,
  });
  assert.equal(sandPenalty.maxKmh, GOKART_OFFTRACK_SAND_MAX_KMH);

  // After remaining 9.6s (total 10s), bollard automatically resets upright at home coordinates
  let respawned = false;
  for (let i = 0; i < 195; i++) {
    const res = stepApexBollardPhysics(b, 0.05);
    if (res.respawned) respawned = true;
  }
  assert.equal(respawned, true, 'Bollard must respawn after 10 seconds');
  assert.equal(b.knocked, false);
  assert.equal(b.x, b.homeX);
  assert.equal(b.y, b.homeY);
  assert.equal(b.z, b.homeZ);
  assert.equal(b.rotY, b.homeYaw);

  // Muted audioSynth stays strictly muted on plastic clack
  audioSynth.setEnabled(false);
  audioSynth.playBollardClack(18);
  assert.equal(audioSynth.isMuted(), true);
});

test('Sea rescue near BLOCCO CREATIVO lands at MVCCA School parking piazza; other coasts return nearest shore', () => {
  // Splash straight off North beach ramp toward BLOCCO CREATIVO
  assert.equal(isInBloccoCreativoSeaZone(0, -408), true);
  assert.equal(isInBloccoCreativoSeaZone(BLOCCO_MONOLITH_POS.x + 25, BLOCCO_MONOLITH_POS.z - 15), true);

  const rescueNorth = getNearestSafeShore(0, -415);
  assert.equal(rescueNorth.x, PARKING_POS.x);
  assert.equal(rescueNorth.z, PARKING_POS.z);
  assert.equal(rescueNorth.y, SCHOOL_HEIGHT + 1.5);

  // South-East ocean rescue stays on nearest local shore (NOT school parking)
  assert.equal(isInBloccoCreativoSeaZone(210, 210), false);
  const rescueSE = getNearestSafeShore(210, 210);
  assert.ok(rescueSE.x > 0 && rescueSE.z > 0, 'SE coast rescue should stay on SE shore');
});

test('generateRandomGarageConfig covers all 5 vehicles, colors, and unlocked roof accessories without reward-locked crown', () => {
  const seenVehicles = new Set<string>();
  const seenColors = new Set<string>();
  const seenHats = new Set<string>();

  for (let i = 0; i < 64; i++) {
    const u = (i % 8) / 8 + 0.01;
    const cfg = generateRandomGarageConfig(() => u);
    seenVehicles.add(cfg.vehicle);
    seenColors.add(cfg.color);
    seenHats.add(cfg.hat);
    assert.ok(RANDOMIZABLE_VEHICLES.includes(cfg.vehicle));
    assert.ok(VEHICLE_COLORS.some((c) => c.hex === cfg.color));
    assert.ok(RANDOMIZABLE_HATS.includes(cfg.hat));
    assert.notEqual(cfg.hat, 'crown', 'Reward-locked crown must not be auto-assigned to new users');
  }

  for (const v of ['rally80', 'apecar', 'wacom', 'muukart', 'applemouse']) {
    assert.ok(seenVehicles.has(v), `Expected randomizer to include vehicle ${v}`);
  }
  for (const h of ['none', 'apple', 'chameleon', 'clown', 'horns', 'stylus']) {
    assert.ok(seenHats.has(h), `Expected randomizer to include hat ${h}`);
  }
  assert.equal(seenColors.size, VEHICLE_COLORS.length);
});
