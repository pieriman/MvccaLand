import * as THREE from 'three';
import * as CANNON from 'cannon-es';
import { ThemeStyle } from '../types/config';
import {
  ISLAND_SIZE,
  LUNA_PARK_POS,
  POND_CENTER,
  POND_RADIUS,
  POND_WATER_LEVEL,
  ROAD_PATHS,
  ROUNDABOUTS,
  WATER_LEVEL,
  distanceToRoadNetwork,
  getSurfaceType,
  groundHeightAt,
  isPointInWater,
} from './terrainMath';
import {
  RALLY_HEX,
  RISO_HEX,
  createHalftonePaperTexture,
  createRisoDiamondHatchTexture,
  createRisoFieldPatternTexture,
  createRisoRegistrationMarkTexture,
  createRisoStarburstTexture,
} from './materials';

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
  oceanUniforms: { uTime: { value: number }; uTheme: { value: number } };
  pondMesh: THREE.Mesh;
  pondMaterial: THREE.MeshStandardMaterial;
  grassMesh: THREE.InstancedMesh;
  flowerMesh: THREE.InstancedMesh;
  grassData: GrassInstanceData[];
  flowerData: GrassInstanceData[];
  heightfieldBody: CANNON.Body;
  applyTheme: (theme: ThemeStyle) => void;
}

