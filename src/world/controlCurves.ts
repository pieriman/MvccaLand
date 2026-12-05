export interface SoftJoypadOutput {
  steer: number;
  throttle: number;
}

/**
 * Progressive quadratic response curve with radial soft deadzone so slight thumb
 * touches never snap the vehicle into full-speed turns or sudden acceleration.
 */
export function applySoftJoypadCurve(
  rawSteer: number,
  rawThrottle: number,
  deadzone = 0.14
): SoftJoypadOutput {
  const sx = Number.isFinite(rawSteer) ? rawSteer : 0;
  const sy = Number.isFinite(rawThrottle) ? rawThrottle : 0;
  const mag = Math.hypot(sx, sy);

  if (mag <= deadzone || mag < 1e-6) {
    return { steer: 0, throttle: 0 };
  }

  const clampedMag = Math.min(1, mag);
  const normalized = (clampedMag - deadzone) / Math.max(1e-6, 1 - deadzone);
  // Gentle quadratic blend: soft micro-control near center, full response at rim
  const curvedMag = normalized * normalized * 0.68 + normalized * 0.32;

  const scale = curvedMag / mag;
  return {
    steer: Math.max(-1, Math.min(1, sx * scale)),
    throttle: Math.max(-1, Math.min(1, sy * scale)),
  };
}

/**
 * Extracts signed "tilt right in degrees" from DeviceOrientationEvent (beta, gamma)
 * accounting for screen orientation angle (0, 90, 180, -90/270):
 *   - Positive value = user tilts phone to the RIGHT
 *   - Negative value = user tilts phone to the LEFT
 *
 * W3C DeviceOrientation axes:
 *   - Portrait (0°): +gamma when right edge tilts down
 *   - Portrait upside-down (180°): -gamma when right edge tilts down
 *   - Landscape-primary (90°, top of phone points LEFT): +beta when bottom (right side) tilts down
 *   - Landscape-secondary (-90° / 270°, top of phone points RIGHT): -beta when top (right side) tilts down
 */
export function extractOrientedTiltRightDeg(
  beta: number | null | undefined,
  gamma: number | null | undefined,
  orientationAngleDeg = 0
): number {
  const b = typeof beta === 'number' && Number.isFinite(beta) ? beta : 0;
  const g = typeof gamma === 'number' && Number.isFinite(gamma) ? gamma : 0;
  const norm = ((Math.round(orientationAngleDeg / 90) * 90) % 360 + 360) % 360;

  if (norm === 90) return b;
  if (norm === 270) return -b;
  if (norm === 180) return -g;
  return g;
}

/**
 * Converts signed right-tilt angle into calibrated engine steering [-1..1] around a user-zeroed center.
 * Engine convention (matching A/ArrowLeft = +1, D/ArrowRight = -1):
 *   - Tilt RIGHT (rawTiltRightDeg > zeroTiltDeg) => NEGATIVE steer (turns car RIGHT)
 *   - Tilt LEFT  (rawTiltRightDeg < zeroTiltDeg) => POSITIVE steer (turns car LEFT)
 * Includes default ±4° deadzone and smooth progressive quadratic curve.
 */
export function computeCalibratedGyroSteer(
  rawTiltRightDeg: number,
  zeroTiltDeg: number,
  maxTiltDeg = 30,
  deadzoneDeg = 4.0
): number {
  if (!Number.isFinite(rawTiltRightDeg) || !Number.isFinite(zeroTiltDeg)) return 0;
  const delta = rawTiltRightDeg - zeroTiltDeg;
  if (Math.abs(delta) <= deadzoneDeg) return 0;
  const effective = delta > 0 ? delta - deadzoneDeg : delta + deadzoneDeg;
  const norm = Math.max(-1, Math.min(1, -effective / Math.max(1, maxTiltDeg - deadzoneDeg)));
  const absN = Math.abs(norm);
  const curved = absN * absN * 0.58 + absN * 0.42;
  return Math.sign(norm) * curved;
}

/**
 * Smooth progressive steering ramp for digital arrow keys & smartphone ◄ ► buttons:
 * ramps smoothly into a turn so the car never snaps, and self-centers briskly on release.
 */
export function stepProgressiveSteering(
  current: number,
  target: number,
  dt: number,
  engageRate = 4.8,
  centerRate = 8.2
): number {
  const safeDt = Math.max(0, Math.min(0.1, dt));
  const rate =
    Math.abs(target) < 0.02
      ? centerRate
      : Math.sign(target) !== Math.sign(current) && Math.abs(current) > 0.05
        ? centerRate * 1.15
        : engageRate;
  const next = current + (target - current) * Math.min(1, safeDt * rate);
  return Math.abs(target) < 0.02 && Math.abs(next) < 0.015 ? 0 : Math.max(-1, Math.min(1, next));
}
