import * as THREE from 'three';
import {
  MUSEUM_VISITOR_MIN_SEPARATION,
  SchedulableVisitor,
  VisitorTargetSpot,
  applySoftVisitorSeparation,
  assignNextVisitorTarget,
  computeStaggeredViewingSpot,
  getRoomIdxFromZ,
  hitsGalleryCollider,
  resolveVisitorPauseExpiry,
} from './visitorScheduler';

export interface GalleryCollider {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export interface AnimatedVisitor extends SchedulableVisitor {
  group: THREE.Group;
  head: THREE.Object3D;
  body: THREE.Object3D;
  legL: THREE.Object3D;
  legR: THREE.Object3D;
  armL: THREE.Object3D;
  armR: THREE.Object3D;
  speed: number;
  stridePhase: number;
  hasPropArmR: boolean;
  hasGuitar: boolean;
  phase: number;
}

export type ArtworkViewTarget = VisitorTargetSpot;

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
  glasses?: 'dark' | 'round' | 'frames' | 'brown_rect' | 'gray_round' | 'brown_round';
  hat?: 'rasta' | 'flowers';
  mustache?: boolean;
  guitar?: boolean;
  staff?: boolean;
  canvasBadge?: boolean;
  braid?: boolean;
  cane?: boolean;
  dreadlocks?: boolean;
  characterKind?: 'homer' | 'ronald' | 'man_beard_glasses' | 'woman_sad_emoji';
}

function createSadEmojiShirtTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#8E939B';
  ctx.fillRect(0, 0, 128, 128);
  // Crisp yellow circular sad emoji :(
  ctx.fillStyle = '#FFD426';
  ctx.beginPath();
  ctx.arc(64, 64, 46, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#3B3F46';
  ctx.lineWidth = 4;
  ctx.stroke();
  // Sad eyes
  ctx.fillStyle = '#22252A';
  ctx.beginPath();
  ctx.arc(47, 52, 6.2, 0, Math.PI * 2);
  ctx.arc(81, 52, 6.2, 0, Math.PI * 2);
  ctx.fill();
  // Downturned sad frown arc
  ctx.strokeStyle = '#22252A';
  ctx.lineWidth = 5.5;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.arc(64, 88, 18, Math.PI * 1.18, Math.PI * 1.82);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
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

  const kind = spec.characterKind;
  const skinMat = new THREE.MeshStandardMaterial({ color: spec.skinHex, roughness: 0.62 });
  const outfitMat = new THREE.MeshStandardMaterial({ color: spec.outfitHex, roughness: 0.72 });
  const pantsMat = new THREE.MeshStandardMaterial({ color: spec.pantsHex, roughness: 0.78 });
  const hairMat = new THREE.MeshStandardMaterial({ color: spec.hairHex, roughness: 0.78 });
  const shoeMat = new THREE.MeshStandardMaterial({ color: 0x1e2025, roughness: 0.65 });
  const redShoeMat = new THREE.MeshStandardMaterial({ color: 0xe21e26, roughness: 0.42 });
  const redStripeMat = new THREE.MeshStandardMaterial({ color: 0xe21e26, roughness: 0.55 });
  const whiteStripeMat = new THREE.MeshStandardMaterial({ color: 0xfafaf8, roughness: 0.55 });

  // Articulated Hip-Pivoted Legs (dress figures use opaque skirt above hem; jeans use wider legs; Ronald has striped cuffs + big red shoes)
  const createLeg = (hipX: number): THREE.Group => {
    const legPivot = new THREE.Group();
    legPivot.position.set(hipX, 0.82, 0);
    if (spec.dress) {
      const shinCyl = new THREE.Mesh(new THREE.CylinderGeometry(0.056, 0.048, 0.37, 10), skinMat);
      shinCyl.position.y = -0.555;
      const shoe = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.08, 0.21), shoeMat);
      shoe.position.set(0, -0.78, 0.04);
      legPivot.add(shinCyl, shoe);
    } else if (kind === 'ronald') {
      const upperLeg = new THREE.Mesh(new THREE.CylinderGeometry(0.072, 0.068, 0.48, 10), pantsMat);
      upperLeg.position.y = -0.24;
      legPivot.add(upperLeg);
      for (let s = 0; s < 4; s++) {
        const cuff = new THREE.Mesh(
          new THREE.CylinderGeometry(0.06, 0.056, 0.068, 10),
          s % 2 === 0 ? redStripeMat : whiteStripeMat
        );
        cuff.position.y = -0.51 - s * 0.068;
        legPivot.add(cuff);
      }
      const bigShoe = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.095, 0.28), redShoeMat);
      bigShoe.position.set(0, -0.77, 0.07);
      legPivot.add(bigShoe);
    } else if (kind === 'woman_sad_emoji') {
      // Wide-leg denim jeans
      const wideLeg = new THREE.Mesh(new THREE.CylinderGeometry(0.082, 0.092, 0.74, 12), pantsMat);
      wideLeg.position.y = -0.37;
      const shoe = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.075, 0.21), whiteStripeMat);
      shoe.position.set(0, -0.78, 0.04);
      legPivot.add(wideLeg, shoe);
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

  const torso = new THREE.Mesh(
    new THREE.CylinderGeometry(kind === 'homer' ? 0.205 : 0.185, kind === 'homer' ? 0.215 : 0.152, 0.5, 12),
    outfitMat
  );
  torso.position.y = 1.07;
  body.add(torso);

  // Connected rounded shoulders + articulated arms (short-sleeve or striped for Ronald) + skin hands
  for (const sx of [-1, 1] as const) {
    const shoulder = new THREE.Mesh(new THREE.SphereGeometry(0.068, 10, 8), outfitMat);
    shoulder.position.set(sx * 0.195, 1.25, 0);
    body.add(shoulder);
  }

  const buildArm = (shoulderX: number, addDonutProp = false): THREE.Group => {
    const arm = new THREE.Group();
    arm.position.set(shoulderX, 1.24, 0);
    if (kind === 'ronald') {
      for (let s = 0; s < 5; s++) {
        const ring = new THREE.Mesh(
          new THREE.CylinderGeometry(0.048 - s * 0.001, 0.047 - s * 0.001, 0.084, 8),
          s % 2 === 0 ? redStripeMat : whiteStripeMat
        );
        ring.position.y = -0.05 - s * 0.084;
        arm.add(ring);
      }
    } else if (kind === 'homer' || kind === 'woman_sad_emoji') {
      // Short-sleeve tee / polo + exposed skin forearm
      const sleeve = new THREE.Mesh(new THREE.CylinderGeometry(0.054, 0.05, 0.17, 8), outfitMat);
      sleeve.position.y = -0.08;
      const forearm = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.036, 0.27, 8), skinMat);
      forearm.position.y = -0.29;
      arm.add(sleeve, forearm);
    } else {
      const armMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.04, 0.44, 8), outfitMat);
      armMesh.position.y = -0.21;
      arm.add(armMesh);
    }
    const hand = new THREE.Mesh(new THREE.SphereGeometry(0.042, 8, 8), skinMat);
    hand.position.y = -0.44;
    arm.add(hand);

    if (addDonutProp) {
      const donutGrp = new THREE.Group();
      donutGrp.position.set(0.02, -0.46, 0.09);
      donutGrp.rotation.x = Math.PI * 0.32;
      const dough = new THREE.Mesh(
        new THREE.TorusGeometry(0.075, 0.028, 8, 14),
        new THREE.MeshStandardMaterial({ color: 0xdca565, roughness: 0.72 })
      );
      const icing = new THREE.Mesh(
        new THREE.TorusGeometry(0.075, 0.022, 8, 14),
        new THREE.MeshStandardMaterial({ color: 0xff62b0, roughness: 0.35 })
      );
      icing.position.z = 0.011;
      donutGrp.add(dough, icing);
      arm.add(donutGrp);
    }
    return arm;
  };

  const armL = buildArm(-0.21, false);
  const armR = buildArm(0.21, kind === 'homer');
  body.add(armL, armR);

  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.054, 0.062, 0.14, 10), skinMat);
  neck.position.y = 1.35;
  body.add(neck);

  const head = new THREE.Group();
  head.position.set(0, 1.49, 0);
  body.add(head);

  const cranium = new THREE.Mesh(
    kind === 'homer'
      ? new THREE.CylinderGeometry(0.145, 0.142, 0.2, 16)
      : new THREE.SphereGeometry(0.155, 16, 12),
    skinMat
  );
  if (kind === 'homer') {
    const domeTop = new THREE.Mesh(new THREE.SphereGeometry(0.145, 16, 10), skinMat);
    domeTop.position.y = 0.1;
    const domeBot = new THREE.Mesh(new THREE.SphereGeometry(0.142, 16, 10), skinMat);
    domeBot.position.y = -0.09;
    head.add(domeTop, domeBot);
  }
  head.add(cranium);

  // Crisp nose bridge & eyes on the +Z face
  const nose = new THREE.Mesh(
    kind === 'ronald' ? new THREE.SphereGeometry(0.032, 10, 10) : new THREE.BoxGeometry(0.022, 0.042, 0.032),
    kind === 'ronald' ? redShoeMat : skinMat
  );
  nose.position.set(0, -0.01, kind === 'ronald' ? 0.162 : 0.152);
  head.add(nose);

  const eyeMat = new THREE.MeshStandardMaterial({ color: 0x1a1a1a });
  if (kind === 'homer') {
    const scleraMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.4 });
    for (const ex of [-0.048, 0.048]) {
      const sclera = new THREE.Mesh(new THREE.SphereGeometry(0.032, 10, 10), scleraMat);
      sclera.position.set(ex, 0.032, 0.132);
      const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.011, 6, 6), eyeMat);
      pupil.position.set(ex, 0.032, 0.159);
      head.add(sclera, pupil);
    }
  } else {
    for (const ex of [-0.048, 0.048]) {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.015, 6, 6), eyeMat);
      eye.position.set(ex, 0.022, 0.146);
      head.add(eye);
    }
  }

  // Character-specific faces & hairstyles (always keeping eyes unobstructed!)
  if (kind === 'homer') {
    // Light brown/tan chin stubble muzzle + 2 thin dark hair arches on top dome
    const muzzle = new THREE.Mesh(
      new THREE.SphereGeometry(0.118, 14, 10),
      new THREE.MeshStandardMaterial({ color: 0xd9b382, roughness: 0.78 })
    );
    muzzle.scale.set(1.06, 0.76, 0.96);
    muzzle.position.set(0, -0.068, 0.065);
    head.add(muzzle);

    for (const az of [-0.022, 0.024]) {
      const arch = new THREE.Mesh(new THREE.TorusGeometry(0.088, 0.007, 6, 16, Math.PI * 0.95), hairMat);
      arch.position.set(0, 0.185, az);
      arch.rotation.y = Math.PI * 0.5;
      head.add(arch);
    }
    const sideRidge = new THREE.Mesh(
      new THREE.TorusGeometry(0.146, 0.008, 6, 18, Math.PI * 1.15),
      hairMat
    );
    sideRidge.position.set(0, 0.025, -0.015);
    sideRidge.rotation.x = Math.PI / 2;
    sideRidge.rotation.z = Math.PI * 0.92;
    head.add(sideRidge);
  } else if (kind === 'ronald') {
    // Bright red clown smile arc + curly red hair strictly on top crown & sides/back (eyes clear!)
    const smileCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.07, -0.048, 0.142),
      new THREE.Vector3(-0.03, -0.075, 0.155),
      new THREE.Vector3(0.0, -0.082, 0.158),
      new THREE.Vector3(0.03, -0.075, 0.155),
      new THREE.Vector3(0.07, -0.048, 0.142),
    ]);
    const smile = new THREE.Mesh(
      new THREE.TubeGeometry(smileCurve, 12, 0.011, 6, false),
      redShoeMat
    );
    head.add(smile);

    const puffPositions: [number, number, number, number][] = [
      [0, 0.155, -0.04, 0.095],
      [-0.09, 0.13, -0.02, 0.088],
      [0.09, 0.13, -0.02, 0.088],
      [-0.145, 0.045, -0.02, 0.084],
      [0.145, 0.045, -0.02, 0.084],
      [-0.135, -0.02, -0.05, 0.075],
      [0.135, -0.02, -0.05, 0.075],
      [0, 0.06, -0.14, 0.105],
    ];
    for (const [cx, cy, cz, cr] of puffPositions) {
      const puff = new THREE.Mesh(new THREE.SphereGeometry(cr, 10, 8), hairMat);
      puff.position.set(cx, cy, cz);
      head.add(puff);
    }
  } else if (kind === 'man_beard_glasses') {
    // Standard visitor hair silhouette + subtle curls only on top of head + light brown stubble ("solo accennata")
    const hairCrown = new THREE.Mesh(
      new THREE.SphereGeometry(0.162, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.4),
      hairMat
    );
    hairCrown.position.set(0, 0.036, -0.015);
    hairCrown.rotation.x = -0.22;
    head.add(hairCrown);

    const hairBack = new THREE.Mesh(
      new THREE.SphereGeometry(0.163, 14, 10, Math.PI * 0.92, Math.PI * 1.16, Math.PI * 0.25, Math.PI * 0.62),
      hairMat
    );
    hairBack.position.set(0, 0.01, -0.01);
    head.add(hairBack);

    const topCurlOffsets: [number, number, number, number][] = [
      [0, 0.178, 0.018, 0.044],
      [-0.052, 0.172, 0.022, 0.04],
      [0.052, 0.172, 0.022, 0.04],
      [-0.034, 0.182, -0.026, 0.042],
      [0.034, 0.182, -0.026, 0.042],
      [0, 0.172, -0.056, 0.04],
    ];
    for (const [cx, cy, cz, cr] of topCurlOffsets) {
      const curl = new THREE.Mesh(new THREE.SphereGeometry(cr, 8, 8), hairMat);
      curl.position.set(cx, cy, cz);
      head.add(curl);
    }

    const stubbleMat = new THREE.MeshStandardMaterial({
      color: 0xa97e5d,
      roughness: 0.88,
    });
    const stubble = new THREE.Mesh(
      new THREE.SphereGeometry(0.1565, 14, 10, Math.PI * 0.25, Math.PI * 0.5, Math.PI * 0.67, Math.PI * 0.24),
      stubbleMat
    );
    stubble.position.set(0, -0.002, 0.0025);
    head.add(stubble);
  } else if (kind === 'woman_sad_emoji') {
    // Long straight dark orange hair crown + rear sheet + behind-ear framing strands (eyes completely visible!)
    const crown = new THREE.Mesh(
      new THREE.SphereGeometry(0.164, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.42),
      hairMat
    );
    crown.position.set(0, 0.034, -0.015);
    crown.rotation.x = -0.2;
    const backCurtain = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.42, 0.09), hairMat);
    backCurtain.position.set(0, -0.14, -0.13);
    head.add(crown, backCurtain);
    for (const sx of [-1, 1] as const) {
      const strand = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.032, 0.44, 8), hairMat);
      strand.position.set(sx * 0.135, -0.13, -0.04);
      head.add(strand);
    }
    // Yellow sad emoji chest emblem on front of gray t-shirt
    const emojiTex = createSadEmojiShirtTexture();
    const chestPrint = new THREE.Mesh(
      new THREE.PlaneGeometry(0.195, 0.195),
      new THREE.MeshBasicMaterial({ map: emojiTex })
    );
    chestPrint.position.set(0, 1.09, 0.175);
    body.add(chestPrint);
  } else if (spec.hairHex !== spec.skinHex) {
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
    const frameHex =
      spec.glasses === 'dark'
        ? 0x111111
        : spec.glasses === 'round'
          ? 0xc8a44d
          : spec.glasses === 'brown_rect' || spec.glasses === 'brown_round'
            ? 0x3b2618
            : spec.glasses === 'gray_round'
              ? 0x7a808a
              : 0x181818;
    const gMat = new THREE.MeshStandardMaterial({
      color: frameHex,
      roughness: 0.25,
      metalness: 0.4,
    });
    for (const gx of [-0.055, 0.055]) {
      if (spec.glasses === 'brown_rect') {
        // Rectangular hollow frame (top/bot/left/right bars) so eyes stay visible
        const topB = new THREE.Mesh(new THREE.BoxGeometry(0.074, 0.011, 0.016), gMat);
        topB.position.set(gx, 0.041, 0.152);
        const botB = topB.clone();
        botB.position.y = -0.002;
        const sideL = new THREE.Mesh(new THREE.BoxGeometry(0.011, 0.05, 0.016), gMat);
        sideL.position.set(gx - 0.032, 0.02, 0.152);
        const sideR = sideL.clone();
        sideR.position.x = gx + 0.032;
        head.add(topB, botB, sideL, sideR);
      } else {
        const lens = new THREE.Mesh(
          spec.glasses === 'dark'
            ? new THREE.BoxGeometry(0.075, 0.048, 0.02)
            : new THREE.TorusGeometry(0.036, 0.008, 6, 14),
          gMat
        );
        lens.position.set(gx, 0.02, 0.15);
        head.add(lens);
      }
    }
    if (
      spec.glasses === 'brown_rect' ||
      spec.glasses === 'gray_round' ||
      spec.glasses === 'brown_round'
    ) {
      const bridge = new THREE.Mesh(new THREE.BoxGeometry(0.042, 0.009, 0.012), gMat);
      bridge.position.set(0, 0.026, 0.152);
      head.add(bridge);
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

function buildFallbackGallerySpots(roomCount: number): ArtworkViewTarget[] {
  const spots: ArtworkViewTarget[] = [
    { x: -2.4, z: 14.6, lookYaw: -Math.PI / 2, roomIdx: 0, isArtwork: false },
    { x: 2.5, z: 12.6, lookYaw: Math.PI / 2, roomIdx: 0, isArtwork: false },
    { x: -2.2, z: 18.2, lookYaw: 0, roomIdx: 0, isArtwork: false },
    { x: 2.2, z: 18.2, lookYaw: 0, roomIdx: 0, isArtwork: false },
  ];
  for (let c = 0; c < roomCount; c++) {
    const roomIdx = c + 1;
    const rMax = 9.0 - c * 14.0;
    const rMin = rMax - 14.0;
    const midZ = (rMax + rMin) * 0.5;
    spots.push(
      { x: -2.2, z: midZ + 2.4, lookYaw: -0.6, roomIdx, isArtwork: false },
      { x: 2.2, z: midZ - 2.4, lookYaw: 0.6, roomIdx, isArtwork: false }
    );
  }
  return spots;
}

/**
 * Populates the Triennale galleries with 12 stylized pop/art visitors
 * (incl. Homer Simpson, Ronald McDonald, and a synchronized Couple)
 * who stroll naturally across rooms and always keep at least 1 visitor admiring an artwork.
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

  const specs: Array<{
    spec: VisitorStyle;
    x: number;
    z: number;
    yaw: number;
    pairLeaderIdx?: number;
    pairFollowerIdx?: number;
  }> = [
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
    {
      spec: {
        name: 'HOMER SIMPSON',
        subtitle: 'Springfield · Donuts',
        accentHex: '#FDD835',
        skinHex: 0xfdd835,
        outfitHex: 0xfafaf8,
        pantsHex: 0x265999,
        hairHex: 0x181818,
        characterKind: 'homer',
      },
      x: -0.9,
      z: 13.8,
      yaw: 0.4,
    },
    {
      spec: {
        name: 'RONALD MCDONALD',
        subtitle: 'Pop Icon · Stripes',
        accentHex: '#E21E26',
        skinHex: 0xfcfcfc,
        outfitHex: 0xffd000,
        pantsHex: 0xffd000,
        hairHex: 0xd91e18,
        characterKind: 'ronald',
      },
      x: 0.9,
      z: 4.5,
      yaw: -0.35,
    },
    {
      spec: {
        name: 'UOMO CON OCCHIALI',
        subtitle: 'Visitatore in Coppia',
        accentHex: '#7EC6ED',
        skinHex: 0xeec8b2,
        outfitHex: 0x7ec6ed,
        pantsHex: 0x274d82,
        hairHex: 0x3e2723,
        glasses: 'brown_round',
        characterKind: 'man_beard_glasses',
      },
      x: -0.65,
      z: 16.4,
      yaw: 0.0,
      pairFollowerIdx: 11,
    },
    {
      spec: {
        name: 'DONNA CON EMOJI TRISTE',
        subtitle: 'Visitatrice in Coppia',
        accentHex: '#8E939B',
        skinHex: 0xf2cfbc,
        outfitHex: 0x8e939b,
        pantsHex: 0x3b669e,
        hairHex: 0xb84a14,
        glasses: 'gray_round',
        characterKind: 'woman_sad_emoji',
      },
      x: 0.12,
      z: 16.4,
      yaw: 0.0,
      pairLeaderIdx: 10,
    },
  ];

  // Pick valid real artwork spots for initial paused watchers so at least 2-3 visitors admire artworks immediately
  const artworkOnly = spots.filter(
    (s) => Boolean(s.isArtwork) && !hitsGalleryCollider(s.x, s.z, colliders, 0.36)
  );
  const initialWatcherIndices = new Map<number, number>([
    [0, 38],
    [1, 72],
    [3, 104],
  ]);

  const visitors: AnimatedVisitor[] = [];
  let artCursor = 0;
  specs.forEach((item, idx) => {
    const built = createVisitorMesh(item.spec);
    let spawnX = item.x;
    let spawnZ = item.z;
    let spawnYaw = item.yaw;
    let startPause = 0;
    let isAtArtwork = false;
    let targetIsArtwork = false;

    const fixedPause = initialWatcherIndices.get(idx);
    if (fixedPause !== undefined && artworkOnly.length > 0) {
      const targetSpot = artworkOnly[artCursor % artworkOnly.length];
      artCursor++;
      const staggered = computeStaggeredViewingSpot(
        targetSpot,
        visitors,
        idx,
        colliders,
        MUSEUM_VISITOR_MIN_SEPARATION
      );
      spawnX = staggered.x;
      spawnZ = staggered.z;
      spawnYaw = targetSpot.lookYaw;
      startPause = fixedPause;
      isAtArtwork = true;
      targetIsArtwork = true;
    }

    built.group.position.set(spawnX, 0, spawnZ);
    built.group.rotation.y = spawnYaw;
    scene.add(built.group);

    const visitor: AnimatedVisitor = {
      group: built.group,
      head: built.head,
      body: built.body,
      legL: built.legL,
      legR: built.legR,
      armL: built.armL,
      armR: built.armR,
      x: spawnX,
      z: spawnZ,
      waypoints: [],
      waypointIdx: 0,
      targetLookYaw: spawnYaw,
      targetRoomIdx: getRoomIdxFromZ(spawnZ),
      pauseTimer: startPause,
      isAtArtwork,
      targetIsArtwork,
      pendingPauseDuration: 45 + (idx % 4) * 18,
      speed: item.pairLeaderIdx !== undefined || item.pairFollowerIdx !== undefined ? 0.8 : 0.76 + (idx % 4) * 0.05,
      stridePhase: idx * 0.85,
      laneOffsetX: -0.9 + (idx % 5) * 0.45,
      hasPropArmR: Boolean(item.spec.cane || item.spec.staff),
      hasGuitar: Boolean(item.spec.guitar),
      phase: idx * 0.9,
      pairLeaderIdx: item.pairLeaderIdx,
      pairFollowerIdx: item.pairFollowerIdx,
    };
    visitors.push(visitor);
  });

  // Assign initial destinations for strolling visitors (and keep Couple synchronized from frame 0)
  for (let idx = 0; idx < visitors.length; idx++) {
    if (visitors[idx].pauseTimer <= 0 && visitors[idx].pairLeaderIdx === undefined) {
      assignNextVisitorTarget(visitors, idx, spots, colliders);
    }
  }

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
    v.x = v.group.position.x;
    v.z = v.group.position.z;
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
        if (v.pairLeaderIdx !== undefined) {
          // Couple follower defers next target choice to leader so they walk/stop together
          v.pauseTimer = 0.2;
        } else {
          resolveVisitorPauseExpiry(visitors, i, spots, colliders);
        }
      }
      continue;
    }

    const wp = v.waypoints[v.waypointIdx];
    if (!wp) {
      v.pauseTimer = v.pendingPauseDuration > 0 ? v.pendingPauseDuration : 30 + Math.random() * 90;
      v.isAtArtwork = v.targetIsArtwork;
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
        v.pauseTimer = v.pendingPauseDuration > 0 ? v.pendingPauseDuration : 30 + Math.random() * 90;
        v.isAtArtwork = v.targetIsArtwork;
      }
      continue;
    }

    dx /= dist;
    dz /= dist;

    // Gentle crowd separation with slight lateral slide (skip own couple partner)
    let sepX = 0;
    let sepZ = 0;
    const avoidRadius = 1.45;
    for (let j = 0; j < visitors.length; j++) {
      if (i === j || j === v.pairLeaderIdx || j === v.pairFollowerIdx) continue;
      const other = visitors[j].group.position;
      const ox = curX - other.x;
      const oz = curZ - other.z;
      const d = Math.hypot(ox, oz);
      if (d > 0.01 && d < avoidRadius) {
        const push = (avoidRadius - d) * 0.85;
        const nx = ox / d;
        const nz = oz / d;
        const slideSign = i < j ? 1 : -1;
        sepX += (nx - nz * 0.25 * slideSign) * push;
        sepZ += (nz + nx * 0.25 * slideSign) * push;
      }
    }

    const stepDist = Math.min(dist, v.speed * dt);
    const vx = dx + sepX * 0.45;
    const vz = dz + sepZ * 0.45;
    const vLen = Math.hypot(vx, vz) || 1;
    const moveX = (vx / vLen) * stepDist;
    const moveZ = (vz / vLen) * stepDist;

    const nextX = Math.max(-7.6, Math.min(7.6, curX + moveX));
    const nextZ = Math.min(19.6, curZ + moveZ);

    if (!hitsGalleryCollider(nextX, curZ, colliders, 0.36)) {
      v.group.position.x = nextX;
    }
    if (!hitsGalleryCollider(v.group.position.x, nextZ, colliders, 0.36)) {
      v.group.position.z = nextZ;
    }
    v.x = v.group.position.x;
    v.z = v.group.position.z;

    // If jammed against an unexpected collider, skip to next target cleanly
    if (
      Math.hypot(v.group.position.x - curX, v.group.position.z - curZ) < stepDist * 0.15 &&
      spots.length > 0 &&
      v.pairLeaderIdx === undefined
    ) {
      assignNextVisitorTarget(visitors, i, spots, colliders);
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

  // Final soft physical separation pass so no two visitors ever overlap while strolling or admiring
  applySoftVisitorSeparation(visitors, dt, colliders, MUSEUM_VISITOR_MIN_SEPARATION);
  for (let i = 0; i < visitors.length; i++) {
    const v = visitors[i];
    v.group.position.x = v.x;
    v.group.position.z = v.z;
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
