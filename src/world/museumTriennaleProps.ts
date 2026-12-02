import * as THREE from 'three';

export interface GalleryCollider {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export interface AnimatedVisitor {
  group: THREE.Group;
  head: THREE.Object3D;
  body: THREE.Object3D;
  legL: THREE.Object3D;
  legR: THREE.Object3D;
  armL: THREE.Object3D;
  armR: THREE.Object3D;
  waypoints: { x: number; z: number }[];
  waypointIdx: number;
  targetLookYaw: number;
  targetRoomIdx: number;
  pauseTimer: number;
  speed: number;
  stridePhase: number;
  laneOffsetX: number;
  hasPropArmR: boolean;
  hasGuitar: boolean;
  phase: number;
}

export interface ArtworkViewTarget {
  x: number;
  z: number;
  lookYaw: number;
  roomIdx: number;
}

function createFloorPlaqueTexture(name: string, subtitle: string, accentHex: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 384;
  canvas.height = 112;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, 384, 112);
  ctx.fillStyle = accentHex;
  ctx.fillRect(0, 0, 14, 112);
  ctx.strokeStyle = '#181818';
  ctx.lineWidth = 5;
  ctx.strokeRect(2.5, 2.5, 379, 107);

  ctx.fillStyle = '#181818';
  ctx.font = '800 28px "PP Mori", Manrope, sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(name, 28, 40);

  ctx.fillStyle = '#4B5563';
  ctx.font = '700 18px "PP Mori", Manrope, sans-serif';
  ctx.fillText(subtitle.toUpperCase(), 28, 80);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function addPlaque(
  parent: THREE.Group,
  name: string,
  subtitle: string,
  accentHex: string,
  zOffset = 0.56
): void {
  const tex = createFloorPlaqueTexture(name, subtitle, accentHex);
  const plaque = new THREE.Mesh(
    new THREE.PlaneGeometry(0.96, 0.28),
    new THREE.MeshBasicMaterial({ map: tex })
  );
  plaque.rotation.x = -Math.PI / 2.6;
  plaque.position.set(0, 0.14, zOffset);
  parent.add(plaque);
}

/**
 * Adds sleek black/chrome Triennale track lighting rails + spotlight cans across the ceiling.
 */
export function buildTrackLightingRails(
  scene: THREE.Scene,
  startZ: number,
  endZ: number,
  wallH: number
): void {
  const railLen = endZ - startZ;
  const midZ = (startZ + endZ) / 2;
  const railMat = new THREE.MeshStandardMaterial({ color: 0x1d2026, roughness: 0.35, metalness: 0.65 });
  const bulbMat = new THREE.MeshBasicMaterial({ color: 0xfff6e5 });

  for (const rx of [-5.2, 5.2]) {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.06, railLen - 2.0), railMat);
    rail.position.set(rx, wallH - 0.18, midZ);
    scene.add(rail);

    for (let z = startZ + 2.4; z <= endZ - 2.0; z += 4.2) {
      const can = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.09, 0.24, 10), railMat);
      can.position.set(rx, wallH - 0.3, z);
      can.rotation.z = rx < 0 ? 0.42 : -0.42;
      scene.add(can);

      const lens = new THREE.Mesh(new THREE.CircleGeometry(0.068, 10), bulbMat);
      lens.position.set(rx + (rx < 0 ? -0.05 : 0.05), wallH - 0.4, z);
      lens.rotation.x = Math.PI / 2;
      scene.add(lens);
    }
  }
}

/**
 * Builds the Room 0 Triennale di Milano Feature Architecture:
 * - Yves Klein Blue (#002FA7) & MVCCA Pink (#FF48B0) architectural monolith
 * - Castiglioni Arco Lamp over Crimson Bocca Pop Sofa (West Atrium Lounge)
 * - Ettore Sottsass Memphis Carlton Geometric Room Divider & Panton S-Chair (East Atrium Design Zone)
 */
