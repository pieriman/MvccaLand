import * as THREE from 'three';
import * as CANNON from 'cannon-es';
import { GameId, MvccaConfig, ThemeStyle } from '../types/config';
import {
  LUNA_PARK_POS,
  PARKING_POS,
  RISO_ZONE_POS,
  ROAD_PATHS,
  SCHOOL_HEIGHT,
  SCHOOL_POS,
  groundHeightAt,
} from './terrainMath';
import {
  RALLY_HEX,
  RISO_HEX,
  addInkEdges,
  createBannerTexture,
  createRisoColorDensityBarTexture,
  createSignTexture,
  createStripedAwningTexture,
} from './materials';

export interface GameStationMarker {
  gameId: GameId;
  x: number;
  y: number;
  z: number;
  radius: number;
  title: string;
}

export interface CrystalMarker {
  id: number;
  x: number;
  y: number;
  z: number;
  mesh: THREE.Group;
}

export interface SignMarker {
  x: number;
  z: number;
  text: string;
}

export interface PhysicsPropPair {
  mesh: THREE.Object3D;
  body: CANNON.Body;
  initialPos: CANNON.Vec3;
  initialQuat: CANNON.Quaternion;
}

export interface LandmarksBuildResult {
  group: THREE.Group;
  staticColliders: CANNON.Body[];
  stations: GameStationMarker[];
  crystals: CrystalMarker[];
  signs: SignMarker[];
  bowlingPins: PhysicsPropPair[];
  cans: PhysicsPropPair[];
  rallyPhysicsProps: PhysicsPropPair[];
  giantBall: PhysicsPropPair;
  streetLampLights: THREE.PointLight[];
  streetLampBulbs: THREE.MeshStandardMaterial[];
  ferrisWheel: THREE.Group;
  risoDrum: THREE.Mesh;
  wireframes: THREE.Object3D[];
  resetBowling: () => void;
  resetCans: () => void;
  applyTheme: (theme: ThemeStyle) => void;
}

function buildBicolorIsoWireframe(size: number): THREE.Group {
  const g = new THREE.Group();
  const makeIsoGrid = (hex: number, rotOffset: number) => {
    const boxGeo = new THREE.BoxGeometry(size, size, size, 4, 4, 4);
    const wire = new THREE.WireframeGeometry(boxGeo);
    const lines = new THREE.LineSegments(
      wire,
      new THREE.LineBasicMaterial({ color: hex, transparent: true, opacity: 0.72 })
    );
    lines.rotation.set(Math.PI / 5, Math.PI / 4 + rotOffset, 0);
    return lines;
  };
  const pinkGrid = makeIsoGrid(RISO_HEX.pink, 0);
  const blueGrid = makeIsoGrid(RISO_HEX.blue, 0.08);
  blueGrid.position.set(0.35, 0.25, -0.35);
  g.add(pinkGrid, blueGrid);
  return g;
}

function buildLetterMesh(letter: 'M' | 'V' | 'C' | 'A', colorHex: number): THREE.Group {
  const g = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({ color: colorHex, roughness: 0.42, metalness: 0.08 });
  const trimMat = new THREE.MeshStandardMaterial({ color: 0xf4efe3, roughness: 0.55 });

  const addBar = (w: number, h: number, d: number, x: number, y: number, rz = 0) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    m.position.set(x, y, 0);
    m.rotation.z = rz;
    m.castShadow = true;
    addInkEdges(m);
    g.add(m);
  };

  if (letter === 'M') {
    addBar(0.65, 3.4, 0.9, -1.05, 0);
    addBar(0.65, 3.4, 0.9, 1.05, 0);
    addBar(0.55, 1.8, 0.88, -0.5, 0.55, 0.52);
    addBar(0.55, 1.8, 0.88, 0.5, 0.55, -0.52);
  } else if (letter === 'V') {
    addBar(0.68, 3.5, 0.9, -0.58, 0, 0.28);
    addBar(0.68, 3.5, 0.9, 0.58, 0, -0.28);
    addBar(0.85, 0.55, 0.92, 0, -1.42, 0);
  } else if (letter === 'C') {
    addBar(0.68, 3.4, 0.9, -0.82, 0);
    addBar(2.1, 0.65, 0.9, 0.05, 1.38);
    addBar(2.1, 0.65, 0.9, 0.05, -1.38);
  } else if (letter === 'A') {
    addBar(0.66, 3.5, 0.9, -0.58, 0, -0.26);
    addBar(0.66, 3.5, 0.9, 0.58, 0, 0.26);
    addBar(1.65, 0.55, 0.92, 0, -0.25, 0);
    const topCap = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.5, 0.94), trimMat);
    topCap.position.set(0, 1.5, 0);
    g.add(topCap);
  }
  return g;
}

