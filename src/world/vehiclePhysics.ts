export const ISLAND_LIMITER_SPEED_KMH = 75;
export const ISLAND_LIMITER_SPEED_MS = ISLAND_LIMITER_SPEED_KMH / 3.6; // ~20.833 m/s

export const CAR_MAX_CRUISE_SPEED_KMH = 130;
export const CAR_MAX_CRUISE_SPEED_MS = CAR_MAX_CRUISE_SPEED_KMH / 3.6; // ~36.111 m/s

export const UNDERPASS_BOOST_SPEED_KMH = 168;
export const UNDERPASS_BOOST_SPEED_MS = UNDERPASS_BOOST_SPEED_KMH / 3.6; // ~46.667 m/s

export const GOKART_OFFTRACK_SAND_MAX_KMH = 21;
export const GOKART_OFFTRACK_GRASS_MAX_KMH = 24;
/** Only bog down off-track within 25m outside the Go-Kart circuit asphalt edge. */
export const GOKART_RUNOFF_BOG_MARGIN_M = 25;

export interface SpeedCapQuery {
  inGokartZone: boolean;
  inUnderpass: boolean;
  onNorthBeachLaunch: boolean;
  surface: 'road' | 'parking' | 'sand' | 'grass' | 'wheat' | 'water' | 'pond';
  /** Signed distance from Go-Kart asphalt edge in meters (<= 0 on asphalt, > 0 outside edge). */
  distFromGokartEdge?: number;
  driveSpeedScale?: number;
  turboActive?: boolean;
}

/**
 * Resolves the effective top speed (km/h) enforcing:
 *  - Island / normal roads & meadows: 75 km/h smart speed limiter (no 20 km/h bogging on normal grass!)
 *  - Go-Kart circuit asphalt: uncapped 130 km/h (full electric power!)
 *  - Go-Kart runoff sand/grass strictly within 25m outside track edge: heavy bogging down to 21–24 km/h
 *  - Meadows > 25m outside Go-Kart edges (e.g. far infield approaching underpass): normal 75 km/h cruising
 *  - Go-Kart center underground boost underpass & beach launch ramp: 168 km/h launch runway
 */
export function resolveVehicleMaxSpeedKmh({
  inGokartZone,
  inUnderpass,
  onNorthBeachLaunch,
  surface,
  distFromGokartEdge,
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
    const isOffAsphalt = surface === 'sand' || surface === 'grass' || surface === 'wheat';
    const withinRunoffBand =
      distFromGokartEdge === undefined
        ? true
        : distFromGokartEdge > 0 && distFromGokartEdge <= GOKART_RUNOFF_BOG_MARGIN_M;

    if (isOffAsphalt && withinRunoffBand) {
      if (surface === 'sand') {
        return { maxKmh: GOKART_OFFTRACK_SAND_MAX_KMH, limiterActive: false, isBogged: true };
      }
      return { maxKmh: GOKART_OFFTRACK_GRASS_MAX_KMH, limiterActive: false, isBogged: true };
    }
    if (surface === 'water' || surface === 'pond') {
      return { maxKmh: 18, limiterActive: false, isBogged: true };
    }
    if (isOffAsphalt && !withinRunoffBand) {
      // Far open infield / meadow (> 25m from track edges): normal island meadow speed (no slow bog!)
      const farMult = surface === 'sand' ? 0.82 : 1.0;
      return {
        maxKmh: ISLAND_LIMITER_SPEED_KMH * scale * farMult * turboMult,
        limiterActive: false,
        isBogged: false,
      };
    }
    return {
      maxKmh: CAR_MAX_CRUISE_SPEED_KMH * scale * turboMult,
      limiterActive: false,
      isBogged: false,
    };
  }

  // Normal island driving: full 75 km/h on roads AND normal grass/wheat meadows (zero 20 km/h bog!)
  const islandOffroadMult =
    surface === 'sand' ? 0.82 : surface === 'water' || surface === 'pond' ? 0.45 : 1.0;
  return {
    maxKmh: ISLAND_LIMITER_SPEED_KMH * scale * islandOffroadMult * turboMult,
    limiterActive: true,
    isBogged: false,
  };
}

