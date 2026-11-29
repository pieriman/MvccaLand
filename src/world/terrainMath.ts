export interface Point2D {
  x: number;
  z: number;
}

export type SurfaceType = 'water' | 'pond' | 'sand' | 'grass' | 'wheat' | 'road' | 'parking';

export const ISLAND_SIZE = 360;
export const WATER_LEVEL = 0.0;
export const POND_CENTER: Point2D = { x: 78, z: -28 };
export const POND_RADIUS = 20;
export const POND_WATER_LEVEL = -0.35;

export const SCHOOL_POS: Point2D = { x: 0, z: -46 };
export const SCHOOL_HEIGHT = 11.5;
export const PARKING_POS: Point2D = { x: -30, z: -46 };
export const LUNA_PARK_POS: Point2D = { x: 74, z: 72 };
export const RISO_ZONE_POS: Point2D = { x: -78, z: 12 };

export const ROUNDABOUTS: { x: number; z: number; radius: number }[] = [
  { x: 0, z: 96, radius: 9.5 }, // South Gateway
  { x: 94, z: 24, radius: 9.0 }, // East Luna Park junction
  { x: -96, z: 14, radius: 9.0 }, // West Risograph junction
  { x: 52, z: -38, radius: 8.5 }, // Via delle Fontanelle base
];

// Control points for clean, non-overlapping road splines
export const ROAD_PATHS: { id: string; width: number; closed: boolean; points: Point2D[] }[] = [
  {
    id: 'perimeter',
    width: 7.4,
    closed: true,
    points: [
      { x: 0, z: 96 },
      { x: 52, z: 92 },
      { x: 94, z: 68 },
      { x: 94, z: 24 },
      { x: 96, z: -55 },
      { x: 52, z: -96 },
      { x: -42, z: -98 },
      { x: -94, z: -55 },
      { x: -96, z: 14 },
      { x: -86, z: 68 },
      { x: -45, z: 94 },
    ],
  },
  {
    id: 'fontanelle',
    width: 6.4,
    closed: false,
    points: [
      { x: 52, z: -38 },
      { x: 42, z: -56 },
      { x: 24, z: -76 },
      { x: -6, z: -74 },
      { x: -30, z: -64 },
      { x: -30, z: -46 },
    ],
  },
  {
    id: 'fontanelle_east_link',
    width: 6.4,
    closed: false,
    points: [
      { x: 94, z: 24 },
      { x: 64, z: 4 },
      { x: 52, z: -38 },
    ],
  },
  {
    id: 'lunapark_branch',
    width: 6.6,
    closed: false,
    points: [
      { x: 94, z: 24 },
      { x: 84, z: 48 },
      { x: 74, z: 64 },
    ],
  },
  {
    id: 'risograph_branch',
    width: 6.6,
    closed: false,
    points: [
      { x: -96, z: 14 },
      { x: -84, z: 14 },
      { x: -68, z: 14 },
    ],
  },
];

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

/**
 * Computes irregular organic coastline radius at angle theta around center.
 */
export function islandCoastRadius(angle: number): number {
  return (
    144 +
    15 * Math.cos(angle * 2 - 0.5) +
    11 * Math.sin(angle * 3 + 0.8) +
    8 * Math.cos(angle * 5 + 1.4) +
    5 * Math.sin(angle * 7 - 0.3)
  );
}

export function distanceToSegment(px: number, pz: number, ax: number, az: number, bx: number, bz: number): number {
  const dx = bx - ax;
  const dz = bz - az;
  const lenSq = dx * dx + dz * dz;
  if (lenSq < 1e-6) return Math.hypot(px - ax, pz - az);
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / lenSq));
  return Math.hypot(px - (ax + t * dx), pz - (az + t * dz));
}

