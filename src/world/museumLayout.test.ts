import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  MUSEUM_JOYPAD_TURN_SPEED,
  MUSEUM_WALK_SPEED_JOYPAD,
  MUSEUM_WALK_SPEED_KEYBOARD,
  computeMuseumGyroHeadDelta,
  computeMuseumRoomLayout,
  extractMuseumGyroHeadAngles,
  wrapAngleRad,
} from './museumLayout';

describe('computeMuseumRoomLayout (front walls first)', () => {
  it('places the first 2 artworks on FRONT North wall facing +Z (toward entering visitor)', () => {
    const layout = computeMuseumRoomLayout({
      roomMaxZ: 9.0,
      roomMinZ: -5.0,
      artworkCount: 2,
      isLastRoom: false,
    });
    assert.equal(layout.frontPanels.length, 0);
    assert.equal(layout.baffles.length, 0);
    assert.equal(layout.slots[0].wallRole, 'front');
    assert.equal(layout.slots[1].wallRole, 'front');
    assert.equal(layout.slots[0].normalZ, 1);
    assert.equal(layout.slots[0].rotY, 0);
    assert.ok(layout.slots[0].z < 0, 'front wall sits near roomMinZ (-5)');
    // Back wall slots only come AFTER front wall slots
    assert.equal(layout.slots[2].wallRole, 'back');
    assert.equal(layout.slots[3].wallRole, 'back');
    assert.equal(layout.slots[2].normalZ, -1);
    assert.ok(Math.abs(layout.slots[2].rotY - Math.PI) < 1e-6);
  });

  it('fills 4 FRONT wall slots before placing any artwork on the back wall', () => {
    const layout = computeMuseumRoomLayout({
      roomMaxZ: 9.0,
      roomMinZ: -5.0,
      artworkCount: 6,
      isLastRoom: false,
    });
    const firstFour = layout.slots.slice(0, 4);
    assert.ok(firstFour.every((s) => s.wallRole === 'front' && s.normalZ === 1 && s.rotY === 0));
    // Inner pair positioned symmetrically closer to portal arch for instant sightline
    assert.ok(Math.abs(firstFour[0].x) < Math.abs(firstFour[2].x));
    // 5th and 6th artworks go to the back wall
    assert.equal(layout.slots[4].wallRole, 'back');
    assert.equal(layout.slots[5].wallRole, 'back');
    assert.equal(layout.baffles.length, 0);
  });

  it('keeps comfortable frame spacing (> 2.6m center-to-center) on 4-slot front wall', () => {
    const layout = computeMuseumRoomLayout({
      roomMaxZ: 9.0,
      roomMinZ: -5.0,
      artworkCount: 8,
      isLastRoom: false,
    });
    const leftFront = layout.slots.filter((s) => s.wallRole === 'front' && s.x < 0);
    assert.equal(leftFront.length, 2);
    const gap = Math.abs(leftFront[1].x - leftFront[0].x);
    assert.ok(gap >= 2.8, `expected >= 2.8m center spacing, got ${gap}`);
  });

  it('adds sleek freestanding front panels in the final panoramic overlook room so it also opens with front works', () => {
    const layout = computeMuseumRoomLayout({
      roomMaxZ: -19.0,
      roomMinZ: -33.0,
      artworkCount: 4,
      isLastRoom: true,
    });
    assert.equal(layout.frontPanels.length, 2);
    // Leaves wide central panoramic vista corridor open between panels
    const leftEdge = layout.frontPanels[0].x + layout.frontPanels[0].width / 2;
    const rightEdge = layout.frontPanels[1].x - layout.frontPanels[1].width / 2;
    assert.ok(rightEdge - leftEdge >= 4.2, 'central panoramic corridor must remain wide open');
    assert.ok(layout.slots.slice(0, 4).every((s) => s.wallRole === 'front' && s.normalZ === 1));
  });

  it('adds baffles only when > 8 artworks and prioritizes inner corridor faces before outer faces', () => {
    const layout = computeMuseumRoomLayout({
      roomMaxZ: 9.0,
      roomMinZ: -5.0,
      artworkCount: 12,
      isLastRoom: false,
    });
    assert.equal(layout.baffles.length, 2);
    assert.ok(layout.slots.slice(0, 4).every((s) => s.wallRole === 'front'));
    assert.ok(layout.slots.slice(4, 8).every((s) => s.wallRole === 'back'));
    const firstBaffle = layout.slots[8];
    const lastBaffle = layout.slots[layout.slots.length - 1];
    assert.equal(firstBaffle.wallRole, 'baffle_inner');
    assert.equal(lastBaffle.wallRole, 'baffle_outer');
  });

  it('returns empty slots for 0 artworks', () => {
    const layout = computeMuseumRoomLayout({
      roomMaxZ: 9,
      roomMinZ: -5,
      artworkCount: 0,
      isLastRoom: false,
    });
    assert.equal(layout.slots.length, 0);
    assert.equal(layout.frontPanels.length, 0);
    assert.equal(layout.baffles.length, 0);
  });
});

