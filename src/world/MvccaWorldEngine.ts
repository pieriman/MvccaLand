import * as THREE from 'three';
import * as CANNON from 'cannon-es';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import {
  CrystalState,
  GameId,
  GarageConfig,
  MvccaConfig,
  ThemeStyle,
  TimeMode,
  WorldHudSnapshot,
} from '../types/config';
import {
  BLOCCO_MONOLITH_POS,
  GOKART_UNDERPASS,
  LUNA_PARK_POS,
  NORTH_BEACH_RAMP,
  PARKING_POS,
  PIANO_ZONE_POS,
  RISO_ZONE_POS,
  SCHOOL_HEIGHT,
  SCHOOL_POS,
  TUNNEL_CEILING_Y,
  TUNNEL_FLOOR_Y,
  WATER_LEVEL,
  bridgeDeckInfoAt,
  getNearestSafeShore,
  getSurfaceType,
  gokartUnderpassFloorY,
  groundHeightAt,
  isInBloccoCreativoSeaZone,
  isNearSchoolParking,
  isPointInGokartUnderpass,
  isPointInTunnel,
  isPointInUnderpassBoostZone,
  isPointInWater,
  isPointOnAnyRamp,
  islandCoastRadius,
  roadSurfaceHeightAt,
  tunnelFloorHeightAt,
} from './terrainMath';
import {
  BOLLARD_HIT_RADIUS_M,
  BOLLARD_PENALTY_DURATION_S,
  CAR_MAX_CRUISE_SPEED_MS,
  UNDERPASS_BOOST_SPEED_MS,
  clampVerticalVelocitySpike,
  computeElectricDriveForce,
  computeSpeedSensitiveMaxSteer,
  computeWheelDownforce,
  computeWheelFrictionSlip,
  nextStreetLampColor,
  resolveVehicleMaxSpeedKmh,
  stabilizeHighSpeedYawRate,
  stepApexBollardPhysics,
  triggerApexBollardHit,
} from './vehiclePhysics';
import { stepProgressiveSteering } from './controlCurves';
import { RALLY_HEX, RISO_HEX, setInkEdgesVisible } from './materials';
import { buildTerrainAndNature, TerrainBuildResult, TreeRig } from './terrainBuilder';
import { buildSchoolComplex, SchoolBuildResult } from './schoolBuilder';
import { buildLandmarksAndProps, LandmarksBuildResult, PoleRig } from './landmarksBuilder';
import { InflatablesBuildResult, buildRoundaboutInflatables } from './inflatablesBuilder';
import { LandingObstacle, resolveSafeLandingPoint } from './landingSafety';
import { normalizeShirtColor } from '../utils/shirtPalette';
import { buildWildlifeSystem, WildlifeSystem } from './wildlifeBuilder';
import { buildVehicleVisual, VehicleVisualRig } from './vehicleBuilder';
import { buildMvccaHelicopter, HelicopterRig } from './helicopterBuilder';
import { audioSynth } from './audioSynth';
import { ChiusiWeather, classifySeaState } from '../services/weatherService';
import {
  GOKART_TOTAL_SECTORS,
  GOKART_TRACK_Y,
  LapTrackerState,
  createLapTrackerState,
  distanceToGokartTrack,
  getSurfaceSpeedMultiplier,
  stepLapTracker,
} from './gokartTrack';
import {
  AiKartState,
  applyPlayerBumpToKart,
  createAiKartsState,
  stepGokartAi,
} from './gokartAi';
import { AiKartVisualRig, buildAiKartVisual } from './gokartBuilder';
import {
  FOOTBALL_BALL_COLORS,
  FOOTBALL_PITCH,
  detectFootballGoal,
  pickNextBallColor,
} from './footballPitch';
import { MultiplayerBallEvent, RemotePlayerPose } from '../types/multiplayer';
import {
  createNicknameSprite,
  createSpeechBubbleSprite,
  disposeSprite,
  lerpAngleYaw,
  updateSpeechBubbleSprite,
} from './nameplateBuilder';
import { VEHICLE_COLORS } from '../services/configService';

export interface EngineCallbacks {
  onHudUpdate: (snap: WorldHudSnapshot) => void;
  onTriggerGame: (gameId: GameId) => void;
  onCollectCrystal: (crystalId: number) => void;
  onGokartLapComplete?: (
    lapMs: number,
    isNewBest: boolean,
    coinsAwarded: number,
    bestLapMs: number | null
  ) => void;
  onGokartLapInvalid?: (missingSectors: number) => void;
  onLimiterStateChange?: (limiterActive: boolean) => void;
  onFootballGoal?: (side: 'west' | 'east', nextColorHex: number, isRemote?: boolean) => void;
  onLocalHorn?: (x: number, y: number, z: number) => void;
}

export class MvccaWorldEngine {
  private container: HTMLElement;
  private config: MvccaConfig;
  private callbacks: EngineCallbacks;
  private isSoftwareGl: boolean;

  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private composer: EffectComposer | null = null;
  private bloomPass: UnrealBloomPass | null = null;
  private world: CANNON.World;

  private hemiLight: THREE.HemisphereLight;
  private sunLight: THREE.DirectionalLight;
  private sunLightOffset = new THREE.Vector3(80, 110, 65);
  private starField: THREE.Points;
  private celestialDisc!: THREE.Mesh;
  private celestialMat!: THREE.MeshBasicMaterial;

  private rainMesh!: THREE.InstancedMesh;
  private rainDrops: { x: number; y: number; z: number; speed: number }[] = [];
  private weather: ChiusiWeather | null = null;

  private terrain!: TerrainBuildResult;
  private school!: SchoolBuildResult;
  private landmarks!: LandmarksBuildResult;
  private inflatables!: InflatablesBuildResult;
  private wildlife!: WildlifeSystem;
  private helicopter!: HelicopterRig;
  private vehicleVisual!: VehicleVisualRig;
  private landingObstacles: LandingObstacle[] = [];

  private chassisBody!: CANNON.Body;
  private vehicle!: CANNON.RaycastVehicle;
  private wheelBodies: CANNON.Body[] = [];

  // Ink Trail Ring Buffer (RISO mode)
  private trailMesh!: THREE.InstancedMesh;
  private trailIndex = 0;
  private readonly TRAIL_CAP = 220;
  private lastTrailPos = new THREE.Vector3();

  // Drift Dust Puff Pool (RALLY mode)
  private dustMesh!: THREE.InstancedMesh;
  private dustState: { x: number; y: number; z: number; vx: number; vy: number; vz: number; life: number; maxLife: number }[] = [];
  private dustCursor = 0;
  private dustCooldown = 0;
  private lastSteerInput = 0;

  // Gentle acceleration & Reward perks
  private throttleRamp = 0;
  private currentHasThrottle = false;
  private boostUnlocked = false;
  private confettiTrailUnlocked = false;
  private turboActiveTimer = 0;
  private turboCooldownTimer = 0;

  // 4 Autonomous Racing AI Go-Karts
  private aiKarts: AiKartState[] = [];
  private aiKartRigs: AiKartVisualRig[] = [];

  // Splash & Thrown Ball Pool
  private splashParticles!: THREE.InstancedMesh;
  private splashState: { x: number; y: number; z: number; vx: number; vy: number; vz: number; life: number }[] = [];
  private thrownBalls: { mesh: THREE.Mesh; body: CANNON.Body; life: number }[] = [];

  // Input & Controls
  private keys = new Set<string>();
  private joySteer = 0;
  private joyThrottle = 0;
  private joyIsDigital = false;
  private steerRamp = 0;
  private gyroSteer = 0;
  private gyroEnabled = false;
  private lastLimiterActive = true;
  private bogWobblePhase = 0;

  // Camera Orbit State (pointerId-isolated for multitouch + rotational inertia)
  private orbitYawOffset = 0;
  private orbitPitch = 0.28;
  private isDraggingCam = false;
  private camPointerId: number | null = null;
  private camVelYaw = 0;
  private camVelPitch = 0;
  private orbitIdleTimer = 0;
  private lastPointerX = 0;
  private lastPointerY = 0;
  private currentCamPos = new THREE.Vector3(0, 20, 120);
  private currentCamLook = new THREE.Vector3(0, 4, 80);

  private groundPhysMat!: CANNON.Material;
  private chassisPhysMat!: CANNON.Material;
  private visualChassisY = 0;

  private bodyToTree = new Map<CANNON.Body, TreeRig>();
  private bodyToPole = new Map<CANNON.Body, PoleRig>();
  private bodyToMaterial = new Map<CANNON.Body, 'wood' | 'metal' | 'plastic' | 'rubber'>();
  private canBodies = new Set<CANNON.Body>();

  // Go-Kart Lap Timer State
  private lapTracker: LapTrackerState;
  private prevCarX = -26;
  private prevCarZ = 142;

  // Tree Surprise Effects (bouncy balls, flapping birds, floating balloons)
  private treeEffects: (
    | {
        kind: 'ball';
        group: THREE.Group;
        x: number;
        y: number;
        z: number;
        vx: number;
        vy: number;
        vz: number;
        bounces: number;
        life: number;
      }
    | {
        kind: 'bird';
        group: THREE.Group;
        leftWing: THREE.Mesh;
        rightWing: THREE.Mesh;
        x: number;
        y: number;
        z: number;
        vx: number;
        vy: number;
        vz: number;
        phase: number;
        life: number;
      }
    | {
        kind: 'balloon';
        group: THREE.Group;
        x: number;
        y: number;
        z: number;
        vx: number;
        vy: number;
        vz: number;
        phase: number;
        life: number;
      }
  )[] = [];

  // Shared geometries for tree surprises (no per-hit geometry leaks)
  private sharedBallGeo = new THREE.SphereGeometry(0.34, 10, 8);
  private sharedBirdBodyGeo = new THREE.ConeGeometry(0.14, 0.48, 6);
  private sharedWingGeo = new THREE.PlaneGeometry(0.55, 0.22);
  private sharedBalloonSphereGeo = new THREE.SphereGeometry(0.42, 12, 10);
  private sharedBalloonStarGeo: THREE.ExtrudeGeometry;
  private sharedBalloonStringGeo = new THREE.CylinderGeometry(0.012, 0.012, 0.95, 5);
  private sharedBalloonHeartGeo: THREE.ExtrudeGeometry;

  // Night Fireworks Instanced Pool
  private fireworkMesh!: THREE.InstancedMesh;
  private fireworkParticles: {
    x: number;
    y: number;
    z: number;
    vx: number;
    vy: number;
    vz: number;
    life: number;
    maxLife: number;
    color: THREE.Color;
    isRocket: boolean;
    targetY: number;
  }[] = [];
  private fireworkTimer = 0.8;

  // Ferris Wheel Ride Camera State
  private ridingFerris = false;
  private ferrisLookYaw = Math.PI * 0.72;
  private ferrisLookPitch = -0.04;

  // State Flags
  private mode: 'title' | 'playing' | 'modal' = 'title';
  private timeMode: TimeMode = 'day';
  private themeStyle: ThemeStyle = 'riso';
  private garage: GarageConfig;
  private collectedCrystals = new Set<number>();

  // Helicopter Rescue / Airlift State
  private heliPhase: 'idle' | 'approach' | 'carry' | 'depart' = 'idle';
  private heliTimer = 0;
  private heliStartPos = new THREE.Vector3();
  private heliTargetPos = new THREE.Vector3();
  private heliTargetYaw: number | null = null;
  private waterCooldown = 0;
  private bollardPenaltyTimer = 0;
  private boingCooldown = 0;
  private cowCooldown = 0;
  private duckCooldown = 0;
  private activePianoKeyIdx = -1;

  // Football Pitch Goal Celebration & 6-Color Ball Respawn
  private ballColorHex = FOOTBALL_BALL_COLORS[0];
  private pendingBallColorHex = FOOTBALL_BALL_COLORS[1];
  private goalPhase: 'active' | 'celebrating' | 'dropping' = 'active';
  private goalTimer = 0;
  private goalBurstMesh!: THREE.InstancedMesh;
  private goalBurstParticles: {
    x: number;
    y: number;
    z: number;
    vx: number;
    vy: number;
    vz: number;
    life: number;
    maxLife: number;
    color: THREE.Color;
  }[] = [];

  // Horn & Remote Multiplayer Players (Island)
  private hornFlashTimer = 0;
  private showRemotePlayers = true;
  private remoteVehicles = new Map<
    string,
    {
      rig: VehicleVisualRig;
      nameSprite: THREE.Sprite;
      bubbleSprite: THREE.Sprite;
      targetX: number;
      targetY: number;
      targetZ: number;
      targetYaw: number;
      curX: number;
      curY: number;
      curZ: number;
      curYaw: number;
      speedMs: number;
      wheelSpin: number;
      bubbleTimer: number;
      hornFlashTimer: number;
      bumpCooldown: number;
      nickname: string;
      vehicle: GarageConfig['vehicle'];
      color: string;
      shirtColor: string;
      hat: GarageConfig['hat'];
    }
  >();

  // Loop & Scratch Math
  private frameId = 0;
  private disposed = false;
  private paused = false;
  private lastTime = performance.now();
  private elapsed = 0;
  private hudEmitAccum = 0;

  private readonly _dummy = new THREE.Object3D();
  private readonly _v1 = new THREE.Vector3();
  private readonly _v2 = new THREE.Vector3();
  private readonly _q1 = new THREE.Quaternion();

  constructor(
    container: HTMLElement,
    config: MvccaConfig,
    initialGarage: GarageConfig,
    initialTimeMode: TimeMode,
    initialThemeStyle: ThemeStyle,
    initialCrystals: CrystalState,
    callbacks: EngineCallbacks
  ) {
    this.container = container;
    this.config = config;
    this.garage = initialGarage;
    this.timeMode = initialTimeMode;
    this.themeStyle = initialThemeStyle;
    this.callbacks = callbacks;
    initialCrystals.collectedIds.forEach((id) => this.collectedCrystals.add(id));

    let savedBestLap: number | null = null;
    try {
      const raw = window.localStorage.getItem('mvcca_gokart_best_lap_ms');
      if (raw) {
        const parsed = Number(raw);
        if (Number.isFinite(parsed) && parsed >= 10_000) savedBestLap = parsed;
      }
    } catch {
      // ignore storage errors
    }
    this.lapTracker = createLapTrackerState(savedBestLap);

    this.isSoftwareGl = (() => {
      const gl = document.createElement('canvas').getContext('webgl2');
      if (!gl) return true;
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
      const gpu = String(gl.getParameter(param));
      gl.getExtension('WEBGL_lose_context')?.loseContext();
      return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
    })();

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: this.isSoftwareGl,
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.0;
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(container.clientWidth || window.innerWidth, container.clientHeight || window.innerHeight);
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0xeaf4fa);
    this.scene.fog = new THREE.FogExp2(0xeaf4fa, 0.0026);

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();

    const aspect = (container.clientWidth || window.innerWidth) / (container.clientHeight || window.innerHeight);
    this.camera = new THREE.PerspectiveCamera(58, aspect, 0.4, 1200);
    this.camera.position.copy(this.currentCamPos);

