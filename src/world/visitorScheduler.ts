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

/**
 * Picks next destination (preferring another room or an artwork when requested)
 * and synchronizes pair followers so couples walk & pause as a cohesive unit.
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

  // Couple follower mirrors its leader rather than wandering off alone
  if (v.pairLeaderIdx !== undefined) {
    const leader = visitors[v.pairLeaderIdx];
    if (leader && leader.waypoints.length > 0) {
      const dest = leader.waypoints[leader.waypoints.length - 1];
      const sideRightX = Math.cos(leader.targetLookYaw);
      const sideRightZ = -Math.sin(leader.targetLookYaw);
      const partnerX = Math.max(-7.3, Math.min(7.3, dest.x + sideRightX * 0.72));
      const partnerZ = dest.z + sideRightZ * 0.72;
      const safeX = !hitsGalleryCollider(partnerX, partnerZ, colliders, 0.36) ? partnerX : dest.x;
      const safeZ = !hitsGalleryCollider(partnerX, partnerZ, colliders, 0.36) ? partnerZ : dest.z;

      v.waypoints = buildSafeGalleryPath(v.x, v.z, safeX, safeZ, Math.min(2.2, v.laneOffsetX + 0.55));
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

  const pauseDuration = 30 + rng() * 90; // 30-120s naturalistic admiration stop
  v.waypoints = buildSafeGalleryPath(v.x, v.z, chosen.x, chosen.z, v.laneOffsetX);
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
