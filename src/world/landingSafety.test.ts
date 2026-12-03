import test from 'node:test';
import assert from 'node:assert/strict';
import { LandingObstacle, resolveSafeLandingPoint } from './landingSafety';
import { ISLAND_ATTRACTIONS } from './islandAttractions';
import {
  BLOCCO_MONOLITH_POS,
  LUNA_PARK_POS,
  PIANO_ZONE_POS,
  RISO_ZONE_POS,
  ROUNDABOUTS,
  SCHOOL_POS,
  bridgeDeckInfoAt,
  islandCoastRadius,
  isPointInWater,
} from './terrainMath';

const TEST_OBSTACLES: LandingObstacle[] = [
  { id: 'school_main', x: SCHOOL_POS.x, z: SCHOOL_POS.z, radius: 19.5 },
  { id: 'ferris_tower', x: LUNA_PARK_POS.x + 18, z: LUNA_PARK_POS.z - 15, radius: 9.5 },
  { id: 'kiosk_ghigliottina', x: LUNA_PARK_POS.x - 19, z: LUNA_PARK_POS.z - 11, radius: 4.0 },
  { id: 'kiosk_ruota', x: LUNA_PARK_POS.x - 20, z: LUNA_PARK_POS.z + 9, radius: 4.0 },
  { id: 'kiosk_chianine', x: LUNA_PARK_POS.x - 4, z: LUNA_PARK_POS.z + 22, radius: 4.0 },
  { id: 'kiosk_slot', x: LUNA_PARK_POS.x + 14, z: LUNA_PARK_POS.z + 18, radius: 4.0 },
  { id: 'bowling_lane', x: LUNA_PARK_POS.x - 4, z: LUNA_PARK_POS.z - 19, radius: 8.6 },
  { id: 'cans_table', x: LUNA_PARK_POS.x + 17, z: LUNA_PARK_POS.z + 5, radius: 3.8 },
  { id: 'giant_riso', x: RISO_ZONE_POS.x - 6, z: RISO_ZONE_POS.z, radius: 8.4 },
  { id: 'terminal_enigma', x: RISO_ZONE_POS.x - 15.5, z: RISO_ZONE_POS.z, radius: 3.0 },
  { id: 'omni_totem', x: PIANO_ZONE_POS.x + 16.5, z: PIANO_ZONE_POS.z - 2.5, radius: 3.0 },
  { id: 'blocco_monolith', x: BLOCCO_MONOLITH_POS.x, z: BLOCCO_MONOLITH_POS.z, radius: 42.0 },
  ...ROUNDABOUTS.map((r, i) => ({
    id: `roundabout_center_${i}`,
    x: r.x,
    z: r.z,
    radius: r.radius * 0.44 + 0.8,
  })),
];

const LANDING_OPTS = {
  obstacles: TEST_OBSTACLES,
  isWater: (x: number, z: number) => isPointInWater(x, z),
  isOnBridge: (x: number, z: number) => bridgeDeckInfoAt(x, z).onBridge,
  coastRadiusAt: islandCoastRadius,
};

test('every attraction airliftTarget sits clear of collider obstacles and water', () => {
  for (const attr of ISLAND_ATTRACTIONS) {
    const { x, z } = attr.airliftTarget;
    const onBridge = bridgeDeckInfoAt(x, z).onBridge;
    if (!onBridge) {
      assert.equal(isPointInWater(x, z), false, `${attr.id} dropPoint (${x}, ${z}) in water`);
    }
    for (const obs of TEST_OBSTACLES) {
      const dist = Math.hypot(x - obs.x, z - obs.z);
      assert.ok(
        dist >= obs.radius + 1.8,
        `${attr.id} dropPoint (${x}, ${z}) too close to ${obs.id}: dist=${dist.toFixed(2)} < ${obs.radius + 1.8}`
      );
    }
  }
});

test('game attractions drop 5-7m beside their target while staying inside playable proximity', () => {
  for (const id of ['bowling', 'cans', 'ghigliottina', 'ruota', 'chianine', 'slot', 'risograph']) {
    const attr = ISLAND_ATTRACTIONS.find((a) => a.id === id)!;
    const dist = Math.hypot(
      attr.airliftTarget.x - attr.coords.x,
      attr.airliftTarget.z - attr.coords.z
    );
    assert.ok(dist >= 4.5 && dist <= 9.0, `${id} drop distance ${dist.toFixed(2)}m out of 4.5..9m band`);
  }
});

test('resolveSafeLandingPoint pushes clicks inside buildings, roundabout inflatables, monolith, or water to safe dry ground', () => {
  const unsafeTargets: [number, number][] = [
    [LUNA_PARK_POS.x + 18, LUNA_PARK_POS.z - 15], // Ferris tower center
    [LUNA_PARK_POS.x - 4, LUNA_PARK_POS.z - 19], // Bowling lane
    [RISO_ZONE_POS.x - 6, RISO_ZONE_POS.z], // Giant Risograph
    [0, 142], // Cow clown roundabout inflatable center
    [BLOCCO_MONOLITH_POS.x, BLOCCO_MONOLITH_POS.z], // North sea monolith
    [250, 250], // Deep ocean
  ];

  for (const [tx, tz] of unsafeTargets) {
    const safe = resolveSafeLandingPoint(tx, tz, LANDING_OPTS);
    assert.equal(
      isPointInWater(safe.x, safe.z),
      false,
      `Resolved point (${safe.x.toFixed(1)}, ${safe.z.toFixed(1)}) for (${tx}, ${tz}) should not be in water`
    );
    for (const obs of TEST_OBSTACLES) {
      const d = Math.hypot(safe.x - obs.x, safe.z - obs.z);
      assert.ok(d >= obs.radius + 2.2, `Resolved point still overlaps ${obs.id} (dist=${d.toFixed(2)})`);
    }
  }
});

test('resolveSafeLandingPoint allows helicopter landing directly onto the Panoramic Sea Bridge deck', () => {
  const safe = resolveSafeLandingPoint(186, 146, LANDING_OPTS);
  assert.ok(Math.hypot(safe.x - 186, safe.z - 146) < 0.5);
  assert.equal(bridgeDeckInfoAt(safe.x, safe.z).onBridge, true);
});
