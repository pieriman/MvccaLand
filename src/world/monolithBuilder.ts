import * as THREE from 'three';
import * as CANNON from 'cannon-es';
import { BLOCCO_MONOLITH_POS, NORTH_BEACH_RAMP, WATER_LEVEL, groundHeightAt } from './terrainMath';
import { classifySeaState } from '../services/weatherService';

export interface MonolithWaveFoamRig {
  update: (elapsed: number, windSpeedKmh: number) => void;
}

interface GlyphSpec {
  width: number;
  outer: [number, number][];
  holes?: [number, number][][];
}

const GLYPH_H = 6.0;

const BLOCK_GLYPHS: Record<string, GlyphSpec> = {
  B: {
    width: 5.1,
    outer: [
      [0, 0],
      [4.25, 0],
      [5.1, 0.75],
      [5.1, 2.35],
      [4.35, 3.0],
      [4.95, 3.6],
      [4.95, 5.25],
      [4.15, GLYPH_H],
      [0, GLYPH_H],
    ],
    holes: [
      [
        [1.25, 1.1],
        [1.25, 2.45],
        [3.55, 2.45],
        [3.85, 2.15],
        [3.85, 1.4],
        [3.55, 1.1],
      ],
      [
        [1.25, 3.55],
        [1.25, 4.9],
        [3.45, 4.9],
        [3.72, 4.65],
        [3.72, 3.8],
        [3.45, 3.55],
      ],
    ],
  },
  L: {
    width: 4.2,
    outer: [
      [0, 0],
      [4.2, 0],
      [4.2, 1.25],
      [1.25, 1.25],
      [1.25, GLYPH_H],
      [0, GLYPH_H],
    ],
  },
  O: {
    width: 5.2,
    outer: [
      [0.85, 0],
      [4.35, 0],
      [5.2, 0.85],
      [5.2, 5.15],
      [4.35, GLYPH_H],
      [0.85, GLYPH_H],
      [0, 5.15],
      [0, 0.85],
    ],
    holes: [
      [
        [1.55, 1.25],
        [1.25, 1.55],
        [1.25, 4.45],
        [1.55, 4.75],
        [3.65, 4.75],
        [3.95, 4.45],
        [3.95, 1.55],
        [3.65, 1.25],
      ],
    ],
  },
  C: {
    width: 4.9,
    outer: [
      [0.8, 0],
      [4.9, 0],
      [4.9, 1.2],
      [1.3, 1.2],
      [1.3, 4.8],
      [4.9, 4.8],
      [4.9, GLYPH_H],
      [0.8, GLYPH_H],
      [0, 5.2],
      [0, 0.8],
    ],
  },
  R: {
    width: 5.1,
    outer: [
      [0, 0],
      [1.25, 0],
      [1.25, 2.45],
      [2.55, 2.45],
      [3.85, 0],
      [5.15, 0],
      [3.8, 2.65],
      [4.95, 3.45],
      [4.95, 5.2],
      [4.15, GLYPH_H],
      [0, GLYPH_H],
    ],
    holes: [
      [
        [1.25, 3.55],
        [1.25, 4.95],
        [3.45, 4.95],
        [3.72, 4.68],
        [3.72, 3.82],
        [3.45, 3.55],
      ],
    ],
  },
  E: {
    width: 4.6,
    outer: [
      [0, 0],
      [4.6, 0],
      [4.6, 1.15],
      [1.25, 1.15],
      [1.25, 2.45],
      [3.9, 2.45],
      [3.9, 3.5],
      [1.25, 3.5],
      [1.25, 4.85],
      [4.6, 4.85],
      [4.6, GLYPH_H],
      [0, GLYPH_H],
    ],
  },
  A: {
    width: 5.4,
    outer: [
      [0, 0],
      [1.35, 0],
      [1.75, 1.35],
      [3.65, 1.35],
      [4.05, 0],
      [5.4, 0],
      [3.45, GLYPH_H],
      [1.95, GLYPH_H],
    ],
    holes: [
      [
        [1.98, 2.45],
        [2.7, 4.65],
        [3.42, 2.45],
      ],
    ],
  },
  T: {
    width: 5.0,
    outer: [
      [1.85, 0],
      [3.15, 0],
      [3.15, 4.8],
      [5.0, 4.8],
      [5.0, GLYPH_H],
      [0, GLYPH_H],
      [0, 4.8],
      [1.85, 4.8],
    ],
  },
  I: {
    width: 2.0,
    outer: [
      [0, 0],
      [2.0, 0],
      [2.0, GLYPH_H],
      [0, GLYPH_H],
    ],
  },
  V: {
    width: 5.4,
    outer: [
      [1.95, 0],
      [3.45, 0],
      [5.4, GLYPH_H],
      [4.05, GLYPH_H],
      [2.7, 1.55],
      [1.35, GLYPH_H],
      [0, GLYPH_H],
    ],
  },
};