function samplePolylinePoints(pts: Point2D[], closed: boolean, stepsPerSeg = 8): Point2D[] {
  const out: Point2D[] = [];
  const count = closed ? pts.length : pts.length - 1;
  for (let i = 0; i < count; i++) {
    const p0 = pts[(i - 1 + pts.length) % pts.length];
    const p1 = pts[i];
    const p2 = pts[(i + 1) % pts.length];
    const p3 = pts[(i + 2) % pts.length];
    const c0 = !closed && i === 0 ? p1 : p0;
    const c3 = !closed && i === count - 1 ? p2 : p3;
    for (let s = 0; s < stepsPerSeg; s++) {
      const t = s / stepsPerSeg;
      const t2 = t * t;
      const t3 = t2 * t;
      const x =
        0.5 *
        (2 * p1.x +
          (-c0.x + p2.x) * t +
          (2 * c0.x - 5 * p1.x + 4 * p2.x - c3.x) * t2 +
          (-c0.x + 3 * p1.x - 3 * p2.x + c3.x) * t3);
      const z =
        0.5 *
        (2 * p1.z +
          (-c0.z + p2.z) * t +
          (2 * c0.z - 5 * p1.z + 4 * p2.z - c3.z) * t2 +
          (-c0.z + 3 * p1.z - 3 * p2.z + c3.z) * t3);
      out.push({ x, z });
    }
  }
  if (!closed) out.push(pts[pts.length - 1]);
  return out;
}

const SAMPLED_ROADS = ROAD_PATHS.map((r) => ({
  id: r.id,
  width: r.width,
  closed: r.closed,
  samples: samplePolylinePoints(r.points, r.closed, 10),
}));

export function distanceToRoadNetwork(x: number, z: number): { dist: number; width: number } {
  let minDist = Infinity;
  let bestWidth = 6.5;

  for (const rb of ROUNDABOUTS) {
    const d = Math.hypot(x - rb.x, z - rb.z) - rb.radius;
    if (d < minDist) {
      minDist = d;
      bestWidth = 3.5;
    }
  }

  for (const road of SAMPLED_ROADS) {
    const pts = road.samples;
    const n = road.closed ? pts.length : pts.length - 1;
    for (let i = 0; i < n; i++) {
      const a = pts[i];
      const b = pts[(i + 1) % pts.length];
      const d = distanceToSegment(x, z, a.x, a.z, b.x, b.z) - road.width * 0.5;
      if (d < minDist) {
        minDist = d;
        bestWidth = road.width;
      }
    }
  }

  return { dist: minDist, width: bestWidth };
}

/**
 * Pure deterministic terrain height at (x, z).
 * Ensures school hill at 11.5m, flat parking lot, eastern pond depression,
 * flat Luna Park & Risograph plazas, and natural irregular coastline.
 */
export function groundHeightAt(x: number, z: number): number {
  const r = Math.hypot(x, z);
  const angle = Math.atan2(z, x);
  const coastR = islandCoastRadius(angle);

  // Coastline drop-off into sea (-2.6m outside irregular coast, crosses 0m near coastR - 2.6)
  const coastT = smoothstep(coastR - 10, coastR + 6, r);
  const baseElevation = lerp(2.2, -2.6, coastT);

  // Gentle organic Tuscan rolling hills (never drops below base ground inside land)
  const rolling =
    0.55 * Math.sin(x * 0.032 + 0.4) * Math.cos(z * 0.028 - 0.3) +
    0.35 * Math.sin((x + z) * 0.05) +
    0.45;

  // School Hill (11.5m plateau at (0, -46) + parking at (-30, -46))
  const dSchool = Math.hypot((x - SCHOOL_POS.x) * 0.95, (z - SCHOOL_POS.z) * 1.05);
  const dParking = Math.hypot((x - PARKING_POS.x) * 1.15, (z - PARKING_POS.z) * 1.05);
  const schoolPlateFactor = 1 - smoothstep(22, 62, dSchool);
  const parkingPlateFactor = 1 - smoothstep(14, 38, dParking);
  const hillMask = Math.max(schoolPlateFactor, parkingPlateFactor);

  // Combine base + hill
  let h = baseElevation + rolling * (1 - coastT) * (1 - hillMask * 0.9);
  h = lerp(h, SCHOOL_HEIGHT, hillMask);

  // Via delle Fontanelle smooth climb ramp so the road winds cleanly up to 11.5m
  const fontanelle = SAMPLED_ROADS[1].samples;
  let minFontDist = Infinity;
  let fontProgress = 0;
  for (let i = 0; i < fontanelle.length; i++) {
    const d = Math.hypot(x - fontanelle[i].x, z - fontanelle[i].z);
    if (d < minFontDist) {
      minFontDist = d;
      fontProgress = i / (fontanelle.length - 1);
    }
  }
  if (minFontDist < 12) {
    const roadBlend = 1 - smoothstep(3.5, 12, minFontDist);
    const targetRoadH = lerp(2.4, SCHOOL_HEIGHT, smoothstep(0.05, 0.88, fontProgress));
    h = lerp(h, targetRoadH, roadBlend * 0.92);
  }

  // Flatten Luna Park (South-East)
  const dLuna = Math.hypot(x - LUNA_PARK_POS.x, z - LUNA_PARK_POS.z);
  if (dLuna < 36) {
    const w = 1 - smoothstep(22, 36, dLuna);
    h = lerp(h, 2.2, w);
  }

  // Flatten Risograph Zone (West)
  const dRiso = Math.hypot(x - RISO_ZONE_POS.x, z - RISO_ZONE_POS.z);
  if (dRiso < 32) {
    const w = 1 - smoothstep(18, 32, dRiso);
    h = lerp(h, 3.0, w);
  }

  // Flatten Roundabout pads so discs sit flush with zero clipping
  for (const rb of ROUNDABOUTS) {
    const dRb = Math.hypot(x - rb.x, z - rb.z);
    if (dRb < rb.radius + 7) {
      const w = 1 - smoothstep(rb.radius, rb.radius + 7, dRb);
      h = lerp(h, 2.15, w);
    }
  }

  // Strictly guarantee dry land inside coastline (outside the pond) never dips below 0
  const dPond = Math.hypot(x - POND_CENTER.x, z - POND_CENTER.z);
  if (r < coastR - 3.5 && dPond >= POND_RADIUS) {
    h = Math.max(h, 0.35);
  }

  // Eastern Pond basin (only below-zero pocket inside the island)
  if (dPond < POND_RADIUS + 6) {
    const pondDepth = (1 - smoothstep(POND_RADIUS - 7, POND_RADIUS + 5, dPond)) * 4.4;
    h -= pondDepth;
  }

  return h;
}

