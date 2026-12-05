export interface GalleryColliderRect {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export interface VisitorTargetSpot {
  x: number;
  z: number;
  lookYaw: number;
  roomIdx: number;
  isArtwork?: boolean;
}

export interface SchedulableVisitor {
  x: number;
  z: number;
  waypoints: { x: number; z: number }[];
  waypointIdx: number;
  targetLookYaw: number;
  targetRoomIdx: number;
  pauseTimer: number;
  isAtArtwork: boolean;
  targetIsArtwork: boolean;
  pendingPauseDuration: number;
  laneOffsetX: number;
  pairLeaderIdx?: number;
  pairFollowerIdx?: number;
}

export function getRoomIdxFromZ(z: number): number {
  if (z >= 9.0) return 0; // Atrium
  return Math.floor((9.0 - z) / 14.0) + 1;
}

export function getRoomAisleZ(roomIdx: number, z: number): number {
  if (roomIdx <= 0) return 15.0;
  const rMax = 9.0 - (roomIdx - 1) * 14.0;
  const rMin = rMax - 14.0;
  return z >= (rMax + rMin) * 0.5 ? rMax - 2.1 : rMin + 2.1;
}

export function hitsGalleryCollider(
  x: number,
  z: number,
  colliders: GalleryColliderRect[],
  pad = 0.42
): boolean {
  for (const c of colliders) {
    if (x > c.minX - pad && x < c.maxX + pad && z > c.minZ - pad && z < c.maxZ + pad) {
      return true;
    }
  }
  return false;
}

export function buildSafeGalleryPath(
  fromX: number,
  fromZ: number,
  toX: number,
  toZ: number,
  spineX: number
): { x: number; z: number }[] {
  const fromRoom = getRoomIdxFromZ(fromZ);
  const toRoom = getRoomIdxFromZ(toZ);
  const pts: { x: number; z: number }[] = [];

  if (fromRoom === toRoom && Math.abs(fromX - toX) < 3.5 && Math.abs(fromX) < 3.4 && Math.abs(toX) < 3.4) {
    pts.push({ x: toX, z: toZ });
    return pts;
  }

  const exitAisleZ = getRoomAisleZ(fromRoom, fromZ);
  const enterAisleZ = getRoomAisleZ(toRoom, toZ);

  if (Math.abs(fromX) > 1.7) {
    pts.push({ x: fromX, z: exitAisleZ });
  }
  pts.push({ x: spineX, z: exitAisleZ });
  if (fromRoom !== toRoom || Math.abs(exitAisleZ - enterAisleZ) > 1.5) {
    pts.push({ x: spineX, z: enterAisleZ });
  }
  if (Math.abs(toX) > 1.7) {
    pts.push({ x: toX, z: enterAisleZ });
  }
  pts.push({ x: toX, z: toZ });
  return pts;
}

export function countPausedArtworkWatchers(
  visitors: SchedulableVisitor[],
  excludeIdx = -1
): number {
  let count = 0;
  for (let i = 0; i < visitors.length; i++) {
    if (i === excludeIdx) continue;
    const v = visitors[i];
    if (v.pauseTimer > 0 && v.isAtArtwork) count++;
  }
  return count;
}

export function countVisitorsHeadingToArtwork(
  visitors: SchedulableVisitor[],
  excludeIdx = -1
): number {
  let count = 0;
  for (let i = 0; i < visitors.length; i++) {
    if (i === excludeIdx) continue;
    const v = visitors[i];
    if (v.pauseTimer <= 0 && v.targetIsArtwork) count++;
  }
  return count;
}

export const MUSEUM_VISITOR_MIN_SEPARATION = 1.3;
export const MUSEUM_COUPLE_MIN_SEPARATION = 0.92;

/**
 * Returns the claimed resting coordinate of another visitor (its final waypoint if walking,
 * or its current position if paused).
 */
function getVisitorClaimedSpot(v: SchedulableVisitor): { x: number; z: number } {
  if (v.pauseTimer <= 0 && v.waypoints.length > 0) {
    return v.waypoints[v.waypoints.length - 1];
  }
  return { x: v.x, z: v.z };
}

/**
 * Assigns a laterally staggered viewing slot (±1.3m, ±2.6m, or slightly stepped back) when
 * another visitor is already standing at or heading toward the same artwork / panoramic window.
 */
export function computeStaggeredViewingSpot(
  base: VisitorTargetSpot,
  visitors: SchedulableVisitor[],
  excludeIdx: number,
  colliders: GalleryColliderRect[],
  minSep = MUSEUM_VISITOR_MIN_SEPARATION
): { x: number; z: number } {
  const sideX = Math.cos(base.lookYaw);
  const sideZ = -Math.sin(base.lookYaw);
  // Step-back vector away from the wall being viewed
  const backX = -Math.sin(base.lookYaw);
  const backZ = -Math.cos(base.lookYaw);

  const offsets: [number, number][] = [
    [0, 0],
    [1.3, 0],
    [-1.3, 0],
    [2.6, 0],
    [-2.6, 0],
    [0.75, 1.15],
    [-0.75, 1.15],
    [1.95, 1.1],
    [-1.95, 1.1],
  ];

  const self = visitors[excludeIdx];
  const isClearOfAll = (cx: number, cz: number): number => {
    let worst = Infinity;
    for (let j = 0; j < visitors.length; j++) {
      if (j === excludeIdx) continue;
      if (self && (j === self.pairLeaderIdx || j === self.pairFollowerIdx)) continue;
      const other = getVisitorClaimedSpot(visitors[j]);
      const d = Math.hypot(cx - other.x, cz - other.z);
      if (d < worst) worst = d;
    }
    return worst;
  };

  let bestX = Math.max(-7.4, Math.min(7.4, base.x));
  let bestZ = Math.min(19.6, base.z);
  let bestClearance = -1;

  for (const [lat, back] of offsets) {
    const cx = Math.max(-7.4, Math.min(7.4, base.x + sideX * lat + backX * back));
    const cz = Math.min(19.6, base.z + sideZ * lat + backZ * back);
    if (hitsGalleryCollider(cx, cz, colliders, 0.36)) continue;
    const clearance = isClearOfAll(cx, cz);
    if (clearance >= minSep) {
      return { x: cx, z: cz };
    }
    if (clearance > bestClearance) {
      bestClearance = clearance;
      bestX = cx;
      bestZ = cz;
    }
  }

  return { x: bestX, z: bestZ };
}

/**
 * Applies soft pairwise physical separation so no two museum visitors overlap
 * (keeps >= 1.3m between independent visitors and >= 0.92m between synchronized couple partners).
 */
export function applySoftVisitorSeparation(
  visitors: SchedulableVisitor[],
  dt: number,
  colliders: GalleryColliderRect[],
  minSep = MUSEUM_VISITOR_MIN_SEPARATION
): void {
  const n = visitors.length;
  if (n < 2) return;
  const safeDt = Math.max(0, Math.min(0.1, dt));
  const pushRate = Math.min(1, safeDt * 6.5);

  const dxArr = new Float64Array(n);
  const dzArr = new Float64Array(n);

  for (let i = 0; i < n; i++) {
    const a = visitors[i];
    for (let j = i + 1; j < n; j++) {
      const b = visitors[j];
      const isCouple = a.pairFollowerIdx === j || a.pairLeaderIdx === j;
      const reqDist = isCouple ? MUSEUM_COUPLE_MIN_SEPARATION : minSep;

      let ox = a.x - b.x;
      let oz = a.z - b.z;
      let d = Math.hypot(ox, oz);
      if (d >= reqDist) continue;

      if (d < 1e-4) {
        // Deterministic lateral tie-breaker when two visitors share exact coordinates
        const ang = ((i * 7 + j * 13) % 12) * (Math.PI / 6);
        ox = Math.cos(ang);
        oz = Math.sin(ang);
        d = 1;
      } else {
        ox /= d;
        oz /= d;
      }

      const overlap = reqDist - d;
      const halfPush = overlap * 0.52 * pushRate;
      dxArr[i] += ox * halfPush;
      dzArr[i] += oz * halfPush;
      dxArr[j] -= ox * halfPush;
      dzArr[j] -= oz * halfPush;
    }
  }

  for (let i = 0; i < n; i++) {
    if (dxArr[i] === 0 && dzArr[i] === 0) continue;
    const v = visitors[i];
    const nx = Math.max(-7.55, Math.min(7.55, v.x + dxArr[i]));
    const nz = Math.min(19.6, v.z + dzArr[i]);
    if (!hitsGalleryCollider(nx, v.z, colliders, 0.36)) v.x = nx;
    if (!hitsGalleryCollider(v.x, nz, colliders, 0.36)) v.z = nz;
  }
}

/**
 * Picks next destination (preferring another room or an artwork when requested),
 * assigns staggered lateral viewing slots (±1.3m) when spots are shared,
 * and synchronizes pair followers so couples walk & pause side-by-side without overlapping.
 */
export function assignNextVisitorTarget(
  visitors: SchedulableVisitor[],
  idx: number,
  spots: VisitorTargetSpot[],
  colliders: GalleryColliderRect[],
  requireArtwork = false,
  rng: () => number = Math.random
): void {
  const v = visitors[idx];
  if (!v || spots.length === 0) return;

  // Couple follower mirrors its leader side-by-side with safe non-overlapping clearance
  if (v.pairLeaderIdx !== undefined) {
    const leader = visitors[v.pairLeaderIdx];
    if (leader && leader.waypoints.length > 0) {
      const dest = leader.waypoints[leader.waypoints.length - 1];
      const sideRightX = Math.cos(leader.targetLookYaw);
      const sideRightZ = -Math.sin(leader.targetLookYaw);
      const tryOffsets = [0.98, -0.98, 1.3, -1.3];
      let safeX = dest.x;
      let safeZ = dest.z;
      for (const off of tryOffsets) {
        const px = Math.max(-7.35, Math.min(7.35, dest.x + sideRightX * off));
        const pz = Math.min(19.6, dest.z + sideRightZ * off);
        if (!hitsGalleryCollider(px, pz, colliders, 0.36)) {
          safeX = px;
          safeZ = pz;
          break;
        }
      }

      v.waypoints = buildSafeGalleryPath(v.x, v.z, safeX, safeZ, Math.min(2.2, v.laneOffsetX + 0.65));
      v.waypointIdx = 0;
      v.targetLookYaw = leader.targetLookYaw;
      v.targetRoomIdx = leader.targetRoomIdx;
      v.targetIsArtwork = leader.targetIsArtwork;
      v.pendingPauseDuration = leader.pendingPauseDuration;
      v.isAtArtwork = false;
      return;
    }
  }

  const validSpots = spots.filter((s) => !hitsGalleryCollider(s.x, s.z, colliders, 0.36));
  const pool0 = validSpots.length > 0 ? validSpots : spots;
  const artworkPool = pool0.filter((s) => Boolean(s.isArtwork));
  const basePool = requireArtwork && artworkPool.length > 0 ? artworkPool : pool0;

  const otherRooms = basePool.filter((s) => s.roomIdx !== v.targetRoomIdx);
  const candidates = otherRooms.length > 0 ? otherRooms : basePool;
  const chosen = candidates[Math.floor(rng() * candidates.length)] ?? pool0[0];

  // Stagger laterally (±1.3m) if another visitor is already admiring or heading to the same spot
  const slot = computeStaggeredViewingSpot(chosen, visitors, idx, colliders, MUSEUM_VISITOR_MIN_SEPARATION);

  const pauseDuration = 30 + rng() * 90; // 30-120s naturalistic admiration stop
  v.waypoints = buildSafeGalleryPath(v.x, v.z, slot.x, slot.z, v.laneOffsetX);
  v.waypointIdx = 0;
  v.targetLookYaw = chosen.lookYaw;
  v.targetRoomIdx = chosen.roomIdx;
  v.targetIsArtwork = Boolean(chosen.isArtwork);
  v.pendingPauseDuration = pauseDuration;
  v.isAtArtwork = false;

  if (v.pairFollowerIdx !== undefined) {
    assignNextVisitorTarget(visitors, v.pairFollowerIdx, spots, colliders, requireArtwork, rng);
  }
}

/**
 * Resolves pause expiration with strict invariant:
 * Whenever real artworks exist & visitors.length > 1, at least 1 visitor remains stopped watching
 * an artwork until another visitor is already stopped watching one.
 */
export function resolveVisitorPauseExpiry(
  visitors: SchedulableVisitor[],
  idx: number,
  spots: VisitorTargetSpot[],
  colliders: GalleryColliderRect[],
  rng: () => number = Math.random
): boolean {
  const v = visitors[idx];
  if (!v || v.pauseTimer > 0) return false;

  const hasArtworkSpots = spots.some((s) => Boolean(s.isArtwork));
  if (
    hasArtworkSpots &&
    v.isAtArtwork &&
    visitors.length > 1 &&
    countPausedArtworkWatchers(visitors, idx) === 0
  ) {
    // Hold the last watcher slightly longer until someone else stops at an artwork
    v.pauseTimer = 3.5;

    // Ensure at least one other free visitor is dispatched toward an artwork right away
    if (countVisitorsHeadingToArtwork(visitors, idx) === 0) {
      const candidateIdx = visitors.findIndex(
        (other, j) =>
          j !== idx &&
          other.pairLeaderIdx === undefined &&
          !other.isAtArtwork &&
          !other.targetIsArtwork
      );
      if (candidateIdx >= 0) {
        visitors[candidateIdx].pauseTimer = 0;
        assignNextVisitorTarget(visitors, candidateIdx, spots, colliders, true, rng);
      }
    }
    return false;
  }

  assignNextVisitorTarget(visitors, idx, spots, colliders, false, rng);
  return true;
}
