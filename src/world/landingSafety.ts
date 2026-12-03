export interface Point2D {
  x: number;
  z: number;
}

export interface LandingObstacle {
  id: string;
  x: number;
  z: number;
  radius: number;
}

export interface SafeLandingOptions {
  obstacles: readonly LandingObstacle[];
  isWater: (x: number, z: number) => boolean;
  isOnBridge?: (x: number, z: number) => boolean;
  coastRadiusAt: (angleRad: number) => number;
  minCoastMargin?: number;
  carClearance?: number;
}

/**
 * Resolves a safe helicopter drop point outside static buildings, ferris legs,
 * Luna Park kiosks, trees, poles, roundabout center islands/inflatables,
 * the North sea monolith, and open water (while allowing landings on the Sea Bridge deck).
 */
export function resolveSafeLandingPoint(
  targetX: number,
  targetZ: number,
  options: SafeLandingOptions
): Point2D {
  const carMargin = options.carClearance ?? 2.35;
  const coastMargin = options.minCoastMargin ?? 5.5;

  const isPointClear = (cx: number, cz: number): boolean => {
    const onBridge = options.isOnBridge ? options.isOnBridge(cx, cz) : false;

    if (!onBridge) {
      if (options.isWater(cx, cz)) return false;
      const r = Math.hypot(cx, cz);
      const coastR = options.coastRadiusAt(Math.atan2(cz, cx));
      if (r > coastR - coastMargin) return false;
    }

    for (const obs of options.obstacles) {
      const dist = Math.hypot(cx - obs.x, cz - obs.z);
      if (dist < obs.radius + carMargin) {
        return false;
      }
    }
    return true;
  };

  if (isPointClear(targetX, targetZ)) {
    return { x: targetX, z: targetZ };
  }

  // Push outward directly from nearest overlapping obstacle first for deterministic 5-6m offset
  let pushX = 0;
  let pushZ = 0;
  for (const obs of options.obstacles) {
    const dx = targetX - obs.x;
    const dz = targetZ - obs.z;
    const d = Math.hypot(dx, dz);
    const minR = obs.radius + carMargin + 0.8;
    if (d < minR) {
      const ux = d > 0.05 ? dx / d : 1;
      const uz = d > 0.05 ? dz / d : 0;
      const candidateX = obs.x + ux * minR;
      const candidateZ = obs.z + uz * minR;
      if (isPointClear(candidateX, candidateZ)) {
        return { x: candidateX, z: candidateZ };
      }
      pushX += ux;
      pushZ += uz;
    }
  }

  // Spiral search starting near the outward push direction
  const baseAngle =
    Math.hypot(pushX, pushZ) > 0.01 ? Math.atan2(pushZ, pushX) : -Math.PI / 2;
  const radii = [2.5, 4.5, 6.5, 9.0, 12.0, 15.5, 19.5, 24.5, 30.0];
  const angleSteps = 16;

  for (const rad of radii) {
    for (let s = 0; s < angleSteps; s++) {
      const sign = s % 2 === 0 ? 1 : -1;
      const stepIdx = Math.ceil(s / 2);
      const a = baseAngle + sign * (stepIdx / angleSteps) * Math.PI * 2;
      const cx = targetX + Math.cos(a) * rad;
      const cz = targetZ + Math.sin(a) * rad;
      if (isPointClear(cx, cz)) {
        return { x: cx, z: cz };
      }
    }
  }

  // Guaranteed safe fallback: South Coastal Road gateway clear of center island
  return { x: -16, z: 142 };
}
