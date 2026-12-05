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

export interface ApexBollardPlacement {
  x: number;
  z: number;
  yaw: number;
  s: number;
}

/**
 * Computes physical anti-cut inner apex bollard/cone positions ("paletti/birilli fisici")
 * hugging the inside curb of the main Go-Kart corners, strictly outside the asphalt racing line
 * and safely clear of the central underground acceleration underpass entrance (x near 0).
 */
export function computeGokartApexBollards(): ApexBollardPlacement[] {
  const samples = GOKART_TRACK_SAMPLES;
  const bollards: ApexBollardPlacement[] = [];
  const innerOffset = GOKART_TRACK_WIDTH * 0.5 + 1.38;
  const minCornerSpacingM = 28;

  // Locate local curvature peaks corresponding to primary corners & hairpins
  const peakIndices: number[] = [];
  for (let i = 0; i < samples.length; i++) {
    const prev = samples[(i - 1 + samples.length) % samples.length];
    const curr = samples[i];
    const next = samples[(i + 1) % samples.length];
    const absC = Math.abs(curr.curvature);
    if (absC < 0.0165) continue;
    if (absC >= Math.abs(prev.curvature) && absC >= Math.abs(next.curvature)) {
      const tooClose = peakIndices.some((pi) => {
        const dRaw = Math.abs(samples[pi].s - curr.s);
        const dWrap = Math.min(dRaw, GOKART_TRACK_LENGTH_M - dRaw);
        return dWrap < minCornerSpacingM;
      });
      if (!tooClose) peakIndices.push(i);
    }
  }

  // Place a tight cluster of 3 bollards around each major corner apex (-5m, 0m, +5m)
  for (const pi of peakIndices) {
    const peak = samples[pi];
    const inSign = peak.curvature > 0 ? 1 : -1;
    for (const ds of [-5.2, 0, 5.2]) {
      const sp = sampleGokartPointAtS(peak.s + ds);
      const bx = sp.x + sp.nx * inSign * innerOffset;
      const bz = sp.z + sp.nz * inSign * innerOffset;
      // Keep well clear of central North underpass mouth/ramp corridor (|x| < 11, z in [-375..-256])
      if (Math.abs(bx) < 11.5 && bz <= -256 && bz >= -375) continue;
      // Keep clear of paddock connector junction at (0, -182)
      if (Math.abs(bx) < 10 && Math.abs(bz + 182) < 10) continue;
      // Confirm bollard does not encroach on any adjacent loop segment asphalt
      const check = distanceToGokartTrack(bx, bz);
      if (check.dist < 0.85) continue;
      bollards.push({
        x: bx,
        z: bz,
        yaw: Math.atan2(sp.tx, sp.tz),
        s: sp.s,
      });
    }
  }

  return bollards;
}

export const GOKART_SECTOR_WINDOWS: readonly { id: number; minSNorm: number; maxSNorm: number; centerSNorm: number }[] = [
  { id: 1, minSNorm: 0.10, maxSNorm: 0.21, centerSNorm: 0.15 },
  { id: 2, minSNorm: 0.23, maxSNorm: 0.34, centerSNorm: 0.28 },
  { id: 3, minSNorm: 0.36, maxSNorm: 0.47, centerSNorm: 0.41 },
  { id: 4, minSNorm: 0.49, maxSNorm: 0.61, centerSNorm: 0.55 },
  { id: 5, minSNorm: 0.64, maxSNorm: 0.75, centerSNorm: 0.69 },
  { id: 6, minSNorm: 0.77, maxSNorm: 0.89, centerSNorm: 0.83 },
];

export const GOKART_TOTAL_SECTORS = GOKART_SECTOR_WINDOWS.length;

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
  sectorsVisited: boolean[];
}

export interface LapEvent {
  type: 'lap_started' | 'lap_complete' | 'lap_invalid';
  lapMs?: number;
  isNewBest?: boolean;
  coinsAwarded?: number;
  missingSectors?: number;
}

function emptySectors(): boolean[] {
  return GOKART_SECTOR_WINDOWS.map(() => false);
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
    sectorsVisited: emptySectors(),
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
        sectorsVisited: emptySectors(),
      },
      event: null,
    };
  }

  const prevSectors =
    state.sectorsVisited && state.sectorsVisited.length === GOKART_TOTAL_SECTORS
      ? state.sectorsVisited.slice()
      : emptySectors();

  let next: LapTrackerState = {
    ...state,
    inZone: true,
    currentLapMs: state.lapRunning ? state.currentLapMs + dt * 1000 : 0,
    sectorsVisited: prevSectors,
  };
  let event: LapEvent | null = null;

  // Validate all 6 mandatory corner sectors tightly along the asphalt/curbs (<= 7.2m from asphalt edge)
  // so cutting any corner or hairpin invalidates the lap!
  if (next.lapRunning && y >= GOKART_TRACK_Y - 1.2) {
    const { sNorm, dist } = distanceToGokartTrack(currX, currZ);
    if (dist <= 7.2) {
      for (let i = 0; i < GOKART_SECTOR_WINDOWS.length; i++) {
        const win = GOKART_SECTOR_WINDOWS[i];
        if (sNorm >= win.minSNorm && sNorm <= win.maxSNorm) {
          next.sectorsVisited[i] = true;
        }
      }
      if (sNorm >= 0.20 && sNorm <= 0.34) next.checkpoint1Visited = true;
      if (sNorm >= 0.45 && sNorm <= 0.61) next.checkpoint2Visited = true;
      if (sNorm >= 0.72 && sNorm <= 0.89) next.checkpoint3Visited = true;
    }
  }

  if (y >= GOKART_TRACK_Y - 1.2 && crossedStartFinishGate(prevX, prevZ, currX, currZ)) {
    const allSectorsVisited = next.sectorsVisited.every(Boolean);
    const missingCount = next.sectorsVisited.filter((v) => !v).length;

    if (next.lapRunning && allSectorsVisited && next.currentLapMs >= 10_000) {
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
        sectorsVisited: emptySectors(),
      };
      event = {
        type: 'lap_complete',
        lapMs: completedMs,
        isNewBest,
        coinsAwarded,
      };
    } else if (next.lapRunning && next.currentLapMs >= 4_500 && missingCount > 0) {
      // Crossed finish after cutting corner(s): flag invalid lap & restart timer cleanly
      next = {
        ...next,
        lapRunning: true,
        currentLapMs: 0,
        checkpoint1Visited: false,
        checkpoint2Visited: false,
        checkpoint3Visited: false,
        sectorsVisited: emptySectors(),
      };
      event = {
        type: 'lap_invalid',
        missingSectors: missingCount,
      };
    } else if (!next.lapRunning) {
      next = {
        ...next,
        lapRunning: true,
        currentLapMs: 0,
        checkpoint1Visited: false,
        checkpoint2Visited: false,
        checkpoint3Visited: false,
        sectorsVisited: emptySectors(),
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
