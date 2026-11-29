import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { TimeMode } from '../types/config';
import { MuseumArtwork, MuseumExhibitionData } from '../services/museumService';
import { RALLY_HEX, RISO_HEX } from './materials';

interface FramedArtworkEntry {
  artwork: MuseumArtwork;
  mesh: THREE.Mesh;
  worldPos: THREE.Vector3;
  normal: THREE.Vector3;
}

interface PartitionBoxCollider {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export interface MuseumCallbacks {
  onSelectArtwork: (artwork: MuseumArtwork) => void;
  onNearArtwork: (artwork: MuseumArtwork | null) => void;
}

function createWhiteTerrazzoFloorTexture(maxAniso = 4): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  // Matte off-white contemporary museum resin / terrazzo (#F7F7F5)
  ctx.fillStyle = '#F7F7F5';
  ctx.fillRect(0, 0, 512, 512);

  // Subtle architectural resin expansion joints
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

  // Ultra-fine light mineral terrazzo aggregate flecks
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
  tex.repeat.set(9, 7);
  tex.anisotropy = maxAniso;
  return tex;
}

function createCategoryHeaderTexture(label: string, accentHex: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 112;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, 512, 112);
  ctx.fillStyle = accentHex;
  ctx.fillRect(0, 0, 18, 112);
  ctx.fillStyle = '#181818';
  ctx.fillRect(0, 106, 512, 6);

  ctx.font = '800 38px Manrope, sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(label.toUpperCase(), 38, 54);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createArtworkPosterTexture(artwork: MuseumArtwork): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 384;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#FAF7F0';
  ctx.fillRect(0, 0, 512, 384);

  ctx.fillStyle = artwork.accentHex;
  ctx.fillRect(24, 24, 464, 152);

  ctx.fillStyle = '#181818';
  ctx.beginPath();
  ctx.arc(380, 104, 52, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#FAF7F0';
  ctx.font = '800 22px Manrope, sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillText((artwork.categoryNames[0] || 'MVCCA').toUpperCase(), 44, 44);

  ctx.fillStyle = '#181818';
  ctx.font = '800 28px Manrope, sans-serif';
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
  ctx.font = '700 20px Manrope, sans-serif';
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

  private framedEntries: FramedArtworkEntry[] = [];
  private colliders: PartitionBoxCollider[] = [];
  private categoryAnchors = new Map<string, { x: number; z: number; yaw: number }>();

  // Walkable Explorer State (Room: X in [-20, 20], Z in [-14, 14])
  private pos = new THREE.Vector3(0, 1.72, 11.8);
  private yaw = 0; // 0 looks toward -Z (into bright white gallery & panoramic windows)
  private pitch = -0.02;

  private keys = new Set<string>();
  private joySteer = 0;
  private joyThrottle = 0;
  private pointerDown = false;
  private pointerTravel = 0;
  private lastPointerX = 0;
  private lastPointerY = 0;
  private modalOpen = false;

  private raycaster = new THREE.Raycaster();
  private nearEmitAccum = 0;
  private lastNearId: number | null = null;
  private frameId = 0;
  private lastTime = performance.now();
  private disposed = false;

  private readonly ROOM_HALF_X = 20.5;
  private readonly ROOM_HALF_Z = 14.5;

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
    this.scene.fog = new THREE.FogExp2(RALLY_HEX.skyDay, 0.004);

    this.camera = new THREE.PerspectiveCamera(62, w / h, 0.15, 320);
    this.camera.rotation.order = 'YXZ';

    this.buildLighting();
    this.buildWhiteDesignArchitecture();
    this.buildDesignBenchesAndSculptures();
    this.buildExhibitionWalls(exhibition);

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
    // Crisp neutral-bright gallery lighting (no yellowish brown bounce!)
    this.hemiLight = new THREE.HemisphereLight(0xffffff, 0xeaeae6, 1.15);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight(0xfffaf0, 1.15);
    this.sunLight.position.set(-22, 26, -18);
    this.sunLight.castShadow = !this.isSoftwareGl;
    if (!this.isSoftwareGl) {
      this.sunLight.shadow.mapSize.set(1024, 1024);
      this.sunLight.shadow.camera.left = -26;
      this.sunLight.shadow.camera.right = 26;
      this.sunLight.shadow.camera.top = 20;
      this.sunLight.shadow.camera.bottom = -20;
    }
    this.scene.add(this.sunLight);
  }

  private buildWhiteDesignArchitecture(): void {
    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    const terrazzoTex = createWhiteTerrazzoFloorTexture(maxAniso);

    // 1. Matte Off-White Terrazzo / Resin Floor (#F7F7F5) — zero wood!
    const floorMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: terrazzoTex,
      roughness: 0.72,
      metalness: 0.03,
    });
    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(this.ROOM_HALF_X * 2 + 2, this.ROOM_HALF_Z * 2 + 2),
      floorMat
    );
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = !this.isSoftwareGl;
    this.scene.add(floor);

    const wallMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.85 });
    const ceilingMat = new THREE.MeshStandardMaterial({ color: 0xfafaf8, roughness: 0.8 });
    const skylightGlowMat = new THREE.MeshBasicMaterial({ color: 0xf2f8fc });
    const frameMat = new THREE.MeshStandardMaterial({ color: 0x26282c, roughness: 0.45, metalness: 0.35 });
    const glassMat = new THREE.MeshStandardMaterial({
      color: 0xe6f4fb,
      transparent: true,
      opacity: 0.12,
      roughness: 0.08,
      metalness: 0.2,
    });

    const wallH = 6.6;
    const roomW = this.ROOM_HALF_X * 2 + 2;
    const roomD = this.ROOM_HALF_Z * 2 + 2;

    // South wall (solid behind visitor) & East wall (clean white gallery wall)
    const southWall = new THREE.Mesh(new THREE.BoxGeometry(roomW, wallH, 0.4), wallMat);
    southWall.position.set(0, wallH / 2, this.ROOM_HALF_Z + 1);
    this.scene.add(southWall);

    const eastWall = new THREE.Mesh(new THREE.BoxGeometry(0.4, wallH, roomD), wallMat);
    eastWall.position.set(this.ROOM_HALF_X + 1, wallH / 2, 0);
    this.scene.add(eastWall);

    // North Panoramic & Clerestory Wall (Triennale style: gallery lower wall + upper industrial grid windows)
    const northBase = new THREE.Mesh(new THREE.BoxGeometry(roomW, 0.8, 0.4), wallMat);
    northBase.position.set(0, 0.4, -(this.ROOM_HALF_Z + 1));
    this.scene.add(northBase);

    const northHeader = new THREE.Mesh(new THREE.BoxGeometry(roomW, 0.7, 0.4), wallMat);
    northHeader.position.set(0, wallH - 0.35, -(this.ROOM_HALF_Z + 1));
    this.scene.add(northHeader);

    const northGlass = new THREE.Mesh(new THREE.PlaneGeometry(roomW - 0.6, wallH - 1.5), glassMat);
    northGlass.position.set(0, 3.35, -(this.ROOM_HALF_Z + 1));
    this.scene.add(northGlass);

    for (let wx = -this.ROOM_HALF_X; wx <= this.ROOM_HALF_X; wx += 4.5) {
      const mullion = new THREE.Mesh(new THREE.BoxGeometry(0.12, wallH - 1.4, 0.24), frameMat);
      mullion.position.set(wx, 3.35, -(this.ROOM_HALF_Z + 1));
      this.scene.add(mullion);
    }

    // West Panoramic Window Wall overlooking Tuscan Chiusi hills
    const westBase = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.8, roomD), wallMat);
    westBase.position.set(-(this.ROOM_HALF_X + 1), 0.4, 0);
    this.scene.add(westBase);

    const westHeader = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.7, roomD), wallMat);
    westHeader.position.set(-(this.ROOM_HALF_X + 1), wallH - 0.35, 0);
    this.scene.add(westHeader);

    const westGlass = new THREE.Mesh(new THREE.PlaneGeometry(roomD - 0.6, wallH - 1.5), glassMat);
    westGlass.rotation.y = Math.PI / 2;
    westGlass.position.set(-(this.ROOM_HALF_X + 1), 3.35, 0);
    this.scene.add(westGlass);

    for (let wz = -this.ROOM_HALF_Z; wz <= this.ROOM_HALF_Z; wz += 4.5) {
      const mullion = new THREE.Mesh(new THREE.BoxGeometry(0.24, wallH - 1.4, 0.12), frameMat);
      mullion.position.set(-(this.ROOM_HALF_X + 1), 3.35, wz);
      this.scene.add(mullion);
    }

    // Tall White Ceiling with White Architectural Beams & Skylight Bays (zero wood!)
    const ceiling = new THREE.Mesh(new THREE.PlaneGeometry(roomW, roomD), ceilingMat);
    ceiling.rotation.x = Math.PI / 2;
    ceiling.position.set(0, wallH, 0);
    this.scene.add(ceiling);

    for (let bx = -18; bx <= 18; bx += 6) {
      const beam = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.42, roomD), wallMat);
      beam.position.set(bx, wallH - 0.21, 0);
      this.scene.add(beam);
    }
    for (let sx = -15; sx <= 15; sx += 6) {
      const skylight = new THREE.Mesh(new THREE.PlaneGeometry(3.4, roomD - 4), skylightGlowMat);
      skylight.rotation.x = Math.PI / 2;
      skylight.position.set(sx, wallH - 0.04, 0);
      this.scene.add(skylight);
    }

    // Exterior Tuscan Chiusi Hills Panorama outside the panoramic windows
    const hillGeo = new THREE.PlaneGeometry(260, 180, 48, 36);
    hillGeo.rotateX(-Math.PI / 2);
    const pos = hillGeo.attributes.position;
    const cols = new Float32Array(pos.count * 3);
    const cGreen = new THREE.Color(RALLY_HEX.green);
    const cGold = new THREE.Color(RALLY_HEX.wheat);
    const tmp = new THREE.Color();

    for (let i = 0; i < pos.count; i++) {
      const px = pos.getX(i);
      const pz = pos.getZ(i) - 102;
      pos.setZ(i, pz);
      const distOut = Math.max(0, Math.hypot(px, pz) - 28);
      const h =
        Math.sin(px * 0.045) * Math.cos(pz * 0.04) * 5.2 +
        Math.sin(px * 0.02 + pz * 0.03) * 3.8 -
        8.5 +
        distOut * 0.06;
      pos.setY(i, h);
      const blend = 0.5 + 0.5 * Math.sin(px * 0.06 + pz * 0.04);
      tmp.copy(cGreen).lerp(cGold, blend * 0.55);
      cols[i * 3] = tmp.r;
      cols[i * 3 + 1] = tmp.g;
      cols[i * 3 + 2] = tmp.b;
    }
    hillGeo.setAttribute('color', new THREE.BufferAttribute(cols, 3));
    hillGeo.computeVertexNormals();
    const hillMesh = new THREE.Mesh(
      hillGeo,
      new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9 })
    );
    this.scene.add(hillMesh);

    const treeMat = new THREE.MeshStandardMaterial({ color: 0x5c904d, roughness: 0.8 });
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x735238, roughness: 0.9 });
    for (let i = 0; i < 20; i++) {
      const tx = -80 + i * 8.5;
      const tz = -38 - (i % 4) * 14;
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.45, 2.4, 8), trunkMat);
      trunk.position.set(tx, -3.5, tz);
      this.scene.add(trunk);

      const crown = new THREE.Mesh(new THREE.SphereGeometry(2.4 + (i % 3) * 0.6, 12, 10), treeMat);
      crown.position.set(tx, -1.2, tz);
      this.scene.add(crown);
    }
  }

  private buildDesignBenchesAndSculptures(): void {
    const whitePlinthMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.72 });
    const chromeMat = new THREE.MeshStandardMaterial({ color: 0xd8dce0, roughness: 0.16, metalness: 0.85 });
    const seatMat = new THREE.MeshStandardMaterial({ color: 0xf2f2ee, roughness: 0.65 });

    // Sleek White & Chrome Design Benches along center gallery promenade (z = 9.5 & z = 0)
    const benchSpots: [number, number][] = [
      [-6, 9.5],
      [6, 9.5],
    ];
    for (const [bx, bz] of benchSpots) {
      const bg = new THREE.Group();
      bg.position.set(bx, 0, bz);

      const seat = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.14, 0.75), seatMat);
      seat.position.y = 0.45;
      seat.castShadow = !this.isSoftwareGl;
      bg.add(seat);

      for (const lx of [-0.95, 0.95]) {
        const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.42, 10), chromeMat);
        leg.position.set(lx, 0.21, 0);
        bg.add(leg);
      }
      this.scene.add(bg);
      this.colliders.push({ minX: bx - 1.35, maxX: bx + 1.35, minZ: bz - 0.55, maxZ: bz + 0.55 });
    }

    // Triennale-Inspired White Design Plinths with Iconic Color Design Objects along North Window Walk!
    // 1. White Plinth Left-North with Yellow Sculpted Lounge Chair
    const p1 = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.55, 1.8), whitePlinthMat);
    p1.position.set(-12, 0.275, -11.4);
    this.scene.add(p1);
    const yellowChair = new THREE.Mesh(
      new THREE.SphereGeometry(0.55, 16, 12),
      new THREE.MeshStandardMaterial({ color: 0xebd158, roughness: 0.35 })
    );
    yellowChair.scale.set(1.25, 0.85, 1.1);
    yellowChair.position.set(-12, 0.92, -11.4);
    this.scene.add(yellowChair);
    this.colliders.push({ minX: -13.5, maxX: -10.5, minZ: -12.6, maxZ: -10.2 });

    // 2. White Plinth Center-North with Sculptural Red Design Form + Tall White Diffuser
    const p2 = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.55, 1.9), whitePlinthMat);
    p2.position.set(0, 0.275, -11.4);
    this.scene.add(p2);
    const redSculpture = new THREE.Mesh(
      new THREE.TorusKnotGeometry(0.42, 0.16, 36, 10),
      new THREE.MeshStandardMaterial({ color: 0xe22436, roughness: 0.28 })
    );
    redSculpture.position.set(-0.55, 1.1, -11.4);
    this.scene.add(redSculpture);

    const tallLamp = new THREE.Mesh(
      new THREE.CylinderGeometry(0.18, 0.32, 2.3, 14),
      new THREE.MeshStandardMaterial({ color: 0xfcfcfc, roughness: 0.45 })
    );
    tallLamp.position.set(0.85, 1.7, -11.4);
    this.scene.add(tallLamp);
    this.colliders.push({ minX: -1.8, maxX: 1.8, minZ: -12.6, maxZ: -10.2 });

    // 3. White Plinth Right-North with Emerald "Pratone" Grass-Blades Design Sculpture
    const p3 = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.55, 1.8), whitePlinthMat);
    p3.position.set(12, 0.275, -11.4);
    this.scene.add(p3);
    const grassSculptMat = new THREE.MeshStandardMaterial({ color: 0x189d3e, roughness: 0.58 });
    for (let gx = -0.75; gx <= 0.75; gx += 0.38) {
      for (let gz = -0.35; gz <= 0.35; gz += 0.35) {
        const blade = new THREE.Mesh(new THREE.ConeGeometry(0.14, 1.05, 6), grassSculptMat);
        blade.position.set(12 + gx, 1.05, -11.4 + gz);
        blade.rotation.z = gx * 0.14;
        this.scene.add(blade);
      }
    }
    this.colliders.push({ minX: 10.4, maxX: 13.6, minZ: -12.6, maxZ: -10.2 });
  }

  private buildExhibitionWalls(exhibition: MuseumExhibitionData): void {
    const categories =
      exhibition.categories.length > 0
        ? exhibition.categories
        : [{ id: 1, name: 'MVCCA', slug: 'mvcca', count: exhibition.artworks.length }];

    const wallMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.85 });
    const wallTopCapMat = new THREE.MeshStandardMaterial({ color: 0xededeb, roughness: 0.65 });
    const frameBorderMat = new THREE.MeshStandardMaterial({ color: 0x222428, roughness: 0.42 });
    const matBoardMat = new THREE.MeshStandardMaterial({ color: 0xf7f7f5, roughness: 0.88 });

    // Place up to 4 freestanding white partitions symmetrically flanking an open central promenade (|x| >= 6.2)
    // so the spawn vista toward the central Triennale sculptures and Chiusi hills panorama is 100% unobstructed.
    const partitionXs = [-14.2, -6.2, 6.2, 14.2];
    const hungIds = new Set<number>();

    categories.forEach((cat, cIdx) => {
      const catArtworks = exhibition.artworks.filter(
        (a) => a.categoryIds.includes(cat.id) || a.categoryNames.some((n) => n.toLowerCase() === cat.name.toLowerCase())
      );

      if (cIdx < partitionXs.length) {
        const wx = partitionXs[cIdx];
        const wz = -0.2;
        const slotsPerSide = Math.max(3, Math.ceil(catArtworks.length / 2));
        const slotSpacing = 2.65;
        const wallD = Math.min(13.2, Math.max(8.4, slotsPerSide * slotSpacing + 1.0));
        const wallH = 3.45;
        const wallThick = 0.38;

        const wallMesh = new THREE.Mesh(new THREE.BoxGeometry(wallThick, wallH, wallD), wallMat);
        wallMesh.position.set(wx, wallH / 2, wz);
        wallMesh.castShadow = !this.isSoftwareGl;
        wallMesh.receiveShadow = !this.isSoftwareGl;
        this.scene.add(wallMesh);

        const topCap = new THREE.Mesh(
          new THREE.BoxGeometry(wallThick + 0.08, 0.08, wallD + 0.08),
          wallTopCapMat
        );
        topCap.position.set(wx, wallH + 0.04, wz);
        this.scene.add(topCap);

        this.colliders.push({
          minX: wx - wallThick / 2 - 0.55,
          maxX: wx + wallThick / 2 + 0.55,
          minZ: wz - wallD / 2 - 0.55,
          maxZ: wz + wallD / 2 + 0.55,
        });

        const accentHex = catArtworks[0]?.accentHex || '#FF48B0';
        const headerTex = createCategoryHeaderTexture(cat.name, accentHex);
        const headerMat = new THREE.MeshStandardMaterial({ map: headerTex, roughness: 0.55 });
        // Apply category banner ONLY to the wide +X / -X faces; keep narrow +/-Z end caps clean white
        const headerSign = new THREE.Mesh(new THREE.BoxGeometry(wallThick + 0.12, 0.48, 2.7), [
          headerMat,
          headerMat,
          wallTopCapMat,
          wallTopCapMat,
          wallMat,
          wallMat,
        ]);
        headerSign.position.set(wx, wallH + 0.34, wz);
        this.scene.add(headerSign);

        this.categoryAnchors.set(cat.name, {
          x: wx - 3.3,
          z: wz + 1.6,
          yaw: -Math.PI * 0.42,
        });

        // Hang works cleanly on -X and +X faces of this partition
        const maxOnPartition = Math.min(catArtworks.length, slotsPerSide * 2);
        for (let aIdx = 0; aIdx < maxOnPartition; aIdx++) {
          const art = catArtworks[aIdx];
          if (!art) continue;
          const side: -1 | 1 = aIdx % 2 === 0 ? -1 : 1;
          const slotIdx = Math.floor(aIdx / 2);
          const slotsThisSide = Math.ceil(maxOnPartition / 2);
          const az = wz + (slotIdx - (slotsThisSide - 1) / 2) * slotSpacing;
          const ax = wx + side * (wallThick / 2 + 0.03);
          this.mountArtworkFrame(art, ax, 1.75, az, side === -1 ? -Math.PI / 2 : Math.PI / 2, new THREE.Vector3(side, 0, 0), frameBorderMat, matBoardMat);
          hungIds.add(art.id);
        }
      } else if (cIdx === partitionXs.length) {
        // 5th category gets a dedicated East Gallery Wing with wall-mounted banner & anchor
        const eastMaxSlots = 7;
        const countOnEast = Math.min(catArtworks.length, eastMaxSlots);
        const ax = this.ROOM_HALF_X + 0.72;
        const accentHex = catArtworks[0]?.accentHex || '#0078BF';
        const headerTex = createCategoryHeaderTexture(cat.name, accentHex);
        const headerMat = new THREE.MeshStandardMaterial({ map: headerTex, roughness: 0.55 });
        const eastBanner = new THREE.Mesh(new THREE.PlaneGeometry(2.7, 0.5), headerMat);
        eastBanner.rotation.y = -Math.PI / 2;
        eastBanner.position.set(ax - 0.02, 3.65, 0);
        this.scene.add(eastBanner);

        this.categoryAnchors.set(cat.name, {
          x: this.ROOM_HALF_X - 3.6,
          z: 0,
          yaw: -Math.PI / 2,
        });

        for (let i = 0; i < countOnEast; i++) {
          const art = catArtworks[i];
          if (!art) continue;
          const az = -((countOnEast - 1) * 3.1) / 2 + i * 3.1;
          this.mountArtworkFrame(art, ax, 1.78, az, -Math.PI / 2, new THREE.Vector3(-1, 0, 0), frameBorderMat, matBoardMat);
          hungIds.add(art.id);
        }
      }
    });

    // Hang ALL remaining unplaced artworks on the South Gallery Wall (and East flank if no 5th category) so zero works are skipped!
    const remaining = exhibition.artworks.filter((a) => !hungIds.has(a.id));
    let remIdx = 0;

    if (categories.length <= partitionXs.length) {
      const eastSlots = 7;
      for (let i = 0; i < eastSlots && remIdx < remaining.length; i++, remIdx++) {
        const art = remaining[remIdx];
        const az = -9.6 + i * 3.2;
        const ax = this.ROOM_HALF_X + 0.72;
        this.mountArtworkFrame(art, ax, 1.78, az, -Math.PI / 2, new THREE.Vector3(-1, 0, 0), frameBorderMat, matBoardMat);
        hungIds.add(art.id);
      }
    }

    const southCount = remaining.length - remIdx;
    if (southCount > 0) {
      const stepX = Math.min(3.3, 34 / Math.max(1, southCount));
      for (let i = 0; remIdx < remaining.length; i++, remIdx++) {
        const art = remaining[remIdx];
        const ax = -((southCount - 1) * stepX) / 2 + i * stepX;
        const az = this.ROOM_HALF_Z + 0.72;
        this.mountArtworkFrame(art, ax, 1.78, az, Math.PI, new THREE.Vector3(0, 0, -1), frameBorderMat, matBoardMat);
        hungIds.add(art.id);
      }
    }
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
    let canvasW = THREE.MathUtils.clamp(1.22 * ratio, 0.75, 2.05);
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

    // Subtle white minimalist track light bar above each frame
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

    // Load CORS-safe img3d texture (or same-origin featuredImageUrl) onto the 3D frame!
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
    this.pitch = 0;
    this.syncCamera();
  }

  public setModalOpen(open: boolean): void {
    this.modalOpen = open;
    if (open) this.keys.clear();
  }

  public setJoypad(steer: number, throttle: number): void {
    this.joySteer = steer;
    this.joyThrottle = throttle;
  }

  public applyTimeMode(mode: TimeMode): void {
    this.timeMode = mode;
    if (mode === 'day') {
      this.scene.background = new THREE.Color(RALLY_HEX.skyDay);
      (this.scene.fog as THREE.FogExp2).color.setHex(RALLY_HEX.skyDay);
      this.hemiLight.color.setHex(0xffffff);
      this.hemiLight.groundColor.setHex(0xeaeae6);
      this.hemiLight.intensity = 1.15;
      this.sunLight.color.setHex(0xfffaf0);
      this.sunLight.intensity = 1.15;
    } else if (mode === 'sunset') {
      this.scene.background = new THREE.Color(RALLY_HEX.skySunset);
      (this.scene.fog as THREE.FogExp2).color.setHex(RALLY_HEX.skySunset);
      this.hemiLight.color.setHex(0xffdfc2);
      this.hemiLight.intensity = 0.95;
      this.sunLight.color.setHex(0xff994d);
      this.sunLight.intensity = 1.35;
    } else {
      this.scene.background = new THREE.Color(0x101524);
      (this.scene.fog as THREE.FogExp2).color.setHex(0x101524);
      this.hemiLight.color.setHex(0x6e84bd);
      this.hemiLight.intensity = 0.85;
      this.sunLight.color.setHex(0x88a8ff);
      this.sunLight.intensity = 0.45;
    }

    if (this.bloomPass) {
      this.bloomPass.enabled = mode !== 'day';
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
    dom.addEventListener('pointerdown', this.onPointerDown);
    window.addEventListener('pointermove', this.onPointerMove);
    window.addEventListener('pointerup', this.onPointerUp);
  }

  private onKeyDown = (e: KeyboardEvent) => {
    if (this.modalOpen) return;
    const k = e.key.toLowerCase();
    this.keys.add(k);
    if (k === 'e') {
      const near = this.findNearestArtwork();
      if (near) this.callbacks.onSelectArtwork(near);
    }
  };

  private onKeyUp = (e: KeyboardEvent) => {
    this.keys.delete(e.key.toLowerCase());
  };

  private onBlur = () => {
    this.keys.clear();
  };

  private onPointerDown = (e: PointerEvent) => {
    if (this.modalOpen) return;
    this.pointerDown = true;
    this.pointerTravel = 0;
    this.lastPointerX = e.clientX;
    this.lastPointerY = e.clientY;
  };

  private onPointerMove = (e: PointerEvent) => {
    if (!this.pointerDown || this.modalOpen) return;
    const dx = e.clientX - this.lastPointerX;
    const dy = e.clientY - this.lastPointerY;
    this.pointerTravel += Math.hypot(dx, dy);
    this.lastPointerX = e.clientX;
    this.lastPointerY = e.clientY;
    this.yaw -= dx * 0.0055;
    this.pitch = THREE.MathUtils.clamp(this.pitch - dy * 0.0045, -0.55, 0.55);
  };

  private onPointerUp = (e: PointerEvent) => {
    if (!this.pointerDown) return;
    this.pointerDown = false;
    if (this.pointerTravel < 8 && !this.modalOpen) {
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

  private stepMovement(dt: number): void {
    if (this.modalOpen) return;

    let fwd = 0;
    let strafe = 0;
    if (this.keys.has('w') || this.keys.has('arrowup')) fwd += 1;
    if (this.keys.has('s') || this.keys.has('arrowdown')) fwd -= 1;
    if (this.keys.has('a') || this.keys.has('arrowleft')) strafe -= 1;
    if (this.keys.has('d') || this.keys.has('arrowright')) strafe += 1;

    if (Math.abs(this.joyThrottle) > 0.08) fwd = this.joyThrottle;
    if (Math.abs(this.joySteer) > 0.08) {
      this.yaw -= this.joySteer * 1.9 * dt;
    }

    if (fwd !== 0 || strafe !== 0) {
      const speed = 5.4 * dt;
      const sinY = Math.sin(this.yaw);
      const cosY = Math.cos(this.yaw);
      const moveX = (-sinY * fwd + cosY * strafe) * speed;
      const moveZ = (-cosY * fwd - sinY * strafe) * speed;

      const nx = THREE.MathUtils.clamp(this.pos.x + moveX, -this.ROOM_HALF_X + 0.6, this.ROOM_HALF_X - 0.6);
      const nz = THREE.MathUtils.clamp(this.pos.z + moveZ, -this.ROOM_HALF_Z + 0.6, this.ROOM_HALF_Z - 0.6);

      let blockedX = false;
      let blockedZ = false;
      for (const c of this.colliders) {
        if (nx > c.minX && nx < c.maxX && this.pos.z > c.minZ && this.pos.z < c.maxZ) blockedX = true;
        if (this.pos.x > c.minX && this.pos.x < c.maxX && nz > c.minZ && nz < c.maxZ) blockedZ = true;
      }
      if (!blockedX) this.pos.x = nx;
      if (!blockedZ) this.pos.z = nz;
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
    this.camera.rotation.set(this.pitch, this.yaw, 0, 'YXZ');
  }

  private renderFrame(): void {
    if (!this.isSoftwareGl && this.timeMode !== 'day' && this.composer) {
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