export function buildTriennaleAtriumFurniture(
  scene: THREE.Scene,
  colliders: GalleryCollider[],
  isSoftwareGl: boolean
): void {
  const kleinMat = new THREE.MeshStandardMaterial({
    color: 0x002fa7,
    emissive: 0x001b66,
    emissiveIntensity: 0.12,
    roughness: 0.92,
    metalness: 0.02,
  });
  const pinkMat = new THREE.MeshStandardMaterial({
    color: 0xff48b0,
    roughness: 0.42,
    metalness: 0.06,
  });
  const yellowMat = new THREE.MeshStandardMaterial({ color: 0xffb511, roughness: 0.4 });
  const tealMat = new THREE.MeshStandardMaterial({ color: 0x00a8b5, roughness: 0.42 });
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x1d2028, roughness: 0.45 });
  const whiteMat = new THREE.MeshStandardMaterial({ color: 0xf7f7f5, roughness: 0.65 });
  const chromeMat = new THREE.MeshStandardMaterial({ color: 0xdce0e5, roughness: 0.14, metalness: 0.9 });
  const marbleMat = new THREE.MeshStandardMaterial({ color: 0xf0efeb, roughness: 0.25 });

  // 1. Yves Klein Blue Architectural Monolith + MVCCA Pink Strip (West Atrium backdrop)
  const kleinGroup = new THREE.Group();
  kleinGroup.position.set(-5.6, 0, 11.4);
  const kleinWall = new THREE.Mesh(new THREE.BoxGeometry(3.2, 4.1, 0.34), kleinMat);
  kleinWall.position.y = 2.05;
  kleinWall.castShadow = !isSoftwareGl;
  kleinWall.receiveShadow = !isSoftwareGl;
  kleinGroup.add(kleinWall);

  const pinkEdge = new THREE.Mesh(new THREE.BoxGeometry(0.14, 4.12, 0.38), pinkMat);
  pinkEdge.position.set(1.62, 2.06, 0);
  kleinGroup.add(pinkEdge);

  const kleinPlaqueTex = createFloorPlaqueTexture('IKB · KLEIN BLUE', 'Omaggio Triennale Milano', '#002FA7');
  const kleinPlaque = new THREE.Mesh(
    new THREE.PlaneGeometry(1.15, 0.34),
    new THREE.MeshBasicMaterial({ map: kleinPlaqueTex })
  );
  kleinPlaque.position.set(0, 1.55, 0.185);
  kleinGroup.add(kleinPlaque);

  scene.add(kleinGroup);
  colliders.push({ minX: -7.45, maxX: -3.8, minZ: 11.0, maxZ: 11.95 });

  // 2. Castiglioni Arco Lamp + Bocca Pop Crimson Lip Sofa on West Lounge Plinth (x=-5.0, z=14.6)
  const westLounge = new THREE.Group();
  westLounge.position.set(-5.2, 0, 14.8);
  const westPlinth = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.12, 2.4), whiteMat);
  westPlinth.position.y = 0.06;
  westLounge.add(westPlinth);

  // Arco Carrara marble block + arching chrome tube + spun aluminum dome shade
  const marbleBase = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.56, 0.32), marbleMat);
  marbleBase.position.set(-1.18, 0.4, -0.62);
  westLounge.add(marbleBase);

  const arcCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-1.18, 0.68, -0.62),
    new THREE.Vector3(-0.92, 2.35, -0.35),
    new THREE.Vector3(-0.25, 3.05, 0.0),
    new THREE.Vector3(0.38, 2.82, 0.16),
    new THREE.Vector3(0.45, 2.48, 0.18),
  ]);
  const arcStem = new THREE.Mesh(new THREE.TubeGeometry(arcCurve, 24, 0.025, 8, false), chromeMat);
  westLounge.add(arcStem);

  const shade = new THREE.Mesh(
    new THREE.SphereGeometry(0.24, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.55),
    chromeMat
  );
  shade.position.set(0.45, 2.46, 0.18);
  westLounge.add(shade);

  const shadeGlow = new THREE.Mesh(
    new THREE.CircleGeometry(0.21, 14),
    new THREE.MeshBasicMaterial({ color: 0xfff3d4, side: THREE.DoubleSide })
  );
  shadeGlow.rotation.x = Math.PI / 2;
  shadeGlow.position.set(0.45, 2.38, 0.18);
  westLounge.add(shadeGlow);

  // Crimson Bocca Pop Lip Sofa
  const lipMat = new THREE.MeshStandardMaterial({ color: 0xd91c3c, roughness: 0.36 });
  const sofaSeat = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.38, 0.72), lipMat);
  sofaSeat.position.set(0.25, 0.31, 0.15);
  westLounge.add(sofaSeat);

  const upperLipL = new THREE.Mesh(new THREE.SphereGeometry(0.44, 14, 10), lipMat);
  upperLipL.scale.set(1.15, 0.85, 0.48);
  upperLipL.position.set(-0.14, 0.64, -0.14);
  const upperLipR = upperLipL.clone();
  upperLipR.position.x = 0.64;
  westLounge.add(upperLipL, upperLipR);

  addPlaque(westLounge, 'ARCO + BOCCA SOFA', 'Castiglioni · Studio 65', '#E85D4A', 1.32);
  scene.add(westLounge);
  colliders.push({ minX: -7.0, maxX: -3.4, minZ: 13.4, maxZ: 16.2 });

  // 3. Ettore Sottsass Memphis Carlton-Style Room Divider (East Atrium x=+5.0, z=12.4)
  const carltonGroup = new THREE.Group();
  carltonGroup.position.set(5.1, 0, 12.2);
  carltonGroup.rotation.y = -0.22;

  const carltonPlinth = new THREE.Mesh(new THREE.BoxGeometry(2.5, 0.14, 0.88), whiteMat);
  carltonPlinth.position.y = 0.07;
  carltonGroup.add(carltonPlinth);

  // Central base column + horizontal shelves + diagonal Memphis wings
  const baseBlock = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.42, 0.42), darkMat);
  baseBlock.position.set(0, 0.35, 0);
  const midSpine = new THREE.Mesh(new THREE.BoxGeometry(0.42, 1.95, 0.38), kleinMat);
  midSpine.position.set(0, 1.35, 0);
  const shelfLow = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.11, 0.44), yellowMat);
  shelfLow.position.set(0, 0.92, 0);
  const shelfMid = new THREE.Mesh(new THREE.BoxGeometry(1.85, 0.11, 0.44), pinkMat);
  shelfMid.position.set(0, 1.56, 0);
  const shelfTop = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.11, 0.42), tealMat);
  shelfTop.position.set(0, 2.22, 0);

  const diagL = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.95, 0.42), pinkMat);
  diagL.position.set(-0.62, 1.25, 0);
  diagL.rotation.z = 0.42;
  const diagR = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.95, 0.42), yellowMat);
  diagR.position.set(0.62, 1.88, 0);
  diagR.rotation.z = -0.42;
  const crownBox = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.38, 0.42), tealMat);
  crownBox.position.set(0, 2.46, 0);

  carltonGroup.add(baseBlock, midSpine, shelfLow, shelfMid, shelfTop, diagL, diagR, crownBox);
  addPlaque(carltonGroup, 'CARLTON DIVIDER', 'Ettore Sottsass · Memphis 1981', '#FF48B0', 0.62);
  scene.add(carltonGroup);
  colliders.push({ minX: 3.6, maxX: 6.6, minZ: 11.4, maxZ: 13.1 });

  // 4. Verner Panton S-Chair + Chrome Table (East Atrium Design Zone x=+5.4, z=15.8)
  const pantonZone = new THREE.Group();
  pantonZone.position.set(5.4, 0, 15.8);
  const eastPlinth = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.12, 2.0), whiteMat);
  eastPlinth.position.y = 0.06;
  pantonZone.add(eastPlinth);

  const sCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.35, 0.15, 0.25),
    new THREE.Vector3(-0.35, 0.15, -0.18),
    new THREE.Vector3(-0.35, 0.48, -0.16),
    new THREE.Vector3(-0.35, 0.5, 0.24),
    new THREE.Vector3(-0.35, 0.96, 0.3),
  ]);
  const pantonMat = new THREE.MeshStandardMaterial({ color: 0xff48b0, roughness: 0.22 });
  // Build sculpted ribbon via 3 parallel smooth tubes
  for (const ox of [-0.14, 0, 0.14]) {
    const ribbon = new THREE.Mesh(new THREE.TubeGeometry(sCurve, 20, 0.085, 8, false), pantonMat);
    ribbon.position.x = ox;
    pantonZone.add(ribbon);
  }

  // Minimalist chrome glass side table
  const tableStem = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.48, 10), chromeMat);
  tableStem.position.set(0.55, 0.36, 0);
  const tableDisc = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.38, 0.04, 18), chromeMat);
  tableDisc.position.set(0.55, 0.6, 0);
  pantonZone.add(tableStem, tableDisc);

  addPlaque(pantonZone, 'PANTON S-CHAIR', 'Icona Pop Design · 1960', '#FFB511', 1.15);
  scene.add(pantonZone);
  colliders.push({ minX: 3.9, maxX: 6.9, minZ: 14.6, maxZ: 17.0 });
}

