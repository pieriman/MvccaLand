import {
  GOKART_CONNECTOR_POINTS,
  GOKART_TRACK_Y,
  distanceToGokartTrack,
  isInGokartRunoffSand,
} from './gokartTrack';
import { FOOTBALL_PITCH, isInsideFootballPitch } from './footballPitch';

export interface Point2D {
  x: number;
  z: number;
}

export type SurfaceType = 'water' | 'pond' | 'sand' | 'grass' | 'wheat' | 'road' | 'parking';

export const ISLAND_SIZE = 860;
export const WATER_LEVEL = 0.0;
export const POND_CENTER: Point2D = { x: 96, z: -32 };
export const POND_RADIUS = 22;
export const POND_WATER_LEVEL = -0.35;

export const SCHOOL_POS: Point2D = { x: 0, z: -46 };
export const SCHOOL_HEIGHT = 11.5;
export const PARKING_POS: Point2D = { x: -30, z: -46 };
export const LUNA_PARK_POS: Point2D = { x: 102, z: 98 };
export const RISO_ZONE_POS: Point2D = { x: -116, z: 14 };
export const PIANO_ZONE_POS: Point2D = { x: -58, z: 106 };

export const TUNNEL_FLOOR_Y = 2.4;
export const TUNNEL_CEILING_Y = 7.4;
export const TUNNEL_HALF_W = 4.6;
export const TUNNEL_NS = { x: 0, zMin: -82, zMax: -10 };
export const TUNNEL_EW = { z: -46, xMin: -54, xMax: 44 };

export const TUNNEL_EXIT_POINTS: Point2D[] = [
  { x: 0, z: -15.5 }, // South portal arch
  { x: 0, z: -10.0 }, // South tunnel mouth
  { x: 0, z: -80.5 }, // North portal arch
  { x: 0, z: -86.0 }, // North tunnel mouth
  { x: 41.5, z: -46 }, // East portal arch
  { x: 48.0, z: -46 }, // East tunnel mouth
  { x: -51.5, z: -46 }, // West portal arch
  { x: -58.0, z: -46 }, // West tunnel mouth
];

export const BLOCCO_MONOLITH_POS: Point2D = { x: 0, z: -454 };

export const NORTH_BEACH_RAMP = {
  x: 0,
  zStart: -370,
  zEnd: -386.5,
  centerZ: -378.25,
  width: 11.5,
  length: 16.5,
  height: 4.2,
};

/**
 * Go-Kart center underground acceleration underpass ("Sottopasso Accelerazione"):
 * descends from the open Go-Kart infield (z = -266, y = GOKART_TRACK_Y),
 * passes underneath the North Go-Kart track (z ~ -330, dry tube floor y = -2.2m, ceiling y = 2.15m),
 * and climbs seamlessly straight into NORTH_BEACH_RAMP (z = -370) aimed at BLOCCO CREATIVO!
 */
export const GOKART_UNDERPASS = {
  x: 0,
  halfWidth: 5.0,
  entryTopZ: -264,
  downEndZ: -304,
  flatEndZ: -346,
  exitTopZ: -370,
  entryTopY: GOKART_TRACK_Y,
  floorY: -2.6,
  ceilingY: 1.95,
  bridgeCoverZMin: -349,
  bridgeCoverZMax: -310,
};

export const JUMP_RAMP_ZONES: { x: number; z: number; radius: number }[] = [
  { x: RISO_ZONE_POS.x + 14, z: RISO_ZONE_POS.z + 14, radius: 9.5 },
  { x: 26, z: 108, radius: 9.5 },
  { x: NORTH_BEACH_RAMP.x, z: NORTH_BEACH_RAMP.centerZ, radius: 14.5 },
];

export const BRIDGE_WAYPOINTS: Point2D[] = [
  { x: 76, z: 146 },
  { x: 132, z: 168 },
  { x: 186, z: 146 },
  { x: 214, z: 96 },
  { x: 198, z: 42 },
  { x: 138, z: 32 },
];
export const BRIDGE_DECK_WIDTH = 9.2;
export const BRIDGE_PEAK_Y = 4.9;

export const CRYSTAL_COORDS: [number, number, number][] = [
  [1, 74, -14],
  [2, -108, 92],
  [3, 28, -82],
];

