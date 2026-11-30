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
 * Converts device tilt gamma angle into calibrated steering [-1..1] around a user-zeroed center.
 */
export function computeCalibratedGyroSteer(
  rawGamma: number,
  zeroGamma: number,
  maxTiltDeg = 30,
  deadzoneDeg = 2.5
): number {
  if (!Number.isFinite(rawGamma) || !Number.isFinite(zeroGamma)) return 0;
  const delta = rawGamma - zeroGamma;
  if (Math.abs(delta) <= deadzoneDeg) return 0;
  const effective = delta > 0 ? delta - deadzoneDeg : delta + deadzoneDeg;
  const norm = Math.max(-1, Math.min(1, -effective / Math.max(1, maxTiltDeg - deadzoneDeg)));
  const absN = Math.abs(norm);
  const curved = absN * absN * 0.55 + absN * 0.45;
  return Math.sign(norm) * curved;
}