interface VisitorStyle {
  name: string;
  subtitle: string;
  accentHex: string;
  skinHex: number;
  outfitHex: number;
  pantsHex: number;
  hairHex: number;
  dress?: boolean;
  glasses?: 'dark' | 'round' | 'frames';
  hat?: 'rasta' | 'flowers';
  mustache?: boolean;
  guitar?: boolean;
  staff?: boolean;
  canvasBadge?: boolean;
  braid?: boolean;
  cane?: boolean;
  dreadlocks?: boolean;
}

function createVisitorMesh(spec: VisitorStyle): {
  group: THREE.Group;
  head: THREE.Object3D;
  body: THREE.Object3D;
  legL: THREE.Object3D;
  legR: THREE.Object3D;
  armL: THREE.Object3D;
  armR: THREE.Object3D;
} {
  const group = new THREE.Group();
  const body = new THREE.Group();
  group.add(body);

  const skinMat = new THREE.MeshStandardMaterial({ color: spec.skinHex, roughness: 0.65 });
  const outfitMat = new THREE.MeshStandardMaterial({ color: spec.outfitHex, roughness: 0.72 });
  const pantsMat = new THREE.MeshStandardMaterial({ color: spec.pantsHex, roughness: 0.78 });
  const hairMat = new THREE.MeshStandardMaterial({ color: spec.hairHex, roughness: 0.75 });
  const shoeMat = new THREE.MeshStandardMaterial({ color: 0x1b1d22, roughness: 0.65 });

  // Articulated Hip-Pivoted Legs (dress figures use opaque skirt above hem so skin legs begin strictly below skirt hem)
  const createLeg = (hipX: number): THREE.Group => {
    const legPivot = new THREE.Group();
    legPivot.position.set(hipX, 0.82, 0);
    if (spec.dress) {
      // Exposed lower leg begins strictly below the skirt hem (world y <= 0.45)
      const shinCyl = new THREE.Mesh(new THREE.CylinderGeometry(0.056, 0.048, 0.37, 10), skinMat);
      shinCyl.position.y = -0.555;
      const shoe = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.08, 0.21), shoeMat);
      shoe.position.set(0, -0.78, 0.04);
      legPivot.add(shinCyl, shoe);
    } else {
      const legCyl = new THREE.Mesh(new THREE.CylinderGeometry(0.064, 0.052, 0.74, 10), pantsMat);
      legCyl.position.y = -0.37;
      const shoe = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.08, 0.21), shoeMat);
      shoe.position.set(0, -0.78, 0.04);
      legPivot.add(legCyl, shoe);
    }
    return legPivot;
  };

  const legL = createLeg(-0.095);
  const legR = createLeg(0.095);
  body.add(legL, legR);

  if (spec.dress) {
    const skirt = new THREE.Mesh(new THREE.CylinderGeometry(0.155, 0.335, 0.56, 18), outfitMat);
    skirt.position.y = 0.7; // Spans y = 0.42..0.98 seamlessly meeting torso waist
    const waistSash = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.06, 16), outfitMat);
    waistSash.position.y = 0.96;
    body.add(skirt, waistSash);
  }

  const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.185, 0.152, 0.5, 12), outfitMat);
  torso.position.y = 1.07;
  body.add(torso);

  // Connected rounded shoulders + articulated arms + skin hands
  for (const sx of [-1, 1] as const) {
    const shoulder = new THREE.Mesh(new THREE.SphereGeometry(0.068, 10, 8), outfitMat);
    shoulder.position.set(sx * 0.195, 1.25, 0);
    body.add(shoulder);
  }

  const armL = new THREE.Group();
  armL.position.set(-0.21, 1.24, 0);
  const armLMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.04, 0.44, 8), outfitMat);
  armLMesh.position.y = -0.21;
  const handL = new THREE.Mesh(new THREE.SphereGeometry(0.042, 8, 8), skinMat);
  handL.position.y = -0.44;
  armL.add(armLMesh, handL);
  body.add(armL);

  const armR = new THREE.Group();
  armR.position.set(0.21, 1.24, 0);
  const armRMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.04, 0.44, 8), outfitMat);
  armRMesh.position.y = -0.21;
  const handR = new THREE.Mesh(new THREE.SphereGeometry(0.042, 8, 8), skinMat);
  handR.position.y = -0.44;
  armR.add(armRMesh, handR);
  body.add(armR);

  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.054, 0.062, 0.14, 10), skinMat);
  neck.position.y = 1.35;
  body.add(neck);

  const head = new THREE.Group();
  head.position.set(0, 1.49, 0);
  body.add(head);

  const cranium = new THREE.Mesh(new THREE.SphereGeometry(0.155, 16, 12), skinMat);
  head.add(cranium);

  // Subtle nose bridge + clear eyes on the +Z face
  const nose = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.042, 0.032), skinMat);
  nose.position.set(0, -0.01, 0.152);
  head.add(nose);

  const eyeMat = new THREE.MeshStandardMaterial({ color: 0x1a1a1a });
  for (const ex of [-0.048, 0.048]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.015, 6, 6), eyeMat);
    eye.position.set(ex, 0.022, 0.146);
    head.add(eye);
  }

  if (spec.hairHex !== spec.skinHex) {
    // Top crown cap (tilted slightly back so forehead & eyes remain 100% open)
    const hairCrown = new THREE.Mesh(
      new THREE.SphereGeometry(0.162, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.4),
      hairMat
    );
    hairCrown.position.set(0, 0.036, -0.015);
    hairCrown.rotation.x = -0.22;
    head.add(hairCrown);

    // Back-and-sides hair wrap behind the ears (phi = PI/2 is +Z face; 0.92*PI..2.08*PI covers -X, -Z, +X rear hemisphere)
    const hairBack = new THREE.Mesh(
      new THREE.SphereGeometry(0.163, 14, 10, Math.PI * 0.92, Math.PI * 1.16, Math.PI * 0.25, Math.PI * 0.62),
      hairMat
    );
    hairBack.position.set(0, 0.01, -0.01);
    head.add(hairBack);
  }

  if (spec.braid) {
    const braid = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.025, 0.55, 8), hairMat);
    braid.position.set(0, -0.22, -0.14);
    braid.rotation.x = 0.15;
    head.add(braid);
  }

  if (spec.dreadlocks) {
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI + Math.PI * 0.5;
      const loc = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.02, 0.34, 6), hairMat);
      loc.position.set(Math.cos(a) * 0.14, -0.06, Math.sin(a) * 0.14);
      head.add(loc);
    }
  }

  if (spec.hat === 'rasta') {
    const beanie = new THREE.Mesh(new THREE.SphereGeometry(0.18, 12, 10), new THREE.MeshStandardMaterial({ color: 0x1b7a3d }));
    beanie.position.set(0, 0.08, -0.02);
    head.add(beanie);
    const bandY = new THREE.Mesh(new THREE.TorusGeometry(0.165, 0.024, 6, 14), new THREE.MeshStandardMaterial({ color: 0xf7c927 }));
    bandY.rotation.x = Math.PI / 2;
    bandY.position.y = 0.03;
    head.add(bandY);
  } else if (spec.hat === 'flowers') {
    const flowerColors = [0xe81e5a, 0xffb511, 0x00a8b5, 0xff48b0];
    flowerColors.forEach((col, i) => {
      const f = new THREE.Mesh(new THREE.SphereGeometry(0.048, 8, 8), new THREE.MeshStandardMaterial({ color: col }));
      f.position.set((i - 1.5) * 0.085, 0.165, 0.06);
      head.add(f);
    });
  }

  if (spec.glasses) {
    const frameHex = spec.glasses === 'dark' ? 0x111111 : spec.glasses === 'round' ? 0xc8a44d : 0x181818;
    const gMat = new THREE.MeshStandardMaterial({
      color: frameHex,
      roughness: 0.25,
      metalness: 0.4,
    });
    for (const gx of [-0.055, 0.055]) {
      const lens = new THREE.Mesh(
        spec.glasses === 'dark'
          ? new THREE.BoxGeometry(0.075, 0.048, 0.02)
          : new THREE.TorusGeometry(0.036, 0.008, 6, 12),
        gMat
      );
      lens.position.set(gx, 0.015, 0.15);
      head.add(lens);
    }
  }

  if (spec.mustache) {
    const mMat = new THREE.MeshStandardMaterial({ color: 0x121212 });
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.13, 0.02, 0.16),
      new THREE.Vector3(-0.05, -0.05, 0.165),
      new THREE.Vector3(0.0, -0.035, 0.17),
      new THREE.Vector3(0.05, -0.05, 0.165),
      new THREE.Vector3(0.13, 0.02, 0.16),
    ]);
    const stache = new THREE.Mesh(new THREE.TubeGeometry(curve, 14, 0.011, 6, false), mMat);
    head.add(stache);
  }

  if (spec.guitar) {
    const gBody = new THREE.Mesh(
      new THREE.CylinderGeometry(0.16, 0.18, 0.07, 12),
      new THREE.MeshStandardMaterial({ color: 0xb86d2e, roughness: 0.55 })
    );
    gBody.rotation.x = Math.PI / 2;
    gBody.position.set(0.04, 0.96, 0.18);
    const neck = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.52, 0.03), new THREE.MeshStandardMaterial({ color: 0x3b2615 }));
    neck.position.set(0.2, 1.18, 0.18);
    neck.rotation.z = -0.55;
    body.add(gBody, neck);
  }

  if (spec.staff) {
    const staff = new THREE.Mesh(
      new THREE.CylinderGeometry(0.018, 0.016, 1.52, 8),
      new THREE.MeshStandardMaterial({ color: 0x7c542e, roughness: 0.8 })
    );
    staff.position.set(0.04, -0.1, 0.08);
    armR.add(staff);
  }

  if (spec.cane) {
    const cane = new THREE.Mesh(
      new THREE.CylinderGeometry(0.014, 0.011, 0.96, 8),
      new THREE.MeshStandardMaterial({ color: 0x181818, roughness: 0.3 })
    );
    cane.position.set(0.03, -0.52, 0.06);
    armR.add(cane);
  }

  if (spec.canvasBadge) {
    const badge = new THREE.Mesh(
      new THREE.BoxGeometry(0.18, 0.18, 0.04),
      new THREE.MeshStandardMaterial({ color: 0xff48b0 })
    );
    badge.position.set(0, 1.08, 0.17);
    body.add(badge);
  }

  return { group, head, body, legL, legR, armL, armR };
}

