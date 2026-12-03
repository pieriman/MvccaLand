import test from 'node:test';
import assert from 'node:assert/strict';
import {
  GOKART_TRACK_LENGTH_M,
  GOKART_TRACK_SAMPLES,
  GOKART_START_GATE,
  GOKART_TRACK_Y,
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
import { applySoftJoypadCurve, computeCalibratedGyroSteer } from './controlCurves';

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

test('Go-Kart lap tracker requires all 3 intermediate checkpoints before completing a lap', () => {
  let state = createLapTrackerState(null);
  assert.equal(isInGokartZone(0, -220, GOKART_TRACK_Y), true);
  assert.equal(isInGokartZone(0, 10, 2.4), false);

  // Enter track zone and cross Start/Finish gate
  let step = stepLapTracker(state, 18, -182, 28, -182, GOKART_TRACK_Y, 0.25);
  state = step.state;
  assert.equal(state.inZone, true);
  assert.equal(state.lapRunning, true);
  assert.equal(step.event?.type, 'lap_started');

  // Checkpoint 1 & 2 visited, skipping Checkpoint 3 should NOT finish the lap
  const c1 = GOKART_TRACK_SAMPLES.find((p) => p.sNorm >= 0.24 && p.sNorm <= 0.30)!;
  const c2 = GOKART_TRACK_SAMPLES.find((p) => p.sNorm >= 0.50 && p.sNorm <= 0.56)!;
  const c3 = GOKART_TRACK_SAMPLES.find((p) => p.sNorm >= 0.76 && p.sNorm <= 0.82)!;

  step = stepLapTracker(state, c1.x - 1, c1.z, c1.x, c1.z, GOKART_TRACK_Y, 12);
  state = step.state;
  assert.equal(state.checkpoint1Visited, true);

  step = stepLapTracker(state, c2.x - 1, c2.z, c2.x, c2.z, GOKART_TRACK_Y, 12);
  state = step.state;
  assert.equal(state.checkpoint2Visited, true);

  // Premature gate crossing before checkpoint 3 must not count
  step = stepLapTracker(state, 20, -182, 27, -182, GOKART_TRACK_Y, 10);
  state = step.state;
  assert.equal(step.event, null);
  assert.equal(state.lapCount, 0);

  // Visit checkpoint 3 and cross Start/Finish
  step = stepLapTracker(state, c3.x - 1, c3.z, c3.x, c3.z, GOKART_TRACK_Y, 14);
  state = step.state;
  assert.equal(state.checkpoint3Visited, true);

  step = stepLapTracker(state, 20, -182, 27, -182, GOKART_TRACK_Y, 10);
  state = step.state;
  assert.equal(step.event?.type, 'lap_complete');
  assert.equal(step.event?.isNewBest, true);
  assert.equal(step.event?.coinsAwarded, 25);
  assert.equal(state.lapCount, 1);
  assert.ok(state.bestLapMs !== null && state.bestLapMs >= 48_000);
  assert.equal(formatLapTimeMs(state.bestLapMs).includes(':'), true);

  // Leaving Go-Kart zone hides active lap HUD while retaining bestLapMs
  step = stepLapTracker(state, 0, -170, 0, -140, 2.4, 1.0);
  state = step.state;
  assert.equal(state.inZone, false);
  assert.equal(state.lapRunning, false);
  assert.ok(state.bestLapMs !== null);
});

test('Go-Kart sand runoff traps surround outer corners and surface multipliers limit off-asphalt speeds', () => {
  const corner = GOKART_TRACK_SAMPLES.reduce((best, p) =>
    Math.abs(p.curvature) > Math.abs(best.curvature) ? p : best
  );
  // Centerline should never be sand runoff
  assert.equal(isInGokartRunoffSand(corner.x, corner.z), false);
  // 9.5m outside the outer edge of a sharp corner should be sand runoff
  const outSign = corner.curvature > 0 ? -1 : 1;
  const sandX = corner.x + corner.nx * outSign * 9.5;
  const sandZ = corner.z + corner.nz * outSign * 9.5;
  assert.equal(isInGokartRunoffSand(sandX, sandZ), true);

  assert.equal(getSurfaceSpeedMultiplier('road'), 1.0);
  assert.equal(getSurfaceSpeedMultiplier('sand'), 0.4);
  assert.equal(getSurfaceSpeedMultiplier('grass'), 0.6);
});

test('4 AI Go-Karts keep exact speed bands (~30s/lap pace), overtake cleanly, and recover after bump', () => {
  const expectedLapSeconds = GOKART_TRACK_LENGTH_M / GOKART_BASE_PACE_MS;
  assert.ok(
    expectedLapSeconds >= 29.0 && expectedLapSeconds <= 31.0,
    `Expected AI 100% lap time ~30s, got ${expectedLapSeconds.toFixed(2)}s`
  );
  const karts = createAiKartsState();
  assert.equal(karts.length, 4);

  // Simulate 14 seconds of racing
  for (let i = 0; i < 420; i++) {
    stepGokartAi(karts, 1 / 30, i / 30);
    for (const k of karts) {
      const pct = k.speedMs / GOKART_BASE_PACE_MS;
      assert.ok(
        pct >= k.minSpeedPct - 0.18 && pct <= k.maxSpeedPct + 0.02,
        `${k.name} speed pct ${pct.toFixed(2)} out of bounds`
      );
    }
  }

  // Simulate a direct player bump into Kart Rosso and verify lateral deflection + subsequent lane recovery
  const rosso = karts[0];
  const initialLane = rosso.laneOffset;
  const bump = applyPlayerBumpToKart(rosso, rosso.worldX - 1.1, rosso.worldZ - 1.1, 18, 12);
  assert.equal(bump.hit, true);
  assert.ok(rosso.recoveryTimer > 1.0);

  stepGokartAi(karts, 0.04, 15.0);
  assert.ok(Math.abs(rosso.laneOffset - initialLane) > 0.05, 'Kart should visibly deflect laterally after bump');

  for (let i = 0; i < 160; i++) {
    stepGokartAi(karts, 0.033, 15.0 + i * 0.033);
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

test('computeCalibratedGyroSteer honors zeroGamma calibration and deadzone', () => {
  assert.equal(computeCalibratedGyroSteer(10, 9), 0);
  const leftTilt = computeCalibratedGyroSteer(-20, 0);
  const rightTilt = computeCalibratedGyroSteer(20, 0);
  assert.ok(leftTilt > 0.3, `Tilting left should steer left (+), got ${leftTilt}`);
  assert.ok(rightTilt < -0.3, `Tilting right should steer right (-), got ${rightTilt}`);
});
