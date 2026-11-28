import * as THREE from 'three';
import * as CANNON from 'cannon-es';
import {
  ISLAND_SIZE,
  POND_CENTER,
  POND_RADIUS,
  POND_WATER_LEVEL,
  ROAD_PATHS,
  ROUNDABOUTS,
  WATER_LEVEL,
  getSurfaceType,
  groundHeightAt,
  isPointInWater,
} from './terrainMath';
import { RISO_HEX, createHalftonePaperTexture } from './materials';

export interface GrassInstanceData {
  baseX: number;
  baseY: number;
  baseZ: number;
  rotY: number;
  scale: number;
  bendX: number;
  bendZ: number;
}

export interface TerrainBuildResult {
  group: THREE.Group;
  oceanMaterial: THREE.MeshStandardMaterial;
  oceanUniforms: { uTime: { value: number } };
  pondMesh: THREE.Mesh;
  grassMesh: THREE.InstancedMesh;
  flowerMesh: THREE.InstancedMesh;
  grassData: GrassInstanceData[];
  flowerData: GrassInstanceData[];
  heightfieldBody: CANNON.Body;
}

export function buildTerrainAndNature(
  renderer: THREE.WebGLRenderer,
  isSoftwareGl: boolean
): TerrainBuildResult {
  const group = new THREE.Group();
  const maxAniso = renderer.capabilities.getMaxAnisotropy();
  const halftoneTex = createHalftonePaperTexture(maxAniso);

  // 1. 360x360m Irregular Island Terrain Mesh
  const segs = 128;
  const geo = new THREE.PlaneGeometry(ISLAND_SIZE, ISLAND_SIZE, segs, segs);
  geo.rotateX(-Math.PI / 2);

  const posAttr = geo.attributes.position;
  const colors = new Float32Array(posAttr.count * 3);
  const cSand = new THREE.Color(RISO_HEX.sand);
  const cGrass = new THREE.Color(0xcde7c1); // crisp Risograph mint-ivory meadow
  const cGrassMid = new THREE.Color(0xb4dca4);
  const cWheat = new THREE.Color(0xf4c842); // Tuscan yellow wheat
  const cContour = new THREE.Color(0x98c68a); // hill contour line tint
  const cSubmerged = new THREE.Color(0xdccaa0);
  const tmpColor = new THREE.Color();

  for (let i = 0; i < posAttr.count; i++) {
    const x = posAttr.getX(i);
    const z = posAttr.getZ(i);
    const y = groundHeightAt(x, z);
    posAttr.setY(i, y);

    const surf = getSurfaceType(x, z);
    if (y < WATER_LEVEL + 0.05) {
      tmpColor.copy(cSubmerged);
    } else if (surf === 'sand') {
      tmpColor.copy(cSand);
    } else if (surf === 'wheat') {
      const wave = 0.5 + 0.5 * Math.sin(x * 0.25 + z * 0.15);
      tmpColor.copy(cWheat).lerp(new THREE.Color(RISO_HEX.yellow), wave * 0.45);
    } else {
      const n = 0.5 + 0.5 * Math.sin(x * 0.07) * Math.cos(z * 0.07);
      tmpColor.copy(cGrass).lerp(cGrassMid, n);
      // Graphic hill contour lines every 1.6m on slopes above 3m
      if (y > 3.0 && y < 11.2) {
        const mod = y % 1.6;
        if (mod < 0.18) {
          tmpColor.lerp(cContour, 0.65);
        }
      }
    }
    colors[i * 3] = tmpColor.r;
    colors[i * 3 + 1] = tmpColor.g;
    colors[i * 3 + 2] = tmpColor.b;
  }

  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();

  const terrainMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    map: halftoneTex,
    roughness: 0.92,
    metalness: 0.0,
  });
  const terrainMesh = new THREE.Mesh(geo, terrainMat);
  terrainMesh.receiveShadow = !isSoftwareGl;
  group.add(terrainMesh);

  // 2. Cannon-es Heightfield matching terrain math
  // Cannon Heightfield lies in X-Y plane, matrix[xi][zi] where z_world goes from +size/2 down to -size/2 when rotated -PI/2 around X
  const hfSegs = 90;
  const elementSize = ISLAND_SIZE / hfSegs;
  const matrix: number[][] = [];
  for (let ix = 0; ix <= hfSegs; ix++) {
    const col: number[] = [];
    const wx = -ISLAND_SIZE / 2 + ix * elementSize;
    for (let iz = 0; iz <= hfSegs; iz++) {
      // Heightfield local Y corresponds to -worldZ after rotateX(-PI/2)
      const wz = ISLAND_SIZE / 2 - iz * elementSize;
      col.push(groundHeightAt(wx, wz));
    }
    matrix.push(col);
  }
  const hfShape = new CANNON.Heightfield(matrix, { elementSize });
  const heightfieldBody = new CANNON.Body({ mass: 0, type: CANNON.Body.STATIC });
  heightfieldBody.addShape(hfShape);
  heightfieldBody.position.set(-ISLAND_SIZE / 2, 0, ISLAND_SIZE / 2);
  heightfieldBody.quaternion.setFromEuler(-Math.PI / 2, 0, 0);

  // 3. Crisp 3D Ribbon Roads (CatmullRomCurve3) + Clean Roundabouts (zero overlap/pixelation)
  const roadMat = new THREE.MeshStandardMaterial({
    color: 0x363945,
    roughness: 0.85,
    metalness: 0.05,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  const roadLineMat = new THREE.MeshBasicMaterial({
    color: RISO_HEX.paper,
    polygonOffset: true,
    polygonOffsetFactor: -3,
    polygonOffsetUnits: -3,
  });
  const roadCurbMat = new THREE.MeshBasicMaterial({
    color: RISO_HEX.ink,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });

  for (const road of ROAD_PATHS) {
    const pts3 = road.points.map((p) => new THREE.Vector3(p.x, groundHeightAt(p.x, p.z) + 0.06, p.z));
    const curve = new THREE.CatmullRomCurve3(pts3, road.closed, 'catmullrom', 0.5);
    const divisions = road.closed ? 140 : 70;
    const ribbonGeo = buildRoadRibbonGeometry(curve, divisions, road.width, 0.06);
    const ribbonMesh = new THREE.Mesh(ribbonGeo, roadMat);
    ribbonMesh.receiveShadow = !isSoftwareGl;
    group.add(ribbonMesh);

    // Ink curb borders (left and right thin strips)
    const borderGeo = buildRoadRibbonGeometry(curve, divisions, road.width + 0.55, 0.035);
    const borderMesh = new THREE.Mesh(borderGeo, roadCurbMat);
    group.add(borderMesh);

    // Center dashed line
    const centerGeo = buildRoadDashedLineGeometry(curve, divisions, 0.28, 0.085);
    const centerMesh = new THREE.Mesh(centerGeo, roadLineMat);
    group.add(centerMesh);
  }

  // Clean Roundabouts at intersections (prevents overlapping ribbon artifacts!)
  for (const rb of ROUNDABOUTS) {
    const ry = groundHeightAt(rb.x, rb.z) + 0.095;
    const outerDisc = new THREE.Mesh(new THREE.CylinderGeometry(rb.radius + 0.35, rb.radius + 0.35, 0.05, 32), roadCurbMat);
    outerDisc.position.set(rb.x, ry - 0.02, rb.z);
    group.add(outerDisc);

    const asphaltDisc = new THREE.Mesh(new THREE.CylinderGeometry(rb.radius, rb.radius, 0.06, 32), roadMat);
    asphaltDisc.position.set(rb.x, ry, rb.z);
    asphaltDisc.receiveShadow = !isSoftwareGl;
    group.add(asphaltDisc);

    // Inner graphic island with Rosa/Blu ring
    const ringGeo = new THREE.RingGeometry(rb.radius * 0.42, rb.radius * 0.5, 32);
    ringGeo.rotateX(-Math.PI / 2);
    const ringMesh = new THREE.Mesh(ringGeo, roadLineMat);
    ringMesh.position.set(rb.x, ry + 0.04, rb.z);
    group.add(ringMesh);

    const centerIsland = new THREE.Mesh(
      new THREE.CylinderGeometry(rb.radius * 0.36, rb.radius * 0.4, 0.35, 24),
      new THREE.MeshStandardMaterial({ color: RISO_HEX.green, roughness: 0.85 })
    );
    centerIsland.position.set(rb.x, ry + 0.16, rb.z);
    group.add(centerIsland);
  }

  // 4. Animated Risograph Blue Sea (#5BA7C7)
  const oceanUniforms = { uTime: { value: 0 } };
  const oceanGeo = new THREE.PlaneGeometry(1100, 1100, 96, 96);
  oceanGeo.rotateX(-Math.PI / 2);
  const oceanMaterial = new THREE.MeshStandardMaterial({
    color: RISO_HEX.sea,
    roughness: 0.42,
    metalness: 0.08,
  });
  oceanMaterial.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = oceanUniforms.uTime;
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
         uniform float uTime;
         varying vec3 vWorldPos;`
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
         vec4 wp = modelMatrix * vec4(transformed, 1.0);
         float wave = sin(wp.x * 0.08 + uTime * 1.6) * 0.18 + cos(wp.z * 0.09 - uTime * 1.3) * 0.16;
         transformed.y += wave;
         vWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;`
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
         uniform float uTime;
         varying vec3 vWorldPos;`
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
         float stripe = sin(vWorldPos.x * 0.16 + vWorldPos.z * 0.11 + uTime * 1.9);
         if (stripe > 0.88) {
           diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.98, 0.97, 0.94), 0.35);
         }`
      );
  };
  const oceanMesh = new THREE.Mesh(oceanGeo, oceanMaterial);
  oceanMesh.position.y = WATER_LEVEL;
  group.add(oceanMesh);

  // Eastern Pond water surface
  const pondGeo = new THREE.CircleGeometry(POND_RADIUS + 1.5, 32);
  pondGeo.rotateX(-Math.PI / 2);
  const pondMat = new THREE.MeshStandardMaterial({
    color: 0x4ca6c8,
    roughness: 0.2,
    metalness: 0.15,
    transparent: true,
    opacity: 0.88,
  });
  const pondMesh = new THREE.Mesh(pondGeo, pondMat);
  pondMesh.position.set(POND_CENTER.x, POND_WATER_LEVEL, POND_CENTER.z);
  group.add(pondMesh);

  // 5. 1,500 Instanced Grass Tufts & Colorful Flowers (bend physically when car drives over!)
  const grassBladeGeo = new THREE.ConeGeometry(0.16, 0.82, 4);
  grassBladeGeo.translate(0, 0.41, 0); // bottom-anchored pivot!
  const grassMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.8,
    metalness: 0.0,
  });
  const GRASS_COUNT = 1150;
  const grassMesh = new THREE.InstancedMesh(grassBladeGeo, grassMat, GRASS_COUNT);
  grassMesh.frustumCulled = false;

  const flowerGeo = new THREE.DodecahedronGeometry(0.22, 0);
  flowerGeo.translate(0, 0.55, 0);
  const flowerMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.65,
    metalness: 0.0,
  });
  const FLOWER_COUNT = 350;
  const flowerMesh = new THREE.InstancedMesh(flowerGeo, flowerMat, FLOWER_COUNT);
  flowerMesh.frustumCulled = false;

  const grassData: GrassInstanceData[] = [];
  const flowerData: GrassInstanceData[] = [];
  const dummy = new THREE.Object3D();
  const grassPalette = [0x4db870, 0x63cc7e, 0x3b9e62, 0x8ad98e];
  const flowerPalette = [RISO_HEX.pink, RISO_HEX.yellow, RISO_HEX.blue, RISO_HEX.terracotta];

  // Deterministic pseudo-random helper
  let seed = 1337;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  let gPlaced = 0;
  let attempts = 0;
  while (gPlaced < GRASS_COUNT && attempts < 12000) {
    attempts++;
    const x = (rand() - 0.5) * 285;
    const z = (rand() - 0.5) * 285;
    if (isPointInWater(x, z)) continue;
    const surf = getSurfaceType(x, z);
    if (surf !== 'grass' && surf !== 'wheat') continue;
    // Keep clear of school footprint
    if (Math.abs(x) < 18 && Math.abs(z + 46) < 18) continue;

    const y = groundHeightAt(x, z);
    const scale = 0.75 + rand() * 0.65;
    const rotY = rand() * Math.PI * 2;
    grassData.push({ baseX: x, baseY: y, baseZ: z, rotY, scale, bendX: 0, bendZ: 0 });
    dummy.position.set(x, y, z);
    dummy.rotation.set(0, rotY, 0);
    dummy.scale.setScalar(scale);
    dummy.updateMatrix();
    grassMesh.setMatrixAt(gPlaced, dummy.matrix);
    const tint = surf === 'wheat' ? 0xf2c94c : grassPalette[gPlaced % grassPalette.length];
    grassMesh.setColorAt(gPlaced, new THREE.Color(tint));
    gPlaced++;
  }
  grassMesh.count = gPlaced;
  grassMesh.instanceMatrix.needsUpdate = true;
  if (grassMesh.instanceColor) grassMesh.instanceColor.needsUpdate = true;
  group.add(grassMesh);

  let fPlaced = 0;
  attempts = 0;
  while (fPlaced < FLOWER_COUNT && attempts < 6000) {
    attempts++;
    const x = (rand() - 0.5) * 270;
    const z = (rand() - 0.5) * 270;
    if (isPointInWater(x, z)) continue;
    const surf = getSurfaceType(x, z);
    if (surf !== 'grass') continue;
    if (Math.abs(x) < 18 && Math.abs(z + 46) < 18) continue;

    const y = groundHeightAt(x, z);
    const scale = 0.7 + rand() * 0.6;
    const rotY = rand() * Math.PI * 2;
    flowerData.push({ baseX: x, baseY: y, baseZ: z, rotY, scale, bendX: 0, bendZ: 0 });
    dummy.position.set(x, y, z);
    dummy.rotation.set(0, rotY, 0);
    dummy.scale.setScalar(scale);
    dummy.updateMatrix();
    flowerMesh.setMatrixAt(fPlaced, dummy.matrix);
    flowerMesh.setColorAt(fPlaced, new THREE.Color(flowerPalette[fPlaced % flowerPalette.length]));
    fPlaced++;
  }
  flowerMesh.count = fPlaced;
  flowerMesh.instanceMatrix.needsUpdate = true;
  if (flowerMesh.instanceColor) flowerMesh.instanceColor.needsUpdate = true;
  group.add(flowerMesh);

  // 6. Soft Multi-Sphere Trees across the island (STRICTLY NO BLACK INK EDGES on trees!)
  const treeSpots: { x: number; z: number; scale: number }[] = [];
  for (let i = 0; i < 62; i++) {
    const x = (rand() - 0.5) * 265;
    const z = (rand() - 0.5) * 265;
    if (isPointInWater(x, z)) continue;
    const surf = getSurfaceType(x, z);
    if (surf !== 'grass') continue;
    // Keep clear of school, parking, Luna Park center, and Risograph center
    if (Math.hypot(x, z + 46) < 25) continue;
    if (Math.hypot(x + 30, z + 46) < 18) continue;
    if (Math.hypot(x - 74, z - 72) < 28) continue;
    if (Math.hypot(x + 78, z - 12) < 22) continue;
    treeSpots.push({ x, z, scale: 0.85 + rand() * 0.65 });
  }

  for (const t of treeSpots) {
    const tree = buildSoftTree(t.scale, rand);
    tree.position.set(t.x, groundHeightAt(t.x, t.z), t.z);
    group.add(tree);
  }

  return {
    group,
    oceanMaterial,
    oceanUniforms,
    pondMesh,
    grassMesh,
    flowerMesh,
    grassData,
    flowerData,
    heightfieldBody,
  };
}

