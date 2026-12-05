import {
  GOKART_START_GATE,
  GOKART_TRACK_LENGTH_M,
  GOKART_TRACK_WIDTH,
  distanceToGokartTrack,
  sampleGokartPointAtS,
} from './gokartTrack';

export const GOKART_BASE_PACE_MS = GOKART_TRACK_LENGTH_M / 30; // ~30s full lap pace at 100% speed band

export interface AiKartSpec {
  id: string;
  name: string;
  bodyHex: number;
  noseHex: number;
  helmetHex: number;
  minSpeedPct: number;
  maxSpeedPct: number;
  idealLane: number;
  startOffsetFromGateM: number;
  phase: number;
}

export interface AiKartState extends AiKartSpec {
  s: number;
  laneOffset: number;
  targetLane: number;
  lateralVel: number;
  speedMs: number;
  worldX: number;
  worldZ: number;
  yaw: number;
  yawOffset: number;
  steerAngle: number;
  wheelSpin: number;
  recoveryTimer: number;
  bumpCooldown: number;
}

export const AI_KART_SPECS: AiKartSpec[] = [
  {
    id: 'kart_red',
    name: 'Kart Rosso',
    bodyHex: 0xe1392d,
    noseHex: 0xe1392d,
    helmetHex: 0xfaf7f0,
    minSpeedPct: 0.65,
    maxSpeedPct: 1.0,
    idealLane: -3.2,
    startOffsetFromGateM: -8,
    phase: 0.2,
  },
  {
    id: 'kart_grey',
    name: 'Kart Grigio',
    bodyHex: 0x8e95a0,
    noseHex: 0x6f7782,
    helmetHex: 0x181818,
    minSpeedPct: 0.7,
    maxSpeedPct: 0.95,
    idealLane: -1.1,
    startOffsetFromGateM: -18,
    phase: 1.7,
  },
  {
    id: 'kart_blue_yellow',
    name: 'Kart Blu · Muso Giallo',
    bodyHex: 0x0078bf,
    noseHex: 0xffb511,
    helmetHex: 0xffb511,
    minSpeedPct: 0.7,
    maxSpeedPct: 0.95,
    idealLane: 1.1,
    startOffsetFromGateM: -28,
    phase: 3.1,
  },
  {
    id: 'kart_orange',
    name: 'Kart Arancione',
    bodyHex: 0xff7a1a,
    noseHex: 0xff7a1a,
    helmetHex: 0x0078bf,
    minSpeedPct: 0.75,
    maxSpeedPct: 0.9,
    idealLane: 3.2,
    startOffsetFromGateM: -38,
    phase: 4.5,
  },
];

const OVERTAKE_LANES = [-3.8, -1.6, 0.0, 1.6, 3.8];

function forwardArcDelta(fromS: number, toS: number): number {
  const len = GOKART_TRACK_LENGTH_M;
  let d = (toS - fromS) % len;
  if (d < 0) d += len;
  return d;
}

function signedArcDelta(fromS: number, toS: number): number {
  const len = GOKART_TRACK_LENGTH_M;
  let d = (toS - fromS) % len;
  if (d > len * 0.5) d -= len;
  if (d < -len * 0.5) d += len;
  return d;
}

export function createAiKartsState(): AiKartState[] {
  const gateS = distanceToGokartTrack(GOKART_START_GATE.x, GOKART_START_GATE.z).sNorm * GOKART_TRACK_LENGTH_M;
  return AI_KART_SPECS.map((spec) => {
    const s = ((gateS + spec.startOffsetFromGateM) % GOKART_TRACK_LENGTH_M + GOKART_TRACK_LENGTH_M) % GOKART_TRACK_LENGTH_M;
    const pt = sampleGokartPointAtS(s);
    const worldX = pt.x + pt.nx * spec.idealLane;
    const worldZ = pt.z + pt.nz * spec.idealLane;
    const startSpeed = GOKART_BASE_PACE_MS * ((spec.minSpeedPct + spec.maxSpeedPct) * 0.5);
    return {
      ...spec,
      s,
      laneOffset: spec.idealLane,
      targetLane: spec.idealLane,
      lateralVel: 0,
      speedMs: startSpeed,
      worldX,
      worldZ,
      yaw: Math.atan2(pt.tx, pt.tz),
      yawOffset: 0,
      steerAngle: 0,
      wheelSpin: 0,
      recoveryTimer: 0,
      bumpCooldown: 0,
    };
  });
}

