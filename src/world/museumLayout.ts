/**
 * Pure testable layout, speed tuning, and W3C DeviceOrientation head-look math
 * for the elevated Rally Museum interior (decoupled from Three.js / DOM).
 */

export type MuseumWallRole = 'front' | 'back' | 'baffle_inner' | 'baffle_outer';

export interface MuseumMountSlot {
  x: number;
  z: number;
  rotY: number;
  normalX: number;
  normalZ: number;
  wallRole: MuseumWallRole;
}

export interface MuseumFreestandingWallSpec {
  x: number;
  z: number;
  width: number;
  height: number;
  depth: number;
}

export interface MuseumRoomLayout {
  slots: MuseumMountSlot[];
  /** Optional freestanding front showcase panels used in the final panoramic overlook room. */
  frontPanels: MuseumFreestandingWallSpec[];
  /** Optional longitudinal freestanding gallery baffles added only when > front+back works exist. */
  baffles: MuseumFreestandingWallSpec[];
}

/** Contemplative museum locomotion & look speeds (tuned slower & smoother than island pace). */
export const MUSEUM_WALK_SPEED_KEYBOARD = 2.65; // m/s (down from 5.6 sprint)
export const MUSEUM_WALK_SPEED_JOYPAD = 2.15; // m/s soft contemplative stroll on touch
export const MUSEUM_JOYPAD_TURN_SPEED = 0.78; // rad/s (~45°/s max at rim, down from 1.9)
export const MUSEUM_DRAG_YAW_SENS = 0.0042; // rad/px (smooth head turn)
export const MUSEUM_DRAG_PITCH_SENS = 0.0034; // rad/px
export const MUSEUM_INERTIA_GAIN = 11.5;
export const MUSEUM_INERTIA_DAMP = 10.5;
export const MUSEUM_PITCH_LIMIT = 0.68; // rad (~39° up/down)
export const MUSEUM_DEFAULT_PITCH = -0.02;

/**
 * Computes deterministic, museum-curated artwork mount slots for a gallery room.
 * Visitors enter at `roomMaxZ` walking North (`-Z`) looking straight toward `roomMinZ`.
 *
 * Strict placement priority so every room opens with immediate visual impact ahead:
 *  1. FRONT walls (`wallRole: 'front'`, `normalZ: +1`, `rotY: 0`) flanking the far North portal
 *     (or sleek freestanding panoramic showcase panels in the final overlook room).
 *  2. BACK walls (`wallRole: 'back'`, `normalZ: -1`, `rotY: Math.PI`) flanking the South entry portal.
 *  3. Interior freestanding BAFFLES (`baffle_inner` corridor-facing FIRST, then `baffle_outer`).
 */