/**
 * Builds a soft multi-sphere tree with vivid Risograph greens (#4DB870, #63CC7E, #3B9E62)
 * and NO black ink outlines, strictly as specified.
 */
export function buildSoftTree(scale = 1, randFn: () => number = Math.random): THREE.Group {
  const tree = new THREE.Group();
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x8b6246, roughness: 0.9 });
  const greens = [RISO_HEX.green, RISO_HEX.greenLight, RISO_HEX.greenDark];

  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.42, 2.2, 8), trunkMat);
  trunk.position.y = 1.1;
  trunk.castShadow = true;
  tree.add(trunk);

  const puffOffsets: [number, number, number, number][] = [
    [0, 3.1, 0, 1.65],
    [-0.95, 2.6, 0.45, 1.18],
    [0.95, 2.75, -0.35, 1.25],
    [0.2, 3.9, 0.3, 1.15],
    [-0.35, 3.2, -0.85, 1.1],
  ];

  puffOffsets.forEach(([px, py, pz, r], idx) => {
    const mat = new THREE.MeshStandardMaterial({
      color: greens[(idx + Math.floor(randFn() * 3)) % greens.length],
      roughness: 0.78,
      metalness: 0.0,
    });
    const sphere = new THREE.Mesh(new THREE.SphereGeometry(r, 14, 12), mat);
    sphere.position.set(px, py, pz);
    sphere.castShadow = true;
    tree.add(sphere);
  });

  tree.scale.setScalar(scale);
  return tree;
}

