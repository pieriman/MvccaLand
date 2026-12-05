export const ISLAND_LIMITER_SPEED_KMH = 75;
export const ISLAND_LIMITER_SPEED_MS = ISLAND_LIMITER_SPEED_KMH / 3.6; // ~20.833 m/s

export const CAR_MAX_CRUISE_SPEED_KMH = 130;
export const CAR_MAX_CRUISE_SPEED_MS = CAR_MAX_CRUISE_SPEED_KMH / 3.6; // ~36.111 m/s

export const UNDERPASS_BOOST_SPEED_KMH = 168;
export const UNDERPASS_BOOST_SPEED_MS = UNDERPASS_BOOST_SPEED_KMH / 3.6; // ~46.667 m/s

export const GOKART_OFFTRACK_SAND_MAX_KMH = 21;
export const GOKART_OFFTRACK_GRASS_MAX_KMH = 24;

export interface SpeedCapQuery {
  inGokartZone: boolean;
  inUnderpass: boolean;
  onNorthBeachLaunch: boolean;
  surface: 'road' | 'parking' | 'sand' | 'grass' | 'wheat' | 'water' | 'pond';
  driveSpeedScale?: number;
  turboActive?: boolean;
}

/**
 * Resolves the effective top speed (km/h) enforcing:
 *  - Island / normal roads: 75 km/h smart speed limiter (scaled by off-road surface factor)
 *  - Go-Kart circuit asphalt: uncapped 130 km/h (full electric power!)
 *  - Go-Kart off-track grass/sand: heavy bogging down to 21–24 km/h to block corner cutting
 *  - Go-Kart center underground boost underpass & beach launch ramp: 168 km/h launch runway
 */
export function resolveVehicleMaxSpeedKmh({
  inGokartZone,
  inUnderpass,
  onNorthBeachLaunch,
  surface,
  driveSpeedScale = 1,
  turboActive = false,
}: SpeedCapQuery): { maxKmh: number; limiterActive: boolean; isBogged: boolean } {
  const scale = Math.max(0.5, driveSpeedScale);
  const turboMult = turboActive ? 1.18 : 1.0;

  if (inUnderpass || onNorthBeachLaunch) {
    return {
      maxKmh: UNDERPASS_BOOST_SPEED_KMH * scale * (turboActive ? 1.08 : 1.0),
      limiterActive: false,
      isBogged: false,
    };
  }

  if (inGokartZone) {
    if (surface === 'sand') {
      return { maxKmh: GOKART_OFFTRACK_SAND_MAX_KMH, limiterActive: false, isBogged: true };
    }
    if (surface === 'grass' || surface === 'wheat') {
      return { maxKmh: GOKART_OFFTRACK_GRASS_MAX_KMH, limiterActive: false, isBogged: true };
    }
    if (surface === 'water' || surface === 'pond') {
      return { maxKmh: 18, limiterActive: false, isBogged: true };
    }
    return {
      maxKmh: CAR_MAX_CRUISE_SPEED_KMH * scale * turboMult,
      limiterActive: false,
      isBogged: false,
    };
  }

  // Normal island driving: smart 75 km/h speed limiter for relaxed controllable cruising
  const islandOffroadMult =
    surface === 'sand' ? 0.58 : surface === 'grass' || surface === 'wheat' ? 0.78 : surface === 'water' || surface === 'pond' ? 0.45 : 1.0;
  return {
    maxKmh: ISLAND_LIMITER_SPEED_KMH * scale * islandOffroadMult * turboMult,
    limiterActive: true,
    isBogged: false,
  };
}

export interface ElectricDriveParams {
  forwardSpeedMs: number;
  maxSpeedMs: number;
  baseForce: number;
  accelInput: number;
  turboMult?: number;
  surfaceMult?: number;
}

/**
 * Decaying electric torque curve: maximum immediate punch at standstill (1.0),
 * smoothly tapering off with `pow(1 - v / vmax, 0.75)` as speed nears maxSpeedMs (~130 km/h).
 */
export function computeElectricTorqueFactor(speedMs: number, maxSpeedMs: number): number {
  if (maxSpeedMs <= 0) return 0;
  const ratio = Math.max(0, Math.min(1, Math.abs(speedMs) / maxSpeedMs));
  return Math.pow(1 - ratio, 0.75);
}

/**
 * Computes signed RaycastVehicle wheel force magnitude along local forward axis.
 * Positive returned magnitude pushes vehicle forward along local +Z.
 */
export function computeElectricDriveForce({
  forwardSpeedMs,
  maxSpeedMs,
  baseForce,
  accelInput,
  turboMult = 1.0,
  surfaceMult = 1.0,
}: ElectricDriveParams): number {
  if (Math.abs(accelInput) < 0.01) return 0;
  const effMax = Math.max(4, maxSpeedMs * surfaceMult * (turboMult > 1.01 ? 1.25 : 1.0));

  if (accelInput > 0) {
    // Immediate standstill punch if reversing or rolling slow, fading smoothly to 0 near max speed
    const forwardMag = Math.max(0, forwardSpeedMs);
    const factor = computeElectricTorqueFactor(forwardMag, effMax);
    const offRoadDamp = surfaceMult < 0.99 ? 0.65 + 0.35 * surfaceMult : 1.0;
    return accelInput * baseForce * turboMult * factor * offRoadDamp;
  }

  // Braking when moving forward (> 1.5 m/s) or smooth electric reverse up to 45% top speed
  if (forwardSpeedMs > 1.5) {
    return accelInput * baseForce * 1.15;
  }
  const revMax = effMax * 0.45;
  const revMag = Math.max(0, -forwardSpeedMs);
  const revFactor = computeElectricTorqueFactor(revMag, revMax);
  return accelInput * baseForce * 0.85 * revFactor;
}

/**
 * Subtle speed-proportional aerodynamic downforce on grounded wheels to eliminate high-speed bounce.
 */
export function computeWheelDownforce(horizSpeedMs: number, wheelsOnGround: number): number {
  if (wheelsOnGround <= 0 || horizSpeedMs <= 0.5) return 0;
  const wheelShare = Math.min(1, wheelsOnGround / 4);
  return Math.min(460, horizSpeedMs * 11.5 * wheelShare);
}

/**
 * Eliminates spurious vertical velocity spikes off terrain seams while preserving jump ramps.
 */
export function clampVerticalVelocitySpike(velY: number, onRamp: boolean): number {
  if (!onRamp && velY > 3.5) {
    return 3.5;
  }
  return velY;
}

export const STREET_LAMP_COLORS: readonly number[] = [
  0xff1e8a, // Saturated Hot Magenta
  0x00a6ff, // Saturated Electric Cyan-Blue
  0xffb800, // Saturated Golden Yellow
  0x00e65b, // Saturated Neon Emerald
  0x9b26ff, // Saturated Deep Violet
  0xff3b1f, // Saturated Crimson Red
];

/**
 * Cycles streetlamp through 6 distinct vivid saturated colors on each vehicle impact.
 */
export function nextStreetLampColor(currentHex: number, wasLit: boolean): number {
  const idx = STREET_LAMP_COLORS.indexOf(currentHex);
  if (!wasLit || idx === -1) {
    return STREET_LAMP_COLORS[0];
  }
  return STREET_LAMP_COLORS[(idx + 1) % STREET_LAMP_COLORS.length];
}