export function computeMuseumRoomLayout(params: {
  roomMaxZ: number;
  roomMinZ: number;
  artworkCount: number;
  isLastRoom: boolean;
}): MuseumRoomLayout {
  const { roomMaxZ, roomMinZ, artworkCount, isLastRoom } = params;
  const count = Math.max(0, Math.floor(artworkCount));
  const slots: MuseumMountSlot[] = [];
  const frontPanels: MuseumFreestandingWallSpec[] = [];
  const baffles: MuseumFreestandingWallSpec[] = [];

  if (count === 0) {
    return { slots, frontPanels, baffles };
  }

  const frontZ = isLastRoom ? roomMinZ + 5.2 + 0.21 : roomMinZ + 0.24;
  const backZ = roomMaxZ - 0.24;

  // 1. FRONT WALLS FIRST (immediately facing the visitor upon entering the room)
  const useFourFront = count >= 3;
  if (isLastRoom) {
    // Keep wide central panoramic vista corridor open while giving real front showcase walls
    const panelZ = roomMinZ + 5.2;
    const panelH = 3.25;
    const panelThick = 0.34;
    if (useFourFront) {
      for (const side of [-1, 1] as const) {
        frontPanels.push({
          x: side * 5.2,
          z: panelZ,
          width: 5.7,
          height: panelH,
          depth: panelThick,
        });
      }
    } else {
      for (const side of [-1, 1] as const) {
        frontPanels.push({
          x: side * 4.45,
          z: panelZ,
          width: 3.4,
          height: panelH,
          depth: panelThick,
        });
      }
    }
  }

  const frontXs = useFourFront ? [-3.7, 3.7, -6.7, 6.7] : [-4.2, 4.2];
  for (const fx of frontXs) {
    slots.push({
      x: fx,
      z: frontZ,
      rotY: 0,
      normalX: 0,
      normalZ: 1,
      wallRole: 'front',
    });
  }

  // 2. BACK WALLS SECOND (only reached after front walls are filled)
  const remainingAfterFront = Math.max(0, count - slots.length);
  const useFourBack = remainingAfterFront >= 3;
  const backXs = useFourBack ? [-3.7, 3.7, -6.7, 6.7] : [-4.2, 4.2];
  for (const bx of backXs) {
    slots.push({
      x: bx,
      z: backZ,
      rotY: Math.PI,
      normalX: 0,
      normalZ: -1,
      wallRole: 'back',
    });
  }

  // 3. FREESTANDING INTERIOR BAFFLES THIRD (only when > 8 works in a single category)
  if (count > slots.length) {
    const neededOnBaffles = count - slots.length;
    const perSide = Math.max(2, Math.ceil(neededOnBaffles / 4));
    const maxBaffleD = isLastRoom ? 5.2 : 8.6;
    const baffleD = Math.min(maxBaffleD, Math.max(4.4, perSide * 2.55));
    const baffleThick = 0.34;
    const baffleH = 3.35;
    const baffleCenterZ = isLastRoom ? roomMinZ + 9.4 : (roomMaxZ + roomMinZ) / 2;

    const innerSlots: MuseumMountSlot[] = [];
    const outerSlots: MuseumMountSlot[] = [];

    for (const bx of [-4.25, 4.25]) {
      baffles.push({
        x: bx,
        z: baffleCenterZ,
        width: baffleThick,
        height: baffleH,
        depth: baffleD,
      });

      for (let s = 0; s < perSide; s++) {
        // Order from far North (-Z) to near South (+Z) or center outward symmetrically
        const az = baffleCenterZ + (s - (perSide - 1) / 2) * (baffleD / perSide);
        innerSlots.push({
          x: bx + (bx < 0 ? baffleThick / 2 + 0.04 : -(baffleThick / 2 + 0.04)),
          z: az,
          rotY: bx < 0 ? Math.PI / 2 : -Math.PI / 2,
          normalX: bx < 0 ? 1 : -1,
          normalZ: 0,
          wallRole: 'baffle_inner',
        });
        outerSlots.push({
          x: bx + (bx < 0 ? -(baffleThick / 2 + 0.04) : baffleThick / 2 + 0.04),
          z: az,
          rotY: bx < 0 ? -Math.PI / 2 : Math.PI / 2,
          normalX: bx < 0 ? -1 : 1,
          normalZ: 0,
          wallRole: 'baffle_outer',
        });
      }
    }

    // Interleave left/right inner corridor slots first, then outer window-side slots
    slots.push(...innerSlots, ...outerSlots);
  }

  return { slots, frontPanels, baffles };
}

/** Wraps an angle in radians to the shortest signed range [-PI, +PI]. */
export function wrapAngleRad(angle: number): number {
  if (!Number.isFinite(angle)) return 0;
  let a = (angle + Math.PI) % (Math.PI * 2);
  if (a < 0) a += Math.PI * 2;
  return a - Math.PI;
}

interface Quat {
  x: number;
  y: number;
  z: number;
  w: number;
}

function mulQuat(a: Quat, b: Quat): Quat {
  return {
    x: a.w * b.x + a.x * b.w + a.y * b.z - a.z * b.y,
    y: a.w * b.y - a.x * b.z + a.y * b.w + a.z * b.x,
    z: a.w * b.z + a.x * b.y - a.y * b.x + a.z * b.w,
    w: a.w * b.w - a.x * b.x - a.y * b.y - a.z * b.z,
  };
}