function getRoomIdxFromZ(z: number): number {
  if (z >= 9.0) return 0; // Atrium
  return Math.floor((9.0 - z) / 14.0) + 1;
}

function getRoomAisleZ(roomIdx: number, z: number): number {
  if (roomIdx <= 0) return 15.0;
  const rMax = 9.0 - (roomIdx - 1) * 14.0;
  const rMin = rMax - 14.0;
  return z >= (rMax + rMin) * 0.5 ? rMax - 2.1 : rMin + 2.1;
}

function hitsCollider(x: number, z: number, colliders: GalleryCollider[], pad = 0.42): boolean {
  for (const c of colliders) {
    if (x > c.minX - pad && x < c.maxX + pad && z > c.minZ - pad && z < c.maxZ + pad) {
      return true;
    }
  }
  return false;
}

function buildSafeGalleryPath(
  fromX: number,
  fromZ: number,
  toX: number,
  toZ: number,
  spineX: number
): { x: number; z: number }[] {
  const fromRoom = getRoomIdxFromZ(fromZ);
  const toRoom = getRoomIdxFromZ(toZ);
  const pts: { x: number; z: number }[] = [];

  if (fromRoom === toRoom && Math.abs(fromX - toX) < 3.5 && Math.abs(fromX) < 3.4 && Math.abs(toX) < 3.4) {
    pts.push({ x: toX, z: toZ });
    return pts;
  }

  const exitAisleZ = getRoomAisleZ(fromRoom, fromZ);
  const enterAisleZ = getRoomAisleZ(toRoom, toZ);

  if (Math.abs(fromX) > 1.7) {
    pts.push({ x: fromX, z: exitAisleZ });
  }
  pts.push({ x: spineX, z: exitAisleZ });
  if (fromRoom !== toRoom || Math.abs(exitAisleZ - enterAisleZ) > 1.5) {
    pts.push({ x: spineX, z: enterAisleZ });
  }
  if (Math.abs(toX) > 1.7) {
    pts.push({ x: toX, z: enterAisleZ });
  }
  pts.push({ x: toX, z: toZ });
  return pts;
}

