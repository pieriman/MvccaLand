import * as THREE from 'three';
import * as CANNON from 'cannon-es';
import { GameId, MvccaConfig } from '../types/config';
import { LUNA_PARK_POS, RISO_ZONE_POS, ROAD_PATHS, groundHeightAt } from './terrainMath';
import {
  RISO_HEX,
  addInkEdges,
  createBannerTexture,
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
  mesh: THREE.Mesh;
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
  giantBall: PhysicsPropPair;
  streetLampLights: THREE.PointLight[];
  streetLampBulbs: THREE.MeshStandardMaterial[];
  ferrisWheel: THREE.Group;
  risoDrum: THREE.Mesh;
  resetBowling: () => void;
  resetCans: () => void;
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
  const streetLampLights: THREE.PointLight[] = [];
  const streetLampBulbs: THREE.MeshStandardMaterial[] = [];

  const maxAniso = renderer.capabilities.getMaxAnisotropy();

  // ============================================================================
  // 1. ZONA RISOGRAPH ("Alice nel Paese delle Meraviglie", West)
  // ============================================================================
  const rx = RISO_ZONE_POS.x;
  const rz = RISO_ZONE_POS.z;
  const ry = groundHeightAt(rx, rz);

  // Giant Building-Sized Risograph Duplicator
  const risoGroup = new THREE.Group();
  risoGroup.position.set(rx - 6, ry, rz);

  const paperMat = new THREE.MeshStandardMaterial({ color: RISO_HEX.paper, roughness: 0.7 });
  const inkMat = new THREE.MeshStandardMaterial({ color: RISO_HEX.ink, roughness: 0.65 });
  const pinkMat = new THREE.MeshStandardMaterial({
    color: RISO_HEX.pink,
    emissive: RISO_HEX.pink,
    emissiveIntensity: 0.15,
    roughness: 0.35,
  });
  const blueMat = new THREE.MeshStandardMaterial({
    color: RISO_HEX.blue,
    emissive: RISO_HEX.blue,
    emissiveIntensity: 0.15,
    roughness: 0.35,
  });
  const yellowMat = new THREE.MeshStandardMaterial({ color: RISO_HEX.yellow, roughness: 0.45 });

  // Main printer cabinet
  const cabinet = new THREE.Mesh(new THREE.BoxGeometry(10, 11.5, 14), paperMat);
  cabinet.position.y = 5.75;
  cabinet.castShadow = !isSoftwareGl;
  addInkEdges(cabinet);
  risoGroup.add(cabinet);

  // Top scanner lid
  const lid = new THREE.Mesh(new THREE.BoxGeometry(9.6, 1.4, 13.4), inkMat);
  lid.position.y = 12.2;
  addInkEdges(lid);
  risoGroup.add(lid);

  // Giant Spinning Neon Pink Risograph Drum visible on the front side
  const risoDrum = new THREE.Mesh(new THREE.CylinderGeometry(2.6, 2.6, 8.2, 20), pinkMat);
  risoDrum.rotation.x = Math.PI / 2;
  risoDrum.position.set(4.1, 6.2, 0);
  addInkEdges(risoDrum);
  risoGroup.add(risoDrum);

  // Paper Input & Output Trays (stepped like giant balconies)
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

  group.add(risoGroup);

  const risoBody = new CANNON.Body({ mass: 0, type: CANNON.Body.STATIC });
  risoBody.addShape(new CANNON.Box(new CANNON.Vec3(5, 6, 7)));
  risoBody.position.set(rx - 6, ry + 6, rz);
  staticColliders.push(risoBody);

  // Secret Terminal behind the Giant Risograph (Enigma della Lettera A!)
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

  // Giant Pushable Risograph Ball (cannon-es sphere)
  const ballX = rx + 10;
  const ballZ = rz - 10;
  const ballY = groundHeightAt(ballX, ballZ) + 2.3;
  const ballMesh = new THREE.Mesh(
    new THREE.SphereGeometry(2.2, 20, 16),
    new THREE.MeshStandardMaterial({ color: RISO_HEX.pink, roughness: 0.4 })
  );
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

  // Luna Park Plaza Pad
  const plaza = new THREE.Mesh(
    new THREE.CylinderGeometry(28, 28.5, 0.3, 32),
    new THREE.MeshStandardMaterial({ color: RISO_HEX.sand, roughness: 0.85 })
  );
  plaza.position.set(lx, ly + 0.08, lz);
  plaza.receiveShadow = !isSoftwareGl;
  group.add(plaza);

  // Animated Ferris Wheel (Ruota Panoramica)
  const ferrisBase = new THREE.Group();
  ferrisBase.position.set(lx + 15, ly, lz - 12);
  for (const sx of [-2.4, 2.4]) {
    const leg1 = new THREE.Mesh(new THREE.BoxGeometry(0.55, 15, 0.55), inkMat);
    leg1.position.set(sx, 7.2, 2.6);
    leg1.rotation.x = 0.22;
    addInkEdges(leg1);
    ferrisBase.add(leg1);

    const leg2 = new THREE.Mesh(new THREE.BoxGeometry(0.55, 15, 0.55), inkMat);
    leg2.position.set(sx, 7.2, -2.6);
    leg2.rotation.x = -0.22;
    addInkEdges(leg2);
    ferrisBase.add(leg2);
  }
  const ferrisWheel = new THREE.Group();
  ferrisWheel.position.set(0, 14.0, 0);
  const rim = new THREE.Mesh(new THREE.TorusGeometry(9.5, 0.32, 8, 24), pinkMat);
  rim.rotation.y = Math.PI / 2;
  ferrisWheel.add(rim);

  const gondolaColors = [RISO_HEX.pink, RISO_HEX.blue, RISO_HEX.yellow, RISO_HEX.terracotta];
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const spoke = new THREE.Mesh(new THREE.BoxGeometry(0.22, 19.0, 0.22), inkMat);
    spoke.rotation.x = a;
    if (i < 4) ferrisWheel.add(spoke);

    const pod = new THREE.Mesh(
      new THREE.BoxGeometry(1.7, 1.5, 1.5),
      new THREE.MeshStandardMaterial({ color: gondolaColors[i % gondolaColors.length], roughness: 0.45 })
    );
    pod.position.set(0, Math.sin(a) * 9.5, Math.cos(a) * 9.5);
    addInkEdges(pod);
    ferrisWheel.add(pod);
  }
  ferrisBase.add(ferrisWheel);
  group.add(ferrisBase);

  // Striped Kiosks for Modal Minigames (Ghigliottina, Ruota, Chianine, Slot)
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

  for (const ks of kioskSpecs) {
    const kx = lx + ks.dx;
    const kz = lz + ks.dz;
    const ky = groundHeightAt(kx, kz);
    const kiosk = buildStripedKiosk(ks.title, ks.subtitle, ks.colorA, ks.colorB, maxAniso);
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
  // 3. PHYSICAL GAME 1: BOWLING TIPOGRAFICO (10 real cannon-es pins in Luna Park)
  // ============================================================================
  const bowlX = lx - 4;
  const bowlZ = lz - 18;
  const bowlY = groundHeightAt(bowlX, bowlZ);
  const laneMesh = new THREE.Mesh(
    new THREE.BoxGeometry(5.2, 0.25, 16),
    new THREE.MeshStandardMaterial({ color: RISO_HEX.paper, roughness: 0.6 })
  );
  laneMesh.position.set(bowlX, bowlY + 0.12, bowlZ);
  addInkEdges(laneMesh);
  group.add(laneMesh);

  const pinGeo = new THREE.CylinderGeometry(0.18, 0.28, 1.35, 10);
  const pinMat = new THREE.MeshStandardMaterial({ color: RISO_HEX.paper, roughness: 0.4 });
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
  // 4. PHYSICAL GAME 2: TIRO AI BARATTOLI RISOGRAPH (6 cans pyramid on table)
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
      new THREE.MeshStandardMaterial({ color: canColors[idx % canColors.length], roughness: 0.35 })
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
    [54, -18], // Near East Pond shore
    [-76, 78], // South-West wheat headland
    [24, -66], // North school lookout terrace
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
        emissiveIntensity: 0.65,
        roughness: 0.15,
        metalness: 0.2,
      })
    );
    addInkEdges(crystalMesh);
    cg.add(crystalMesh);
    group.add(cg);

    crystals.push({ id: idx + 1, x: cx, y: cy, z: cz, mesh: cg });
  });

  // ============================================================================
  // 6. IRONIC ROAD SIGNS & STREET LAMPS (for Night Mode!)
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
      new THREE.MeshStandardMaterial({ map: signTex, roughness: 0.6 })
    );
    board.position.y = 2.95;
    addInkEdges(board);
    signGroup.add(board);
    group.add(signGroup);
    signs.push({ x: sx, z: sz, text });
  });

  // Street Lamps along perimeter & Via delle Fontanelle (capped PointLights for Night Mode performance)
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
      emissiveIntensity: 0.1,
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

  // Unused variable clean check
  void ROAD_PATHS;

  return {
    group,
    staticColliders,
    stations,
    crystals,
    signs,
    bowlingPins,
    cans,
    giantBall,
    streetLampLights,
    streetLampBulbs,
    ferrisWheel,
    risoDrum,
    resetBowling,
    resetCans,
  };
}

