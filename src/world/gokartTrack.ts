export interface TrackPoint2D {
  x: number;
  z: number;
}

export interface TrackSamplePoint {
  x: number;
  z: number;
  s: number;
  sNorm: number;
  tx: number;
  tz: number;
  nx: number;
  nz: number;
  curvature: number;
}

export const GOKART_TRACK_WIDTH = 12.0;
export const GOKART_TRACK_Y = 2.6;
export const GOKART_MIN_OBSTACLE_CLEARANCE = 6.0;
export const GOKART_ZONE_CENTER: TrackPoint2D = { x: 0, z: -266 };

// Access road linking North Coastal Roundabout (0, -138) to Go-Kart Paddock (0, -182)
export const GOKART_CONNECTOR_POINTS: TrackPoint2D[] = [
  { x: 0, z: -138 },
  { x: 0, z: -160 },
  { x: 0, z: -182 },
];

// ~1000m closed circuit on the North Peninsula: Start/Finish straight, fast sweepers,
// technical S-chicane, and two wide hairpins ("tornanti").
export const GOKART_CONTROL_POINTS: TrackPoint2D[] = [
  { x: -34, z: -182 },
  { x: 24, z: -182 },
  { x: 96, z: -184 },
  { x: 146, z: -206 },
  { x: 152, z: -242 },
  { x: 108, z: -252 },
  { x: 76, z: -272 },
  { x: 122, z: -302 },
  { x: 138, z: -336 },
  { x: 76, z: -348 },
  { x: 16, z: -322 },
  { x: -30, z: -346 },
  { x: -94, z: -344 },
  { x: -148, z: -316 },
  { x: -152, z: -266 },
  { x: -92, z: -250 },
  { x: -138, z: -214 },
  { x: -102, z: -184 },
];