function createExtrudedWordLine(
  text: string,
  scale: number,
  letterGap: number,
  depth: number,
  mat: THREE.Material,
  enableShadows: boolean
): THREE.Group {
  const row = new THREE.Group();
  const letters = text.split('');
  let rawTotalW = 0;
  for (let i = 0; i < letters.length; i++) {
    rawTotalW += BLOCK_GLYPHS[letters[i]].width;
    if (i < letters.length - 1) rawTotalW += letterGap;
  }

  let cursorX = -rawTotalW * 0.5 * scale;
  for (const ch of letters) {
    const spec = BLOCK_GLYPHS[ch];
    const shape = new THREE.Shape();
    spec.outer.forEach(([px, py], idx) => {
      if (idx === 0) shape.moveTo(px * scale, py * scale);
      else shape.lineTo(px * scale, py * scale);
    });
    shape.closePath();

    if (spec.holes) {
      for (const holePts of spec.holes) {
        const hole = new THREE.Path();
        holePts.forEach(([hx, hy], idx) => {
          if (idx === 0) hole.moveTo(hx * scale, hy * scale);
          else hole.lineTo(hx * scale, hy * scale);
        });
        hole.closePath();
        shape.holes.push(hole);
      }
    }

    const geo = new THREE.ExtrudeGeometry(shape, {
      depth,
      bevelEnabled: true,
      bevelThickness: 0.22,
      bevelSize: 0.16,
      bevelSegments: 2,
      curveSegments: 4,
    });
    geo.computeVertexNormals();
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(cursorX, 0, 0);
    mesh.castShadow = enableShadows;
    mesh.receiveShadow = enableShadows;
    row.add(mesh);

    cursorX += (spec.width + letterGap) * scale;
  }
  return row;
}

/**
 * Builds the colossal (+300%) pure-yellow #FFB511 "BLOCCO CREATIVO" architectural monolith
 * in the North Sea (75m wide, 24m above water, 30m deep), with pure-yellow 3D extruded letters
 * recessed into a deep front niche (zero black outlines/textures) and dynamic sea foam waves.
 */