describe('Museum contemplative speeds', () => {
  it('reduces walk and turn speeds significantly below previous sprint defaults', () => {
    assert.ok(MUSEUM_WALK_SPEED_JOYPAD <= 2.4 && MUSEUM_WALK_SPEED_JOYPAD >= 1.4);
    assert.ok(MUSEUM_WALK_SPEED_KEYBOARD <= 3.0 && MUSEUM_WALK_SPEED_KEYBOARD >= 2.0);
    assert.ok(MUSEUM_JOYPAD_TURN_SPEED <= 0.95 && MUSEUM_JOYPAD_TURN_SPEED >= 0.45);
  });
});

describe('Museum gyroscope head-look math', () => {
  it('returns neutral horizon (pitch≈0) when holding phone upright in portrait', () => {
    const head = extractMuseumGyroHeadAngles(0, 90, 0, 0);
    assert.ok(head !== null);
    assert.ok(Math.abs(head.yaw) < 1e-4, `expected yaw≈0, got ${head.yaw}`);
    assert.ok(Math.abs(head.pitch) < 1e-4, `expected pitch≈0, got ${head.pitch}`);
  });

  it('looks UP (+pitch) when tilting phone top back and DOWN (-pitch) when tilting forward', () => {
    const up = extractMuseumGyroHeadAngles(0, 112, 0, 0)!;
    const down = extractMuseumGyroHeadAngles(0, 68, 0, 0)!;
    assert.ok(up.pitch > 0.3, `expected positive pitch when looking up, got ${up.pitch}`);
    assert.ok(down.pitch < -0.3, `expected negative pitch when looking down, got ${down.pitch}`);
  });

  it('turns head LEFT (+yaw) on +alpha and wraps smoothly across 359° -> 1° compass seam', () => {
    const base = extractMuseumGyroHeadAngles(355, 90, 0, 0)!;
    const turnedLeft = extractMuseumGyroHeadAngles(5, 90, 0, 0)!;
    const delta = computeMuseumGyroHeadDelta(turnedLeft, base);
    // +10 degrees left (~+0.1745 rad), NOT -350 degrees!
    assert.ok(Math.abs(delta.yaw - (10 * Math.PI) / 180) < 0.02, `got ${delta.yaw}`);
  });

  it('returns horizontal pitch≈0 when holding phone upright in landscape (90°)', () => {
    const land = extractMuseumGyroHeadAngles(0, 0, -90, 90)!;
    assert.ok(Math.abs(land.pitch) < 1e-4, `expected pitch≈0 in landscape, got ${land.pitch}`);
  });

  it('returns null when orientation sensors yield null or non-finite values', () => {
    assert.equal(extractMuseumGyroHeadAngles(null, 90, 0, 0), null);
    assert.equal(extractMuseumGyroHeadAngles(0, Number.NaN, 0, 0), null);
  });

  it('wraps angles into [-PI, +PI]', () => {
    assert.ok(Math.abs(wrapAngleRad(Math.PI * 2 + 0.2) - 0.2) < 1e-6);
    assert.ok(Math.abs(wrapAngleRad(-Math.PI * 2 - 0.2) + 0.2) < 1e-6);
  });
});