function sampleClosedCatmullRom(pts: TrackPoint2D[], stepsPerSeg = 18): TrackSamplePoint[] {
  const raw: TrackPoint2D[] = [];
  const count = pts.length;
  for (let i = 0; i < count; i++) {
    const p0 = pts[(i - 1 + count) % count];
    const p1 = pts[i];
    const p2 = pts[(i + 1) % count];
    const p3 = pts[(i + 2) % count];
    for (let s = 0; s < stepsPerSeg; s++) {
      const t = s / stepsPerSeg;
      const t2 = t * t;
      const t3 = t2 * t;
      const x =
        0.5 *
        (2 * p1.x +
          (-p0.x + p2.x) * t +
          (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * t2 +
          (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * t3);
      const z =
        0.5 *
        (2 * p1.z +
          (-p0.z + p2.z) * t +
          (2 * p0.z - 5 * p1.z + 4 * p2.z - p3.z) * t2 +
          (-p0.z + 3 * p1.z - 3 * p2.z + p3.z) * t3);
      raw.push({ x, z });
    }
  }

  let totalLen = 0;
  const cumLen: number[] = [0];
  for (let i = 1; i < raw.length; i++) {
    totalLen += Math.hypot(raw[i].x - raw[i - 1].x, raw[i].z - raw[i - 1].z);
    cumLen.push(totalLen);
  }
  const closingLen = Math.hypot(raw[0].x - raw[raw.length - 1].x, raw[0].z - raw[raw.length - 1].z);
  totalLen += closingLen;

  const tangents = raw.map((_, i) => {
    const prev = raw[(i - 1 + raw.length) % raw.length];
    const next = raw[(i + 1) % raw.length];
    const dx = next.x - prev.x;
    const dz = next.z - prev.z;
    const len = Math.hypot(dx, dz) || 1;
    return { tx: dx / len, tz: dz / len };
  });

  return raw.map((pt, i) => {
    const prevT = tangents[(i - 1 + raw.length) % raw.length];
    const nextT = tangents[(i + 1) % raw.length];
    const prevP = raw[(i - 1 + raw.length) % raw.length];
    const nextP = raw[(i + 1) % raw.length];
    const arcStep = Math.hypot(nextP.x - prevP.x, nextP.z - prevP.z) || 1;
    const { tx, tz } = tangents[i];
    // Signed curvature: positive = turning toward (+nx, +nz) = left normal (-tz, tx)
    const cross = prevT.tx * nextT.tz - prevT.tz * nextT.tx;
    const dot = Math.max(-1, Math.min(1, prevT.tx * nextT.tx + prevT.tz * nextT.tz));
    const dAngle = Math.atan2(cross, dot);
    return {
      x: pt.x,
      z: pt.z,
      s: cumLen[i],
      sNorm: cumLen[i] / totalLen,
      tx,
      tz,
      nx: -tz,
      nz: tx,
      curvature: dAngle / arcStep,
    };
  });
}

export const GOKART_TRACK_SAMPLES: TrackSamplePoint[] = sampleClosedCatmullRom(GOKART_CONTROL_POINTS, 18);

export const GOKART_TRACK_LENGTH_M: number = (() => {
  const last = GOKART_TRACK_SAMPLES[GOKART_TRACK_SAMPLES.length - 1];
  const first = GOKART_TRACK_SAMPLES[0];
  return last.s + Math.hypot(first.x - last.x, first.z - last.z);
})();

// Start / Finish Gate situated cleanly on the South straight at x = 24, z = -182
export const GOKART_START_GATE = {
  x: 24,
  z: -182,
  halfWidth: GOKART_TRACK_WIDTH * 0.72,
  rotY: Math.PI / 2,
};

/**
 * Samples position, unit tangent, unit left normal (-tz, tx), and signed curvature
 * smoothly along the closed ~1000m loop at distance `sMeters`.
 */
export function sampleGokartPointAtS(sMeters: number): TrackSamplePoint {
  const samples = GOKART_TRACK_SAMPLES;
  const total = GOKART_TRACK_LENGTH_M;
  const sWrap = ((sMeters % total) + total) % total;

  // Binary search on monotonically increasing sample.s
  let lo = 0;
  let hi = samples.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (samples[mid].s <= sWrap) lo = mid;
    else hi = mid - 1;
  }

  const a = samples[lo];
  const b = samples[(lo + 1) % samples.length];
  const segStartS = a.s;
  const segEndS = lo === samples.length - 1 ? total : b.s;
  const segLen = Math.max(1e-4, segEndS - segStartS);
  const t = Math.max(0, Math.min(1, (sWrap - segStartS) / segLen));

  const txRaw = a.tx + (b.tx - a.tx) * t;
  const tzRaw = a.tz + (b.tz - a.tz) * t;
  const tLen = Math.hypot(txRaw, tzRaw) || 1;
  const tx = txRaw / tLen;
  const tz = tzRaw / tLen;

  return {
    x: a.x + (b.x - a.x) * t,
    z: a.z + (b.z - a.z) * t,
    s: sWrap,
    sNorm: sWrap / total,
    tx,
    tz,
    nx: -tz,
    nz: tx,
    curvature: a.curvature + (b.curvature - a.curvature) * t,
  };
}

function pointToSegmentDist(
  px: number,
  pz: number,
  ax: number,
  az: number,
  bx: number,
  bz: number
): { dist: number; t: number } {
  const dx = bx - ax;
  const dz = bz - az;
  const lenSq = dx * dx + dz * dz;
  if (lenSq < 1e-6) return { dist: Math.hypot(px - ax, pz - az), t: 0 };
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / lenSq));
  return { dist: Math.hypot(px - (ax + t * dx), pz - (az + t * dz)), t };
}

