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
  groundHeightAt,
  getNearestSafeShore,
  isNearSchoolParking,
  isPointInWater,
  PARKING_POS,
  SCHOOL_POS,
  SCHOOL_HEIGHT,
  WATER_LEVEL,
} from './terrainMath';
import { RALLY_HEX, RISO_HEX, setInkEdgesVisible } from './materials';
import { buildTerrainAndNature, TerrainBuildResult } from './terrainBuilder';
import { buildSchoolComplex, SchoolBuildResult } from './schoolBuilder';
import { buildLandmarksAndProps, LandmarksBuildResult } from './landmarksBuilder';
import { buildWildlifeSystem, WildlifeSystem } from './wildlifeBuilder';
import { buildVehicleVisual, VehicleVisualRig } from './vehicleBuilder';
import { buildMvccaHelicopter, HelicopterRig } from './helicopterBuilder';
import { audioSynth } from './audioSynth';

export interface EngineCallbacks {
  onHudUpdate: (snap: WorldHudSnapshot) => void;
  onTriggerGame: (gameId: GameId) => void;
  onCollectCrystal: (crystalId: number) => void;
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
  private starField: THREE.Points;

  private terrain!: TerrainBuildResult;
  private school!: SchoolBuildResult;
  private landmarks!: LandmarksBuildResult;
  private wildlife!: WildlifeSystem;
  private helicopter!: HelicopterRig;
  private vehicleVisual!: VehicleVisualRig;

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

  // Splash & Thrown Ball Pool
  private splashParticles!: THREE.InstancedMesh;
  private splashState: { x: number; y: number; z: number; vx: number; vy: number; vz: number; life: number }[] = [];
  private thrownBalls: { mesh: THREE.Mesh; body: CANNON.Body; life: number }[] = [];

  // Input & Controls
  private keys = new Set<string>();
  private joySteer = 0;
  private joyThrottle = 0;
  private gyroSteer = 0;
  private gyroEnabled = false;

  // Camera Orbit State
  private orbitYawOffset = 0;
  private orbitPitch = 0.28;
  private isDraggingCam = false;
  private lastPointerX = 0;
  private lastPointerY = 0;
  private currentCamPos = new THREE.Vector3(0, 20, 120);
  private currentCamLook = new THREE.Vector3(0, 4, 80);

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
  private waterCooldown = 0;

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
    this.camera = new THREE.PerspectiveCamera(58, aspect, 0.4, 700);
    this.camera.position.copy(this.currentCamPos);

    // Lighting
    this.hemiLight = new THREE.HemisphereLight(0xdaf0ff, 0xe8d9b5, 0.85);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight(0xfff5e0, 1.35);
    this.sunLight.position.set(80, 110, 65);
    this.sunLight.castShadow = !this.isSoftwareGl;
    if (!this.isSoftwareGl) {
      this.sunLight.shadow.mapSize.set(1024, 1024);
      const d = 140;
      this.sunLight.shadow.camera.left = -d;
      this.sunLight.shadow.camera.right = d;
      this.sunLight.shadow.camera.top = d;
      this.sunLight.shadow.camera.bottom = -d;
      this.sunLight.shadow.camera.near = 10;
      this.sunLight.shadow.camera.far = 290;
      this.sunLight.shadow.bias = -0.0005;
      this.sunLight.shadow.normalBias = 0.02;
    }
    this.scene.add(this.sunLight);

    // Night Starfield
    this.starField = this.buildStarField();
    this.scene.add(this.starField);

    // Physics World
    this.world = new CANNON.World({
      gravity: new CANNON.Vec3(0, -18, 0),
    });
    this.world.broadphase = new CANNON.SAPBroadphase(this.world);
    this.world.defaultContactMaterial.friction = 0.35;
    this.world.defaultContactMaterial.restitution = 0.15;

    // Build World Layers
    this.terrain = buildTerrainAndNature(this.renderer, this.isSoftwareGl);
    this.scene.add(this.terrain.group);
    this.world.addBody(this.terrain.heightfieldBody);

