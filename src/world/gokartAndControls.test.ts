import test from 'node:test';
import assert from 'node:assert/strict';
import {
  GOKART_TRACK_LENGTH_M,
  GOKART_TRACK_SAMPLES,
  GOKART_START_GATE,
  GOKART_TRACK_Y,
  distanceToGokartTrack,
  isInGokartZone,
  createLapTrackerState,
  crossedStartFinishGate,
  stepLapTracker,
  formatLapTimeMs,
} from './gokartTrack';
import { applySoftJoypadCurve, computeCalibratedGyroSteer } from './controlCurves';

test('Go-Kart circuit is approximately 1000m (within 975m..1025m) and forms a smooth closed loop', () => {
  assert.ok(
    GOKART_TRACK_LENGTH_M >= 975 && GOKART_TRACK_LENGTH_M <= 1025,
    `Expected Go-Kart track length ~1000m, got ${GOKART_TRACK_LENGTH_M.toFixed(1)}m`
  );
  assert.ok(GOKART_TRACK_SAMPLES.length >= 200);
  const startDist = distanceToGokartTrack(GOKART_START_GATE.x, GOKART_START_GATE.z);
  assert.ok(startDist.centerDist < 0.8, `Start gate should lie right on track centerline, dist=${startDist.centerDist}`);
});

test('Go-Kart lap tracker starts on gate crossing, completes after sectors 1 & 2, awards coins, and hides when leaving zone', () => {
  let state = createLapTrackerState(null);
  assert.equal(isInGokartZone(0, -220, GOKART_TRACK_Y), true);
  assert.equal(isInGokartZone(0, 10, 2.4), false);

  // Enter track zone and cross Start/Finish gate
  let step = stepLapTracker(state, 18, -182, 28, -182, GOKART_TRACK_Y, 0.25);
  state = step.state;
  assert.equal(state.inZone, true);
  assert.equal(state.lapRunning, true);
  assert.equal(step.event?.type, 'lap_started');

  // Drive through sector 1 and sector 2 samples
  const s1 = GOKART_TRACK_SAMPLES.find((p) => p.sNorm >= 0.35 && p.sNorm <= 0.42)!;
  const s2 = GOKART_TRACK_SAMPLES.find((p) => p.sNorm >= 0.64 && p.sNorm <= 0.72)!;

  step = stepLapTracker(state, s1.x - 1, s1.z, s1.x, s1.z, GOKART_TRACK_Y, 18);
  state = step.state;
  assert.equal(state.sector1Visited, true);

  step = stepLapTracker(state, s2.x - 1, s2.z, s2.x, s2.z, GOKART_TRACK_Y, 18);
  state = step.state;
  assert.equal(state.sector2Visited, true);

  // Cross Start/Finish to finish Lap 1
  step = stepLapTracker(state, 20, -182, 27, -182, GOKART_TRACK_Y, 12);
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