function buildFallbackGallerySpots(roomCount: number): ArtworkViewTarget[] {
  const spots: ArtworkViewTarget[] = [
    { x: -2.4, z: 14.6, lookYaw: -Math.PI / 2, roomIdx: 0 },
    { x: 2.5, z: 12.6, lookYaw: Math.PI / 2, roomIdx: 0 },
    { x: -2.2, z: 18.2, lookYaw: 0, roomIdx: 0 },
    { x: 2.2, z: 18.2, lookYaw: 0, roomIdx: 0 },
  ];
  for (let c = 0; c < roomCount; c++) {
    const roomIdx = c + 1;
    const rMax = 9.0 - c * 14.0;
    const rMin = rMax - 14.0;
    const midZ = (rMax + rMin) * 0.5;
    spots.push(
      { x: -2.2, z: midZ + 2.4, lookYaw: -0.6, roomIdx },
      { x: 2.2, z: midZ - 2.4, lookYaw: 0.6, roomIdx }
    );
  }
  return spots;
}

function pickNextTarget(
  v: AnimatedVisitor,
  spots: ArtworkViewTarget[],
  colliders: GalleryCollider[]
): void {
  const validSpots = spots.filter((s) => !hitsCollider(s.x, s.z, colliders, 0.36));
  const pool = validSpots.length > 0 ? validSpots : spots;
  const otherRooms = pool.filter((s) => s.roomIdx !== v.targetRoomIdx);
  const candidates = otherRooms.length > 0 ? otherRooms : pool;
  const chosen = candidates[Math.floor(Math.random() * candidates.length)] ?? {
    x: 0,
    z: 14.5,
    lookYaw: 0,
    roomIdx: 0,
  };

  const curX = v.group.position.x;
  const curZ = v.group.position.z;
  v.waypoints = buildSafeGalleryPath(curX, curZ, chosen.x, chosen.z, v.laneOffsetX);
  v.waypointIdx = 0;
  v.targetLookYaw = chosen.lookYaw;
  v.targetRoomIdx = chosen.roomIdx;
}