    this.school = buildSchoolComplex(this.renderer, this.isSoftwareGl);
    this.scene.add(this.school.group);
    this.school.colliders.forEach((b) => this.world.addBody(b));

    this.landmarks = buildLandmarksAndProps(this.renderer, this.config, this.isSoftwareGl);
    this.scene.add(this.landmarks.group);
    this.landmarks.staticColliders.forEach((b) => this.world.addBody(b));
    this.landmarks.bowlingPins.forEach((p) => this.world.addBody(p.body));
    this.landmarks.cans.forEach((c) => this.world.addBody(c.body));
    this.landmarks.rallyPhysicsProps.forEach((rp) => this.world.addBody(rp.body));
    this.world.addBody(this.landmarks.giantBall.body);

    // Hide already-collected crystals
    this.landmarks.crystals.forEach((c) => {
      c.mesh.visible = !this.collectedCrystals.has(c.id);
    });

    this.wildlife = buildWildlifeSystem();
    this.scene.add(this.wildlife.group);

    this.helicopter = buildMvccaHelicopter();
    this.scene.add(this.helicopter.group);

    this.initVehiclePhysics();
    this.rebuildVehicleVisual();
    this.initInkTrails();
    this.initDustPool();
    this.initSplashPool();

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
    const startX = -24;
    const startZ = 95.5;
    const startY = groundHeightAt(startX, startZ) + 1.2;

    this.chassisBody = new CANNON.Body({
      mass: 240,
      shape: new CANNON.Box(new CANNON.Vec3(0.95, 0.45, 1.85)),
      position: new CANNON.Vec3(startX, startY, startZ),
      angularDamping: 0.45,
      linearDamping: 0.05,
    });
    // Face East (+X) cleanly along the South Perimeter Road toward the roundabout
    this.chassisBody.quaternion.setFromEuler(0, Math.PI / 2, 0);

    this.vehicle = new CANNON.RaycastVehicle({
      chassisBody: this.chassisBody,
      indexRightAxis: 0,
      indexUpAxis: 1,
      indexForwardAxis: 2,
    });

    const wheelOptions = {
      radius: 0.38,
      directionLocal: new CANNON.Vec3(0, -1, 0),
      suspensionStiffness: 34,
      suspensionRestLength: 0.42,
      frictionSlip: 2.35, // subtle drift!
      dampingRelaxation: 3.4,
      dampingCompression: 4.2,
      maxSuspensionForce: 100000,
      rollInfluence: 0.06,
      axleLocal: new CANNON.Vec3(-1, 0, 0),
      chassisConnectionPointLocal: new CANNON.Vec3(0, 0, 0),
      maxSuspensionTravel: 0.35,
      customSlidingRotationalSpeed: -30,
      useCustomSlidingRotationalSpeed: true,
    };

    const wheelCoords: [number, number, number][] = [
      [-0.92, -0.05, 1.25], // Front Left
      [0.92, -0.05, 1.25], // Front Right
      [-0.92, -0.05, -1.25], // Rear Left
      [0.92, -0.05, -1.25], // Rear Right
    ];

