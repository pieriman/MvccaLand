import * as THREE from 'three';
import * as CANNON from 'cannon-es';
import { GameId, MvccaConfig, ThemeStyle } from '../types/config';
import {
  CRYSTAL_COORDS,
  LUNA_PARK_POS,
  PARKING_POS,
  PIANO_ZONE_POS,
  RISO_ZONE_POS,
  ROAD_PATHS,
  SCHOOL_HEIGHT,
  SCHOOL_POS,
  groundHeightAt,
  isPoleOutsideRoads,
} from './terrainMath';
import {
  MonolithWaveFoamRig,
  buildBloccoCreativoMonolith,
  buildNorthBeachJumpRamp,
} from './monolithBuilder';
import {
  GOKART_MIN_OBSTACLE_CLEARANCE,
  GOKART_START_GATE,
  GOKART_TRACK_WIDTH,
  GOKART_TRACK_Y,
  GOKART_ZONE_CENTER,
  computeGokartApexBollards,
  distanceToGokartTrack,
} from './gokartTrack';
import { ApexBollardPhysicsState } from './vehiclePhysics';
import {
  FOOTBALL_BALL_COLORS,
  FOOTBALL_PITCH,
  mapBallColorForTheme,
} from './footballPitch';
import {
  RALLY_HEX,
  RISO_HEX,
  addInkEdges,
  createBannerTexture,
  createRisoColorDensityBarTexture,
  createRisoColorWheelTexture,
  createRisoStippleTexture,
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

export interface PianoKeyData {
  mesh: THREE.Mesh;
  baseY: number;
  freq: number;
  noteName: string;
  pressedTimer: number;
  x: number;
  z: number;
}

export interface PoleRig {
  kind: 'lamp' | 'pole';
  pivot: THREE.Group;
  x: number;
  y: number;
  z: number;
  collider: CANNON.Body;
  vibTime: number;
  vibAmp: number;
  vibDirX: number;
  vibDirZ: number;
  cooldown: number;
  bulbMat?: THREE.MeshStandardMaterial;
  pointLight?: THREE.PointLight;
  lit: boolean;
  colorHex: number;
}

export interface ApexBollardRig extends ApexBollardPhysicsState {
  group: THREE.Group;
}

export interface LandmarksBuildResult {
  group: THREE.Group;
  staticColliders: CANNON.Body[];
  rubberColliders: CANNON.Body[];
  poleRigs: PoleRig[];
  apexBollards: ApexBollardRig[];
  stations: GameStationMarker[];
  crystals: CrystalMarker[];
  signs: SignMarker[];
  bowlingPins: PhysicsPropPair[];
  cans: PhysicsPropPair[];
  rallyPhysicsProps: PhysicsPropPair[];
  pianoKeys: PianoKeyData[];
  giantBall: PhysicsPropPair;
  streetLampLights: THREE.PointLight[];
  streetLampBulbs: THREE.MeshStandardMaterial[];
  ferrisWheel: THREE.Group;
  ferrisPods: THREE.Group[];
  ferrisBasePos: THREE.Vector3;
  ferrisWheelCenterY: number;
  ferrisWheelRadius: number;
  loversHeart: THREE.Mesh;
  risoDrum: THREE.Mesh;
  wireframes: THREE.Object3D[];
  monolithFoam: MonolithWaveFoamRig;
  setGiantBallColor: (hex: number) => void;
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
  const yellowGrid = makeIsoGrid(RISO_HEX.yellow, -0.06);
  yellowGrid.position.set(-0.3, -0.2, 0.3);
  g.add(pinkGrid, blueGrid, yellowGrid);
  return g;
}

type BlockLetter = 'M' | 'V' | 'C' | 'A' | 'S' | 'I' | 'L' | 'E' | 'G' | 'U';

function buildLetterMesh(letter: BlockLetter, colorHex: number): THREE.Group {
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

  switch (letter) {
    case 'M':
      addBar(0.65, 3.4, 0.9, -1.05, 0);
      addBar(0.65, 3.4, 0.9, 1.05, 0);
      addBar(0.55, 1.8, 0.88, -0.5, 0.55, 0.52);
      addBar(0.55, 1.8, 0.88, 0.5, 0.55, -0.52);
      break;
    case 'V':
      addBar(0.68, 3.5, 0.9, -0.58, 0, 0.28);
      addBar(0.68, 3.5, 0.9, 0.58, 0, -0.28);
      addBar(0.85, 0.55, 0.92, 0, -1.42, 0);
      break;
    case 'C':
      addBar(0.68, 3.4, 0.9, -0.82, 0);
      addBar(2.1, 0.65, 0.9, 0.05, 1.38);
      addBar(2.1, 0.65, 0.9, 0.05, -1.38);
      break;
    case 'A': {
      addBar(0.66, 3.5, 0.9, -0.58, 0, -0.26);
      addBar(0.66, 3.5, 0.9, 0.58, 0, 0.26);
      addBar(1.65, 0.55, 0.92, 0, -0.25, 0);
      const topCap = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.5, 0.94), trimMat);
      topCap.position.set(0, 1.5, 0);
      g.add(topCap);
      break;
    }
    case 'S':
      addBar(2.0, 0.62, 0.9, 0, 1.38);
      addBar(2.0, 0.62, 0.9, 0, 0);
      addBar(2.0, 0.62, 0.9, 0, -1.38);
      addBar(0.62, 1.4, 0.9, -0.68, 0.68);
      addBar(0.62, 1.4, 0.9, 0.68, -0.68);
      break;
    case 'I':
      addBar(0.75, 3.4, 0.9, 0, 0);
      addBar(1.8, 0.55, 0.9, 0, 1.42);
      addBar(1.8, 0.55, 0.9, 0, -1.42);
      break;
    case 'L':
      addBar(0.68, 3.4, 0.9, -0.72, 0);
      addBar(2.0, 0.65, 0.9, 0.08, -1.38);
      break;
    case 'E':
      addBar(0.66, 3.4, 0.9, -0.75, 0);
      addBar(2.0, 0.62, 0.9, 0.05, 1.38);
      addBar(1.65, 0.56, 0.9, -0.05, 0);
      addBar(2.0, 0.62, 0.9, 0.05, -1.38);
      break;
    case 'G':
      addBar(0.66, 3.4, 0.9, -0.82, 0);
      addBar(2.05, 0.62, 0.9, 0.05, 1.38);
      addBar(2.05, 0.62, 0.9, 0.05, -1.38);
      addBar(0.62, 1.35, 0.9, 0.78, -0.7);
      addBar(1.1, 0.56, 0.9, 0.45, -0.05);
      break;
    case 'U':
      addBar(0.66, 3.1, 0.9, -0.75, 0.15);
      addBar(0.66, 3.1, 0.9, 0.75, 0.15);
      addBar(2.1, 0.65, 0.9, 0, -1.38);
      break;
  }
  return g;
}

function buildTuscanFarmhouse(
  rotY: number,
  isSoftwareGl: boolean
): { group: THREE.Group; applyTheme: (isRiso: boolean) => void } {
  const g = new THREE.Group();
  g.rotation.y = rotY;
  const stoneMat = new THREE.MeshStandardMaterial({ color: 0xe6d4b5, roughness: 0.9 });
  const roofMat = new THREE.MeshStandardMaterial({ color: 0xc85b42, roughness: 0.78 });
  const shutterMat = new THREE.MeshStandardMaterial({ color: 0x4b7454, roughness: 0.72 });
  const woodMat = new THREE.MeshStandardMaterial({ color: 0x6f4e37, roughness: 0.85 });

  const body = new THREE.Mesh(new THREE.BoxGeometry(10.5, 5.4, 8.2), stoneMat);
  body.position.y = 2.7;
  body.castShadow = !isSoftwareGl;
  body.receiveShadow = !isSoftwareGl;
  addInkEdges(body);
  g.add(body);

  // Pitched terracotta roof prism
  const roofL = new THREE.Mesh(new THREE.BoxGeometry(11.4, 0.42, 5.2), roofMat);
  roofL.position.set(0, 6.2, -2.15);
  roofL.rotation.x = 0.44;
  roofL.castShadow = !isSoftwareGl;
  addInkEdges(roofL);
  g.add(roofL);

  const roofR = new THREE.Mesh(new THREE.BoxGeometry(11.4, 0.42, 5.2), roofMat);
  roofR.position.set(0, 6.2, 2.15);
  roofR.rotation.x = -0.44;
  roofR.castShadow = !isSoftwareGl;
  addInkEdges(roofR);
  g.add(roofR);

  // Wooden barn door + green/teal shutters
  const door = new THREE.Mesh(new THREE.BoxGeometry(2.1, 3.0, 0.25), woodMat);
  door.position.set(0, 1.5, 4.15);
  addInkEdges(door);
  g.add(door);

  for (const wx of [-3.2, 3.2]) {
    const win = new THREE.Mesh(new THREE.BoxGeometry(1.4, 1.4, 0.22), shutterMat);
    win.position.set(wx, 3.4, 4.15);
    addInkEdges(win);
    g.add(win);
  }

  const applyTheme = (isRiso: boolean) => {
    stoneMat.color.setHex(isRiso ? RISO_HEX.paper : 0xe6d4b5);
    stoneMat.roughness = isRiso ? 0.78 : 0.9;
    roofMat.color.setHex(isRiso ? RISO_HEX.pink : 0xc85b42);
    roofMat.roughness = isRiso ? 0.72 : 0.78;
    shutterMat.color.setHex(isRiso ? RISO_HEX.teal : 0x4b7454);
    woodMat.color.setHex(isRiso ? RISO_HEX.ink : 0x6f4e37);
  };

  return { group: g, applyTheme };
}