export function buildLandmarksAndProps(
  renderer: THREE.WebGLRenderer,
  config: MvccaConfig,
  isSoftwareGl: boolean
): LandmarksBuildResult {
  const group = new THREE.Group();
  const staticColliders: CANNON.Body[] = [];
  const stations: GameStationMarker[] = [];
  const crystals: CrystalMarker[] = [];
  const signs: SignMarker[] = [];
  const bowlingPins: PhysicsPropPair[] = [];
  const cans: PhysicsPropPair[] = [];
  const rallyPhysicsProps: PhysicsPropPair[] = [];
  const streetLampLights: THREE.PointLight[] = [];
  const streetLampBulbs: THREE.MeshStandardMaterial[] = [];
  const wireframes: THREE.Object3D[] = [];

  const maxAniso = renderer.capabilities.getMaxAnisotropy();
  const densityBarTex = createRisoColorDensityBarTexture(maxAniso);

  const risoExtrasGroup = new THREE.Group();
  const rallyExtrasGroup = new THREE.Group();

  // ============================================================================
  // 1. ZONA RISOGRAPH ("Alice nel Paese delle Meraviglie", West)
  // ============================================================================
  const rx = RISO_ZONE_POS.x;
  const rz = RISO_ZONE_POS.z;
  const ry = groundHeightAt(rx, rz);

  const risoGroup = new THREE.Group();
  risoGroup.position.set(rx - 6, ry, rz);

  const paperMat = new THREE.MeshStandardMaterial({ color: RISO_HEX.paper, roughness: 0.72 });
  const inkMat = new THREE.MeshStandardMaterial({ color: RISO_HEX.ink, roughness: 0.65 });
  const pinkMat = new THREE.MeshStandardMaterial({
    color: RISO_HEX.pink,
    emissive: RISO_HEX.pink,
    emissiveIntensity: 0.12,
    roughness: 0.38,
  });
  const blueMat = new THREE.MeshStandardMaterial({
    color: RISO_HEX.blue,
    emissive: RISO_HEX.blue,
    emissiveIntensity: 0.12,
    roughness: 0.38,
  });
  const yellowMat = new THREE.MeshStandardMaterial({ color: RISO_HEX.yellow, roughness: 0.45 });

  // Main printer cabinet
  const cabinet = new THREE.Mesh(new THREE.BoxGeometry(10, 11.5, 14), paperMat);
  cabinet.position.y = 5.75;
  cabinet.castShadow = !isSoftwareGl;
  addInkEdges(cabinet);
  risoGroup.add(cabinet);

  const lid = new THREE.Mesh(new THREE.BoxGeometry(9.6, 1.4, 13.4), inkMat);
  lid.position.y = 12.2;
  addInkEdges(lid);
  risoGroup.add(lid);

  const risoDrum = new THREE.Mesh(new THREE.CylinderGeometry(2.6, 2.6, 8.2, 20), pinkMat);
  risoDrum.rotation.x = Math.PI / 2;
  risoDrum.position.set(4.1, 6.2, 0);
  addInkEdges(risoDrum);
  risoGroup.add(risoDrum);

  const inTray = new THREE.Mesh(new THREE.BoxGeometry(6.5, 0.8, 5.2), blueMat);
  inTray.position.set(0, 4.8, 8.5);
  inTray.rotation.x = 0.2;
  addInkEdges(inTray);
  risoGroup.add(inTray);

  const outTray = new THREE.Mesh(new THREE.BoxGeometry(6.5, 0.8, 5.2), yellowMat);
  outTray.position.set(0, 3.6, -8.5);
  outTray.rotation.x = -0.2;
  addInkEdges(outTray);
  risoGroup.add(outTray);

  // Riso color density strip on the side of the Giant Risograph
  const risoSideBar = new THREE.Mesh(
    new THREE.PlaneGeometry(8.5, 3.2),
    new THREE.MeshStandardMaterial({ map: densityBarTex, roughness: 0.72 })
  );
  risoSideBar.rotation.y = Math.PI / 2;
  risoSideBar.position.set(5.06, 9.6, 0);
  risoExtrasGroup.add(risoSideBar);
  risoSideBar.position.set(rx - 6 + 5.06, ry + 9.6, rz);

  group.add(risoGroup);

  const risoBody = new CANNON.Body({ mass: 0, type: CANNON.Body.STATIC });
  risoBody.addShape(new CANNON.Box(new CANNON.Vec3(5, 6, 7)));
  risoBody.position.set(rx - 6, ry + 6, rz);
  staticColliders.push(risoBody);

  // Secret Terminal behind the Giant Risograph
  const termX = rx - 14.5;
  const termZ = rz;
  const termY = groundHeightAt(termX, termZ);
  const terminal = new THREE.Mesh(new THREE.BoxGeometry(2.2, 3.2, 2.2), inkMat);
  terminal.position.set(termX, termY + 1.6, termZ);
  addInkEdges(terminal);
  group.add(terminal);

  const termScreen = new THREE.Mesh(
    new THREE.BoxGeometry(0.15, 1.5, 1.6),
    new THREE.MeshBasicMaterial({ color: RISO_HEX.blue })
  );
  termScreen.position.set(termX - 1.15, termY + 2.0, termZ);
  group.add(termScreen);

  stations.push({
    gameId: 'enigma',
    x: termX - 3.5,
    y: termY,
    z: termZ,
    radius: 7.5,
    title: 'Terminale Segreto Enigma A',
  });

  // Yellow Physical Jump Ramp near Risograph Plaza
  const rampX = rx + 12;
  const rampZ = rz + 12;
  const rampY = groundHeightAt(rampX, rampZ);
  const rampLen = 9.0;
  const rampW = 6.0;
  const rampH = 2.8;
  const rampAngle = Math.atan2(rampH, rampLen);
  const rampHyp = Math.hypot(rampLen, rampH);

  const rampMesh = new THREE.Mesh(new THREE.BoxGeometry(rampW, 0.4, rampHyp), yellowMat);
  rampMesh.position.set(rampX, rampY + rampH * 0.42, rampZ);
  rampMesh.rotation.x = -rampAngle;
  addInkEdges(rampMesh);
  group.add(rampMesh);

  const rampBody = new CANNON.Body({ mass: 0, type: CANNON.Body.STATIC });
  rampBody.addShape(new CANNON.Box(new CANNON.Vec3(rampW / 2, 0.25, rampHyp / 2)));
  rampBody.position.set(rampX, rampY + rampH * 0.42, rampZ);
  rampBody.quaternion.setFromEuler(-rampAngle, 0, 0);
  staticColliders.push(rampBody);

  // Giant Pushable Ball
  const ballX = rx + 10;
  const ballZ = rz - 10;
  const ballY = groundHeightAt(ballX, ballZ) + 2.3;
  const giantBallMat = new THREE.MeshStandardMaterial({ color: RISO_HEX.pink, roughness: 0.4 });
  const ballMesh = new THREE.Mesh(new THREE.SphereGeometry(2.2, 20, 16), giantBallMat);
  ballMesh.position.set(ballX, ballY, ballZ);
  addInkEdges(ballMesh, 22);
  group.add(ballMesh);

  const ballBody = new CANNON.Body({
    mass: 18,
    shape: new CANNON.Sphere(2.2),
    position: new CANNON.Vec3(ballX, ballY, ballZ),
    linearDamping: 0.25,
    angularDamping: 0.3,
  });
  const giantBall: PhysicsPropPair = {
    mesh: ballMesh,
    body: ballBody,
    initialPos: new CANNON.Vec3(ballX, ballY, ballZ),
    initialQuat: new CANNON.Quaternion(),
  };

  // ============================================================================
  // 2. LUNA PARK VINTAGE (South-East)
  // ============================================================================
  const lx = LUNA_PARK_POS.x;
  const lz = LUNA_PARK_POS.z;
  const ly = groundHeightAt(lx, lz);

  const plazaMat = new THREE.MeshStandardMaterial({ color: RISO_HEX.sand, roughness: 0.88 });
  const plaza = new THREE.Mesh(new THREE.CylinderGeometry(28, 28.5, 0.3, 32), plazaMat);
  plaza.position.set(lx, ly + 0.08, lz);
  plaza.receiveShadow = !isSoftwareGl;
  group.add(plaza);

  // Animated Ferris Wheel (Ruota Panoramica)
  const ferrisRimMat = new THREE.MeshStandardMaterial({
    color: RISO_HEX.pink,
    roughness: 0.38,
    metalness: 0.22,
  });
  const ferrisLegMat = new THREE.MeshStandardMaterial({
    color: RISO_HEX.ink,
    roughness: 0.55,
    metalness: 0.25,
  });

  const ferrisBase = new THREE.Group();
  ferrisBase.position.set(lx + 15, ly, lz - 12);
  for (const sx of [-2.4, 2.4]) {
    const leg1 = new THREE.Mesh(new THREE.BoxGeometry(0.55, 15, 0.55), ferrisLegMat);
    leg1.position.set(sx, 7.2, 2.6);
    leg1.rotation.x = 0.22;
    addInkEdges(leg1);
    ferrisBase.add(leg1);

    const leg2 = new THREE.Mesh(new THREE.BoxGeometry(0.55, 15, 0.55), ferrisLegMat);
    leg2.position.set(sx, 7.2, -2.6);
    leg2.rotation.x = -0.22;
    addInkEdges(leg2);
    ferrisBase.add(leg2);
  }
  const ferrisWheel = new THREE.Group();
  ferrisWheel.position.set(0, 14.0, 0);
  const rim = new THREE.Mesh(new THREE.TorusGeometry(9.5, 0.32, 8, 24), ferrisRimMat);
  rim.rotation.y = Math.PI / 2;
  ferrisWheel.add(rim);

  const gondolaColorsRiso = [RISO_HEX.pink, RISO_HEX.blue, RISO_HEX.yellow, RISO_HEX.terracotta];
  const gondolaColorsRally = [0xd94e3b, 0x3f7cac, 0xe8b239, 0x5c904d];
  const podMats: { mat: THREE.MeshStandardMaterial; risoHex: number; rallyHex: number }[] = [];

  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const spoke = new THREE.Mesh(new THREE.BoxGeometry(0.22, 19.0, 0.22), ferrisLegMat);
    spoke.rotation.x = a;
    if (i < 4) ferrisWheel.add(spoke);

    const risoHex = gondolaColorsRiso[i % gondolaColorsRiso.length];
    const rallyHex = gondolaColorsRally[i % gondolaColorsRally.length];
    const podMat = new THREE.MeshStandardMaterial({ color: risoHex, roughness: 0.45 });
    podMats.push({ mat: podMat, risoHex, rallyHex });

    const pod = new THREE.Mesh(new THREE.BoxGeometry(1.7, 1.5, 1.5), podMat);
    pod.position.set(0, Math.sin(a) * 9.5, Math.cos(a) * 9.5);
    addInkEdges(pod);
    ferrisWheel.add(pod);
  }
  ferrisBase.add(ferrisWheel);
  group.add(ferrisBase);

  // Striped Kiosks for Modal Minigames
  const kioskSpecs: {
    gameId: GameId;
    title: string;
    subtitle: string;
    dx: number;
    dz: number;
    colorA: string;
    colorB: string;
    rotY: number;
  }[] = [
    {
      gameId: 'ghigliottina',
      title: 'GHIGLIOTTINA',
      subtitle: 'QUIZ MVCCA',
      dx: -18,
      dz: -10,
      colorA: '#FF48B0',
      colorB: '#FAF7F0',
      rotY: 0.4,
    },
    {
      gameId: 'ruota',
      title: 'RUOTA BRIEF',
      subtitle: 'GIRA & INDOVINA',
      dx: -19,
      dz: 8,
      colorA: '#0078BF',
      colorB: '#FAF7F0',
      rotY: 1.1,
    },
    {
      gameId: 'chianine',
      title: 'CHIANINE',
      subtitle: 'CORSA LUNA PARK',
      dx: -4,
      dz: 20,
      colorA: '#FFB511',
      colorB: '#181818',
      rotY: Math.PI,
    },
    {
      gameId: 'slot',
      title: 'SLOT CREATIVA',
      subtitle: 'PREMI IRONICI',
      dx: 13,
      dz: 17,
      colorA: '#E85D4A',
      colorB: '#FAF7F0',
      rotY: -2.4,
    },
  ];

  const kioskDensityMat = new THREE.MeshStandardMaterial({ map: densityBarTex, roughness: 0.72 });

  for (const ks of kioskSpecs) {
    const kx = lx + ks.dx;
    const kz = lz + ks.dz;
    const ky = groundHeightAt(kx, kz);
    const kiosk = buildStripedKiosk(
      ks.title,
      ks.subtitle,
      ks.colorA,
      ks.colorB,
      maxAniso,
      kioskDensityMat,
      risoExtrasGroup
    );
    kiosk.position.set(kx, ky, kz);
    kiosk.rotation.y = ks.rotY;
    group.add(kiosk);

    const kBody = new CANNON.Body({ mass: 0, type: CANNON.Body.STATIC });
    kBody.addShape(new CANNON.Box(new CANNON.Vec3(2.4, 2.2, 2.0)));
    kBody.position.set(kx, ky + 2.2, kz);
    staticColliders.push(kBody);

    stations.push({
      gameId: ks.gameId,
      x: kx,
      y: ky,
      z: kz,
      radius: 7.5,
      title: ks.title,
    });
  }

  // ============================================================================
  // 3. PHYSICAL GAME 1: BOWLING TIPOGRAFICO (10 real cannon-es pins)
  // ============================================================================
  const bowlX = lx - 4;
  const bowlZ = lz - 18;
  const bowlY = groundHeightAt(bowlX, bowlZ);
  const laneMesh = new THREE.Mesh(
    new THREE.BoxGeometry(5.2, 0.25, 16),
    new THREE.MeshStandardMaterial({ color: 0xefe9db, roughness: 0.7 })
  );
  laneMesh.position.set(bowlX, bowlY + 0.12, bowlZ);
  addInkEdges(laneMesh);
  group.add(laneMesh);

  const pinGeo = new THREE.CylinderGeometry(0.18, 0.28, 1.35, 10);
  const pinMat = new THREE.MeshStandardMaterial({ color: 0xf4efe3, roughness: 0.45 });
  const pinStripeMat = new THREE.MeshBasicMaterial({ color: RISO_HEX.pink });
  const pinRowOffsets = [
    [0, 0],
    [-0.48, -0.8],
    [0.48, -0.8],
    [-0.96, -1.6],
    [0, -1.6],
    [0.96, -1.6],
    [-1.44, -2.4],
    [-0.48, -2.4],
    [0.48, -2.4],
    [1.44, -2.4],
  ];

  const resetBowling = () => {
    bowlingPins.forEach((p) => {
      p.body.position.copy(p.initialPos);
      p.body.quaternion.copy(p.initialQuat);
      p.body.velocity.setZero();
      p.body.angularVelocity.setZero();
      p.body.wakeUp();
    });
  };

  pinRowOffsets.forEach(([ox, oz]) => {
    const px = bowlX + ox;
    const pz = bowlZ - 3.0 + oz;
    const py = bowlY + 0.25 + 0.68;
    const mesh = new THREE.Mesh(pinGeo, pinMat);
    const band = new THREE.Mesh(new THREE.CylinderGeometry(0.21, 0.22, 0.18, 10), pinStripeMat);
    band.position.y = 0.25;
    mesh.add(band);
    addInkEdges(mesh, 25);
    mesh.position.set(px, py, pz);
    group.add(mesh);

    const body = new CANNON.Body({
      mass: 1.5,
      shape: new CANNON.Cylinder(0.22, 0.28, 1.35, 8),
      position: new CANNON.Vec3(px, py, pz),
      linearDamping: 0.2,
      angularDamping: 0.25,
    });
    bowlingPins.push({
      mesh,
      body,
      initialPos: new CANNON.Vec3(px, py, pz),
      initialQuat: new CANNON.Quaternion(),
    });
  });

  stations.push({
    gameId: 'bowling',
    x: bowlX,
    y: bowlY,
    z: bowlZ + 7.5,
    radius: 10.5,
    title: 'Bowling Tipografico',
  });

  // ============================================================================
  // 4. PHYSICAL GAME 2: TIRO AI BARATTOLI RISOGRAPH (6 cans pyramid)
  // ============================================================================
  const canBoothX = lx + 16;
  const canBoothZ = lz + 4;
  const canBoothY = groundHeightAt(canBoothX, canBoothZ);

  const tableMesh = new THREE.Mesh(
    new THREE.BoxGeometry(5.6, 1.4, 2.2),
    new THREE.MeshStandardMaterial({ color: RISO_HEX.blue, roughness: 0.65 })
  );
  tableMesh.position.set(canBoothX, canBoothY + 0.7, canBoothZ);
  addInkEdges(tableMesh);
  group.add(tableMesh);

  const tableBody = new CANNON.Body({ mass: 0, type: CANNON.Body.STATIC });
  tableBody.addShape(new CANNON.Box(new CANNON.Vec3(2.8, 0.7, 1.1)));
  tableBody.position.set(canBoothX, canBoothY + 0.7, canBoothZ);
  staticColliders.push(tableBody);

  const canGeo = new THREE.CylinderGeometry(0.32, 0.32, 0.85, 12);
  const canColors = [RISO_HEX.pink, RISO_HEX.yellow, RISO_HEX.terracotta];
  const pyramidOffsets: [number, number][] = [
    [-0.8, 0],
    [0, 0],
    [0.8, 0],
    [-0.4, 0.88],
    [0.4, 0.88],
    [0, 1.76],
  ];

  const resetCans = () => {
    cans.forEach((c) => {
      c.body.position.copy(c.initialPos);
      c.body.quaternion.copy(c.initialQuat);
      c.body.velocity.setZero();
      c.body.angularVelocity.setZero();
      c.body.wakeUp();
    });
  };

  pyramidOffsets.forEach(([ox, oy], idx) => {
    const cx = canBoothX + ox;
    const cy = canBoothY + 1.4 + 0.44 + oy;
    const cz = canBoothZ;
    const mesh = new THREE.Mesh(
      canGeo,
      new THREE.MeshStandardMaterial({ color: canColors[idx % canColors.length], roughness: 0.38 })
    );
    mesh.position.set(cx, cy, cz);
    addInkEdges(mesh, 25);
    group.add(mesh);

    const body = new CANNON.Body({
      mass: 0.9,
      shape: new CANNON.Cylinder(0.32, 0.32, 0.85, 8),
      position: new CANNON.Vec3(cx, cy, cz),
      linearDamping: 0.15,
      angularDamping: 0.2,
    });
    cans.push({
      mesh,
      body,
      initialPos: new CANNON.Vec3(cx, cy, cz),
      initialQuat: new CANNON.Quaternion(),
    });
  });

  stations.push({
    gameId: 'cans',
    x: canBoothX - 5.5,
    y: canBoothY,
    z: canBoothZ,
    radius: 9.5,
    title: 'Tiro ai Barattoli Risograph',
  });

  // ============================================================================
  // 5. 3 BLUE CRYSTALS (Enigma della Lettera A)
  // ============================================================================
  const crystalPositions: [number, number][] = [
    [54, -18],
    [-76, 78],
    [24, -66],
  ];

  crystalPositions.forEach(([cx, cz], idx) => {
    const cy = groundHeightAt(cx, cz) + 1.5;
    const cg = new THREE.Group();
    cg.position.set(cx, cy, cz);

    const crystalMesh = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.95, 0),
      new THREE.MeshStandardMaterial({
        color: RISO_HEX.blue,
        emissive: RISO_HEX.blue,
        emissiveIntensity: 0.45,
        roughness: 0.18,
        metalness: 0.25,
      })
    );
    addInkEdges(crystalMesh);
    cg.add(crystalMesh);
    group.add(cg);

    crystals.push({ id: idx + 1, x: cx, y: cy, z: cz, mesh: cg });
  });

  // ============================================================================
  // 6. IRONIC ROAD SIGNS & STREET LAMPS
  // ============================================================================
  const signSpots: [number, number, number][] = [
    [12, 86, -0.3],
    [45, -34, 0.8],
    [-64, 18, 1.4],
    [66, 52, -0.6],
    [-26, -34, 0.2],
  ];

  signSpots.forEach(([sx, sz, rot], idx) => {
    const text = config.signs[idx % config.signs.length];
    const sy = groundHeightAt(sx, sz);
    const signGroup = new THREE.Group();
    signGroup.position.set(sx, sy, sz);
    signGroup.rotation.y = rot;

    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.12, 2.32, 8), inkMat);
    post.position.y = 1.16;
    signGroup.add(post);

    const signTex = createSignTexture(text, idx % 2 === 0 ? '#FF48B0' : '#0078BF');
    const board = new THREE.Mesh(
      new THREE.BoxGeometry(3.2, 1.25, 0.16),
      new THREE.MeshStandardMaterial({ map: signTex, roughness: 0.68 })
    );
    board.position.y = 2.95;
    addInkEdges(board);
    signGroup.add(board);
    group.add(signGroup);
    signs.push({ x: sx, z: sz, text });
  });

  const lampCoords: [number, number][] = [
    [12, 88],
    [82, 58],
    [86, 14],
    [48, -32],
    [-22, -58],
    [-86, 8],
  ];

  lampCoords.forEach(([lxPos, lzPos], idx) => {
    const lyPos = groundHeightAt(lxPos, lzPos);
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.14, 5.2, 8), inkMat);
    pole.position.set(lxPos, lyPos + 2.6, lzPos);
    group.add(pole);

    const bulbMat = new THREE.MeshStandardMaterial({
      color: 0xffe49c,
      emissive: 0xffd066,
      emissiveIntensity: 0.05,
    });
    streetLampBulbs.push(bulbMat);

    const lantern = new THREE.Mesh(new THREE.BoxGeometry(0.65, 0.55, 0.65), bulbMat);
    lantern.position.set(lxPos, lyPos + 5.2, lzPos);
    addInkEdges(lantern);
    group.add(lantern);

    if (idx < 4) {
      const pt = new THREE.PointLight(0xffd07a, 0, 28, 1.5);
      pt.position.set(lxPos, lyPos + 4.9, lzPos);
      group.add(pt);
      streetLampLights.push(pt);
    }
  });

  // ============================================================================
  // 7. RISOGRAPH SUSPENDED BICOLOR ISOMETRIC WIREFRAMES (RISO ONLY)
  // ============================================================================
  const wireAnchors: [number, number, number, number][] = [
    [SCHOOL_POS.x + 8, SCHOOL_HEIGHT + 21, SCHOOL_POS.z, 8.5],
    [rx - 6, ry + 20, rz, 7.2],
    [lx + 4, ly + 24, lz, 7.6],
  ];
  for (const [wx, wy, wz, sz] of wireAnchors) {
    const wf = buildBicolorIsoWireframe(sz);
    wf.position.set(wx, wy, wz);
    risoExtrasGroup.add(wf);
    wireframes.push(wf);
  }
  group.add(risoExtrasGroup);

  // ============================================================================
  // 8. BRUNO SIMON PLAYFUL PHYSICS PROPS & BUNTING (RALLY MODE)
  // ============================================================================
  // 8a. Giant 3D Physics Letters "M V C C A" along the South Meadow (easy to see & knock down!)
  const letters: ('M' | 'V' | 'C' | 'A')[] = ['M', 'V', 'C', 'C', 'A'];
  const letterPalette = [0xe85d4a, 0x3b8bc4, 0xf2b531, 0x4db870, 0xeb568a];
  letters.forEach((ch, idx) => {
    const mx = -14 + idx * 4.4;
    const mz = 76;
    const my = groundHeightAt(mx, mz) + 1.85;
    const lMesh = buildLetterMesh(ch, letterPalette[idx]);
    lMesh.position.set(mx, my, mz);
    rallyExtrasGroup.add(lMesh);

    const lBody = new CANNON.Body({
      mass: 6.5,
      shape: new CANNON.Box(new CANNON.Vec3(1.15, 1.75, 0.45)),
      position: new CANNON.Vec3(mx, my, mz),
      linearDamping: 0.15,
      angularDamping: 0.25,
    });
    rallyPhysicsProps.push({
      mesh: lMesh,
      body: lBody,
      initialPos: new CANNON.Vec3(mx, my, mz),
      initialQuat: new CANNON.Quaternion(),
    });
  });

  // 8b. 12 Orange Traffic Cones along road edges & parking entrance
  const coneGeo = new THREE.ConeGeometry(0.42, 1.15, 12);
  const coneBaseGeo = new THREE.BoxGeometry(0.95, 0.14, 0.95);
  const coneMat = new THREE.MeshStandardMaterial({ color: 0xf46024, roughness: 0.48 });
  const coneStripeMat = new THREE.MeshStandardMaterial({ color: 0xf7f5ef, roughness: 0.4 });
  const coneSpots: [number, number][] = [
    [-12, 91.5],
    [-6, 91.5],
    [16, 91.5],
    [22, 91.5],
    [-14, 72],
    [-14, 67],
    [PARKING_POS.x + 10, PARKING_POS.z + 9],
    [PARKING_POS.x + 10, PARKING_POS.z + 4],
    [PARKING_POS.x + 10, PARKING_POS.z - 2],
    [35, 84],
    [40, 82],
    [54, 72],
  ];
  for (const [cx, cz] of coneSpots) {
    const cy = groundHeightAt(cx, cz) + 0.62;
    const cg = new THREE.Group();
    const cone = new THREE.Mesh(coneGeo, coneMat);
    cone.castShadow = !isSoftwareGl;
    const band = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.31, 0.24, 12), coneStripeMat);
    band.position.y = 0.08;
    const base = new THREE.Mesh(coneBaseGeo, coneMat);
    base.position.y = -0.5;
    cg.add(cone, band, base);
    cg.position.set(cx, cy, cz);
    rallyExtrasGroup.add(cg);

    const cBody = new CANNON.Body({
      mass: 1.4,
      shape: new CANNON.Cylinder(0.22, 0.42, 1.15, 8),
      position: new CANNON.Vec3(cx, cy, cz),
      linearDamping: 0.2,
      angularDamping: 0.25,
    });
    rallyPhysicsProps.push({
      mesh: cg,
      body: cBody,
      initialPos: new CANNON.Vec3(cx, cy, cz),
      initialQuat: new CANNON.Quaternion(),
    });
  }

  // 8c. Stack of 6 Physical Rally Crates near the South Roundabout (x = 24, z = 78)
  const crateGeo = new THREE.BoxGeometry(1.15, 1.15, 1.15);
  const crateMat = new THREE.MeshStandardMaterial({ color: 0xd69e5c, roughness: 0.78 });
  const crateStripeMat = new THREE.MeshStandardMaterial({ color: 0x3b8bc4, roughness: 0.55 });
  const crateLayout: [number, number][] = [
    [-1.25, 0],
    [0, 0],
    [1.25, 0],
    [-0.62, 1.18],
    [0.62, 1.18],
    [0, 2.36],
  ];
  crateLayout.forEach(([ox, oy], idx) => {
    const bx = 25 + ox;
    const bz = 78;
    const by = groundHeightAt(bx, bz) + 0.6 + oy;
    const mesh = new THREE.Mesh(crateGeo, idx % 2 === 0 ? crateMat : crateStripeMat);
    mesh.castShadow = !isSoftwareGl;
    mesh.position.set(bx, by, bz);
    rallyExtrasGroup.add(mesh);

    const bBody = new CANNON.Body({
      mass: 2.2,
      shape: new CANNON.Box(new CANNON.Vec3(0.57, 0.57, 0.57)),
      position: new CANNON.Vec3(bx, by, bz),
      linearDamping: 0.18,
      angularDamping: 0.25,
    });
    rallyPhysicsProps.push({
      mesh,
      body: bBody,
      initialPos: new CANNON.Vec3(bx, by, bz),
      initialQuat: new CANNON.Quaternion(),
    });
  });

  // 8d. 2 Low Brick Walls that crumble cleanly when rammed!
  const brickGeo = new THREE.BoxGeometry(1.15, 0.62, 0.68);
  const brickMats = [
    new THREE.MeshStandardMaterial({ color: 0xc95f44, roughness: 0.85 }),
    new THREE.MeshStandardMaterial({ color: 0xb64c36, roughness: 0.88 }),
    new THREE.MeshStandardMaterial({ color: 0xda7455, roughness: 0.82 }),
  ];
  const wallLocations: [number, number][] = [
    [-36, 78],
    [12, 68],
  ];
  wallLocations.forEach(([wx, wz]) => {
    for (let row = 0; row < 3; row++) {
      const cols = row === 2 ? 3 : 4;
      for (let col = 0; col < cols; col++) {
        const bx = wx + (col - (cols - 1) / 2) * 1.2 + (row % 2) * 0.25;
        const bz = wz;
        const by = groundHeightAt(bx, bz) + 0.34 + row * 0.64;
        const m = new THREE.Mesh(brickGeo, brickMats[(row + col) % brickMats.length]);
        m.castShadow = !isSoftwareGl;
        m.position.set(bx, by, bz);
        rallyExtrasGroup.add(m);

        const body = new CANNON.Body({
          mass: 1.8,
          shape: new CANNON.Box(new CANNON.Vec3(0.57, 0.31, 0.34)),
          position: new CANNON.Vec3(bx, by, bz),
          linearDamping: 0.16,
          angularDamping: 0.22,
        });
        rallyPhysicsProps.push({
          mesh: m,
          body,
          initialPos: new CANNON.Vec3(bx, by, bz),
          initialQuat: new CANNON.Quaternion(),
        });
      }
    }
  });

  // 8e. Colorful Rally Bunting / Flags around Luna Park & up Via delle Fontanelle
  const buntingRuns: [[number, number], [number, number]][] = [
    [[lx - 20, lz - 18], [lx + 20, lz - 18]],
    [[lx - 22, lz + 16], [lx + 18, lz + 16]],
    [[-16, 44], [6, 22]],
    [[-26, 2], [-4, -18]],
  ];
  const flagPalette = [0xe85d4a, 0xf2b531, 0x3b8bc4, 0x56a868, 0xff5a9d];
  const poleMat = new THREE.MeshStandardMaterial({ color: 0x735238, roughness: 0.85 });

  buntingRuns.forEach(([a, b]) => {
    const ay = groundHeightAt(a[0], a[1]);
    const by = groundHeightAt(b[0], b[1]);
    for (const [px, py, pz] of [
      [a[0], ay, a[1]],
      [b[0], by, b[1]],
    ]) {
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.14, 5.2, 8), poleMat);
      pole.position.set(px, py + 2.6, pz);
      rallyExtrasGroup.add(pole);
    }

    const flags = 9;
    for (let i = 1; i < flags; i++) {
      const t = i / flags;
      const fx = THREE.MathUtils.lerp(a[0], b[0], t);
      const fz = THREE.MathUtils.lerp(a[1], b[1], t);
      const sag = Math.sin(t * Math.PI) * 0.9;
      const fy = THREE.MathUtils.lerp(ay + 4.8, by + 4.8, t) - sag;
      const tri = new THREE.Mesh(
        new THREE.ConeGeometry(0.45, 0.85, 3),
        new THREE.MeshStandardMaterial({ color: flagPalette[i % flagPalette.length], roughness: 0.55 })
      );
      tri.rotation.x = Math.PI;
      tri.position.set(fx, fy, fz);
      rallyExtrasGroup.add(tri);
    }
  });

  group.add(rallyExtrasGroup);

  const applyTheme = (theme: ThemeStyle) => {
    const isRiso = theme === 'riso';
    risoExtrasGroup.visible = isRiso;
    rallyExtrasGroup.visible = !isRiso;

    // Restyle Ferris Wheel, Giant Ball, and Plaza cleanly between RISO & RALLY
    pinkMat.emissiveIntensity = isRiso ? 0.12 : 0.0;
    blueMat.emissiveIntensity = isRiso ? 0.12 : 0.0;

    if (isRiso) {
      ferrisRimMat.color.setHex(RISO_HEX.pink);
      ferrisLegMat.color.setHex(RISO_HEX.ink);
      plazaMat.color.setHex(RISO_HEX.sand);
      giantBallMat.color.setHex(RISO_HEX.pink);
    } else {
      ferrisRimMat.color.setHex(0xd99b38);
      ferrisLegMat.color.setHex(0x47494e);
      plazaMat.color.setHex(0xc9b489);
      giantBallMat.color.setHex(0xe85d4a);
    }

    podMats.forEach((p) => {
      p.mat.color.setHex(isRiso ? p.risoHex : p.rallyHex);
    });
    group.traverse((obj) => {
      if (obj.userData?.isRisoOnly) {
        obj.visible = isRiso;
      }
    });
  };

  void ROAD_PATHS;

  return {
    group,
    staticColliders,
    stations,
    crystals,
    signs,
    bowlingPins,
    cans,
    rallyPhysicsProps,
    giantBall,
    streetLampLights,
    streetLampBulbs,
    ferrisWheel,
    risoDrum,
    wireframes,
    resetBowling,
    resetCans,
    applyTheme,
  };
}