/**
 * Speed-sensitive maximum front steering angle (radians) to prevent high-speed spin-outs:
 *  - Low speed (<= 18 km/h): 0.48 rad (agile tight-cornering & parking)
 *  - Smooth progressive taper toward 130 km/h: 0.16 rad (clean, planted sweeping turns)
 *  - Above 130 km/h (underpass boost): gently tapers down to 0.12 rad for laser stability
 */
export function computeSpeedSensitiveMaxSteer(speedKmh: number, inBoostZone = false): number {
  const v = Number.isFinite(speedKmh) ? Math.max(0, speedKmh) : 0;
  const lowSteer = 0.48;
  const highSteer = 0.16;
  const boostFloor = 0.12;

  let maxSteer: number;
  if (v <= 18) {
    maxSteer = lowSteer;
  } else if (v <= CAR_MAX_CRUISE_SPEED_KMH) {
    const t = (v - 18) / (CAR_MAX_CRUISE_SPEED_KMH - 18);
    const curved = Math.pow(t, 0.82);
    maxSteer = lowSteer + (highSteer - lowSteer) * curved;
  } else {
    const t = Math.min(1, (v - CAR_MAX_CRUISE_SPEED_KMH) / (UNDERPASS_BOOST_SPEED_KMH - CAR_MAX_CRUISE_SPEED_KMH));
    maxSteer = highSteer + (boostFloor - highSteer) * t;
  }

  if (inBoostZone) {
    return Math.min(maxSteer, 0.16);
  }
  return maxSteer;
}

/**
 * Computes front/rear `frictionSlip` values with consistent rear-biased grip (`rear > front`)
 * so the rear axle stays planted and refuses to snap into spin-outs at 130+ km/h.
 */
export function computeWheelFrictionSlip(params: {
  isBogged: boolean;
  surface: SpeedCapQuery['surface'];
  speedKmh: number;
  inTrackAsphalt: boolean;
}): { front: number; rear: number } {
  const { isBogged, surface, speedKmh, inTrackAsphalt } = params;
  if (isBogged) {
    return surface === 'sand'
      ? { front: 1.35, rear: 1.58 }
      : { front: 1.50, rear: 1.75 };
  }
  if (inTrackAsphalt) {
    const hiBlend = Math.max(0, Math.min(1, (speedKmh - 45) / 85));
    return {
      front: 2.45 + hiBlend * 0.25, // 2.45 -> 2.70
      rear: 2.95 + hiBlend * 0.55,  // 2.95 -> 3.50 (strictly higher rear grip!)
    };
  }
  return { front: 2.45, rear: 2.95 };
}

/**
 * Light vertical-axis (Y) angular damping & spin-rate stabilizer for clean corner exits at high speed.
 */
export function stabilizeHighSpeedYawRate(
  yawRateRadS: number,
  speedMs: number,
  steerInput: number,
  dt: number,
  wheelsOnGround: number
): number {
  if (!Number.isFinite(yawRateRadS) || wheelsOnGround < 2 || speedMs < 6) {
    return yawRateRadS;
  }
  const safeDt = Math.max(0, Math.min(0.1, dt));
  const speedFactor = Math.max(0, Math.min(1, (speedMs - 6) / 30));
  const straightening = Math.abs(steerInput) < 0.18 ? 1.65 : 1.0;
  // Gentle exponential damping around vertical Y axis (stronger when straightening out of a turn)
  const dampRate = (1.35 + speedFactor * 2.6) * straightening;
  const damped = yawRateRadS * Math.exp(-dampRate * safeDt);
  // Soft ceiling on maximum sustained yaw velocity at high speed so car never snaps 180°
  const maxSafeYaw = 2.4 - speedFactor * 1.15; // 2.4 rad/s slow -> 1.25 rad/s at 130 km/h
  return Math.max(-maxSafeYaw, Math.min(maxSafeYaw, damped));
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