// Roundabouts strictly at real multi-road intersections (plus Luna Park terminus hub)
export const ROUNDABOUTS: { x: number; z: number; radius: number }[] = [
  { x: 0, z: 142, radius: 10.5 }, // South Coastal Gateway (coastal_ring + south_spokes)
  { x: 0, z: 10, radius: 9.0 }, // South Tunnel Plaza (valley_ring + south_spokes + tunnel_ns)
  { x: 138, z: 32, radius: 9.5 }, // East Coastal Luna Park & Bridge Junction (coastal_ring + lunapark_branch)
  { x: 102, z: 98, radius: 9.0 }, // Luna Park Plaza Terminal
  { x: -146, z: 16, radius: 9.5 }, // West Coastal Junction (coastal_ring + risograph_branch)
  { x: -72, z: 16, radius: 7.5 }, // South-West Valley Risograph Junction (valley_ring + risograph_branch)
  { x: -64, z: 136, radius: 7.5 }, // South Coastal Piano Junction (coastal_ring + piano_branch)
  { x: -46, z: 42, radius: 8.0 }, // South-West Valley Piano & Via delle Fontanelle Base
  { x: -72, z: -46, radius: 8.5 }, // West Tunnel Portal Junction (valley_ring + tunnel_ew)
  { x: 60, z: -46, radius: 9.0 }, // East Tunnel Portal & Pond Blvd Junction (valley_ring + pond_boulevard + tunnel_ew)
  { x: 0, z: -102, radius: 8.5 }, // North Tunnel Portal Junction (valley_ring + north_spokes + tunnel_ns)
  { x: 0, z: -138, radius: 8.5 }, // North Coastal Gateway to Go-Kart Peninsula (coastal_ring + north_spokes + gokart_connector)
];

/**
 * Returns true when (x, z) lies inside any roundabout circle expanded/shrunk by `radiusOffset`.
 * Used to cleanly trim incoming road ribbons, border strips, and dashed centerlines so no
 * asphalt line cuts across roundabouts (including the Chameleon roundabout at (138, 32)).
 */
export function isInsideAnyRoundabout(x: number, z: number, radiusOffset = 0): boolean {
  for (const rb of ROUNDABOUTS) {
    const r = Math.max(0, rb.radius + radiusOffset);
    const dx = x - rb.x;
    const dz = z - rb.z;
    if (dx * dx + dz * dz <= r * r) return true;
  }
  return false;
}

export const TUNNEL_PATHS: { id: string; width: number; points: Point2D[] }[] = [
  {
    id: 'tunnel_ns',
    width: 6.8,
    points: [
      { x: 0, z: -102 },
      { x: 0, z: -46 },
      { x: 0, z: 10 },
    ],
  },
  {
    id: 'tunnel_ew',
    width: 6.8,
    points: [
      { x: -72, z: -46 },
      { x: 0, z: -46 },
      { x: 60, z: -46 },
    ],
  },
];