function buildStripedKiosk(
  title: string,
  subtitle: string,
  colorA: string,
  colorB: string,
  maxAnisotropy: number,
  densityMat: THREE.MeshStandardMaterial,
  risoExtrasGroup: THREE.Group
): THREE.Group {
  const g = new THREE.Group();
  const awningTex = createStripedAwningTexture(colorA, colorB, maxAnisotropy);
  const bannerTex = createBannerTexture(title, subtitle, colorA);

  const base = new THREE.Mesh(
    new THREE.BoxGeometry(4.4, 2.2, 3.6),
    new THREE.MeshStandardMaterial({ color: 0xf4efe3, roughness: 0.78 })
  );
  base.position.y = 1.1;
  addInkEdges(base);
  g.add(base);

  // Riso color density scale chart panel mounted on side of kiosk (hidden in Rally!)
  const sideChart = new THREE.Mesh(new THREE.PlaneGeometry(3.0, 1.3), densityMat);
  sideChart.rotation.y = Math.PI / 2;
  sideChart.position.set(2.24, 1.15, 0);
  base.add(sideChart);
  // Tag it cleanly via parent ref or toggle manually: instead let's attach a tiny marker or hook
  sideChart.userData.isRisoOnly = true;
  void risoExtrasGroup;

  const counter = new THREE.Mesh(
    new THREE.BoxGeometry(4.7, 0.25, 3.9),
    new THREE.MeshStandardMaterial({ color: RISO_HEX.ink, roughness: 0.65 })
  );
  counter.position.y = 2.25;
  g.add(counter);

  for (const [px, pz] of [
    [-2.0, -1.6],
    [2.0, -1.6],
    [-2.0, 1.6],
    [2.0, 1.6],
  ]) {
    const post = new THREE.Mesh(
      new THREE.BoxGeometry(0.22, 2.0, 0.22),
      new THREE.MeshStandardMaterial({ color: RISO_HEX.ink })
    );
    post.position.set(px, 3.2, pz);
    g.add(post);
  }

  const roof = new THREE.Mesh(
    new THREE.ConeGeometry(3.4, 1.8, 4),
    new THREE.MeshStandardMaterial({ map: awningTex, roughness: 0.68 })
  );
  roof.rotation.y = Math.PI / 4;
  roof.position.y = 4.9;
  addInkEdges(roof);
  g.add(roof);

  const sign = new THREE.Mesh(
    new THREE.BoxGeometry(3.8, 1.15, 0.18),
    new THREE.MeshStandardMaterial({ map: bannerTex, roughness: 0.55 })
  );
  sign.position.set(0, 3.55, 1.78);
  addInkEdges(sign);
  g.add(sign);

  return g;
}

void RALLY_HEX;