/**
 * Populates the Triennale galleries with 8 iconic 20th-century pop/art visitors
 * who stroll naturally across all museum rooms and admire artworks without floor plaques.
 */
export function buildTwentiethCenturyVisitors(
  scene: THREE.Scene,
  colliders: GalleryCollider[],
  roomCount: number,
  artworkTargets: ArtworkViewTarget[]
): AnimatedVisitor[] {
  const spots =
    artworkTargets.length > 0
      ? [...artworkTargets, ...buildFallbackGallerySpots(roomCount).slice(0, 4)]
      : buildFallbackGallerySpots(roomCount);

  const specs: Array<{ spec: VisitorStyle; x: number; z: number; yaw: number }> = [
    {
      spec: {
        name: 'MARILYN MONROE',
        subtitle: 'Pop Icon · 1955',
        accentHex: '#FF48B0',
        skinHex: 0xf6d4c2,
        outfitHex: 0xfafaf5,
        pantsHex: 0xfafaf5,
        hairHex: 0xf4dc7a,
        dress: true,
      },
      x: -2.4,
      z: 15.6,
      yaw: -0.9,
    },
    {
      spec: {
        name: 'ANDY WARHOL',
        subtitle: 'Factory · Pop Art',
        accentHex: '#002FA7',
        skinHex: 0xf4dfd2,
        outfitHex: 0x181818,
        pantsHex: 0x181818,
        hairHex: 0xeeeeee,
        glasses: 'dark',
        canvasBadge: true,
      },
      x: 2.3,
      z: 14.2,
      yaw: 0.9,
    },
    {
      spec: {
        name: 'SALVADOR DALÍ',
        subtitle: 'Surrealismo · Figueres',
        accentHex: '#FFB511',
        skinHex: 0xebc3aa,
        outfitHex: 0x5c1824,
        pantsHex: 0x1f1f24,
        hairHex: 0x181818,
        mustache: true,
        cane: true,
      },
      x: -1.1,
      z: 7.0,
      yaw: 0.35,
    },
    {
      spec: {
        name: 'FRIDA KAHLO',
        subtitle: 'Casa Azul · 1940',
        accentHex: '#00A8B5',
        skinHex: 0xdba582,
        outfitHex: 0x0b7f8c,
        pantsHex: 0xd92556,
        hairHex: 0x141414,
        dress: true,
        hat: 'flowers',
      },
      x: 1.2,
      z: 6.4,
      yaw: -0.45,
    },
    {
      spec: {
        name: 'BOB MARLEY',
        subtitle: 'One Love · Kingston',
        accentHex: '#4DB870',
        skinHex: 0x8b5a3c,
        outfitHex: 0x3b6041,
        pantsHex: 0x26384d,
        hairHex: 0x141210,
        hat: 'rasta',
        dreadlocks: true,
        guitar: true,
      },
      x: -1.3,
      z: Math.max(9.0 - roomCount * 14.0 + 4.5, -4.0),
      yaw: 0.6,
    },
    {
      spec: {
        name: 'MAHATMA GANDHI',
        subtitle: 'Nonviolenza · 1930',
        accentHex: '#E85D4A',
        skinHex: 0xaa734e,
        outfitHex: 0xf4f1ea,
        pantsHex: 0xf4f1ea,
        hairHex: 0xaa734e,
        glasses: 'round',
        staff: true,
      },
      x: 1.1,
      z: Math.max(9.0 - roomCount * 14.0 + 3.5, -12.0),
      yaw: -0.8,
    },
    {
      spec: {
        name: 'MARINA ABRAMOVIĆ',
        subtitle: 'The Artist Is Present',
        accentHex: '#D91C3C',
        skinHex: 0xe6c4b3,
        outfitHex: 0xb8142c,
        pantsHex: 0xb8142c,
        hairHex: 0x19181a,
        dress: true,
        braid: true,
      },
      x: -1.8,
      z: 10.6,
      yaw: 0.5,
    },
    {
      spec: {
        name: 'KEITH HARING',
        subtitle: 'Radiant Street · NYC',
        accentHex: '#FF48B0',
        skinHex: 0xf2ccb7,
        outfitHex: 0xffb511,
        pantsHex: 0x1d2533,
        hairHex: 0x6b4a33,
        glasses: 'frames',
        canvasBadge: true,
      },
      x: 1.9,
      z: 10.4,
      yaw: -0.7,
    },
  ];

  const visitors: AnimatedVisitor[] = [];
  specs.forEach((item, idx) => {
    const built = createVisitorMesh(item.spec);
    built.group.position.set(item.x, 0, item.z);
    built.group.rotation.y = item.yaw;
    scene.add(built.group);

    const visitor: AnimatedVisitor = {
      group: built.group,
      head: built.head,
      body: built.body,
      legL: built.legL,
      legR: built.legR,
      armL: built.armL,
      armR: built.armR,
      waypoints: [],
      waypointIdx: 0,
      targetLookYaw: item.yaw,
      targetRoomIdx: getRoomIdxFromZ(item.z),
      pauseTimer: idx % 2 === 0 ? 12 + idx * 5.5 : 0, // Mix of visitors admiring artworks/windows and strolling slowly
      speed: 0.76 + (idx % 4) * 0.05,
      stridePhase: idx * 0.85,
      laneOffsetX: -0.9 + (idx % 5) * 0.45,
      hasPropArmR: Boolean(item.spec.cane || item.spec.staff),
      hasGuitar: Boolean(item.spec.guitar),
      phase: idx * 0.9,
    };

    pickNextTarget(visitor, spots, colliders);
    visitors.push(visitor);
  });

  // Store spots reference on array for continuous patrol updates
  (visitors as AnimatedVisitor[] & { _spots?: ArtworkViewTarget[] })._spots = spots;
  return visitors;
}