export function buildTerrainAndNature(
  renderer: THREE.WebGLRenderer,
  isSoftwareGl: boolean
): TerrainBuildResult {
  const group = new THREE.Group();
  const maxAniso = renderer.capabilities.getMaxAnisotropy();
  const halftoneTex = createHalftonePaperTexture(maxAniso);

  // 1. 360x360m Irregular Island Terrain Mesh with dual RISO / RALLY color buffers
  const segs = 128;
  const geo = new THREE.PlaneGeometry(ISLAND_SIZE, ISLAND_SIZE, segs, segs);
  geo.rotateX(-Math.PI / 2);

  const posAttr = geo.attributes.position;
  const risoColors = new Float32Array(posAttr.count * 3);
  const rallyColors = new Float32Array(posAttr.count * 3);

  // Riso palette (bright ivory paper + crisp black contour lines)
  const cRisoPaper = new THREE.Color(0xf8f4ea);
  const cRisoMint = new THREE.Color(0xe6f2df);
  const cRisoSand = new THREE.Color(0xf3e7cb);
  const cRisoWheat = new THREE.Color(0xf8d968);
  const cRisoContour = new THREE.Color(RISO_HEX.ink);

  // Rally palette (rich warm Tuscan greens & golden hills)
  const cRallyGreenA = new THREE.Color(RALLY_HEX.green);
  const cRallyGreenB = new THREE.Color(0x6ba055);
  const cRallySand = new THREE.Color(0xdcc393);
  const cRallyWheat = new THREE.Color(RALLY_HEX.wheat);
  const cRallyWheatWarm = new THREE.Color(0xdab254);

  const tmp = new THREE.Color();

  for (let i = 0; i < posAttr.count; i++) {
    const x = posAttr.getX(i);
    const z = posAttr.getZ(i);
    const y = groundHeightAt(x, z);
    posAttr.setY(i, y);

    const surf = getSurfaceType(x, z);
    const n = 0.5 + 0.5 * Math.sin(x * 0.065) * Math.cos(z * 0.065);

    // Compute RISO vertex color
    if (y < WATER_LEVEL + 0.05) {
      tmp.copy(cRisoSand);
    } else if (surf === 'sand') {
      tmp.copy(cRisoSand);
    } else if (surf === 'wheat') {
      const wave = 0.5 + 0.5 * Math.sin(x * 0.25 + z * 0.15);
      tmp.copy(cRisoWheat).lerp(new THREE.Color(RISO_HEX.yellow), wave * 0.35);
    } else {
      tmp.copy(cRisoPaper).lerp(cRisoMint, n * 0.72);
      if (y > 2.8 && y < 11.2) {
        const mod = y % 1.55;
        if (mod < 0.14) {
          tmp.lerp(cRisoContour, 0.85);
        }
      }
    }
    risoColors[i * 3] = tmp.r;
    risoColors[i * 3 + 1] = tmp.g;
    risoColors[i * 3 + 2] = tmp.b;

    // Compute RALLY vertex color
    if (y < WATER_LEVEL + 0.05) {
      tmp.copy(cRallySand);
    } else if (surf === 'sand') {
      tmp.copy(cRallySand);
    } else if (surf === 'wheat') {
      const wave = 0.5 + 0.5 * Math.sin(x * 0.2 + z * 0.14);
      tmp.copy(cRallyWheat).lerp(cRallyWheatWarm, wave * 0.5);
    } else {
      tmp.copy(cRallyGreenA).lerp(cRallyGreenB, n * 0.65);
      if (y > 4.5) {
        tmp.lerp(new THREE.Color(0x8bbf6d), Math.min(0.35, (y - 4.5) * 0.04));
      }
    }
    rallyColors[i * 3] = tmp.r;
    rallyColors[i * 3 + 1] = tmp.g;
    rallyColors[i * 3 + 2] = tmp.b;
  }

  geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(risoColors), 3));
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
  const hfSegs = 90;
  const elementSize = ISLAND_SIZE / hfSegs;
  const matrix: number[][] = [];
  for (let ix = 0; ix <= hfSegs; ix++) {
    const col: number[] = [];
    const wx = -ISLAND_SIZE / 2 + ix * elementSize;
    for (let iz = 0; iz <= hfSegs; iz++) {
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

  // 3. Crisp 3D Ribbon Roads (CatmullRomCurve3) + Clean Roundabouts
  // RISO: paper white/black ribbon with off-register Pink (#FF48B0) & Blue (#0078BF) edges
  // RALLY: warm Tuscan asphalt (#3F3D39) with soft dirt shoulders (#C59B6D)
  const roadMat = new THREE.MeshStandardMaterial({
    color: RISO_HEX.paper,
    roughness: 0.85,
    metalness: 0.04,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  const roadLineMat = new THREE.MeshBasicMaterial({
    color: RISO_HEX.ink,
    polygonOffset: true,
    polygonOffsetFactor: -3,
    polygonOffsetUnits: -3,
  });
  const roadBorderLeftMat = new THREE.MeshBasicMaterial({
    color: RISO_HEX.pink,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const roadBorderRightMat = new THREE.MeshBasicMaterial({
    color: RISO_HEX.blue,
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

    // Left & Right side border strips (Pink & Blue in Riso, Tuscan dirt shoulder in Rally)
    const leftBorderGeo = buildRoadSideStripGeometry(curve, divisions, road.width * 0.5, 0.42, 0.038, 1);
    group.add(new THREE.Mesh(leftBorderGeo, roadBorderLeftMat));

    const rightBorderGeo = buildRoadSideStripGeometry(curve, divisions, road.width * 0.5, 0.42, 0.038, -1);
    group.add(new THREE.Mesh(rightBorderGeo, roadBorderRightMat));

    // Center dashed line
    const centerGeo = buildRoadDashedLineGeometry(curve, divisions, 0.28, 0.085);
    group.add(new THREE.Mesh(centerGeo, roadLineMat));
  }

  // Clean Roundabouts at intersections
  const rbCenterMat = new THREE.MeshStandardMaterial({ color: RISO_HEX.green, roughness: 0.85 });
  for (const rb of ROUNDABOUTS) {
    const ry = groundHeightAt(rb.x, rb.z) + 0.095;
    const outerDisc = new THREE.Mesh(
      new THREE.CylinderGeometry(rb.radius + 0.4, rb.radius + 0.4, 0.045, 32),
      roadBorderLeftMat
    );
    outerDisc.position.set(rb.x, ry - 0.02, rb.z);
    group.add(outerDisc);

    const innerRim = new THREE.Mesh(
      new THREE.CylinderGeometry(rb.radius + 0.18, rb.radius + 0.18, 0.05, 32),
      roadBorderRightMat
    );
    innerRim.position.set(rb.x, ry - 0.01, rb.z);
    group.add(innerRim);

    const asphaltDisc = new THREE.Mesh(new THREE.CylinderGeometry(rb.radius, rb.radius, 0.06, 32), roadMat);
    asphaltDisc.position.set(rb.x, ry, rb.z);
    asphaltDisc.receiveShadow = !isSoftwareGl;
    group.add(asphaltDisc);

    const ringGeo = new THREE.RingGeometry(rb.radius * 0.42, rb.radius * 0.5, 32);
    ringGeo.rotateX(-Math.PI / 2);
    const ringMesh = new THREE.Mesh(ringGeo, roadLineMat);
    ringMesh.position.set(rb.x, ry + 0.04, rb.z);
    group.add(ringMesh);

    const centerIsland = new THREE.Mesh(
      new THREE.CylinderGeometry(rb.radius * 0.36, rb.radius * 0.4, 0.35, 24),
      rbCenterMat
    );
    centerIsland.position.set(rb.x, ry + 0.16, rb.z);
    group.add(centerIsland);
  }

  // 4. Dual-Theme Ocean & Eastern Pond
  const oceanUniforms = { uTime: { value: 0 }, uTheme: { value: 0 } };
  const oceanGeo = new THREE.PlaneGeometry(1100, 1100, 96, 96);
  oceanGeo.rotateX(-Math.PI / 2);
  const oceanMaterial = new THREE.MeshStandardMaterial({
    color: RISO_HEX.paper,
    roughness: 0.85,
    metalness: 0.0,
  });
  oceanMaterial.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = oceanUniforms.uTime;
    shader.uniforms.uTheme = oceanUniforms.uTheme;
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
         uniform float uTheme;
         varying vec3 vWorldPos;`
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
         float wv1 = sin(vWorldPos.x * 0.14 + vWorldPos.z * 0.09 + uTime * 1.7 + sin(vWorldPos.z * 0.07) * 1.4);
         if (uTheme < 0.5) {
           // RISO: Warm ivory paper (#FAF7F0) with crisp printed Riso Blue (#0078BF) wave crests
           if (wv1 > 0.72) {
             diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.0, 0.47, 0.75), 0.85);
           }
         } else {
           // RALLY: Bright turquoise reflective water with sunlit foam shimmer
           if (wv1 > 0.85) {
             diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.92, 0.99, 1.0), 0.42);
           }
         }`
      );
  };
  const oceanMesh = new THREE.Mesh(oceanGeo, oceanMaterial);
  oceanMesh.position.y = WATER_LEVEL;
  group.add(oceanMesh);

  const pondGeo = new THREE.CircleGeometry(POND_RADIUS + 1.5, 32);
  pondGeo.rotateX(-Math.PI / 2);
  const pondMaterial = new THREE.MeshStandardMaterial({
    color: 0xd6edf8,
    roughness: 0.25,
    metalness: 0.1,
    transparent: true,
    opacity: 0.9,
  });
  const pondMesh = new THREE.Mesh(pondGeo, pondMaterial);
  pondMesh.position.set(POND_CENTER.x, POND_WATER_LEVEL, POND_CENTER.z);
  group.add(pondMesh);

  // 5. 1,800 Instanced Grass Blades + 500 Flowers / Roadside Poppies (bend when car passes!)
  const grassBladeGeo = new THREE.ConeGeometry(0.14, 0.86, 4);
  grassBladeGeo.translate(0, 0.43, 0);
  const grassMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.78 });
  const GRASS_COUNT = 1800;
  const grassMesh = new THREE.InstancedMesh(grassBladeGeo, grassMat, GRASS_COUNT);
  grassMesh.frustumCulled = false;

  const flowerGeo = new THREE.DodecahedronGeometry(0.22, 0);
  flowerGeo.translate(0, 0.55, 0);
  const flowerMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.6 });
  const FLOWER_COUNT = 500;
  const flowerMesh = new THREE.InstancedMesh(flowerGeo, flowerMat, FLOWER_COUNT);
  flowerMesh.frustumCulled = false;

  const grassData: GrassInstanceData[] = [];
  const flowerData: GrassInstanceData[] = [];
  const risoGrassPalette = [RISO_HEX.green, RISO_HEX.greenLight, RISO_HEX.greenDark, 0x80d49a];
  const rallyGrassPalette = [0xe6c36a, 0xd8b458, 0x82b468, 0x95c274];
  const risoFlowerPalette = [RISO_HEX.pink, RISO_HEX.yellow, RISO_HEX.blue, RISO_HEX.terracotta];
  const rallyFlowerPalette = [RALLY_HEX.poppy, 0xf25244, 0xf0c954, RALLY_HEX.poppy];

  const risoGrassColors: THREE.Color[] = [];
  const rallyGrassColors: THREE.Color[] = [];
  const risoFlowerColors: THREE.Color[] = [];
  const rallyFlowerColors: THREE.Color[] = [];

  const dummy = new THREE.Object3D();
  let seed = 1337;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  let gPlaced = 0;
  let attempts = 0;
  while (gPlaced < GRASS_COUNT && attempts < 18000) {
    attempts++;
    const x = (rand() - 0.5) * 290;
    const z = (rand() - 0.5) * 290;
    if (isPointInWater(x, z)) continue;
    const surf = getSurfaceType(x, z);
    if (surf !== 'grass' && surf !== 'wheat') continue;
    if (Math.abs(x) < 18 && Math.abs(z + 46) < 18) continue;

    const y = groundHeightAt(x, z);
    const scale = 0.72 + rand() * 0.7;
    const rotY = rand() * Math.PI * 2;
    grassData.push({ baseX: x, baseY: y, baseZ: z, rotY, scale, bendX: 0, bendZ: 0 });
    dummy.position.set(x, y, z);
    dummy.rotation.set(0, rotY, 0);
    dummy.scale.setScalar(scale);
    dummy.updateMatrix();
    grassMesh.setMatrixAt(gPlaced, dummy.matrix);

    const risoHex = surf === 'wheat' ? 0xf2c94c : risoGrassPalette[gPlaced % risoGrassPalette.length];
    const rallyHex = surf === 'wheat' ? 0xe6c36a : rallyGrassPalette[gPlaced % rallyGrassPalette.length];
    risoGrassColors.push(new THREE.Color(risoHex));
    rallyGrassColors.push(new THREE.Color(rallyHex));
    grassMesh.setColorAt(gPlaced, risoGrassColors[gPlaced]);
    gPlaced++;
  }
  grassMesh.count = gPlaced;
  grassMesh.instanceMatrix.needsUpdate = true;
  if (grassMesh.instanceColor) grassMesh.instanceColor.needsUpdate = true;
  group.add(grassMesh);

  let fPlaced = 0;
  attempts = 0;
  while (fPlaced < FLOWER_COUNT && attempts < 14000) {
    attempts++;
    const x = (rand() - 0.5) * 280;
    const z = (rand() - 0.5) * 280;
    if (isPointInWater(x, z)) continue;
    const surf = getSurfaceType(x, z);
    if (surf !== 'grass') continue;
    if (Math.abs(x) < 18 && Math.abs(z + 46) < 18) continue;

    // Concentrate 65% of flowers/poppies right along road borders for authentic Art of Rally roadside color!
    const roadDist = distanceToRoadNetwork(x, z).dist;
    if (fPlaced < FLOWER_COUNT * 0.65 && (roadDist < 0.6 || roadDist > 4.2)) continue;

    const y = groundHeightAt(x, z);
    const scale = 0.68 + rand() * 0.58;
    const rotY = rand() * Math.PI * 2;
    flowerData.push({ baseX: x, baseY: y, baseZ: z, rotY, scale, bendX: 0, bendZ: 0 });
    dummy.position.set(x, y, z);
    dummy.rotation.set(0, rotY, 0);
    dummy.scale.setScalar(scale);
    dummy.updateMatrix();
    flowerMesh.setMatrixAt(fPlaced, dummy.matrix);

    risoFlowerColors.push(new THREE.Color(risoFlowerPalette[fPlaced % risoFlowerPalette.length]));
    rallyFlowerColors.push(new THREE.Color(rallyFlowerPalette[fPlaced % rallyFlowerPalette.length]));
    flowerMesh.setColorAt(fPlaced, risoFlowerColors[fPlaced]);
    fPlaced++;
  }
  flowerMesh.count = fPlaced;
  flowerMesh.instanceMatrix.needsUpdate = true;
  if (flowerMesh.instanceColor) flowerMesh.instanceColor.needsUpdate = true;
  group.add(flowerMesh);

  // 6. Soft Multi-Sphere Trees across the island (STRICTLY NO BLACK INK EDGES on trees!)
  const treeFoliageMats: { mat: THREE.MeshStandardMaterial; risoHex: number; rallyHex: number }[] = [];
  const treeSpots: { x: number; z: number; scale: number }[] = [];
  for (let i = 0; i < 66; i++) {
    const x = (rand() - 0.5) * 265;
    const z = (rand() - 0.5) * 265;
    if (isPointInWater(x, z)) continue;
    const surf = getSurfaceType(x, z);
    if (surf !== 'grass') continue;
    if (Math.hypot(x, z + 46) < 25) continue;
    if (Math.hypot(x + 30, z + 46) < 18) continue;
    if (Math.hypot(x - 74, z - 72) < 28) continue;
    if (Math.hypot(x + 78, z - 12) < 22) continue;
    treeSpots.push({ x, z, scale: 0.85 + rand() * 0.65 });
  }

  for (const t of treeSpots) {
    const tree = buildSoftTree(t.scale, rand, treeFoliageMats);
    tree.position.set(t.x, groundHeightAt(t.x, t.z), t.z);
    group.add(tree);
  }

  // 7. Authentic Risograph Printed Ground Patterns (RISO Mode Only!)
  const risoOverlayGroup = new THREE.Group();
  const regTex = createRisoRegistrationMarkTexture(maxAniso);
  const starburstTex = createRisoStarburstTexture(maxAniso);
  const fieldPatternTex = createRisoFieldPatternTexture(maxAniso);
  const diamondBlueTex = createRisoDiamondHatchTexture('#0078BF', maxAniso);
  const diamondPinkTex = createRisoDiamondHatchTexture('#FF48B0', maxAniso);

  const regMat = new THREE.MeshBasicMaterial({
    map: regTex,
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -4,
    polygonOffsetUnits: -4,
  });

  // Registration crosshairs (+ in circle) near roundabouts and map border corners
  const regSpots: [number, number, number][] = [
    ...ROUNDABOUTS.map((rb): [number, number, number] => [rb.x + 11.5, rb.z + 9.5, 6.2]),
    [-116, 114, 9.5],
    [116, 114, 9.5],
    [-116, -112, 9.5],
    [116, -112, 9.5],
  ];
  for (const [rx, rz, size] of regSpots) {
    const ry = groundHeightAt(rx, rz) + 0.08;
    const dec = new THREE.Mesh(new THREE.PlaneGeometry(size, size), regMat);
    dec.rotation.x = -Math.PI / 2;
    dec.position.set(rx, ry, rz);
    risoOverlayGroup.add(dec);
  }

  // Large Rosa/Blu Radial Starburst printed on Luna Park Plaza
  const lpY = groundHeightAt(LUNA_PARK_POS.x, LUNA_PARK_POS.z) + 0.25;
  const starburstDecal = new THREE.Mesh(
    new THREE.CircleGeometry(24, 48),
    new THREE.MeshBasicMaterial({
      map: starburstTex,
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -3,
      polygonOffsetUnits: -3,
    })
  );
  starburstDecal.rotation.x = -Math.PI / 2;
  starburstDecal.position.set(LUNA_PARK_POS.x, lpY, LUNA_PARK_POS.z);
  risoOverlayGroup.add(starburstDecal);

  // Yellow/Pink Halftone Checkerboard & Overprint Mixing Circles on agricultural fields
  const fieldSpots: [number, number, number, number][] = [
    [-70, 56, 28, 0.12],
    [54, -44, 24, -0.25],
    [-46, 20, 20, 0.4],
  ];
  const fieldPatternMat = new THREE.MeshBasicMaterial({
    map: fieldPatternTex,
    transparent: true,
    opacity: 0.88,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  for (const [fx, fz, size, rot] of fieldSpots) {
    const fy = groundHeightAt(fx, fz) + 0.09;
    const patch = new THREE.Mesh(new THREE.PlaneGeometry(size, size), fieldPatternMat);
    patch.rotation.x = -Math.PI / 2;
    patch.rotation.z = rot;
    patch.position.set(fx, fy, fz);
    risoOverlayGroup.add(patch);
  }

  // Roadside diagonal-hatched diamonds along Perimeter Road & Via delle Fontanelle
  const diamondSpots: [number, number, number, boolean][] = [
    [-20, 88, 0, true],
    [16, 88, 0, false],
    [-82, 24, Math.PI / 2, true],
    [88, 12, Math.PI / 2, false],
    [-10, 12, 0.35, true],
  ];
  const diamondMatBlue = new THREE.MeshBasicMaterial({
    map: diamondBlueTex,
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -3,
    polygonOffsetUnits: -3,
  });
  const diamondMatPink = new THREE.MeshBasicMaterial({
    map: diamondPinkTex,
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -3,
    polygonOffsetUnits: -3,
  });
  for (const [dx, dz, rot, useBlue] of diamondSpots) {
    const dy = groundHeightAt(dx, dz) + 0.08;
    const strip = new THREE.Mesh(
      new THREE.PlaneGeometry(14, 3.6),
      useBlue ? diamondMatBlue : diamondMatPink
    );
    strip.rotation.x = -Math.PI / 2;
    strip.rotation.z = rot;
    strip.position.set(dx, dy, dz);
    risoOverlayGroup.add(strip);
  }

  group.add(risoOverlayGroup);

  const applyTheme = (theme: ThemeStyle) => {
    const isRiso = theme === 'riso';
    risoOverlayGroup.visible = isRiso;

    // 1. Terrain vertex colors & halftone map
    const srcColors = isRiso ? risoColors : rallyColors;
    const colorAttr = geo.attributes.color as THREE.BufferAttribute;
    (colorAttr.array as Float32Array).set(srcColors);
    colorAttr.needsUpdate = true;
    terrainMat.map = isRiso ? halftoneTex : null;
    terrainMat.roughness = isRiso ? 0.94 : 0.86;
    terrainMat.needsUpdate = true;

    // 2. Roads & Roundabouts
    if (isRiso) {
      roadMat.color.setHex(RISO_HEX.paper);
      roadLineMat.color.setHex(RISO_HEX.ink);
      roadBorderLeftMat.color.setHex(RISO_HEX.pink);
      roadBorderRightMat.color.setHex(RISO_HEX.blue);
      rbCenterMat.color.setHex(RISO_HEX.green);
    } else {
      roadMat.color.setHex(RALLY_HEX.asphalt);
      roadLineMat.color.setHex(0xf3e9d4);
      roadBorderLeftMat.color.setHex(RALLY_HEX.dirt);
      roadBorderRightMat.color.setHex(RALLY_HEX.dirt);
      rbCenterMat.color.setHex(RALLY_HEX.green);
    }

    // 3. Ocean & Pond
    oceanUniforms.uTheme.value = isRiso ? 0 : 1;
    if (isRiso) {
      oceanMaterial.color.setHex(RISO_HEX.paper);
      oceanMaterial.roughness = 0.88;
      oceanMaterial.metalness = 0.0;
      pondMaterial.color.setHex(0xd6edf8);
      pondMaterial.roughness = 0.35;
      pondMaterial.metalness = 0.05;
    } else {
      oceanMaterial.color.setHex(RALLY_HEX.water);
      oceanMaterial.roughness = 0.14;
      oceanMaterial.metalness = 0.25;
      pondMaterial.color.setHex(0x28b8c9);
      pondMaterial.roughness = 0.12;
      pondMaterial.metalness = 0.28;
    }

    // 4. Grass & Poppies/Flowers
    const gPalette = isRiso ? risoGrassColors : rallyGrassColors;
    for (let i = 0; i < gPalette.length; i++) {
      grassMesh.setColorAt(i, gPalette[i]);
    }
    if (grassMesh.instanceColor) grassMesh.instanceColor.needsUpdate = true;

    const fPalette = isRiso ? risoFlowerColors : rallyFlowerColors;
    for (let i = 0; i < fPalette.length; i++) {
      flowerMesh.setColorAt(i, fPalette[i]);
    }
    if (flowerMesh.instanceColor) flowerMesh.instanceColor.needsUpdate = true;

    // 5. Trees (clean emerald/teal in Riso, warm lush Tuscan green clusters in Rally)
    for (const entry of treeFoliageMats) {
      entry.mat.color.setHex(isRiso ? entry.risoHex : entry.rallyHex);
      entry.mat.roughness = isRiso ? 0.85 : 0.72;
    }
  };

  return {
    group,
    oceanMaterial,
    oceanUniforms,
    pondMesh,
    pondMaterial,
    grassMesh,
    flowerMesh,
    grassData,
    flowerData,
    heightfieldBody,
    applyTheme,
  };
}

/**
 * Builds a soft multi-sphere tree with NO black ink outlines.
 */
export function buildSoftTree(
  scale = 1,
  randFn: () => number = Math.random,
  registry?: { mat: THREE.MeshStandardMaterial; risoHex: number; rallyHex: number }[]
): THREE.Group {
  const tree = new THREE.Group();
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x8b6246, roughness: 0.9 });
  const risoGreens = [RISO_HEX.green, 0x3ea16c, 0x56b981];
  const rallyGreens = [RALLY_HEX.green, 0x679d54, 0x88bc6e, 0x578c47];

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
    const risoHex = risoGreens[(idx + Math.floor(randFn() * 3)) % risoGreens.length];
    const rallyHex = rallyGreens[(idx + Math.floor(randFn() * 4)) % rallyGreens.length];
    const mat = new THREE.MeshStandardMaterial({
      color: risoHex,
      roughness: 0.82,
      metalness: 0.0,
    });
    if (registry) {
      registry.push({ mat, risoHex, rallyHex });
    }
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

function buildRoadSideStripGeometry(
  curve: THREE.CatmullRomCurve3,
  divisions: number,
  innerOffset: number,
  stripWidth: number,
  yOffset: number,
  side: 1 | -1
): THREE.BufferGeometry {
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
    const nx = (-tz / len) * side;
    const nz = (tx / len) * side;

    const ix = curr.x + nx * (innerOffset - 0.05);
    const iz = curr.z + nz * (innerOffset - 0.05);
    const ox = curr.x + nx * (innerOffset + stripWidth);
    const oz = curr.z + nz * (innerOffset + stripWidth);

    const iy = groundHeightAt(ix, iz) + yOffset;
    const oy = groundHeightAt(ox, oz) + yOffset;

    positions.push(ix, iy, iz, ox, oy, oz);

    if (i < pts.length - 1) {
      const base = i * 2;
      if (side === 1) {
        indices.push(base, base + 1, base + 2, base + 1, base + 3, base + 2);
      } else {
        indices.push(base, base + 2, base + 1, base + 1, base + 2, base + 3);
      }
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
    if (i % 3 === 2) continue;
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