export function distanceToGokartTrack(x: number, z: number): {
  dist: number;
  centerDist: number;
  sNorm: number;
  closestIdx: number;
} {
  let minCenterDist = Infinity;
  let bestIdx = 0;
  let bestSNorm = 0;
  const samples = GOKART_TRACK_SAMPLES;

  for (let i = 0; i < samples.length; i++) {
    const a = samples[i];
    const b = samples[(i + 1) % samples.length];
    const { dist, t } = pointToSegmentDist(x, z, a.x, a.z, b.x, b.z);
    if (dist < minCenterDist) {
      minCenterDist = dist;
      bestIdx = i;
      const nextSNorm = i === samples.length - 1 ? 1.0 : b.sNorm;
      bestSNorm = a.sNorm + (nextSNorm - a.sNorm) * t;
    }
  }

  return {
    dist: minCenterDist - GOKART_TRACK_WIDTH * 0.5,
    centerDist: minCenterDist,
    sNorm: bestSNorm,
    closestIdx: bestIdx,
  };
}

/**
 * Returns true when (x, z) lies inside a sand/gravel runoff trap ("via di fuga")
 * immediately outside the red/white curbs on corners of the Go-Kart circuit.
 */
export function isInGokartRunoffSand(x: number, z: number): boolean {
  if (z > -162 || z < -378 || Math.abs(x) > 188) return false;
  const { dist, closestIdx } = distanceToGokartTrack(x, z);
  // Outside the 0.85m curb and within max gravel trap outer border
  if (dist < 0.72 || dist > 10.5) return false;

  const sample = GOKART_TRACK_SAMPLES[closestIdx];
  const curv = sample.curvature;
  const absCurv = Math.abs(curv);
  if (absCurv < 0.011) return false;

  // Signed lateral position relative to left normal (+nx, +nz):
  // curvature > 0 curves toward +normal, so the OUTSIDE of the corner is -normal.
  const lat = (x - sample.x) * sample.nx + (z - sample.z) * sample.nz;
  const isOuterSide = curv > 0 ? lat < -0.5 : lat > 0.5;
  if (!isOuterSide) return false;

  const trapWidth = Math.min(10.2, 4.8 + absCurv * 145);
  return dist <= trapWidth;
}

export type DrivableSurface = 'road' | 'parking' | 'sand' | 'grass' | 'wheat' | 'water' | 'pond';

/**
 * Top-speed multiplier per ground surface so off-track sand traps (40%) and grass (60%)
 * genuinely penalize corner-cutting on the Go-Kart track and meadows.
 */
export function getSurfaceSpeedMultiplier(surface: DrivableSurface): number {
  switch (surface) {
    case 'sand':
      return 0.4;
    case 'grass':
    case 'wheat':
      return 0.6;
    case 'water':
    case 'pond':
      return 0.35;
    case 'road':
    case 'parking':
    default:
      return 1.0;
  }
}

export function isInGokartZone(x: number, z: number, y = GOKART_TRACK_Y): boolean {
  if (y > 9.5) return false;
  if (z > -162) return false;
  if (Math.abs(x) > 182) return false;
  return z >= -372;
}

export interface LapTrackerState {
  inZone: boolean;
  lapRunning: boolean;
  currentLapMs: number;
  bestLapMs: number | null;
  lastLapMs: number | null;
  lapCount: number;
  checkpoint1Visited: boolean;
  checkpoint2Visited: boolean;
  checkpoint3Visited: boolean;
}

export interface LapEvent {
  type: 'lap_started' | 'lap_complete';
  lapMs?: number;
  isNewBest?: boolean;
  coinsAwarded?: number;
}

export function createLapTrackerState(bestLapMs: number | null = null): LapTrackerState {
  return {
    inZone: false,
    lapRunning: false,
    currentLapMs: 0,
    bestLapMs,
    lastLapMs: null,
    lapCount: 0,
    checkpoint1Visited: false,
    checkpoint2Visited: false,
    checkpoint3Visited: false,
  };
}

/**
 * Checks if movement segment (prevX, prevZ) -> (currX, currZ) crosses the Start/Finish line at x = GOKART_START_GATE.x.
 */