export function updateMuseumVisitors(
  visitors: AnimatedVisitor[],
  dt: number,
  elapsed: number,
  colliders: GalleryCollider[]
): void {
  const spots = (visitors as AnimatedVisitor[] & { _spots?: ArtworkViewTarget[] })._spots ?? [];

  const lerpAngle = (cur: number, target: number, alpha: number): number => {
    const diff = Math.atan2(Math.sin(target - cur), Math.cos(target - cur));
    return cur + diff * Math.min(1, alpha);
  };

  for (let i = 0; i < visitors.length; i++) {
    const v = visitors[i];
    const t = elapsed + v.phase;

    if (v.pauseTimer > 0) {
      v.pauseTimer -= dt;
      // Smoothly turn to admire the artwork / gallery vista and relax limbs
      v.group.rotation.y = lerpAngle(v.group.rotation.y, v.targetLookYaw, dt * 5.2);
      v.legL.rotation.x *= Math.exp(-9 * dt);
      v.legR.rotation.x *= Math.exp(-9 * dt);
      v.armL.rotation.x *= Math.exp(-9 * dt);
      v.armR.rotation.x *= Math.exp(-9 * dt);
      v.body.position.y = Math.sin(t * 1.6) * 0.008;
      v.head.rotation.y = Math.sin(t * 0.75) * 0.22;

      if (v.pauseTimer <= 0 && spots.length > 0) {
        pickNextTarget(v, spots, colliders);
      }
      continue;
    }

    const wp = v.waypoints[v.waypointIdx];
    if (!wp) {
      v.pauseTimer = 30 + Math.random() * 90;
      continue;
    }

    const curX = v.group.position.x;
    const curZ = v.group.position.z;
    let dx = wp.x - curX;
    let dz = wp.z - curZ;
    const dist = Math.hypot(dx, dz);

    if (dist < 0.24) {
      v.waypointIdx++;
      if (v.waypointIdx >= v.waypoints.length) {
        // Reached destination facing artwork or panoramic window: stop 30-120s
        v.pauseTimer = 30 + Math.random() * 90;
      }
      continue;
    }

    dx /= dist;
    dz /= dist;

    // Gentle crowd separation from other visitors
    let sepX = 0;
    let sepZ = 0;
    for (let j = 0; j < visitors.length; j++) {
      if (i === j) continue;
      const other = visitors[j].group.position;
      const ox = curX - other.x;
      const oz = curZ - other.z;
      const d = Math.hypot(ox, oz);
      if (d > 0.01 && d < 1.15) {
        const push = (1.15 - d) * 0.65;
        sepX += (ox / d) * push;
        sepZ += (oz / d) * push;
      }
    }

    const stepDist = Math.min(dist, v.speed * dt);
    const vx = (dx + sepX * 0.45);
    const vz = (dz + sepZ * 0.45);
    const vLen = Math.hypot(vx, vz) || 1;
    const moveX = (vx / vLen) * stepDist;
    const moveZ = (vz / vLen) * stepDist;

    let nextX = Math.max(-7.6, Math.min(7.6, curX + moveX));
    let nextZ = Math.min(19.6, curZ + moveZ);

    if (!hitsCollider(nextX, curZ, colliders, 0.36)) {
      v.group.position.x = nextX;
    }
    if (!hitsCollider(v.group.position.x, nextZ, colliders, 0.36)) {
      v.group.position.z = nextZ;
    }

    // If jammed against an unexpected collider, skip to next target cleanly
    if (
      Math.hypot(v.group.position.x - curX, v.group.position.z - curZ) < stepDist * 0.15 &&
      spots.length > 0
    ) {
      pickNextTarget(v, spots, colliders);
      continue;
    }

    const moveHeading = Math.atan2(dx, dz);
    v.group.rotation.y = lerpAngle(v.group.rotation.y, moveHeading, dt * 6.5);

    // Realistic bipedal leg/arm stride & natural vertical step bounce
    v.stridePhase += dt * v.speed * 5.8;
    const swing = Math.sin(v.stridePhase);
    const legAmp = v.hasPropArmR ? 0.42 : 0.46;
    v.legL.rotation.x = swing * legAmp;
    v.legR.rotation.x = -swing * legAmp;
    v.armL.rotation.x = v.hasGuitar ? -0.18 : -swing * 0.35;
    v.armR.rotation.x = v.hasPropArmR ? swing * 0.2 : v.hasGuitar ? -0.18 : swing * 0.35;
    v.body.position.y = Math.abs(swing) * 0.028;
    v.head.rotation.y = Math.sin(t * 0.5) * 0.08;
  }
}

export interface RemoteVisitorRig {
  group: THREE.Group;
  body: THREE.Object3D;
  legL: THREE.Object3D;
  legR: THREE.Object3D;
  armL: THREE.Object3D;
  armR: THREE.Object3D;
  head: THREE.Object3D;
  nickname: string;
}

export function createRemoteVisitorAvatar(
  outfitHex: number,
  accentIdx = 0
): RemoteVisitorRig {
  const hairPalette = [0x261d17, 0x4b3324, 0xd8a84e, 0x1a1a1f, 0x7a3426];
  const skinPalette = [0xf2c9a6, 0xe8b991, 0xf6d3b6];
  const mesh = createVisitorMesh({
    name: 'Visitatore',
    subtitle: 'MVCCA',
    accentHex: '#0078BF',
    skinHex: skinPalette[Math.abs(accentIdx) % skinPalette.length],
    outfitHex,
    pantsHex: 0x1f2430,
    hairHex: hairPalette[Math.abs(accentIdx) % hairPalette.length],
    glasses: accentIdx % 3 === 0 ? 'round' : undefined,
  });
  return {
    ...mesh,
    nickname: 'Visitatore',
  };
}
