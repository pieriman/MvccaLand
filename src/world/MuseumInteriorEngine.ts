import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { TimeMode } from '../types/config';
import { MuseumArtwork, MuseumExhibitionData } from '../services/museumService';
import { ChiusiWeather, classifySeaState } from '../services/weatherService';
import { RALLY_HEX, RISO_HEX } from './materials';
import {
  AnimatedVisitor,
  ArtworkViewTarget,
  GalleryCollider,
  RemoteVisitorRig,
  buildTrackLightingRails,
  buildTriennaleAtriumFurniture,
  buildTwentiethCenturyVisitors,
  createRemoteVisitorAvatar,
  updateMuseumVisitors,
} from './museumTriennaleProps';
import {
  createNicknameSprite,
  createSpeechBubbleSprite,
  disposeSprite,
  lerpAngleYaw,
  updateSpeechBubbleSprite,
} from './nameplateBuilder';
import { RemotePlayerPose } from '../types/multiplayer';
import { normalizeShirtColor } from '../utils/shirtPalette';
import {
  ISLAND_SIZE,
  LUNA_PARK_POS,
  PIANO_ZONE_POS,
  POND_CENTER,
  POND_RADIUS,
  POND_WATER_LEVEL,
  ROAD_PATHS,
  SCHOOL_HEIGHT,
  SCHOOL_POS,
  WATER_LEVEL,
  distanceToRoadNetwork,
  groundHeightAt,
  isPointInWater,
} from './terrainMath';
import {
  MUSEUM_DEFAULT_PITCH,
  MUSEUM_DRAG_PITCH_SENS,
  MUSEUM_DRAG_YAW_SENS,
  MUSEUM_INERTIA_DAMP,
  MUSEUM_INERTIA_GAIN,
  MUSEUM_JOYPAD_TURN_SPEED,
  MUSEUM_PITCH_LIMIT,
  MUSEUM_WALK_SPEED_JOYPAD,
  MUSEUM_WALK_SPEED_KEYBOARD,
  computeMuseumRoomLayout,
  wrapAngleRad,
} from './museumLayout';

interface FramedArtworkEntry {
  artwork: MuseumArtwork;
  mesh: THREE.Mesh;
  worldPos: THREE.Vector3;
  normal: THREE.Vector3;
}

type PartitionBoxCollider = GalleryCollider;

export interface MuseumCallbacks {
  onSelectArtwork: (artwork: MuseumArtwork) => void;
  onNearArtwork: (artwork: MuseumArtwork | null) => void;
  onNearElevator?: (near: boolean) => void;
  onElevatorFloorChange?: (floorLabel: string | null) => void;
  onExitMuseum: () => void;
}

function createWhiteTerrazzoFloorTexture(maxAniso = 4): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#F7F7F5';
  ctx.fillRect(0, 0, 512, 512);

  ctx.strokeStyle = 'rgba(205, 205, 200, 0.45)';
  ctx.lineWidth = 2;
  for (let p = 0; p < 512; p += 128) {
    ctx.beginPath();
    ctx.moveTo(p, 0);
    ctx.lineTo(p, 512);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, p);
    ctx.lineTo(512, p);
    ctx.stroke();
  }

  const flecks = ['rgba(218,216,210,0.45)', 'rgba(232,230,224,0.55)', 'rgba(195,195,190,0.35)'];
  for (let i = 0; i < 420; i++) {
    const x = (i * 193) % 512;
    const y = (i * 317) % 512;
    const sz = 1 + (i % 2);
    ctx.fillStyle = flecks[i % flecks.length];
    ctx.fillRect(x, y, sz, sz);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(8, 28);
  tex.anisotropy = maxAniso;
  return tex;
}

function createCategoryHeaderTexture(
  label: string,
  subtitle: string,
  accentHex: string
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 640;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, 640, 128);
  ctx.fillStyle = accentHex;
  ctx.fillRect(0, 0, 20, 128);
  ctx.fillStyle = '#181818';
  ctx.fillRect(0, 120, 640, 8);

  ctx.font = '800 38px "PP Mori", Manrope, sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(label.toUpperCase(), 42, 50);

  ctx.fillStyle = '#666666';
  ctx.font = '700 20px "PP Mori", Manrope, sans-serif';
  ctx.fillText(subtitle.toUpperCase(), 42, 92);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function drawElevatorSignCanvas(
  canvas: HTMLCanvasElement,
  floorTitle: string,
  subtitle: string,
  activeGlow: boolean
): void {
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#0F1629';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  ctx.fillStyle = activeGlow ? '#FF48B0' : '#002FA7';
  ctx.fillRect(0, 0, canvas.width, 14);
  ctx.fillStyle = '#FF48B0';
  ctx.fillRect(0, canvas.height - 8, canvas.width, 8);

  ctx.fillStyle = '#FFFFFF';
  ctx.font = '800 38px "PP Mori", Manrope, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(floorTitle, canvas.width / 2, 58);

  ctx.fillStyle = '#FFB511';
  ctx.font = '700 20px "PP Mori", Manrope, sans-serif';
  ctx.fillText(subtitle, canvas.width / 2, 108);
}