    // Lighting
    this.hemiLight = new THREE.HemisphereLight(0xdaf0ff, 0xe8d9b5, 0.85);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight(0xfff5e0, 1.35);
    this.sunLight.position.copy(this.sunLightOffset);
    this.sunLight.castShadow = !this.isSoftwareGl;
    if (!this.isSoftwareGl) {
      this.sunLight.shadow.mapSize.set(1024, 1024);
      const d = 140;
      this.sunLight.shadow.camera.left = -d;
      this.sunLight.shadow.camera.right = d;
      this.sunLight.shadow.camera.top = d;
      this.sunLight.shadow.camera.bottom = -d;
      this.sunLight.shadow.camera.near = 10;
      this.sunLight.shadow.camera.far = 360;
      this.sunLight.shadow.bias = -0.0005;
      this.sunLight.shadow.normalBias = 0.02;
    }
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);

    // Night Starfield & Celestial Sun/Moon Disc
    this.starField = this.buildStarField();
    this.scene.add(this.starField);

    this.celestialMat = new THREE.MeshBasicMaterial({ color: 0xffdf78, fog: false });
    this.celestialDisc = new THREE.Mesh(new THREE.SphereGeometry(11, 20, 16), this.celestialMat);
    this.celestialDisc.position.set(160, 210, 130);
    this.scene.add(this.celestialDisc);

    const heartShape = new THREE.Shape();
    heartShape.moveTo(0, 0.14);
    heartShape.bezierCurveTo(0, 0.32, -0.26, 0.32, -0.26, 0.08);
    heartShape.bezierCurveTo(-0.26, -0.12, 0, -0.24, 0, -0.34);
    heartShape.bezierCurveTo(0, -0.24, 0.26, -0.12, 0.26, 0.08);
    heartShape.bezierCurveTo(0.26, 0.32, 0, 0.32, 0, 0.14);
    this.sharedBalloonHeartGeo = new THREE.ExtrudeGeometry(heartShape, { depth: 0.18, bevelEnabled: false });
    this.sharedBalloonHeartGeo.center();

    // 5-pointed star balloon geometry
    const starShape = new THREE.Shape();
    for (let i = 0; i < 10; i++) {
      const r = i % 2 === 0 ? 0.44 : 0.2;
      const a = (i / 10) * Math.PI * 2 - Math.PI / 2;
      const sx = Math.cos(a) * r;
      const sy = Math.sin(a) * r;
      if (i === 0) starShape.moveTo(sx, sy);
      else starShape.lineTo(sx, sy);
    }
    starShape.closePath();
    this.sharedBalloonStarGeo = new THREE.ExtrudeGeometry(starShape, { depth: 0.16, bevelEnabled: false });
    this.sharedBalloonStarGeo.center();

    // Physics World (zero bounce on ground so vehicle chassis glides cleanly without micro-hopping)
    this.world = new CANNON.World({
      gravity: new CANNON.Vec3(0, -18, 0),
    });
    this.world.broadphase = new CANNON.SAPBroadphase(this.world);
    (this.world.solver as CANNON.GSSolver).iterations = 10;
    this.world.defaultContactMaterial.friction = 0.35;
    this.world.defaultContactMaterial.restitution = 0.0;

    this.groundPhysMat = new CANNON.Material('ground');
    this.chassisPhysMat = new CANNON.Material('chassis');
    this.world.addContactMaterial(
      new CANNON.ContactMaterial(this.groundPhysMat, this.chassisPhysMat, {
        friction: 0.35,
        restitution: 0.0,
        contactEquationStiffness: 1e7,
        contactEquationRelaxation: 5,
      })
    );

    // Build World Layers
    this.terrain = buildTerrainAndNature(this.renderer, this.isSoftwareGl);
    this.scene.add(this.terrain.group);
    this.terrain.heightfieldBody.material = this.groundPhysMat;
    this.world.addBody(this.terrain.heightfieldBody);
    this.terrain.tunnelColliders.forEach((b) => {
      b.material = this.groundPhysMat;
      this.world.addBody(b);
    });
    this.terrain.treeRigs.forEach((tr) => {
      tr.collider.material = this.groundPhysMat;
      this.world.addBody(tr.collider);
      this.bodyToTree.set(tr.collider, tr);
    });

    this.school = buildSchoolComplex(this.renderer, this.isSoftwareGl);
    this.scene.add(this.school.group);
    this.school.colliders.forEach((b) => {
      b.material = this.groundPhysMat;
      this.world.addBody(b);
    });

    this.landmarks = buildLandmarksAndProps(this.renderer, this.config, this.isSoftwareGl);
    this.scene.add(this.landmarks.group);
    this.landmarks.staticColliders.forEach((b) => {
      b.material = this.groundPhysMat;
      this.world.addBody(b);
    });
    this.landmarks.rubberColliders.forEach((rb) => {
      rb.material = this.groundPhysMat;
      this.world.addBody(rb);
      this.bodyToMaterial.set(rb, 'rubber');
    });
    this.landmarks.poleRigs.forEach((pr) => {
      pr.collider.material = this.groundPhysMat;
      this.world.addBody(pr.collider);
      this.bodyToPole.set(pr.collider, pr);
    });
    this.landmarks.bowlingPins.forEach((p) => {
      this.world.addBody(p.body);
      this.bodyToMaterial.set(p.body, 'plastic');
    });
    this.landmarks.cans.forEach((c) => {
      this.world.addBody(c.body);
      this.bodyToMaterial.set(c.body, 'metal');
      this.canBodies.add(c.body);
    });
    this.landmarks.rallyPhysicsProps.forEach((rp) => {
      this.world.addBody(rp.body);
      if (rp.body.shapes[0] instanceof CANNON.Cylinder) {
        this.bodyToMaterial.set(rp.body, 'plastic');
      } else if (rp.body.mass >= 5) {
        this.bodyToMaterial.set(rp.body, 'rubber');
      } else {
        this.bodyToMaterial.set(rp.body, 'wood');
      }
    });
    this.world.addBody(this.landmarks.giantBall.body);
    this.bodyToMaterial.set(this.landmarks.giantBall.body, 'rubber');

    // Hide already-collected crystals
    this.landmarks.crystals.forEach((c) => {
      c.mesh.visible = !this.collectedCrystals.has(c.id);
    });

    this.inflatables = buildRoundaboutInflatables(this.isSoftwareGl);
    this.scene.add(this.inflatables.group);
    this.inflatables.staticColliders.forEach((b) => {
      b.material = this.groundPhysMat;
      this.world.addBody(b);
    });

    const lx = LUNA_PARK_POS.x;
    const lz = LUNA_PARK_POS.z;
    const rx = RISO_ZONE_POS.x;
    const rz = RISO_ZONE_POS.z;
    const px = PIANO_ZONE_POS.x;
    const pz = PIANO_ZONE_POS.z;
    const goalHalfX = FOOTBALL_PITCH.lengthX * 0.5 + FOOTBALL_PITCH.goalDepth * 0.5;
    this.landingObstacles = [
      { id: 'school_main', x: SCHOOL_POS.x, z: SCHOOL_POS.z, radius: 19.5 },
      { id: 'ferris_tower', x: lx + 18, z: lz - 15, radius: 9.5 },
      { id: 'kiosk_ghigliottina', x: lx - 19, z: lz - 11, radius: 4.0 },
      { id: 'kiosk_ruota', x: lx - 20, z: lz + 9, radius: 4.0 },
      { id: 'kiosk_chianine', x: lx - 4, z: lz + 22, radius: 4.0 },
      { id: 'kiosk_slot', x: lx + 14, z: lz + 18, radius: 4.0 },
      { id: 'bowling_lane', x: lx - 4, z: lz - 19, radius: 8.6 },
      { id: 'cans_table', x: lx + 17, z: lz + 5, radius: 3.8 },
      { id: 'giant_riso', x: rx - 6, z: rz, radius: 8.4 },
      { id: 'terminal_enigma', x: rx - 15.5, z: rz, radius: 3.0 },
      { id: 'omni_totem', x: px + 16.5, z: pz - 2.5, radius: 3.0 },
      { id: 'goal_west', x: FOOTBALL_PITCH.centerX - goalHalfX, z: FOOTBALL_PITCH.centerZ, radius: 4.8 },
      { id: 'goal_east', x: FOOTBALL_PITCH.centerX + goalHalfX, z: FOOTBALL_PITCH.centerZ, radius: 4.8 },
      { id: 'farm_sw', x: -94, z: 72, radius: 6.2 },
      { id: 'farm_ne', x: 82, z: -82, radius: 6.2 },
      { id: 'blocco_monolith', x: BLOCCO_MONOLITH_POS.x, z: BLOCCO_MONOLITH_POS.z, radius: 42.0 },
      ...this.inflatables.obstacleDiscs,
      ...this.terrain.treeRigs.map((tr, i) => ({ id: `tree_${i}`, x: tr.x, z: tr.z, radius: 2.1 })),
      ...this.landmarks.poleRigs.map((pr, i) => ({ id: `pole_${i}`, x: pr.x, z: pr.z, radius: 1.5 })),
    ];

    this.wildlife = buildWildlifeSystem();
    this.scene.add(this.wildlife.group);

    this.aiKarts = createAiKartsState();
    this.aiKartRigs = this.aiKarts.map((k) => {
      const rig = buildAiKartVisual(k, this.isSoftwareGl);
      rig.root.position.set(k.worldX, GOKART_TRACK_Y + 0.13, k.worldZ);
      rig.root.rotation.y = k.yaw;
      this.scene.add(rig.root);
      return rig;
    });

    this.helicopter = buildMvccaHelicopter();
    this.scene.add(this.helicopter.group);

    this.initVehiclePhysics();
    this.rebuildVehicleVisual();
    this.initInkTrails();
    this.initDustPool();
    this.initSplashPool();
    this.initRainPool();
    this.initFireworkPool();
    this.initGoalBurstPool();
    this.landmarks.setGiantBallColor(this.ballColorHex);

    if (!this.isSoftwareGl) {
      const w = container.clientWidth || window.innerWidth;
      const h = container.clientHeight || window.innerHeight;
      this.composer = new EffectComposer(this.renderer);
      this.composer.addPass(new RenderPass(this.scene, this.camera));
      this.bloomPass = new UnrealBloomPass(new THREE.Vector2(w, h), 0.22, 0.35, 0.98);
      this.composer.addPass(this.bloomPass);
      this.composer.addPass(new OutputPass());
    }

    this.applyThemeStyle(this.themeStyle);
    this.bindEvents();

    // Set initial camera to Title Flyover framing IIS Valdichiana & render immediately
    this.currentCamPos.set(SCHOOL_POS.x, SCHOOL_HEIGHT + 24, SCHOOL_POS.z + 64);
    this.currentCamLook.set(SCHOOL_POS.x - 4, SCHOOL_HEIGHT + 5, SCHOOL_POS.z);
    this.camera.position.copy(this.currentCamPos);
    this.camera.lookAt(this.currentCamLook);

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }
    this.renderCurrentFrame();

    this.startLoop();
  }

  private buildStarField(): THREE.Points {
    const count = 420;
    const pos = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.random() * Math.PI * 0.44;
      const r = 340;
      pos[i * 3] = r * Math.sin(phi) * Math.cos(theta);
      pos[i * 3 + 1] = r * Math.cos(phi) + 10;
      pos[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const mat = new THREE.PointsMaterial({ color: 0xfaf7f0, size: 2.2, sizeAttenuation: true });
    const pts = new THREE.Points(geo, mat);
    pts.visible = false;
    return pts;
  }

  private initVehiclePhysics(): void {
    const startX = -26;
    const startZ = 142;
    const startY = groundHeightAt(startX, startZ) + 1.2;

    this.chassisBody = new CANNON.Body({
      mass: 240,
      material: this.chassisPhysMat,
      shape: new CANNON.Box(new CANNON.Vec3(0.92, 0.42, 1.8)),
      position: new CANNON.Vec3(startX, startY, startZ),
      angularDamping: 0.48,
      linearDamping: 0.05,
    });
    this.visualChassisY = startY;
    this.prevCarX = startX;
    this.prevCarZ = startZ;
    // Face East (+X) cleanly along the South Coastal Road toward the gateway roundabout
    this.chassisBody.quaternion.setFromEuler(0, Math.PI / 2, 0);

    this.chassisBody.addEventListener('collide', (ev: { body?: CANNON.Body; contact?: CANNON.ContactEquation }) => {
      const other = ev.body;
      if (!other) return;
      const impactVel = Math.abs(ev.contact?.getImpactVelocityAlongNormal() ?? 0);

      // 1. Solid Tree Trunk Collision -> Shake + Wood Sound + 3 Random Surprises
      const tree = this.bodyToTree.get(other);
      if (tree) {
        if (impactVel > 0.85 && tree.cooldown <= 0) {
          tree.cooldown = 1.15;
          tree.shakeTime = 0.001;
          tree.shakeAmp = Math.min(0.24, 0.09 + impactVel * 0.015);
          const dx = tree.x - this.chassisBody.position.x;
          const dz = tree.z - this.chassisBody.position.z;
          const len = Math.hypot(dx, dz) || 1;
          tree.shakeDirX = dx / len;
          tree.shakeDirZ = dz / len;
          audioSynth.playWoodImpact(true);
          this.spawnTreeSurprise(tree);
        }
        return;
      }

      // 2. Solid Poles & Street Lamps -> Vibration + Metal Ring + Light Toggle/Cycle
      const pole = this.bodyToPole.get(other);
      if (pole) {
        if (impactVel > 0.75 && pole.cooldown <= 0) {
          pole.cooldown = 0.45;
          pole.vibTime = 0.001;
          pole.vibAmp = Math.min(0.16, 0.06 + impactVel * 0.01);
          const dx = pole.x - this.chassisBody.position.x;
          const dz = pole.z - this.chassisBody.position.z;
          const len = Math.hypot(dx, dz) || 1;
          pole.vibDirX = dx / len;
          pole.vibDirZ = dz / len;
          audioSynth.playMetalImpact(false);
          if (pole.kind === 'lamp' && pole.bulbMat && pole.pointLight) {
            this.triggerStreetLampHit(pole);
          }
        }
        return;
      }

      // 3. Differentiated Prop Material Sounds (wood / metal / tin can / plastic / rubber)
      const matKind = this.bodyToMaterial.get(other);
      if (matKind && impactVel > 1.2) {
        if (matKind === 'plastic') {
          audioSynth.playPlasticClack();
        } else if (matKind === 'metal') {
          if (this.canBodies.has(other)) {
            audioSynth.playCanClatter();
          } else {
            audioSynth.playMetalImpact(true);
          }
        } else if (matKind === 'wood') {
          audioSynth.playWoodImpact(false);
        } else if (matKind === 'rubber' && this.boingCooldown <= 0) {
          this.boingCooldown = 0.22;
          audioSynth.playBoing(0.88 + Math.random() * 0.35);
        }
        return;
      }

      // 4. Generic light dynamic object bounce fallback
      if (this.boingCooldown <= 0 && other.mass > 0 && other.mass < 100 && impactVel > 2.4) {
        this.boingCooldown = 0.22;
        audioSynth.playBoing(0.9 + Math.random() * 0.3);
      }
    });

    this.vehicle = new CANNON.RaycastVehicle({
      chassisBody: this.chassisBody,
      indexRightAxis: 0,
      indexUpAxis: 1,
      indexForwardAxis: 2,
    });

    const wheelOptions = {
      radius: 0.38,
      directionLocal: new CANNON.Vec3(0, -1, 0),
      suspensionStiffness: 32,
      suspensionRestLength: 0.42,
      frictionSlip: 2.45, // baseline front grip (rear wheels raised to 2.95 below)
      dampingRelaxation: 6.0,
      dampingCompression: 7.2,
      maxSuspensionForce: 100000,
      rollInfluence: 0.08,
      axleLocal: new CANNON.Vec3(-1, 0, 0),
      chassisConnectionPointLocal: new CANNON.Vec3(0, 0, 0),
      maxSuspensionTravel: 0.34,
      customSlidingRotationalSpeed: -30,
      useCustomSlidingRotationalSpeed: true,
    };

    const wheelCoords: [number, number, number][] = [
      [-0.92, -0.14, 1.25], // Front Left
      [0.92, -0.14, 1.25], // Front Right
      [-0.92, -0.14, -1.25], // Rear Left
      [0.92, -0.14, -1.25], // Rear Right
    ];

    wheelCoords.forEach(([x, y, z], wheelIdx) => {
      wheelOptions.chassisConnectionPointLocal.set(x, y, z);
      this.vehicle.addWheel({
        ...wheelOptions,
        frictionSlip: wheelIdx >= 2 ? 2.95 : 2.45,
      });
    });

    this.vehicle.addToWorld(this.world);
    this.wheelBodies = [];
  }

  private initInkTrails(): void {
    const geo = new THREE.PlaneGeometry(0.45, 0.9);
    geo.rotateX(-Math.PI / 2);
    const mat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -4,
      polygonOffsetUnits: -4,
    });
    this.trailMesh = new THREE.InstancedMesh(geo, mat, this.TRAIL_CAP);
    this.trailMesh.frustumCulled = false;
    for (let i = 0; i < this.TRAIL_CAP; i++) {
      this._dummy.position.set(0, -50, 0);
      this._dummy.scale.setScalar(0.001);
      this._dummy.updateMatrix();
      this.trailMesh.setMatrixAt(i, this._dummy.matrix);
      this.trailMesh.setColorAt(i, new THREE.Color(i % 2 === 0 ? RISO_HEX.pink : RISO_HEX.blue));
    }
    this.trailMesh.instanceMatrix.needsUpdate = true;
    if (this.trailMesh.instanceColor) this.trailMesh.instanceColor.needsUpdate = true;
    this.scene.add(this.trailMesh);
  }

  private initSplashPool(): void {
    const geo = new THREE.BoxGeometry(0.35, 0.35, 0.35);
    const mat = new THREE.MeshBasicMaterial({ color: 0xfaf7f0 });
    const CAP = 24;
    this.splashParticles = new THREE.InstancedMesh(geo, mat, CAP);
    this.splashParticles.frustumCulled = false;
    for (let i = 0; i < CAP; i++) {
      this.splashState.push({ x: 0, y: -50, z: 0, vx: 0, vy: 0, vz: 0, life: 0 });
      this._dummy.position.set(0, -50, 0);
      this._dummy.updateMatrix();
      this.splashParticles.setMatrixAt(i, this._dummy.matrix);
    }
    this.scene.add(this.splashParticles);
  }

  private spawnSplash(x: number, y: number, z: number): void {
    for (let i = 0; i < this.splashState.length; i++) {
      const p = this.splashState[i];
      p.x = x + (Math.random() - 0.5) * 1.5;
      p.y = y + 0.3;
      p.z = z + (Math.random() - 0.5) * 1.5;
      const a = Math.random() * Math.PI * 2;
      const spd = 2.5 + Math.random() * 5.0;
      p.vx = Math.cos(a) * spd;
      p.vy = 5.0 + Math.random() * 5.5;
      p.vz = Math.sin(a) * spd;
      p.life = 0.75 + Math.random() * 0.4;
    }
  }

  private initDustPool(): void {
    const geo = new THREE.SphereGeometry(0.32, 8, 8);
    const mat = new THREE.MeshBasicMaterial({
      color: 0xefe3cb,
      transparent: true,
      opacity: 0.65,
      depthWrite: false,
    });
    const CAP = 48;
    this.dustMesh = new THREE.InstancedMesh(geo, mat, CAP);
    this.dustMesh.frustumCulled = false;
    for (let i = 0; i < CAP; i++) {
      this.dustState.push({ x: 0, y: -50, z: 0, vx: 0, vy: 0, vz: 0, life: 0, maxLife: 0.65 });
      this._dummy.position.set(0, -50, 0);
      this._dummy.scale.setScalar(0.001);
      this._dummy.updateMatrix();
      this.dustMesh.setMatrixAt(i, this._dummy.matrix);
    }
    this.dustMesh.visible = this.themeStyle === 'rally';
    this.scene.add(this.dustMesh);
  }

  private spawnDustPuff(x: number, y: number, z: number): void {
    const p = this.dustState[this.dustCursor];
    this.dustCursor = (this.dustCursor + 1) % this.dustState.length;
    p.x = x + (Math.random() - 0.5) * 0.35;
    p.y = y + 0.18;
    p.z = z + (Math.random() - 0.5) * 0.35;
    p.vx = (Math.random() - 0.5) * 1.4;
    p.vy = 0.8 + Math.random() * 1.1;
    p.vz = (Math.random() - 0.5) * 1.4;
    p.maxLife = 0.55 + Math.random() * 0.25;
    p.life = p.maxLife;
  }

  private initRainPool(): void {
    const geo = new THREE.BoxGeometry(0.036, 1.05, 0.036);
    const mat = new THREE.MeshBasicMaterial({
      color: 0xd8ecf8,
      transparent: true,
      opacity: 0.58,
      depthWrite: false,
    });
    const CAP = 260;
    this.rainMesh = new THREE.InstancedMesh(geo, mat, CAP);
    this.rainMesh.frustumCulled = false;
    this.rainMesh.visible = false;
    for (let i = 0; i < CAP; i++) {
      const drop = {
        x: (Math.random() - 0.5) * 68,
        y: 2 + Math.random() * 26,
        z: (Math.random() - 0.5) * 68,
        speed: 22 + Math.random() * 9,
      };
      this.rainDrops.push(drop);
      this._dummy.position.set(drop.x, drop.y, drop.z);
      this._dummy.updateMatrix();
      this.rainMesh.setMatrixAt(i, this._dummy.matrix);
    }
    this.rainMesh.instanceMatrix.needsUpdate = true;
    this.scene.add(this.rainMesh);
  }

  private initFireworkPool(): void {
    const geo = new THREE.SphereGeometry(0.28, 6, 5);
    const mat = new THREE.MeshBasicMaterial({ color: 0xffffff, fog: false });
    const CAP = 320;
    this.fireworkMesh = new THREE.InstancedMesh(geo, mat, CAP);
    this.fireworkMesh.frustumCulled = false;
    this.fireworkMesh.visible = false;
    const white = new THREE.Color(0xffffff);
    for (let i = 0; i < CAP; i++) {
      this.fireworkParticles.push({
        x: 0,
        y: -80,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        life: 0,
        maxLife: 1,
        color: white.clone(),
        isRocket: false,
        targetY: 40,
      });
      this._dummy.position.set(0, -80, 0);
      this._dummy.scale.setScalar(0.001);
      this._dummy.updateMatrix();
      this.fireworkMesh.setMatrixAt(i, this._dummy.matrix);
      this.fireworkMesh.setColorAt(i, white);
    }
    this.fireworkMesh.instanceMatrix.needsUpdate = true;
    if (this.fireworkMesh.instanceColor) this.fireworkMesh.instanceColor.needsUpdate = true;
    this.scene.add(this.fireworkMesh);
  }

  public applyWeather(weather: ChiusiWeather | null): void {
    this.weather = weather;
    this.syncOceanWaveUniforms();
    this.applyTimeMode(this.timeMode);
  }

  private syncOceanWaveUniforms(): void {
    if (!this.terrain) return;
    const windSpeed = this.weather?.windSpeedKmh ?? 10;
    const windDir = this.weather?.windDirectionDeg ?? 45;
    const sea = classifySeaState(windSpeed);
    const rad = THREE.MathUtils.degToRad(windDir);
    this.terrain.oceanUniforms.uWaveAmp.value = sea.waveAmp;
    this.terrain.oceanUniforms.uFoamThreshold.value = sea.foamThreshold;
    this.terrain.oceanUniforms.uWindDirX.value = -Math.sin(rad);
    this.terrain.oceanUniforms.uWindDirZ.value = -Math.cos(rad);
  }

  public rebuildVehicleVisual(): void {
    if (this.vehicleVisual) {
      this.scene.remove(this.vehicleVisual.root);
      this.vehicleVisual.wheelMeshes.forEach((w) => this.scene.remove(w));
    }
    this.vehicleVisual = buildVehicleVisual(
      this.garage.vehicle,
      this.garage.color,
      this.garage.hat,
      this.themeStyle
    );
    setInkEdgesVisible(this.vehicleVisual.root, this.themeStyle === 'riso');
    this.vehicleVisual.wheelMeshes.forEach((w) =>
      setInkEdgesVisible(w, this.themeStyle === 'riso')
    );
    this.scene.add(this.vehicleVisual.root);
    this.vehicleVisual.wheelMeshes.forEach((w) => this.scene.add(w));
    this.updateHeadlightsForTime();
  }

  public setGarageConfig(next: GarageConfig): void {
    this.garage = next;
    this.rebuildVehicleVisual();
  }

  public setPaused(paused: boolean): void {
    this.paused = paused;
    if (paused) {
      audioSynth.silenceEngine();
    } else {
      this.lastTime = performance.now();
    }
  }

  public setMode(next: 'title' | 'playing' | 'modal'): void {
    const wasTitle = this.mode === 'title';
    this.mode = next;
    if (next !== 'playing') {
      this.keys.clear();
      this.currentHasThrottle = false;
      audioSynth.silenceEngine();
    }
    if (wasTitle && next === 'playing' && this.chassisBody) {
      this.orbitYawOffset = 0;
      const p = this.chassisBody.position;
      const euler = new THREE.Euler().setFromQuaternion(
        this._q1.set(
          this.chassisBody.quaternion.x,
          this.chassisBody.quaternion.y,
          this.chassisBody.quaternion.z,
          this.chassisBody.quaternion.w
        ),
        'YXZ'
      );
      const dist = 10.5;
      const height = 4.2 + this.orbitPitch * 7.5;
      this.currentCamPos.set(
        p.x - Math.sin(euler.y) * dist,
        p.y + height,
        p.z - Math.cos(euler.y) * dist
      );
      this.currentCamLook.set(
        p.x + Math.sin(euler.y) * 3.5,
        p.y + 1.5,
        p.z + Math.cos(euler.y) * 3.5
      );
      this.camera.position.copy(this.currentCamPos);
      this.camera.lookAt(this.currentCamLook);
    }
  }

  public setJoypad(steer: number, throttle: number, isDigital = false): void {
    this.joySteer = steer;
    this.joyThrottle = throttle;
    this.joyIsDigital = isDigital;
  }

  public setGyroSteer(enabled: boolean, steer: number): void {
    this.gyroEnabled = enabled;
    this.gyroSteer = steer;
  }

  public setRewardPerks(perks: {
    boostUnlocked: boolean;
    confettiTrailUnlocked: boolean;
    goldHeliUnlocked: boolean;
  }): void {
    this.boostUnlocked = perks.boostUnlocked;
    this.confettiTrailUnlocked = perks.confettiTrailUnlocked;
    this.helicopter.setGoldMode(perks.goldHeliUnlocked);
    if (this.trailMesh) {
      this.trailMesh.visible = this.themeStyle === 'riso' || this.confettiTrailUnlocked;
    }
  }

  public triggerTurbo(): boolean {
    if (!this.boostUnlocked || this.turboCooldownTimer > 0 || this.mode !== 'playing') {
      return false;
    }
    this.turboActiveTimer = 1.65;
    this.turboCooldownTimer = 4.2;
    audioSynth.playTurboWhoosh();
    return true;
  }

  public applyThemeStyle(theme: ThemeStyle): void {
    this.themeStyle = theme;
    const isRiso = theme === 'riso';

    this.terrain.applyTheme(theme);
    this.school.applyTheme(theme);
    this.landmarks.applyTheme(theme);
    this.inflatables.applyTheme(theme);
    this.wildlife.applyTheme(theme);
    this.helicopter.applyTheme(theme);
    this.rebuildVehicleVisual();
    this.aiKartRigs.forEach((rig) => rig.applyTheme(theme));
    setInkEdgesVisible(this.scene, isRiso);

    for (const rp of this.landmarks.rallyPhysicsProps) {
      rp.body.collisionResponse = !isRiso;
      if (isRiso) {
        rp.body.sleep();
      } else {
        rp.body.wakeUp();
      }
    }

    for (const pr of this.landmarks.poleRigs) {
      let visible = true;
      let cur: THREE.Object3D | null = pr.pivot;
      while (cur) {
        if (!cur.visible) {
          visible = false;
          break;
        }
        cur = cur.parent;
      }
      pr.collider.collisionResponse = visible;
    }

    if (this.trailMesh) this.trailMesh.visible = isRiso || this.confettiTrailUnlocked;
    if (this.dustMesh) this.dustMesh.visible = !isRiso;

    if (!this.isSoftwareGl) {
      this.renderer.shadowMap.enabled = true;
      this.sunLight.castShadow = true;
    }

    this.applyTimeMode(this.timeMode);
  }

  public applyTimeMode(mode: TimeMode): void {
    this.timeMode = mode;
    const isRiso = this.themeStyle === 'riso';
    const cond = this.weather?.condition ?? 'clear';
    const isRainOrStorm = cond === 'rain' || cond === 'storm';
    const isFog = cond === 'fog';
    const isCloudy = cond === 'cloudy';

    if (mode === 'dawn') {
      const baseSky = isRiso ? 0xfaf0e6 : 0xebd0c2;
      const skyColor = new THREE.Color(baseSky);
      if (isRainOrStorm) skyColor.lerp(new THREE.Color(0x9ca5b3), 0.62);
      else if (isFog) skyColor.lerp(new THREE.Color(0xe5dfd9), 0.7);
      this.scene.background = skyColor;
      (this.scene.fog as THREE.FogExp2).color.copy(skyColor);
      (this.scene.fog as THREE.FogExp2).density = isFog ? 0.011 : isRainOrStorm ? 0.0052 : isRiso ? 0.0017 : 0.0025;
      const sunMult = isRainOrStorm ? 0.65 : isFog ? 0.78 : 1.0;
      this.hemiLight.color.setHex(isRiso ? 0xfff5ea : 0xfce0d4);
      this.hemiLight.groundColor.setHex(isRiso ? RISO_HEX.paper : 0xcfb8a4);
      this.hemiLight.intensity = isRiso ? 0.98 : 0.76;
      this.sunLight.color.setHex(0xffc68c);
      this.sunLight.intensity = 1.18 * sunMult;
      this.sunLightOffset.set(135, 38, -68);
      this.sunLight.position.copy(this.sunLightOffset);
      this.terrain.oceanMaterial.color.setHex(isRiso ? RISO_HEX.paper : 0x569eb8);
      this.starField.visible = false;
      this.celestialDisc.visible = !isRainOrStorm && !isFog;
      this.celestialMat.color.setHex(0xffb470);
      this.celestialDisc.position.set(215, 62, -98);
    } else if (mode === 'day') {
      const baseSky = isRiso ? RISO_HEX.paper : RALLY_HEX.skyDay;
      const skyColor = new THREE.Color(baseSky);
      if (isRainOrStorm) {
        skyColor.lerp(new THREE.Color(isRiso ? 0xd9d7cf : 0x8ea4b8), 0.72);
      } else if (isFog) {
        skyColor.lerp(new THREE.Color(isRiso ? 0xe9e6dd : 0xd6e2e8), 0.78);
      } else if (isCloudy) {
        skyColor.lerp(new THREE.Color(isRiso ? 0xebe8df : 0xbdd1e0), 0.45);
      }
      this.scene.background = skyColor;
      (this.scene.fog as THREE.FogExp2).color.copy(skyColor);
      (this.scene.fog as THREE.FogExp2).density = isFog
        ? 0.011
        : isRainOrStorm
          ? 0.0054
          : isCloudy
            ? 0.0032
            : isRiso
              ? 0.0014
              : 0.0022;

      const sunMult = isRainOrStorm ? 0.62 : isFog ? 0.72 : isCloudy ? 0.85 : 1.0;
      this.hemiLight.color.setHex(isRiso ? 0xffffff : 0xdaf0ff);
      this.hemiLight.groundColor.setHex(isRiso ? RISO_HEX.paper : 0xd9c79b);
      this.hemiLight.intensity = (isRiso ? 1.12 : 0.78) * (isRainOrStorm ? 0.85 : 1.0);
      this.sunLight.color.setHex(isRiso ? 0xffffff : 0xfff3d8);
      this.sunLight.intensity = (isRiso ? 0.98 : 1.32) * sunMult;
      this.sunLightOffset.set(80, 110, 65);
      this.sunLight.position.copy(this.sunLightOffset);
      this.terrain.oceanMaterial.color.setHex(isRiso ? RISO_HEX.paper : RALLY_HEX.water);
      this.starField.visible = false;
      this.celestialDisc.visible = !isRainOrStorm && !isFog;
      this.celestialMat.color.setHex(isRiso ? RISO_HEX.yellow : 0xffe484);
      this.celestialDisc.position.set(160, 210, 130);
    } else if (mode === 'sunset') {
      const baseSky = isRiso ? 0xfbe5d6 : RALLY_HEX.skySunset;
      const skyColor = new THREE.Color(baseSky);
      if (isRainOrStorm) {
        skyColor.lerp(new THREE.Color(0x7c7b88), 0.55);
      } else if (isFog) {
        skyColor.lerp(new THREE.Color(0xdcc9be), 0.6);
      }
      this.scene.background = skyColor;
      (this.scene.fog as THREE.FogExp2).color.copy(skyColor);
      (this.scene.fog as THREE.FogExp2).density = isFog ? 0.0115 : isRainOrStorm ? 0.0058 : isRiso ? 0.0019 : 0.0029;
      const sunMult = isRainOrStorm ? 0.6 : isFog ? 0.75 : 1.0;
      this.hemiLight.color.setHex(0xffcca4);
      this.hemiLight.groundColor.setHex(isRiso ? 0xe5b89e : 0x8a5b46);
      this.hemiLight.intensity = isRiso ? 0.9 : 0.7;
      this.sunLight.color.setHex(0xff8e42);
      this.sunLight.intensity = 1.4 * sunMult;
      this.sunLightOffset.set(-120, 40, -55);
      this.sunLight.position.copy(this.sunLightOffset);
      this.terrain.oceanMaterial.color.setHex(isRiso ? 0xf7e8dc : 0x3b8ea1);
      this.starField.visible = false;
      this.celestialDisc.visible = !isRainOrStorm && !isFog;
      this.celestialMat.color.setHex(0xff8244);
      this.celestialDisc.position.set(-220, 76, -100);
    } else {
      // Night Mode
      this.scene.background = new THREE.Color(0x0d101c);
      (this.scene.fog as THREE.FogExp2).color.setHex(0x0d101c);
      (this.scene.fog as THREE.FogExp2).density = isFog ? 0.012 : isRainOrStorm ? 0.0065 : 0.004;
      this.hemiLight.color.setHex(0x2d3c66);
      this.hemiLight.groundColor.setHex(0x141824);
      this.hemiLight.intensity = 0.28;
      this.sunLight.color.setHex(0x88a8ff);
      this.sunLight.intensity = isRainOrStorm ? 0.16 : 0.24;
      this.sunLightOffset.set(-60, 95, 70);
      this.sunLight.position.copy(this.sunLightOffset);
      this.terrain.oceanMaterial.color.setHex(0x11253c);
      this.starField.visible = !isRainOrStorm && !isFog;
      this.celestialDisc.visible = !isRainOrStorm && !isFog;
      this.celestialMat.color.setHex(0xeaf1ff);
      this.celestialDisc.position.set(-130, 195, 140);
    }

    if (this.rainMesh) {
      this.rainMesh.visible = isRainOrStorm || cond === 'snow';
      const rainMat = this.rainMesh.material as THREE.MeshBasicMaterial;
      rainMat.color.setHex(cond === 'snow' ? 0xffffff : isRiso ? 0x0078bf : 0xcde6f8);
      rainMat.opacity = isRiso ? 0.45 : 0.58;
    }

    if (this.fireworkMesh) {
      this.fireworkMesh.visible = mode === 'night' && !isRainOrStorm && cond !== 'snow';
    }

    if (this.bloomPass) {
      this.bloomPass.enabled = mode === 'night' && !isRiso;
      this.bloomPass.threshold = 0.99;
      this.bloomPass.strength = mode === 'night' ? 0.16 : 0;
    }

    this.scene.environmentIntensity = isRiso
      ? mode === 'night'
        ? 0.2
        : 0.38
      : mode === 'night'
        ? 0.18
        : mode === 'sunset' || mode === 'dawn'
          ? 0.52
          : 0.58;

    const isNight = mode === 'night';
    const isSunsetOrNight = mode === 'night' || mode === 'sunset';
    for (const pr of this.landmarks.poleRigs) {
      if (pr.kind === 'lamp' && pr.pointLight && pr.bulbMat) {
        pr.lit = isSunsetOrNight;
        pr.pointLight.intensity = isNight ? 34 : isSunsetOrNight ? 12 : 0;
        pr.bulbMat.emissiveIntensity = isNight ? 2.6 : isSunsetOrNight ? 1.2 : 0.05;
        pr.pointLight.color.setHex(pr.colorHex);
        pr.bulbMat.color.setHex(pr.colorHex);
        pr.bulbMat.emissive.setHex(pr.colorHex);
      }
    }
    this.updateHeadlightsForTime();
  }

  private updateHeadlightsForTime(): void {
    if (!this.vehicleVisual) return;
    const isNight = this.timeMode === 'night';
    const isLowLight = this.timeMode === 'night' || this.timeMode === 'sunset';
    const flashing = this.hornFlashTimer > 0;
    this.vehicleVisual.headlightSpotLeft.intensity = flashing ? 95 : isNight ? 75 : isLowLight ? 20 : 0;
    this.vehicleVisual.headlightSpotRight.intensity = flashing ? 95 : isNight ? 75 : isLowLight ? 20 : 0;
    this.vehicleVisual.headlightMats.forEach((m) => {
      m.emissiveIntensity = flashing ? 4.4 : isNight ? 3.4 : isLowLight ? 1.5 : 0.35;
    });
  }

  public focusRoadSpawn(): void {
    this.ridingFerris = false;
    this.teleportTo(-26, 142, Math.PI / 2);
  }

  public teleportTo(x: number, z: number, yaw = Math.PI): void {
    this.ridingFerris = false;
    const y = roadSurfaceHeightAt(x, z) + 1.15;
    this.chassisBody.position.set(x, y, z);
    this.visualChassisY = y;
    this.prevCarX = x;
    this.prevCarZ = z;
    this.chassisBody.velocity.setZero();
    this.chassisBody.angularVelocity.setZero();
    this.chassisBody.quaternion.setFromEuler(0, yaw, 0);
    this.orbitYawOffset = 0;
    this.camVelYaw = 0;
    this.camVelPitch = 0;
  }

  public enterFerrisWheel(): void {
    if (this.ridingFerris) return;
    this.ridingFerris = true;
    // Aim initially toward Cabin #1 (the in-love couple & pulsing pink heart) so user sees them immediately!
    if (this.landmarks.ferrisPods[0] && this.landmarks.ferrisPods[1]) {
      const p0 = new THREE.Vector3();
      const p1 = new THREE.Vector3();
      this.landmarks.ferrisPods[0].getWorldPosition(p0);
      this.landmarks.ferrisPods[1].getWorldPosition(p1);
      const dx = p1.x - p0.x;
      const dy = p1.y - p0.y;
      const dz = p1.z - p0.z;
      const horiz = Math.hypot(dx, dz) || 1;
      this.ferrisLookYaw = Math.atan2(dx, dz);
      this.ferrisLookPitch = THREE.MathUtils.clamp(Math.atan2(dy, horiz), -0.7, 0.65);
    } else {
      this.ferrisLookYaw = Math.PI;
      this.ferrisLookPitch = 0.25;
    }
    this.keys.clear();
  }

  public exitFerrisWheel(): void {
    this.ridingFerris = false;
  }

  public isRidingFerrisWheel(): boolean {
    return this.ridingFerris;
  }

  public summonHelicopterAirlift(targetX: number, targetZ: number, targetYaw?: number): void {
    const safe = resolveSafeLandingPoint(targetX, targetZ, {
      obstacles: this.landingObstacles,
      isWater: (cx, cz) => isPointInWater(cx, cz),
      isOnBridge: (cx, cz) => bridgeDeckInfoAt(cx, cz).onBridge,
      coastRadiusAt: islandCoastRadius,
    });
    const cur = this.chassisBody.position;
    const alreadyCarrying = this.heliPhase === 'carry';
    this.heliStartPos.set(cur.x, cur.y, cur.z);
    const ty = Math.max(roadSurfaceHeightAt(safe.x, safe.z), WATER_LEVEL) + 1.15;
    this.heliTargetPos.set(safe.x, ty, safe.z);
    this.heliTargetYaw = targetYaw ?? null;
    this.heliPhase = alreadyCarrying ? 'carry' : 'approach';
    this.heliTimer = 0;
    this.helicopter.group.visible = true;
    if (!alreadyCarrying) {
      this.helicopter.group.position.set(cur.x + 28, cur.y + 24, cur.z + 28);
    }
    this.chassisBody.velocity.setZero();
    this.chassisBody.angularVelocity.setZero();
  }

  public resetBowlingPins(): void {
    this.landmarks.resetBowling();
    audioSynth.playTone(440, 0.12, 'triangle');
  }

  public resetCansPyramid(): void {
    this.landmarks.resetCans();
    audioSynth.playTone(480, 0.12, 'triangle');
  }

  public throwBallAtActiveGame(gameId: 'bowling' | 'cans'): void {
    const pos = this.chassisBody.position;
    const forward = new THREE.Vector3(0, 0, 1).applyQuaternion(
      this._q1.set(
        this.chassisBody.quaternion.x,
        this.chassisBody.quaternion.y,
        this.chassisBody.quaternion.z,
        this.chassisBody.quaternion.w
      )
    );
    const radius = gameId === 'bowling' ? 0.45 : 0.34;
    const mesh = new THREE.Mesh(
      new THREE.SphereGeometry(radius, 12, 10),
      new THREE.MeshStandardMaterial({
        color: gameId === 'bowling' ? RISO_HEX.ink : RISO_HEX.pink,
        roughness: 0.3,
      })
    );
    const spawnX = pos.x + forward.x * 2.4;
    const spawnY = pos.y + 1.3;
    const spawnZ = pos.z + forward.z * 2.4;
    mesh.position.set(spawnX, spawnY, spawnZ);
    this.scene.add(mesh);

    const body = new CANNON.Body({
      mass: gameId === 'bowling' ? 8.5 : 3.2,
      shape: new CANNON.Sphere(radius),
      position: new CANNON.Vec3(spawnX, spawnY, spawnZ),
    });

    // Aim toward target station center if nearby
    const station = this.landmarks.stations.find((s) => s.gameId === gameId);
    const dir = new THREE.Vector3(forward.x, 0.12, forward.z).normalize();
    if (station) {
      const targetOffsetZ = gameId === 'bowling' ? -10 : 0;
      const targetOffsetX = gameId === 'bowling' ? 0 : 5.5;
      dir.set(
        station.x + targetOffsetX - spawnX,
        1.1,
        station.z + targetOffsetZ - spawnZ
      ).normalize();
    }
    const speed = gameId === 'bowling' ? 24 : 22;
    body.velocity.set(dir.x * speed, dir.y * speed + 2.5, dir.z * speed);
    this.world.addBody(body);
    this.thrownBalls.push({ mesh, body, life: 6 });
    audioSynth.playImpact(1.4);
  }

  public setCrystalCollected(id: number): void {
    this.collectedCrystals.add(id);
    const c = this.landmarks.crystals.find((cr) => cr.id === id);
    if (c) c.mesh.visible = false;
  }

  public triggerHorn(): void {
    if (this.mode !== 'playing') return;
    this.hornFlashTimer = 0.36;
    this.updateHeadlightsForTime();
    audioSynth.playHorn(1.0);
    const p = this.chassisBody.position;
    this.callbacks.onLocalHorn?.(p.x, p.y, p.z);
  }

  public setShowRemotePlayers(show: boolean): void {
    this.showRemotePlayers = show;
    for (const rv of this.remoteVehicles.values()) {
      rv.rig.root.visible = show;
      rv.nameSprite.visible = show;
      if (!show) rv.bubbleSprite.visible = false;
    }
  }

  public getMultiplayerPose(): Omit<RemotePlayerPose, 'id' | 'nickname' | 'ts'> {
    const p = this.chassisBody.position;
    const euler = new THREE.Euler().setFromQuaternion(
      this._q1.set(
        this.chassisBody.quaternion.x,
        this.chassisBody.quaternion.y,
        this.chassisBody.quaternion.z,
        this.chassisBody.quaternion.w
      ),
      'YXZ'
    );
    return {
      zone: 'island',
      x: Number(p.x.toFixed(2)),
      y: Number(p.y.toFixed(2)),
      z: Number(p.z.toFixed(2)),
      yaw: Number(euler.y.toFixed(3)),
      speedKmh: Math.round(this.chassisBody.velocity.length() * 3.6),
      vehicle: this.garage.vehicle,
      color: this.garage.color,
      hat: this.garage.hat,
    };
  }

  public getGiantBallState(): {
    x: number;
    y: number;
    z: number;
    vx: number;
    vy: number;
    vz: number;
    colorHex: number;
  } {
    const b = this.landmarks.giantBall.body;
    return {
      x: Number(b.position.x.toFixed(2)),
      y: Number(b.position.y.toFixed(2)),
      z: Number(b.position.z.toFixed(2)),
      vx: Number(b.velocity.x.toFixed(2)),
      vy: Number(b.velocity.y.toFixed(2)),
      vz: Number(b.velocity.z.toFixed(2)),
      colorHex: this.ballColorHex,
    };
  }

  public applyRemoteBallState(ev: MultiplayerBallEvent): void {
    const gb = this.landmarks.giantBall;
    if (ev.kind === 'goal' && ev.goalSide) {
      if (this.goalPhase === 'active') {
        this.pendingBallColorHex = ev.colorHex;
        this.goalPhase = 'celebrating';
        this.goalTimer = 0.65;
        this.spawnGoalBurst(ev.x, ev.y, ev.z);
        audioSynth.playFanfare();
        audioSynth.playFireworkBurst();
        this.callbacks.onFootballGoal?.(ev.goalSide, ev.colorHex, true);
      } else {
        this.pendingBallColorHex = ev.colorHex;
      }
      return;
    }
    if (this.goalPhase !== 'active') return;
    const playerDist = Math.hypot(
      this.chassisBody.position.x - gb.body.position.x,
      this.chassisBody.position.z - gb.body.position.z
    );
    if (playerDist > 6.5) {
      gb.body.position.set(
        THREE.MathUtils.lerp(gb.body.position.x, ev.x, 0.35),
        THREE.MathUtils.lerp(gb.body.position.y, ev.y, 0.35),
        THREE.MathUtils.lerp(gb.body.position.z, ev.z, 0.35)
      );
      gb.body.velocity.set(ev.vx, ev.vy, ev.vz);
      if (ev.colorHex && ev.colorHex !== this.ballColorHex) {
        this.ballColorHex = ev.colorHex;
        this.landmarks.setGiantBallColor(ev.colorHex);
      }
    }
  }

  public upsertRemotePlayer(pose: RemotePlayerPose): void {
    if (pose.zone !== 'island') {
      this.removeRemotePlayer(pose.id);
      return;
    }
    const existing = this.remoteVehicles.get(pose.id);
    const badgeHex = normalizeShirtColor(pose.shirtColor);
    const needsRebuild =
      !existing ||
      existing.vehicle !== pose.vehicle ||
      existing.color !== pose.color ||
      existing.shirtColor !== badgeHex ||
      existing.hat !== pose.hat ||
      existing.nickname !== pose.nickname;

    if (needsRebuild) {
      if (existing) {
        this.scene.remove(existing.rig.root);
        disposeSprite(existing.nameSprite);
        disposeSprite(existing.bubbleSprite);
      }
      const hexStr = pose.color.startsWith('#')
        ? pose.color
        : (VEHICLE_COLORS.find((c) => c.id === pose.color)?.hex ?? '#FF48B0');
      const rig = buildVehicleVisual(pose.vehicle, hexStr, pose.hat, this.themeStyle);
      rig.root.remove(rig.headlightSpotLeft);
      rig.root.remove(rig.headlightSpotLeft.target);
      rig.root.remove(rig.headlightSpotRight);
      rig.root.remove(rig.headlightSpotRight.target);
      const localWheelOffsets: [number, number, number][] = [
        [-0.92, -0.18, 1.25],
        [0.92, -0.18, 1.25],
        [-0.92, -0.18, -1.25],
        [0.92, -0.18, -1.25],
      ];
      rig.wheelMeshes.forEach((wm, idx) => {
        const [wx, wy, wz] = localWheelOffsets[idx];
        wm.position.set(wx, wy, wz);
        rig.root.add(wm);
      });
      setInkEdgesVisible(rig.root, this.themeStyle === 'riso');
      rig.root.position.set(pose.x, pose.y, pose.z);
      rig.root.rotation.y = pose.yaw;
      rig.root.visible = this.showRemotePlayers;

      const nameSprite = createNicknameSprite(pose.nickname, badgeHex);
      nameSprite.position.set(0, 2.65, 0);
      nameSprite.visible = this.showRemotePlayers;
      rig.root.add(nameSprite);

      const bubbleSprite = createSpeechBubbleSprite('');
      bubbleSprite.position.set(0, 3.65, 0);
      bubbleSprite.visible = false;
      rig.root.add(bubbleSprite);

      this.scene.add(rig.root);

      this.remoteVehicles.set(pose.id, {
        rig,
        nameSprite,
        bubbleSprite,
        targetX: pose.x,
        targetY: pose.y,
        targetZ: pose.z,
        targetYaw: pose.yaw,
        curX: existing ? existing.curX : pose.x,
        curY: existing ? existing.curY : pose.y,
        curZ: existing ? existing.curZ : pose.z,
        curYaw: existing ? existing.curYaw : pose.yaw,
        speedMs: pose.speedKmh / 3.6,
        wheelSpin: existing ? existing.wheelSpin : 0,
        bubbleTimer: existing ? existing.bubbleTimer : 0,
        hornFlashTimer: existing ? existing.hornFlashTimer : 0,
        bumpCooldown: existing ? existing.bumpCooldown : 0,
        nickname: pose.nickname,
        vehicle: pose.vehicle,
        color: pose.color,
        shirtColor: badgeHex,
        hat: pose.hat,
      });
      return;
    }

    existing.targetX = pose.x;
    existing.targetY = pose.y;
    existing.targetZ = pose.z;
    existing.targetYaw = pose.yaw;
    existing.speedMs = pose.speedKmh / 3.6;
  }

  public removeRemotePlayer(id: string): void {
    const entry = this.remoteVehicles.get(id);
    if (!entry) return;
    this.scene.remove(entry.rig.root);
    disposeSprite(entry.nameSprite);
    disposeSprite(entry.bubbleSprite);
    this.remoteVehicles.delete(id);
  }

  public showRemoteBubble(id: string, text: string): void {
    const entry = this.remoteVehicles.get(id);
    if (!entry || !this.showRemotePlayers) return;
    updateSpeechBubbleSprite(entry.bubbleSprite, text);
    entry.bubbleTimer = 4.6;
  }

  public triggerRemoteHorn(id: string, x: number, y: number, z: number): void {
    const entry = this.remoteVehicles.get(id);
    if (entry) {
      entry.hornFlashTimer = 0.36;
    }
    if (!this.showRemotePlayers) return;
    const p = this.chassisBody.position;
    const dist = Math.hypot(p.x - x, p.y - y, p.z - z);
    if (dist < 120) {
      const vol = Math.max(0.08, 1 - dist / 120);
      audioSynth.playHorn(vol);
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
    if (this.mode !== 'playing') return;
    const k = e.key.toLowerCase();
    this.keys.add(k);

    if (k === 'r') {
      // Right vehicle upright in place (preserve tunnel / underpass floor level when inside!)
      const p = this.chassisBody.position;
      const resetY = isPointInGokartUnderpass(p.x, p.y, p.z)
        ? gokartUnderpassFloorY(p.z) + 1.3
        : isPointInTunnel(p.x, p.y, p.z)
          ? TUNNEL_FLOOR_Y + 1.3
          : groundHeightAt(p.x, p.z) + 1.5;
      this.chassisBody.position.set(p.x, resetY, p.z);
      this.visualChassisY = resetY;
      this.chassisBody.velocity.setZero();
      this.chassisBody.angularVelocity.setZero();
      const euler = new THREE.Euler().setFromQuaternion(
        this._q1.set(
          this.chassisBody.quaternion.x,
          this.chassisBody.quaternion.y,
          this.chassisBody.quaternion.z,
          this.chassisBody.quaternion.w
        ),
        'YXZ'
      );
      this.chassisBody.quaternion.setFromEuler(0, euler.y, 0);
    }

    if (k === 'h' && !e.repeat) {
      this.triggerHorn();
    }

    if (k === 'escape' && this.ridingFerris) {
      this.exitFerrisWheel();
      return;
    }

    if (k === 'shift') {
      this.triggerTurbo();
    }

    if (k === 'e') {
      if (this.ridingFerris) {
        this.exitFerrisWheel();
        return;
      }
      const near = this.findNearbyStation();
      if (near && this.config.gamesEnabled[near.gameId]) {
        this.callbacks.onTriggerGame(near.gameId);
      } else if (this.isNearFerrisWheel()) {
        this.enterFerrisWheel();
      }
    }
  };

  private onKeyUp = (e: KeyboardEvent) => {
    this.keys.delete(e.key.toLowerCase());
  };

  private onBlur = () => {
    this.keys.clear();
    this.camPointerId = null;
    this.isDraggingCam = false;
    this.camVelYaw = 0;
    this.camVelPitch = 0;
  };

  private onPointerDown = (e: PointerEvent) => {
    if (this.mode !== 'playing') return;
    if (e.target !== this.renderer.domElement) return;
    if (this.camPointerId !== null) return;
    this.camPointerId = e.pointerId;
    this.isDraggingCam = true;
    this.camVelYaw = 0;
    this.camVelPitch = 0;
    this.lastPointerX = e.clientX;
    this.lastPointerY = e.clientY;
  };

  private onPointerMove = (e: PointerEvent) => {
    if (!this.isDraggingCam || e.pointerId !== this.camPointerId) return;
    const dx = e.clientX - this.lastPointerX;
    const dy = e.clientY - this.lastPointerY;
    this.lastPointerX = e.clientX;
    this.lastPointerY = e.clientY;
    if (Math.abs(dx) > 160 || Math.abs(dy) > 160) return;
    this.orbitIdleTimer = 0;
    if (this.ridingFerris) {
      const dyaw = -dx * 0.0068;
      const dpitch = -dy * 0.0052;
      this.ferrisLookYaw += dyaw;
      this.ferrisLookPitch = THREE.MathUtils.clamp(this.ferrisLookPitch + dpitch, -0.78, 0.72);
      this.camVelYaw = dyaw * 22;
      this.camVelPitch = dpitch * 22;
    } else {
      const dyaw = -dx * 0.008;
      const dpitch = dy * 0.0052;
      this.orbitYawOffset += dyaw;
      this.orbitPitch = THREE.MathUtils.clamp(this.orbitPitch + dpitch, 0.08, 0.95);
      this.camVelYaw = dyaw * 22;
      this.camVelPitch = dpitch * 22;
    }
  };

  private onPointerUp = (e: PointerEvent) => {
    if (e.pointerId !== this.camPointerId) return;
    this.camPointerId = null;
    this.isDraggingCam = false;
  };

  private onResize = () => {
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
    this.composer?.setSize(w, h);
    this.renderCurrentFrame();
  };

  private renderCurrentFrame(): void {
    if (!this.isSoftwareGl && this.themeStyle === 'rally' && this.timeMode === 'night' && this.composer) {
      this.composer.render();
    } else {
      this.renderer.render(this.scene, this.camera);
    }
  }

  private isNearFerrisWheel(): boolean {
    const px = this.chassisBody.position.x;
    const py = this.chassisBody.position.y;
    const pz = this.chassisBody.position.z;
    if (isPointInTunnel(px, py, pz)) return false;
    return Math.hypot(px - this.landmarks.ferrisBasePos.x, pz - this.landmarks.ferrisBasePos.z) < 15.0;
  }

  private findNearbyStation() {
    const px = this.chassisBody.position.x;
    const py = this.chassisBody.position.y;
    const pz = this.chassisBody.position.z;
    if (isPointInTunnel(px, py, pz)) return null;
    for (const st of this.landmarks.stations) {
      if (!this.config.gamesEnabled[st.gameId]) continue;
      if (Math.hypot(px - st.x, pz - st.z) < st.radius) {
        return st;
      }
    }
    return null;
  }

  private startLoop(): void {
    const tick = () => {
      if (this.disposed) return;
      const now = performance.now();
      const rawDt = (now - this.lastTime) / 1000;
      this.lastTime = now;
      const dt = Math.min(rawDt, 0.05);
      this.elapsed += dt;

      if (!this.paused) {
        this.stepSimulation(dt);
        this.renderCurrentFrame();
      }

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
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private stepSimulation(dt: number): void {
    // 1. World animations (sea waves, ferris wheel + upright cabins + pulsing heart, riso drum, wireframes, wildlife, crystals)
    const sea = classifySeaState(this.weather?.windSpeedKmh ?? 10);
    this.terrain.oceanUniforms.uTime.value = this.elapsed;
    this.terrain.oceanUniforms.uWavePhase.value += dt * sea.waveSpeed;

    const wheelRot = this.elapsed * 0.26;
    this.landmarks.ferrisWheel.rotation.x = wheelRot;
    for (const pod of this.landmarks.ferrisPods) {
      pod.rotation.x = -wheelRot;
    }
    if (this.landmarks.loversHeart) {
      const heartPulse = 1.0 + Math.sin(this.elapsed * 5.2) * 0.16;
      this.landmarks.loversHeart.scale.setScalar(heartPulse);
    }

    this.landmarks.risoDrum.rotation.y = this.elapsed * 1.8;
    for (const wf of this.landmarks.wireframes) {
      wf.rotation.y = this.elapsed * 0.22;
    }
    this.landmarks.monolithFoam.update(this.elapsed, this.weather?.windSpeedKmh ?? 10);
    this.wildlife.update(dt, this.elapsed);
    this.inflatables.update(
      dt,
      this.elapsed,
      this.weather?.windDirectionDeg ?? 45,
      this.weather?.windSpeedKmh ?? 12
    );

    // Step 4 AI Go-Karts along continuous 1000m circuit & check player bumper collisions
    stepGokartAi(this.aiKarts, dt, this.elapsed);
    for (let i = 0; i < this.aiKarts.length; i++) {
      const k = this.aiKarts[i];
      const rig = this.aiKartRigs[i];
      if (!rig) continue;
      rig.root.position.set(k.worldX, GOKART_TRACK_Y + 0.13, k.worldZ);
      rig.root.rotation.y = k.yaw;
      rig.frontWheelLeftPivot.rotation.y = k.steerAngle;
      rig.frontWheelRightPivot.rotation.y = k.steerAngle;
      for (const wm of rig.wheelMeshes) {
        wm.rotation.x = k.wheelSpin;
      }

      if (this.heliPhase === 'idle' && Math.abs(this.chassisBody.position.y - GOKART_TRACK_Y) < 2.8) {
        const bump = applyPlayerBumpToKart(
          k,
          this.chassisBody.position.x,
          this.chassisBody.position.z,
          this.chassisBody.velocity.x,
          this.chassisBody.velocity.z
        );
        if (bump.hit) {
          this.chassisBody.position.x += bump.pushPlayerX;
          this.chassisBody.position.z += bump.pushPlayerZ;
          this.chassisBody.velocity.x *= 0.86;
          this.chassisBody.velocity.z *= 0.86;
          if (bump.impactSpeed > 6) {
            audioSynth.playImpact(Math.min(1.8, bump.impactSpeed * 0.12));
          } else {
            audioSynth.playPlasticClack();
          }
        }
      }
    }

    for (const c of this.landmarks.crystals) {
      if (!c.mesh.visible) continue;
      c.mesh.rotation.y = this.elapsed * 1.9;
      c.mesh.position.y = c.y + Math.sin(this.elapsed * 2.5 + c.id) * 0.25;
    }

    // 2. Vehicle Controls & Physics
    this.waterCooldown = Math.max(0, this.waterCooldown - dt);
    this.boingCooldown = Math.max(0, this.boingCooldown - dt);
    this.cowCooldown = Math.max(0, this.cowCooldown - dt);
    this.duckCooldown = Math.max(0, this.duckCooldown - dt);
    this.turboActiveTimer = Math.max(0, this.turboActiveTimer - dt);
    this.turboCooldownTimer = Math.max(0, this.turboCooldownTimer - dt);
    if (this.hornFlashTimer > 0) {
      this.hornFlashTimer = Math.max(0, this.hornFlashTimer - dt);
      if (this.hornFlashTimer === 0) this.updateHeadlightsForTime();
    }
    if (this.heliPhase !== 'idle') {
      this.stepHelicopterAirlift(dt);
      this.visualChassisY = this.chassisBody.position.y;
    } else {
      this.applyVehicleControls(dt);
      this.world.step(1 / 60, dt, 3);
      this.preventTerrainSink();
      const cp = this.chassisBody.position;
      const onRamp = isPointOnAnyRamp(cp.x, cp.z) || bridgeDeckInfoAt(cp.x, cp.z).onBridge;
      this.chassisBody.velocity.y = clampVerticalVelocitySpike(this.chassisBody.velocity.y, onRamp);
      this.checkWaterHazard();
      this.visualChassisY +=
        (this.chassisBody.position.y - this.visualChassisY) * Math.min(1, dt * 16);
    }

    // Keep shadow frustum centered around active vehicle view (casts crisp shadows onto North Beach & Blocco Creativo)
    if (!this.isSoftwareGl) {
      this.sunLight.target.position.set(
        this.chassisBody.position.x,
        0,
        this.chassisBody.position.z - 28
      );
      this.sunLight.position.copy(this.sunLight.target.position).add(this.sunLightOffset);
      this.sunLight.target.updateMatrixWorld();
    }

    // 3. Sync Vehicle (smoothed vertical body to avoid micro-hop) & Grounded Wheels
    this.vehicleVisual.root.position.set(
      this.chassisBody.position.x,
      this.visualChassisY,
      this.chassisBody.position.z
    );
    this.vehicleVisual.root.quaternion.set(
      this.chassisBody.quaternion.x,
      this.chassisBody.quaternion.y,
      this.chassisBody.quaternion.z,
      this.chassisBody.quaternion.w
    );

    for (let i = 0; i < this.vehicle.wheelInfos.length; i++) {
      this.vehicle.updateWheelTransform(i);
      const t = this.vehicle.wheelInfos[i].worldTransform;
      const wm = this.vehicleVisual.wheelMeshes[i];
      if (wm) {
        wm.position.set(t.position.x, t.position.y, t.position.z);
        wm.quaternion.set(t.quaternion.x, t.quaternion.y, t.quaternion.z, t.quaternion.w);
      }
    }

    // 4. Sync Dynamic Physics Props (Bowling Pins, Cans, Rally Props, Giant Ball, Thrown Balls)
    for (const p of this.landmarks.bowlingPins) {
      p.mesh.position.set(p.body.position.x, p.body.position.y, p.body.position.z);
      p.mesh.quaternion.set(p.body.quaternion.x, p.body.quaternion.y, p.body.quaternion.z, p.body.quaternion.w);
    }
    for (const c of this.landmarks.cans) {
      c.mesh.position.set(c.body.position.x, c.body.position.y, c.body.position.z);
      c.mesh.quaternion.set(c.body.quaternion.x, c.body.quaternion.y, c.body.quaternion.z, c.body.quaternion.w);
    }
    if (this.themeStyle === 'rally') {
      for (const rp of this.landmarks.rallyPhysicsProps) {
        rp.mesh.position.set(rp.body.position.x, rp.body.position.y, rp.body.position.z);
        rp.mesh.quaternion.set(rp.body.quaternion.x, rp.body.quaternion.y, rp.body.quaternion.z, rp.body.quaternion.w);
      }
    }
    this.stepGoalAndBall(dt);
    const gb = this.landmarks.giantBall;
    gb.mesh.position.set(gb.body.position.x, gb.body.position.y, gb.body.position.z);
    gb.mesh.quaternion.set(gb.body.quaternion.x, gb.body.quaternion.y, gb.body.quaternion.z, gb.body.quaternion.w);

    for (let i = this.thrownBalls.length - 1; i >= 0; i--) {
      const tb = this.thrownBalls[i];
      tb.life -= dt;
      tb.mesh.position.set(tb.body.position.x, tb.body.position.y, tb.body.position.z);
      tb.mesh.quaternion.set(tb.body.quaternion.x, tb.body.quaternion.y, tb.body.quaternion.z, tb.body.quaternion.w);
      if (tb.life <= 0) {
        this.scene.remove(tb.mesh);
        this.world.removeBody(tb.body);
        this.thrownBalls.splice(i, 1);
      }
    }

    // 5. Interactive Tree Shakes/Surprises, Pole Vibration, Grass Bending, Trails, Dust, Splash, Wind, Fireworks, Remote Cars
    this.stepTreeAnimationsAndEffects(dt);
    this.stepPoleAnimations(dt);
    this.stepApexBollards(dt);
    this.updateGrassBending(dt);
    if (this.themeStyle === 'riso' || this.confettiTrailUnlocked) {
      this.updateInkTrails();
    }
    this.updateDustPuffs(dt);
    this.updateSplashParticles(dt);
    this.updateWeatherStationAndRain(dt);
    this.updateFireworks(dt);
    this.stepRemotePlayers(dt);

    // 6. Crystal pickup, Interactive Cow Dodge/Moo/Pink Poop, Pond Duck Quack & Giant 3D Piano Keys
    const px = this.chassisBody.position.x;
    const py = this.chassisBody.position.y;
    const pz = this.chassisBody.position.z;
    for (const c of this.landmarks.crystals) {
      if (!c.mesh.visible) continue;
      if (Math.hypot(px - c.x, pz - c.z) < 3.6 && Math.abs(py - c.y) < 3.5) {
        c.mesh.visible = false;
        this.collectedCrystals.add(c.id);
        audioSynth.playCrystal();
        this.callbacks.onCollectCrystal(c.id);
      }
    }

    const speedMs = this.chassisBody.velocity.length();
    if (this.cowCooldown <= 0 && this.heliPhase === 'idle') {
      const cowPositions = this.wildlife.getCowPositions();
      for (let ci = 0; ci < cowPositions.length; ci++) {
        const cowPos = cowPositions[ci];
        const dCow = Math.hypot(px - cowPos.x, pz - cowPos.z);
        if (dCow < 3.8 && py < 6.0) {
          this.cowCooldown = 0.85;
          const res = this.wildlife.bumpCow(ci, px, pz, 0.35);
          audioSynth.playCowMoo();
          if (res.droppedPoop) {
            window.setTimeout(() => audioSynth.playPlop(), 90);
          }
          if (dCow < 2.35 && speedMs > 1.2) {
            const awayX = (px - cowPos.x) / (dCow || 1);
            const awayZ = (pz - cowPos.z) / (dCow || 1);
            this.chassisBody.velocity.x = this.chassisBody.velocity.x * 0.65 + awayX * 2.8;
            this.chassisBody.velocity.z = this.chassisBody.velocity.z * 0.65 + awayZ * 2.8;
          }
          break;
        }
      }
    }

    if (this.duckCooldown <= 0 && this.heliPhase === 'idle' && py < 4.0) {
      for (const duckPos of this.wildlife.getDuckPositions()) {
        if (Math.hypot(px - duckPos.x, pz - duckPos.z) < 8.5) {
          this.duckCooldown = 2.1;
          audioSynth.playDuckQuack();
          break;
        }
      }
    }

    // Giant 3D Piano key press & animation
    let hitKeyIdx = -1;
    const nearPianoGround = Math.abs(py - groundHeightAt(px, pz)) < 1.9;
    this.landmarks.pianoKeys.forEach((pk, idx) => {
      pk.pressedTimer = Math.max(0, pk.pressedTimer - dt);
      if (nearPianoGround && Math.abs(px - pk.x) < 1.05 && Math.abs(pz - pk.z) < 4.1) {
        hitKeyIdx = idx;
      }
      const targetY = pk.pressedTimer > 0 ? pk.baseY - 0.13 : pk.baseY;
      pk.mesh.position.y = THREE.MathUtils.lerp(pk.mesh.position.y, targetY, Math.min(1, dt * 18));
    });
    if (hitKeyIdx !== -1 && hitKeyIdx !== this.activePianoKeyIdx) {
      this.activePianoKeyIdx = hitKeyIdx;
      const hitKey = this.landmarks.pianoKeys[hitKeyIdx];
      hitKey.pressedTimer = 0.38;
      audioSynth.playPianoNote(hitKey.freq);
    } else if (hitKeyIdx === -1) {
      this.activePianoKeyIdx = -1;
    }

    // 6b. Go-Kart 1000m Track Automatic Lap Timer
    const lapStep = stepLapTracker(
      this.lapTracker,
      this.prevCarX,
      this.prevCarZ,
      px,
      pz,
      py,
      dt
    );
    this.lapTracker = lapStep.state;
    this.prevCarX = px;
    this.prevCarZ = pz;

    if (lapStep.event) {
      if (lapStep.event.type === 'lap_started') {
        audioSynth.playLapChime(false);
      } else if (lapStep.event.type === 'lap_invalid') {
        this.callbacks.onGokartLapInvalid?.(lapStep.event.missingSectors ?? 1);
      } else if (
        lapStep.event.type === 'lap_complete' &&
        lapStep.event.lapMs !== undefined &&
        lapStep.event.coinsAwarded !== undefined
      ) {
        audioSynth.playLapChime(Boolean(lapStep.event.isNewBest));
        if (this.lapTracker.bestLapMs !== null) {
          try {
            window.localStorage.setItem('mvcca_gokart_best_lap_ms', String(this.lapTracker.bestLapMs));
          } catch {
            // ignore storage errors
          }
        }
        this.callbacks.onGokartLapComplete?.(
          lapStep.event.lapMs,
          Boolean(lapStep.event.isNewBest),
          lapStep.event.coinsAwarded,
          this.lapTracker.bestLapMs
        );
      }
    }

    // 7. Camera Chase / Ferris Ride / Title Flyover
    this.updateCamera(dt);

    // 8. Audio & Throttled React HUD Snapshot (<= 10Hz)
    const speedKmh = Math.round(speedMs * 3.6);
    const inTunnel = isPointInTunnel(px, py, pz);
    const inUnderpass = isPointInGokartUnderpass(px, py, pz);
    const inBoostRunway = isPointInUnderpassBoostZone(px, py, pz);
    const limiterNow = !this.lapTracker.inZone && !inUnderpass && !inBoostRunway;
    if (this.mode === 'playing' && limiterNow !== this.lastLimiterActive) {
      this.lastLimiterActive = limiterNow;
      this.callbacks.onLimiterStateChange?.(limiterNow);
    }
    const bridgeInfo = bridgeDeckInfoAt(px, pz);
    const surf = inTunnel || inUnderpass ? 'road' : bridgeInfo.onBridge ? 'road' : getSurfaceType(px, pz);
    const onGround = inUnderpass
      ? Math.abs(py - gokartUnderpassFloorY(pz)) < 2.2
      : inTunnel
        ? py < TUNNEL_FLOOR_Y + 2.2
        : bridgeInfo.onBridge
          ? Math.abs(py - bridgeInfo.deckY) < 2.2
          : Math.abs(py - tunnelFloorHeightAt(px, pz)) < 2.4 || py > SCHOOL_HEIGHT - 1.2;
    audioSynth.updateEngine(
      speedKmh,
      this.heliPhase !== 'idle',
      surf,
      onGround,
      this.currentHasThrottle,
      this.paused || this.mode !== 'playing'
    );

    this.hudEmitAccum += dt;
    if (this.hudEmitAccum >= 0.1) {
      this.hudEmitAccum = 0;
      const euler = new THREE.Euler().setFromQuaternion(this.vehicleVisual.root.quaternion, 'YXZ');
      const nearStation = this.findNearbyStation();
      const nearSign = !inTunnel && !inUnderpass
        ? this.landmarks.signs.find((s) => Math.hypot(px - s.x, pz - s.z) < 7.5)
        : undefined;
      const nearCrystal = this.landmarks.crystals.find(
        (c) => c.mesh.visible && Math.hypot(px - c.x, pz - c.z) < 12
      );

      let bowlingKnocked = 0;
      for (const p of this.landmarks.bowlingPins) {
        if (Math.abs(p.body.position.y - p.initialPos.y) > 0.25 || p.body.quaternion.x * p.body.quaternion.x + p.body.quaternion.z * p.body.quaternion.z > 0.12) {
          bowlingKnocked++;
        }
      }
      let cansKnocked = 0;
      for (const c of this.landmarks.cans) {
        if (c.body.position.y < c.initialPos.y - 0.35 || Math.hypot(c.body.position.x - c.initialPos.x, c.body.position.z - c.initialPos.z) > 0.6) {
          cansKnocked++;
        }
      }

      const sectorsVisitedCount = this.lapTracker.sectorsVisited.filter(Boolean).length;

      this.callbacks.onHudUpdate({
        speedKmh,
        playerX: px,
        playerZ: pz,
        playerYaw: euler.y,
        nearSchoolParking: isNearSchoolParking(px, pz, py),
        nearFerrisWheel: this.isNearFerrisWheel(),
        ridingFerrisWheel: this.ridingFerris,
        nearbyGameId: nearStation ? nearStation.gameId : null,
        nearbySignText: nearSign ? nearSign.text : null,
        nearbyCrystalId: nearCrystal ? nearCrystal.id : null,
        isInWater: !inTunnel && !inUnderpass && isPointInWater(px, pz, py),
        inTunnel,
        inUnderpass,
        speedLimiterActive: limiterNow,
        helicopterActive: this.heliPhase === 'approach' || this.heliPhase === 'carry',
        turboActive: this.turboActiveTimer > 0,
        turboCooldown01: this.turboCooldownTimer > 0 ? Math.min(1, this.turboCooldownTimer / 4.2) : 0,
        bowlingKnocked,
        cansKnocked,
        inGokartZone: this.lapTracker.inZone,
        gokartLapMs: this.lapTracker.currentLapMs,
        gokartBestLapMs: this.lapTracker.bestLapMs,
        gokartLastLapMs: this.lapTracker.lastLapMs,
        gokartLapCount: this.lapTracker.lapCount,
        gokartSectorsVisited: sectorsVisitedCount,
        gokartTotalSectors: GOKART_TOTAL_SECTORS,
      });
    }
  }

  private applyVehicleControls(dt = 0.016): void {
    const canDrive = this.mode === 'playing' && !this.ridingFerris;
    let accelInput = 0;
    let steerInput = 0;
    let braking = this.ridingFerris;

    let rawSteerInput = 0;
    let usingAnalogSteer = false;

    if (canDrive) {
      const up = this.keys.has('w') || this.keys.has('arrowup');
      const down = this.keys.has('s') || this.keys.has('arrowdown');
      const left = this.keys.has('a') || this.keys.has('arrowleft');
      const right = this.keys.has('d') || this.keys.has('arrowright');
      const handbrake = this.keys.has(' ');

      if (up) accelInput += 1;
      if (down) accelInput -= 1;
      if (left) rawSteerInput += 1;
      if (right) rawSteerInput -= 1;

      if (Math.abs(this.joyThrottle) > 0.02) accelInput = this.joyThrottle;
      if (Math.abs(this.joySteer) > 0.02) {
        rawSteerInput = -this.joySteer;
        usingAnalogSteer = !this.joyIsDigital;
      }
      if (this.gyroEnabled && Math.abs(this.gyroSteer) > 0.02) {
        rawSteerInput = this.gyroSteer;
        usingAnalogSteer = true;
      }

      braking = handbrake;
    }

    // Smooth progressive steering for touch arrow buttons & keyboard (never snaps!), crisp for analog joypad/gyro
    if (usingAnalogSteer) {
      this.steerRamp = stepProgressiveSteering(this.steerRamp, rawSteerInput, dt, 14.0, 14.0);
    } else {
      this.steerRamp = stepProgressiveSteering(this.steerRamp, rawSteerInput, dt, 4.6, 8.4);
    }
    steerInput = this.steerRamp;

    // Responsive electric-vehicle throttle curve
    const rampRate = accelInput === 0 ? 8.5 : 16.0;
    this.throttleRamp += (accelInput - this.throttleRamp) * Math.min(1, dt * rampRate);
    if (Math.abs(accelInput) < 0.02 && Math.abs(this.throttleRamp) < 0.02) {
      this.throttleRamp = 0;
    }

    // Smart speed limiter (75 km/h island, 130 km/h Go-Kart asphalt, 21-24 km/h Go-Kart off-track bogging, 168 km/h underpass boost!)
    const p = this.chassisBody.position;
    const inTun = isPointInTunnel(p.x, p.y, p.z);
    const inUnderpass = isPointInGokartUnderpass(p.x, p.y, p.z);
    const inBoostZone = isPointInUnderpassBoostZone(p.x, p.y, p.z);
    const onNorthRamp =
      Math.abs(p.x - NORTH_BEACH_RAMP.x) <= NORTH_BEACH_RAMP.width * 0.58 &&
      p.z <= NORTH_BEACH_RAMP.zStart + 2 &&
      p.z >= NORTH_BEACH_RAMP.zEnd - 3;
    const bridge = bridgeDeckInfoAt(p.x, p.z);
    const surf = inTun || inUnderpass || onNorthRamp ? 'road' : bridge.onBridge ? 'road' : getSurfaceType(p.x, p.z);

    this.currentHasThrottle =
      canDrive && (Math.abs(accelInput) > 0.03 || this.turboActiveTimer > 0 || (inBoostZone && Math.hypot(this.chassisBody.velocity.x, this.chassisBody.velocity.z) > 8));

    if (this.bollardPenaltyTimer > 0) {
      this.bollardPenaltyTimer = Math.max(0, this.bollardPenaltyTimer - dt);
    }

    const distFromGokartEdge = this.lapTracker.inZone
      ? distanceToGokartTrack(p.x, p.z).dist
      : undefined;

    const speedCap = resolveVehicleMaxSpeedKmh({
      inGokartZone: this.lapTracker.inZone,
      inUnderpass,
      onNorthBeachLaunch: onNorthRamp,
      surface: surf,
      distFromGokartEdge,
      bollardPenaltyActive: this.bollardPenaltyTimer > 0,
      driveSpeedScale: this.config.driveSpeed,
      turboActive: this.turboActiveTimer > 0,
    });
    const effectiveMaxSpeedMs = speedCap.maxKmh / 3.6;
    const turboMult = this.turboActiveTimer > 0 ? 1.18 : 1.0;

    const horizSpeed = Math.hypot(this.chassisBody.velocity.x, this.chassisBody.velocity.z);
    if (horizSpeed > effectiveMaxSpeedMs) {
      const bleedRate = speedCap.isBogged ? (surf === 'sand' ? 7.4 : 6.2) : speedCap.limiterActive ? 3.8 : 2.8;
      const bleed = Math.exp(-dt * bleedRate);
      const nextHoriz = effectiveMaxSpeedMs + (horizSpeed - effectiveMaxSpeedMs) * bleed;
      const ratio = nextHoriz / (horizSpeed || 1);
      this.chassisBody.velocity.x *= ratio;
      this.chassisBody.velocity.z *= ratio;
    }

    const forwardDir = this._v2.set(0, 0, 1).applyQuaternion(
      this._q1.set(
        this.chassisBody.quaternion.x,
        this.chassisBody.quaternion.y,
        this.chassisBody.quaternion.z,
        this.chassisBody.quaternion.w
      )
    );
    const forwardSpeedMs =
      this.chassisBody.velocity.x * forwardDir.x + this.chassisBody.velocity.z * forwardDir.z;

    // Subtle steering wobble when bogged down off-track on Go-Kart grass/sand (anti-cut tactile feel)
    if (speedCap.isBogged && horizSpeed > 2.2) {
      this.bogWobblePhase += dt * (surf === 'sand' ? 13.5 : 10.5);
      const wobble = Math.sin(this.bogWobblePhase) * (surf === 'sand' ? 0.14 : 0.09);
      steerInput = THREE.MathUtils.clamp(steerInput + wobble, -1, 1);
    }

    const effectiveAccel =
      this.turboActiveTimer > 0 && Math.abs(this.throttleRamp) < 0.4 ? 1.0 : this.throttleRamp;

    // Magnetic acceleration runway inside Go-Kart underground underpass heading North toward BLOCCO CREATIVO!
    if (canDrive && inBoostZone && forwardDir.z < -0.25 && (effectiveAccel > 0.05 || forwardSpeedMs > 5.0)) {
      const boostTarget = UNDERPASS_BOOST_SPEED_MS * Math.max(0.85, this.config.driveSpeed);
      if (forwardSpeedMs < boostTarget) {
        const gain = Math.min(boostTarget - forwardSpeedMs, dt * 28.0);
        this.chassisBody.velocity.x += forwardDir.x * gain;
        this.chassisBody.velocity.z += forwardDir.z * gain;
      }
      // Gentle magnetic center guidance toward x = 0 so launch aligns cleanly with NORTH_BEACH_RAMP
      const centerErr = GOKART_UNDERPASS.x - p.x;
      if (Math.abs(centerErr) > 0.35 && Math.abs(steerInput) < 0.25) {
        this.chassisBody.velocity.x += THREE.MathUtils.clamp(centerErr * 1.4, -2.5, 2.5) * dt;
      }
    }

    const maxCruiseForTorque = inBoostZone
      ? Math.max(effectiveMaxSpeedMs, CAR_MAX_CRUISE_SPEED_MS * this.config.driveSpeed)
      : effectiveMaxSpeedMs;
    const enginePush = computeElectricDriveForce({
      forwardSpeedMs,
      maxSpeedMs: maxCruiseForTorque,
      baseForce: (speedCap.isBogged ? 1550 : inBoostZone ? 3100 : 2350) * this.config.driveSpeed,
      accelInput: effectiveAccel,
      turboMult,
      surfaceMult: speedCap.isBogged ? 0.85 : 1.0,
    });

    const inTrackCornerZone = this.lapTracker.inZone && surf === 'road' && !inUnderpass;
    const speedKmhNow = horizSpeed * 3.6;
    const maxSteer = computeSpeedSensitiveMaxSteer(speedKmhNow, inBoostZone);
    this.lastSteerInput = steerInput;

    // Rear-biased grip balance (rear frictionSlip strictly > front) to prevent high-speed spin-outs
    const wheelSlip = computeWheelFrictionSlip({
      isBogged: speedCap.isBogged,
      surface: surf,
      speedKmh: speedKmhNow,
      inTrackAsphalt: inTrackCornerZone,
    });
    this.vehicle.wheelInfos[0].frictionSlip = wheelSlip.front;
    this.vehicle.wheelInfos[1].frictionSlip = wheelSlip.front;
    this.vehicle.wheelInfos[2].frictionSlip = wheelSlip.rear;
    this.vehicle.wheelInfos[3].frictionSlip = wheelSlip.rear;

    // Subtle speed-proportional downforce on grounded wheels for rock-solid road holding
    let wheelsOnGround = 0;
    for (let i = 0; i < this.vehicle.wheelInfos.length; i++) {
      if (this.vehicle.wheelInfos[i].isInContact) wheelsOnGround++;
    }
    const downforce = computeWheelDownforce(horizSpeed, wheelsOnGround);
    if (downforce > 0) {
      this.chassisBody.applyForce(new CANNON.Vec3(0, -downforce, 0), this.chassisBody.position);
    }

    // Light vertical Y-axis yaw damping to stabilize corner exits at 130+ km/h
    this.chassisBody.angularVelocity.y = stabilizeHighSpeedYawRate(
      this.chassisBody.angularVelocity.y,
      horizSpeed,
      steerInput,
      dt,
      wheelsOnGround
    );

    // Note: in cannon-es RaycastVehicle with indexRightAxis=0 & indexUpAxis=1,
    // forwardWS points along local -Z; negate enginePush so +accel pushes along local +Z.
    const engineForce = -enginePush;
    const steerVal = steerInput * maxSteer;

    // 4WD electric launch & smooth climb up Via delle Fontanelle (11.5m hill!)
    this.vehicle.applyEngineForce(engineForce, 2);
    this.vehicle.applyEngineForce(engineForce, 3);
    this.vehicle.applyEngineForce(engineForce * 0.5, 0);
    this.vehicle.applyEngineForce(engineForce * 0.5, 1);

    this.vehicle.setSteeringValue(steerVal, 0);
    this.vehicle.setSteeringValue(steerVal, 1);

    const brakeForce = braking ? 30 : Math.abs(accelInput) < 0.05 ? 2.0 : 0;
    for (let i = 0; i < 4; i++) {
      this.vehicle.setBrake(brakeForce, i);
    }

    if (this.vehicleVisual) {
      const isBrakingVisual = braking || accelInput < -0.1;
      this.vehicleVisual.brakelightMat.emissiveIntensity = isBrakingVisual ? 2.6 : 0.25;
    }

    // Gentle uprighting assist if car tips too steeply
    const upVec = this._v1.set(0, 1, 0).applyQuaternion(
      this._q1.set(
        this.chassisBody.quaternion.x,
        this.chassisBody.quaternion.y,
        this.chassisBody.quaternion.z,
        this.chassisBody.quaternion.w
      )
    );
    if (upVec.y < 0.35) {
      this.chassisBody.angularVelocity.scale(0.85, this.chassisBody.angularVelocity);
      const cp = this.chassisBody.position;
      const floorH = isPointInGokartUnderpass(cp.x, cp.y, cp.z)
        ? gokartUnderpassFloorY(cp.z)
        : isPointInTunnel(cp.x, cp.y, cp.z)
          ? TUNNEL_FLOOR_Y
          : roadSurfaceHeightAt(cp.x, cp.z);
      this.chassisBody.position.y = Math.max(cp.y, floorH + 1.2);
      const euler = new THREE.Euler().setFromQuaternion(this._q1, 'YXZ');
      this.chassisBody.quaternion.setFromEuler(0, euler.y, 0);
    }
  }

  private preventTerrainSink(): void {
    const p = this.chassisBody.position;
    if (isPointInGokartUnderpass(p.x, p.y, p.z)) {
      const minY = gokartUnderpassFloorY(p.z) + 0.56;
      if (p.y < minY) {
        this.chassisBody.position.y = minY;
        if (this.chassisBody.velocity.y < 0) this.chassisBody.velocity.y = 0;
      }
      return;
    }
    const inTun = isPointInTunnel(p.x, p.y, p.z);
    if (inTun) {
      const minY = TUNNEL_FLOOR_Y + 0.56;
      if (p.y < minY) {
        this.chassisBody.position.y = minY;
        if (this.chassisBody.velocity.y < 0) this.chassisBody.velocity.y = 0;
      }
      return;
    }
    const bridge = bridgeDeckInfoAt(p.x, p.z);
    if (bridge.onBridge && p.y >= bridge.deckY - 1.2) {
      const minY = bridge.deckY + 0.52;
      if (p.y < minY) {
        this.chassisBody.position.y = minY;
        if (this.chassisBody.velocity.y < 0) this.chassisBody.velocity.y = 0;
      }
      return;
    }
    if (isPointInWater(p.x, p.z, p.y)) return;
    const surfaceY = p.y > SCHOOL_HEIGHT - 2.6 ? groundHeightAt(p.x, p.z) : tunnelFloorHeightAt(p.x, p.z);
    const minY = surfaceY + 0.56;
    if (p.y < minY) {
      this.chassisBody.position.y = minY;
      if (this.chassisBody.velocity.y < 0) this.chassisBody.velocity.y = 0;
    }
  }

  private checkWaterHazard(): void {
    if (this.waterCooldown > 0) return;
    const p = this.chassisBody.position;
    if (isPointInGokartUnderpass(p.x, p.y, p.z)) return;
    const bridge = bridgeDeckInfoAt(p.x, p.z);
    if (
      !isPointInTunnel(p.x, p.y, p.z) &&
      !(bridge.onBridge && p.y >= bridge.deckY - 0.8) &&
      isPointInWater(p.x, p.z, p.y) &&
      p.y < WATER_LEVEL + 0.4
    ) {
      // Car dips slightly with splash, then MVCCA Helicopter rescues!
      this.spawnSplash(p.x, WATER_LEVEL, p.z);
      audioSynth.playSplash();
      const safe = getNearestSafeShore(p.x, p.z);
      const fromBloccoZone = isInBloccoCreativoSeaZone(p.x, p.z);
      this.waterCooldown = 4.0;
      // When rescued from the North "BLOCCO CREATIVO" sea zone, face smoothly toward the school piazza exit
      this.summonHelicopterAirlift(safe.x, safe.z, fromBloccoZone ? 0 : undefined);
    }
  }

  private stepHelicopterAirlift(dt: number): void {
    const animDt = this.isSoftwareGl ? Math.max(dt, 0.28) : dt;
    this.heliTimer += animDt;
    this.helicopter.mainRotor.rotation.y += animDt * 26;
    this.helicopter.tailRotor.rotation.x += animDt * 32;

    if (this.heliPhase === 'approach') {
      const t = Math.min(1, this.heliTimer / 0.65);
      const hx = THREE.MathUtils.lerp(this.heliStartPos.x + 24, this.heliStartPos.x, t);
      const hy = THREE.MathUtils.lerp(this.heliStartPos.y + 20, this.heliStartPos.y + 6.5, t);
      const hz = THREE.MathUtils.lerp(this.heliStartPos.z + 24, this.heliStartPos.z, t);
      this.helicopter.group.position.set(hx, hy, hz);
      this.helicopter.group.lookAt(this.heliTargetPos.x, hy, this.heliTargetPos.z);
      if (t >= 1) {
        this.heliPhase = 'carry';
        this.heliTimer = 0;
      }
    } else if (this.heliPhase === 'carry') {
      const horizDist = Math.hypot(
        this.heliTargetPos.x - this.heliStartPos.x,
        this.heliTargetPos.z - this.heliStartPos.z
      );
      const carryDuration = horizDist > 200 ? 1.85 : 1.35;
      const t = Math.min(1, this.heliTimer / carryDuration);
      const smooth = t * t * (3 - 2 * t);
      const arcPeak = Math.max(16, Math.min(30, horizDist * 0.065));
      const arcLift = Math.sin(t * Math.PI) * arcPeak;
      const cx = THREE.MathUtils.lerp(this.heliStartPos.x, this.heliTargetPos.x, smooth);
      const cy = THREE.MathUtils.lerp(this.heliStartPos.y, this.heliTargetPos.y, smooth) + arcLift;
      const cz = THREE.MathUtils.lerp(this.heliStartPos.z, this.heliTargetPos.z, smooth);

      this.chassisBody.position.set(cx, cy, cz);
      this.chassisBody.velocity.setZero();
      this.chassisBody.angularVelocity.setZero();
      this.helicopter.group.position.set(cx, cy + 6.2, cz);
      this.helicopter.group.lookAt(this.heliTargetPos.x, cy + 6.2, this.heliTargetPos.z);

      if (t >= 1) {
        this.heliPhase = 'depart';
        this.heliTimer = 0;
        this.hudEmitAccum = 0.2;
        this.chassisBody.velocity.setZero();
        this.chassisBody.angularVelocity.setZero();
        this.throttleRamp = 0;
        const finalYaw =
          this.heliTargetYaw !== null
            ? this.heliTargetYaw
            : new THREE.Euler().setFromQuaternion(
                this._q1.set(
                  this.chassisBody.quaternion.x,
                  this.chassisBody.quaternion.y,
                  this.chassisBody.quaternion.z,
                  this.chassisBody.quaternion.w
                ),
                'YXZ'
              ).y;
        this.chassisBody.quaternion.setFromEuler(0, finalYaw, 0);
        this.heliTargetYaw = null;
        this.orbitYawOffset = 0;
      }
    } else if (this.heliPhase === 'depart') {
      const t = Math.min(1, this.heliTimer / 0.7);
      this.helicopter.group.position.y += animDt * 20;
      this.helicopter.group.position.x -= animDt * 16;
      this.world.step(1 / 60, dt, 2);
      if (t >= 1) {
        this.heliPhase = 'idle';
        this.helicopter.group.visible = false;
      }
    }
  }

  private updateGrassBending(dt: number): void {
    const px = this.chassisBody.position.x;
    const pz = this.chassisBody.position.z;
    const recover = Math.min(1, dt * 6);

    const updateSet = (mesh: THREE.InstancedMesh, data: TerrainBuildResult['grassData']) => {
      let dirty = false;
      for (let i = 0; i < data.length; i++) {
        const g = data[i];
        const dx = g.baseX - px;
        const dz = g.baseZ - pz;
        const distSq = dx * dx + dz * dz;
        let targetBX = 0;
        let targetBZ = 0;
        if (distSq < 7.8) {
          const dist = Math.sqrt(distSq) || 0.1;
          const strength = (1 - dist / 2.8) * 1.15;
          targetBX = (dz / dist) * strength;
          targetBZ = -(dx / dist) * strength;
        }
        if (Math.abs(g.bendX - targetBX) > 0.01 || Math.abs(g.bendZ - targetBZ) > 0.01) {
          g.bendX = THREE.MathUtils.lerp(g.bendX, targetBX, recover);
          g.bendZ = THREE.MathUtils.lerp(g.bendZ, targetBZ, recover);
          this._dummy.position.set(g.baseX, g.baseY, g.baseZ);
          this._dummy.rotation.set(g.bendX, g.rotY, g.bendZ);
          this._dummy.scale.setScalar(g.scale);
          this._dummy.updateMatrix();
          mesh.setMatrixAt(i, this._dummy.matrix);
          dirty = true;
        }
      }
      if (dirty) mesh.instanceMatrix.needsUpdate = true;
    };

    updateSet(this.terrain.grassMesh, this.terrain.grassData);
    updateSet(this.terrain.flowerMesh, this.terrain.flowerData);
  }

  private updateInkTrails(): void {
    if ((!this.config.trailsEnabled && !this.confettiTrailUnlocked) || this.heliPhase !== 'idle') return;
    if (this.themeStyle !== 'riso' && !this.confettiTrailUnlocked) return;
    const p = this.chassisBody.position;
    if (this.lastTrailPos.distanceToSquared(this._v1.set(p.x, p.y, p.z)) < (this.confettiTrailUnlocked ? 0.9 : 1.3)) return;
    const speed = this.chassisBody.velocity.length();
    if (speed < 2.0) return;

    this.lastTrailPos.set(p.x, p.y, p.z);
    const inTun = isPointInTunnel(p.x, p.y, p.z);
    const gh = inTun ? TUNNEL_FLOOR_Y : roadSurfaceHeightAt(p.x, p.z);
    if (p.y - gh > 1.7) return;

    const confettiPalette = [RISO_HEX.pink, RISO_HEX.blue, RISO_HEX.yellow, RISO_HEX.green, RISO_HEX.terracotta];

    for (const rearIdx of [2, 3]) {
      const wt = this.vehicle.wheelInfos[rearIdx].worldTransform;
      const wy = (inTun ? TUNNEL_FLOOR_Y : roadSurfaceHeightAt(wt.position.x, wt.position.z)) + 0.11;
      this._dummy.position.set(wt.position.x, wy, wt.position.z);
      this._dummy.quaternion.set(
        this.chassisBody.quaternion.x,
        this.chassisBody.quaternion.y,
        this.chassisBody.quaternion.z,
        this.chassisBody.quaternion.w
      );
      if (this.confettiTrailUnlocked) {
        this._dummy.rotateY((Math.random() - 0.5) * 1.1);
        this._dummy.scale.set(1.25, 1, 0.58);
      } else {
        this._dummy.scale.set(1, 1, 1);
      }
      this._dummy.updateMatrix();
      this.trailMesh.setMatrixAt(this.trailIndex, this._dummy.matrix);
      if (this.confettiTrailUnlocked) {
        const hex = confettiPalette[(this.trailIndex + rearIdx) % confettiPalette.length];
        this.trailMesh.setColorAt(this.trailIndex, new THREE.Color(hex));
      } else {
        this.trailMesh.setColorAt(
          this.trailIndex,
          new THREE.Color(this.trailIndex % 2 === 0 ? RISO_HEX.pink : RISO_HEX.blue)
        );
      }
      this.trailIndex = (this.trailIndex + 1) % this.TRAIL_CAP;
    }
    this.trailMesh.instanceMatrix.needsUpdate = true;
    if (this.trailMesh.instanceColor) this.trailMesh.instanceColor.needsUpdate = true;
  }

  private updateDustPuffs(dt: number): void {
    this.dustCooldown = Math.max(0, this.dustCooldown - dt);
    const speed = this.chassisBody.velocity.length();
    const p = this.chassisBody.position;
    const inTun = isPointInTunnel(p.x, p.y, p.z);
    const inUnderpass = isPointInGokartUnderpass(p.x, p.y, p.z);
    const surf = inTun || inUnderpass ? 'road' : getSurfaceType(p.x, p.z);
    const refH = inUnderpass
      ? gokartUnderpassFloorY(p.z)
      : inTun
        ? TUNNEL_FLOOR_Y
        : roadSurfaceHeightAt(p.x, p.z);
    const nearGround = p.y - refH < 1.7;
    const onSand = surf === 'sand';
    const boggedOffTrack = this.lapTracker.inZone && !inUnderpass && (surf === 'sand' || surf === 'grass');
    const drifting = Math.abs(this.lastSteerInput) > 0.15 || speed > 8.0 || onSand || boggedOffTrack;

    if (
      (this.themeStyle === 'rally' || onSand || boggedOffTrack) &&
      this.heliPhase === 'idle' &&
      nearGround &&
      speed > (boggedOffTrack ? 1.8 : onSand ? 2.4 : 4.2) &&
      drifting &&
      this.dustCooldown <= 0
    ) {
      this.dustCooldown = boggedOffTrack ? 0.032 : onSand ? 0.038 : 0.045;
      for (const rearIdx of [2, 3]) {
        const wt = this.vehicle.wheelInfos[rearIdx].worldTransform;
        this.spawnDustPuff(wt.position.x, wt.position.y - 0.25, wt.position.z);
      }
    }

    let anyActive = false;
    for (let i = 0; i < this.dustState.length; i++) {
      const d = this.dustState[i];
      if (d.life <= 0) continue;
      anyActive = true;
      d.life -= dt;
      d.x += d.vx * dt;
      d.y += d.vy * dt;
      d.z += d.vz * dt;
      const t = Math.max(0, d.life / d.maxLife);
      const scale = d.life > 0 ? (1.4 - t * 0.7) * t * 1.5 : 0.001;
      this._dummy.position.set(d.x, d.life > 0 ? d.y : -50, d.z);
      this._dummy.scale.setScalar(Math.max(0.001, scale));
      this._dummy.updateMatrix();
      this.dustMesh.setMatrixAt(i, this._dummy.matrix);
    }
    this.dustMesh.visible = this.themeStyle === 'rally' || anyActive;
    if (anyActive) this.dustMesh.instanceMatrix.needsUpdate = true;
  }

  private updateSplashParticles(dt: number): void {
    let anyActive = false;
    for (let i = 0; i < this.splashState.length; i++) {
      const p = this.splashState[i];
      if (p.life <= 0) continue;
      anyActive = true;
      p.life -= dt;
      p.vy -= 14 * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      this._dummy.position.set(p.x, p.life > 0 ? p.y : -50, p.z);
      this._dummy.scale.setScalar(Math.max(0.01, p.life));
      this._dummy.updateMatrix();
      this.splashParticles.setMatrixAt(i, this._dummy.matrix);
    }
    if (anyActive) this.splashParticles.instanceMatrix.needsUpdate = true;
  }

  private updateWeatherStationAndRain(dt: number): void {
    const windSpeed = this.weather?.windSpeedKmh ?? 12;
    const windDir = this.weather?.windDirectionDeg ?? 45;
    const ws = this.school.weatherStation;

    // Spin 3-cup anemometer proportionally to real wind speed
    ws.anemometerSpinner.rotation.y += dt * (0.65 + windSpeed * 0.38);

    // Point windsock downwind (meteorological direction = FROM deg -> local +Z blows toward -deg)
    const targetYaw =
      -THREE.MathUtils.degToRad(windDir) +
      Math.sin(this.elapsed * (1.8 + windSpeed * 0.08)) * 0.08;
    const diff = Math.atan2(
      Math.sin(targetYaw - ws.windsockPivot.rotation.y),
      Math.cos(targetYaw - ws.windsockPivot.rotation.y)
    );
    ws.windsockPivot.rotation.y += diff * Math.min(1, dt * 3.5);

    // Droop when calm, stretch horizontally & wave faster with higher windSpeedKmh
    const windNorm = THREE.MathUtils.clamp(windSpeed / 26, 0.12, 1.0);
    const droopBase = (1 - windNorm) * 0.55;
    const waveFreq = 3.5 + windSpeed * 0.25;
    ws.windsockSegments.forEach((seg, idx) => {
      const wave = Math.sin(this.elapsed * waveFreq - idx * 0.9) * (0.04 + windNorm * 0.08);
      seg.rotation.x = droopBase * (idx * 0.24) + wave;
      seg.rotation.y = Math.cos(this.elapsed * (waveFreq * 0.8) - idx * 0.8) * (0.04 + windNorm * 0.07);
    });

    if (this.rainMesh && this.rainMesh.visible) {
      const px = this.chassisBody.position.x;
      const py = this.chassisBody.position.y;
      const pz = this.chassisBody.position.z;
      const windRad = THREE.MathUtils.degToRad(windDir);
      const driftX = -Math.sin(windRad) * (windSpeed * 0.18);
      const driftZ = -Math.cos(windRad) * (windSpeed * 0.18);
      const isSnow = this.weather?.condition === 'snow';
      const fallMult = isSnow ? 0.26 : 1.0;

      for (let i = 0; i < this.rainDrops.length; i++) {
        const d = this.rainDrops[i];
        d.y -= d.speed * fallMult * dt;
        d.x += driftX * dt;
        d.z += driftZ * dt;
        if (d.y < Math.max(0, py - 2)) {
          d.y = py + 16 + Math.random() * 14;
          d.x = px + (Math.random() - 0.5) * 68;
          d.z = pz + (Math.random() - 0.5) * 68;
        }
        this._dummy.position.set(d.x, d.y, d.z);
        this._dummy.rotation.set(driftZ * 0.015, 0, -driftX * 0.015);
        this._dummy.scale.set(isSnow ? 2.4 : 1, isSnow ? 0.16 : 1, isSnow ? 2.4 : 1);
        this._dummy.updateMatrix();
        this.rainMesh.setMatrixAt(i, this._dummy.matrix);
      }
      this.rainMesh.instanceMatrix.needsUpdate = true;
    }
  }

  private triggerStreetLampHit(pole: PoleRig): void {
    if (!pole.bulbMat || !pole.pointLight) return;
    const nextHex = nextStreetLampColor(pole.colorHex, pole.lit);
    pole.lit = true;
    pole.colorHex = nextHex;
    pole.bulbMat.color.setHex(nextHex);
    pole.bulbMat.emissive.setHex(nextHex);
    pole.pointLight.color.setHex(nextHex);
    pole.pointLight.intensity = 40;
    pole.bulbMat.emissiveIntensity = 3.0;
  }

  private spawnTreeSurprise(tree: TreeRig): void {
    const palette = [0xff48b0, 0x0078bf, 0xffb511, 0x4db870, 0xe85d4a, 0xa855f7];
    const kind = Math.floor(Math.random() * 3);
    const canopyY = tree.y + 4.1 * tree.scale;

    if (kind === 0) {
      // 1. 3-5 colorful bouncy soft balls dropping from foliage
      const count = 3 + Math.floor(Math.random() * 3);
      for (let i = 0; i < count; i++) {
        const g = new THREE.Group();
        const color = palette[(i + Math.floor(Math.random() * palette.length)) % palette.length];
        const m = new THREE.Mesh(
          this.sharedBallGeo,
          new THREE.MeshStandardMaterial({ color, roughness: 0.35 })
        );
        g.add(m);
        const angle = (i / count) * Math.PI * 2 + Math.random() * 0.5;
        const x = tree.x + Math.cos(angle) * 1.1;
        const z = tree.z + Math.sin(angle) * 1.1;
        g.position.set(x, canopyY, z);
        this.scene.add(g);
        this.treeEffects.push({
          kind: 'ball',
          group: g,
          x,
          y: canopyY,
          z,
          vx: Math.cos(angle) * (2.6 + Math.random() * 2.2),
          vy: 1.5 + Math.random() * 2.5,
          vz: Math.sin(angle) * (2.6 + Math.random() * 2.2),
          bounces: 0,
          life: 4.5,
        });
      }
    } else if (kind === 1) {
      // 2. 2-4 colorful flapping birds launching into the sky
      const count = 2 + Math.floor(Math.random() * 3);
      for (let i = 0; i < count; i++) {
        const g = new THREE.Group();
        const color = palette[(i * 2 + Math.floor(Math.random() * palette.length)) % palette.length];
        const birdMat = new THREE.MeshStandardMaterial({
          color,
          roughness: 0.45,
          side: THREE.DoubleSide,
        });
        const body = new THREE.Mesh(this.sharedBirdBodyGeo, birdMat);
        body.rotation.x = Math.PI / 2;
        const leftWing = new THREE.Mesh(this.sharedWingGeo, birdMat);
        leftWing.position.set(-0.28, 0.04, 0);
        const rightWing = new THREE.Mesh(this.sharedWingGeo, birdMat);
        rightWing.position.set(0.28, 0.04, 0);
        g.add(body, leftWing, rightWing);

        const angle = Math.random() * Math.PI * 2;
        const x = tree.x + Math.cos(angle) * 0.9;
        const z = tree.z + Math.sin(angle) * 0.9;
        g.position.set(x, canopyY, z);
        this.scene.add(g);
        this.treeEffects.push({
          kind: 'bird',
          group: g,
          leftWing,
          rightWing,
          x,
          y: canopyY,
          z,
          vx: Math.cos(angle) * (4.5 + Math.random() * 3.0),
          vy: 4.8 + Math.random() * 2.4,
          vz: Math.sin(angle) * (4.5 + Math.random() * 3.0),
          phase: Math.random() * Math.PI * 2,
          life: 4.5,
        });
      }
    } else {
      // 3. 1-3 floating balloons in varied shapes (sphere, heart, diamond star) with hanging strings
      const count = 1 + Math.floor(Math.random() * 3);
      for (let i = 0; i < count; i++) {
        const g = new THREE.Group();
        const color = palette[(i + Math.floor(Math.random() * palette.length)) % palette.length];
        const bMat = new THREE.MeshStandardMaterial({
          color,
          roughness: 0.25,
          emissive: color,
          emissiveIntensity: 0.14,
        });
        const shapeIdx = Math.floor(Math.random() * 3);
        const geo =
          shapeIdx === 0
            ? this.sharedBalloonSphereGeo
            : shapeIdx === 1
              ? this.sharedBalloonHeartGeo
              : this.sharedBalloonStarGeo;
        const top = new THREE.Mesh(geo, bMat);
        top.position.y = 0.52;
        const str = new THREE.Mesh(
          this.sharedBalloonStringGeo,
          new THREE.MeshBasicMaterial({ color: 0xfaf7f0 })
        );
        str.position.y = -0.25;
        g.add(top, str);

        const angle = (i / Math.max(1, count)) * Math.PI * 2 + Math.random() * 0.6;
        const x = tree.x + Math.cos(angle) * 0.8;
        const z = tree.z + Math.sin(angle) * 0.8;
        g.position.set(x, canopyY, z);
        this.scene.add(g);
        this.treeEffects.push({
          kind: 'balloon',
          group: g,
          x,
          y: canopyY,
          z,
          vx: Math.cos(angle) * 0.65,
          vy: 2.3 + Math.random() * 1.1,
          vz: Math.sin(angle) * 0.65,
          phase: Math.random() * Math.PI * 2,
          life: 5.5,
        });
      }
    }
  }

  private stepApexBollards(dt: number): void {
    const bollards = this.landmarks.apexBollards;
    if (!bollards || bollards.length === 0) return;

    const p = this.chassisBody.position;
    const v = this.chassisBody.velocity;
    const canHit = this.mode === 'playing' && this.heliPhase === 'idle' && !this.ridingFerris;

    for (let i = 0; i < bollards.length; i++) {
      const b = bollards[i];
      if (canHit && !b.knocked) {
        if (
          Math.abs(p.y - b.homeY) < 2.2 &&
          Math.hypot(p.x - b.homeX, p.z - b.homeZ) < BOLLARD_HIT_RADIUS_M
        ) {
          const seed = (i % 2 === 0 ? 1 : -1) * (0.6 + Math.random() * 0.8);
          triggerApexBollardHit(b, p.x, p.z, v.x, v.z, seed);
          // Apply 1.2s soft sand-like speed penalty (~25 km/h max) without bouncing the car
          this.bollardPenaltyTimer = Math.max(this.bollardPenaltyTimer, BOLLARD_PENALTY_DURATION_S);
          audioSynth.playBollardClack(Math.hypot(v.x, v.z));
        }
      }

      if (b.knocked || b.popTimer > 0) {
        const { scale } = stepApexBollardPhysics(b, dt, (x, z) =>
          Math.max(WATER_LEVEL - 0.6, groundHeightAt(x, z))
        );
        b.group.position.set(b.x, b.y, b.z);
        b.group.rotation.set(b.rotX, b.rotY, b.rotZ);
        b.group.scale.setScalar(scale);
      }
    }
  }

  private stepTreeAnimationsAndEffects(dt: number): void {
    for (const tr of this.terrain.treeRigs) {
      if (tr.cooldown > 0) tr.cooldown = Math.max(0, tr.cooldown - dt);
      if (tr.shakeTime > 0) {
        tr.shakeTime += dt;
        const env = Math.exp(-tr.shakeTime * 5.0);
        const osc = Math.sin(tr.shakeTime * 24) * tr.shakeAmp * env;
        tr.group.rotation.z = -tr.shakeDirX * osc;
        tr.group.rotation.x = tr.shakeDirZ * osc;
        if (tr.shakeTime > 1.25) {
          tr.shakeTime = 0;
          tr.group.rotation.set(0, 0, 0);
        }
      }
    }

    for (let i = this.treeEffects.length - 1; i >= 0; i--) {
      const fx = this.treeEffects[i];
      fx.life -= dt;
      if (fx.kind === 'ball') {
        fx.vy -= 16 * dt;
        fx.x += fx.vx * dt;
        fx.y += fx.vy * dt;
        fx.z += fx.vz * dt;
        const floorY = groundHeightAt(fx.x, fx.z) + 0.34;
        if (fx.y <= floorY) {
          fx.y = floorY;
          if (fx.vy < -1.2) {
            fx.vy = Math.abs(fx.vy) * 0.68;
            fx.vx *= 0.86;
            fx.vz *= 0.86;
            if (fx.bounces < 2) {
              fx.bounces++;
              audioSynth.playBoing(1.25 + fx.bounces * 0.1);
            }
          } else {
            fx.vy = 0;
          }
        }
        fx.group.position.set(fx.x, fx.y, fx.z);
        if (fx.life < 0.7) fx.group.scale.setScalar(Math.max(0.01, fx.life / 0.7));
      } else if (fx.kind === 'bird') {
        fx.x += fx.vx * dt;
        fx.y += (fx.vy + Math.sin(this.elapsed * 5 + fx.phase) * 0.8) * dt;
        fx.z += fx.vz * dt;
        fx.group.position.set(fx.x, fx.y, fx.z);
        fx.group.rotation.y = Math.atan2(fx.vx, fx.vz);
        const flap = Math.sin(this.elapsed * 22 + fx.phase) * 0.65;
        fx.leftWing.rotation.z = flap;
        fx.rightWing.rotation.z = -flap;
        if (fx.life < 0.8) fx.group.scale.setScalar(Math.max(0.01, fx.life / 0.8));
      } else {
        fx.x += (fx.vx + Math.sin(this.elapsed * 2.2 + fx.phase) * 0.45) * dt;
        fx.y += fx.vy * dt;
        fx.z += (fx.vz + Math.cos(this.elapsed * 1.9 + fx.phase) * 0.45) * dt;
        fx.group.position.set(fx.x, fx.y, fx.z);
        fx.group.rotation.z = Math.sin(this.elapsed * 2.5 + fx.phase) * 0.14;
        if (fx.life < 0.8) fx.group.scale.setScalar(Math.max(0.01, fx.life / 0.8));
      }

      if (fx.life <= 0) {
        this.scene.remove(fx.group);
        fx.group.traverse((obj) => {
          if (obj instanceof THREE.Mesh && !Array.isArray(obj.material)) {
            obj.material.dispose();
          }
        });
        this.treeEffects.splice(i, 1);
      }
    }
  }

  private stepPoleAnimations(dt: number): void {
    for (const pr of this.landmarks.poleRigs) {
      if (pr.cooldown > 0) pr.cooldown = Math.max(0, pr.cooldown - dt);
      if (pr.vibTime > 0) {
        pr.vibTime += dt;
        const env = Math.exp(-pr.vibTime * 7.2);
        const osc = Math.sin(pr.vibTime * 38) * pr.vibAmp * env;
        pr.pivot.rotation.z = -pr.vibDirX * osc;
        pr.pivot.rotation.x = pr.vibDirZ * osc;
        if (pr.vibTime > 0.9) {
          pr.vibTime = 0;
          pr.pivot.rotation.set(0, 0, 0);
        }
      }
    }
  }

  private updateFireworks(dt: number): void {
    if (!this.fireworkMesh || !this.fireworkMesh.visible) return;

    this.fireworkTimer -= dt;
    if (this.fireworkTimer <= 0) {
      this.fireworkTimer = 0.85 + Math.random() * 0.9;
      const slot = this.fireworkParticles.find((p) => p.life <= 0);
      if (slot) {
        const lx = this.landmarks.ferrisBasePos.x;
        const lz = this.landmarks.ferrisBasePos.z;
        const fx = Math.random() < 0.7 ? lx + (Math.random() - 0.5) * 38 : (Math.random() - 0.5) * 140;
        const fz = Math.random() < 0.7 ? lz + (Math.random() - 0.5) * 38 : (Math.random() - 0.5) * 140;
        const fwPalette = [0xff48b0, 0x0078bf, 0xffb511, 0x4db870, 0xff7043, 0xa855f7];
        slot.x = fx;
        slot.y = groundHeightAt(fx, fz) + 2.5;
        slot.z = fz;
        slot.vx = (Math.random() - 0.5) * 3.5;
        slot.vy = 28 + Math.random() * 7;
        slot.vz = (Math.random() - 0.5) * 3.5;
        slot.targetY = 30 + Math.random() * 22;
        slot.maxLife = 2.2;
        slot.life = 2.2;
        slot.isRocket = true;
        slot.color.setHex(fwPalette[Math.floor(Math.random() * fwPalette.length)]);
        audioSynth.playFireworkLaunch();
      }
    }

    let dirtyColors = false;
    for (let i = 0; i < this.fireworkParticles.length; i++) {
      const p = this.fireworkParticles[i];
      if (p.life <= 0) {
        this._dummy.position.set(0, -80, 0);
        this._dummy.scale.setScalar(0.001);
        this._dummy.updateMatrix();
        this.fireworkMesh.setMatrixAt(i, this._dummy.matrix);
        continue;
      }

      p.life -= dt;
      if (p.isRocket) {
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.z += p.vz * dt;
        this._dummy.position.set(p.x, p.y, p.z);
        this._dummy.scale.set(0.85, 2.8, 0.85);
        this._dummy.updateMatrix();
        this.fireworkMesh.setMatrixAt(i, this._dummy.matrix);
        this.fireworkMesh.setColorAt(i, p.color);
        dirtyColors = true;

        // Leave glowing spark trail behind rising rocket
        if (Math.random() < 0.55) {
          const trail = this.fireworkParticles.find((sp) => sp.life <= 0 && sp !== p);
          if (trail) {
            trail.x = p.x + (Math.random() - 0.5) * 0.4;
            trail.y = p.y - 0.8;
            trail.z = p.z + (Math.random() - 0.5) * 0.4;
            trail.vx = (Math.random() - 0.5) * 1.4;
            trail.vy = -2.0;
            trail.vz = (Math.random() - 0.5) * 1.4;
            trail.maxLife = 0.28;
            trail.life = 0.28;
            trail.isRocket = false;
            trail.color.setHex(0xffe69c);
          }
        }

        if (p.y >= p.targetY || p.life <= 0.1) {
          p.life = 0;
          p.isRocket = false;
          audioSynth.playFireworkBurst();
          // Spawn radial starburst particles
          const palette2 = [0xff48b0, 0xffd066, 0x5eead4, 0x60a5fa, 0xfb7185, 0xc084fc];
          const secColor = new THREE.Color(palette2[Math.floor(Math.random() * palette2.length)]);
          let spawned = 0;
          for (let j = 0; j < this.fireworkParticles.length && spawned < 42; j++) {
            const sp = this.fireworkParticles[j];
            if (sp.life > 0 || sp === p) continue;
            const theta = Math.random() * Math.PI * 2;
            const phi = Math.acos(2 * Math.random() - 1);
            const spd = 11 + Math.random() * 14;
            sp.x = p.x;
            sp.y = p.y;
            sp.z = p.z;
            sp.vx = Math.sin(phi) * Math.cos(theta) * spd;
            sp.vy = Math.cos(phi) * spd + 3.5;
            sp.vz = Math.sin(phi) * Math.sin(theta) * spd;
            sp.maxLife = 1.45 + Math.random() * 0.65;
            sp.life = sp.maxLife;
            sp.isRocket = false;
            sp.color.copy(spawned % 2 === 0 ? p.color : secColor);
            spawned++;
          }
        }
      } else {
        p.vy -= 10.5 * dt;
        p.vx *= 0.985;
        p.vz *= 0.985;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.z += p.vz * dt;
        const frac = Math.max(0, p.life / p.maxLife);
        this._dummy.position.set(p.x, p.y, p.z);
        this._dummy.scale.setScalar(0.5 + frac * 1.35);
        this._dummy.updateMatrix();
        this.fireworkMesh.setMatrixAt(i, this._dummy.matrix);
        this.fireworkMesh.setColorAt(i, p.color);
        dirtyColors = true;
      }
    }
    this.fireworkMesh.instanceMatrix.needsUpdate = true;
    if (dirtyColors && this.fireworkMesh.instanceColor) {
      this.fireworkMesh.instanceColor.needsUpdate = true;
    }
  }

  private initGoalBurstPool(): void {
    const geo = new THREE.SphereGeometry(0.34, 8, 6);
    const mat = new THREE.MeshBasicMaterial({ color: 0xffffff, fog: false });
    const CAP = 64;
    this.goalBurstMesh = new THREE.InstancedMesh(geo, mat, CAP);
    this.goalBurstMesh.frustumCulled = false;
    this.goalBurstMesh.visible = false;
    const white = new THREE.Color(0xffffff);
    for (let i = 0; i < CAP; i++) {
      this.goalBurstParticles.push({
        x: 0,
        y: -80,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        life: 0,
        maxLife: 1.4,
        color: white.clone(),
      });
      this._dummy.position.set(0, -80, 0);
      this._dummy.scale.setScalar(0.001);
      this._dummy.updateMatrix();
      this.goalBurstMesh.setMatrixAt(i, this._dummy.matrix);
      this.goalBurstMesh.setColorAt(i, white);
    }
    this.goalBurstMesh.instanceMatrix.needsUpdate = true;
    if (this.goalBurstMesh.instanceColor) this.goalBurstMesh.instanceColor.needsUpdate = true;
    this.scene.add(this.goalBurstMesh);
  }

  private spawnGoalBurst(x: number, y: number, z: number): void {
    if (!this.goalBurstMesh) return;
    this.goalBurstMesh.visible = true;
    const palette = [...FOOTBALL_BALL_COLORS, 0xffffff, 0xff48b0];
    for (let i = 0; i < this.goalBurstParticles.length; i++) {
      const p = this.goalBurstParticles[i];
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(2 * Math.random() - 1);
      const spd = 9 + Math.random() * 14;
      p.x = x;
      p.y = y + 2.0;
      p.z = z;
      p.vx = Math.sin(phi) * Math.cos(theta) * spd;
      p.vy = Math.abs(Math.cos(phi)) * spd + 5.5;
      p.vz = Math.sin(phi) * Math.sin(theta) * spd;
      p.maxLife = 1.2 + Math.random() * 0.65;
      p.life = p.maxLife;
      p.color.setHex(palette[i % palette.length]);
    }
  }

  private stepGoalAndBall(dt: number): void {
    if (this.goalBurstMesh && this.goalBurstMesh.visible) {
      let anyAlive = false;
      for (let i = 0; i < this.goalBurstParticles.length; i++) {
        const p = this.goalBurstParticles[i];
        if (p.life <= 0) {
          this._dummy.position.set(0, -80, 0);
          this._dummy.scale.setScalar(0.001);
          this._dummy.updateMatrix();
          this.goalBurstMesh.setMatrixAt(i, this._dummy.matrix);
          continue;
        }
        anyAlive = true;
        p.life -= dt;
        p.vy -= 12 * dt;
        p.vx *= 0.985;
        p.vz *= 0.985;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.z += p.vz * dt;
        const frac = Math.max(0, p.life / p.maxLife);
        this._dummy.position.set(p.x, p.y, p.z);
        this._dummy.scale.setScalar(0.45 + frac * 1.35);
        this._dummy.updateMatrix();
        this.goalBurstMesh.setMatrixAt(i, this._dummy.matrix);
        this.goalBurstMesh.setColorAt(i, p.color);
      }
      this.goalBurstMesh.instanceMatrix.needsUpdate = true;
      if (this.goalBurstMesh.instanceColor) this.goalBurstMesh.instanceColor.needsUpdate = true;
      if (!anyAlive) this.goalBurstMesh.visible = false;
    }

    const gb = this.landmarks.giantBall;
    if (this.goalPhase === 'active') {
      const side = detectFootballGoal(gb.body.position.x, gb.body.position.y, gb.body.position.z);
      if (side) {
        this.pendingBallColorHex = pickNextBallColor(this.ballColorHex);
        this.goalPhase = 'celebrating';
        this.goalTimer = 0.65;
        this.spawnGoalBurst(gb.body.position.x, gb.body.position.y, gb.body.position.z);
        audioSynth.playFanfare();
        audioSynth.playFireworkBurst();
        this.callbacks.onFootballGoal?.(side, this.pendingBallColorHex);
      }
    } else if (this.goalPhase === 'celebrating') {
      this.goalTimer -= dt;
      if (this.goalTimer <= 0) {
        this.goalPhase = 'dropping';
        this.ballColorHex = this.pendingBallColorHex;
        this.landmarks.setGiantBallColor(this.ballColorHex);
        gb.body.position.set(FOOTBALL_PITCH.centerX, FOOTBALL_PITCH.groundY + 24, FOOTBALL_PITCH.centerZ);
        gb.body.velocity.setZero();
        gb.body.angularVelocity.setZero();
        gb.body.wakeUp();
      }
    } else {
      // Gentle respawn drop onto center spot
      gb.body.position.x = FOOTBALL_PITCH.centerX;
      gb.body.position.z = FOOTBALL_PITCH.centerZ;
      gb.body.velocity.x = 0;
      gb.body.velocity.z = 0;
      if (gb.body.velocity.y < -7.5) gb.body.velocity.y = -7.5;
      if (gb.body.position.y <= FOOTBALL_PITCH.groundY + FOOTBALL_PITCH.ballRadius + 0.55) {
        this.goalPhase = 'active';
      }
    }
  }

  private stepRemotePlayers(dt: number): void {
    if (this.remoteVehicles.size === 0) return;
    const lerpK = Math.min(1, dt * 10);
    const px = this.chassisBody.position.x;
    const py = this.chassisBody.position.y;
    const pz = this.chassisBody.position.z;

    for (const rv of this.remoteVehicles.values()) {
      rv.curX += (rv.targetX - rv.curX) * lerpK;
      rv.curY += (rv.targetY - rv.curY) * lerpK;
      rv.curZ += (rv.targetZ - rv.curZ) * lerpK;
      rv.curYaw = lerpAngleYaw(rv.curYaw, rv.targetYaw, lerpK);

      rv.rig.root.position.set(rv.curX, rv.curY, rv.curZ);
      rv.rig.root.rotation.y = rv.curYaw;
      rv.rig.root.visible = this.showRemotePlayers;
      rv.nameSprite.visible = this.showRemotePlayers;

      rv.wheelSpin += (rv.speedMs * dt) / 0.38;
      for (const wm of rv.rig.wheelMeshes) {
        wm.rotation.x = rv.wheelSpin;
      }

      if (rv.hornFlashTimer > 0) {
        rv.hornFlashTimer = Math.max(0, rv.hornFlashTimer - dt);
        const flashIntensity = rv.hornFlashTimer > 0 ? 4.4 : 0.35;
        rv.rig.headlightMats.forEach((m) => {
          m.emissiveIntensity = flashIntensity;
        });
      }

      if (rv.bubbleTimer > 0) {
        rv.bubbleTimer = Math.max(0, rv.bubbleTimer - dt);
        rv.bubbleSprite.visible = this.showRemotePlayers && rv.bubbleTimer > 0;
      }

      if (rv.bumpCooldown > 0) {
        rv.bumpCooldown = Math.max(0, rv.bumpCooldown - dt);
      }

      if (this.showRemotePlayers && this.heliPhase === 'idle' && Math.abs(py - rv.curY) < 2.2) {
        const dx = px - rv.curX;
        const dz = pz - rv.curZ;
        const dist = Math.hypot(dx, dz);
        if (dist > 0.01 && dist < 2.95) {
          const nx = dx / dist;
          const nz = dz / dist;
          const overlap = 2.95 - dist;
          this.chassisBody.position.x += nx * overlap * 0.7;
          this.chassisBody.position.z += nz * overlap * 0.7;
          if (rv.bumpCooldown <= 0) {
            rv.bumpCooldown = 0.45;
            this.chassisBody.velocity.x += nx * 3.8;
            this.chassisBody.velocity.z += nz * 3.8;
            audioSynth.playPlasticClack();
          }
        }
      }
    }
  }

  private updateCamera(dt: number): void {
    if (this.mode === 'title') {
      // Live World Flyover framing IIS Valdichiana school on the 11.5m hill + Island
      const angle = this.elapsed * 0.16;
      const targetPos = this._v1.set(
        SCHOOL_POS.x + Math.sin(angle) * 64,
        SCHOOL_HEIGHT + 24,
        SCHOOL_POS.z + Math.cos(angle) * 64
      );
      const targetLook = this._v2.set(SCHOOL_POS.x - 4, SCHOOL_HEIGHT + 5, SCHOOL_POS.z);
      const k = 1 - Math.exp(-3.5 * dt);
      this.currentCamPos.lerp(targetPos, k);
      this.currentCamLook.lerp(targetLook, k);
      this.camera.position.copy(this.currentCamPos);
      this.camera.lookAt(this.currentCamLook);
      return;
    }

    // Smooth rotational inertia when finger/mouse releases drag
    if (!this.isDraggingCam && (Math.abs(this.camVelYaw) > 0.001 || Math.abs(this.camVelPitch) > 0.001)) {
      if (this.ridingFerris) {
        this.ferrisLookYaw += this.camVelYaw * dt;
        this.ferrisLookPitch = THREE.MathUtils.clamp(this.ferrisLookPitch + this.camVelPitch * dt, -0.78, 0.72);
      } else {
        this.orbitYawOffset += this.camVelYaw * dt;
        this.orbitPitch = THREE.MathUtils.clamp(this.orbitPitch + this.camVelPitch * dt, 0.08, 0.95);
      }
      const decay = Math.exp(-8.5 * dt);
      this.camVelYaw *= decay;
      this.camVelPitch *= decay;
    }

    // Rideable Ferris Wheel Cabin #0 panoramic view
    if (this.ridingFerris && this.landmarks.ferrisPods[0]) {
      this.landmarks.ferrisPods[0].getWorldPosition(this._v1);
      this.currentCamPos.set(this._v1.x, this._v1.y + 0.22, this._v1.z);
      const cosP = Math.cos(this.ferrisLookPitch);
      this.currentCamLook.set(
        this.currentCamPos.x + Math.sin(this.ferrisLookYaw) * cosP * 24,
        this.currentCamPos.y + Math.sin(this.ferrisLookPitch) * 24,
        this.currentCamPos.z + Math.cos(this.ferrisLookYaw) * cosP * 24
      );
      this.camera.position.copy(this.currentCamPos);
      this.camera.lookAt(this.currentCamLook);
      return;
    }

    // Free 360 orbit while exploring: gently return behind car only after 2.6s of driving untouched
    const speed = this.chassisBody.velocity.length();
    if (!this.isDraggingCam && speed > 2.4) {
      this.orbitIdleTimer += dt;
      if (this.orbitIdleTimer > 2.6) {
        this.orbitYawOffset = THREE.MathUtils.damp(this.orbitYawOffset, 0, 1.8, dt);
      }
    } else if (!this.isDraggingCam && speed <= 2.4) {
      this.orbitIdleTimer = 0;
    }

    const carPos = this._v1.set(
      this.chassisBody.position.x,
      this.visualChassisY,
      this.chassisBody.position.z
    );
    const euler = new THREE.Euler().setFromQuaternion(this.vehicleVisual.root.quaternion, 'YXZ');
    const camYaw = euler.y + this.orbitYawOffset;
    const inTun = isPointInTunnel(carPos.x, carPos.y, carPos.z);
    const inUnderpass = isPointInGokartUnderpass(carPos.x, carPos.y, carPos.z);
    const underBridgeCover =
      inUnderpass &&
      carPos.z <= GOKART_UNDERPASS.bridgeCoverZMax + 3.5 &&
      carPos.z >= GOKART_UNDERPASS.bridgeCoverZMin - 3.5;

    const dist = inTun || underBridgeCover ? 6.3 : inUnderpass ? 8.2 : 10.5;
    const height = inTun || underBridgeCover ? 1.85 : inUnderpass ? 3.2 : 4.2 + this.orbitPitch * 7.5;

    const desiredX = carPos.x - Math.sin(camYaw) * dist;
    const desiredZ = carPos.z - Math.cos(camYaw) * dist;
    let desiredY: number;
    if (inTun) {
      desiredY = THREE.MathUtils.clamp(carPos.y + height, TUNNEL_FLOOR_Y + 1.4, TUNNEL_CEILING_Y - 1.2);
    } else if (underBridgeCover) {
      const uFloor = gokartUnderpassFloorY(carPos.z);
      desiredY = THREE.MathUtils.clamp(carPos.y + height, uFloor + 1.3, GOKART_UNDERPASS.ceilingY - 0.85);
    } else if (inUnderpass) {
      const uFloor = gokartUnderpassFloorY(desiredZ);
      desiredY = Math.max(carPos.y + height, uFloor + 1.8);
    } else {
      const groundUnderCam = groundHeightAt(desiredX, desiredZ);
      desiredY = Math.max(carPos.y + height, groundUnderCam + 2.0);
    }

    const kPos = 1 - Math.exp(-9.0 * dt);
    this.currentCamPos.lerp(this._v2.set(desiredX, desiredY, desiredZ), kPos);

    // Smooth centered 360° orbit around car axis when user looks sideways/behind
    const wrappedYaw = Math.abs(Math.atan2(Math.sin(this.orbitYawOffset), Math.cos(this.orbitYawOffset)));
    const lookAheadBlend = Math.max(0, 1 - wrappedYaw / 0.85);
    const lookAheadDist = (inTun || underBridgeCover ? 2.4 : 3.5) * lookAheadBlend;
    const lookAheadX = carPos.x + Math.sin(euler.y) * lookAheadDist;
    const lookAheadY = carPos.y + (inTun || underBridgeCover ? 1.1 : 1.5);
    const lookAheadZ = carPos.z + Math.cos(euler.y) * lookAheadDist;
    const kLook = 1 - Math.exp(-10.0 * dt);
    this.currentCamLook.lerp(this._v2.set(lookAheadX, lookAheadY, lookAheadZ), kLook);

    this.camera.position.copy(this.currentCamPos);
    this.camera.lookAt(this.currentCamLook);
  }

  public dispose(): void {
    this.disposed = true;
    for (const id of Array.from(this.remoteVehicles.keys())) {
      this.removeRemotePlayer(id);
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

export { PARKING_POS };