function quatFromEulerYXZ(x: number, y: number, z: number): Quat {
  const c1 = Math.cos(x / 2);
  const c2 = Math.cos(y / 2);
  const c3 = Math.cos(z / 2);
  const s1 = Math.sin(x / 2);
  const s2 = Math.sin(y / 2);
  const s3 = Math.sin(z / 2);
  return {
    x: s1 * c2 * c3 + c1 * s2 * s3,
    y: c1 * s2 * c3 - s1 * c2 * s3,
    z: c1 * c2 * s3 - s1 * s2 * c3,
    w: c1 * c2 * c3 + s1 * s2 * s3,
  };
}

function quatFromAxisAngle(ax: number, ay: number, az: number, rad: number): Quat {
  const s = Math.sin(rad / 2);
  return { x: ax * s, y: ay * s, z: az * s, w: Math.cos(rad / 2) };
}

function rotateForwardMinusZ(q: Quat): { x: number; y: number; z: number } {
  // q * (0, 0, -1, 0) * conj(q)
  const ix = -q.y;
  const iy = q.x;
  const iz = -q.w;
  const iw = q.z;
  return {
    x: ix * q.w + iw * -q.x + iy * -q.z - iz * -q.y,
    y: iy * q.w + iw * -q.y + iz * -q.x - ix * -q.z,
    z: iz * q.w + iw * -q.z + ix * -q.y - iy * -q.x,
  };
}

export interface HeadAnglesRad {
  yaw: number;
  pitch: number;
}

const Q_CAM_FIX = quatFromAxisAngle(1, 0, 0, -Math.PI / 2);

/**
 * Extracts continuous world head-look yaw & pitch (radians, Three.js YXZ convention)
 * from W3C `DeviceOrientationEvent` (`alpha`, `beta`, `gamma`) and `screen.orientation.angle`.
 *
 * Matches standard Three.js `DeviceOrientationControls` across 0°, 90°, 180°, 270°:
 *  - Holding phone upright in portrait (`beta=90, gamma=0, alpha=0, orient=0`) => yaw=0, pitch=0
 *  - Turning phone LEFT (+alpha) => +yaw (camera looks LEFT)
 *  - Turning phone RIGHT (-alpha) => -yaw (camera looks RIGHT)
 *  - Tilting phone UP (beta > 90 in portrait) => +pitch (camera looks UP)
 *  - Tilting phone DOWN (beta < 90 in portrait) => -pitch (camera looks DOWN)
 */
export function extractMuseumGyroHeadAngles(
  alphaDeg: number | null | undefined,
  betaDeg: number | null | undefined,
  gammaDeg: number | null | undefined,
  screenAngleDeg = 0
): HeadAnglesRad | null {
  if (
    typeof alphaDeg !== 'number' ||
    typeof betaDeg !== 'number' ||
    typeof gammaDeg !== 'number' ||
    !Number.isFinite(alphaDeg) ||
    !Number.isFinite(betaDeg) ||
    !Number.isFinite(gammaDeg)
  ) {
    return null;
  }

  const deg2rad = Math.PI / 180;
  const alpha = alphaDeg * deg2rad;
  const beta = betaDeg * deg2rad;
  const gamma = gammaDeg * deg2rad;
  const orient = screenAngleDeg * deg2rad;

  // Classic W3C ZXY device quaternion mapped into Three.js Y-up camera space
  let q = quatFromEulerYXZ(beta, alpha, -gamma);
  q = mulQuat(q, Q_CAM_FIX);
  q = mulQuat(q, quatFromAxisAngle(0, 0, 1, -orient));

  const fwd = rotateForwardMinusZ(q);
  const clampedY = Math.max(-0.985, Math.min(0.985, fwd.y));
  return {
    yaw: Math.atan2(-fwd.x, -fwd.z),
    pitch: Math.asin(clampedY),
  };
}

/**
 * Computes relative head-look offset around a calibrated neutral pose (`base`),
 * safely wrapping yaw across the ±PI seam and clamping pitch within comfortable limits.
 */
export function computeMuseumGyroHeadDelta(
  current: HeadAnglesRad,
  base: HeadAnglesRad,
  maxPitchRad = MUSEUM_PITCH_LIMIT
): HeadAnglesRad {
  return {
    yaw: wrapAngleRad(current.yaw - base.yaw),
    pitch: Math.max(-maxPitchRad, Math.min(maxPitchRad, current.pitch - base.pitch)),
  };
}