export function computeAiTargetSpeedMs(kart: AiKartState, elapsed: number): number {
  const ptNow = sampleGokartPointAtS(kart.s);
  const ptAhead1 = sampleGokartPointAtS(kart.s + 10);
  const ptAhead2 = sampleGokartPointAtS(kart.s + 19);
  const maxCurv = Math.max(
    Math.abs(ptNow.curvature),
    Math.abs(ptAhead1.curvature),
    Math.abs(ptAhead2.curvature)
  );
  // Curvature factor: push near maxSpeedPct on straights/sweepers, brake toward minSpeedPct on tight hairpins
  const cornerBrake01 = Math.min(1, Math.max(0, (maxCurv - 0.011) / 0.034));
  const straightPush01 = 1 - Math.pow(cornerBrake01, 1.15);
  const rhythm01 = 0.5 + 0.5 * Math.sin(elapsed * 0.48 + kart.phase);
  const speed01 = Math.max(0, Math.min(1, straightPush01 * 0.88 + rhythm01 * 0.12));
  const pct = kart.minSpeedPct + (kart.maxSpeedPct - kart.minSpeedPct) * speed01;
  return GOKART_BASE_PACE_MS * pct;
}

export function stepGokartAi(karts: AiKartState[], dt: number, elapsed: number): void {
  const safeDt = Math.min(Math.max(dt, 0.001), 0.05);

  for (let i = 0; i < karts.length; i++) {
    const k = karts[i];
    k.bumpCooldown = Math.max(0, k.bumpCooldown - safeDt);
    k.recoveryTimer = Math.max(0, k.recoveryTimer - safeDt);

    // 1. Speed modulation within kart's speed band [minSpeedPct .. maxSpeedPct]
    let desiredSpeed = computeAiTargetSpeedMs(k, elapsed);

    // 2. Overtake awareness: detect slower/close karts ahead and pick a clean parallel lane
    let blockedAhead = false;
    let blockingKartSpeed = desiredSpeed;
    let closestBlockerDist = Infinity;

    for (let j = 0; j < karts.length; j++) {
      if (i === j) continue;
      const other = karts[j];
      const fDist = forwardArcDelta(k.s, other.s);
      if (fDist > 0.2 && fDist < 15.0) {
        const latDiff = Math.abs(other.laneOffset - k.targetLane);
        if (latDiff < 2.15 && fDist < closestBlockerDist) {
          closestBlockerDist = fDist;
          blockedAhead = true;
          blockingKartSpeed = other.speedMs;
        }
      }
    }

    if (k.recoveryTimer <= 0) {
      if (blockedAhead) {
        // Choose cleanest free lane nearest to idealLane
        let bestLane = k.targetLane;
        let bestScore = Infinity;

        for (const cand of OVERTAKE_LANES) {
          let laneClear = true;
          for (let j = 0; j < karts.length; j++) {
            if (i === j) continue;
            const other = karts[j];
            const arcD = signedArcDelta(k.s, other.s);
            if (arcD > -5.0 && arcD < 14.5 && Math.abs(other.laneOffset - cand) < 2.2) {
              laneClear = false;
              break;
            }
          }
          if (laneClear) {
            const score = Math.abs(cand - k.idealLane) + Math.abs(cand - k.laneOffset) * 0.25;
            if (score < bestScore) {
              bestScore = score;
              bestLane = cand;
            }
          }
        }
        k.targetLane = bestLane;
      } else {
        // Return gently to ideal racing line once clear of traffic alongside
        let idealClear = true;
        for (let j = 0; j < karts.length; j++) {
          if (i === j) continue;
          const other = karts[j];
          const arcD = signedArcDelta(k.s, other.s);
          if (arcD > -5.5 && arcD < 9.5 && Math.abs(other.laneOffset - k.idealLane) < 2.25) {
            idealClear = false;
            break;
          }
        }
        if (idealClear) {
          k.targetLane = k.idealLane;
        }
      }

      // Safety headway: if still sharing lane inside 6.2m during lane transition, modulate throttle cleanly
      for (let j = 0; j < karts.length; j++) {
        if (i === j) continue;
        const other = karts[j];
        const fDist = forwardArcDelta(k.s, other.s);
        if (fDist > 0.1 && fDist < 6.4 && Math.abs(other.laneOffset - k.laneOffset) < 1.95) {
          desiredSpeed = Math.min(desiredSpeed, Math.max(GOKART_BASE_PACE_MS * 0.48, blockingKartSpeed * 0.92));
        }
      }
    } else {
      // During recovery from player bump, aim back toward ideal line
      k.targetLane = k.idealLane;
      desiredSpeed = Math.max(GOKART_BASE_PACE_MS * 0.45, desiredSpeed * 0.78);
    }

    // Smooth longitudinal acceleration / braking
    const accelRate = desiredSpeed > k.speedMs ? 11.5 : 16.0;
    k.speedMs += (desiredSpeed - k.speedMs) * Math.min(1, safeDt * 2.2 + (accelRate * safeDt) / GOKART_BASE_PACE_MS);

    // Advance along closed spline
    k.s = (k.s + k.speedMs * safeDt) % GOKART_TRACK_LENGTH_M;

    // Lateral steering + deflection recovery
    const prevLane = k.laneOffset;
    const laneErr = k.targetLane - k.laneOffset;
    const desiredLatVel = Math.max(-4.8, Math.min(4.8, laneErr * 3.4));
    const latResponse = k.recoveryTimer > 0 ? 3.8 : 7.5;
    k.lateralVel += (desiredLatVel - k.lateralVel) * Math.min(1, safeDt * latResponse);
    const maxLat = GOKART_TRACK_WIDTH * 0.5 + 3.2;
    k.laneOffset = Math.max(-maxLat, Math.min(maxLat, k.laneOffset + k.lateralVel * safeDt));

    // Smoothly damp collision yaw kick back toward track alignment
    k.yawOffset *= Math.exp(-safeDt * 4.5);

    const pt = sampleGokartPointAtS(k.s);
    k.worldX = pt.x + pt.nx * k.laneOffset;
    k.worldZ = pt.z + pt.nz * k.laneOffset;

    const lateralSpeed = (k.laneOffset - prevLane) / safeDt;
    const slipAngle = Math.atan2(-lateralSpeed, Math.max(4.0, k.speedMs)) * 0.55;
    k.yaw = Math.atan2(pt.tx, pt.tz) + slipAngle + k.yawOffset;
    k.steerAngle = Math.max(-0.42, Math.min(0.42, pt.curvature * 9.5 + laneErr * 0.14));
    k.wheelSpin += (k.speedMs * safeDt) / 0.42;
  }
}