export function crossedStartFinishGate(
  prevX: number,
  prevZ: number,
  currX: number,
  currZ: number
): boolean {
  const gx = GOKART_START_GATE.x;
  const gz = GOKART_START_GATE.z;
  const crossesX = (prevX < gx && currX >= gx) || (prevX > gx && currX <= gx);
  if (!crossesX) return false;
  const dx = currX - prevX;
  const t = Math.abs(dx) < 1e-6 ? 0.5 : (gx - prevX) / dx;
  const zAtCross = prevZ + (currZ - prevZ) * t;
  return Math.abs(zAtCross - gz) <= GOKART_START_GATE.halfWidth;
}

export function stepLapTracker(
  state: LapTrackerState,
  prevX: number,
  prevZ: number,
  currX: number,
  currZ: number,
  y: number,
  dt: number
): { state: LapTrackerState; event: LapEvent | null } {
  const inZone = isInGokartZone(currX, currZ, y);
  if (!inZone) {
    if (!state.inZone && !state.lapRunning) return { state, event: null };
    return {
      state: {
        ...state,
        inZone: false,
        lapRunning: false,
        currentLapMs: 0,
        checkpoint1Visited: false,
        checkpoint2Visited: false,
        checkpoint3Visited: false,
      },
      event: null,
    };
  }

  let next: LapTrackerState = {
    ...state,
    inZone: true,
    currentLapMs: state.lapRunning ? state.currentLapMs + dt * 1000 : 0,
  };
  let event: LapEvent | null = null;

  // Validate 3 invisible intermediate track checkpoints so laps cannot be shortcutted
  if (next.lapRunning) {
    const { sNorm, dist } = distanceToGokartTrack(currX, currZ);
    if (dist <= 9.5) {
      if (sNorm >= 0.20 && sNorm <= 0.34) next.checkpoint1Visited = true;
      if (sNorm >= 0.45 && sNorm <= 0.60) next.checkpoint2Visited = true;
      if (sNorm >= 0.72 && sNorm <= 0.86) next.checkpoint3Visited = true;
    }
  }

  if (crossedStartFinishGate(prevX, prevZ, currX, currZ)) {
    if (
      next.lapRunning &&
      next.checkpoint1Visited &&
      next.checkpoint2Visited &&
      next.checkpoint3Visited &&
      next.currentLapMs >= 10_000
    ) {
      const completedMs = Math.round(next.currentLapMs);
      const isNewBest = next.bestLapMs === null || completedMs < next.bestLapMs;
      const coinsAwarded = isNewBest ? 25 : 10;
      next = {
        ...next,
        lapRunning: true,
        currentLapMs: 0,
        lastLapMs: completedMs,
        bestLapMs: isNewBest ? completedMs : next.bestLapMs,
        lapCount: next.lapCount + 1,
        checkpoint1Visited: false,
        checkpoint2Visited: false,
        checkpoint3Visited: false,
      };
      event = {
        type: 'lap_complete',
        lapMs: completedMs,
        isNewBest,
        coinsAwarded,
      };
    } else if (!next.lapRunning) {
      next = {
        ...next,
        lapRunning: true,
        currentLapMs: 0,
        checkpoint1Visited: false,
        checkpoint2Visited: false,
        checkpoint3Visited: false,
      };
      event = { type: 'lap_started' };
    }
  }

  return { state: next, event };
}

export function formatLapTimeMs(ms: number | null): string {
  if (ms === null || !Number.isFinite(ms) || ms < 0) return '--:--.--';
  const totalCs = Math.floor(ms / 10);
  const cs = totalCs % 100;
  const totalSec = Math.floor(totalCs / 100);
  const sec = totalSec % 60;
  const min = Math.floor(totalSec / 60);
  return `${min}:${String(sec).padStart(2, '0')}.${String(cs).padStart(2, '0')}`;
}