export function buildLandmarksAndProps(
  renderer: THREE.WebGLRenderer,
  config: MvccaConfig,
  isSoftwareGl: boolean
): LandmarksBuildResult {
  const group = new THREE.Group();
  const staticColliders: CANNON.Body[] = [];
  const rubberColliders: CANNON.Body[] = [];
  const poleRigs: PoleRig[] = [];
  const stations: GameStationMarker[] = [];
  const crystals: CrystalMarker[] = [];
  const signs: SignMarker[] = [];
  const bowlingPins: PhysicsPropPair[] = [];
  const cans: PhysicsPropPair[] = [];
  const rallyPhysicsProps: PhysicsPropPair[] = [];
  const pianoKeys: PianoKeyData[] = [];
  const streetLampLights: THREE.PointLight[] = [];
  const streetLampBulbs: THREE.MeshStandardMaterial[] = [];
  const wireframes: THREE.Object3D[] = [];

  const maxAniso = renderer.capabilities.getMaxAnisotropy();
  const densityBarTex = createRisoColorDensityBarTexture(maxAniso);
  const wheelSpecTex = createRisoColorWheelTexture(maxAniso);

  const risoExtrasGroup = new THREE.Group();
  const rallyExtrasGroup = new THREE.Group();

  // ============================================================================
  // 1. ZONA RISOGRAPH / STUDIO GRAFICO (West, at RISO_ZONE_POS)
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

  // RISO Specimen Color Chart & Color Wheel on the Giant Risograph (hidden in Rally!)
  const risoSideBar = new THREE.Mesh(
    new THREE.PlaneGeometry(8.5, 3.2),
    new THREE.MeshStandardMaterial({ map: densityBarTex, roughness: 0.72 })
  );
  risoSideBar.rotation.y = Math.PI / 2;
  risoSideBar.position.set(rx - 6 + 5.08, ry + 9.6, rz);
  risoExtrasGroup.add(risoSideBar);

  const risoSideWheel = new THREE.Mesh(
    new THREE.PlaneGeometry(6.8, 3.4),
    new THREE.MeshStandardMaterial({ map: wheelSpecTex, roughness: 0.65 })
  );
  risoSideWheel.rotation.y = -Math.PI / 2;
  risoSideWheel.position.set(rx - 6 - 5.08, ry + 7.2, rz);
  risoExtrasGroup.add(risoSideWheel);

  group.add(risoGroup);

  const risoBody = new CANNON.Body({ mass: 0, type: CANNON.Body.STATIC });
  risoBody.addShape(new CANNON.Box(new CANNON.Vec3(5, 6, 7)));
  risoBody.position.set(rx - 6, ry + 6, rz);
  staticColliders.push(risoBody);

  // Secret Terminal behind the Giant Press
  const termX = rx - 15.5;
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
    radius: 8.5,
    title: 'Terminale Segreto Enigma A',
  });

  // Physical Jump Ramp #1 & #2
  const stuntRampMats: { mat: THREE.MeshStandardMaterial; rallyHex: number; risoHex: number }[] = [];
  const addStuntRamp = (
    rampX: number,
    rampZ: number,
    rotY: number,
    rallyHex: number,
    risoHex: number
  ) => {
    const rampY = groundHeightAt(rampX, rampZ);
    const rampLen = 9.5;
    const rampW = 6.4;
    const rampH = 2.9;
    const rampAngle = Math.atan2(rampH, rampLen);
    const rampHyp = Math.hypot(rampLen, rampH);

    const mat = new THREE.MeshStandardMaterial({ color: rallyHex, roughness: 0.48 });
    stuntRampMats.push({ mat, rallyHex, risoHex });
    const rampMesh = new THREE.Mesh(new THREE.BoxGeometry(rampW, 0.4, rampHyp), mat);
    rampMesh.position.set(rampX, rampY + rampH * 0.42, rampZ);
    rampMesh.rotation.order = 'YXZ';
    rampMesh.rotation.y = rotY;
    rampMesh.rotation.x = -rampAngle;
    rampMesh.castShadow = !isSoftwareGl;
    addInkEdges(rampMesh);
    group.add(rampMesh);

    const rampBody = new CANNON.Body({ mass: 0, type: CANNON.Body.STATIC });
    rampBody.addShape(new CANNON.Box(new CANNON.Vec3(rampW / 2, 0.25, rampHyp / 2)));
    rampBody.position.set(rampX, rampY + rampH * 0.42, rampZ);
    rampBody.quaternion.setFromEuler(-rampAngle, rotY, 0, 'YXZ');
    staticColliders.push(rampBody);
  };

  addStuntRamp(rx + 14, rz + 14, 0, 0xf2b531, RISO_HEX.yellow);
  addStuntRamp(26, 108, 0.25, 0xe85d4a, RISO_HEX.pink); // Stunt ramp #2 on South Meadow!

  // Giant Pushable Ball centered on the Football Pitch center spot (with 6-color respawn support)
  const ballX = FOOTBALL_PITCH.centerX;
  const ballZ = FOOTBALL_PITCH.centerZ;
  const ballY = FOOTBALL_PITCH.groundY + FOOTBALL_PITCH.ballRadius + 0.05;
  let currentBallRawHex = FOOTBALL_BALL_COLORS[0];
  let currentThemeStyle: ThemeStyle = 'rally';
  const giantBallMat = new THREE.MeshStandardMaterial({
    color: currentBallRawHex,
    roughness: 0.36,
    metalness: 0.06,
  });
  const ballMesh = new THREE.Mesh(
    new THREE.SphereGeometry(FOOTBALL_PITCH.ballRadius, 22, 18),
    giantBallMat
  );
  ballMesh.position.set(ballX, ballY, ballZ);
  addInkEdges(ballMesh, 22);
  group.add(ballMesh);

  const ballBody = new CANNON.Body({
    mass: 18,
    shape: new CANNON.Sphere(FOOTBALL_PITCH.ballRadius),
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
  const setGiantBallColor = (hex: number) => {
    currentBallRawHex = hex;
    giantBallMat.color.setHex(mapBallColorForTheme(hex, currentThemeStyle));
  };

  // Football Pitch ("Campo da Calcio MVCCA") 44m x 28m around the Giant Ball + 2 White Goals (1.5x ball height = 6.6m)
  let applyFootballPitchTheme!: (isRiso: boolean) => void;
  {
    const pitchGroup = new THREE.Group();
    const pxC = FOOTBALL_PITCH.centerX;
    const pzC = FOOTBALL_PITCH.centerZ;
    const pyFloor = FOOTBALL_PITCH.groundY + 0.04;
    const halfL = FOOTBALL_PITCH.lengthX * 0.5;
    const halfW = FOOTBALL_PITCH.widthZ * 0.5;

    const turfRisoTexA = createRisoStippleTexture(
      '#2E8B78',
      'rgba(250, 247, 240, 0.34)',
      'rgba(24, 24, 24, 0.20)',
      maxAniso,
      2,
      4
    );
    const turfRisoTexB = createRisoStippleTexture(
      '#FAF7F0',
      'rgba(46, 139, 120, 0.62)',
      'rgba(255, 72, 176, 0.24)',
      maxAniso,
      2,
      4
    );

    // Alternating subtle green turf bands in Rally; crisp Teal/Ivory RISO stipple turf in RISO
    const turfMatA = new THREE.MeshBasicMaterial({
      color: 0x4db870,
      transparent: true,
      opacity: 0.26,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
      depthWrite: false,
    });
    const turfMatB = new THREE.MeshBasicMaterial({
      color: 0x3aa35c,
      transparent: true,
      opacity: 0.28,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
      depthWrite: false,
    });
    const bandCount = 8;
    const bandW = FOOTBALL_PITCH.lengthX / bandCount;
    for (let bi = 0; bi < bandCount; bi++) {
      const band = new THREE.Mesh(
        new THREE.PlaneGeometry(bandW, FOOTBALL_PITCH.widthZ),
        bi % 2 === 0 ? turfMatA : turfMatB
      );
      band.rotation.x = -Math.PI / 2;
      band.position.set(pxC - halfL + bandW * (bi + 0.5), pyFloor, pzC);
      pitchGroup.add(band);
    }

    // Crisp White Pitch Markings
    const lineMat = new THREE.MeshBasicMaterial({
      color: 0xfaf7f0,
      polygonOffset: true,
      polygonOffsetFactor: -4,
      polygonOffsetUnits: -4,
    });
    const lw = 0.26;
    const addStripe = (sx: number, sz: number, lenX: number, lenZ: number) => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(lenX, lenZ), lineMat);
      m.rotation.x = -Math.PI / 2;
      m.position.set(sx, pyFloor + 0.025, sz);
      pitchGroup.add(m);
    };
    // Touchlines & Goal lines
    addStripe(pxC, pzC - halfW, FOOTBALL_PITCH.lengthX + lw, lw);
    addStripe(pxC, pzC + halfW, FOOTBALL_PITCH.lengthX + lw, lw);
    addStripe(pxC - halfL, pzC, lw, FOOTBALL_PITCH.widthZ + lw);
    addStripe(pxC + halfL, pzC, lw, FOOTBALL_PITCH.widthZ + lw);
    // Halfway line
    addStripe(pxC, pzC, lw, FOOTBALL_PITCH.widthZ);

    // Center circle & center spot
    const centerCircle = new THREE.Mesh(new THREE.RingGeometry(4.45, 4.72, 40), lineMat);
    centerCircle.rotation.x = -Math.PI / 2;
    centerCircle.position.set(pxC, pyFloor + 0.028, pzC);
    pitchGroup.add(centerCircle);

    const centerSpot = new THREE.Mesh(new THREE.CircleGeometry(0.45, 16), lineMat);
    centerSpot.rotation.x = -Math.PI / 2;
    centerSpot.position.set(pxC, pyFloor + 0.03, pzC);
    pitchGroup.add(centerSpot);

    // Left & Right Penalty Areas (7.5m deep x 17m wide) + Penalty Spots
    const boxD = 7.5;
    const boxHalfW = 8.5;
    for (const sgn of [-1, 1] as const) {
      const goalX = pxC + sgn * halfL;
      const boxEdgeX = goalX - sgn * boxD;
      addStripe(boxEdgeX, pzC, lw, boxHalfW * 2 + lw);
      addStripe((goalX + boxEdgeX) * 0.5, pzC - boxHalfW, boxD, lw);
      addStripe((goalX + boxEdgeX) * 0.5, pzC + boxHalfW, boxD, lw);

      const penSpot = new THREE.Mesh(new THREE.CircleGeometry(0.32, 12), lineMat);
      penSpot.rotation.x = -Math.PI / 2;
      penSpot.position.set(goalX - sgn * 5.2, pyFloor + 0.03, pzC);
      pitchGroup.add(penSpot);
    }

    // Two Large White Goals at x = centerX ± lengthX/2 (Goal height = 6.6m = 1.5x ball diameter)
    const postMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.35 });
    const buildGoalNetTex = (strokeStyle: string) => {
      const netCanvas = document.createElement('canvas');
      netCanvas.width = 64;
      netCanvas.height = 64;
      const nCtx = netCanvas.getContext('2d')!;
      nCtx.clearRect(0, 0, 64, 64);
      nCtx.strokeStyle = strokeStyle;
      nCtx.lineWidth = 4;
      nCtx.strokeRect(0, 0, 64, 64);
      nCtx.beginPath();
      nCtx.moveTo(32, 0);
      nCtx.lineTo(32, 64);
      nCtx.moveTo(0, 32);
      nCtx.lineTo(64, 32);
      nCtx.stroke();
      const tex = new THREE.CanvasTexture(netCanvas);
      tex.wrapS = THREE.RepeatWrapping;
      tex.wrapT = THREE.RepeatWrapping;
      tex.repeat.set(6, 4);
      return tex;
    };
    const netTex = buildGoalNetTex('rgba(255,255,255,0.82)');
    const netRisoTex = buildGoalNetTex('rgba(24,24,24,0.88)');
    const netMat = new THREE.MeshBasicMaterial({
      map: netTex,
      transparent: true,
      opacity: 0.72,
      side: THREE.DoubleSide,
      depthWrite: false,
    });

    const gW = FOOTBALL_PITCH.goalWidth;
    const gH = FOOTBALL_PITCH.goalHeight;
    const gD = FOOTBALL_PITCH.goalDepth;
    const postGeo = new THREE.CylinderGeometry(0.22, 0.22, gH, 12);
    const barGeo = new THREE.CylinderGeometry(0.22, 0.22, gW + 0.44, 12);
    barGeo.rotateX(Math.PI / 2);
    const depthStrutGeo = new THREE.CylinderGeometry(0.14, 0.14, gD, 8);
    depthStrutGeo.rotateZ(Math.PI / 2);

    for (const side of [-1, 1] as const) {
      const gx = pxC + side * halfL;
      const outDir = side; // -1 west (-X), +1 east (+X)
      const goalGrp = new THREE.Group();
      goalGrp.position.set(gx, FOOTBALL_PITCH.groundY, pzC);

      // Front & rear posts + depth struts
      for (const sz of [-gW * 0.5, gW * 0.5]) {
        const post = new THREE.Mesh(postGeo, postMat);
        post.position.set(0, gH * 0.5, sz);
        addInkEdges(post, 28);
        goalGrp.add(post);

        const backPost = new THREE.Mesh(postGeo, postMat);
        backPost.position.set(outDir * gD, gH * 0.5, sz);
        addInkEdges(backPost, 28);
        goalGrp.add(backPost);

        const topStrut = new THREE.Mesh(depthStrutGeo, postMat);
        topStrut.position.set(outDir * gD * 0.5, gH, sz);
        addInkEdges(topStrut, 28);
        const botStrut = new THREE.Mesh(depthStrutGeo, postMat);
        botStrut.position.set(outDir * gD * 0.5, 0.14, sz);
        addInkEdges(botStrut, 28);
        goalGrp.add(topStrut, botStrut);

        // Physics post collider
        const postBody = new CANNON.Body({ mass: 0, type: CANNON.Body.STATIC });
        postBody.addShape(new CANNON.Cylinder(0.25, 0.25, gH, 8));
        postBody.position.set(gx, FOOTBALL_PITCH.groundY + gH * 0.5, pzC + sz);
        staticColliders.push(postBody);
      }

      const crossbar = new THREE.Mesh(barGeo, postMat);
      crossbar.position.set(0, gH, 0);
      addInkEdges(crossbar, 28);
      const backTopBar = new THREE.Mesh(barGeo, postMat);
      backTopBar.position.set(outDir * gD, gH, 0);
      addInkEdges(backTopBar, 28);
      goalGrp.add(crossbar, backTopBar);

      // Crossbar physics collider
      const barBody = new CANNON.Body({ mass: 0, type: CANNON.Body.STATIC });
      barBody.addShape(new CANNON.Box(new CANNON.Vec3(0.24, 0.24, gW * 0.5)));
      barBody.position.set(gx, FOOTBALL_PITCH.groundY + gH, pzC);
      staticColliders.push(barBody);

      // Net Panels (Back, Left Side, Right Side, Roof)
      const backNet = new THREE.Mesh(new THREE.PlaneGeometry(gW, gH), netMat);
      backNet.rotation.y = Math.PI / 2;
      backNet.position.set(outDir * gD, gH * 0.5, 0);
      goalGrp.add(backNet);

      const roofNet = new THREE.Mesh(new THREE.PlaneGeometry(gD, gW), netMat);
      roofNet.rotation.x = Math.PI / 2;
      roofNet.position.set(outDir * gD * 0.5, gH, 0);
      goalGrp.add(roofNet);

      for (const sz of [-gW * 0.5, gW * 0.5]) {
        const sideNet = new THREE.Mesh(new THREE.PlaneGeometry(gD, gH), netMat);
        sideNet.position.set(outDir * gD * 0.5, gH * 0.5, sz);
        goalGrp.add(sideNet);
      }

      // Back net wall collider so ball stops cleanly inside the goal
      const backWallBody = new CANNON.Body({ mass: 0, type: CANNON.Body.STATIC });
      backWallBody.addShape(new CANNON.Box(new CANNON.Vec3(0.25, gH * 0.5, gW * 0.5 + 0.25)));
      backWallBody.position.set(gx + outDir * (gD + 0.15), FOOTBALL_PITCH.groundY + gH * 0.5, pzC);
      staticColliders.push(backWallBody);

      pitchGroup.add(goalGrp);
    }

    group.add(pitchGroup);

    applyFootballPitchTheme = (isRiso: boolean) => {
      if (isRiso) {
        turfMatA.color.setHex(0xffffff);
        turfMatA.map = turfRisoTexA;
        turfMatA.opacity = 0.82;
        turfMatA.needsUpdate = true;

        turfMatB.color.setHex(0xffffff);
        turfMatB.map = turfRisoTexB;
        turfMatB.opacity = 0.8;
        turfMatB.needsUpdate = true;

        postMat.color.setHex(RISO_HEX.paper);
        postMat.roughness = 0.72;
        netMat.map = netRisoTex;
        netMat.opacity = 0.84;
        netMat.needsUpdate = true;
      } else {
        turfMatA.color.setHex(0x4db870);
        turfMatA.map = null;
        turfMatA.opacity = 0.26;
        turfMatA.needsUpdate = true;

        turfMatB.color.setHex(0x3aa35c);
        turfMatB.map = null;
        turfMatB.opacity = 0.28;
        turfMatB.needsUpdate = true;

        postMat.color.setHex(0xffffff);
        postMat.roughness = 0.35;
        netMat.map = netTex;
        netMat.opacity = 0.72;
        netMat.needsUpdate = true;
      }
    };
  }

  // ============================================================================
  // 2. GIANT 3D PIANO & SUZUKI OMNICHORD PLAZA (South-West, at PIANO_ZONE_POS)
  // ============================================================================
  const px = PIANO_ZONE_POS.x;
  const pz = PIANO_ZONE_POS.z;
  const py = groundHeightAt(px, pz);

  const pianoBase = new THREE.Mesh(
    new THREE.BoxGeometry(28.5, 0.25, 9.2),
    new THREE.MeshStandardMaterial({ color: 0x262934, roughness: 0.72 })
  );
  pianoBase.position.set(px, py + 0.08, pz);
  pianoBase.receiveShadow = !isSoftwareGl;
  addInkEdges(pianoBase);
  group.add(pianoBase);

  const notes: { note: string; freq: number; color: number }[] = [
    { note: 'C4', freq: 261.63, color: 0xfaf7f0 },
    { note: 'D4', freq: 293.66, color: 0xffe49e },
    { note: 'E4', freq: 329.63, color: 0xfaf7f0 },
    { note: 'F4', freq: 349.23, color: 0xffb3d9 },
    { note: 'G4', freq: 392.0, color: 0xfaf7f0 },
    { note: 'A4', freq: 440.0, color: 0x9ed6ff },
    { note: 'B4', freq: 493.88, color: 0xfaf7f0 },
    { note: 'C5', freq: 523.25, color: 0xa6e5b8 },
    { note: 'D5', freq: 587.33, color: 0xfaf7f0 },
    { note: 'E5', freq: 659.25, color: 0xffd27a },
    { note: 'F5', freq: 698.46, color: 0xfaf7f0 },
    { note: 'G5', freq: 783.99, color: 0xff9ec7 },
  ];

  notes.forEach((n, idx) => {
    const kx = px - 12.1 + idx * 2.2;
    const kz = pz;
    const keyBaseY = py + 0.27;
    const keyMesh = new THREE.Mesh(
      new THREE.BoxGeometry(1.92, 0.24, 7.6),
      new THREE.MeshStandardMaterial({ color: n.color, roughness: 0.42 })
    );
    keyMesh.position.set(kx, keyBaseY, kz);
    keyMesh.castShadow = !isSoftwareGl;
    addInkEdges(keyMesh);
    group.add(keyMesh);

    pianoKeys.push({
      mesh: keyMesh,
      baseY: keyBaseY,
      freq: n.freq,
      noteName: n.note,
      pressedTimer: 0,
      x: kx,
      z: kz,
    });
  });

  // Black ornamental sharp keys at back edge of the giant keyboard
  const blackMat = new THREE.MeshStandardMaterial({ color: 0x181818, roughness: 0.55 });
  for (const offset of [-11.0, -8.8, -4.4, -2.2, 0.0, 4.4, 6.6, 11.0]) {
    const bk = new THREE.Mesh(new THREE.BoxGeometry(1.05, 0.45, 3.8), blackMat);
    bk.position.set(px + offset, py + 0.48, pz - 1.85);
    group.add(bk);
  }

  // Suzuki Omnichord Retro Totem Console beside the Giant Piano
  const omniTotem = new THREE.Group();
  omniTotem.position.set(px + 16.5, py, pz - 2.5);
  const omniBody = new THREE.Mesh(
    new THREE.BoxGeometry(2.6, 2.9, 1.5),
    new THREE.MeshStandardMaterial({ color: 0xf0eadb, roughness: 0.58 })
  );
  omniBody.position.y = 1.45;
  addInkEdges(omniBody);
  const omniPlate = new THREE.Mesh(
    new THREE.BoxGeometry(1.7, 1.4, 0.16),
    new THREE.MeshStandardMaterial({ color: 0xffb511, roughness: 0.35 })
  );
  omniPlate.position.set(0, 1.8, 0.8);
  omniTotem.add(omniBody, omniPlate);
  group.add(omniTotem);

  stations.push({
    gameId: 'omnichord',
    x: px + 14.5,
    y: py,
    z: pz + 2.5,
    radius: 10.5,
    title: 'Piano 3D & Omnichord',
  });

  // ============================================================================
  // 3. LUNA PARK VINTAGE (South-East, at LUNA_PARK_POS)
  // ============================================================================
  const lx = LUNA_PARK_POS.x;
  const lz = LUNA_PARK_POS.z;
  const ly = groundHeightAt(lx, lz);

  const plazaMat = new THREE.MeshStandardMaterial({ color: RISO_HEX.sand, roughness: 0.88 });
  const plaza = new THREE.Mesh(new THREE.CylinderGeometry(30, 30.5, 0.3, 36), plazaMat);
  plaza.position.set(lx, ly + 0.08, lz);
  plaza.receiveShadow = !isSoftwareGl;
  group.add(plaza);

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

  const ferrisBasePos = new THREE.Vector3(lx + 18, ly, lz - 15);
  const ferrisWheelCenterY = 26.5;
  const ferrisWheelRadius = 20.0;
  const ferrisBase = new THREE.Group();
  ferrisBase.position.copy(ferrisBasePos);

  // Boarding platform deck under Cabin #0
  const ferrisDeck = new THREE.Mesh(
    new THREE.BoxGeometry(6.8, 0.45, 5.2),
    new THREE.MeshStandardMaterial({ color: 0xe6dcc6, roughness: 0.78 })
  );
  ferrisDeck.position.set(0, 0.25, 0);
  addInkEdges(ferrisDeck);
  ferrisBase.add(ferrisDeck);

  // Towering 28m A-Frame support legs on both flanks
  for (const sx of [-3.1, 3.1]) {
    const leg1 = new THREE.Mesh(new THREE.BoxGeometry(0.75, 29.0, 0.75), ferrisLegMat);
    leg1.position.set(sx, 13.5, 6.2);
    leg1.rotation.x = 0.23;
    addInkEdges(leg1);
    ferrisBase.add(leg1);

    const leg2 = new THREE.Mesh(new THREE.BoxGeometry(0.75, 29.0, 0.75), ferrisLegMat);
    leg2.position.set(sx, 13.5, -6.2);
    leg2.rotation.x = -0.23;
    addInkEdges(leg2);
    ferrisBase.add(leg2);
  }

  const ferrisWheel = new THREE.Group();
  ferrisWheel.position.set(0, ferrisWheelCenterY, 0);

  // Twin structural rims (40m diameter!)
  for (const rxOff of [-1.45, 1.45]) {
    const rim = new THREE.Mesh(new THREE.TorusGeometry(ferrisWheelRadius, 0.38, 10, 48), ferrisRimMat);
    rim.rotation.y = Math.PI / 2;
    rim.position.x = rxOff;
    ferrisWheel.add(rim);
  }
  const innerBraceRim = new THREE.Mesh(
    new THREE.TorusGeometry(ferrisWheelRadius * 0.62, 0.24, 8, 36),
    ferrisLegMat
  );
  innerBraceRim.rotation.y = Math.PI / 2;
  ferrisWheel.add(innerBraceRim);

  const hubAxle = new THREE.Mesh(
    new THREE.CylinderGeometry(1.1, 1.1, 6.8, 16),
    ferrisLegMat
  );
  hubAxle.rotation.z = Math.PI / 2;
  ferrisWheel.add(hubAxle);

  const gondolaColorsRiso = [RISO_HEX.pink, RISO_HEX.blue, RISO_HEX.yellow, RISO_HEX.terracotta];
  const gondolaColorsRally = [0xd94e3b, 0x3f7cac, 0xe8b239, 0x5c904d];
  const podMats: { mat: THREE.MeshStandardMaterial; risoHex: number; rallyHex: number }[] = [];
  const ferrisPods: THREE.Group[] = [];
  let loversHeart!: THREE.Mesh;

  const cabinGlowMat = new THREE.MeshStandardMaterial({
    color: 0xfff5d6,
    emissive: 0xffd782,
    emissiveIntensity: 0.95,
    roughness: 0.2,
  });
  const cabinGlassMat = new THREE.MeshStandardMaterial({
    color: 0xcbeeff,
    roughness: 0.12,
    metalness: 0.1,
    transparent: true,
    opacity: 0.32,
  });

  const CABIN_COUNT = 12;
  for (let i = 0; i < CABIN_COUNT; i++) {
    const a = (i / CABIN_COUNT) * Math.PI * 2;
    if (i < CABIN_COUNT / 2) {
      for (const sx of [-1.45, 1.45]) {
        const spoke = new THREE.Mesh(
          new THREE.BoxGeometry(0.24, ferrisWheelRadius * 2, 0.24),
          ferrisLegMat
        );
        spoke.position.x = sx;
        spoke.rotation.x = a;
        ferrisWheel.add(spoke);
      }
    }

    const risoHex = gondolaColorsRiso[i % gondolaColorsRiso.length];
    const rallyHex = gondolaColorsRally[i % gondolaColorsRally.length];
    const podMat = new THREE.MeshStandardMaterial({ color: risoHex, roughness: 0.42 });
    podMats.push({ mat: podMat, risoHex, rallyHex });

    // Large glazed illuminated gondola cabin suspended upright from rim crossbar
    const pod = new THREE.Group();
    pod.position.set(0, Math.sin(a) * ferrisWheelRadius, Math.cos(a) * ferrisWheelRadius);

    const floor = new THREE.Mesh(new THREE.BoxGeometry(2.35, 0.24, 2.05), podMat);
    floor.position.y = -1.2;
    addInkEdges(floor);
    pod.add(floor);

    const lowerWall = new THREE.Mesh(new THREE.BoxGeometry(2.35, 0.72, 2.05), podMat);
    lowerWall.position.y = -0.78;
    addInkEdges(lowerWall);
    pod.add(lowerWall);

    // Glazed side panels (left & right tinted panoramic windows)
    const glassWrap = new THREE.Mesh(new THREE.BoxGeometry(2.26, 0.96, 1.96), cabinGlassMat);
    glassWrap.position.y = 0.08;
    pod.add(glassWrap);

    const roof = new THREE.Mesh(new THREE.BoxGeometry(2.48, 0.22, 2.18), podMat);
    roof.position.y = 1.12;
    addInkEdges(roof);
    pod.add(roof);

    // Warm interior ceiling lamp strip inside every cabin
    const ceilingLamp = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.1, 0.65), cabinGlowMat);
    ceilingLamp.position.y = 0.96;
    pod.add(ceilingLamp);

    for (const [cx, cz] of [
      [-1.08, -0.94],
      [1.08, -0.94],
      [-1.08, 0.94],
      [1.08, 0.94],
    ]) {
      const strut = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 2.25, 6), ferrisLegMat);
      strut.position.set(cx, -0.02, cz);
      pod.add(strut);
    }

    // Cabin #1 (directly visible ahead of rider Cabin #0!): Two stylized lovers gazing into each other's eyes + pulsing pink heart!
    if (i === 1) {
      const loverMatA = new THREE.MeshStandardMaterial({ color: 0x0078bf, roughness: 0.45 });
      const loverMatB = new THREE.MeshStandardMaterial({ color: 0xff48b0, roughness: 0.45 });
      const skinMat = new THREE.MeshStandardMaterial({ color: 0xf7d7c4, roughness: 0.58 });

      const buildLover = (shirtMat: THREE.Material, posX: number, facing: number) => {
        const person = new THREE.Group();
        person.position.set(posX, -0.4, 0);
        person.rotation.y = facing;
        const torso = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.64, 0.34), shirtMat);
        torso.position.y = 0.32;
        const head = new THREE.Mesh(new THREE.SphereGeometry(0.21, 12, 12), skinMat);
        head.position.y = 0.8;
        person.add(torso, head);
        return person;
      };
      pod.add(buildLover(loverMatA, -0.45, Math.PI / 2));
      pod.add(buildLover(loverMatB, 0.45, -Math.PI / 2));

      const heartShape = new THREE.Shape();
      heartShape.moveTo(0, 0.14);
      heartShape.bezierCurveTo(0, 0.31, -0.26, 0.31, -0.26, 0.09);
      heartShape.bezierCurveTo(-0.26, -0.11, 0, -0.23, 0, -0.34);
      heartShape.bezierCurveTo(0, -0.23, 0.26, -0.11, 0.26, 0.09);
      heartShape.bezierCurveTo(0.26, 0.31, 0, 0.31, 0, 0.14);
      const heartGeo = new THREE.ExtrudeGeometry(heartShape, { depth: 0.12, bevelEnabled: false });
      heartGeo.center();
      loversHeart = new THREE.Mesh(
        heartGeo,
        new THREE.MeshStandardMaterial({
          color: 0xff48b0,
          emissive: 0xff48b0,
          emissiveIntensity: 1.05,
          roughness: 0.25,
        })
      );
      loversHeart.position.set(0, 0.68, 0);
      pod.add(loversHeart);
    }

    ferrisPods.push(pod);
    ferrisWheel.add(pod);
  }
  ferrisBase.add(ferrisWheel);
  group.add(ferrisBase);

  // Solid colliders on Ferris wheel support legs
  for (const sx of [-3.1, 3.1]) {
    const fLegBody = new CANNON.Body({ mass: 0, type: CANNON.Body.STATIC });
    fLegBody.addShape(new CANNON.Box(new CANNON.Vec3(0.65, 5.5, 6.2)));
    fLegBody.position.set(ferrisBasePos.x + sx, ferrisBasePos.y + 3.2, ferrisBasePos.z);
    staticColliders.push(fLegBody);
  }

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
      dx: -19,
      dz: -11,
      colorA: '#FF48B0',
      colorB: '#FAF7F0',
      rotY: 0.4,
    },
    {
      gameId: 'ruota',
      title: 'RUOTA BRIEF',
      subtitle: 'GIRA & INDOVINA',
      dx: -20,
      dz: 9,
      colorA: '#0078BF',
      colorB: '#FAF7F0',
      rotY: 1.1,
    },
    {
      gameId: 'chianine',
      title: 'CHIANINE',
      subtitle: 'CORSA LUNA PARK',
      dx: -4,
      dz: 22,
      colorA: '#FFB511',
      colorB: '#181818',
      rotY: Math.PI,
    },
    {
      gameId: 'slot',
      title: 'SLOT CREATIVA',
      subtitle: 'PREMI IRONICI',
      dx: 14,
      dz: 18,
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
      kioskDensityMat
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
      radius: 8.0,
      title: ks.title,
    });
  }

  // ============================================================================
  // 4. PHYSICAL GAME 1: BOWLING TIPOGRAFICO (10 real cannon-es pins)
  // ============================================================================
  const bowlX = lx - 4;
  const bowlZ = lz - 19;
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
    const pxPin = bowlX + ox;
    const pzPin = bowlZ - 3.0 + oz;
    const pyPin = bowlY + 0.25 + 0.68;
    const mesh = new THREE.Mesh(pinGeo, pinMat);
    const band = new THREE.Mesh(new THREE.CylinderGeometry(0.21, 0.22, 0.18, 10), pinStripeMat);
    band.position.y = 0.25;
    mesh.add(band);
    addInkEdges(mesh, 25);
    mesh.position.set(pxPin, pyPin, pzPin);
    group.add(mesh);

    const body = new CANNON.Body({
      mass: 1.5,
      shape: new CANNON.Cylinder(0.22, 0.28, 1.35, 8),
      position: new CANNON.Vec3(pxPin, pyPin, pzPin),
      linearDamping: 0.2,
      angularDamping: 0.25,
    });
    bowlingPins.push({
      mesh,
      body,
      initialPos: new CANNON.Vec3(pxPin, pyPin, pzPin),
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
  // 5. PHYSICAL GAME 2: TIRO AI BARATTOLI (6 cans pyramid)
  // ============================================================================
  const canBoothX = lx + 17;
  const canBoothZ = lz + 5;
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
    title: 'Tiro ai Barattoli',
  });

  // ============================================================================
  // 6. 3 BLUE CRYSTALS (Enigma della Lettera A)
  // ============================================================================
  CRYSTAL_COORDS.forEach(([id, cx, cz]) => {
    const cy = groundHeightAt(cx, cz) + 1.5;
    const cg = new THREE.Group();
    cg.position.set(cx, cy, cz);

    const crystalMesh = new THREE.Mesh(
      new THREE.OctahedronGeometry(1.0, 0),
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

    crystals.push({ id, x: cx, y: cy, z: cz, mesh: cg });
  });

  // ============================================================================
  // 7. SOLID IRONIC ROAD SIGNS & INTERACTIVE STREET LAMPS
  // ============================================================================
  const rawSignSpots: [number, number, number][] = [
    [16, 134, -0.3],
    [66, -34, 0.8],
    [-92, 22, 1.4],
    [110, 74, -0.6],
    [-46, 86, 0.25],
  ];
  const signSpots = rawSignSpots.filter(([sx, sz]) => isPoleOutsideRoads(sx, sz, 1.8));

  signSpots.forEach(([sx, sz, rot], idx) => {
    const text = config.signs[idx % config.signs.length];
    const sy = groundHeightAt(sx, sz);
    const pivot = new THREE.Group();
    pivot.position.set(sx, sy, sz);

    const signGroup = new THREE.Group();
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
    pivot.add(signGroup);
    group.add(pivot);
    signs.push({ x: sx, z: sz, text });

    const signBody = new CANNON.Body({ mass: 0, type: CANNON.Body.STATIC });
    signBody.addShape(new CANNON.Cylinder(0.24, 0.28, 3.2, 8));
    signBody.position.set(sx, sy + 1.6, sz);
    poleRigs.push({
      kind: 'pole',
      pivot,
      x: sx,
      y: sy,
      z: sz,
      collider: signBody,
      vibTime: 0,
      vibAmp: 0,
      vibDirX: 1,
      vibDirZ: 0,
      cooldown: 0,
      lit: false,
      colorHex: 0xffffff,
    });
  });

  const rawLampCoords: [number, number][] = [
    [16, 136],
    [126, 78],
    [128, 16],
    [64, -38],
    [-34, -74],
    [-124, 10],
    [-8, -158],
    [46, -166],
    [168, -214],
    [-168, -276],
    [98, -364],
    [-98, -364],
  ];
  const lampCoords = rawLampCoords.filter(([lxPos, lzPos]) => isPoleOutsideRoads(lxPos, lzPos, 1.8));

  lampCoords.forEach(([lxPos, lzPos]) => {
    const lyPos = groundHeightAt(lxPos, lzPos);
    const pivot = new THREE.Group();
    pivot.position.set(lxPos, lyPos, lzPos);

    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.14, 5.2, 8), inkMat);
    pole.position.set(0, 2.6, 0);
    pivot.add(pole);

    const bulbMat = new THREE.MeshStandardMaterial({
      color: 0xffe49c,
      emissive: 0xffd066,
      emissiveIntensity: 0.05,
    });
    streetLampBulbs.push(bulbMat);

    const lantern = new THREE.Mesh(new THREE.BoxGeometry(0.65, 0.55, 0.65), bulbMat);
    lantern.position.set(0, 5.2, 0);
    addInkEdges(lantern);
    pivot.add(lantern);

    const pt = new THREE.PointLight(0xffd07a, 0, 30, 1.5);
    pt.position.set(0, 4.9, 0);
    pivot.add(pt);
    streetLampLights.push(pt);

    group.add(pivot);

    const lampBody = new CANNON.Body({ mass: 0, type: CANNON.Body.STATIC });
    lampBody.addShape(new CANNON.Cylinder(0.24, 0.28, 4.8, 8));
    lampBody.position.set(lxPos, lyPos + 2.4, lzPos);
    poleRigs.push({
      kind: 'lamp',
      pivot,
      x: lxPos,
      y: lyPos,
      z: lzPos,
      collider: lampBody,
      vibTime: 0,
      vibAmp: 0,
      vibDirX: 1,
      vibDirZ: 0,
      cooldown: 0,
      bulbMat,
      pointLight: pt,
      lit: false,
      colorHex: 0xffd066,
    });
  });

  // ============================================================================
  // 8b. GO-KART 1000m PENINSULA CIRCUIT LANDMARKS (START/FINISH ARCH, GRANDSTANDS, TIRE BARRIERS)
  // ============================================================================
  const gantry = new THREE.Group();
  gantry.position.set(GOKART_START_GATE.x, GOKART_TRACK_Y, GOKART_START_GATE.z);
  gantry.rotation.y = GOKART_START_GATE.rotY;

  const gantrySteelMat = new THREE.MeshStandardMaterial({ color: 0x262932, roughness: 0.52, metalness: 0.3 });
  const spanHalf = GOKART_TRACK_WIDTH * 0.5 + 1.85;
  for (const sx of [-spanHalf, spanHalf]) {
    const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.95, 6.2, 0.95), gantrySteelMat);
    pillar.position.set(sx, 3.1, 0);
    pillar.castShadow = !isSoftwareGl;
    addInkEdges(pillar);
    gantry.add(pillar);

    // Physical collider for gantry pillar rotated to world coords
    const cosR = Math.cos(GOKART_START_GATE.rotY);
    const sinR = Math.sin(GOKART_START_GATE.rotY);
    const pBody = new CANNON.Body({ mass: 0, type: CANNON.Body.STATIC });
    pBody.addShape(new CANNON.Box(new CANNON.Vec3(0.55, 3.0, 0.55)));
    pBody.position.set(
      GOKART_START_GATE.x + sx * cosR,
      GOKART_TRACK_Y + 3.0,
      GOKART_START_GATE.z - sx * sinR
    );
    staticColliders.push(pBody);
  }
  const beam = new THREE.Mesh(new THREE.BoxGeometry(spanHalf * 2 + 1.2, 1.45, 1.1), gantrySteelMat);
  beam.position.set(0, 5.95, 0);
  addInkEdges(beam);
  gantry.add(beam);

  const gkBannerTex = createBannerTexture('PISTA GO-KART 1000m', 'START / FINISH · CHIUSI', '#181818', '#FFB511');
  const gkBannerMat = new THREE.MeshBasicMaterial({ map: gkBannerTex });
  const bannerFront = new THREE.Mesh(new THREE.PlaneGeometry(spanHalf * 1.75, 1.35), gkBannerMat);
  bannerFront.position.set(0, 5.95, 0.58);
  const bannerBack = bannerFront.clone();
  bannerBack.rotation.y = Math.PI;
  bannerBack.position.set(0, 5.95, -0.58);
  gantry.add(bannerFront, bannerBack);

  const lightRedMat = new THREE.MeshStandardMaterial({ color: 0xff2b2b, emissive: 0xff2b2b, emissiveIntensity: 0.9 });
  const lightGreenMat = new THREE.MeshStandardMaterial({ color: 0x34d399, emissive: 0x34d399, emissiveIntensity: 0.9 });
  for (let i = 0; i < 5; i++) {
    const bulb = new THREE.Mesh(
      new THREE.SphereGeometry(0.24, 10, 10),
      i === 4 ? lightGreenMat : lightRedMat
    );
    bulb.position.set(-2.2 + i * 1.1, 4.98, 0);
    gantry.add(bulb);
  }
  group.add(gantry);

  // 2 Tiered Spectator Grandstands ("Tribune") overlooking the Start/Finish straight
  const standThemeRefs: {
    frameMat: THREE.MeshStandardMaterial;
    canopyMat: THREE.MeshStandardMaterial;
    seatMats: { mat: THREE.MeshStandardMaterial; risoHex: number; rallyHex: number }[];
  }[] = [];
  const buildGrandstand = (gx: number, gz: number, rotY: number) => {
    const gy = groundHeightAt(gx, gz);
    const stand = new THREE.Group();
    stand.position.set(gx, gy, gz);
    stand.rotation.y = rotY;

    const frameMat = new THREE.MeshStandardMaterial({ color: 0x2e3440, roughness: 0.65 });
    const rallySeatPalette = [0xe1392d, 0xfaf7f0, 0x0078bf, 0xffb511];
    const risoSeatPalette = [RISO_HEX.pink, RISO_HEX.paper, RISO_HEX.blue, RISO_HEX.yellow];
    const seatMats: { mat: THREE.MeshStandardMaterial; risoHex: number; rallyHex: number }[] = [];
    for (let row = 0; row < 4; row++) {
      const rallyHex = rallySeatPalette[row % rallySeatPalette.length];
      const risoHex = risoSeatPalette[row % risoSeatPalette.length];
      const seatMat = new THREE.MeshStandardMaterial({ color: rallyHex, roughness: 0.52 });
      seatMats.push({ mat: seatMat, risoHex, rallyHex });
      const bench = new THREE.Mesh(new THREE.BoxGeometry(16, 0.72, 1.3), seatMat);
      bench.position.set(0, 0.55 + row * 0.72, -1.8 + row * 1.15);
      bench.castShadow = !isSoftwareGl;
      addInkEdges(bench);
      stand.add(bench);
    }
    const backWall = new THREE.Mesh(new THREE.BoxGeometry(16.2, 4.4, 0.4), frameMat);
    backWall.position.set(0, 2.2, 2.35);
    addInkEdges(backWall);
    const canopyMat = new THREE.MeshStandardMaterial({ color: 0xf4efe3, roughness: 0.65 });
    const canopy = new THREE.Mesh(new THREE.BoxGeometry(16.6, 0.25, 6.2), canopyMat);
    canopy.position.set(0, 4.65, 0.15);
    canopy.rotation.x = 0.12;
    addInkEdges(canopy);
    stand.add(backWall, canopy);
    group.add(stand);
    standThemeRefs.push({ frameMat, canopyMat, seatMats });

    const sb = new CANNON.Body({ mass: 0, type: CANNON.Body.STATIC });
    sb.addShape(new CANNON.Box(new CANNON.Vec3(8.2, 2.2, 2.8)));
    sb.position.set(gx, gy + 2.2, gz);
    sb.quaternion.setFromEuler(0, rotY, 0);
    staticColliders.push(sb);
  };
  buildGrandstand(24, -166.0, 0);
  buildGrandstand(-6, -203, Math.PI);

  // Tire Barriers ("Barriere di Gomme") cleanly outside outer sand runoff traps with rubber bounce physics
  const tireMat = new THREE.MeshStandardMaterial({ color: 0x202226, roughness: 0.85 });
  const tireRedMat = new THREE.MeshStandardMaterial({ color: 0xe1392d, roughness: 0.62 });
  const tireWhiteMat = new THREE.MeshStandardMaterial({ color: 0xfaf7f0, roughness: 0.62 });
  const tireGeo = new THREE.CylinderGeometry(0.68, 0.68, 0.52, 12);
  const barrierClusters: [number, number, number][] = [
    [166, -222, 0.15],
    [168, -246, -0.15],
    [149, -347, 0.7],
    [-100, -359, 0.05],
    [-168, -268, 1.55],
    [-156, -212, 0.9],
  ];
  for (const [bx, bz, rot] of barrierClusters) {
    if (distanceToGokartTrack(bx, bz).dist < GOKART_MIN_OBSTACLE_CLEARANCE) continue;
    const by = groundHeightAt(bx, bz);
    const cluster = new THREE.Group();
    cluster.position.set(bx, by, bz);
    cluster.rotation.y = rot;
    for (let i = -2; i <= 2; i++) {
      for (let stack = 0; stack < 2; stack++) {
        const tMesh = new THREE.Mesh(
          tireGeo,
          stack === 1 ? (Math.abs(i) % 2 === 0 ? tireRedMat : tireWhiteMat) : tireMat
        );
        tMesh.position.set(i * 1.38, 0.26 + stack * 0.52, 0);
        addInkEdges(tMesh, 28);
        cluster.add(tMesh);
      }
    }
    group.add(cluster);

    const tb = new CANNON.Body({ mass: 0, type: CANNON.Body.STATIC });
    tb.addShape(new CANNON.Box(new CANNON.Vec3(3.6, 0.65, 0.72)));
    tb.position.set(bx, by + 0.6, bz);
    tb.quaternion.setFromEuler(0, rot, 0);
    rubberColliders.push(tb);
  }

  // Dynamic Fly-Away Inner Apex Bollards / Cones ("Paletti / Birilli") along main Go-Kart corners
  // Zero physical bounce on vehicle (proximity detection in engine: launches bollard, applies 1.2s speed penalty, respawns after 10s)
  const bollardAccentMat = new THREE.MeshStandardMaterial({ color: 0xff6b1a, roughness: 0.42 });
  const bollardBandMat = new THREE.MeshStandardMaterial({ color: 0xfaf7f0, roughness: 0.35 });
  const bollardBaseMat = new THREE.MeshStandardMaterial({ color: 0x202226, roughness: 0.78 });
  const bollardBaseGeo = new THREE.BoxGeometry(0.68, 0.14, 0.68);
  const bollardPostGeo = new THREE.CylinderGeometry(0.14, 0.24, 1.05, 10);
  const bollardBandGeo = new THREE.CylinderGeometry(0.175, 0.205, 0.24, 10);
  const apexBollardPlacements = computeGokartApexBollards();
  const apexBollards: ApexBollardRig[] = [];
  for (const ab of apexBollardPlacements) {
    const bGrp = new THREE.Group();
    const homeY = GOKART_TRACK_Y + 0.04;
    bGrp.position.set(ab.x, homeY, ab.z);
    bGrp.rotation.y = ab.yaw;

    const base = new THREE.Mesh(bollardBaseGeo, bollardBaseMat);
    base.position.y = 0.07;
    addInkEdges(base, 28);
    const post = new THREE.Mesh(bollardPostGeo, bollardAccentMat);
    post.position.y = 0.62;
    post.castShadow = !isSoftwareGl;
    addInkEdges(post, 28);
    const band = new THREE.Mesh(bollardBandGeo, bollardBandMat);
    band.position.y = 0.72;
    bGrp.add(base, post, band);
    group.add(bGrp);

    apexBollards.push({
      group: bGrp,
      homeX: ab.x,
      homeY,
      homeZ: ab.z,
      homeYaw: ab.yaw,
      knocked: false,
      respawnTimer: 0,
      popTimer: 0,
      x: ab.x,
      y: homeY,
      z: ab.z,
      vx: 0,
      vy: 0,
      vz: 0,
      rotX: 0,
      rotY: ab.yaw,
      rotZ: 0,
      angVx: 0,
      angVy: 0,
      angVz: 0,
      groundY: GOKART_TRACK_Y,
      bounces: 0,
    });
  }
  void GOKART_ZONE_CENTER;

  // ============================================================================
  // 8c. COLOSSAL (+300%) 3D YELLOW "BLOCCO CREATIVO" MONOLITH + SEA FOAM + BEACH JUMP RAMP
  // ============================================================================
  const monolithFoam = buildBloccoCreativoMonolith(group, staticColliders, isSoftwareGl);
  const applyBeachRampTheme = buildNorthBeachJumpRamp(
    group,
    staticColliders,
    isSoftwareGl,
    maxAniso
  );

  // ============================================================================
  // 8. 2 LOW-POLY TUSCAN FARMHOUSES / BARNS ("CASCINE")
  // ============================================================================
  const farmhouseThemeCallbacks: ((isRiso: boolean) => void)[] = [];
  const farmhouses: [number, number, number][] = [
    [-94, 72, 0.4],
    [82, -82, -0.55],
  ];
  for (const [fx, fz, rotY] of farmhouses) {
    const fy = groundHeightAt(fx, fz);
    const farm = buildTuscanFarmhouse(rotY, isSoftwareGl);
    farm.group.position.set(fx, fy, fz);
    group.add(farm.group);
    farmhouseThemeCallbacks.push(farm.applyTheme);

    const fBody = new CANNON.Body({ mass: 0, type: CANNON.Body.STATIC });
    fBody.addShape(new CANNON.Box(new CANNON.Vec3(5.3, 3.0, 4.2)));
    fBody.position.set(fx, fy + 2.7, fz);
    fBody.quaternion.setFromEuler(0, rotY, 0);
    staticColliders.push(fBody);
  }

  // ============================================================================
  // 9. RISOGRAPH SUSPENDED TRICOLOR ISOMETRIC WIREFRAMES (RISO ONLY)
  // ============================================================================
  const wireAnchors: [number, number, number, number][] = [
    [SCHOOL_POS.x + 8, SCHOOL_HEIGHT + 22, SCHOOL_POS.z, 9.2],
    [rx - 6, ry + 21, rz, 7.8],
    [lx + 4, ly + 25, lz, 8.2],
    [px, py + 19, pz, 7.2],
  ];
  for (const [wx, wy, wz, sz] of wireAnchors) {
    const wf = buildBicolorIsoWireframe(sz);
    wf.position.set(wx, wy, wz);
    risoExtrasGroup.add(wf);
    wireframes.push(wf);
  }
  group.add(risoExtrasGroup);

  // ============================================================================
  // 10. BRUNO SIMON PLAYFUL PHYSICS PROPS & BUNTING (RALLY MODE)
  // ============================================================================
  const addLetterBlock = (ch: BlockLetter, mx: number, mz: number, colorHex: number) => {
    const my = groundHeightAt(mx, mz) + 1.85;
    const lMesh = buildLetterMesh(ch, colorHex);
    lMesh.position.set(mx, my, mz);
    rallyExtrasGroup.add(lMesh);

    const lBody = new CANNON.Body({
      mass: 6.0,
      shape: new CANNON.Box(new CANNON.Vec3(1.1, 1.75, 0.45)),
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
  };

  // Giant 3D "M V C C A" along South Meadow (z = 114)
  const mvccaLetters: BlockLetter[] = ['M', 'V', 'C', 'C', 'A'];
  const letterPalette = [0xe85d4a, 0x3b8bc4, 0xf2b531, 0x4db870, 0xeb568a];
  mvccaLetters.forEach((ch, idx) => {
    addLetterBlock(ch, -24 + idx * 4.2, 114, letterPalette[idx % letterPalette.length]);
  });

  // Giant 3D "S I L E G G E M U U" along Central-South Lawn (z = 56)
  const sileggLetters: BlockLetter[] = ['S', 'I', 'L', 'E', 'G', 'G', 'E', 'M', 'U', 'U'];
  sileggLetters.forEach((ch, idx) => {
    addLetterBlock(ch, 16 + idx * 3.6, 56, letterPalette[(idx + 2) % letterPalette.length]);
  });

  // 12 Orange Traffic Cones along road edges & parking entrance
  const coneGeo = new THREE.ConeGeometry(0.42, 1.15, 12);
  const coneBaseGeo = new THREE.BoxGeometry(0.95, 0.14, 0.95);
  const coneMat = new THREE.MeshStandardMaterial({ color: 0xf46024, roughness: 0.48 });
  const coneStripeMat = new THREE.MeshStandardMaterial({ color: 0xf7f5ef, roughness: 0.4 });
  const coneSpots: [number, number][] = [
    [-16, 134],
    [-10, 134],
    [16, 134],
    [22, 134],
    [-14, 108],
    [-14, 102],
    [PARKING_POS.x + 10, PARKING_POS.z + 9],
    [PARKING_POS.x + 10, PARKING_POS.z + 4],
    [PARKING_POS.x + 10, PARKING_POS.z - 2],
    [52, 114],
    [58, 110],
    [76, 98],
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

  // Stack of 6 Physical Rally Crates near the South Meadow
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
    const bx = 36 + ox;
    const bz = 112;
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

  // 2 Low Brick Walls that crumble cleanly when rammed!
  const brickGeo = new THREE.BoxGeometry(1.15, 0.62, 0.68);
  const brickMats = [
    new THREE.MeshStandardMaterial({ color: 0xc95f44, roughness: 0.85 }),
    new THREE.MeshStandardMaterial({ color: 0xb64c36, roughness: 0.88 }),
    new THREE.MeshStandardMaterial({ color: 0xda7455, roughness: 0.82 }),
  ];
  const wallLocations: [number, number][] = [
    [-36, 122],
    [14, 96],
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

  // Colorful Rally Bunting / Flags around Luna Park & Open Meadows (strictly clear of roads)
  const rawBuntingRuns: [[number, number], [number, number]][] = [
    [[lx - 22, lz - 22], [lx + 22, lz - 22]],
    [[lx - 22, lz + 20], [lx + 20, lz + 20]],
    [[74, -40], [92, -56]],
    [[18, 48], [38, 36]],
  ];
  const buntingRuns = rawBuntingRuns.filter(
    ([a, b]) => isPoleOutsideRoads(a[0], a[1], 1.8) && isPoleOutsideRoads(b[0], b[1], 1.8)
  );
  const flagPalette = [0xe85d4a, 0xf2b531, 0x3b8bc4, 0x56a868, 0xff5a9d];
  const poleMat = new THREE.MeshStandardMaterial({ color: 0x735238, roughness: 0.85 });

  buntingRuns.forEach(([a, b]) => {
    const ay = groundHeightAt(a[0], a[1]);
    const by = groundHeightAt(b[0], b[1]);
    for (const [pxPole, pyPole, pzPole] of [
      [a[0], ay, a[1]],
      [b[0], by, b[1]],
    ]) {
      const pivot = new THREE.Group();
      pivot.position.set(pxPole, pyPole, pzPole);
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.14, 5.2, 8), poleMat);
      pole.position.y = 2.6;
      pivot.add(pole);
      rallyExtrasGroup.add(pivot);

      const pBody = new CANNON.Body({ mass: 0, type: CANNON.Body.STATIC });
      pBody.addShape(new CANNON.Cylinder(0.24, 0.28, 4.8, 8));
      pBody.position.set(pxPole, pyPole + 2.4, pzPole);
      poleRigs.push({
        kind: 'pole',
        pivot,
        x: pxPole,
        y: pyPole,
        z: pzPole,
        collider: pBody,
        vibTime: 0,
        vibAmp: 0,
        vibDirX: 1,
        vibDirZ: 0,
        cooldown: 0,
        lit: false,
        colorHex: 0xffffff,
      });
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
    currentThemeStyle = theme;
    risoExtrasGroup.visible = isRiso;
    rallyExtrasGroup.visible = !isRiso;

    pinkMat.emissiveIntensity = isRiso ? 0.12 : 0.0;
    blueMat.emissiveIntensity = isRiso ? 0.12 : 0.0;

    if (isRiso) {
      ferrisRimMat.color.setHex(RISO_HEX.pink);
      ferrisLegMat.color.setHex(RISO_HEX.ink);
      plazaMat.color.setHex(RISO_HEX.paper);
    } else {
      ferrisRimMat.color.setHex(0xd99b38);
      ferrisLegMat.color.setHex(0x47494e);
      plazaMat.color.setHex(0xc9b489);
    }

    // Stunt ramps
    for (const sr of stuntRampMats) {
      sr.mat.color.setHex(isRiso ? sr.risoHex : sr.rallyHex);
      sr.mat.roughness = isRiso ? 0.72 : 0.48;
    }

    // Giant football + pitch turf + goals + nets
    giantBallMat.color.setHex(mapBallColorForTheme(currentBallRawHex, theme));
    giantBallMat.roughness = isRiso ? 0.72 : 0.36;
    giantBallMat.metalness = isRiso ? 0.02 : 0.06;
    applyFootballPitchTheme(isRiso);

    // Go-Kart gantry, lights, grandstands & tire barriers
    gantrySteelMat.color.setHex(isRiso ? RISO_HEX.ink : 0x262932);
    gantrySteelMat.roughness = isRiso ? 0.72 : 0.52;
    gantrySteelMat.metalness = isRiso ? 0.05 : 0.3;
    lightRedMat.color.setHex(isRiso ? RISO_HEX.pink : 0xff2b2b);
    lightRedMat.emissive.setHex(isRiso ? RISO_HEX.pink : 0xff2b2b);
    lightGreenMat.color.setHex(isRiso ? RISO_HEX.teal : 0x34d399);
    lightGreenMat.emissive.setHex(isRiso ? RISO_HEX.teal : 0x34d399);

    for (const st of standThemeRefs) {
      st.frameMat.color.setHex(isRiso ? RISO_HEX.ink : 0x2e3440);
      st.frameMat.roughness = isRiso ? 0.74 : 0.65;
      st.canopyMat.color.setHex(isRiso ? RISO_HEX.paper : 0xf4efe3);
      st.canopyMat.roughness = isRiso ? 0.78 : 0.65;
      for (const sm of st.seatMats) {
        sm.mat.color.setHex(isRiso ? sm.risoHex : sm.rallyHex);
        sm.mat.roughness = isRiso ? 0.72 : 0.52;
      }
    }

    tireMat.color.setHex(isRiso ? RISO_HEX.ink : 0x202226);
    tireMat.roughness = isRiso ? 0.78 : 0.85;
    tireRedMat.color.setHex(isRiso ? RISO_HEX.pink : 0xe1392d);
    tireRedMat.roughness = isRiso ? 0.72 : 0.62;
    tireWhiteMat.color.setHex(RISO_HEX.paper);
    tireWhiteMat.roughness = isRiso ? 0.75 : 0.62;

    bollardAccentMat.color.setHex(isRiso ? RISO_HEX.pink : 0xff6b1a);
    bollardAccentMat.roughness = isRiso ? 0.68 : 0.42;
    bollardBandMat.color.setHex(isRiso ? RISO_HEX.yellow : 0xfaf7f0);
    bollardBaseMat.color.setHex(isRiso ? RISO_HEX.ink : 0x202226);

    // Monolith sea foam, beach jump ramp & Tuscan farmhouses
    monolithFoam.applyTheme(theme);
    applyBeachRampTheme(theme);
    for (const applyFarm of farmhouseThemeCallbacks) {
      applyFarm(isRiso);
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
    rubberColliders,
    poleRigs,
    apexBollards,
    stations,
    crystals,
    signs,
    bowlingPins,
    cans,
    rallyPhysicsProps,
    pianoKeys,
    giantBall,
    streetLampLights,
    streetLampBulbs,
    ferrisWheel,
    ferrisPods,
    ferrisBasePos,
    ferrisWheelCenterY,
    ferrisWheelRadius,
    loversHeart,
    risoDrum,
    wireframes,
    monolithFoam,
    setGiantBallColor,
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
  densityMat: THREE.MeshStandardMaterial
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

  const sideChart = new THREE.Mesh(new THREE.PlaneGeometry(3.0, 1.3), densityMat);
  sideChart.rotation.y = Math.PI / 2;
  sideChart.position.set(2.24, 1.15, 0);
  sideChart.userData.isRisoOnly = true;
  base.add(sideChart);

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