export function buildBloccoCreativoMonolith(
  group: THREE.Group,
  staticColliders: CANNON.Body[],
  isSoftwareGl: boolean
): MonolithWaveFoamRig {
  const monW = 75.0;
  const monAboveH = 24.0;
  const monBelowH = 6.0;
  const monH = monAboveH + monBelowH; // 30m tall total, dipping down to y = -6 below waterline
  const monD = 30.0;
  const nicheDepth = 2.8;
  const enableShadows = !isSoftwareGl;

  const monolith = new THREE.Group();
  monolith.position.set(BLOCCO_MONOLITH_POS.x, WATER_LEVEL, BLOCCO_MONOLITH_POS.z);

  const yellowBlockMat = new THREE.MeshStandardMaterial({
    color: 0xffb511,
    roughness: 0.44,
    metalness: 0.04,
  });

  // Main rear core block ending at front recessed wall z = +12.2 (halfD - nicheDepth)
  const coreDepth = monD - nicheDepth;
  const coreMesh = new THREE.Mesh(new THREE.BoxGeometry(monW, monH, coreDepth), yellowBlockMat);
  coreMesh.position.set(0, (monAboveH - monBelowH) * 0.5, -nicheDepth * 0.5);
  coreMesh.castShadow = enableShadows;
  coreMesh.receiveShadow = enableShadows;
  monolith.add(coreMesh);

  // Architectural front niche framing pillars, lintel, and waterline base sill extending to z = +15.0
  const sideW = 4.6;
  const cavityW = monW - sideW * 2; // 65.8m open recess width
  const frontBezelZ = monD * 0.5 - nicheDepth * 0.5; // center of 2.8m frame depth
  const blockMidY = (monAboveH - monBelowH) * 0.5;

  for (const sx of [-1, 1] as const) {
    const pillar = new THREE.Mesh(new THREE.BoxGeometry(sideW, monH, nicheDepth), yellowBlockMat);
    pillar.position.set(sx * (monW * 0.5 - sideW * 0.5), blockMidY, frontBezelZ);
    pillar.castShadow = enableShadows;
    pillar.receiveShadow = enableShadows;
    monolith.add(pillar);
  }

  const lintelH = 3.2; // y = 20.8..24.0
  const lintel = new THREE.Mesh(new THREE.BoxGeometry(cavityW, lintelH, nicheDepth), yellowBlockMat);
  lintel.position.set(0, monAboveH - lintelH * 0.5, frontBezelZ);
  lintel.castShadow = enableShadows;
  lintel.receiveShadow = enableShadows;
  monolith.add(lintel);

  const sillTopY = 4.6; // Sits 4.6m above WATER_LEVEL so waves break cleanly below lettering
  const sillH = sillTopY + monBelowH; // 10.6m tall from y=-6..+4.6
  const sill = new THREE.Mesh(new THREE.BoxGeometry(cavityW, sillH, nicheDepth), yellowBlockMat);
  sill.position.set(0, sillTopY - sillH * 0.5, frontBezelZ);
  sill.castShadow = enableShadows;
  sill.receiveShadow = enableShadows;
  monolith.add(sill);

  // Recessed pure-yellow 3D extruded lettering inside the niche (z = +12.2 back wall, depth ~2.0m)
  const recessWallZ = monD * 0.5 - nicheDepth;
  const rowBlocco = createExtrudedWordLine('BLOCCO', 1.15, 1.15, 2.0, yellowBlockMat, enableShadows);
  rowBlocco.position.set(0, 13.0, recessWallZ);
  const rowCreativo = createExtrudedWordLine('CREATIVO', 1.12, 1.0, 2.0, yellowBlockMat, enableShadows);
  rowCreativo.position.set(0, 5.4, recessWallZ);
  monolith.add(rowBlocco, rowCreativo);

  // Animated White Breaking Waves & Sea Foam Collar around the monolith waterline (y ~ WATER_LEVEL)
  const foamGroup = new THREE.Group();
  const foamMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    emissive: 0xdff5ff,
    emissiveIntensity: 0.18,
    roughness: 0.72,
    transparent: true,
    opacity: 0.88,
  });

  const buildFoamCollar = (w: number, d: number, thickness: number, height: number): THREE.Group => {
    const collar = new THREE.Group();
    const front = new THREE.Mesh(new THREE.BoxGeometry(w, height, thickness), foamMat);
    front.position.set(0, 0, d * 0.5 + thickness * 0.45);
    const back = new THREE.Mesh(new THREE.BoxGeometry(w, height, thickness), foamMat);
    back.position.set(0, 0, -(d * 0.5 + thickness * 0.45));
    const left = new THREE.Mesh(new THREE.BoxGeometry(thickness, height, d + thickness * 1.9), foamMat);
    left.position.set(-(w * 0.5 + thickness * 0.45), 0, 0);
    const right = new THREE.Mesh(new THREE.BoxGeometry(thickness, height, d + thickness * 1.9), foamMat);
    right.position.set(w * 0.5 + thickness * 0.45, 0, 0);
    collar.add(front, back, left, right);
    return collar;
  };

  const innerFoam = buildFoamCollar(monW + 0.6, monD + 0.6, 2.6, 0.75);
  innerFoam.position.y = 0.25;
  const outerFoam = buildFoamCollar(monW + 5.8, monD + 5.8, 2.2, 0.36);
  outerFoam.position.y = 0.08;
  foamGroup.add(innerFoam, outerFoam);

  // Breaking surf crest rollers hugging front & flank waterline
  const waveCrests: { mesh: THREE.Mesh; baseX: number; baseZ: number; phase: number; axis: 'z' | 'x' }[] = [];
  const crestGeoZ = new THREE.CylinderGeometry(0.62, 0.85, 8.4, 10);
  crestGeoZ.rotateZ(Math.PI / 2);
  for (let i = 0; i < 8; i++) {
    const xPos = -33 + i * 9.4;
    const m = new THREE.Mesh(crestGeoZ, foamMat);
    const baseZ = monD * 0.5 + 1.5;
    m.position.set(xPos, 0.28, baseZ);
    foamGroup.add(m);
    waveCrests.push({ mesh: m, baseX: xPos, baseZ, phase: i * 0.82, axis: 'z' });
  }
  const crestGeoX = new THREE.CylinderGeometry(0.55, 0.78, 7.2, 10);
  crestGeoX.rotateX(Math.PI / 2);
  for (const sx of [-1, 1] as const) {
    for (let j = 0; j < 3; j++) {
      const zPos = -10 + j * 10;
      const m = new THREE.Mesh(crestGeoX, foamMat);
      const baseX = sx * (monW * 0.5 + 1.4);
      m.position.set(baseX, 0.26, zPos);
      foamGroup.add(m);
      waveCrests.push({ mesh: m, baseX, baseZ: zPos, phase: j * 1.1 + (sx > 0 ? 1.5 : 0), axis: 'x' });
    }
  }

  monolith.add(foamGroup);
  group.add(monolith);

  // Solid full-size physics collider covering the colossal 75x30x30m monolith
  const monoBody = new CANNON.Body({ mass: 0, type: CANNON.Body.STATIC });
  monoBody.addShape(new CANNON.Box(new CANNON.Vec3(monW * 0.5 + 0.6, monH * 0.5, monD * 0.5 + 0.6)));
  monoBody.position.set(BLOCCO_MONOLITH_POS.x, blockMidY, BLOCCO_MONOLITH_POS.z);
  staticColliders.push(monoBody);

  return {
    update: (elapsed: number, windSpeedKmh: number) => {
      const sea = classifySeaState(windSpeedKmh);
      const ampScale = 0.65 + sea.waveAmp * 2.1; // Scales cleanly with Chiusi calm..storm sea state
      const speedScale = 1.6 + sea.waveSpeed * 0.55;

      innerFoam.position.y = 0.18 + Math.sin(elapsed * speedScale) * 0.18 * ampScale;
      const sInner = 1 + Math.sin(elapsed * speedScale * 0.85) * 0.025 * ampScale;
      innerFoam.scale.set(sInner, 0.85 + ampScale * 0.32, sInner);

      outerFoam.position.y = 0.05 + Math.cos(elapsed * speedScale * 0.9 + 0.8) * 0.14 * ampScale;
      const sOuter = 1.0 + (0.5 + 0.5 * Math.sin(elapsed * speedScale * 0.7 - 1.1)) * 0.045 * ampScale;
      outerFoam.scale.set(sOuter, 0.75 + ampScale * 0.25, sOuter);

      for (const wc of waveCrests) {
        const w = Math.sin(elapsed * speedScale + wc.phase);
        const surge = (0.5 + 0.5 * w) * 1.45 * ampScale;
        wc.mesh.position.y = 0.16 + Math.max(0, w) * 0.48 * ampScale;
        if (wc.axis === 'z') {
          wc.mesh.position.z = wc.baseZ + surge;
        } else {
          wc.mesh.position.x = wc.baseX + Math.sign(wc.baseX) * surge;
        }
        wc.mesh.scale.set(1, 0.65 + Math.max(0, w) * 0.8 * ampScale, 1 + Math.max(0, w) * 0.45);
      }
    },
  };
}

