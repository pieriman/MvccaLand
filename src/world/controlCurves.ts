import * as THREE from 'three';

export interface SoftJoypadOutput {
  steer: number;
  throttle: number;
}

/** Default soft deadzone (±3.5°) for quaternion gyroscope steering. */
export const GYRO_STEER_DEADZONE_DEG = 3.5;
/** Comfortable full-lock steering angle (±22°) for both portrait and landscape driving. */
export const GYRO_STEER_MAX_TILT_DEG = 22.0;

// Reusable scratch math objects to keep deviceorientation handler zero-allocation
const _gyroEuler = new THREE.Euler();
const _gyroQuat = new THREE.Quaternion();
const _gyroScreenFix = new THREE.Quaternion(-Math.sqrt(0.5), 0, 0, Math.sqrt(0.5));
const _gyroOrientQuat = new THREE.Quaternion();
const _gyroZAxis = new THREE.Vector3(0, 0, 1);
const _gyroScreenRight = new THREE.Vector3();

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
 * Gimbal-lock-free signed steering-wheel tilt in degrees computed via Three.js Quaternions
 * compensated for `window.screen.orientation?.angle || 0` (0°, 90°, 180°, 270°):
 *   - Tilting the screen clockwise like a steering wheel to the RIGHT lowers `screenRight.y` (< 0)
 *     -> returns POSITIVE `tiltDeg` (steer RIGHT).
 *   - Tilting to the LEFT raises `screenRight.y` (> 0)
 *     -> returns NEGATIVE `tiltDeg` (steer LEFT).
 *   - Returns `null` when the browser emits an empty sensor frame (`beta` and `gamma` null/NaN).
 *   - If `alpha` is null (devices without magnetometer), defaults to 0 because vertical `screenRight.y`
 *     is mathematically invariant to world-Y yaw rotation.
 */
export function computeQuaternionGyroTiltRightDeg(
  alpha: number | null | undefined,
  beta: number | null | undefined,
  gamma: number | null | undefined,
  orientationAngleDeg = 0
): number | null {
  const hasBeta = typeof beta === 'number' && Number.isFinite(beta);
  const hasGamma = typeof gamma === 'number' && Number.isFinite(gamma);
  if (!hasBeta || !hasGamma) return null;

  const a = typeof alpha === 'number' && Number.isFinite(alpha) ? alpha : 0;
  const orientRad = THREE.MathUtils.degToRad(
    Number.isFinite(orientationAngleDeg) ? orientationAngleDeg : 0
  );

  _gyroEuler.set(
    THREE.MathUtils.degToRad(beta),
    THREE.MathUtils.degToRad(a),
    -THREE.MathUtils.degToRad(gamma),
    'YXZ'
  );
  _gyroQuat.setFromEuler(_gyroEuler);
  _gyroQuat.multiply(_gyroScreenFix);
  _gyroOrientQuat.setFromAxisAngle(_gyroZAxis, -orientRad);
  _gyroQuat.multiply(_gyroOrientQuat);

  _gyroScreenRight.set(1, 0, 0).applyQuaternion(_gyroQuat);
  return THREE.MathUtils.radToDeg(Math.asin(THREE.MathUtils.clamp(-_gyroScreenRight.y, -1, 1)));
}

/**
 * Convenience wrapper matching legacy signature (delegates to quaternion calculation with alpha = 0).
 */
export function extractOrientedTiltRightDeg(
  beta: number | null | undefined,
  gamma: number | null | undefined,
  orientationAngleDeg = 0
): number {
  return computeQuaternionGyroTiltRightDeg(0, beta, gamma, orientationAngleDeg) ?? 0;
}

/**
 * Converts signed right-tilt angle (degrees) into calibrated engine steering [-1..1]
 * around an optional user-zeroed center (`zeroTiltDeg = 0` is true physical horizon).
 *
 * Engine convention (matching A/ArrowLeft = +1, D/ArrowRight = -1):
 *   - Tilt RIGHT (`rawTiltRightDeg > zeroTiltDeg`) => NEGATIVE steer (turns car RIGHT from chase cam)
 *   - Tilt LEFT  (`rawTiltRightDeg < zeroTiltDeg`) => POSITIVE steer (turns car LEFT from chase cam)
 *   - `inverted = true` flips the final sign for player preference (`⇄ Inverti`).
 *
 * Default soft deadzone: ±3.5°, comfortable full lock: ±22°, smooth progressive curve.
 */
export function computeCalibratedGyroSteer(
  rawTiltRightDeg: number,
  zeroTiltDeg = 0,
  maxTiltDeg = GYRO_STEER_MAX_TILT_DEG,
  deadzoneDeg = GYRO_STEER_DEADZONE_DEG,
  inverted = false
): number {
  if (!Number.isFinite(rawTiltRightDeg) || !Number.isFinite(zeroTiltDeg)) return 0;
  const delta = rawTiltRightDeg - zeroTiltDeg;
  if (Math.abs(delta) <= deadzoneDeg) return 0;

  const effective = delta > 0 ? delta - deadzoneDeg : delta + deadzoneDeg;
  const span = Math.max(1, maxTiltDeg - deadzoneDeg);
  const norm = Math.max(-1, Math.min(1, -effective / span));
  const absN = Math.abs(norm);
  // Smooth progressive curve: gentle near center, confident lock at ±22°
  const curved = absN * absN * 0.56 + absN * 0.44;
  const signed = Math.sign(norm) * curved;
  return inverted ? -signed : signed;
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