function buildStripedKiosk(
  title: string,
  subtitle: string,
  colorA: string,
  colorB: string,
  maxAnisotropy: number
): THREE.Group {
  const g = new THREE.Group();
  const awningTex = createStripedAwningTexture(colorA, colorB, maxAnisotropy);
  const bannerTex = createBannerTexture(title, subtitle, colorA);

  const base = new THREE.Mesh(
    new THREE.BoxGeometry(4.4, 2.2, 3.6),
    new THREE.MeshStandardMaterial({ color: RISO_HEX.paper, roughness: 0.75 })
  );
  base.position.y = 1.1;
  addInkEdges(base);
  g.add(base);

  const counter = new THREE.Mesh(
    new THREE.BoxGeometry(4.7, 0.25, 3.9),
    new THREE.MeshStandardMaterial({ color: RISO_HEX.ink, roughness: 0.6 })
  );
  counter.position.y = 2.25;
  g.add(counter);

  // Corner posts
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

  // Striped tent roof
  const roof = new THREE.Mesh(
    new THREE.ConeGeometry(3.4, 1.8, 4),
    new THREE.MeshStandardMaterial({ map: awningTex, roughness: 0.65 })
  );
  roof.rotation.y = Math.PI / 4;
  roof.position.y = 4.9;
  addInkEdges(roof);
  g.add(roof);

  // Front sign board
  const sign = new THREE.Mesh(
    new THREE.BoxGeometry(3.8, 1.15, 0.18),
    new THREE.MeshStandardMaterial({ map: bannerTex, roughness: 0.45 })
  );
  sign.position.set(0, 3.55, 1.78);
  addInkEdges(sign);
  g.add(sign);

  return g;
}