// Surface road network (widened outer coastal ring + Sea Bridge + inner valley ring + Via delle Fontanelle + Pond Blvd + Spokes/Branches)
export const ROAD_PATHS: { id: string; width: number; closed: boolean; points: Point2D[] }[] = [
  {
    id: 'coastal_ring',
    width: 7.6,
    closed: true,
    points: [
      { x: 0, z: 142 },
      ...BRIDGE_WAYPOINTS,
      { x: 144, z: -72 },
      { x: 74, z: -136 },
      { x: 0, z: -138 },
      { x: -66, z: -136 },
      { x: -138, z: -78 },
      { x: -146, z: 16 },
      { x: -126, z: 98 },
      { x: -64, z: 136 },
    ],
  },
  {
    id: 'valley_ring',
    width: 6.6,
    closed: true,
    points: [
      { x: 0, z: 10 },
      { x: 56, z: 12 },
      { x: 60, z: -46 },
      { x: 46, z: -96 },
      { x: 0, z: -102 },
      { x: -58, z: -94 },
      { x: -72, z: -46 },
      { x: -72, z: 16 },
      { x: -46, z: 42 },
    ],
  },
  {
    id: 'fontanelle',
    width: 6.4,
    closed: false,
    points: [
      { x: -46, z: 42 },
      { x: -38, z: 22 },
      { x: -32, z: 2 },
      { x: -30, z: -18 },
      { x: -30, z: -32 },
    ],
  },
  {
    id: 'pond_boulevard',
    width: 6.2,
    closed: false,
    points: [
      { x: 60, z: -46 },
      { x: 74, z: -12 },
      { x: 112, z: -6 },
      { x: 128, z: -34 },
      { x: 112, z: -62 },
      { x: 76, z: -60 },
      { x: 60, z: -46 },
    ],
  },
  {
    id: 'lunapark_branch',
    width: 6.8,
    closed: false,
    points: [
      { x: 138, z: 32 },
      { x: 122, z: 66 },
      { x: 102, z: 98 },
    ],
  },
  {
    id: 'risograph_branch',
    width: 6.6,
    closed: false,
    points: [
      { x: -146, z: 16 },
      { x: -116, z: 14 },
      { x: -72, z: 16 },
    ],
  },
  {
    id: 'south_spokes',
    width: 6.8,
    closed: false,
    points: [
      { x: 0, z: 142 },
      { x: 0, z: 78 },
      { x: 0, z: 10 },
    ],
  },
  {
    id: 'north_spokes',
    width: 6.8,
    closed: false,
    points: [
      { x: 0, z: -102 },
      { x: 0, z: -120 },
      { x: 0, z: -138 },
    ],
  },
  {
    id: 'piano_branch',
    width: 6.4,
    closed: false,
    points: [
      { x: -64, z: 136 },
      { x: -58, z: 106 },
      { x: -46, z: 42 },
    ],
  },
  {
    id: 'gokart_connector',
    width: 7.4,
    closed: false,
    points: GOKART_CONNECTOR_POINTS,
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
 * Irregular organic coastline radius for the island + smooth North Peninsula for the ~1000m Go-Kart track.
 */
export function islandCoastRadius(angle: number): number {
  const dNorth = Math.atan2(Math.sin(angle + Math.PI / 2), Math.cos(angle + Math.PI / 2));
  const northBulge = 216 * Math.exp(-Math.pow(Math.abs(dNorth) / 0.74, 3.2));
  return (
    184 +
    northBulge +
    16 * Math.cos(angle * 2 - 0.5) +
    12 * Math.sin(angle * 3 + 0.8) +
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

export const SAMPLED_ROADS = ROAD_PATHS.map((r) => ({
  id: r.id,
  width: r.width,
  closed: r.closed,
  samples: samplePolylinePoints(r.points, r.closed, 12),
}));

export interface BridgePathSample {
  x: number;
  z: number;
  deckY: number;
  tx: number;
  tz: number;
  nx: number;
  nz: number;
  t: number;
}

function buildBridgePathSamples(): BridgePathSample[] {
  // Match exact coastal_ring CatmullRom tangents across BRIDGE_WAYPOINTS using neighbor anchors
  const extPts: Point2D[] = [
    { x: 0, z: 142 },
    ...BRIDGE_WAYPOINTS,
    { x: 144, z: -72 },
  ];
  const rawPts: Point2D[] = [];
  const segCount = BRIDGE_WAYPOINTS.length - 1;
  const stepsPerSeg = 22;
  for (let i = 1; i <= segCount; i++) {
    const p0 = extPts[i - 1];
    const p1 = extPts[i];
    const p2 = extPts[i + 1];
    const p3 = extPts[i + 2];
    const steps = i === segCount ? stepsPerSeg + 1 : stepsPerSeg;
    for (let s = 0; s < steps; s++) {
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
      rawPts.push({ x, z });
    }
  }

  return rawPts.map((pt, i) => {
    const prev = rawPts[Math.max(0, i - 1)];
    const next = rawPts[Math.min(rawPts.length - 1, i + 1)];
    const dx = next.x - prev.x;
    const dz = next.z - prev.z;
    const len = Math.hypot(dx, dz) || 1;
    const tx = dx / len;
    const tz = dz / len;
    const t = i / Math.max(1, rawPts.length - 1);
    // Smooth arch rising gently from 2.4m shore roundabouts up to BRIDGE_PEAK_Y (4.9m) above sea
    const arch = Math.sin(Math.PI * t);
    const deckY = TUNNEL_FLOOR_Y + (BRIDGE_PEAK_Y - TUNNEL_FLOOR_Y) * Math.pow(Math.max(0, arch), 0.9);
    return {
      x: pt.x,
      z: pt.z,
      deckY,
      tx,
      tz,
      nx: -tz,
      nz: tx,
      t,
    };
  });
}

export const BRIDGE_PATH_SAMPLES: BridgePathSample[] = buildBridgePathSamples();

export function bridgeDeckInfoAt(
  x: number,
  z: number
): { onBridge: boolean; deckY: number; edgeDist: number; t: number } {
  // Fast AABB rejection around SE Sea Bridge arc
  if (x < 64 || x > 228 || z < 20 || z > 182) {
    return { onBridge: false, deckY: TUNNEL_FLOOR_Y, edgeDist: Infinity, t: 0 };
  }
  let bestDist = Infinity;
  let bestDeckY = TUNNEL_FLOOR_Y;
  let bestT = 0;
  for (let i = 0; i < BRIDGE_PATH_SAMPLES.length - 1; i++) {
    const a = BRIDGE_PATH_SAMPLES[i];
    const b = BRIDGE_PATH_SAMPLES[i + 1];
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const lenSq = dx * dx + dz * dz;
    const proj = lenSq > 1e-6 ? Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / lenSq)) : 0;
    const cx = a.x + proj * dx;
    const cz = a.z + proj * dz;
    const d = Math.hypot(x - cx, z - cz);
    if (d < bestDist) {
      bestDist = d;
      bestDeckY = a.deckY + (b.deckY - a.deckY) * proj;
      bestT = a.t + (b.t - a.t) * proj;
    }
  }
  const halfW = BRIDGE_DECK_WIDTH * 0.5 + 0.35;
  return {
    onBridge: bestDist <= halfW,
    deckY: bestDeckY,
    edgeDist: bestDist - halfW,
    t: bestT,
  };
}

export function roadSurfaceHeightAt(x: number, z: number): number {
  const terrainH = groundHeightAt(x, z);
  const br = bridgeDeckInfoAt(x, z);
  return br.onBridge ? Math.max(terrainH, br.deckY) : terrainH;
}

const FONTANELLE_SAMPLES =
  SAMPLED_ROADS.find((r) => r.id === 'fontanelle')?.samples ?? [];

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
 * Returns [0..1] carve weight for the open portal apron cuts right outside the 4 tunnel mouths,
 * so the hillside slopes cleanly down to TUNNEL_FLOOR_Y right in front of each tunnel entrance.
 */
function portalApproachMask(x: number, z: number): number {
  let w = 0;
  // South portal cut (around x=0, z in [-20, +6])
  if (Math.abs(x) < 13 && z >= -20 && z <= 6) {
    const lat = 1 - smoothstep(5.4, 12.6, Math.abs(x));
    const lon = 1 - smoothstep(-2, 6, z);
    w = Math.max(w, lat * (z < -2 ? 1 : lon));
  }
  // North portal cut (around x=0, z in [-102, -76])
  if (Math.abs(x) < 13 && z >= -102 && z <= -76) {
    const lat = 1 - smoothstep(5.4, 12.6, Math.abs(x));
    const lon = smoothstep(-102, -92, z);
    w = Math.max(w, lat * (z > -92 ? 1 : lon));
  }
  // East portal cut (around z=-46, x in [38, 60])
  if (Math.abs(z - TUNNEL_EW.z) < 13 && x >= 38 && x <= 60) {
    const lat = 1 - smoothstep(5.4, 12.6, Math.abs(z - TUNNEL_EW.z));
    const lon = 1 - smoothstep(50, 60, x);
    w = Math.max(w, lat * (x < 50 ? 1 : lon));
  }
  // West portal cut (around z=-46, x in [-72, -48])
  if (Math.abs(z - TUNNEL_EW.z) < 13 && x >= -72 && x <= -48) {
    const lat = 1 - smoothstep(5.4, 12.6, Math.abs(z - TUNNEL_EW.z));
    const lon = smoothstep(-72, -62, x);
    w = Math.max(w, lat * (x > -62 ? 1 : lon));
  }
  return w;
}

/**
 * Computes [0..1] tunnel corridor floor mask (inside the hill underneath the School & Parking).
 */
export function tunnelCorridorMask(x: number, z: number): number {
  let m = 0;
  // North-South corridor (x = 0, z in [-86, -6])
  if (Math.abs(x) < 7.2 && z >= -86 && z <= -6) {
    const lat = 1 - smoothstep(5.0, 7.2, Math.abs(x));
    m = Math.max(m, lat);
  }
  // East-West corridor (z = -46, x in [-58, +48])
  if (Math.abs(z - TUNNEL_EW.z) < 7.2 && x >= -58 && x <= 48) {
    const lat = 1 - smoothstep(5.0, 7.2, Math.abs(z - TUNNEL_EW.z));
    m = Math.max(m, lat);
  }
  // Central subterranean intersection hall (16m x 16m at (0, -46))
  if (Math.abs(x) < 10 && Math.abs(z - TUNNEL_EW.z) < 10) {
    const hall = (1 - smoothstep(7.2, 10, Math.abs(x))) * (1 - smoothstep(7.2, 10, Math.abs(z - TUNNEL_EW.z)));
    m = Math.max(m, hall);
  }
  return m;
}

/**
 * Pure deterministic surface terrain height at (x, z).
 * Ensures school hill at 11.5m, flat parking lot, eastern pond depression,
 * flat plazas, smooth tunnel portal approaches, and natural irregular coastline.
 */
export function groundHeightAt(x: number, z: number): number {
  const r = Math.hypot(x, z);
  const angle = Math.atan2(z, x);
  const coastR = islandCoastRadius(angle);

  const coastT = smoothstep(coastR - 12, coastR + 7, r);
  const baseElevation = lerp(2.3, -2.8, coastT);

  const rolling =
    0.58 * Math.sin(x * 0.026 + 0.4) * Math.cos(z * 0.024 - 0.3) +
    0.35 * Math.sin((x + z) * 0.04) +
    0.45;

  // School Hill (11.5m plateau at (0, -46) + parking at (-30, -46))
  const dSchool = Math.hypot((x - SCHOOL_POS.x) * 0.92, (z - SCHOOL_POS.z) * 1.05);
  const dParking = Math.hypot((x - PARKING_POS.x) * 1.12, (z - PARKING_POS.z) * 1.05);
  const schoolPlateFactor = 1 - smoothstep(22, 58, dSchool);
  const parkingPlateFactor = 1 - smoothstep(14, 34, dParking);
  const hillMask = Math.max(schoolPlateFactor, parkingPlateFactor);

  let h = baseElevation + rolling * (1 - coastT) * (1 - hillMask * 0.9);
  h = lerp(h, SCHOOL_HEIGHT, hillMask);

  // Via delle Fontanelle smooth climb ramp up to 11.5m along SW hill flank
  let minFontDist = Infinity;
  let fontProgress = 0;
  for (let i = 0; i < FONTANELLE_SAMPLES.length; i++) {
    const d = Math.hypot(x - FONTANELLE_SAMPLES[i].x, z - FONTANELLE_SAMPLES[i].z);
    if (d < minFontDist) {
      minFontDist = d;
      fontProgress = i / Math.max(1, FONTANELLE_SAMPLES.length - 1);
    }
  }
  if (minFontDist < 12) {
    const roadBlend = 1 - smoothstep(3.6, 12, minFontDist);
    const targetRoadH = lerp(TUNNEL_FLOOR_Y, SCHOOL_HEIGHT, smoothstep(0.06, 0.88, fontProgress));
    h = lerp(h, targetRoadH, roadBlend * 0.96);
  }

  // Open portal approach cuts right outside the 4 tunnel mouths
  const portalCut = portalApproachMask(x, z);
  if (portalCut > 0) {
    h = lerp(h, TUNNEL_FLOOR_Y, portalCut);
  }

  // Flatten Luna Park (South-East)
  const dLuna = Math.hypot(x - LUNA_PARK_POS.x, z - LUNA_PARK_POS.z);
  if (dLuna < 38) {
    const w = 1 - smoothstep(24, 38, dLuna);
    h = lerp(h, TUNNEL_FLOOR_Y, w);
  }

  // Flatten Risograph / Studio Zone (West) & Football Pitch Plateau (2.8m)
  const dRiso = Math.hypot(x - RISO_ZONE_POS.x, z - RISO_ZONE_POS.z);
  if (dRiso < 34) {
    const w = 1 - smoothstep(20, 34, dRiso);
    h = lerp(h, 2.8, w);
  }
  const pitchDx = Math.max(0, Math.abs(x - FOOTBALL_PITCH.centerX) - FOOTBALL_PITCH.lengthX * 0.5);
  const pitchDz = Math.max(0, Math.abs(z - FOOTBALL_PITCH.centerZ) - FOOTBALL_PITCH.widthZ * 0.5);
  const pitchEdgeDist = Math.hypot(pitchDx, pitchDz);
  if (pitchEdgeDist < 5.5) {
    const pw = 1 - smoothstep(1.0, 5.5, pitchEdgeDist);
    h = lerp(h, FOOTBALL_PITCH.groundY, pw);
  }

  // Flatten Piano / Omnichord Zone (South-West)
  const dPiano = Math.hypot(x - PIANO_ZONE_POS.x, z - PIANO_ZONE_POS.z);
  if (dPiano < 24) {
    const w = 1 - smoothstep(14, 24, dPiano);
    h = lerp(h, 2.35, w);
  }

  // Flatten Roundabout pads
  for (const rb of ROUNDABOUTS) {
    const dRb = Math.hypot(x - rb.x, z - rb.z);
    if (dRb < rb.radius + 7) {
      const w = 1 - smoothstep(rb.radius, rb.radius + 7, dRb);
      h = lerp(h, TUNNEL_FLOOR_Y, w);
    }
  }

  // Flatten Go-Kart Peninsula Track + Sand Runoff Aprons (North Peninsula z in [-375, -162])
  if (z < -150 && z > -388 && Math.abs(x) < 198) {
    const { dist: gkDist } = distanceToGokartTrack(x, z);
    if (gkDist < 26) {
      const w = 1 - smoothstep(10.5, 26, gkDist);
      h = lerp(h, GOKART_TRACK_Y, w);
    } else if (z >= -335 && z <= -180 && Math.abs(x) < 135) {
      // Gentle flat infield inside Go-Kart circuit
      h = lerp(h, GOKART_TRACK_Y + 0.15, 0.42);
    }
  }

  // Strictly guarantee dry land inside coastline (outside the pond) never dips below 0
  const dPond = Math.hypot(x - POND_CENTER.x, z - POND_CENTER.z);
  if (r < coastR - 4 && dPond >= POND_RADIUS) {
    h = Math.max(h, 0.35);
  }

  // Eastern Pond basin
  if (dPond < POND_RADIUS + 6) {
    const pondDepth = (1 - smoothstep(POND_RADIUS - 7, POND_RADIUS + 5, dPond)) * 4.5;
    h -= pondDepth;
  }

  return h;
}

/**
 * Smooth floor elevation along the Go-Kart central underground acceleration underpass.
 * Matches groundHeightAt(0, entryTopZ) at entry, dips to GOKART_UNDERPASS.floorY (-2.2m)
 * cleanly under the North Go-Kart track, and exits flush at NORTH_BEACH_RAMP.zStart (-370).
 */
export function gokartUnderpassFloorY(z: number, exitTopY?: number): number {
  const u = GOKART_UNDERPASS;
  const resolvedExitY = exitTopY ?? groundHeightAt(u.x, u.exitTopZ);
  if (z >= u.entryTopZ) return u.entryTopY;
  if (z > u.downEndZ) {
    const t = (u.entryTopZ - z) / (u.entryTopZ - u.downEndZ);
    return lerp(u.entryTopY, u.floorY, t);
  }
  if (z >= u.flatEndZ) return u.floorY;
  if (z > u.exitTopZ) {
    const t = (u.flatEndZ - z) / (u.flatEndZ - u.exitTopZ);
    return lerp(u.floorY, resolvedExitY, t);
  }
  return resolvedExitY;
}

/**
 * [0..1] terrain excavation weight along the Go-Kart underground acceleration underpass.
 */
export function gokartUnderpassMask(x: number, z: number): number {
  const u = GOKART_UNDERPASS;
  if (z > u.entryTopZ + 2 || z < u.exitTopZ - 2) return 0;
  const absX = Math.abs(x - u.x);
  if (absX >= u.halfWidth + 3.2) return 0;
  const lat = 1 - smoothstep(u.halfWidth + 0.15, u.halfWidth + 3.2, absX);
  let lon = 1;
  if (z > u.entryTopZ - 1.5) {
    lon = 1 - smoothstep(u.entryTopZ - 1.5, u.entryTopZ + 2, z);
  } else if (z < u.exitTopZ + 1.5) {
    lon = smoothstep(u.exitTopZ - 2, u.exitTopZ + 1.5, z);
  }
  return lat * lon;
}

/**
 * Returns true when a 3D vehicle point is driving inside or along the ramps of the dry
 * Go-Kart underground acceleration underpass (and NOT driving on the Go-Kart track bridge above!).
 */
export function isPointInGokartUnderpass(x: number, y: number, z: number): boolean {
  const u = GOKART_UNDERPASS;
  if (Math.abs(x - u.x) > u.halfWidth + 0.8) return false;
  if (z > u.entryTopZ + 1.0 || z < u.exitTopZ - 1.5) return false;
  // When passing underneath the North Go-Kart track deck, distinguish upper track (y ~ 2.6+) from lower tube (y ~ -2.2..2.1)
  if (z <= u.bridgeCoverZMax + 1.5 && z >= u.bridgeCoverZMin - 1.5) {
    return y <= u.ceilingY + 0.25;
  }
  const floorY = gokartUnderpassFloorY(z);
  return y <= floorY + 3.8;
}

/**
 * Returns true when the vehicle is on the magnetic acceleration boost strip
 * inside the underpass or rolling right onto the North beach jump ramp.
 */
export function isPointInUnderpassBoostZone(x: number, y: number, z: number): boolean {
  if (isPointInGokartUnderpass(x, y, z)) return true;
  // Seamless continuation across NORTH_BEACH_RAMP itself
  if (
    Math.abs(x - NORTH_BEACH_RAMP.x) <= NORTH_BEACH_RAMP.width * 0.55 &&
    z <= GOKART_UNDERPASS.exitTopZ + 2 &&
    z >= NORTH_BEACH_RAMP.zEnd - 2 &&
    y >= -0.5 &&
    y <= 8.5
  ) {
    return true;
  }
  return false;
}

/**
 * Heightfield / lower terrain floor height that carves out the subterranean tunnel corridors
 * at TUNNEL_FLOOR_Y = 2.4m (School Hill) AND the Go-Kart center acceleration underpass.
 * (Surface decks above are capped separately by solid overpass meshes and static physics slabs.)
 */
export function tunnelFloorHeightAt(x: number, z: number): number {
  const surfH = groundHeightAt(x, z);
  const tMask = tunnelCorridorMask(x, z);
  let h = tMask > 0 ? lerp(surfH, TUNNEL_FLOOR_Y, tMask) : surfH;
  const uMask = gokartUnderpassMask(x, z);
  if (uMask > 0) {
    const uY = gokartUnderpassFloorY(z);
    h = lerp(h, Math.min(h, uY), uMask);
  }
  return h;
}

/**
 * Checks whether a 3D position (x, y, z) is physically inside one of the two intersecting tunnels.
 */
export function isPointInTunnel(x: number, y: number, z: number): boolean {
  if (y > TUNNEL_CEILING_Y + 0.4) return false;
  const inNS = Math.abs(x) < TUNNEL_HALF_W + 0.6 && z >= TUNNEL_NS.zMin && z <= TUNNEL_NS.zMax;
  const inEW =
    Math.abs(z - TUNNEL_EW.z) < TUNNEL_HALF_W + 0.6 && x >= TUNNEL_EW.xMin && x <= TUNNEL_EW.xMax;
  return inNS || inEW;
}

export function isPointInPond(x: number, z: number): boolean {
  const dPond = Math.hypot(x - POND_CENTER.x, z - POND_CENTER.z);
  return dPond < POND_RADIUS - 2.5 && groundHeightAt(x, z) < POND_WATER_LEVEL - 0.1;
}

export function isPointInWater(x: number, z: number, y?: number): boolean {
  const br = bridgeDeckInfoAt(x, z);
  if (br.onBridge && (y === undefined || y >= WATER_LEVEL + 0.5)) {
    return false;
  }
  // Waterproof Go-Kart underground acceleration underpass stays 100% dry even below y = 0!
  if (
    Math.abs(x - GOKART_UNDERPASS.x) <= GOKART_UNDERPASS.halfWidth + 0.8 &&
    z <= GOKART_UNDERPASS.entryTopZ + 1.0 &&
    z >= GOKART_UNDERPASS.exitTopZ - 1.5
  ) {
    return false;
  }
  const h = groundHeightAt(x, z);
  return h < WATER_LEVEL - 0.35 || isPointInPond(x, z);
}

export function getSurfaceType(x: number, z: number): SurfaceType {
  if (bridgeDeckInfoAt(x, z).onBridge) return 'road';
  if (isPointInPond(x, z)) return 'pond';
  const h = groundHeightAt(x, z);
  if (h < WATER_LEVEL - 0.1) return 'water';

  // Parking lot rectangle near (-30, -46)
  if (Math.abs(x - PARKING_POS.x) < 13 && Math.abs(z - PARKING_POS.z) < 15) {
    return 'parking';
  }

  if (z < -160 && Math.abs(x) < 188) {
    if (distanceToGokartTrack(x, z).dist <= 0.2) return 'road';
    if (isInGokartRunoffSand(x, z)) return 'sand';
  }

  const { dist } = distanceToRoadNetwork(x, z);
  if (dist <= 0.1) return 'road';

  if (h < 0.95) return 'sand';

  if (isInsideFootballPitch(x, z, 2.5)) {
    return 'grass';
  }

  // Wheat fields (South-West & North-East)
  const inSWWheat = x < -35 && x > -128 && z > 42 && z < 118 && h > 1.0;
  const inNEWheat = x > 42 && x < 126 && z < -68 && z > -128 && h > 1.0;
  if (inSWWheat || inNEWheat) return 'wheat';

  return 'grass';
}

/**
 * Returns true when a point lies in the North Sea zone in front of or around the giant
 * "BLOCCO CREATIVO" monolith (e.g. after launching off the North beach ramp).
 */
export function isInBloccoCreativoSeaZone(x: number, z: number): boolean {
  const dx = x - BLOCCO_MONOLITH_POS.x;
  const dz = z - BLOCCO_MONOLITH_POS.z;
  if (Math.hypot(dx, dz) <= 140) return true;
  return z <= -365 && Math.abs(dx) <= 135;
}

export function getNearestSafeShore(x: number, z: number): { x: number; y: number; z: number } {
  if (isPointInPond(x, z)) {
    const angle = Math.atan2(z - POND_CENTER.z, x - POND_CENTER.x);
    const sx = POND_CENTER.x + Math.cos(angle) * (POND_RADIUS + 7);
    const sz = POND_CENTER.z + Math.sin(angle) * (POND_RADIUS + 7);
    return { x: sx, y: groundHeightAt(sx, sz) + 1.5, z: sz };
  }
  if (isInBloccoCreativoSeaZone(x, z)) {
    return {
      x: PARKING_POS.x,
      y: SCHOOL_HEIGHT + 1.5,
      z: PARKING_POS.z,
    };
  }
  const angle = Math.atan2(z, x);
  const coastR = islandCoastRadius(angle);
  const safeR = Math.min(Math.hypot(x, z), coastR - 26);
  const sx = Math.cos(angle) * Math.max(0, safeR);
  const sz = Math.sin(angle) * Math.max(0, safeR);
  return { x: sx, y: groundHeightAt(sx, sz) + 1.5, z: sz };
}

export function distanceToRoadCenterline(x: number, z: number): number {
  let minCenterDist = Infinity;

  for (const road of SAMPLED_ROADS) {
    const pts = road.samples;
    const n = road.closed ? pts.length : pts.length - 1;
    for (let i = 0; i < n; i++) {
      const a = pts[i];
      const b = pts[(i + 1) % pts.length];
      const d = distanceToSegment(x, z, a.x, a.z, b.x, b.z);
      if (d < minCenterDist) minCenterDist = d;
    }
  }

  for (const tun of TUNNEL_PATHS) {
    for (let i = 0; i < tun.points.length - 1; i++) {
      const a = tun.points[i];
      const b = tun.points[i + 1];
      const d = distanceToSegment(x, z, a.x, a.z, b.x, b.z);
      if (d < minCenterDist) minCenterDist = d;
    }
  }

  // Go-Kart circuit centerline (distanceToGokartTrack returns distance outside half-width 6.0m)
  const gkCenterDist = distanceToGokartTrack(x, z).dist + 6.0;
  if (gkCenterDist < minCenterDist) minCenterDist = gkCenterDist;

  return minCenterDist;
}

export function isNearTunnelExit(x: number, z: number, minClearance = 10.0): boolean {
  for (const ex of TUNNEL_EXIT_POINTS) {
    if (Math.hypot(x - ex.x, z - ex.z) < minClearance) return true;
  }
  return false;
}

export function isTreeLocationClear(x: number, z: number): boolean {
  if (isPointInWater(x, z)) return false;
  if (getSurfaceType(x, z) !== 'grass') return false;
  if (distanceToRoadCenterline(x, z) < 7.0) return false;
  if (distanceToRoadNetwork(x, z).dist < 3.0) return false;
  if (isNearTunnelExit(x, z, 10.0)) return false;
  if (tunnelCorridorMask(x, z) > 0.01) return false;
  if (Math.hypot(x, z + 46) < 26) return false;
  if (Math.hypot(x + 30, z + 46) < 20) return false;
  if (Math.hypot(x - LUNA_PARK_POS.x, z - LUNA_PARK_POS.z) < 34) return false;
  if (Math.hypot(x - RISO_ZONE_POS.x, z - RISO_ZONE_POS.z) < 28) return false;
  if (Math.hypot(x - PIANO_ZONE_POS.x, z - PIANO_ZONE_POS.z) < 24) return false;
  if (isInsideFootballPitch(x, z, 6.0)) return false;
  if (z < -158 && distanceToGokartTrack(x, z).dist < 9.5) return false;
  if (Math.abs(x - 24) < 24 && Math.abs(z + 182) < 24) return false;
  if (Math.abs(x - NORTH_BEACH_RAMP.x) < 14 && z <= -252 && z > -405) return false;
  if (Math.hypot(x + 94, z - 72) < 12) return false;
  if (Math.hypot(x - 82, z + 82) < 12) return false;
  return true;
}

export function isPoleOutsideRoads(x: number, z: number, outerEdgeMargin = 1.8): boolean {
  if (isPointInWater(x, z)) return false;
  const br = bridgeDeckInfoAt(x, z);
  if (br.onBridge || br.edgeDist < outerEdgeMargin) return false;
  if (distanceToRoadNetwork(x, z).dist < outerEdgeMargin) return false;
  if (distanceToGokartTrack(x, z).dist < 6.0) return false;
  if (isInsideFootballPitch(x, z, 4.5)) return false;
  if (tunnelCorridorMask(x, z) > 0.01) return false;
  if (isNearTunnelExit(x, z, 6.5)) return false;
  if (Math.abs(x - NORTH_BEACH_RAMP.x) < 11.5 && z <= -256 && z >= -394) return false;
  return true;
}

export function isPointOnAnyRamp(x: number, z: number): boolean {
  for (const r of JUMP_RAMP_ZONES) {
    if (Math.hypot(x - r.x, z - r.z) <= r.radius) return true;
  }
  if (
    Math.abs(x - GOKART_UNDERPASS.x) <= GOKART_UNDERPASS.halfWidth + 2.5 &&
    z <= GOKART_UNDERPASS.flatEndZ + 2 &&
    z >= NORTH_BEACH_RAMP.zEnd - 2
  ) {
    return true;
  }
  return false;
}

export function isNearSchoolParking(x: number, z: number, y = SCHOOL_HEIGHT): boolean {
  if (y < SCHOOL_HEIGHT - 3.2) return false; // underground tunnel traffic is not on top of parking!
  return Math.hypot(x - PARKING_POS.x, z - PARKING_POS.z) < 18 || Math.hypot(x + 12, z + 26) < 15;
}
