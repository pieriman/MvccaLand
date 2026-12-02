import test from 'node:test';
import assert from 'node:assert/strict';
import {
  FOOTBALL_BALL_COLORS,
  FOOTBALL_PITCH,
  detectFootballGoal,
  isInsideFootballPitch,
  pickNextBallColor,
} from './footballPitch';

test('FOOTBALL_PITCH goal height is strictly 1.5x giant ball diameter', () => {
  assert.equal(FOOTBALL_PITCH.ballDiameter, FOOTBALL_PITCH.ballRadius * 2);
  assert.ok(Math.abs(FOOTBALL_PITCH.goalHeight - FOOTBALL_PITCH.ballDiameter * 1.5) < 1e-6);
  assert.equal(FOOTBALL_PITCH.goalHeight, 6.6);
});

test('detectFootballGoal detects west and east goals accurately and ignores shots wide or over crossbar', () => {
  const cz = FOOTBALL_PITCH.centerZ;
  const cy = FOOTBALL_PITCH.groundY + 2.2;
  const westLine = FOOTBALL_PITCH.centerX - FOOTBALL_PITCH.lengthX * 0.5;
  const eastLine = FOOTBALL_PITCH.centerX + FOOTBALL_PITCH.lengthX * 0.5;

  // Inside center of pitch -> no goal
  assert.equal(detectFootballGoal(FOOTBALL_PITCH.centerX, cy, cz), null);

  // Across west goal line inside posts & under bar -> west
  assert.equal(detectFootballGoal(westLine - 0.9, cy, cz + 2.0), 'west');

  // Across east goal line inside posts & under bar -> east
  assert.equal(detectFootballGoal(eastLine + 1.1, cy, cz - 2.0), 'east');

  // Wide outside goal mouth -> null
  assert.equal(detectFootballGoal(westLine - 1.0, cy, cz + FOOTBALL_PITCH.goalWidth), null);

  // Over crossbar -> null
  assert.equal(
    detectFootballGoal(eastLine + 1.0, FOOTBALL_PITCH.groundY + FOOTBALL_PITCH.goalHeight + 1.2, cz),
    null
  );
});

test('pickNextBallColor chooses from the 6 primary/secondary colors and never repeats immediately', () => {
  assert.equal(FOOTBALL_BALL_COLORS.length, 6);
  let prev = FOOTBALL_BALL_COLORS[0];
  for (let i = 0; i < 40; i++) {
    const next = pickNextBallColor(prev, () => ((i * 37) % 100) / 100);
    assert.notEqual(next, prev);
    assert.equal(FOOTBALL_BALL_COLORS.includes(next), true);
    prev = next;
  }
});

test('isInsideFootballPitch respects bounds and padding', () => {
  assert.equal(isInsideFootballPitch(FOOTBALL_PITCH.centerX, FOOTBALL_PITCH.centerZ), true);
  assert.equal(isInsideFootballPitch(0, 0), false);
  assert.equal(
    isInsideFootballPitch(FOOTBALL_PITCH.centerX + FOOTBALL_PITCH.lengthX * 0.5 + 3, FOOTBALL_PITCH.centerZ, 4),
    true
  );
});