    wheelCoords.forEach(([x, y, z]) => {
      wheelOptions.chassisConnectionPointLocal.set(x, y, z);
      this.vehicle.addWheel({ ...wheelOptions });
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

  public rebuildVehicleVisual(): void {
    if (this.vehicleVisual) {
      this.scene.remove(this.vehicleVisual.root);
      this.vehicleVisual.wheelMeshes.forEach((w) => this.scene.remove(w));
    }
    this.vehicleVisual = buildVehicleVisual(this.garage.vehicle, this.garage.color, this.garage.hat);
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
    if (!paused) {
      this.lastTime = performance.now();
    }
  }

  public setMode(next: 'title' | 'playing' | 'modal'): void {
    const wasTitle = this.mode === 'title';
    this.mode = next;
    if (next !== 'playing') {
      this.keys.clear();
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

  public setJoypad(steer: number, throttle: number): void {
    this.joySteer = steer;
    this.joyThrottle = throttle;
  }

  public setGyroSteer(enabled: boolean, steer: number): void {
    this.gyroEnabled = enabled;
    this.gyroSteer = steer;
  }

  public applyThemeStyle(theme: ThemeStyle): void {
    this.themeStyle = theme;
    const isRiso = theme === 'riso';

    setInkEdgesVisible(this.scene, isRiso);
    this.terrain.applyTheme(theme);
    this.school.applyTheme(theme);
    this.landmarks.applyTheme(theme);
    this.helicopter.applyTheme(theme);

    for (const rp of this.landmarks.rallyPhysicsProps) {
      rp.body.collisionResponse = !isRiso;
      if (isRiso) {
        rp.body.sleep();
      } else {
        rp.body.wakeUp();
      }
    }

    if (this.trailMesh) this.trailMesh.visible = isRiso;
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

    if (mode === 'day') {
      const skyHex = isRiso ? RISO_HEX.paper : RALLY_HEX.skyDay;
      this.scene.background = new THREE.Color(skyHex);
      (this.scene.fog as THREE.FogExp2).color.setHex(skyHex);
      (this.scene.fog as THREE.FogExp2).density = isRiso ? 0.0014 : 0.0022;
      this.hemiLight.color.setHex(isRiso ? 0xffffff : 0xdaf0ff);
      this.hemiLight.groundColor.setHex(isRiso ? RISO_HEX.paper : 0xd9c79b);
      this.hemiLight.intensity = isRiso ? 1.12 : 0.78;
      this.sunLight.color.setHex(isRiso ? 0xffffff : 0xfff3d8);
      this.sunLight.intensity = isRiso ? 0.98 : 1.32;
      this.sunLight.position.set(80, 110, 65);
      this.terrain.oceanMaterial.color.setHex(isRiso ? RISO_HEX.paper : RALLY_HEX.water);
      this.starField.visible = false;
    } else if (mode === 'sunset') {
      const skyHex = isRiso ? 0xfbe5d6 : RALLY_HEX.skySunset;
      this.scene.background = new THREE.Color(skyHex);
      (this.scene.fog as THREE.FogExp2).color.setHex(skyHex);
      (this.scene.fog as THREE.FogExp2).density = isRiso ? 0.0019 : 0.0029;
      this.hemiLight.color.setHex(0xffcca4);
      this.hemiLight.groundColor.setHex(isRiso ? 0xe5b89e : 0x8a5b46);
      this.hemiLight.intensity = isRiso ? 0.9 : 0.7;
      this.sunLight.color.setHex(0xff8e42);
      this.sunLight.intensity = 1.4;
      this.sunLight.position.set(-120, 40, -55);
      this.terrain.oceanMaterial.color.setHex(isRiso ? 0xf7e8dc : 0x3b8ea1);
      this.starField.visible = false;
    } else {
      // Night Mode
      this.scene.background = new THREE.Color(0x0d101c);
      (this.scene.fog as THREE.FogExp2).color.setHex(0x0d101c);
      (this.scene.fog as THREE.FogExp2).density = 0.004;
      this.hemiLight.color.setHex(0x2d3c66);
      this.hemiLight.groundColor.setHex(0x141824);
      this.hemiLight.intensity = 0.28;
      this.sunLight.color.setHex(0x88a8ff);
      this.sunLight.intensity = 0.24;
      this.sunLight.position.set(-60, 95, 70);
      this.terrain.oceanMaterial.color.setHex(0x11253c);
      this.starField.visible = true;
    }

    if (this.bloomPass) {
      this.bloomPass.enabled = mode !== 'day';
      this.bloomPass.threshold = 0.98;
      this.bloomPass.strength = mode === 'night' ? 0.22 : mode === 'sunset' ? 0.16 : 0;
    }

    this.scene.environmentIntensity = isRiso
      ? mode === 'night'
        ? 0.2
        : 0.38
      : mode === 'night'
        ? 0.18
        : mode === 'sunset'
          ? 0.52
          : 0.58;

    const isNight = mode === 'night';
    const isSunsetOrNight = mode !== 'day';
    this.landmarks.streetLampLights.forEach((l) => {
      l.intensity = isNight ? 34 : isSunsetOrNight ? 12 : 0;
    });
    this.landmarks.streetLampBulbs.forEach((m) => {
      m.emissiveIntensity = isNight ? 2.6 : isSunsetOrNight ? 1.2 : 0.05;
    });
    this.updateHeadlightsForTime();
  }

  private updateHeadlightsForTime(): void {
    if (!this.vehicleVisual) return;
    const isNight = this.timeMode === 'night';
    const isLowLight = this.timeMode !== 'day';
    this.vehicleVisual.headlightSpotLeft.intensity = isNight ? 75 : isLowLight ? 20 : 0;
    this.vehicleVisual.headlightSpotRight.intensity = isNight ? 75 : isLowLight ? 20 : 0;
    this.vehicleVisual.headlightMats.forEach((m) => {
      m.emissiveIntensity = isNight ? 3.4 : isLowLight ? 1.5 : 0.35;
    });
  }

  public focusRoadSpawn(): void {
    this.teleportTo(-24, 95.5, Math.PI / 2);
  }

  public teleportTo(x: number, z: number, yaw = Math.PI): void {
    const y = groundHeightAt(x, z) + 1.4;
    this.chassisBody.position.set(x, y, z);
    this.chassisBody.velocity.setZero();
    this.chassisBody.angularVelocity.setZero();
    this.chassisBody.quaternion.setFromEuler(0, yaw, 0);
    this.orbitYawOffset = 0;
  }

  public summonHelicopterAirlift(targetX: number, targetZ: number): void {
    if (this.heliPhase !== 'idle') return;
    const cur = this.chassisBody.position;
    this.heliStartPos.set(cur.x, cur.y, cur.z);
    const ty = groundHeightAt(targetX, targetZ) + 1.6;
    this.heliTargetPos.set(targetX, ty, targetZ);
    this.heliPhase = 'approach';
    this.heliTimer = 0;
    this.helicopter.group.visible = true;
    this.helicopter.group.position.set(cur.x + 28, cur.y + 24, cur.z + 28);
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

  private bindEvents(): void {
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.onBlur);
    window.addEventListener('resize', this.onResize);

    const dom = this.renderer.domElement;
    dom.addEventListener('pointerdown', this.onPointerDown);
    window.addEventListener('pointermove', this.onPointerMove);
    window.addEventListener('pointerup', this.onPointerUp);
  }

  private onKeyDown = (e: KeyboardEvent) => {
    if (this.mode !== 'playing') return;
    const k = e.key.toLowerCase();
    this.keys.add(k);

    if (k === 'r') {
      // Right vehicle upright in place
      const p = this.chassisBody.position;
      this.chassisBody.position.set(p.x, groundHeightAt(p.x, p.z) + 1.5, p.z);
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

    if (k === 'e') {
      const near = this.findNearbyStation();
      if (near && this.config.gamesEnabled[near.gameId]) {
        this.callbacks.onTriggerGame(near.gameId);
      }
    }
  };

  private onKeyUp = (e: KeyboardEvent) => {
    this.keys.delete(e.key.toLowerCase());
  };

  private onBlur = () => {
    this.keys.clear();
  };

  private onPointerDown = (e: PointerEvent) => {
    if (this.mode !== 'playing') return;
    this.isDraggingCam = true;
    this.lastPointerX = e.clientX;
    this.lastPointerY = e.clientY;
  };

  private onPointerMove = (e: PointerEvent) => {
    if (!this.isDraggingCam) return;
    const dx = e.clientX - this.lastPointerX;
    const dy = e.clientY - this.lastPointerY;
    this.lastPointerX = e.clientX;
    this.lastPointerY = e.clientY;
    this.orbitYawOffset -= dx * 0.0075;
    this.orbitPitch = THREE.MathUtils.clamp(this.orbitPitch + dy * 0.005, 0.08, 0.95);
  };

  private onPointerUp = () => {
    this.isDraggingCam = false;
  };

  private onResize = () => {
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
    this.composer?.setSize(w, h);
  };

  private renderCurrentFrame(): void {
    if (!this.isSoftwareGl && this.themeStyle === 'rally' && this.timeMode !== 'day' && this.composer) {
      this.composer.render();
    } else {
      this.renderer.render(this.scene, this.camera);
    }
  }

  private findNearbyStation() {
    const px = this.chassisBody.position.x;
    const pz = this.chassisBody.position.z;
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
    // 1. World animations (sea waves, ferris wheel, riso drum, wireframes, wildlife, crystals)
    this.terrain.oceanUniforms.uTime.value = this.elapsed;
    this.landmarks.ferrisWheel.rotation.x = this.elapsed * 0.28;
    this.landmarks.risoDrum.rotation.y = this.elapsed * 1.8;
    for (const wf of this.landmarks.wireframes) {
      wf.rotation.y = this.elapsed * 0.22;
    }
    this.wildlife.update(dt, this.elapsed);

    for (const c of this.landmarks.crystals) {
      if (!c.mesh.visible) continue;
      c.mesh.rotation.y = this.elapsed * 1.9;
      c.mesh.position.y = c.y + Math.sin(this.elapsed * 2.5 + c.id) * 0.25;
    }

    // 2. Vehicle Controls & Physics
    this.waterCooldown = Math.max(0, this.waterCooldown - dt);
    if (this.heliPhase !== 'idle') {
      this.stepHelicopterAirlift(dt);
    } else {
      this.applyVehicleControls();
      this.world.step(1 / 60, dt, 3);
      this.checkWaterHazard();
    }

    // 3. Sync Vehicle & Wheel Visuals
    this.vehicleVisual.root.position.set(
      this.chassisBody.position.x,
      this.chassisBody.position.y,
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

    // 5. Bend Grass/Flowers under vehicle + Ink Trails (Riso) + Drift Dust (Rally) + Splash
    this.updateGrassBending(dt);
    if (this.themeStyle === 'riso') {
      this.updateInkTrails();
    } else {
      this.updateDustPuffs(dt);
    }
    this.updateSplashParticles(dt);

    // 6. Crystal pickup check
    const px = this.chassisBody.position.x;
    const pz = this.chassisBody.position.z;
    for (const c of this.landmarks.crystals) {
      if (!c.mesh.visible) continue;
      if (Math.hypot(px - c.x, pz - c.z) < 3.6) {
        c.mesh.visible = false;
        this.collectedCrystals.add(c.id);
        audioSynth.playCrystal();
        this.callbacks.onCollectCrystal(c.id);
      }
    }

    // 7. Camera Chase / Title Flyover
    this.updateCamera(dt);

    // 8. Audio & Throttled React HUD Snapshot (<= 10Hz)
    const speedMs = this.chassisBody.velocity.length();
    const speedKmh = Math.round(speedMs * 3.6);
    audioSynth.updateEngine(speedKmh, this.heliPhase !== 'idle');

    this.hudEmitAccum += dt;
    if (this.hudEmitAccum >= 0.1) {
      this.hudEmitAccum = 0;
      const euler = new THREE.Euler().setFromQuaternion(this.vehicleVisual.root.quaternion, 'YXZ');
      const nearStation = this.findNearbyStation();
      const nearSign = this.landmarks.signs.find((s) => Math.hypot(px - s.x, pz - s.z) < 7.5);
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

      this.callbacks.onHudUpdate({
        speedKmh,
        playerX: px,
        playerZ: pz,
        playerYaw: euler.y,
        nearSchoolParking: isNearSchoolParking(px, pz),
        nearbyGameId: nearStation ? nearStation.gameId : null,
        nearbySignText: nearSign ? nearSign.text : null,
        nearbyCrystalId: nearCrystal ? nearCrystal.id : null,
        isInWater: isPointInWater(px, pz),
        helicopterActive: this.heliPhase !== 'idle',
        bowlingKnocked,
        cansKnocked,
      });
    }
  }

  private applyVehicleControls(): void {
    const canDrive = this.mode === 'playing';
    let accelInput = 0;
    let steerInput = 0;
    let braking = false;

    if (canDrive) {
      const up = this.keys.has('w') || this.keys.has('arrowup');
      const down = this.keys.has('s') || this.keys.has('arrowdown');
      const left = this.keys.has('a') || this.keys.has('arrowleft');
      const right = this.keys.has('d') || this.keys.has('arrowright');
      const handbrake = this.keys.has(' ');

      if (up) accelInput += 1;
      if (down) accelInput -= 1;
      if (left) steerInput += 1;
      if (right) steerInput -= 1;

      if (Math.abs(this.joyThrottle) > 0.08) accelInput = this.joyThrottle;
      if (Math.abs(this.joySteer) > 0.08) steerInput = -this.joySteer;
      if (this.gyroEnabled && Math.abs(this.gyroSteer) > 0.05) steerInput = this.gyroSteer;

      braking = handbrake;
    }

    const maxForce = 1250 * this.config.driveSpeed;
    const maxSteer = 0.52;
    this.lastSteerInput = steerInput;
    // Note: in cannon-es RaycastVehicle with indexRightAxis=0 & indexUpAxis=1,
    // forwardWS points along local -Z; negate engineForce so +accel pushes along local +Z.
    const engineForce = -accelInput * maxForce;
    const steerVal = steerInput * maxSteer;

    // 4WD agile climb up Via delle Fontanelle (11.5m hill!)
    this.vehicle.applyEngineForce(engineForce, 2);
    this.vehicle.applyEngineForce(engineForce, 3);
    this.vehicle.applyEngineForce(engineForce * 0.5, 0);
    this.vehicle.applyEngineForce(engineForce * 0.5, 1);

    this.vehicle.setSteeringValue(steerVal, 0);
    this.vehicle.setSteeringValue(steerVal, 1);

    const brakeForce = braking ? 28 : Math.abs(accelInput) < 0.05 ? 2.0 : 0;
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
      const p = this.chassisBody.position;
      this.chassisBody.position.y = Math.max(p.y, groundHeightAt(p.x, p.z) + 1.2);
      const euler = new THREE.Euler().setFromQuaternion(this._q1, 'YXZ');
      this.chassisBody.quaternion.setFromEuler(0, euler.y, 0);
    }
  }

  private checkWaterHazard(): void {
    if (this.waterCooldown > 0) return;
    const p = this.chassisBody.position;
    if (isPointInWater(p.x, p.z) && p.y < WATER_LEVEL + 0.4) {
      // Car dips slightly with splash, then MVCCA Helicopter rescues!
      this.spawnSplash(p.x, WATER_LEVEL, p.z);
      audioSynth.playSplash();
      const safe = getNearestSafeShore(p.x, p.z);
      this.waterCooldown = 4.0;
      this.summonHelicopterAirlift(safe.x, safe.z);
    }
  }

  private stepHelicopterAirlift(dt: number): void {
    this.heliTimer += dt;
    this.helicopter.mainRotor.rotation.y += dt * 26;
    this.helicopter.tailRotor.rotation.x += dt * 32;

    if (this.heliPhase === 'approach') {
      const t = Math.min(1, this.heliTimer / 1.1);
      const hx = THREE.MathUtils.lerp(this.heliStartPos.x + 28, this.heliStartPos.x, t);
      const hy = THREE.MathUtils.lerp(this.heliStartPos.y + 24, this.heliStartPos.y + 6.5, t);
      const hz = THREE.MathUtils.lerp(this.heliStartPos.z + 28, this.heliStartPos.z, t);
      this.helicopter.group.position.set(hx, hy, hz);
      this.helicopter.group.lookAt(this.heliTargetPos.x, hy, this.heliTargetPos.z);
      if (t >= 1) {
        this.heliPhase = 'carry';
        this.heliTimer = 0;
      }
    } else if (this.heliPhase === 'carry') {
      const t = Math.min(1, this.heliTimer / 2.2);
      const smooth = t * t * (3 - 2 * t);
      const arcLift = Math.sin(t * Math.PI) * 16;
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
    } else if (this.heliPhase === 'depart') {
      const t = Math.min(1, this.heliTimer / 1.0);
      this.helicopter.group.position.y += dt * 18;
      this.helicopter.group.position.x -= dt * 14;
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
    if (!this.config.trailsEnabled || this.heliPhase !== 'idle') return;
    const p = this.chassisBody.position;
    if (this.lastTrailPos.distanceToSquared(this._v1.set(p.x, p.y, p.z)) < 1.3) return;
    const speed = this.chassisBody.velocity.length();
    if (speed < 2.2) return;

    this.lastTrailPos.set(p.x, p.y, p.z);
    // Only stamp trails near ground
    const gh = groundHeightAt(p.x, p.z);
    if (p.y - gh > 1.6) return;

    for (const rearIdx of [2, 3]) {
      const wt = this.vehicle.wheelInfos[rearIdx].worldTransform;
      const wy = groundHeightAt(wt.position.x, wt.position.z) + 0.11;
      this._dummy.position.set(wt.position.x, wy, wt.position.z);
      this._dummy.quaternion.set(
        this.chassisBody.quaternion.x,
        this.chassisBody.quaternion.y,
        this.chassisBody.quaternion.z,
        this.chassisBody.quaternion.w
      );
      this._dummy.scale.set(1, 1, 1);
      this._dummy.updateMatrix();
      this.trailMesh.setMatrixAt(this.trailIndex, this._dummy.matrix);
      this.trailIndex = (this.trailIndex + 1) % this.TRAIL_CAP;
    }
    this.trailMesh.instanceMatrix.needsUpdate = true;
  }

  private updateDustPuffs(dt: number): void {
    this.dustCooldown = Math.max(0, this.dustCooldown - dt);
    const speed = this.chassisBody.velocity.length();
    const p = this.chassisBody.position;
    const nearGround = p.y - groundHeightAt(p.x, p.z) < 1.6;
    const drifting = Math.abs(this.lastSteerInput) > 0.15 || speed > 8.0;

    if (this.heliPhase === 'idle' && nearGround && speed > 4.2 && drifting && this.dustCooldown <= 0) {
      this.dustCooldown = 0.045;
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

    // Smooth return of orbitYawOffset when driving and not dragging
    const speed = this.chassisBody.velocity.length();
    if (!this.isDraggingCam && speed > 2.0) {
      this.orbitYawOffset = THREE.MathUtils.damp(this.orbitYawOffset, 0, 2.4, dt);
    }

    const carPos = this._v1.set(
      this.chassisBody.position.x,
      this.chassisBody.position.y,
      this.chassisBody.position.z
    );
    const euler = new THREE.Euler().setFromQuaternion(this.vehicleVisual.root.quaternion, 'YXZ');
    const camYaw = euler.y + this.orbitYawOffset;
    const dist = 10.5;
    const height = 4.2 + this.orbitPitch * 7.5;

    const desiredX = carPos.x - Math.sin(camYaw) * dist;
    const desiredZ = carPos.z - Math.cos(camYaw) * dist;
    const groundUnderCam = groundHeightAt(desiredX, desiredZ);
    const desiredY = Math.max(carPos.y + height, groundUnderCam + 2.0);

    const kPos = 1 - Math.exp(-8.5 * dt);
    this.currentCamPos.lerp(this._v2.set(desiredX, desiredY, desiredZ), kPos);

    const lookAheadX = carPos.x + Math.sin(euler.y) * 3.5;
    const lookAheadY = carPos.y + 1.5;
    const lookAheadZ = carPos.z + Math.cos(euler.y) * 3.5;
    const kLook = 1 - Math.exp(-10.0 * dt);
    this.currentCamLook.lerp(this._v2.set(lookAheadX, lookAheadY, lookAheadZ), kLook);

    this.camera.position.copy(this.currentCamPos);
    this.camera.lookAt(this.currentCamLook);
  }

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.onBlur);
    window.removeEventListener('resize', this.onResize);
    this.renderer.domElement.removeEventListener('pointerdown', this.onPointerDown);
    window.removeEventListener('pointermove', this.onPointerMove);
    window.removeEventListener('pointerup', this.onPointerUp);
    this.renderer.dispose();
    if (this.renderer.domElement.parentElement === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}

export { PARKING_POS };