/**
 * Handles physical bump between the player vehicle and an AI Go-Kart:
 * deflects the AI kart laterally/longitudinally off its line so it must visibly recover,
 * and returns the separation normal for elastic chassis response.
 */
export function applyPlayerBumpToKart(
  kart: AiKartState,
  playerX: number,
  playerZ: number,
  playerVx: number,
  playerVz: number
): { hit: boolean; pushPlayerX: number; pushPlayerZ: number; impactSpeed: number } {
  const dx = kart.worldX - playerX;
  const dz = kart.worldZ - playerZ;
  const dist = Math.hypot(dx, dz);
  const minDist = 3.15;
  if (dist >= minDist || dist < 1e-4) {
    return { hit: false, pushPlayerX: 0, pushPlayerZ: 0, impactSpeed: 0 };
  }

  const nxOut = dx / dist;
  const nzOut = dz / dist;
  const pt = sampleGokartPointAtS(kart.s);
  const kartVx = pt.tx * kart.speedMs + pt.nx * kart.lateralVel;
  const kartVz = pt.tz * kart.speedMs + pt.nz * kart.lateralVel;
  const relVx = playerVx - kartVx;
  const relVz = playerVz - kartVz;
  const impactSpeed = Math.max(2.0, Math.hypot(relVx, relVz));

  const overlap = minDist - dist;
  // Project outward push onto track normal/tangent
  const latProj = nxOut * pt.nx + nzOut * pt.nz;
  const tanProj = nxOut * pt.tx + nzOut * pt.tz;

  if (kart.bumpCooldown <= 0) {
    const impulse = Math.min(10.5, 4.2 + impactSpeed * 0.42);
    kart.lateralVel = Math.max(-10.5, Math.min(10.5, kart.lateralVel + (latProj >= 0 ? 1 : -1) * Math.max(0.45, Math.abs(latProj)) * impulse));
    kart.laneOffset += (latProj >= 0 ? 1 : -1) * overlap * 0.65;
    kart.speedMs = Math.max(GOKART_BASE_PACE_MS * 0.42, kart.speedMs + tanProj * 3.2 - 1.8);
    kart.yawOffset = Math.max(-0.55, Math.min(0.55, (latProj >= 0 ? -1 : 1) * 0.34));
    kart.recoveryTimer = 1.35;
    kart.bumpCooldown = 0.28;
  }

  return {
    hit: true,
    pushPlayerX: -nxOut * overlap * 0.6,
    pushPlayerZ: -nzOut * overlap * 0.6,
    impactSpeed,
  };
}