export function isPointInPond(x: number, z: number): boolean {
  const dPond = Math.hypot(x - POND_CENTER.x, z - POND_CENTER.z);
  return dPond < POND_RADIUS - 2.5 && groundHeightAt(x, z) < POND_WATER_LEVEL - 0.1;
}

export function isPointInWater(x: number, z: number): boolean {
  const h = groundHeightAt(x, z);
  return h < WATER_LEVEL - 0.35 || isPointInPond(x, z);
}

export function getSurfaceType(x: number, z: number): SurfaceType {
  if (isPointInPond(x, z)) return 'pond';
  const h = groundHeightAt(x, z);
  if (h < WATER_LEVEL - 0.1) return 'water';

  // Parking lot rectangle near (-30, -46)
  if (Math.abs(x - PARKING_POS.x) < 13 && Math.abs(z - PARKING_POS.z) < 15) {
    return 'parking';
  }

  const { dist } = distanceToRoadNetwork(x, z);
  if (dist <= 0.1) return 'road';

  if (h < 0.95) return 'sand';

  // Wheat fields (South-West & North-East)
  const inSWWheat = x < -25 && x > -88 && z > 35 && z < 88 && h > 1.0;
  const inNEWheat = x > 28 && x < 85 && z < -48 && z > -92 && h > 1.0;
  if (inSWWheat || inNEWheat) return 'wheat';

  return 'grass';
}

/**
 * Finds nearest dry shore / road point for Helicopter rescue.
 */
export function getNearestSafeShore(x: number, z: number): { x: number; y: number; z: number } {
  if (isPointInPond(x, z)) {
    const angle = Math.atan2(z - POND_CENTER.z, x - POND_CENTER.x);
    const sx = POND_CENTER.x + Math.cos(angle) * (POND_RADIUS + 6);
    const sz = POND_CENTER.z + Math.sin(angle) * (POND_RADIUS + 6);
    return { x: sx, y: groundHeightAt(sx, sz) + 1.5, z: sz };
  }
  const angle = Math.atan2(z, x);
  const coastR = islandCoastRadius(angle);
  const safeR = Math.min(Math.hypot(x, z), coastR - 22);
  const sx = Math.cos(angle) * Math.max(0, safeR);
  const sz = Math.sin(angle) * Math.max(0, safeR);
  return { x: sx, y: groundHeightAt(sx, sz) + 1.5, z: sz };
}

export function isNearSchoolParking(x: number, z: number): boolean {
  return Math.hypot(x - PARKING_POS.x, z - PARKING_POS.z) < 18 || Math.hypot(x - -12, z - -26) < 15;
}