function createArtworkPosterTexture(artwork: MuseumArtwork): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 384;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, 512, 384);

  ctx.fillStyle = artwork.accentHex;
  ctx.fillRect(24, 24, 464, 152);

  ctx.fillStyle = '#181818';
  ctx.beginPath();
  ctx.arc(380, 104, 52, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#FFFFFF';
  ctx.font = '800 22px "PP Mori", Manrope, sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillText((artwork.categoryNames[0] || 'MVCCA').toUpperCase(), 44, 44);

  ctx.fillStyle = '#181818';
  ctx.font = '800 28px "PP Mori", Manrope, sans-serif';
  const words = artwork.title.split(' ');
  const lines: string[] = [];
  let line = '';
  for (const w of words) {
    const test = line ? `${line} ${w}` : w;
    if (ctx.measureText(test).width > 450) {
      lines.push(line);
      line = w;
    } else {
      line = test;
    }
  }
  if (line) lines.push(line);
  lines.slice(0, 3).forEach((l, i) => {
    ctx.fillText(l, 28, 198 + i * 36);
  });

  ctx.fillStyle = '#555555';
  ctx.font = '600 20px "PP Mori", Manrope, sans-serif';
  ctx.fillText(artwork.authors.join(', '), 28, 336);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export class MuseumInteriorEngine {
  private container: HTMLElement;
  private callbacks: MuseumCallbacks;
  private isSoftwareGl: boolean;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private composer: EffectComposer | null = null;
  private bloomPass: UnrealBloomPass | null = null;
  private textureLoader: THREE.TextureLoader;

  private sunLight!: THREE.DirectionalLight;
  private hemiLight!: THREE.HemisphereLight;
  private timeMode: TimeMode = 'day';
  private weather: ChiusiWeather | null = null;

  private oceanUniforms = {
    uWavePhase: { value: 0 },
    uWaveAmp: { value: 0.18 },
    uFoamThreshold: { value: 0.82 },
    uWindDirX: { value: 0.7 },
    uWindDirZ: { value: 0.7 },
  };
  private oceanMaterial!: THREE.MeshStandardMaterial;
  private vistaFerrisWheel: THREE.Group | null = null;

  private framedEntries: FramedArtworkEntry[] = [];
  private colliders: PartitionBoxCollider[] = [];
  private visitors: AnimatedVisitor[] = [];
  private categoryAnchors = new Map<string, { x: number; z: number; yaw: number }>();

  // Online Multiplayer Visitors inside the Museum
  private showRemotePlayers = true;
  private remoteVisitors = new Map<
    string,
    {
      rig: RemoteVisitorRig;
      nameSprite: THREE.Sprite;
      bubbleSprite: THREE.Sprite;
      targetX: number;
      targetZ: number;
      targetYaw: number;
      curX: number;
      curZ: number;
      curYaw: number;
      stridePhase: number;
      bubbleTimer: number;
      colorHex: number;
      nickname: string;
    }
  >();

  // Panoramic Glass Elevator state (Piano 4 -> Piano 0)
  private elevatorDoorL: THREE.Mesh | null = null;
  private elevatorDoorR: THREE.Mesh | null = null;
  private elevatorSignCanvas: HTMLCanvasElement | null = null;
  private elevatorSignTex: THREE.CanvasTexture | null = null;
  private elevatorCabinGroup: THREE.Group | null = null;
  private elevatorDoorOpen = 1;
  private nearElevator = false;
  private elevatorActive = false;
  private elevatorStartMs = 0;
  private elevatorFloorIdx = -1;

  // Walkable Multi-Room Explorer State (Room 0 Atrium z in [9..21], Rooms 1..N going North -Z)
  private pos = new THREE.Vector3(0, 1.72, 16.5);
  private yaw = 0; // 0 faces North (-Z) through category gallery rooms
  private pitch = -0.02;

  private readonly ROOM_HALF_X = 8.4;
  private readonly ATRIUM_MAX_Z = 21.0;
  private readonly ELEVATOR_BACK_Z = 22.55;
  private northBoundZ = -20.0;
  private exitTriggered = false;

  private keys = new Set<string>();
  private joySteer = 0;
  private joyThrottle = 0;
  private smoothJoySteer = 0;
  private smoothJoyThrottle = 0;
  private gyroLookEnabled = false;
  private gyroTargetYaw = 0;
  private gyroTargetPitch = 0;
  private gyroSmoothYaw = 0;
  private gyroSmoothPitch = 0;
  private pointerDown = false;
  private camPointerId: number | null = null;
  private camVelYaw = 0;
  private camVelPitch = 0;
  private pointerTravel = 0;
  private lastPointerX = 0;
  private lastPointerY = 0;
  private modalOpen = false;

  private raycaster = new THREE.Raycaster();
  private nearEmitAccum = 0;
  private lastNearId: number | null = null;
  private frameId = 0;
  private lastTime = performance.now();
  private elapsed = 0;
  private disposed = false;

  constructor(
    container: HTMLElement,
    exhibition: MuseumExhibitionData,
    initialTimeMode: TimeMode,
    callbacks: MuseumCallbacks
  ) {
    this.container = container;
    this.callbacks = callbacks;
    this.timeMode = initialTimeMode;

    this.textureLoader = new THREE.TextureLoader();
    this.textureLoader.setCrossOrigin('anonymous');

    this.isSoftwareGl = (() => {
      const gl = document.createElement('canvas').getContext('webgl2');
      if (!gl) return true;
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
      const gpu = String(gl.getParameter(param));
      gl.getExtension('WEBGL_lose_context')?.loseContext();
      return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
    })();

    const w = container.clientWidth || window.innerWidth;
    const h = container.clientHeight || window.innerHeight;

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: this.isSoftwareGl,
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.0;
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(w, h);
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(RALLY_HEX.skyDay);
    this.scene.fog = new THREE.FogExp2(RALLY_HEX.skyDay, 0.0022);

    this.camera = new THREE.PerspectiveCamera(62, w / h, 0.15, 520);
    this.camera.rotation.order = 'YXZ';

    this.buildLighting();
    this.buildMultiRoomWhiteArchitecture(exhibition);
    this.buildRealChiusiIslandVista();

    if (!this.isSoftwareGl) {
      this.composer = new EffectComposer(this.renderer);
      this.composer.addPass(new RenderPass(this.scene, this.camera));
      this.bloomPass = new UnrealBloomPass(new THREE.Vector2(w, h), 0.18, 0.35, 0.98);
      this.composer.addPass(this.bloomPass);
      this.composer.addPass(new OutputPass());
    }

    this.applyTimeMode(initialTimeMode);
    this.bindEvents();
    this.syncCamera();
    this.renderFrame();
    this.startLoop();
  }

  private buildLighting(): void {
    this.scene.add(new THREE.AmbientLight(0xffffff, 0.55));
    this.hemiLight = new THREE.HemisphereLight(0xffffff, 0xeaeae6, 1.15);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight(0xfffaf0, 1.15);
    this.sunLight.position.set(35, 42, -25);
    this.sunLight.castShadow = !this.isSoftwareGl;
    if (!this.isSoftwareGl) {
      this.sunLight.shadow.mapSize.set(1024, 1024);
      this.sunLight.shadow.camera.left = -28;
      this.sunLight.shadow.camera.right = 28;
      this.sunLight.shadow.camera.top = 28;
      this.sunLight.shadow.camera.bottom = -28;
    }
    this.scene.add(this.sunLight);
  }

  private buildMultiRoomWhiteArchitecture(exhibition: MuseumExhibitionData): void {
    const categories =
      exhibition.artworks.length > 0 && exhibition.categories.length > 0
        ? exhibition.categories
        : [];

    const roomDepth = 14.0;
    const roomCount = categories.length;
    const atriumMinZ = 9.0; // Atrium spans z in [9.0, 21.0] (12m deep)
    const lastRoomMinZ = atriumMinZ - roomCount * roomDepth;
    this.northBoundZ = lastRoomMinZ;

    const totalD = this.ATRIUM_MAX_Z - lastRoomMinZ;
    const centerZ = (this.ATRIUM_MAX_Z + lastRoomMinZ) / 2;
    const totalW = this.ROOM_HALF_X * 2 + 0.6;
    const wallH = 6.2;

    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    const terrazzoTex = createWhiteTerrazzoFloorTexture(maxAniso);

    const floorMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: terrazzoTex,
      emissive: 0xf7f7f3,
      emissiveIntensity: 0.18,
      roughness: 0.68,
      metalness: 0.03,
    });
    const wallMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      emissive: 0xfbfbfa,
      emissiveIntensity: 0.3,
      roughness: 0.82,
    });
    const wallTopCapMat = new THREE.MeshStandardMaterial({ color: 0xededeb, roughness: 0.65 });
    const ceilingMat = new THREE.MeshStandardMaterial({ color: 0xfafaf8, roughness: 0.8 });
    const skylightGlowMat = new THREE.MeshBasicMaterial({ color: 0xf2f8fc });
    const frameMat = new THREE.MeshStandardMaterial({ color: 0x26282c, roughness: 0.45, metalness: 0.35 });
    const frameBorderMat = new THREE.MeshStandardMaterial({ color: 0x222428, roughness: 0.42 });
    const matBoardMat = new THREE.MeshStandardMaterial({ color: 0xf7f7f5, roughness: 0.88 });
    const glassMat = new THREE.MeshStandardMaterial({
      color: 0xe6f4fb,
      transparent: true,
      opacity: 0.12,
      roughness: 0.08,
      metalness: 0.18,
    });

    // 1. Continuous White Resin Floor across Atrium + All Category Rooms
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(totalW + 0.4, totalD + 0.4), floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.position.set(0, 0, centerZ);
    floor.receiveShadow = !this.isSoftwareGl;
    this.scene.add(floor);

    // 2. White Ceiling & Bright Architectural Skylights
    const ceiling = new THREE.Mesh(new THREE.PlaneGeometry(totalW + 0.4, totalD + 0.4), ceilingMat);
    ceiling.rotation.x = Math.PI / 2;
    ceiling.position.set(0, wallH, centerZ);
    this.scene.add(ceiling);

    for (let bz = lastRoomMinZ + 3; bz <= this.ATRIUM_MAX_Z - 2; bz += 7) {
      const beam = new THREE.Mesh(new THREE.BoxGeometry(totalW, 0.34, 0.32), wallMat);
      beam.position.set(0, wallH - 0.17, bz);
      this.scene.add(beam);

      const skylight = new THREE.Mesh(new THREE.PlaneGeometry(totalW - 3.0, 3.6), skylightGlowMat);
      skylight.rotation.x = Math.PI / 2;
      skylight.position.set(0, wallH - 0.03, bz + 3.5);
      this.scene.add(skylight);
    }

    // 3. Floor-to-Ceiling Panoramic Glass Walls on BOTH West (-X) and East (+X) sides!
    for (const side of [-1, 1] as const) {
      const wx = side * (this.ROOM_HALF_X + 0.25);
      const base = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.42, totalD), wallMat);
      base.position.set(wx, 0.21, centerZ);
      this.scene.add(base);

      const header = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.55, totalD), wallMat);
      header.position.set(wx, wallH - 0.275, centerZ);
      this.scene.add(header);

      const glass = new THREE.Mesh(new THREE.PlaneGeometry(totalD, wallH - 0.97), glassMat);
      glass.rotation.y = side === -1 ? Math.PI / 2 : -Math.PI / 2;
      glass.position.set(wx, 3.05, centerZ);
      this.scene.add(glass);

      for (let wz = lastRoomMinZ; wz <= this.ATRIUM_MAX_Z; wz += 4.6) {
        const mullion = new THREE.Mesh(new THREE.BoxGeometry(0.18, wallH - 0.9, 0.11), frameMat);
        mullion.position.set(wx, 3.05, wz);
        this.scene.add(mullion);
      }
    }

    // 4. North Panoramic Overlook Wall (at lastRoomMinZ) overlooking IIS Valdichiana & Chiusi
    const northBase = new THREE.Mesh(new THREE.BoxGeometry(totalW, 0.45, 0.32), wallMat);
    northBase.position.set(0, 0.225, lastRoomMinZ - 0.15);
    this.scene.add(northBase);

    const northHeader = new THREE.Mesh(new THREE.BoxGeometry(totalW, 0.55, 0.32), wallMat);
    northHeader.position.set(0, wallH - 0.275, lastRoomMinZ - 0.15);
    this.scene.add(northHeader);

    const northGlass = new THREE.Mesh(new THREE.PlaneGeometry(totalW, wallH - 1.0), glassMat);
    northGlass.position.set(0, 3.05, lastRoomMinZ - 0.15);
    this.scene.add(northGlass);

    for (let nx = -this.ROOM_HALF_X; nx <= this.ROOM_HALF_X; nx += 4.2) {
      const mullion = new THREE.Mesh(new THREE.BoxGeometry(0.11, wallH - 0.9, 0.18), frameMat);
      mullion.position.set(nx, 3.05, lastRoomMinZ - 0.15);
      this.scene.add(mullion);
    }

    // 5. South Atrium Wall (at z = 21.0) & Panoramic Glass Elevator Shaft (Piano 4 -> Piano 0)
    const doorHalfW = 1.9;
    const southSideW = this.ROOM_HALF_X - doorHalfW;
    for (const side of [-1, 1] as const) {
      const seg = new THREE.Mesh(new THREE.BoxGeometry(southSideW, wallH, 0.36), wallMat);
      seg.position.set(side * (doorHalfW + southSideW / 2), wallH / 2, this.ATRIUM_MAX_Z + 0.15);
      this.scene.add(seg);
      this.colliders.push({
        minX: side === -1 ? -this.ROOM_HALF_X - 1 : doorHalfW - 0.2,
        maxX: side === -1 ? -doorHalfW + 0.2 : this.ROOM_HALF_X + 1,
        minZ: this.ATRIUM_MAX_Z - 0.5,
        maxZ: this.ATRIUM_MAX_Z + 2.4,
      });
    }
    const southLintel = new THREE.Mesh(new THREE.BoxGeometry(doorHalfW * 2, wallH - 3.6, 0.36), wallMat);
    southLintel.position.set(0, 3.6 + (wallH - 3.6) / 2, this.ATRIUM_MAX_Z + 0.15);
    this.scene.add(southLintel);

    // Klein Blue & MVCCA Pink Elevator Portal Frame + Panoramic Glass Shaft
    const portalKleinMat = new THREE.MeshStandardMaterial({ color: 0x002fa7, roughness: 0.38 });
    const portalPinkMat = new THREE.MeshStandardMaterial({ color: 0xff48b0, roughness: 0.32 });
    const steelMat = new THREE.MeshStandardMaterial({ color: 0x1d2332, roughness: 0.35, metalness: 0.65 });

    const jambL = new THREE.Mesh(new THREE.BoxGeometry(0.22, 3.65, 0.48), portalKleinMat);
    jambL.position.set(-doorHalfW, 1.825, this.ATRIUM_MAX_Z);
    const jambR = new THREE.Mesh(new THREE.BoxGeometry(0.22, 3.65, 0.48), portalKleinMat);
    jambR.position.set(doorHalfW, 1.825, this.ATRIUM_MAX_Z);
    const topBar = new THREE.Mesh(new THREE.BoxGeometry(doorHalfW * 2 + 0.44, 0.22, 0.48), portalPinkMat);
    topBar.position.set(0, 3.65, this.ATRIUM_MAX_Z);
    this.scene.add(jambL, jambR, topBar);

    this.elevatorSignCanvas = document.createElement('canvas');
    this.elevatorSignCanvas.width = 640;
    this.elevatorSignCanvas.height = 148;
    drawElevatorSignCanvas(
      this.elevatorSignCanvas,
      'PIANO 4 · GALLERIA MVCCA',
      'ASCENSORE PANORAMICO · ENTRA O PREMI [E] → PIANO 0',
      false
    );
    this.elevatorSignTex = new THREE.CanvasTexture(this.elevatorSignCanvas);
    this.elevatorSignTex.colorSpace = THREE.SRGBColorSpace;
    const exitSign = new THREE.Mesh(
      new THREE.PlaneGeometry(3.75, 0.86),
      new THREE.MeshBasicMaterial({ map: this.elevatorSignTex })
    );
    exitSign.rotation.y = Math.PI;
    exitSign.position.set(0, 4.28, this.ATRIUM_MAX_Z - 0.08);
    this.scene.add(exitSign);

    // Panoramic Glass Elevator Cabin & Moving Platform (z in [21.0..23.0])
    this.elevatorCabinGroup = new THREE.Group();
    const cabDepth = 1.95;
    const cabCenterZ = this.ATRIUM_MAX_Z + cabDepth / 2 + 0.05;
    const cabFloor = new THREE.Mesh(
      new THREE.BoxGeometry(doorHalfW * 2 - 0.16, 0.12, cabDepth),
      new THREE.MeshStandardMaterial({ color: 0xf4f4f0, roughness: 0.45 })
    );
    cabFloor.position.set(0, -0.04, cabCenterZ);
    const cabRoof = new THREE.Mesh(
      new THREE.BoxGeometry(doorHalfW * 2, 0.14, cabDepth + 0.1),
      steelMat
    );
    cabRoof.position.set(0, 3.55, cabCenterZ);
    const cabBackGlass = new THREE.Mesh(
      new THREE.PlaneGeometry(doorHalfW * 2 - 0.1, 3.5),
      glassMat
    );
    cabBackGlass.rotation.y = Math.PI;
    cabBackGlass.position.set(0, 1.75, cabCenterZ + cabDepth / 2);
    const cabLeftGlass = new THREE.Mesh(new THREE.PlaneGeometry(cabDepth, 3.5), glassMat);
    cabLeftGlass.rotation.y = Math.PI / 2;
    cabLeftGlass.position.set(-doorHalfW + 0.06, 1.75, cabCenterZ);
    const cabRightGlass = new THREE.Mesh(new THREE.PlaneGeometry(cabDepth, 3.5), glassMat);
    cabRightGlass.rotation.y = -Math.PI / 2;
    cabRightGlass.position.set(doorHalfW - 0.06, 1.75, cabCenterZ);

    // Corner panoramic steel mullions + glowing pink call panel
    for (const cx of [-doorHalfW + 0.08, doorHalfW - 0.08]) {
      const backPost = new THREE.Mesh(new THREE.BoxGeometry(0.11, 3.55, 0.11), portalKleinMat);
      backPost.position.set(cx, 1.77, cabCenterZ + cabDepth / 2);
      this.elevatorCabinGroup.add(backPost);
    }
    const handrail = new THREE.Mesh(
      new THREE.CylinderGeometry(0.03, 0.03, doorHalfW * 2 - 0.4, 10),
      new THREE.MeshStandardMaterial({ color: 0xdce0e5, roughness: 0.18, metalness: 0.85 })
    );
    handrail.rotation.z = Math.PI / 2;
    handrail.position.set(0, 0.96, cabCenterZ + cabDepth / 2 - 0.14);
    const callColumn = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.9, 0.24), steelMat);
    callColumn.position.set(-doorHalfW + 0.22, 1.25, cabCenterZ - 0.2);
    const callBtn = new THREE.Mesh(
      new THREE.BoxGeometry(0.04, 0.12, 0.12),
      new THREE.MeshBasicMaterial({ color: 0xff48b0 })
    );
    callBtn.position.set(-doorHalfW + 0.29, 1.32, cabCenterZ - 0.2);
    this.elevatorCabinGroup.add(cabFloor, cabRoof, cabBackGlass, cabLeftGlass, cabRightGlass, handrail, callColumn, callBtn);
    this.scene.add(this.elevatorCabinGroup);

    // Animated Sliding Glass Doors with visible chrome/Klein vertical stiles
    const slidingGlassMat = new THREE.MeshStandardMaterial({
      color: 0xd8f1ff,
      transparent: true,
      opacity: 0.36,
      roughness: 0.08,
      metalness: 0.2,
      side: THREE.DoubleSide,
    });
    const doorStileMat = new THREE.MeshStandardMaterial({ color: 0x002fa7, roughness: 0.35 });
    this.elevatorDoorL = new THREE.Mesh(new THREE.BoxGeometry(1.88, 3.45, 0.05), slidingGlassMat);
    const stileL = new THREE.Mesh(new THREE.BoxGeometry(0.08, 3.45, 0.08), doorStileMat);
    stileL.position.x = 0.9;
    this.elevatorDoorL.add(stileL);
    this.elevatorDoorL.position.set(-1.82, 1.74, this.ATRIUM_MAX_Z - 0.02);

    this.elevatorDoorR = new THREE.Mesh(new THREE.BoxGeometry(1.88, 3.45, 0.05), slidingGlassMat);
    const stileR = new THREE.Mesh(new THREE.BoxGeometry(0.08, 3.45, 0.08), doorStileMat);
    stileR.position.x = -0.9;
    this.elevatorDoorR.add(stileR);
    this.elevatorDoorR.position.set(1.82, 1.74, this.ATRIUM_MAX_Z - 0.02);
    this.scene.add(this.elevatorDoorL, this.elevatorDoorR);

    const exitFloorMat = new THREE.MeshBasicMaterial({ color: 0x002fa7, transparent: true, opacity: 0.24 });
    const exitThreshold = new THREE.Mesh(new THREE.PlaneGeometry(3.6, 1.4), exitFloorMat);
    exitThreshold.rotation.x = -Math.PI / 2;
    exitThreshold.position.set(0, 0.02, this.ATRIUM_MAX_Z - 0.65);
    this.scene.add(exitThreshold);

    // Triennale di Milano Design Architecture & Track Spotlights in Atrium + Galleries
    buildTrackLightingRails(this.scene, lastRoomMinZ, this.ATRIUM_MAX_Z, wallH);
    buildTriennaleAtriumFurniture(this.scene, this.colliders, this.isSoftwareGl);

    // 6. Build One Dedicated Gallery Room per WordPress Category + Portal Dividers
    const hungIds = new Set<number>();
    const artworkTargets: ArtworkViewTarget[] = [];

    const buildPortalDivider = (
      pz: number,
      title: string,
      subtitle: string,
      accentHex: string
    ) => {
      const archHalfW = 2.25;
      const sideW = this.ROOM_HALF_X - archHalfW;
      for (const side of [-1, 1] as const) {
        const xCenter = side * (archHalfW + sideW / 2);
        const wallSeg = new THREE.Mesh(new THREE.BoxGeometry(sideW, wallH, 0.36), wallMat);
        wallSeg.position.set(xCenter, wallH / 2, pz);
        wallSeg.castShadow = !this.isSoftwareGl;
        wallSeg.receiveShadow = !this.isSoftwareGl;
        this.scene.add(wallSeg);

        this.colliders.push({
          minX: xCenter - sideW / 2 - 0.35,
          maxX: xCenter + sideW / 2 + 0.35,
          minZ: pz - 0.55,
          maxZ: pz + 0.55,
        });
      }

      const lintel = new THREE.Mesh(new THREE.BoxGeometry(archHalfW * 2, wallH - 3.85, 0.36), wallMat);
      lintel.position.set(0, 3.85 + (wallH - 3.85) / 2, pz);
      this.scene.add(lintel);

      const bannerTex = createCategoryHeaderTexture(title, subtitle, accentHex);
      const bannerMat = new THREE.MeshStandardMaterial({ map: bannerTex, roughness: 0.5 });
      const frontBanner = new THREE.Mesh(new THREE.PlaneGeometry(3.8, 0.76), bannerMat);
      frontBanner.position.set(0, 4.32, pz + 0.2);
      this.scene.add(frontBanner);

      const backBanner = new THREE.Mesh(new THREE.PlaneGeometry(3.8, 0.76), bannerMat);
      backBanner.rotation.y = Math.PI;
      backBanner.position.set(0, 4.32, pz - 0.2);
      this.scene.add(backBanner);
    };

    categories.forEach((cat, cIdx) => {
      const roomMaxZ = atriumMinZ - cIdx * roomDepth;
      const roomMinZ = roomMaxZ - roomDepth;

      const catArtworks = exhibition.artworks.filter(
        (a) =>
          a.categoryIds.includes(cat.id) ||
          a.categoryNames.some((n) => n.toLowerCase() === cat.name.toLowerCase())
      );
      const accentHex = catArtworks[0]?.accentHex || '#FF48B0';

      buildPortalDivider(
        roomMaxZ,
        `Sala ${cIdx + 1} · ${cat.name}`,
        catArtworks.length === 1 ? '1 opera in mostra' : `${catArtworks.length} opere in mostra`,
        accentHex
      );

      this.categoryAnchors.set(cat.name, {
        x: 0,
        z: roomMaxZ - 2.6,
        yaw: 0,
      });

      const isLastRoom = cIdx === roomCount - 1;
      const roomLayout = computeMuseumRoomLayout({
        roomMaxZ,
        roomMinZ,
        artworkCount: catArtworks.length,
        isLastRoom,
      });

      // Sleek freestanding white showcase panels in the final panoramic overlook room
      // (keeping wide central vista corridor open while hanging artworks straight ahead!)
      for (const panel of roomLayout.frontPanels) {
        const pMesh = new THREE.Mesh(
          new THREE.BoxGeometry(panel.width, panel.height, panel.depth),
          wallMat
        );
        pMesh.position.set(panel.x, panel.height / 2, panel.z);
        pMesh.castShadow = !this.isSoftwareGl;
        pMesh.receiveShadow = !this.isSoftwareGl;
        this.scene.add(pMesh);

        const cap = new THREE.Mesh(
          new THREE.BoxGeometry(panel.width + 0.06, 0.07, panel.depth + 0.06),
          wallTopCapMat
        );
        cap.position.set(panel.x, panel.height + 0.035, panel.z);
        this.scene.add(cap);

        this.colliders.push({
          minX: panel.x - panel.width / 2 - 0.35,
          maxX: panel.x + panel.width / 2 + 0.35,
          minZ: panel.z - panel.depth / 2 - 0.45,
          maxZ: panel.z + panel.depth / 2 + 0.45,
        });
      }

      // Optional freestanding interior gallery baffles (only created when > front + back slots)
      for (const baffle of roomLayout.baffles) {
        const bMesh = new THREE.Mesh(
          new THREE.BoxGeometry(baffle.width, baffle.height, baffle.depth),
          wallMat
        );
        bMesh.position.set(baffle.x, baffle.height / 2, baffle.z);
        bMesh.castShadow = !this.isSoftwareGl;
        bMesh.receiveShadow = !this.isSoftwareGl;
        this.scene.add(bMesh);

        const cap = new THREE.Mesh(
          new THREE.BoxGeometry(baffle.width + 0.06, 0.07, baffle.depth + 0.06),
          wallTopCapMat
        );
        cap.position.set(baffle.x, baffle.height + 0.035, baffle.z);
        this.scene.add(cap);

        this.colliders.push({
          minX: baffle.x - baffle.width / 2 - 0.5,
          maxX: baffle.x + baffle.width / 2 + 0.5,
          minZ: baffle.z - baffle.depth / 2 - 0.5,
          maxZ: baffle.z + baffle.depth / 2 + 0.5,
        });
      }

      const slots = roomLayout.slots;
      catArtworks.forEach((art, idx) => {
        if (slots.length === 0) return;
        const slot = slots[idx % slots.length];
        const normal = new THREE.Vector3(slot.normalX, 0, slot.normalZ);
        // Slight height tier only if ever exceeding all walls + baffles (> 20 works per category)
        const extraTier = Math.floor(idx / slots.length);
        const ay = 1.78 + extraTier * 1.65;
        this.mountArtworkFrame(
          art,
          slot.x,
          ay,
          slot.z,
          slot.rotY,
          normal,
          frameBorderMat,
          matBoardMat
        );
        artworkTargets.push({
          x: THREE.MathUtils.clamp(slot.x + normal.x * 1.85, -7.1, 7.1),
          z: slot.z + normal.z * 1.85,
          lookYaw: Math.atan2(-normal.x, -normal.z),
          roomIdx: cIdx + 1,
          isArtwork: true,
        });
        hungIds.add(art.id);
      });
    });

    // Any remaining valid WP artworks without room mount in Atrium North wall facing South (+Z)
    const remaining = exhibition.artworks.filter((a) => !hungIds.has(a.id));
    remaining.forEach((art, idx) => {
      const side = idx % 2 === 0 ? -1 : 1;
      const ax = side * 5.4;
      const az = atriumMinZ + 0.24;
      const normal = new THREE.Vector3(0, 0, 1);
      this.mountArtworkFrame(
        art,
        ax,
        1.78,
        az,
        0,
        normal,
        frameBorderMat,
        matBoardMat
      );
      artworkTargets.push({
        x: ax,
        z: az + 1.85,
        lookYaw: Math.PI,
        roomIdx: 0,
        isArtwork: true,
      });
    });

    // 7. Triennale-inspired White Design Plinths at the North Panoramic Overlook
    const overlookZ = lastRoomMinZ + 2.4;
    const whitePlinthMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.72 });

    const p1 = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.55, 1.6), whitePlinthMat);
    p1.position.set(-4.8, 0.275, overlookZ);
    this.scene.add(p1);
    const yellowObj = new THREE.Mesh(
      new THREE.SphereGeometry(0.48, 16, 12),
      new THREE.MeshStandardMaterial({ color: 0xebd158, roughness: 0.35 })
    );
    yellowObj.scale.set(1.2, 0.85, 1.1);
    yellowObj.position.set(-4.8, 0.88, overlookZ);
    this.scene.add(yellowObj);
    this.colliders.push({ minX: -6.2, maxX: -3.4, minZ: overlookZ - 1.0, maxZ: overlookZ + 1.0 });

    const p2 = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.55, 1.6), whitePlinthMat);
    p2.position.set(4.8, 0.275, overlookZ);
    this.scene.add(p2);
    const redSculpture = new THREE.Mesh(
      new THREE.TorusKnotGeometry(0.36, 0.14, 32, 10),
      new THREE.MeshStandardMaterial({ color: 0xe22436, roughness: 0.28 })
    );
    redSculpture.position.set(4.8, 1.04, overlookZ);
    this.scene.add(redSculpture);
    this.colliders.push({ minX: 3.3, maxX: 6.3, minZ: overlookZ - 1.0, maxZ: overlookZ + 1.0 });

    // Panoramic Window Viewpoints along West (-X), East (+X), and North (-Z) glass walls
    artworkTargets.push(
      { x: -6.8, z: 18.4, lookYaw: -Math.PI / 2, roomIdx: 0, isArtwork: false },
      { x: 6.8, z: 18.4, lookYaw: Math.PI / 2, roomIdx: 0, isArtwork: false },
      { x: -1.8, z: lastRoomMinZ + 2.2, lookYaw: Math.PI, roomIdx: roomCount, isArtwork: false },
      { x: 1.8, z: lastRoomMinZ + 2.2, lookYaw: Math.PI, roomIdx: roomCount, isArtwork: false }
    );
    for (let cIdx = 0; cIdx < roomCount; cIdx++) {
      const roomMaxZ = atriumMinZ - cIdx * roomDepth;
      const roomCenterZ = roomMaxZ - roomDepth * 0.5;
      artworkTargets.push(
        { x: -6.8, z: roomCenterZ, lookYaw: -Math.PI / 2, roomIdx: cIdx + 1, isArtwork: false },
        { x: 6.8, z: roomCenterZ, lookYaw: Math.PI / 2, roomIdx: cIdx + 1, isArtwork: false }
      );
    }

    // 8. 12 Stylized Pop & Art Visitors (incl. Homer, Ronald, and Synchronized Couple) walking & admiring artworks
    this.visitors = buildTwentiethCenturyVisitors(
      this.scene,
      this.colliders,
      roomCount,
      artworkTargets
    );
  }

  /**
   * Builds the real Chiusi Island panorama underneath and surrounding the elevated glass museum
   * (real groundHeightAt terrain, ribbon roads, IIS Valdichiana cloister, Luna Park Ferris Wheel,
   * Giant Piano, Pond, and animated wind-driven sea waves).
   */
  private buildRealChiusiIslandVista(): void {
    const vistaGroup = new THREE.Group();
    // IIS Valdichiana roof peaks at SCHOOL_HEIGHT + 10.95 (= 22.45m); -25.2 keeps roof cleanly 2.75m below glass museum floor
    const yOffset = -25.2;
    vistaGroup.position.set(-SCHOOL_POS.x, yOffset, -SCHOOL_POS.z);

    // 1. Real Chiusi Island Heightfield Mesh
    const segs = 88;
    const terrainGeo = new THREE.PlaneGeometry(ISLAND_SIZE, ISLAND_SIZE, segs, segs);
    terrainGeo.rotateX(-Math.PI / 2);
    const posAttr = terrainGeo.attributes.position;
    const colors = new Float32Array(posAttr.count * 3);
    const cGreen = new THREE.Color(RALLY_HEX.green);
    const cWheat = new THREE.Color(RALLY_HEX.wheat);
    const cSand = new THREE.Color(RISO_HEX.sand);
    const tmp = new THREE.Color();

    for (let i = 0; i < posAttr.count; i++) {
      const vx = posAttr.getX(i);
      const vz = posAttr.getZ(i);
      const h = groundHeightAt(vx, vz);
      posAttr.setY(i, h);

      if (h < 1.1) {
        tmp.copy(cSand);
      } else {
        const n = 0.5 + 0.5 * Math.sin(vx * 0.045 + vz * 0.035);
        tmp.copy(cGreen).lerp(cWheat, n * 0.45);
      }
      colors[i * 3] = tmp.r;
      colors[i * 3 + 1] = tmp.g;
      colors[i * 3 + 2] = tmp.b;
    }
    terrainGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    terrainGeo.computeVertexNormals();
    const terrainMesh = new THREE.Mesh(
      terrainGeo,
      new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92 })
    );
    vistaGroup.add(terrainMesh);

    // 2. Surface Roads Ribbons
    const roadMat = new THREE.MeshStandardMaterial({ color: 0x3b404c, roughness: 0.85 });
    for (const road of ROAD_PATHS) {
      const pts3 = road.points.map((p) => new THREE.Vector3(p.x, groundHeightAt(p.x, p.z) + 0.14, p.z));
      const curve = new THREE.CatmullRomCurve3(pts3, road.closed, 'catmullrom', 0.35);
      const sampled = curve.getSpacedPoints(road.closed ? 72 : 36);
      const verts: number[] = [];
      const uvs: number[] = [];
      const indices: number[] = [];
      const halfW = road.width * 0.5;
      for (let i = 0; i < sampled.length; i++) {
        const cur = sampled[i];
        const prev = sampled[Math.max(0, i - 1)];
        const next = sampled[Math.min(sampled.length - 1, i + 1)];
        const tx = next.x - prev.x;
        const tz = next.z - prev.z;
        const len = Math.hypot(tx, tz) || 1;
        const nx = -tz / len;
        const nz = tx / len;
        const lx = cur.x + nx * halfW;
        const lz = cur.z + nz * halfW;
        const rx = cur.x - nx * halfW;
        const rz = cur.z - nz * halfW;
        verts.push(lx, groundHeightAt(lx, lz) + 0.15, lz);
        verts.push(rx, groundHeightAt(rx, rz) + 0.15, rz);
        uvs.push(0, i / 10, 1, i / 10);
        if (i < sampled.length - 1) {
          const b = i * 2;
          indices.push(b, b + 1, b + 2, b + 1, b + 3, b + 2);
        }
      }
      const rGeo = new THREE.BufferGeometry();
      rGeo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
      rGeo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
      rGeo.setIndex(indices);
      rGeo.computeVertexNormals();
      vistaGroup.add(new THREE.Mesh(rGeo, roadMat));
    }

    // 3. IIS Valdichiana School Cloister + Terracotta Roof directly below museum
    const tuffMat = new THREE.MeshStandardMaterial({ color: RISO_HEX.tuff, roughness: 0.85 });
    const roofMat = new THREE.MeshStandardMaterial({ color: RISO_HEX.terracotta, roughness: 0.78 });
    const cloister = new THREE.Mesh(new THREE.BoxGeometry(32, 9.6, 32), tuffMat);
    cloister.position.set(SCHOOL_POS.x, SCHOOL_HEIGHT + 4.8, SCHOOL_POS.z);
    const roof = new THREE.Mesh(new THREE.BoxGeometry(33, 1.5, 33), roofMat);
    roof.position.set(SCHOOL_POS.x, SCHOOL_HEIGHT + 10.2, SCHOOL_POS.z);
    const tower = new THREE.Mesh(new THREE.BoxGeometry(8, 12.6, 8), tuffMat);
    tower.position.set(SCHOOL_POS.x + 12.2, SCHOOL_HEIGHT + 6.3, SCHOOL_POS.z + 11.5);
    vistaGroup.add(cloister, roof, tower);

    // 4. Eastern Pond & Luna Park Ferris Wheel Silhouette
    const pond = new THREE.Mesh(
      new THREE.CircleGeometry(POND_RADIUS * 1.05, 28),
      new THREE.MeshStandardMaterial({ color: 0x3b8ea1, roughness: 0.3 })
    );
    pond.rotation.x = -Math.PI / 2;
    pond.position.set(POND_CENTER.x, POND_WATER_LEVEL + 0.1, POND_CENTER.z);
    vistaGroup.add(pond);

    const ly = groundHeightAt(LUNA_PARK_POS.x, LUNA_PARK_POS.z);
    this.vistaFerrisWheel = new THREE.Group();
    this.vistaFerrisWheel.position.set(LUNA_PARK_POS.x + 18, ly + 26.5, LUNA_PARK_POS.z - 15);
    const vistaRimMat = new THREE.MeshStandardMaterial({ color: 0xd99b38, roughness: 0.4 });
    for (const sideX of [-1.8, 1.8]) {
      const rim = new THREE.Mesh(new THREE.TorusGeometry(20.0, 0.48, 8, 32), vistaRimMat);
      rim.rotation.y = Math.PI / 2;
      rim.position.x = sideX;
      this.vistaFerrisWheel.add(rim);
    }
    vistaGroup.add(this.vistaFerrisWheel);

    // Giant Piano Silhouette
    const py = groundHeightAt(PIANO_ZONE_POS.x, PIANO_ZONE_POS.z);
    const piano = new THREE.Mesh(
      new THREE.BoxGeometry(28, 0.5, 9),
      new THREE.MeshStandardMaterial({ color: 0xf7f5ef, roughness: 0.5 })
    );
    piano.position.set(PIANO_ZONE_POS.x, py + 0.25, PIANO_ZONE_POS.z);
    vistaGroup.add(piano);

    // 5. Soft Rounded Tuscan Cypress / Oak Trees around the Hills
    const foliageMat = new THREE.MeshStandardMaterial({ color: 0x4b8744, roughness: 0.85 });
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x735238, roughness: 0.9 });
    for (let i = 0; i < 42; i++) {
      const a = (i / 42) * Math.PI * 2;
      const r = 68 + (i % 5) * 24;
      const tx = Math.cos(a) * r;
      const tz = Math.sin(a) * r;
      if (isPointInWater(tx, tz) || distanceToRoadNetwork(tx, tz).dist < 7) continue;
      const ty = groundHeightAt(tx, tz);
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.42, 2.2, 6), trunkMat);
      trunk.position.set(tx, ty + 1.1, tz);
      const crown = new THREE.Mesh(new THREE.SphereGeometry(2.2 + (i % 3) * 0.5, 10, 8), foliageMat);
      crown.position.set(tx, ty + 3.4, tz);
      vistaGroup.add(trunk, crown);
    }

    // 6. Animated Wind-Driven Ocean Water Shader Surrounding the Island
    const oceanGeo = new THREE.PlaneGeometry(1100, 1100, 96, 96);
    oceanGeo.rotateX(-Math.PI / 2);
    this.oceanMaterial = new THREE.MeshStandardMaterial({
      color: RALLY_HEX.water,
      roughness: 0.48,
      metalness: 0.08,
    });
    this.oceanMaterial.onBeforeCompile = (shader) => {
      shader.uniforms.uWavePhase = this.oceanUniforms.uWavePhase;
      shader.uniforms.uWaveAmp = this.oceanUniforms.uWaveAmp;
      shader.uniforms.uFoamThreshold = this.oceanUniforms.uFoamThreshold;
      shader.uniforms.uWindDirX = this.oceanUniforms.uWindDirX;
      shader.uniforms.uWindDirZ = this.oceanUniforms.uWindDirZ;
      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          `#include <common>
           uniform float uWavePhase;
           uniform float uWaveAmp;
           uniform float uWindDirX;
           uniform float uWindDirZ;
           varying vec3 vVistaPos;`
        )
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
           float wDot = position.x * uWindDirX + position.z * uWindDirZ;
           float swell = sin(wDot * 0.11 - uWavePhase * 1.45) * 0.65
                       + cos((position.x * uWindDirZ - position.z * uWindDirX) * 0.08 + uWavePhase * 0.95) * 0.35;
           transformed.y += swell * uWaveAmp;
           vVistaPos = transformed;`
        );
      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
           uniform float uWavePhase;
           uniform float uWaveAmp;
           uniform float uFoamThreshold;
           uniform float uWindDirX;
           uniform float uWindDirZ;
           varying vec3 vVistaPos;`
        )
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
           float wProj = vVistaPos.x * uWindDirX + vVistaPos.z * uWindDirZ;
           float wCrest = 0.5 + 0.5 * sin(wProj * 0.16 - uWavePhase * 1.7 + sin(vVistaPos.z * 0.08) * 1.4);
           float foam = smoothstep(uFoamThreshold, 1.0, wCrest) * clamp(uWaveAmp * 2.2, 0.08, 1.0);
           diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.95, 0.98, 1.0), foam * 0.65);`
        );
    };
    const oceanMesh = new THREE.Mesh(oceanGeo, this.oceanMaterial);
    oceanMesh.position.y = WATER_LEVEL;
    vistaGroup.add(oceanMesh);

    this.scene.add(vistaGroup);
  }

  private mountArtworkFrame(
    art: MuseumArtwork,
    x: number,
    y: number,
    z: number,
    rotY: number,
    normal: THREE.Vector3,
    frameBorderMat: THREE.Material,
    matBoardMat: THREE.Material
  ): void {
    const ratio = art.ratio || 1.33;
    let canvasW = THREE.MathUtils.clamp(1.22 * ratio, 0.78, 2.05);
    let canvasH = canvasW / ratio;
    if (canvasH > 1.65) {
      canvasH = 1.65;
      canvasW = canvasH * ratio;
    }

    const artGroup = new THREE.Group();
    artGroup.position.set(x, y, z);
    artGroup.rotation.y = rotY;

    const outerFrame = new THREE.Mesh(
      new THREE.BoxGeometry(canvasW + 0.28, canvasH + 0.28, 0.06),
      frameBorderMat
    );
    artGroup.add(outerFrame);

    const passePartout = new THREE.Mesh(
      new THREE.BoxGeometry(canvasW + 0.16, canvasH + 0.16, 0.07),
      matBoardMat
    );
    artGroup.add(passePartout);

    const fallbackTex = createArtworkPosterTexture(art);
    const canvasMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: fallbackTex,
      roughness: 0.45,
      metalness: 0.02,
    });
    const canvasMesh = new THREE.Mesh(new THREE.PlaneGeometry(canvasW, canvasH), canvasMat);
    canvasMesh.position.z = 0.045;
    artGroup.add(canvasMesh);

    const lampBar = new THREE.Mesh(
      new THREE.BoxGeometry(Math.min(1.0, canvasW * 0.65), 0.045, 0.14),
      new THREE.MeshStandardMaterial({ color: 0xf4f4f0, roughness: 0.4 })
    );
    lampBar.position.set(0, canvasH / 2 + 0.34, 0.2);
    artGroup.add(lampBar);

    this.scene.add(artGroup);

    this.framedEntries.push({
      artwork: art,
      mesh: canvasMesh,
      worldPos: new THREE.Vector3(x, y, z),
      normal,
    });

    const imageUrl = art.img3d || art.featuredImageUrl;
    if (imageUrl) {
      let allowed = Boolean(art.img3d);
      if (!allowed) {
        try {
          allowed = new URL(imageUrl, window.location.href).origin === window.location.origin;
        } catch {
          allowed = false;
        }
      }
      if (allowed) {
        this.textureLoader.load(
          imageUrl,
          (loadedTex) => {
            if (this.disposed) {
              loadedTex.dispose();
              return;
            }
            loadedTex.colorSpace = THREE.SRGBColorSpace;
            loadedTex.anisotropy = this.renderer.capabilities.getMaxAnisotropy();
            canvasMat.map = loadedTex;
            canvasMat.needsUpdate = true;
          },
          undefined,
          () => {}
        );
      }
    }
  }

  public getCategoryAnchorNames(): string[] {
    return Array.from(this.categoryAnchors.keys());
  }

  public focusCategory(name: string): void {
    const anchor = this.categoryAnchors.get(name);
    if (!anchor) return;
    this.pos.set(anchor.x, 1.72, anchor.z);
    this.yaw = anchor.yaw;
    this.pitch = MUSEUM_DEFAULT_PITCH;
    this.camVelYaw = 0;
    this.camVelPitch = 0;
    this.gyroTargetYaw = 0;
    this.gyroTargetPitch = 0;
    this.gyroSmoothYaw = 0;
    this.gyroSmoothPitch = 0;
    this.syncCamera();
    const near = this.findNearestArtwork();
    this.lastNearId = near ? near.id : null;
    this.callbacks.onNearArtwork(near);
  }

  public setModalOpen(open: boolean): void {
    this.modalOpen = open;
    if (open) this.keys.clear();
  }

  public setJoypad(steer: number, throttle: number): void {
    this.joySteer = steer;
    this.joyThrottle = throttle;
  }

  /**
   * Feeds relative calibrated smartphone gyroscope head-look offsets (radians)
   * which layer smoothly and additively on top of manual touch/mouse drag.
   */
  public setGyroLook(enabled: boolean, yawOffsetRad: number, pitchOffsetRad: number): void {
    this.gyroLookEnabled = enabled;
    if (!enabled) {
      this.gyroTargetYaw = 0;
      this.gyroTargetPitch = 0;
      return;
    }
    this.gyroTargetYaw = Number.isFinite(yawOffsetRad) ? wrapAngleRad(yawOffsetRad) : 0;
    this.gyroTargetPitch = Number.isFinite(pitchOffsetRad)
      ? THREE.MathUtils.clamp(pitchOffsetRad, -MUSEUM_PITCH_LIMIT, MUSEUM_PITCH_LIMIT)
      : 0;
  }

  /**
   * Immediately levels and centers the visitor's gaze straight ahead along the gallery axis
   * (used by the `⌖ Raddrizza` button and keyboard `R`).
   */
  public resetLook(): void {
    this.yaw = 0;
    this.pitch = MUSEUM_DEFAULT_PITCH;
    this.camVelYaw = 0;
    this.camVelPitch = 0;
    this.gyroTargetYaw = 0;
    this.gyroTargetPitch = 0;
    this.gyroSmoothYaw = 0;
    this.gyroSmoothPitch = 0;
    this.syncCamera();
  }

  public applyWeather(weather: ChiusiWeather | null): void {
    this.weather = weather;
    const sea = classifySeaState(weather?.windSpeedKmh ?? 10);
    const rad = THREE.MathUtils.degToRad(weather?.windDirectionDeg ?? 45);
    this.oceanUniforms.uWaveAmp.value = sea.waveAmp;
    this.oceanUniforms.uFoamThreshold.value = sea.foamThreshold;
    this.oceanUniforms.uWindDirX.value = -Math.sin(rad);
    this.oceanUniforms.uWindDirZ.value = -Math.cos(rad);
    this.applyTimeMode(this.timeMode);
  }

  public applyTimeMode(mode: TimeMode): void {
    this.timeMode = mode;
    const cond = this.weather?.condition ?? 'clear';
    const fog = this.scene.fog as THREE.FogExp2;

    if (mode === 'dawn') {
      const skyColor = new THREE.Color(0xebd0c2);
      if (cond === 'rain' || cond === 'storm') skyColor.lerp(new THREE.Color(0x9ca5b3), 0.6);
      else if (cond === 'fog') skyColor.lerp(new THREE.Color(0xe5dfd9), 0.7);
      this.scene.background = skyColor;
      fog.color.copy(skyColor);
      fog.density = cond === 'fog' ? 0.0085 : 0.0024;
      this.hemiLight.color.setHex(0xfce0d4);
      this.hemiLight.groundColor.setHex(0xdedcd6);
      this.hemiLight.intensity = 1.02;
      this.sunLight.color.setHex(0xffc68c);
      this.sunLight.intensity = 1.05;
      if (this.oceanMaterial) this.oceanMaterial.color.setHex(0x569eb8);
    } else if (mode === 'day') {
      const skyColor = new THREE.Color(RALLY_HEX.skyDay);
      if (cond === 'rain' || cond === 'storm') skyColor.lerp(new THREE.Color(0x9cb1c4), 0.7);
      else if (cond === 'fog') skyColor.lerp(new THREE.Color(0xdce5ea), 0.75);
      this.scene.background = skyColor;
      fog.color.copy(skyColor);
      fog.density = cond === 'fog' ? 0.009 : cond === 'rain' || cond === 'storm' ? 0.0045 : 0.002;
      this.hemiLight.color.setHex(0xffffff);
      this.hemiLight.groundColor.setHex(0xeaeae6);
      this.hemiLight.intensity = 1.18;
      this.sunLight.color.setHex(0xfffaf0);
      this.sunLight.intensity = cond === 'rain' || cond === 'storm' ? 0.85 : 1.15;
      if (this.oceanMaterial) this.oceanMaterial.color.setHex(RALLY_HEX.water);
    } else if (mode === 'sunset') {
      this.scene.background = new THREE.Color(RALLY_HEX.skySunset);
      fog.color.setHex(RALLY_HEX.skySunset);
      fog.density = cond === 'fog' ? 0.009 : 0.0028;
      this.hemiLight.color.setHex(0xffdfc2);
      this.hemiLight.intensity = 0.96;
      this.sunLight.color.setHex(0xff994d);
      this.sunLight.intensity = 1.32;
      if (this.oceanMaterial) this.oceanMaterial.color.setHex(0x3b8ea1);
    } else {
      this.scene.background = new THREE.Color(0x101524);
      fog.color.setHex(0x101524);
      fog.density = cond === 'fog' ? 0.009 : 0.0032;
      this.hemiLight.color.setHex(0x6e84bd);
      this.hemiLight.intensity = 0.88;
      this.sunLight.color.setHex(0x88a8ff);
      this.sunLight.intensity = 0.45;
      if (this.oceanMaterial) this.oceanMaterial.color.setHex(0x11253c);
    }

    if (this.bloomPass) {
      this.bloomPass.enabled = mode !== 'day' && mode !== 'dawn';
      this.bloomPass.threshold = 0.98;
      this.bloomPass.strength = mode === 'night' ? 0.2 : mode === 'sunset' ? 0.14 : 0;
    }
  }

  private bindEvents(): void {
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.onBlur);
    window.addEventListener('resize', this.onResize);

    const dom = this.renderer.domElement;
    dom.style.touchAction = 'none';
    dom.addEventListener('pointerdown', this.onPointerDown);
    dom.addEventListener('lostpointercapture', this.onPointerUp);
    window.addEventListener('pointermove', this.onPointerMove);
    window.addEventListener('pointerup', this.onPointerUp);
    window.addEventListener('pointercancel', this.onPointerUp);
  }

  private onKeyDown = (e: KeyboardEvent) => {
    if (this.modalOpen || this.elevatorActive) return;
    const k = e.key.toLowerCase();
    this.keys.add(k);
    if (k === 'r') {
      this.resetLook();
      return;
    }
    if (k === 'e') {
      if (this.nearElevator) {
        this.triggerElevatorExit();
        return;
      }
      const near = this.findNearestArtwork();
      if (near) this.callbacks.onSelectArtwork(near);
    }
  };

  private onKeyUp = (e: KeyboardEvent) => {
    this.keys.delete(e.key.toLowerCase());
  };

  private onBlur = () => {
    this.keys.clear();
    this.camPointerId = null;
    this.pointerDown = false;
    this.camVelYaw = 0;
    this.camVelPitch = 0;
  };

  private onPointerDown = (e: PointerEvent) => {
    if (this.modalOpen) return;
    if (e.target !== this.renderer.domElement) return;
    if (this.camPointerId !== null) return;
    this.camPointerId = e.pointerId;
    this.pointerDown = true;
    this.camVelYaw = 0;
    this.camVelPitch = 0;
    this.pointerTravel = 0;
    this.lastPointerX = e.clientX;
    this.lastPointerY = e.clientY;
  };

  private onPointerMove = (e: PointerEvent) => {
    if (!this.pointerDown || this.modalOpen || e.pointerId !== this.camPointerId) return;
    const dx = e.clientX - this.lastPointerX;
    const dy = e.clientY - this.lastPointerY;
    this.lastPointerX = e.clientX;
    this.lastPointerY = e.clientY;
    if (Math.abs(dx) > 160 || Math.abs(dy) > 160) return;
    this.pointerTravel += Math.hypot(dx, dy);
    const dyaw = -dx * MUSEUM_DRAG_YAW_SENS;
    const dpitch = -dy * MUSEUM_DRAG_PITCH_SENS;
    this.yaw += dyaw;
    this.pitch = THREE.MathUtils.clamp(this.pitch + dpitch, -MUSEUM_PITCH_LIMIT, MUSEUM_PITCH_LIMIT);
    this.camVelYaw = dyaw * MUSEUM_INERTIA_GAIN;
    this.camVelPitch = dpitch * MUSEUM_INERTIA_GAIN;
  };

  private onPointerUp = (e: PointerEvent) => {
    if (e.pointerId !== this.camPointerId) return;
    this.camPointerId = null;
    if (!this.pointerDown) return;
    this.pointerDown = false;
    if (this.pointerTravel < 8 && !this.modalOpen && e.type === 'pointerup') {
      const rect = this.renderer.domElement.getBoundingClientRect();
      const ndc = new THREE.Vector2(
        ((e.clientX - rect.left) / rect.width) * 2 - 1,
        -((e.clientY - rect.top) / rect.height) * 2 + 1
      );
      this.raycaster.setFromCamera(ndc, this.camera);
      const meshes = this.framedEntries.map((f) => f.mesh);
      const hits = this.raycaster.intersectObjects(meshes, false);
      if (hits.length > 0 && hits[0].distance < 15) {
        const entry = this.framedEntries.find((f) => f.mesh === hits[0].object);
        if (entry) this.callbacks.onSelectArtwork(entry.artwork);
      }
    }
  };

  private onResize = () => {
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
    this.composer?.setSize(w, h);
    this.renderFrame();
  };

  private findNearestArtwork(): MuseumArtwork | null {
    let best: MuseumArtwork | null = null;
    let bestDist = 4.0;
    for (const entry of this.framedEntries) {
      const d = Math.hypot(this.pos.x - entry.worldPos.x, this.pos.z - entry.worldPos.z);
      if (d < bestDist) {
        bestDist = d;
        best = entry.artwork;
      }
    }
    return best;
  }

  public triggerElevatorExit(): void {
    if (this.elevatorActive || this.exitTriggered) return;
    this.elevatorActive = true;
    this.elevatorStartMs = performance.now();
    this.elevatorFloorIdx = 0;
    this.keys.clear();
    if (this.nearElevator) {
      this.nearElevator = false;
      this.callbacks.onNearElevator?.(false);
    }
    this.callbacks.onElevatorFloorChange?.('Piano 4 · Galleria MVCCA');
    if (this.elevatorSignCanvas && this.elevatorSignTex) {
      drawElevatorSignCanvas(
        this.elevatorSignCanvas,
        'PIANO 4 · GALLERIA MVCCA',
        'PORTE IN CHIUSURA · DISCESA VERSO LA STRADA',
        true
      );
      this.elevatorSignTex.needsUpdate = true;
    }
  }

  private stepMovement(dt: number): void {
    const sea = classifySeaState(this.weather?.windSpeedKmh ?? 10);
    this.oceanUniforms.uWavePhase.value += dt * sea.waveSpeed;
    if (this.vistaFerrisWheel) {
      this.vistaFerrisWheel.rotation.x = this.elapsed * 0.25;
    }

    // Natural multi-room museum promenade & artwork admiration for 20th-century visitors
    updateMuseumVisitors(this.visitors, dt, this.elapsed, this.colliders);
    this.stepRemoteVisitors(dt);

    if (this.exitTriggered) return;

    if (this.elevatorActive) {
      const frac = Math.min(1, (performance.now() - this.elevatorStartMs) / 950);
      // Close sliding doors smoothly
      this.elevatorDoorOpen = Math.max(0, 1 - frac * 3.2);
      if (this.elevatorDoorL && this.elevatorDoorR) {
        const shift = 0.92 + this.elevatorDoorOpen * 0.95;
        this.elevatorDoorL.position.x = -shift;
        this.elevatorDoorR.position.x = shift;
      }

      // Guide player inside panoramic cabin looking out South over Chiusi vista
      this.pos.x += (0 - this.pos.x) * Math.min(1, dt * 8 + 0.22);
      this.pos.z += (21.65 - this.pos.z) * Math.min(1, dt * 8 + 0.22);
      const yawDiff = Math.atan2(Math.sin(Math.PI - this.yaw), Math.cos(Math.PI - this.yaw));
      this.yaw += yawDiff * Math.min(1, dt * 7 + 0.22);
      this.pitch += (-0.14 - this.pitch) * Math.min(1, dt * 7 + 0.22);

      const cabinY = -frac * 4.2;
      this.pos.y = 1.72 + cabinY;
      if (this.elevatorCabinGroup) {
        this.elevatorCabinGroup.position.y = cabinY;
      }

      const floorNames = [
        'Piano 4 · Galleria MVCCA',
        'Piano 3 · Lab Grafica',
        'Piano 2 · Aula Magna',
        'Piano 1 · Chiostro Chiusi',
        'Piano 0 · Uscita Strada',
      ];
      const nextFloorIdx = Math.min(floorNames.length - 1, Math.floor(frac * floorNames.length));
      if (nextFloorIdx !== this.elevatorFloorIdx) {
        this.elevatorFloorIdx = nextFloorIdx;
        const label = floorNames[nextFloorIdx];
        this.callbacks.onElevatorFloorChange?.(label);
        if (this.elevatorSignCanvas && this.elevatorSignTex) {
          drawElevatorSignCanvas(
            this.elevatorSignCanvas,
            label.toUpperCase(),
            'DISCESA ASCENSORE PANORAMICO IN CORSO...',
            true
          );
          this.elevatorSignTex.needsUpdate = true;
        }
      }

      this.syncCamera();
      if (frac >= 1) {
        this.exitTriggered = true;
        this.callbacks.onElevatorFloorChange?.(null);
        this.callbacks.onExitMuseum();
      }
      return;
    }

    if (this.modalOpen) return;

    let fwd = 0;
    let strafe = 0;
    if (this.keys.has('w') || this.keys.has('arrowup')) fwd += 1;
    if (this.keys.has('s') || this.keys.has('arrowdown')) fwd -= 1;
    if (this.keys.has('a') || this.keys.has('arrowleft')) strafe -= 1;
    if (this.keys.has('d') || this.keys.has('arrowright')) strafe += 1;

    if (!this.pointerDown && (Math.abs(this.camVelYaw) > 0.0005 || Math.abs(this.camVelPitch) > 0.0005)) {
      this.yaw += this.camVelYaw * dt;
      this.pitch = THREE.MathUtils.clamp(
        this.pitch + this.camVelPitch * dt,
        -MUSEUM_PITCH_LIMIT,
        MUSEUM_PITCH_LIMIT
      );
      const damp = Math.exp(-MUSEUM_INERTIA_DAMP * dt);
      this.camVelYaw *= damp;
      this.camVelPitch *= damp;
    }

    // Smooth low-pass filter on gyroscope head-look offset (no hand micro-jitter)
    const gyroLerp = Math.min(1, dt * (this.gyroLookEnabled ? 9.5 : 8.0));
    const gyroYawDiff = wrapAngleRad(this.gyroTargetYaw - this.gyroSmoothYaw);
    this.gyroSmoothYaw = wrapAngleRad(this.gyroSmoothYaw + gyroYawDiff * gyroLerp);
    this.gyroSmoothPitch += (this.gyroTargetPitch - this.gyroSmoothPitch) * gyroLerp;

    // Gentle inertial glide on joypad for a soft, contemplative museum stroll
    const joyLerp = Math.min(1, dt * 7.5);
    this.smoothJoyThrottle += (this.joyThrottle - this.smoothJoyThrottle) * joyLerp;
    this.smoothJoySteer += (this.joySteer - this.smoothJoySteer) * joyLerp;
    if (Math.abs(this.joyThrottle) < 0.01 && Math.abs(this.smoothJoyThrottle) < 0.01) {
      this.smoothJoyThrottle = 0;
    }
    if (Math.abs(this.joySteer) < 0.01 && Math.abs(this.smoothJoySteer) < 0.01) {
      this.smoothJoySteer = 0;
    }

    let usingJoypadWalk = false;
    if (fwd === 0 && Math.abs(this.smoothJoyThrottle) > 0.03) {
      fwd = this.smoothJoyThrottle;
      usingJoypadWalk = true;
    }
    if (Math.abs(this.smoothJoySteer) > 0.03) {
      this.yaw -= this.smoothJoySteer * MUSEUM_JOYPAD_TURN_SPEED * dt;
    }

    const effectiveYaw = this.yaw + this.gyroSmoothYaw;

    if (fwd !== 0 || strafe !== 0) {
      const baseSpeed = usingJoypadWalk ? MUSEUM_WALK_SPEED_JOYPAD : MUSEUM_WALK_SPEED_KEYBOARD;
      const moveLen = Math.hypot(fwd, strafe);
      const normFactor = moveLen > 1 ? 1 / moveLen : 1;
      const speed = baseSpeed * normFactor * dt;
      const sinY = Math.sin(effectiveYaw);
      const cosY = Math.cos(effectiveYaw);
      const moveX = (-sinY * fwd + cosY * strafe) * speed;
      const moveZ = (-cosY * fwd - sinY * strafe) * speed;

      const nx = THREE.MathUtils.clamp(this.pos.x + moveX, -this.ROOM_HALF_X + 0.55, this.ROOM_HALF_X - 0.55);
      const nz = THREE.MathUtils.clamp(this.pos.z + moveZ, this.northBoundZ + 0.65, this.ELEVATOR_BACK_Z);

      let blockedX = false;
      let blockedZ = false;
      for (const c of this.colliders) {
        if (nx > c.minX && nx < c.maxX && this.pos.z > c.minZ && this.pos.z < c.maxZ) blockedX = true;
        if (this.pos.x > c.minX && this.pos.x < c.maxX && nz > c.minZ && nz < c.maxZ) blockedZ = true;
      }
      for (const v of this.visitors) {
        if (Math.hypot(nx - v.group.position.x, this.pos.z - v.group.position.z) < 0.65) blockedX = true;
        if (Math.hypot(this.pos.x - v.group.position.x, nz - v.group.position.z) < 0.65) blockedZ = true;
      }
      if (!blockedX) this.pos.x = nx;
      if (!blockedZ) this.pos.z = nz;

      // Stepping into the Panoramic Glass Elevator Cabin starts smooth Piano 4 -> Piano 0 descent
      if (this.pos.z > this.ATRIUM_MAX_Z + 0.15 && Math.abs(this.pos.x) < 1.75) {
        this.triggerElevatorExit();
        return;
      }
    }

    // Smooth sliding doors open when approaching elevator portal
    const targetOpen = this.pos.z > 15.0 ? 1 : 0.12;
    this.elevatorDoorOpen += (targetOpen - this.elevatorDoorOpen) * Math.min(1, dt * 6);
    if (this.elevatorDoorL && this.elevatorDoorR) {
      const shift = 0.92 + this.elevatorDoorOpen * 0.95;
      this.elevatorDoorL.position.x = -shift;
      this.elevatorDoorR.position.x = shift;
    }

    const isNearElev = this.pos.z > 17.6 && Math.abs(this.pos.x) < 3.4;
    if (isNearElev !== this.nearElevator) {
      this.nearElevator = isNearElev;
      this.callbacks.onNearElevator?.(isNearElev);
    }

    this.syncCamera();

    this.nearEmitAccum += dt;
    if (this.nearEmitAccum >= 0.14) {
      this.nearEmitAccum = 0;
      const near = this.findNearestArtwork();
      const nextId = near ? near.id : null;
      if (nextId !== this.lastNearId) {
        this.lastNearId = nextId;
        this.callbacks.onNearArtwork(near);
      }
    }
  }

  private syncCamera(): void {
    this.camera.position.copy(this.pos);
    const effectiveYaw = this.yaw + this.gyroSmoothYaw;
    const effectivePitch = THREE.MathUtils.clamp(
      this.pitch + this.gyroSmoothPitch,
      -MUSEUM_PITCH_LIMIT,
      MUSEUM_PITCH_LIMIT
    );
    this.camera.rotation.set(effectivePitch, effectiveYaw, 0, 'YXZ');
  }

  private renderFrame(): void {
    if (!this.isSoftwareGl && this.timeMode !== 'day' && this.timeMode !== 'dawn' && this.composer) {
      this.composer.render();
    } else {
      this.renderer.render(this.scene, this.camera);
    }
  }

  private afterDraw(cb: () => void): void {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.disposed) {
        if (sync) gl.deleteSync(sync);
        return;
      }
      const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 95);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private startLoop(): void {
    const tick = () => {
      if (this.disposed) return;
      const now = performance.now();
      const dt = Math.min((now - this.lastTime) / 1000, 0.05);
      this.lastTime = now;
      this.elapsed += dt;

      this.stepMovement(dt);
      this.renderFrame();

      if (this.isSoftwareGl) {
        this.afterDraw(tick);
      } else {
        this.frameId = requestAnimationFrame(tick);
      }
    };

    if (this.isSoftwareGl) {
      this.afterDraw(tick);
    } else {
      this.frameId = requestAnimationFrame(tick);
    }
  }

  public getPlayerPose(): { x: number; y: number; z: number; yaw: number } {
    return {
      x: this.pos.x,
      y: this.pos.y,
      z: this.pos.z,
      yaw: this.yaw,
    };
  }

  public setShowRemotePlayers(show: boolean): void {
    this.showRemotePlayers = show;
    for (const rv of this.remoteVisitors.values()) {
      rv.rig.group.visible = show;
      rv.nameSprite.visible = show;
      if (!show) rv.bubbleSprite.visible = false;
    }
  }

  public upsertRemoteVisitor(pose: RemotePlayerPose): void {
    if (pose.zone !== 'museum') {
      this.removeRemoteVisitor(pose.id);
      return;
    }
    const hexStr = normalizeShirtColor(pose.shirtColor);
    const outfitHex = parseInt(hexStr.replace('#', ''), 16) || 0xff48b0;
    let entry = this.remoteVisitors.get(pose.id);
    if (entry && entry.colorHex !== outfitHex) {
      this.removeRemoteVisitor(pose.id);
      entry = undefined;
    }
    if (!entry) {
      let hash = 0;
      for (let i = 0; i < pose.id.length; i++) hash = (hash * 31 + pose.id.charCodeAt(i)) | 0;
      const rig = createRemoteVisitorAvatar(outfitHex, Math.abs(hash));
      rig.group.position.set(pose.x, 0, pose.z);
      rig.group.rotation.y = pose.yaw + Math.PI;
      rig.group.visible = this.showRemotePlayers;
      this.scene.add(rig.group);

      const nameSprite = createNicknameSprite(pose.nickname, hexStr);
      nameSprite.position.set(0, 2.08, 0);
      nameSprite.scale.set(1.9, 0.44, 1);
      nameSprite.visible = this.showRemotePlayers;
      rig.group.add(nameSprite);

      const bubbleSprite = createSpeechBubbleSprite('');
      bubbleSprite.position.set(0, 2.58, 0);
      bubbleSprite.scale.set(2.4, 0.72, 1);
      bubbleSprite.visible = false;
      rig.group.add(bubbleSprite);

      entry = {
        rig,
        nameSprite,
        bubbleSprite,
        targetX: pose.x,
        targetZ: pose.z,
        targetYaw: pose.yaw + Math.PI,
        curX: pose.x,
        curZ: pose.z,
        curYaw: pose.yaw + Math.PI,
        stridePhase: 0,
        bubbleTimer: 0,
        colorHex: outfitHex,
        nickname: pose.nickname,
      };
      this.remoteVisitors.set(pose.id, entry);
    } else if (entry.nickname !== pose.nickname) {
      entry.nickname = pose.nickname;
      entry.rig.group.remove(entry.nameSprite);
      disposeSprite(entry.nameSprite);
      const nextSprite = createNicknameSprite(pose.nickname, hexStr);
      nextSprite.position.set(0, 2.08, 0);
      nextSprite.scale.set(1.9, 0.44, 1);
      nextSprite.visible = this.showRemotePlayers;
      entry.rig.group.add(nextSprite);
      entry.nameSprite = nextSprite;
    }

    entry.targetX = pose.x;
    entry.targetZ = pose.z;
    entry.targetYaw = pose.yaw + Math.PI;
  }

  public removeRemoteVisitor(id: string): void {
    const entry = this.remoteVisitors.get(id);
    if (!entry) return;
    this.scene.remove(entry.rig.group);
    disposeSprite(entry.nameSprite);
    disposeSprite(entry.bubbleSprite);
    this.remoteVisitors.delete(id);
  }

  public showRemoteVisitorBubble(id: string, text: string): void {
    const entry = this.remoteVisitors.get(id);
    if (!entry || !this.showRemotePlayers) return;
    updateSpeechBubbleSprite(entry.bubbleSprite, text);
    entry.bubbleTimer = 4.6;
  }

  private stepRemoteVisitors(dt: number): void {
    const lerpK = Math.min(1, dt * 10);
    for (const rv of this.remoteVisitors.values()) {
      const dx = rv.targetX - rv.curX;
      const dz = rv.targetZ - rv.curZ;
      const dist = Math.hypot(dx, dz);
      rv.curX += dx * lerpK;
      rv.curZ += dz * lerpK;
      rv.curYaw = lerpAngleYaw(rv.curYaw, rv.targetYaw, lerpK);

      rv.rig.group.position.set(rv.curX, 0, rv.curZ);
      rv.rig.group.rotation.y = rv.curYaw;
      rv.rig.group.visible = this.showRemotePlayers;

      if (dist > 0.035) {
        rv.stridePhase += dt * 11;
        const swing = Math.sin(rv.stridePhase);
        rv.rig.legL.rotation.x = swing * 0.45;
        rv.rig.legR.rotation.x = -swing * 0.45;
        rv.rig.armL.rotation.x = -swing * 0.35;
        rv.rig.armR.rotation.x = swing * 0.35;
        rv.rig.body.position.y = Math.abs(swing) * 0.025;
      } else {
        rv.rig.legL.rotation.x *= Math.exp(-9 * dt);
        rv.rig.legR.rotation.x *= Math.exp(-9 * dt);
        rv.rig.armL.rotation.x *= Math.exp(-9 * dt);
        rv.rig.armR.rotation.x *= Math.exp(-9 * dt);
        rv.rig.body.position.y *= Math.exp(-9 * dt);
      }

      if (rv.bubbleTimer > 0) {
        rv.bubbleTimer = Math.max(0, rv.bubbleTimer - dt);
        rv.bubbleSprite.visible = this.showRemotePlayers && rv.bubbleTimer > 0;
      }
    }
  }

  public dispose(): void {
    this.disposed = true;
    for (const id of Array.from(this.remoteVisitors.keys())) {
      this.removeRemoteVisitor(id);
    }
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.onBlur);
    window.removeEventListener('resize', this.onResize);
    this.renderer.domElement.removeEventListener('pointerdown', this.onPointerDown);
    this.renderer.domElement.removeEventListener('lostpointercapture', this.onPointerUp);
    window.removeEventListener('pointermove', this.onPointerMove);
    window.removeEventListener('pointerup', this.onPointerUp);
    window.removeEventListener('pointercancel', this.onPointerUp);
    this.renderer.dispose();
    if (this.renderer.domElement.parentElement === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