/**
 * Builds a wide solid sand-beach jump ramp at the North shore directly facing BLOCCO CREATIVO.
 */
export function buildNorthBeachJumpRamp(
  group: THREE.Group,
  staticColliders: CANNON.Body[],
  isSoftwareGl: boolean
): void {
  const rx = NORTH_BEACH_RAMP.x;
  const rz = NORTH_BEACH_RAMP.centerZ;
  const w = NORTH_BEACH_RAMP.width;
  const len = NORTH_BEACH_RAMP.length;
  const height = NORTH_BEACH_RAMP.height;

  const entryY = groundHeightAt(rx, NORTH_BEACH_RAMP.zStart);
  const rampAngle = Math.atan2(height, len);
  const rampHyp = Math.hypot(len, height);
  // Position sloped deck so its South bottom face meets entryY flush (-0.08m into sand) and rises to +height at North lip
  const deckCenterY = entryY + height * 0.5 - 0.16;

  const rampGrp = new THREE.Group();
  const deckMat = new THREE.MeshStandardMaterial({ color: 0xffb511, roughness: 0.48 });
  const sideMat = new THREE.MeshStandardMaterial({ color: 0xff48b0, roughness: 0.52 });
  const curbMat = new THREE.MeshStandardMaterial({ color: 0xfaf7f0, roughness: 0.45 });

  // Note: rotation.x = +rampAngle lifts the -Z North end upward (+y = -localZ * sin(+angle))
  const deck = new THREE.Mesh(new THREE.BoxGeometry(w, 0.44, rampHyp), deckMat);
  deck.position.set(rx, deckCenterY, rz);
  deck.rotation.x = rampAngle;
  deck.castShadow = !isSoftwareGl;
  deck.receiveShadow = !isSoftwareGl;
  rampGrp.add(deck);

  // Side curb rails along ramp edges
  for (const sx of [-1, 1] as const) {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.72, rampHyp), sideMat);
    rail.position.set(rx + sx * (w * 0.5 + 0.22), deckCenterY + 0.22, rz);
    rail.rotation.x = rampAngle;
    rampGrp.add(rail);
  }

  // Solid tapered timber/concrete support apron underneath the high North launch lip
  const pillarBlock = new THREE.Mesh(new THREE.BoxGeometry(w + 0.6, height * 0.82, 4.5), curbMat);
  pillarBlock.position.set(rx, entryY + height * 0.34, NORTH_BEACH_RAMP.zEnd + 2.3);
  pillarBlock.castShadow = !isSoftwareGl;
  rampGrp.add(pillarBlock);

  // Approach chevron sign arrow painted flush at entry apron
  const apron = new THREE.Mesh(new THREE.BoxGeometry(w, 0.18, 4.2), curbMat);
  apron.position.set(rx, entryY + 0.02, NORTH_BEACH_RAMP.zStart + 1.6);
  rampGrp.add(apron);

  group.add(rampGrp);

  // Primary smooth inclined cannon-es Box collider matching exact deck orientation
  const deckBody = new CANNON.Body({ mass: 0, type: CANNON.Body.STATIC });
  deckBody.addShape(new CANNON.Box(new CANNON.Vec3(w * 0.5, 0.28, rampHyp * 0.5)));
  deckBody.position.set(rx, deckCenterY, rz);
  deckBody.quaternion.setFromEuler(rampAngle, 0, 0, 'YXZ');
  staticColliders.push(deckBody);

  // Solid side guardrails colliders & under-lip blocker
  for (const sx of [-1, 1] as const) {
    const railBody = new CANNON.Body({ mass: 0, type: CANNON.Body.STATIC });
    railBody.addShape(new CANNON.Box(new CANNON.Vec3(0.28, 0.45, rampHyp * 0.5)));
    railBody.position.set(rx + sx * (w * 0.5 + 0.25), deckCenterY + 0.32, rz);
    railBody.quaternion.setFromEuler(rampAngle, 0, 0, 'YXZ');
    staticColliders.push(railBody);
  }
}