function buildRoadRibbonGeometry(
  curve: THREE.CatmullRomCurve3,
  divisions: number,
  width: number,
  yOffset: number
): THREE.BufferGeometry {
  const half = width * 0.5;
  const positions: number[] = [];
  const indices: number[] = [];
  const pts = curve.getSpacedPoints(divisions);

  for (let i = 0; i < pts.length; i++) {
    const curr = pts[i];
    const prev = pts[Math.max(0, i - 1)];
    const next = pts[Math.min(pts.length - 1, i + 1)];
    const tx = next.x - prev.x;
    const tz = next.z - prev.z;
    const len = Math.hypot(tx, tz) || 1;
    // Perpendicular in XZ plane
    const nx = -tz / len;
    const nz = tx / len;

    const lx = curr.x + nx * half;
    const lz = curr.z + nz * half;
    const rx = curr.x - nx * half;
    const rz = curr.z - nz * half;

    const ly = groundHeightAt(lx, lz) + yOffset;
    const ry = groundHeightAt(rx, rz) + yOffset;

    positions.push(lx, ly, lz, rx, ry, rz);

    if (i < pts.length - 1) {
      const base = i * 2;
      indices.push(base, base + 1, base + 2);
      indices.push(base + 1, base + 3, base + 2);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function buildRoadDashedLineGeometry(
  curve: THREE.CatmullRomCurve3,
  divisions: number,
  width: number,
  yOffset: number
): THREE.BufferGeometry {
  const half = width * 0.5;
  const positions: number[] = [];
  const indices: number[] = [];
  const pts = curve.getSpacedPoints(divisions);
  let vertIdx = 0;

  for (let i = 0; i < pts.length - 1; i++) {
    if (i % 3 === 2) continue; // dashed gap
    const a = pts[i];
    const b = pts[i + 1];
    const tx = b.x - a.x;
    const tz = b.z - a.z;
    const len = Math.hypot(tx, tz) || 1;
    const nx = -tz / len;
    const nz = tx / len;

    const ay = groundHeightAt(a.x, a.z) + yOffset;
    const by = groundHeightAt(b.x, b.z) + yOffset;

    positions.push(
      a.x + nx * half, ay, a.z + nz * half,
      a.x - nx * half, ay, a.z - nz * half,
      b.x + nx * half, by, b.z + nz * half,
      b.x - nx * half, by, b.z - nz * half
    );
    indices.push(vertIdx, vertIdx + 1, vertIdx + 2, vertIdx + 1, vertIdx + 3, vertIdx + 2);
    vertIdx += 4;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}
