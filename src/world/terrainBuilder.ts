import * as THREE from 'three';
import * as CANNON from 'cannon-es';
import { ThemeStyle } from '../types/config';
import {
  BRIDGE_DECK_WIDTH,
  BRIDGE_PATH_SAMPLES,
  GOKART_UNDERPASS,
  ISLAND_SIZE,
  LUNA_PARK_POS,
  NORTH_BEACH_RAMP,
  PIANO_ZONE_POS,
  POND_CENTER,
  POND_RADIUS,
  POND_WATER_LEVEL,
  RISO_ZONE_POS,
  ROAD_PATHS,
  ROUNDABOUTS,
  SCHOOL_HEIGHT,
  SCHOOL_POS,
  TUNNEL_CEILING_Y,
  TUNNEL_EW,
  TUNNEL_FLOOR_Y,
  TUNNEL_HALF_W,
  TUNNEL_NS,
  TUNNEL_PATHS,
  WATER_LEVEL,
  distanceToRoadNetwork,
  getSurfaceType,
  gokartUnderpassFloorY,
  gokartUnderpassMask,
  groundHeightAt,
  isInsideAnyRoundabout,
  isPointInWater,
  isTreeLocationClear,
  roadSurfaceHeightAt,
  tunnelCorridorMask,
  tunnelFloorHeightAt,
} from './terrainMath';
import { isInsideFootballPitch } from './footballPitch';
import {
  GOKART_CONTROL_POINTS,
  GOKART_MIN_OBSTACLE_CLEARANCE,
  GOKART_SECTOR_WINDOWS,
  GOKART_START_GATE,
  GOKART_TRACK_LENGTH_M,
  GOKART_TRACK_WIDTH,
  GOKART_TRACK_Y,
  distanceToGokartTrack,
  sampleGokartPointAtS,
} from './gokartTrack';
import {
  RALLY_HEX,
  RISO_HEX,
  addInkEdges,
  createHalftonePaperTexture,
  createRisoColorWheelTexture,
  createRisoDiamondHatchTexture,
  createRisoFieldPatternTexture,
  createRisoHalftoneRunoffTexture,
  createRisoRegistrationMarkTexture,
  createRisoRoadBridgeTexture,
  createRisoStarburstTexture,
  createRisoStippleTexture,
  createRisoTrackSurfaceTexture,
  createTunnelSignTexture,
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

export interface TreeRig {
  group: THREE.Group;
  x: number;
  y: number;
  z: number;
  scale: number;
  collider: CANNON.Body;
  shakeTime: number;
  shakeAmp: number;
  shakeDirX: number;
  shakeDirZ: number;
  cooldown: number;
}

export interface OceanUniforms {
  uTime: { value: number };
  uWavePhase: { value: number };
  uTheme: { value: number };
  uWaveAmp: { value: number };
  uFoamThreshold: { value: number };
  uWindDirX: { value: number };
  uWindDirZ: { value: number };
}

export interface TerrainBuildResult {
  group: THREE.Group;
  oceanMaterial: THREE.MeshStandardMaterial;
  oceanUniforms: OceanUniforms;
  pondMesh: THREE.Mesh;
  pondMaterial: THREE.MeshStandardMaterial;
  grassMesh: THREE.InstancedMesh;
  flowerMesh: THREE.InstancedMesh;
  grassData: GrassInstanceData[];
  flowerData: GrassInstanceData[];
  treeRigs: TreeRig[];
  heightfieldBody: CANNON.Body;
  tunnelColliders: CANNON.Body[];
  applyTheme: (theme: ThemeStyle) => void;
}

export function buildTerrainAndNature(
  renderer: THREE.WebGLRenderer,
  isSoftwareGl: boolean
): TerrainBuildResult {
  const group = new THREE.Group();
  const tunnelColliders: CANNON.Body[] = [];
  const maxAniso = renderer.capabilities.getMaxAnisotropy();
  const halftoneTex = createHalftonePaperTexture(maxAniso);
  const risoRoadBridgeTex = createRisoRoadBridgeTexture(maxAniso);
  const risoTrackTex = createRisoTrackSurfaceTexture(maxAniso);
  const risoRunoffTex = createRisoHalftoneRunoffTexture(maxAniso);
  const risoPondTex = createRisoStippleTexture('#FAF7F0', 'rgba(0, 120, 191, 0.36)', 'rgba(46, 139, 120, 0.24)', maxAniso, 3, 3);

  // Riso palette (pure ivory paper #FAF7F0 + Teal #2E8B78 washes + crisp #181818 contour lines)
  const cRisoPaper = new THREE.Color(RISO_HEX.paper);
  const cRisoMint = new THREE.Color(RISO_HEX.teal).lerp(cRisoPaper, 0.62);
  const cRisoSand = new THREE.Color(0xf5e9cf);
  const cRisoWheat = new THREE.Color(0xfbd669);
  const cRisoContour = new THREE.Color(RISO_HEX.ink);

  // Rally palette (rich warm Tuscan greens & golden hills)
  const cRallyGreenA = new THREE.Color(RALLY_HEX.green);
  const cRallyGreenB = new THREE.Color(0x6ba055);
  const cRallySand = new THREE.Color(0xdcc393);
  const cRallyWheat = new THREE.Color(RALLY_HEX.wheat);
  const cRallyWheatWarm = new THREE.Color(0xdab254);

  const computeVertexThemeColors = (
    x: number,
    z: number,
    y: number,
    risoOut: Float32Array,
    rallyOut: Float32Array,
    idx: number
  ) => {
    const tmp = new THREE.Color();
    const surf = getSurfaceType(x, z);
    const n = 0.5 + 0.5 * Math.sin(x * 0.055) * Math.cos(z * 0.055);

    // RISO
    if (y < WATER_LEVEL + 0.05) {
      tmp.copy(cRisoSand);
    } else if (surf === 'sand') {
      tmp.copy(cRisoSand);
    } else if (surf === 'wheat') {
      const wave = 0.5 + 0.5 * Math.sin(x * 0.22 + z * 0.14);
      tmp.copy(cRisoWheat).lerp(new THREE.Color(RISO_HEX.yellow), wave * 0.35);
    } else {
      tmp.copy(cRisoPaper).lerp(cRisoMint, n * 0.7);
      if (y > 2.8 && y < 11.2) {
        const mod = y % 1.55;
        if (mod < 0.15) {
          tmp.lerp(cRisoContour, 0.85);
        }
      }
    }
    risoOut[idx * 3] = tmp.r;
    risoOut[idx * 3 + 1] = tmp.g;
    risoOut[idx * 3 + 2] = tmp.b;

    // RALLY
    if (y < WATER_LEVEL + 0.05) {
      tmp.copy(cRallySand);
    } else if (surf === 'sand') {
      tmp.copy(cRallySand);
    } else if (surf === 'wheat') {
      const wave = 0.5 + 0.5 * Math.sin(x * 0.18 + z * 0.13);
      tmp.copy(cRallyWheat).lerp(cRallyWheatWarm, wave * 0.5);
    } else {
      tmp.copy(cRallyGreenA).lerp(cRallyGreenB, n * 0.65);
      if (y > 4.5) {
        tmp.lerp(new THREE.Color(0x8bbf6d), Math.min(0.35, (y - 4.5) * 0.04));
      }
    }
    rallyOut[idx * 3] = tmp.r;
    rallyOut[idx * 3 + 1] = tmp.g;
    rallyOut[idx * 3 + 2] = tmp.b;
  };

  // 1. Irregular Island Terrain Mesh (matched 1:1 with cannon-es Heightfield!)
  const segs = 192;
  const geo = new THREE.PlaneGeometry(ISLAND_SIZE, ISLAND_SIZE, segs, segs);
  geo.rotateX(-Math.PI / 2);

  const posAttr = geo.attributes.position;
  const risoColors = new Float32Array(posAttr.count * 3);
  const rallyColors = new Float32Array(posAttr.count * 3);

  for (let i = 0; i < posAttr.count; i++) {
    const x = posAttr.getX(i);
    const z = posAttr.getZ(i);
    const y = tunnelFloorHeightAt(x, z);
    posAttr.setY(i, y);
    computeVertexThemeColors(x, z, y, risoColors, rallyColors, i);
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

  // 1b. Hill Overpass Roof Cap Mesh (strictly inside inner portal spans so tunnel entrances stay 100% open!)
  const capW = 104;
  const capD = 76;
  const capGeo = new THREE.PlaneGeometry(capW, capD, 96, 72);
  capGeo.rotateX(-Math.PI / 2);
  const capPos = capGeo.attributes.position;
  const capRisoColors = new Float32Array(capPos.count * 3);
  const capRallyColors = new Float32Array(capPos.count * 3);
  const capCenterX = -5;
  const capCenterZ = -48;

  for (let i = 0; i < capPos.count; i++) {
    const wx = capPos.getX(i) + capCenterX;
    const wz = capPos.getZ(i) + capCenterZ;
    const surfH = groundHeightAt(wx, wz);
    const tMask = tunnelCorridorMask(wx, wz);
    const insideNS = Math.abs(wx) <= 10.5 && wz <= -16.5 && wz >= -79.5;
    const insideEW = Math.abs(wz - TUNNEL_EW.z) <= 10.5 && wx >= -51.5 && wx <= 41.5;
    const wy =
      (insideNS || insideEW) && tMask > 0.01 && surfH > TUNNEL_CEILING_Y + 0.45
        ? surfH
        : surfH - 4.0;
    capPos.setY(i, wy);
    computeVertexThemeColors(wx, wz, surfH, capRisoColors, capRallyColors, i);
  }
  capGeo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(capRisoColors), 3));
  capGeo.computeVertexNormals();

  const capMesh = new THREE.Mesh(capGeo, terrainMat);
  capMesh.position.set(capCenterX, 0, capCenterZ);
  capMesh.receiveShadow = !isSoftwareGl;
  group.add(capMesh);

  // 2. Cannon-es Heightfield matching visual terrain grid 1:1
  const hfSegs = 192;
  const elementSize = ISLAND_SIZE / hfSegs;
  const matrix: number[][] = [];
  for (let ix = 0; ix <= hfSegs; ix++) {
    const col: number[] = [];
    const wx = -ISLAND_SIZE / 2 + ix * elementSize;
    for (let iz = 0; iz <= hfSegs; iz++) {
      const wz = ISLAND_SIZE / 2 - iz * elementSize;
      col.push(tunnelFloorHeightAt(wx, wz));
    }
    matrix.push(col);
  }
  const hfShape = new CANNON.Heightfield(matrix, { elementSize });
  const heightfieldBody = new CANNON.Body({ mass: 0, type: CANNON.Body.STATIC });
  heightfieldBody.addShape(hfShape);
  heightfieldBody.position.set(-ISLAND_SIZE / 2, 0, ISLAND_SIZE / 2);
  heightfieldBody.quaternion.setFromEuler(-Math.PI / 2, 0, 0);

  // 3. Crisp 3D Surface Ribbon Roads + Clean Roundabouts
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
    const isClimb = road.id === 'fontanelle';
    const isCoastal = road.id === 'coastal_ring';
    const lift = isClimb ? 0.22 : 0.14;
    const heightSampler = isCoastal ? roadSurfaceHeightAt : groundHeightAt;
    const roadPts =
      road.id === 'gokart_connector'
        ? road.points.map((p, idx) =>
            idx === road.points.length - 1 ? { x: p.x, z: -175.3 } : p
          )
        : road.points;
    const pts3 = roadPts.map((p) => new THREE.Vector3(p.x, heightSampler(p.x, p.z) + lift, p.z));
    const curve = new THREE.CatmullRomCurve3(pts3, road.closed, 'catmullrom', 0.5);
    const divisions = isCoastal ? 340 : road.closed ? 260 : 120;

    const ribbonGeo = buildRoadRibbonGeometry(
      curve,
      divisions,
      road.width,
      lift,
      undefined,
      road.closed,
      heightSampler,
      true
    );
    const ribbonMesh = new THREE.Mesh(ribbonGeo, roadMat);
    ribbonMesh.receiveShadow = !isSoftwareGl;
    group.add(ribbonMesh);

    const leftBorderGeo = buildRoadSideStripGeometry(
      curve,
      divisions,
      road.width * 0.5,
      0.44,
      lift - 0.035,
      1,
      undefined,
      road.closed,
      heightSampler,
      true
    );
    group.add(new THREE.Mesh(leftBorderGeo, roadBorderLeftMat));

    const rightBorderGeo = buildRoadSideStripGeometry(
      curve,
      divisions,
      road.width * 0.5,
      0.44,
      lift - 0.035,
      -1,
      undefined,
      road.closed,
      heightSampler,
      true
    );
    group.add(new THREE.Mesh(rightBorderGeo, roadBorderRightMat));

    const centerGeo = buildRoadDashedLineGeometry(
      curve,
      divisions,
      0.3,
      lift + 0.035,
      undefined,
      heightSampler,
      true
    );
    group.add(new THREE.Mesh(centerGeo, roadLineMat));
  }

  // 3b. Panoramic Sea Bridge ("Ponte Panoramico sul Mare" along SE BRIDGE_PATH_SAMPLES)
  const bridgeGroup = new THREE.Group();
  const bridgeGirderMat = new THREE.MeshStandardMaterial({
    color: 0xd8d1c2,
    roughness: 0.72,
    metalness: 0.08,
  });
  const bridgePierMat = new THREE.MeshStandardMaterial({
    color: 0xc2b8a3,
    roughness: 0.82,
    metalness: 0.04,
  });
  const bridgeRailMat = new THREE.MeshStandardMaterial({
    color: RISO_HEX.pink,
    roughness: 0.42,
    metalness: 0.18,
  });
  const bridgePostMat = new THREE.MeshStandardMaterial({
    color: RISO_HEX.ink,
    roughness: 0.5,
    metalness: 0.25,
  });

  const deckStep = 2;
  const railOffset = BRIDGE_DECK_WIDTH * 0.5 + 0.12;
  for (let i = 0; i < BRIDGE_PATH_SAMPLES.length - 1; i += deckStep) {
    const a = BRIDGE_PATH_SAMPLES[i];
    const b = BRIDGE_PATH_SAMPLES[Math.min(BRIDGE_PATH_SAMPLES.length - 1, i + deckStep)];
    const midX = (a.x + b.x) * 0.5;
    const midZ = (a.z + b.z) * 0.5;
    const midY = (a.deckY + b.deckY) * 0.5;
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const dy = b.deckY - a.deckY;
    const segLen = Math.hypot(dx, dz);
    if (segLen < 0.05) continue;
    const yaw = Math.atan2(dx, dz);
    const pitch = -Math.atan2(dy, segLen);

    // Terminate bridge hardware cleanly at the outer rim of the Chameleon roundabout (138, 32)
    const distToChameleonRb = Math.hypot(midX - 138, midZ - 32);
    if (distToChameleonRb >= 8.4) {
      // Structural underside girder slab (top flush just beneath asphalt ribbon)
      const slab = new THREE.Mesh(
        new THREE.BoxGeometry(BRIDGE_DECK_WIDTH + 0.85, 0.78, segLen + 0.48),
        bridgeGirderMat
      );
      slab.position.set(midX, midY - 0.36, midZ);
      slab.rotation.order = 'YXZ';
      slab.rotation.y = yaw;
      slab.rotation.x = pitch;
      slab.receiveShadow = !isSoftwareGl;
      addInkEdges(slab, 32);
      bridgeGroup.add(slab);
    }

    // Solid CANNON deck slab collider overlapping cleanly so car tires never drop at seams
    const deckBody = new CANNON.Body({ mass: 0, type: CANNON.Body.STATIC });
    deckBody.addShape(new CANNON.Box(new CANNON.Vec3((BRIDGE_DECK_WIDTH + 0.85) * 0.5, 0.45, (segLen + 0.65) * 0.5)));
    deckBody.position.set(midX, midY - 0.44, midZ);
    deckBody.quaternion.setFromEuler(pitch, yaw, 0, 'YXZ');
    tunnelColliders.push(deckBody);

    // Left & right raised bridge curbs + guardrails over water spans (stop cleanly before roundabout)
    const midT = (a.t + b.t) * 0.5;
    if (midT > 0.06 && midT < 0.94 && distToChameleonRb >= 10.6) {
      const avgNx = (a.nx + b.nx) * 0.5;
      const avgNz = (a.nz + b.nz) * 0.5;
      for (const side of [-1, 1] as const) {
        const rx = midX + avgNx * railOffset * side;
        const rz = midZ + avgNz * railOffset * side;

        const curb = new THREE.Mesh(
          new THREE.BoxGeometry(0.42, 0.34, segLen + 0.35),
          bridgeGirderMat
        );
        curb.position.set(rx, midY + 0.16, rz);
        curb.rotation.order = 'YXZ';
        curb.rotation.y = yaw;
        curb.rotation.x = pitch;
        addInkEdges(curb, 30);
        bridgeGroup.add(curb);

        const rail = new THREE.Mesh(
          new THREE.BoxGeometry(0.18, 0.22, segLen + 0.35),
          bridgeRailMat
        );
        rail.position.set(rx, midY + 0.86, rz);
        rail.rotation.order = 'YXZ';
        rail.rotation.y = yaw;
        rail.rotation.x = pitch;
        addInkEdges(rail, 28);
        bridgeGroup.add(rail);

        const railBody = new CANNON.Body({ mass: 0, type: CANNON.Body.STATIC });
        railBody.addShape(new CANNON.Box(new CANNON.Vec3(0.28, 0.72, (segLen + 0.4) * 0.5)));
        railBody.position.set(rx, midY + 0.68, rz);
        railBody.quaternion.setFromEuler(pitch, yaw, 0, 'YXZ');
        tunnelColliders.push(railBody);
      }
    }
  }

  // Bridge Stanchion Posts & Submerged Cylindrical Piers
  for (let i = 6; i < BRIDGE_PATH_SAMPLES.length - 6; i += 6) {
    const s = BRIDGE_PATH_SAMPLES[i];
    if (s.t <= 0.08 || s.t >= 0.92 || Math.hypot(s.x - 138, s.z - 32) < 10.8) continue;

    for (const side of [-1, 1] as const) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.92, 0.18), bridgePostMat);
      post.position.set(s.x + s.nx * railOffset * side, s.deckY + 0.46, s.z + s.nz * railOffset * side);
      addInkEdges(post, 28);
      bridgeGroup.add(post);
    }

    if (i % 12 === 0 && groundHeightAt(s.x, s.z) < s.deckY - 1.1) {
      const pierBottom = -4.5;
      const pierTop = s.deckY - 0.55;
      const pierH = Math.max(1.5, pierTop - pierBottom);
      const pierCenterY = pierBottom + pierH * 0.5;
      for (const side of [-1, 1] as const) {
        const pxPier = s.x + s.nx * 3.1 * side;
        const pzPier = s.z + s.nz * 3.1 * side;
        const pier = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.78, pierH, 12), bridgePierMat);
        pier.position.set(pxPier, pierCenterY, pzPier);
        addInkEdges(pier, 30);
        bridgeGroup.add(pier);
      }
      const crossbeam = new THREE.Mesh(
        new THREE.BoxGeometry(8.2, 0.72, 1.35),
        bridgePierMat
      );
      crossbeam.position.set(s.x, pierTop - 0.15, s.z);
      crossbeam.rotation.y = Math.atan2(s.tx, s.tz);
      addInkEdges(crossbeam, 28);
      bridgeGroup.add(crossbeam);
    }
  }
  group.add(bridgeGroup);

  // Clean Roundabouts at intersections (raised slightly so trimmed road stubs tuck seamlessly underneath)
  const rbCenterMat = new THREE.MeshStandardMaterial({ color: RISO_HEX.green, roughness: 0.85 });
  for (const rb of ROUNDABOUTS) {
    const ry = groundHeightAt(rb.x, rb.z) + 0.195;
    const outerDisc = new THREE.Mesh(
      new THREE.CylinderGeometry(rb.radius + 0.44, rb.radius + 0.44, 0.06, 36),
      roadBorderLeftMat
    );
    outerDisc.position.set(rb.x, ry - 0.032, rb.z);
    group.add(outerDisc);

    const innerRim = new THREE.Mesh(
      new THREE.CylinderGeometry(rb.radius + 0.2, rb.radius + 0.2, 0.065, 36),
      roadBorderRightMat
    );
    innerRim.position.set(rb.x, ry - 0.022, rb.z);
    group.add(innerRim);

    const asphaltDisc = new THREE.Mesh(new THREE.CylinderGeometry(rb.radius, rb.radius, 0.09, 36), roadMat);
    asphaltDisc.position.set(rb.x, ry, rb.z);
    asphaltDisc.receiveShadow = !isSoftwareGl;
    group.add(asphaltDisc);

    const ringGeo = new THREE.RingGeometry(rb.radius * 0.42, rb.radius * 0.5, 32);
    ringGeo.rotateX(-Math.PI / 2);
    const ringMesh = new THREE.Mesh(ringGeo, roadLineMat);
    ringMesh.position.set(rb.x, ry + 0.05, rb.z);
    group.add(ringMesh);

    const centerIsland = new THREE.Mesh(
      new THREE.CylinderGeometry(rb.radius * 0.36, rb.radius * 0.4, 0.36, 24),
      rbCenterMat
    );
    centerIsland.position.set(rb.x, ry + 0.18, rb.z);
    group.add(centerIsland);
  }

  // 3a. ~1000m GO-KART PENINSULA CIRCUIT + RED/WHITE RACING CURBS ("Cordoli") + SAND RUNOFFS ("Vie di Fuga") + CHECKERED LINE
  const gkPts3 = GOKART_CONTROL_POINTS.map((p) => new THREE.Vector3(p.x, GOKART_TRACK_Y + 0.13, p.z));
  const gkCurve = new THREE.CatmullRomCurve3(gkPts3, true, 'catmullrom', 0.5);
  const gkDivisions = 432;

  const gokartTrackMat = new THREE.MeshStandardMaterial({
    color: 0x2f333b,
    roughness: 0.78,
    metalness: 0.04,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  const gkRibbonGeo = buildRoadRibbonGeometry(gkCurve, gkDivisions, GOKART_TRACK_WIDTH, 0.0, GOKART_TRACK_Y + 0.13, true);
  const gkTrackMesh = new THREE.Mesh(gkRibbonGeo, gokartTrackMat);
  gkTrackMesh.receiveShadow = !isSoftwareGl;
  group.add(gkTrackMesh);

  // Smooth gravel/sand runoff traps outside corner curbs ("Vie di fuga in sabbia")
  const sandRunoffMat = new THREE.MeshStandardMaterial({
    color: 0xe6d3a7,
    roughness: 0.94,
    metalness: 0.0,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const gkRunoffGeo = buildGokartSandRunoffGeometry(gkCurve, gkDivisions, GOKART_TRACK_WIDTH * 0.5 + 0.78, GOKART_TRACK_Y + 0.075);
  const gkRunoffMesh = new THREE.Mesh(gkRunoffGeo, sandRunoffMat);
  gkRunoffMesh.receiveShadow = !isSoftwareGl;
  group.add(gkRunoffMesh);

  const curbMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.65,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const curbRight = buildAlternatingCurbGeometry(gkCurve, gkDivisions, GOKART_TRACK_WIDTH * 0.5, 0.85, GOKART_TRACK_Y + 0.145, 1, curbMat, true);
  const curbLeft = buildAlternatingCurbGeometry(gkCurve, gkDivisions, GOKART_TRACK_WIDTH * 0.5, 0.85, GOKART_TRACK_Y + 0.145, -1, curbMat, true);
  group.add(curbRight.mesh, curbLeft.mesh);

  const gkWhiteLineMat = new THREE.MeshBasicMaterial({
    color: 0xfaf7f0,
    polygonOffset: true,
    polygonOffsetFactor: -3,
    polygonOffsetUnits: -3,
  });
  const gkLeftLine = buildRoadSideStripGeometry(gkCurve, gkDivisions, GOKART_TRACK_WIDTH * 0.48, 0.22, 0.15, 1, GOKART_TRACK_Y, true);
  const gkRightLine = buildRoadSideStripGeometry(gkCurve, gkDivisions, GOKART_TRACK_WIDTH * 0.48, 0.22, 0.15, -1, GOKART_TRACK_Y, true);
  group.add(new THREE.Mesh(gkLeftLine, gkWhiteLineMat), new THREE.Mesh(gkRightLine, gkWhiteLineMat));

  // 6 Painted Mandatory Anti-Cut Sector Checkpoint Timing Lines
  const cpLineMat = new THREE.MeshBasicMaterial({
    color: 0xffb511,
    polygonOffset: true,
    polygonOffsetFactor: -4,
    polygonOffsetUnits: -4,
  });
  for (const win of GOKART_SECTOR_WINDOWS) {
    const pt = sampleGokartPointAtS(win.centerSNorm * GOKART_TRACK_LENGTH_M);
    const cpBar = new THREE.Mesh(new THREE.PlaneGeometry(GOKART_TRACK_WIDTH - 0.8, 0.42), cpLineMat);
    cpBar.rotation.x = -Math.PI / 2;
    cpBar.rotation.z = Math.atan2(pt.tx, pt.tz);
    cpBar.position.set(pt.x, GOKART_TRACK_Y + 0.165, pt.z);
    group.add(cpBar);
  }

  // Checkered Start / Finish Line across the straight at GOKART_START_GATE
  const checkCanvas = document.createElement('canvas');
  checkCanvas.width = 256;
  checkCanvas.height = 64;
  const cCtx = checkCanvas.getContext('2d')!;
  for (let row = 0; row < 2; row++) {
    for (let col = 0; col < 12; col++) {
      cCtx.fillStyle = (row + col) % 2 === 0 ? '#181818' : '#FAF7F0';
      cCtx.fillRect(col * (256 / 12), row * 32, Math.ceil(256 / 12), 32);
    }
  }
  const checkTex = new THREE.CanvasTexture(checkCanvas);
  checkTex.colorSpace = THREE.SRGBColorSpace;
  const startStripe = new THREE.Mesh(
    new THREE.PlaneGeometry(GOKART_TRACK_WIDTH - 0.6, 2.2),
    new THREE.MeshBasicMaterial({
      map: checkTex,
      polygonOffset: true,
      polygonOffsetFactor: -4,
      polygonOffsetUnits: -4,
    })
  );
  startStripe.rotation.x = -Math.PI / 2;
  startStripe.rotation.z = GOKART_START_GATE.rotY;
  startStripe.position.set(GOKART_START_GATE.x, GOKART_TRACK_Y + 0.18, GOKART_START_GATE.z);
  group.add(startStripe);

  // 3b. TWO INTERSECTING UNDERGROUND TUNNELS UNDER SCHOOL HILL (N-S & E-W crossing at (0, -46))
  const tunnelWallMat = new THREE.MeshStandardMaterial({
    color: 0xeae3d3,
    roughness: 0.88,
  });
  const tunnelPortalMat = new THREE.MeshStandardMaterial({
    color: 0xd9cbb1,
    roughness: 0.82,
  });
  const tunnelCeilingMat = new THREE.MeshStandardMaterial({
    color: 0x3a3e48,
    roughness: 0.9,
  });
  const tunnelStripMat = new THREE.MeshStandardMaterial({
    color: 0xfff3d4,
    emissive: 0xffe4a0,
    emissiveIntensity: 0.95,
    roughness: 0.3,
  });

  // Tunnel floor road ribbons at TUNNEL_FLOOR_Y + 0.05
  for (const tRoad of TUNNEL_PATHS) {
    const pts3 = tRoad.points.map((p) => new THREE.Vector3(p.x, TUNNEL_FLOOR_Y + 0.06, p.z));
    const curve = new THREE.CatmullRomCurve3(pts3, false, 'catmullrom', 0.25);
    const tRibbon = buildRoadRibbonGeometry(curve, 36, tRoad.width, 0.0, TUNNEL_FLOOR_Y + 0.06);
    const tMesh = new THREE.Mesh(tRibbon, roadMat);
    tMesh.receiveShadow = !isSoftwareGl;
    group.add(tMesh);

    const tLine = buildRoadDashedLineGeometry(curve, 36, 0.26, 0.03, TUNNEL_FLOOR_Y + 0.06, groundHeightAt, true);
    group.add(new THREE.Mesh(tLine, roadLineMat));
  }

  const wallH = TUNNEL_CEILING_Y - TUNNEL_FLOOR_Y + 0.4;
  const wallMidY = TUNNEL_FLOOR_Y + wallH / 2 - 0.1;
  const addTunnelWall = (wx: number, wz: number, sx: number, sz: number) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(sx, wallH, sz), tunnelWallMat);
    m.position.set(wx, wallMidY, wz);
    addInkEdges(m);
    group.add(m);

    const b = new CANNON.Body({ mass: 0, type: CANNON.Body.STATIC });
    b.addShape(new CANNON.Box(new CANNON.Vec3(sx / 2, wallH / 2, sz / 2)));
    b.position.set(wx, wallMidY, wz);
    tunnelColliders.push(b);
  };

  // N-S Tunnel Walls (leave open 13m x 13m hall at z in [-52.5, -39.5])
  for (const sideX of [-TUNNEL_HALF_W - 0.4, TUNNEL_HALF_W + 0.4]) {
    addTunnelWall(sideX, -67.25, 0.8, 29.5); // North arm: -82..-52.5
    addTunnelWall(sideX, -24.75, 0.8, 29.5); // South arm: -39.5..-10
  }
  // E-W Tunnel Walls (leave open 13m x 13m hall at x in [-6.5, +6.5])
  for (const sideZ of [TUNNEL_EW.z - TUNNEL_HALF_W - 0.4, TUNNEL_EW.z + TUNNEL_HALF_W + 0.4]) {
    addTunnelWall(-30.25, sideZ, 47.5, 0.8); // West arm: -54..-6.5
    addTunnelWall(25.25, sideZ, 37.5, 0.8); // East arm: 6.5..44
  }

  // 4 Corner Pillars around Central Underground Intersection Hall at (0, -46)
  for (const [px, pz] of [
    [-5.8, TUNNEL_EW.z - 5.8],
    [5.8, TUNNEL_EW.z - 5.8],
    [-5.8, TUNNEL_EW.z + 5.8],
    [5.8, TUNNEL_EW.z + 5.8],
  ]) {
    addTunnelWall(px, pz, 1.4, 1.4);
  }

  // Tunnel Visual Ceiling Soffits & Glowing Light Bars (tucked strictly inside hillside core)
  const nsRoofVis = new THREE.Mesh(
    new THREE.BoxGeometry(TUNNEL_HALF_W * 2 + 0.5, 0.26, 59),
    tunnelCeilingMat
  );
  nsRoofVis.position.set(0, TUNNEL_CEILING_Y + 0.13, -46.5);
  group.add(nsRoofVis);

  const ewRoofVis = new THREE.Mesh(
    new THREE.BoxGeometry(86, 0.26, TUNNEL_HALF_W * 2 + 0.5),
    tunnelCeilingMat
  );
  ewRoofVis.position.set(-6, TUNNEL_CEILING_Y + 0.13, TUNNEL_EW.z);
  group.add(ewRoofVis);

  for (let z = -74; z <= -20; z += 11.5) {
    const bar = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.14, 1.4), tunnelStripMat);
    bar.position.set(0, TUNNEL_CEILING_Y - 0.08, z);
    group.add(bar);
  }
  for (let x = -46; x <= 34; x += 11.5) {
    if (Math.abs(x) < 5) continue;
    const bar = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.14, 3.2), tunnelStripMat);
    bar.position.set(x, TUNNEL_CEILING_Y - 0.08, TUNNEL_EW.z);
    group.add(bar);
  }

  // Segmented Flat Tunnel Floor Static Physics Slabs (guarantee smooth tunnel floor with zero seam bumps!)
  const addTunnelFloorSlab = (cx: number, cz: number, w: number, d: number) => {
    const b = new CANNON.Body({ mass: 0, type: CANNON.Body.STATIC });
    b.addShape(new CANNON.Box(new CANNON.Vec3(w / 2, 0.25, d / 2)));
    b.position.set(cx, TUNNEL_FLOOR_Y - 0.25, cz);
    tunnelColliders.push(b);
  };
  addTunnelFloorSlab(0, -47, 11.4, 82); // N-S corridor (-88..-6)
  addTunnelFloorSlab(-5, TUNNEL_EW.z, 108, 11.4); // E-W corridor (-59..+49)

  // Segmented Physics Overpass Slabs above the tunnels (strictly inside portal bounds so mouths stay open!)
  const addOverpassSlab = (cx: number, cz: number, w: number, d: number) => {
    const topY = Math.max(TUNNEL_CEILING_Y + 0.4, groundHeightAt(cx, cz));
    const h = topY - TUNNEL_CEILING_Y;
    const b = new CANNON.Body({ mass: 0, type: CANNON.Body.STATIC });
    b.addShape(new CANNON.Box(new CANNON.Vec3(w / 2, h / 2, d / 2)));
    b.position.set(cx, TUNNEL_CEILING_Y + h / 2, cz);
    tunnelColliders.push(b);
  };
  for (let z = -75; z <= -21; z += 7.5) {
    addOverpassSlab(0, z, 11.6, 7.6);
  }
  for (let x = -47; x <= 37; x += 7.5) {
    if (Math.abs(x) < 4) continue;
    addOverpassSlab(x, TUNNEL_EW.z, 7.6, 11.6);
  }
  addOverpassSlab(0, SCHOOL_POS.z, 18, 18);

  // 4 Prominent Protruding Vaulted Concrete Portal Arches + Flared Wing Walls (unmistakably open from afar!)
  const signTexNS = createTunnelSignTexture('GALLERIA CHIUSI · N-S', 'CENTRO / SCUOLA SOPRA', '#FF48B0');
  const signTexEW = createTunnelSignTexture('GALLERIA FONTANELLE · E-O', 'PARCHEGGIO / LAGHETTO', '#0078BF');
  const archNeonMat = new THREE.MeshStandardMaterial({
    color: 0xffd56b,
    emissive: 0xffc642,
    emissiveIntensity: 0.85,
    roughness: 0.25,
  });

  const buildPortalArch = (px: number, pz: number, rotY: number, signTex: THREE.CanvasTexture) => {
    const arch = new THREE.Group();
    arch.position.set(px, TUNNEL_FLOOR_Y, pz);
    arch.rotation.y = rotY;

    const pL = new THREE.Mesh(new THREE.BoxGeometry(1.9, 6.4, 5.2), tunnelPortalMat);
    pL.position.set(-TUNNEL_HALF_W - 0.85, 3.2, 0);
    addInkEdges(pL);
    const pR = new THREE.Mesh(new THREE.BoxGeometry(1.9, 6.4, 5.2), tunnelPortalMat);
    pR.position.set(TUNNEL_HALF_W + 0.85, 3.2, 0);
    addInkEdges(pR);

    const lintel = new THREE.Mesh(new THREE.BoxGeometry(TUNNEL_HALF_W * 2 + 3.8, 1.75, 5.4), tunnelPortalMat);
    lintel.position.set(0, 5.8, 0);
    addInkEdges(lintel);

    // Flared concrete retaining wing walls flanking the open road approach
    for (const sgn of [-1, 1]) {
      const wing = new THREE.Mesh(new THREE.BoxGeometry(0.9, 4.4, 5.4), tunnelWallMat);
      wing.position.set(sgn * (TUNNEL_HALF_W + 2.4), 2.2, 3.8);
      wing.rotation.y = sgn * -0.34;
      addInkEdges(wing);
      arch.add(wing);
    }

    // Glowing portal rim highlight so opening reads clearly day & night
    const rimStrip = new THREE.Mesh(new THREE.BoxGeometry(TUNNEL_HALF_W * 2 + 0.6, 0.22, 0.28), archNeonMat);
    rimStrip.position.set(0, 4.92, 2.72);
    arch.add(rimStrip);

    const sign = new THREE.Mesh(
      new THREE.PlaneGeometry(7.6, 1.2),
      new THREE.MeshBasicMaterial({ map: signTex })
    );
    sign.position.set(0, 5.82, 2.74);

    const signBack = sign.clone();
    signBack.rotation.y = Math.PI;
    signBack.position.set(0, 5.82, -2.74);

    arch.add(pL, pR, lintel, sign, signBack);
    group.add(arch);
  };

  buildPortalArch(0, -15.5, 0, signTexNS); // South portal
  buildPortalArch(0, -80.5, Math.PI, signTexNS); // North portal
  buildPortalArch(41.5, TUNNEL_EW.z, Math.PI / 2, signTexEW); // East portal
  buildPortalArch(-51.5, TUNNEL_EW.z, -Math.PI / 2, signTexEW); // West portal

  // 3c. GO-KART CENTER UNDERGROUND ACCELERATION UNDERPASS -> NORTH BEACH RAMP -> BLOCCO CREATIVO
  const u = GOKART_UNDERPASS;
  const uExitTopY = groundHeightAt(u.x, u.exitTopZ);
  const underpassGroup = new THREE.Group();

  const makeBoostChevronTex = (isRisoStyle: boolean): THREE.CanvasTexture => {
    const cv = document.createElement('canvas');
    cv.width = 256;
    cv.height = 512;
    const ctx = cv.getContext('2d')!;
    ctx.fillStyle = isRisoStyle ? '#FAF7F0' : '#232833';
    ctx.fillRect(0, 0, 256, 512);

    // Side safety rails painted on runway
    ctx.fillStyle = isRisoStyle ? '#0078BF' : '#FFB511';
    ctx.fillRect(0, 0, 16, 512);
    ctx.fillRect(240, 0, 16, 512);

    // Risograph subtle halftone dot pattern on ivory base
    if (isRisoStyle) {
      ctx.fillStyle = 'rgba(24, 24, 24, 0.14)';
      for (let y = 8; y < 512; y += 16) {
        for (let x = 24; x < 236; x += 16) {
          ctx.beginPath();
          ctx.arc(x + ((y / 16) % 2) * 8, y, 2.2, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }

    // Forward acceleration boost chevrons pointing North (-Z -> upward on UV)
    for (let row = 0; row < 4; row++) {
      const cy = 68 + row * 128;
      ctx.beginPath();
      ctx.moveTo(46, cy + 44);
      ctx.lineTo(128, cy - 18);
      ctx.lineTo(210, cy + 44);
      ctx.lineTo(210, cy + 16);
      ctx.lineTo(128, cy - 46);
      ctx.lineTo(46, cy + 16);
      ctx.closePath();
      if (isRisoStyle) {
        ctx.fillStyle = row % 2 === 0 ? '#FF48B0' : '#FFB511';
        ctx.fill();
        ctx.lineWidth = 5;
        ctx.strokeStyle = '#181818';
        ctx.stroke();
      } else {
        ctx.fillStyle = row % 2 === 0 ? '#FFB511' : '#38BDF8';
        ctx.fill();
      }
    }

    const tex = new THREE.CanvasTexture(cv);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = THREE.ClampToEdgeWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.anisotropy = maxAniso;
    return tex;
  };

  const boostTexRally = makeBoostChevronTex(false);
  const boostTexRiso = makeBoostChevronTex(true);
  const underpassFloorMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: boostTexRally,
    roughness: 0.72,
    metalness: 0.05,
  });
  const underpassWallMat = new THREE.MeshStandardMaterial({
    color: 0xc9beaa,
    roughness: 0.84,
  });
  const underpassAccentMat = new THREE.MeshStandardMaterial({
    color: 0xffb511,
    emissive: 0xffb511,
    emissiveIntensity: 0.45,
    roughness: 0.35,
  });
  const underpassBridgeGrassMat = new THREE.MeshStandardMaterial({
    color: RALLY_HEX.green,
    roughness: 0.9,
  });

  const addUnderpassDeckSegment = (zSouth: number, ySouth: number, zNorth: number, yNorth: number) => {
    const dz = zSouth - zNorth; // positive distance heading North (-Z)
    const dy = yNorth - ySouth; // negative going down, positive climbing up
    const hyp = Math.hypot(dz, dy);
    const midZ = (zSouth + zNorth) * 0.5;
    const midY = (ySouth + yNorth) * 0.5;
    // In Three.js & CANNON YXZ Euler, +rotation.x lifts the -Z (North) end upward
    const pitch = Math.atan2(dy, dz);
    const fullW = u.halfWidth * 2;

    const segTexMat = underpassFloorMat;
    const deckGeo = new THREE.BoxGeometry(fullW, 0.4, hyp + 0.55);
    // Repeat V along the ramp length cleanly on the top face (+Y is face index group 2, uv vertices 8..11)
    const uvAttr = deckGeo.attributes.uv;
    const vRep = Math.max(1, hyp / 13);
    for (let k = 8; k < 12; k++) {
      uvAttr.setY(k, uvAttr.getY(k) * vRep);
    }
    uvAttr.needsUpdate = true;

    const deck = new THREE.Mesh(deckGeo, segTexMat);
    deck.position.set(u.x, midY - 0.18, midZ);
    deck.rotation.x = pitch;
    deck.receiveShadow = !isSoftwareGl;
    addInkEdges(deck, 30);
    underpassGroup.add(deck);

    // Solid overlapping static CANNON.Box collider for buttery-smooth high-speed transition
    const body = new CANNON.Body({ mass: 0, type: CANNON.Body.STATIC });
    body.addShape(new CANNON.Box(new CANNON.Vec3(fullW * 0.5 + 0.25, 0.34, (hyp + 0.9) * 0.5)));
    body.position.set(u.x, midY - 0.33, midZ);
    body.quaternion.setFromEuler(pitch, 0, 0, 'YXZ');
    tunnelColliders.push(body);
  };

  // Entry descent (-264 -> -306), flat underground boost tube (-306 -> -344), exit climb (-344 -> -370 into NORTH_BEACH_RAMP)
  addUnderpassDeckSegment(u.entryTopZ + 1.2, u.entryTopY, u.downEndZ, u.floorY);
  addUnderpassDeckSegment(u.downEndZ, u.floorY, u.flatEndZ, u.floorY);
  addUnderpassDeckSegment(u.flatEndZ, u.floorY, u.exitTopZ - 1.2, uExitTopY);

  // Subtle approach apron pad in the open Go-Kart infield inviting players into the underpass
  const entryPadGeo = new THREE.BoxGeometry(u.halfWidth * 2 + 0.6, 0.2, 8.5);
  const entryPad = new THREE.Mesh(entryPadGeo, underpassFloorMat);
  entryPad.position.set(u.x, u.entryTopY - 0.02, u.entryTopZ + 4.2);
  entryPad.receiveShadow = !isSoftwareGl;
  addInkEdges(entryPad, 30);
  underpassGroup.add(entryPad);

  // Continuous left & right waterproof concrete retaining walls along the trench & tube
  // CRITICAL: Under the North Go-Kart bridge cover (bridgeCoverZMin..bridgeCoverZMax), BOTH visual meshes
  // AND physics colliders MUST terminate strictly at u.ceilingY (1.95m, 0.65m BELOW Go-Kart asphalt at 2.60m)
  // so ZERO invisible barrier or mesh seam ever protrudes onto the racing line!
  const uWallBotY = u.floorY - 0.8;
  const addRetainingWallSpan = (wx: number, zSouth: number, zNorth: number, topY: number) => {
    const spanLen = zSouth - zNorth;
    if (spanLen <= 0.1) return;
    const h = Math.max(0.4, topY - uWallBotY);
    const cz = (zSouth + zNorth) * 0.5;
    const cy = uWallBotY + h * 0.5;

    const wallMesh = new THREE.Mesh(
      new THREE.BoxGeometry(0.9, h, spanLen),
      underpassWallMat
    );
    wallMesh.position.set(wx, cy, cz);
    wallMesh.receiveShadow = !isSoftwareGl;
    addInkEdges(wallMesh, 28);
    underpassGroup.add(wallMesh);

    const wallBody = new CANNON.Body({ mass: 0, type: CANNON.Body.STATIC });
    wallBody.addShape(new CANNON.Box(new CANNON.Vec3(0.45, h * 0.5, spanLen * 0.5)));
    wallBody.position.set(wx, cy, cz);
    tunnelColliders.push(wallBody);
  };

  const openWallTopSouthY = GOKART_TRACK_Y - 0.18;
  const openWallTopNorthY = Math.min(GOKART_TRACK_Y - 0.35, Math.max(u.ceilingY, uExitTopY + 0.15));

  for (const sgn of [-1, 1] as const) {
    const wx = u.x + sgn * (u.halfWidth + 0.45);
    // South open descent ramp retaining wall (infield -> bridge south edge)
    addRetainingWallSpan(wx, u.entryTopZ + 0.8, u.bridgeCoverZMax + 0.1, openWallTopSouthY);
    // Covered underground tube retaining wall strictly capped at u.ceilingY (zero protrusion!)
    addRetainingWallSpan(wx, u.bridgeCoverZMax + 0.1, u.bridgeCoverZMin - 0.1, u.ceilingY);
    // North open climb ramp retaining wall (bridge north edge -> beach exit)
    addRetainingWallSpan(wx, u.bridgeCoverZMin - 0.1, u.exitTopZ - 0.8, openWallTopNorthY);

    // Glowing boost guide rail strip along the inside of each retaining wall
    const stripH = 0.26;
    const stripSegs: [number, number, number, number][] = [
      [u.entryTopZ, u.entryTopY + 0.75, u.downEndZ, u.floorY + 1.1],
      [u.downEndZ, u.floorY + 1.1, u.flatEndZ, u.floorY + 1.1],
      [u.flatEndZ, u.floorY + 1.1, u.exitTopZ, uExitTopY + 0.75],
    ];
    for (const [zs, ys, zn, yn] of stripSegs) {
      const dz = zs - zn;
      const dy = yn - ys;
      const hyp = Math.hypot(dz, dy);
      const strip = new THREE.Mesh(
        new THREE.BoxGeometry(0.14, stripH, hyp),
        underpassAccentMat
      );
      strip.position.set(u.x + sgn * (u.halfWidth - 0.04), (ys + yn) * 0.5, (zs + zn) * 0.5);
      strip.rotation.x = Math.atan2(dy, dz);
      underpassGroup.add(strip);
    }
  }

  // Solid North Go-Kart Track Overpass Bridge Slab spanning above the underpass (z in [-349, -310])
  // Keeps upper Go-Kart loop 100% flat, continuous & rock-solid for AI karts and racing players!
  const bridgeSpanZ = u.bridgeCoverZMax - u.bridgeCoverZMin;
  const bridgeMidZ = (u.bridgeCoverZMax + u.bridgeCoverZMin) * 0.5;
  const bridgeSlabH = GOKART_TRACK_Y - u.ceilingY;
  // Sit visual grass cap 0.05m below GOKART_TRACK_Y so it never z-fights or pokes through track asphalt
  const bridgeVisH = Math.max(0.25, bridgeSlabH - 0.05);
  const bridgeCapMesh = new THREE.Mesh(
    new THREE.BoxGeometry(u.halfWidth * 2 + 12.0, bridgeVisH, bridgeSpanZ),
    underpassBridgeGrassMat
  );
  bridgeCapMesh.position.set(u.x, u.ceilingY + bridgeVisH * 0.5, bridgeMidZ);
  bridgeCapMesh.receiveShadow = !isSoftwareGl;
  underpassGroup.add(bridgeCapMesh);

  const uSoffit = new THREE.Mesh(
    new THREE.BoxGeometry(u.halfWidth * 2 + 0.8, 0.22, bridgeSpanZ),
    tunnelCeilingMat
  );
  uSoffit.position.set(u.x, u.ceilingY + 0.06, bridgeMidZ);
  addInkEdges(uSoffit, 30);
  underpassGroup.add(uSoffit);

  // Wide overhead physics bridge deck flush at GOKART_TRACK_Y (2.60m) with generous diagonal margin
  const gkBridgeBody = new CANNON.Body({ mass: 0, type: CANNON.Body.STATIC });
  gkBridgeBody.addShape(
    new CANNON.Box(new CANNON.Vec3(u.halfWidth + 10.5, bridgeSlabH * 0.5, bridgeSpanZ * 0.5 + 1.0))
  );
  gkBridgeBody.position.set(u.x, GOKART_TRACK_Y - bridgeSlabH * 0.5, bridgeMidZ);
  tunnelColliders.push(gkBridgeBody);

  // Illuminated ceiling bars inside the underpass tube
  for (let lz = u.bridgeCoverZMin + 4; lz <= u.bridgeCoverZMax - 4; lz += 6.5) {
    const bar = new THREE.Mesh(new THREE.BoxGeometry(4.6, 0.14, 1.1), tunnelStripMat);
    bar.position.set(u.x, u.ceilingY - 0.1, lz);
    underpassGroup.add(bar);
  }

  // Prominent Start Gantry Arch in Go-Kart Infield inviting players into the Boost Underpass!
  const signBoostIn = createTunnelSignTexture('BOOST >>> BLOCCO CREATIVO', 'SOTTOPASSO ACCELERAZIONE', '#FF48B0');
  const buildUnderpassArch = (
    az: number,
    ay: number,
    faceSouth: boolean,
    tex: THREE.CanvasTexture,
    archH = 5.1
  ) => {
    const arch = new THREE.Group();
    arch.position.set(u.x, ay, az);
    arch.rotation.y = faceSouth ? 0 : Math.PI;
    const beamH = archH < 4.5 ? 1.05 : 1.45;
    for (const sgn of [-1, 1] as const) {
      const col = new THREE.Mesh(new THREE.BoxGeometry(1.1, archH, 1.4), tunnelPortalMat);
      col.position.set(sgn * (u.halfWidth + 0.55), archH * 0.5, 0);
      addInkEdges(col, 28);
      arch.add(col);
    }
    const beam = new THREE.Mesh(new THREE.BoxGeometry(u.halfWidth * 2 + 2.4, beamH, 1.6), tunnelPortalMat);
    beam.position.set(0, archH, 0);
    addInkEdges(beam, 28);
    arch.add(beam);

    const glow = new THREE.Mesh(new THREE.BoxGeometry(u.halfWidth * 2 + 0.4, 0.22, 0.24), underpassAccentMat);
    glow.position.set(0, archH - beamH * 0.55, 0.82);
    arch.add(glow);

    const plaque = new THREE.Mesh(
      new THREE.PlaneGeometry(8.8, beamH * 0.78),
      new THREE.MeshBasicMaterial({ map: tex })
    );
    plaque.position.set(0, archH + 0.02, 0.84);
    const plaqueBack = plaque.clone();
    plaqueBack.rotation.y = Math.PI;
    plaqueBack.position.set(0, archH + 0.02, -0.84);
    arch.add(plaque, plaqueBack);
    underpassGroup.add(arch);
  };
  buildUnderpassArch(u.entryTopZ + 1.0, u.entryTopY, true, signBoostIn, 5.1);
  // Low-profile North exit portal sitting cleanly below GOKART_TRACK_Y (top at -2.6 + 4.15 + 0.52 = 2.07m < 2.60m)
  const signBoostExit = createTunnelSignTexture('SALTO >>> BLOCCO CREATIVO', 'RAMPA SPIAGGIA NORD', '#0078BF');
  buildUnderpassArch(u.bridgeCoverZMin - 0.6, u.floorY, false, signBoostExit, 4.15);
  void NORTH_BEACH_RAMP;

  group.add(underpassGroup);

  // 4. Dual-Theme Ocean & Eastern Pond with 4-Level Real-Wind Wave Displacement
  const oceanUniforms: OceanUniforms = {
    uTime: { value: 0 },
    uWavePhase: { value: 0 },
    uTheme: { value: 0 },
    uWaveAmp: { value: 0.22 },
    uFoamThreshold: { value: 0.78 },
    uWindDirX: { value: 0.7 },
    uWindDirZ: { value: 0.7 },
  };
  const oceanGeo = new THREE.PlaneGeometry(1550, 1550, 144, 144);
  oceanGeo.rotateX(-Math.PI / 2);
  const oceanMaterial = new THREE.MeshStandardMaterial({
    color: RISO_HEX.paper,
    roughness: 0.85,
    metalness: 0.0,
  });
  oceanMaterial.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = oceanUniforms.uTime;
    shader.uniforms.uWavePhase = oceanUniforms.uWavePhase;
    shader.uniforms.uTheme = oceanUniforms.uTheme;
    shader.uniforms.uWaveAmp = oceanUniforms.uWaveAmp;
    shader.uniforms.uFoamThreshold = oceanUniforms.uFoamThreshold;
    shader.uniforms.uWindDirX = oceanUniforms.uWindDirX;
    shader.uniforms.uWindDirZ = oceanUniforms.uWindDirZ;
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
         uniform float uWavePhase;
         uniform float uWaveAmp;
         uniform float uWindDirX;
         uniform float uWindDirZ;
         varying vec3 vWorldPos;`
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
         vec4 wp = modelMatrix * vec4(transformed, 1.0);
         float windProj = wp.x * uWindDirX + wp.z * uWindDirZ;
         float crossProj = wp.x * uWindDirZ - wp.z * uWindDirX;
         float wPrimary = sin(windProj * 0.075 + uWavePhase) * uWaveAmp;
         float wCross = cos(crossProj * 0.095 - uWavePhase * 0.82) * (uWaveAmp * 0.72);
         float wSwell = sin((wp.x + wp.z) * 0.042 + uWavePhase * 0.55) * (uWaveAmp * 0.45);
         transformed.y += wPrimary + wCross + wSwell;
         vWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;`
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
         uniform float uWavePhase;
         uniform float uTheme;
         uniform float uFoamThreshold;
         uniform float uWindDirX;
         uniform float uWindDirZ;
         varying vec3 vWorldPos;`
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
         // Keep the dry underground Go-Kart acceleration underpass completely waterproof (no ocean plane clipping through!)
         if (abs(vWorldPos.x) < 5.75 && vWorldPos.z <= -268.0 && vWorldPos.z >= -371.0) {
           discard;
         }
         float wProj = vWorldPos.x * uWindDirX + vWorldPos.z * uWindDirZ;
         float wv1 = sin(wProj * 0.13 + uWavePhase * 1.15 + sin(vWorldPos.z * 0.07) * 1.35);
         float wv2 = cos((vWorldPos.x - vWorldPos.z) * 0.11 - uWavePhase * 0.9);
         float crest = wv1 * 0.68 + wv2 * 0.32;
         if (uTheme < 0.5) {
           // RISO: Warm ivory paper (#F6F2E9) with crisp printed Riso Blue (#0078BF) wave crests
           if (crest > mix(0.45, 0.82, uFoamThreshold)) {
             diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.0, 0.47, 0.75), 0.85);
           }
         } else {
           // RALLY: Bright turquoise water with dynamic white foam crests on stronger wind
           if (crest > uFoamThreshold) {
             diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.95, 0.99, 1.0), 0.62);
           }
         }`
      );
  };
  const oceanMesh = new THREE.Mesh(oceanGeo, oceanMaterial);
  oceanMesh.position.set(0, WATER_LEVEL, -95);
  group.add(oceanMesh);

  const pondGeo = new THREE.CircleGeometry(POND_RADIUS + 1.5, 36);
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

  // 5. 2,600 Instanced Grass Blades + 750 Flowers / Roadside Poppies across 460m Island
  const grassBladeGeo = new THREE.ConeGeometry(0.14, 0.86, 4);
  grassBladeGeo.translate(0, 0.43, 0);
  const grassMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.78 });
  const GRASS_COUNT = 2600;
  const grassMesh = new THREE.InstancedMesh(grassBladeGeo, grassMat, GRASS_COUNT);
  grassMesh.frustumCulled = false;

  const flowerGeo = new THREE.DodecahedronGeometry(0.22, 0);
  flowerGeo.translate(0, 0.55, 0);
  const flowerMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.6 });
  const FLOWER_COUNT = 750;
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
  while (gPlaced < GRASS_COUNT && attempts < 34000) {
    attempts++;
    const x = (rand() - 0.5) * 380;
    const z = -370 + rand() * 555;
    if (isPointInWater(x, z)) continue;
    const surf = getSurfaceType(x, z);
    if (surf !== 'grass' && surf !== 'wheat') continue;
    if (Math.abs(x) < 20 && Math.abs(z + 46) < 20) continue;
    if (tunnelCorridorMask(x, z) > 0.05) continue;
    if (gokartUnderpassMask(x, z) > 0.02) continue;
    if (isInsideFootballPitch(x, z, 4.5)) continue;
    if (z < -160 && distanceToGokartTrack(x, z).dist < 7.2) continue;

    const y = groundHeightAt(x, z);
    const scale = 0.72 + rand() * 0.72;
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
  while (fPlaced < FLOWER_COUNT && attempts < 26000) {
    attempts++;
    const x = (rand() - 0.5) * 370;
    const z = -365 + rand() * 545;
    if (isPointInWater(x, z)) continue;
    const surf = getSurfaceType(x, z);
    if (surf !== 'grass') continue;
    if (Math.abs(x) < 20 && Math.abs(z + 46) < 20) continue;
    if (tunnelCorridorMask(x, z) > 0.05) continue;
    if (gokartUnderpassMask(x, z) > 0.02) continue;
    if (isInsideFootballPitch(x, z, 4.5)) continue;
    if (z < -160 && distanceToGokartTrack(x, z).dist < 7.2) continue;

    const roadDist = distanceToRoadNetwork(x, z).dist;
    if (fPlaced < FLOWER_COUNT * 0.65 && (roadDist < 0.7 || roadDist > 4.5)) continue;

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

  // 6. Soft Multi-Sphere Trees across the island & North Go-Kart Peninsula (STRICTLY NO BLACK INK EDGES!)
  //    Each tree has a solid cylinder trunk collider & spring shake rig.
  const treeFoliageMats: { mat: THREE.MeshStandardMaterial; risoHex: number; rallyHex: number }[] = [];
  const treeRigs: TreeRig[] = [];
  const treeSpots: { x: number; z: number; scale: number }[] = [];
  for (let i = 0; i < 420 && treeSpots.length < 124; i++) {
    const x = (rand() - 0.5) * 350;
    const z = -370 + rand() * 540;
    if (!isTreeLocationClear(x, z)) continue;
    treeSpots.push({ x, z, scale: 0.88 + rand() * 0.72 });
  }

  for (const t of treeSpots) {
    const ty = groundHeightAt(t.x, t.z);
    const tree = buildSoftTree(t.scale, rand, treeFoliageMats);
    tree.position.set(t.x, ty, t.z);
    group.add(tree);

    const trunkH = 2.6 * t.scale;
    const trunkRTop = 0.34 * t.scale;
    const trunkRBot = 0.46 * t.scale;
    const treeCollider = new CANNON.Body({ mass: 0, type: CANNON.Body.STATIC });
    treeCollider.addShape(new CANNON.Cylinder(trunkRTop, trunkRBot, trunkH, 8));
    treeCollider.position.set(t.x, ty + trunkH * 0.5, t.z);

    treeRigs.push({
      group: tree,
      x: t.x,
      y: ty,
      z: t.z,
      scale: t.scale,
      collider: treeCollider,
      shakeTime: 0,
      shakeAmp: 0,
      shakeDirX: 1,
      shakeDirZ: 0,
      cooldown: 0,
    });
  }

  // 7. Authentic Risograph Printed Ground Patterns (RISO Mode Only!)
  const risoOverlayGroup = new THREE.Group();
  const regTex = createRisoRegistrationMarkTexture(maxAniso);
  const starburstTex = createRisoStarburstTexture(maxAniso);
  const fieldPatternTex = createRisoFieldPatternTexture(maxAniso);
  const wheelSheetTex = createRisoColorWheelTexture(maxAniso);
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

  // Registration crosshairs (+ in circle) at roundabouts & island print margins
  const regSpots: [number, number, number][] = [
    ...ROUNDABOUTS.map((rb): [number, number, number] => [rb.x + 12.5, rb.z + 10.5, 6.8]),
    [-156, 148, 10.5],
    [156, 148, 10.5],
    [-156, -144, 10.5],
    [156, -144, 10.5],
  ];
  for (const [rx, rz, size] of regSpots) {
    const ry = groundHeightAt(rx, rz) + 0.09;
    const dec = new THREE.Mesh(new THREE.PlaneGeometry(size, size), regMat);
    dec.rotation.x = -Math.PI / 2;
    dec.position.set(rx, ry, rz);
    risoOverlayGroup.add(dec);
  }

  // Large Rosa/Blu Radial Starburst printed on Luna Park Plaza
  const lpY = groundHeightAt(LUNA_PARK_POS.x, LUNA_PARK_POS.z) + 0.25;
  const starburstDecal = new THREE.Mesh(
    new THREE.CircleGeometry(27, 48),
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

  // Yellow/Pink Halftone Checkerboard & 2/3-Color Overprint Mixing Circles
  const fieldSpots: [number, number, number, number][] = [
    [-82, 76, 32, 0.12],
    [74, -84, 28, -0.25],
    [-46, 22, 22, 0.4],
    [46, 56, 24, -0.18],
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

  // Stepped Riso Color Wedge Wheels printed on meadows
  const wheelSpots: [number, number, number][] = [
    [-105, -48, 0.15],
    [42, 108, -0.22],
    [-100, 56, 0.3],
  ];
  const wheelSheetMat = new THREE.MeshBasicMaterial({
    map: wheelSheetTex,
    transparent: true,
    opacity: 0.92,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -3,
    polygonOffsetUnits: -3,
  });
  for (const [wx, wz, rot] of wheelSpots) {
    const wy = groundHeightAt(wx, wz) + 0.1;
    const wheel = new THREE.Mesh(new THREE.PlaneGeometry(24, 12), wheelSheetMat);
    wheel.rotation.x = -Math.PI / 2;
    wheel.rotation.z = rot;
    wheel.position.set(wx, wy, wz);
    risoOverlayGroup.add(wheel);
  }

  // Roadside diagonal-hatched diamonds along Perimeter & Valley roads
  const diamondSpots: [number, number, number, boolean][] = [
    [-22, 134, 0, true],
    [22, 134, 0, false],
    [-132, 34, Math.PI / 2, true],
    [130, 12, Math.PI / 2, false],
    [-16, 16, 0.35, true],
    [26, 22, -0.25, false],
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
      new THREE.PlaneGeometry(15, 3.8),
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

    // 1. Terrain + Overpass Cap vertex colors & halftone map
    const srcColors = isRiso ? risoColors : rallyColors;
    const colorAttr = geo.attributes.color as THREE.BufferAttribute;
    (colorAttr.array as Float32Array).set(srcColors);
    colorAttr.needsUpdate = true;

    const srcCapColors = isRiso ? capRisoColors : capRallyColors;
    const capColorAttr = capGeo.attributes.color as THREE.BufferAttribute;
    (capColorAttr.array as Float32Array).set(srcCapColors);
    capColorAttr.needsUpdate = true;

    terrainMat.map = isRiso ? halftoneTex : null;
    terrainMat.roughness = isRiso ? 0.94 : 0.86;
    terrainMat.needsUpdate = true;

    // 2. Roads & Roundabouts & Tunnels & Go-Kart Track & Panoramic Sea Bridge
    if (isRiso) {
      roadMat.color.setHex(0xffffff);
      roadMat.map = risoRoadBridgeTex;
      roadMat.roughness = 0.92;
      roadMat.needsUpdate = true;

      roadLineMat.color.setHex(RISO_HEX.ink);
      roadBorderLeftMat.color.setHex(RISO_HEX.pink);
      roadBorderRightMat.color.setHex(RISO_HEX.blue);
      rbCenterMat.color.setHex(RISO_HEX.teal);

      gokartTrackMat.color.setHex(0xffffff);
      gokartTrackMat.map = risoTrackTex;
      gokartTrackMat.roughness = 0.86;
      gokartTrackMat.needsUpdate = true;

      sandRunoffMat.color.setHex(0xffffff);
      sandRunoffMat.map = risoRunoffTex;
      sandRunoffMat.roughness = 0.95;
      sandRunoffMat.needsUpdate = true;

      curbRight.applyTheme(true);
      curbLeft.applyTheme(true);
      gkWhiteLineMat.color.setHex(RISO_HEX.paper);
      cpLineMat.color.setHex(RISO_HEX.yellow);

      tunnelWallMat.color.setHex(RISO_HEX.paper);
      tunnelPortalMat.color.setHex(RISO_HEX.paper);
      tunnelCeilingMat.color.setHex(RISO_HEX.ink);
      underpassFloorMat.map = boostTexRiso;
      underpassFloorMat.roughness = 0.88;
      underpassFloorMat.needsUpdate = true;
      underpassWallMat.color.setHex(RISO_HEX.paper);
      underpassAccentMat.color.setHex(RISO_HEX.pink);
      underpassAccentMat.emissive.setHex(RISO_HEX.pink);
      underpassAccentMat.emissiveIntensity = 0.28;
      underpassBridgeGrassMat.color.copy(cRisoMint);
      underpassBridgeGrassMat.map = halftoneTex;
      underpassBridgeGrassMat.needsUpdate = true;
      bridgeGirderMat.color.setHex(RISO_HEX.paper);
      bridgePierMat.color.setHex(RISO_HEX.teal);
      bridgeRailMat.color.setHex(RISO_HEX.pink);
      bridgePostMat.color.setHex(RISO_HEX.ink);
    } else {
      roadMat.color.setHex(RALLY_HEX.asphalt);
      roadMat.map = null;
      roadMat.roughness = 0.85;
      roadMat.needsUpdate = true;

      roadLineMat.color.setHex(0xf3e9d4);
      roadBorderLeftMat.color.setHex(RALLY_HEX.dirt);
      roadBorderRightMat.color.setHex(RALLY_HEX.dirt);
      rbCenterMat.color.setHex(RALLY_HEX.green);

      gokartTrackMat.color.setHex(0x2b2e35);
      gokartTrackMat.map = null;
      gokartTrackMat.roughness = 0.78;
      gokartTrackMat.needsUpdate = true;

      sandRunoffMat.color.setHex(0xdcc393);
      sandRunoffMat.map = null;
      sandRunoffMat.roughness = 0.94;
      sandRunoffMat.needsUpdate = true;

      curbRight.applyTheme(false);
      curbLeft.applyTheme(false);
      gkWhiteLineMat.color.setHex(0xfaf7f0);
      cpLineMat.color.setHex(0xffb511);

      tunnelWallMat.color.setHex(0xc8bba4);
      tunnelPortalMat.color.setHex(0xb4a48a);
      tunnelCeilingMat.color.setHex(0x2d3038);
      underpassFloorMat.map = boostTexRally;
      underpassFloorMat.roughness = 0.72;
      underpassFloorMat.needsUpdate = true;
      underpassWallMat.color.setHex(0xc9beaa);
      underpassAccentMat.color.setHex(0xffb511);
      underpassAccentMat.emissive.setHex(0xffb511);
      underpassAccentMat.emissiveIntensity = 0.55;
      underpassBridgeGrassMat.color.setHex(RALLY_HEX.green);
      underpassBridgeGrassMat.map = null;
      underpassBridgeGrassMat.needsUpdate = true;
      bridgeGirderMat.color.setHex(0xc8c0ae);
      bridgePierMat.color.setHex(0x9e9584);
      bridgeRailMat.color.setHex(0xe85d4a);
      bridgePostMat.color.setHex(0x3a404c);
    }

    // 3. Ocean & Pond
    oceanUniforms.uTheme.value = isRiso ? 0 : 1;
    if (isRiso) {
      oceanMaterial.color.setHex(RISO_HEX.paper);
      oceanMaterial.roughness = 0.88;
      oceanMaterial.metalness = 0.0;
      pondMaterial.color.setHex(0xffffff);
      pondMaterial.map = risoPondTex;
      pondMaterial.roughness = 0.72;
      pondMaterial.metalness = 0.0;
      pondMaterial.opacity = 0.96;
      pondMaterial.needsUpdate = true;
    } else {
      oceanMaterial.color.setHex(RALLY_HEX.water);
      oceanMaterial.roughness = 0.14;
      oceanMaterial.metalness = 0.25;
      pondMaterial.color.setHex(0x28b8c9);
      pondMaterial.map = null;
      pondMaterial.roughness = 0.12;
      pondMaterial.metalness = 0.28;
      pondMaterial.opacity = 0.9;
      pondMaterial.needsUpdate = true;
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

    // 5. Trees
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
    treeRigs,
    heightfieldBody,
    tunnelColliders,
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

function computeWrappedTangent(pts: THREE.Vector3[], i: number, closed: boolean): { nx: number; nz: number } {
  const uniqueLen = closed ? pts.length - 1 : pts.length;
  const idx = closed ? i % uniqueLen : i;
  const prev = closed ? pts[(idx - 1 + uniqueLen) % uniqueLen] : pts[Math.max(0, idx - 1)];
  const next = closed ? pts[(idx + 1) % uniqueLen] : pts[Math.min(pts.length - 1, idx + 1)];
  const tx = next.x - prev.x;
  const tz = next.z - prev.z;
  const len = Math.hypot(tx, tz) || 1;
  return { nx: -tz / len, nz: tx / len };
}

function buildRoadRibbonGeometry(
  curve: THREE.CatmullRomCurve3,
  divisions: number,
  width: number,
  yOffset: number,
  fixedY?: number,
  closed = false,
  heightFn: (x: number, z: number) => number = groundHeightAt,
  clipRoundabouts = false
): THREE.BufferGeometry {
  const half = width * 0.5;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const pts = curve.getSpacedPoints(divisions);
  let arcDist = 0;

  for (let i = 0; i < pts.length; i++) {
    const curr = pts[i];
    if (i > 0) {
      arcDist += Math.hypot(curr.x - pts[i - 1].x, curr.z - pts[i - 1].z);
    }
    const { nx, nz } = computeWrappedTangent(pts, i, closed);

    const lx = curr.x + nx * half;
    const lz = curr.z + nz * half;
    const rx = curr.x - nx * half;
    const rz = curr.z - nz * half;

    const cy = fixedY !== undefined ? fixedY : heightFn(curr.x, curr.z) + yOffset;
    const ly = fixedY !== undefined ? fixedY : Math.max(heightFn(lx, lz) + yOffset, cy);
    const ry = fixedY !== undefined ? fixedY : Math.max(heightFn(rx, rz) + yOffset, cy);

    positions.push(lx, ly, lz, rx, ry, rz);
    const vCoord = arcDist / 24;
    uvs.push(0, vCoord, 1, vCoord);

    if (i < pts.length - 1) {
      const next = pts[i + 1];
      // Omit quads strictly deep inside a roundabout so incoming road ribbons tuck cleanly
      // right beneath the outer rim of the roundabout asphalt disc without piercing the center island
      if (
        clipRoundabouts &&
        isInsideAnyRoundabout(curr.x, curr.z, -1.6) &&
        isInsideAnyRoundabout(next.x, next.z, -1.6)
      ) {
        continue;
      }
      const base = i * 2;
      indices.push(base, base + 2, base + 1);
      indices.push(base + 1, base + 2, base + 3);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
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
  side: 1 | -1,
  fixedY?: number,
  closed = false,
  heightFn: (x: number, z: number) => number = groundHeightAt,
  clipRoundabouts = false
): THREE.BufferGeometry {
  const positions: number[] = [];
  const indices: number[] = [];
  const pts = curve.getSpacedPoints(divisions);

  for (let i = 0; i < pts.length; i++) {
    const curr = pts[i];
    const t = computeWrappedTangent(pts, i, closed);
    const nx = t.nx * side;
    const nz = t.nz * side;

    const ix = curr.x + nx * (innerOffset - 0.05);
    const iz = curr.z + nz * (innerOffset - 0.05);
    const ox = curr.x + nx * (innerOffset + stripWidth);
    const oz = curr.z + nz * (innerOffset + stripWidth);

    const iy = (fixedY !== undefined ? fixedY : heightFn(ix, iz)) + yOffset;
    const oy = (fixedY !== undefined ? fixedY : heightFn(ox, oz)) + yOffset;

    positions.push(ix, iy, iz, ox, oy, oz);

    if (i < pts.length - 1) {
      const next = pts[i + 1];
      if (clipRoundabouts) {
        const mx = (curr.x + next.x) * 0.5 + nx * (innerOffset + stripWidth * 0.5);
        const mz = (curr.z + next.z) * 0.5 + nz * (innerOffset + stripWidth * 0.5);
        if (isInsideAnyRoundabout(mx, mz, -0.15) || isInsideAnyRoundabout(ix, iz, -0.35)) {
          continue;
        }
      }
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

function buildAlternatingCurbGeometry(
  curve: THREE.CatmullRomCurve3,
  divisions: number,
  innerOffset: number,
  curbWidth: number,
  fixedY: number,
  side: 1 | -1,
  mat: THREE.Material,
  closed = false
): { mesh: THREE.Mesh; applyTheme: (isRiso: boolean) => void } {
  const positions: number[] = [];
  const rallyColors: number[] = [];
  const risoColors: number[] = [];
  const indices: number[] = [];
  const pts = curve.getSpacedPoints(divisions);
  const rallyRed = new THREE.Color(0xe1392d);
  const risoPink = new THREE.Color(RISO_HEX.pink);
  const white = new THREE.Color(RISO_HEX.paper);
  let vertOffset = 0;

  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i];
    const b = pts[i + 1];
    const ta = computeWrappedTangent(pts, i, closed);
    const tb = computeWrappedTangent(pts, i + 1, closed);
    const nax = ta.nx * side;
    const naz = ta.nz * side;
    const nbx = tb.nx * side;
    const nbz = tb.nz * side;

    const axIn = a.x + nax * innerOffset;
    const azIn = a.z + naz * innerOffset;
    const axOut = a.x + nax * (innerOffset + curbWidth);
    const azOut = a.z + naz * (innerOffset + curbWidth);

    const bxIn = b.x + nbx * innerOffset;
    const bzIn = b.z + nbz * innerOffset;
    const bxOut = b.x + nbx * (innerOffset + curbWidth);
    const bzOut = b.z + nbz * (innerOffset + curbWidth);

    positions.push(
      axIn, fixedY, azIn,
      axOut, fixedY, azOut,
      bxIn, fixedY, bzIn,
      bxOut, fixedY, bzOut
    );

    const isAccent = Math.floor(i / 2) % 2 === 0;
    const cRally = isAccent ? rallyRed : white;
    const cRiso = isAccent ? risoPink : white;
    for (let k = 0; k < 4; k++) {
      rallyColors.push(cRally.r, cRally.g, cRally.b);
      risoColors.push(cRiso.r, cRiso.g, cRiso.b);
    }

    if (side === 1) {
      indices.push(vertOffset, vertOffset + 1, vertOffset + 2, vertOffset + 1, vertOffset + 3, vertOffset + 2);
    } else {
      indices.push(vertOffset, vertOffset + 2, vertOffset + 1, vertOffset + 1, vertOffset + 2, vertOffset + 3);
    }
    vertOffset += 4;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  const colorAttr = new THREE.Float32BufferAttribute(new Float32Array(risoColors), 3);
  geo.setAttribute('color', colorAttr);
  geo.setIndex(indices);
  geo.computeVertexNormals();
  const mesh = new THREE.Mesh(geo, mat);

  return {
    mesh,
    applyTheme: (isRiso: boolean) => {
      (colorAttr.array as Float32Array).set(isRiso ? risoColors : rallyColors);
      colorAttr.needsUpdate = true;
    },
  };
}

/**
 * Builds crisp gravel/sand runoff trap strips ("vie di fuga") outside curved sections of the Go-Kart track,
 * complete with world-scaled UVs for Risograph halftone dot gradients.
 */
function buildGokartSandRunoffGeometry(
  curve: THREE.CatmullRomCurve3,
  divisions: number,
  innerOffset: number,
  fixedY: number
): THREE.BufferGeometry {
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const pts = curve.getSpacedPoints(divisions);
  const uniqueLen = pts.length - 1;
  let vertOffset = 0;
  let arcDist = 0;

  const sampleTrapAt = (i: number): { outerSide: 1 | -1; width: number } => {
    const idx = ((i % uniqueLen) + uniqueLen) % uniqueLen;
    const prev = pts[(idx - 1 + uniqueLen) % uniqueLen];
    const curr = pts[idx];
    const next = pts[(idx + 1) % uniqueLen];
    const t1x = curr.x - prev.x;
    const t1z = curr.z - prev.z;
    const t2x = next.x - curr.x;
    const t2z = next.z - curr.z;
    const len1 = Math.hypot(t1x, t1z) || 1;
    const len2 = Math.hypot(t2x, t2z) || 1;
    const cross = (t1x / len1) * (t2z / len2) - (t1z / len1) * (t2x / len2);
    const dot = Math.max(-1, Math.min(1, (t1x / len1) * (t2x / len2) + (t1z / len1) * (t2z / len2)));
    const arc = (len1 + len2) * 0.5 || 1;
    const curv = Math.atan2(cross, dot) / arc;
    const absCurv = Math.abs(curv);
    const outerSide: 1 | -1 = curv >= 0 ? -1 : 1;
    const width = absCurv >= 0.011 ? Math.min(9.8, 3.8 + absCurv * 140) : 0;
    return { outerSide, width };
  };

  for (let i = 0; i < uniqueLen; i++) {
    const a = pts[i];
    const b = pts[i + 1];
    const segLen = Math.hypot(b.x - a.x, b.z - a.z);
    const vA = arcDist / 10;
    arcDist += segLen;
    const vB = arcDist / 10;

    const tA = sampleTrapAt(i);
    const tB = sampleTrapAt(i + 1);
    if (tA.width <= 0.2 && tB.width <= 0.2) continue;

    const side = tA.width >= tB.width ? tA.outerSide : tB.outerSide;
    const wA = tA.outerSide === side ? tA.width : 0;
    const wB = tB.outerSide === side ? tB.width : 0;
    const na = computeWrappedTangent(pts, i, true);
    const nb = computeWrappedTangent(pts, i + 1, true);
    const nax = na.nx * side;
    const naz = na.nz * side;
    const nbx = nb.nx * side;
    const nbz = nb.nz * side;

    positions.push(
      a.x + nax * innerOffset, fixedY, a.z + naz * innerOffset,
      a.x + nax * (innerOffset + wA), fixedY, a.z + naz * (innerOffset + wA),
      b.x + nbx * innerOffset, fixedY, b.z + nbz * innerOffset,
      b.x + nbx * (innerOffset + wB), fixedY, b.z + nbz * (innerOffset + wB)
    );
    uvs.push(
      0, vA,
      1, vA,
      0, vB,
      1, vB
    );

    if (side === 1) {
      indices.push(vertOffset, vertOffset + 1, vertOffset + 2, vertOffset + 1, vertOffset + 3, vertOffset + 2);
    } else {
      indices.push(vertOffset, vertOffset + 2, vertOffset + 1, vertOffset + 1, vertOffset + 2, vertOffset + 3);
    }
    vertOffset += 4;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function buildRoadDashedLineGeometry(
  curve: THREE.CatmullRomCurve3,
  divisions: number,
  width: number,
  yOffset: number,
  fixedY?: number,
  heightFn: (x: number, z: number) => number = groundHeightAt,
  clipRoundabouts = false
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
    // Never draw dashed centerlines inside or touching a roundabout outer ring!
    if (clipRoundabouts) {
      const mx = (a.x + b.x) * 0.5;
      const mz = (a.z + b.z) * 0.5;
      if (
        isInsideAnyRoundabout(a.x, a.z, 0.75) ||
        isInsideAnyRoundabout(b.x, b.z, 0.75) ||
        isInsideAnyRoundabout(mx, mz, 0.75)
      ) {
        continue;
      }
    }
    const tx = b.x - a.x;
    const tz = b.z - a.z;
    const len = Math.hypot(tx, tz) || 1;
    const nx = -tz / len;
    const nz = tx / len;

    const ay = (fixedY !== undefined ? fixedY : heightFn(a.x, a.z)) + yOffset;
    const by = (fixedY !== undefined ? fixedY : heightFn(b.x, b.z)) + yOffset;

    positions.push(
      a.x + nx * half, ay, a.z + nz * half,
      a.x - nx * half, ay, a.z - nz * half,
      b.x + nx * half, by, b.z + nz * half,
      b.x - nx * half, by, b.z - nz * half
    );
    indices.push(vertIdx, vertIdx + 2, vertIdx + 1, vertIdx + 1, vertIdx + 2, vertIdx + 3);
    vertIdx += 4;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}
