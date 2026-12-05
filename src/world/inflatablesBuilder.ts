import * as THREE from 'three';
import * as CANNON from 'cannon-es';
import { ThemeStyle } from '../types/config';
import { LandingObstacle } from './landingSafety';
import { RISO_HEX, addInkEdges, setInkEdgesVisible } from './materials';
import { ROUNDABOUTS, groundHeightAt } from './terrainMath';

export interface InflatablesBuildResult {
  group: THREE.Group;
  staticColliders: CANNON.Body[];
  obstacleDiscs: LandingObstacle[];
  update: (dt: number, elapsed: number, windDirDeg: number, windSpeedKmh: number) => void;
  applyTheme: (theme: ThemeStyle) => void;
}

interface AnimatedInflatable {
  kind: 'cow_clown' | 'tube_man' | 'chameleon' | 'eiffel_upside_down' | 'liberty_tilted';
  root: THREE.Group;
  swayPivot: THREE.Group;
  phase: number;
  parts: THREE.Object3D[];
}

interface ThemedVinylEntry {
  mat: THREE.MeshStandardMaterial;
  risoHex: number;
  rallyHex: number;
  risoEmissiveIntensity?: number;
  rallyEmissiveIntensity?: number;
}

function makeThemedVinylMat(
  registry: ThemedVinylEntry[],
  risoHex: number,
  rallyHex: number,
  emissiveHex = 0x000000,
  rallyEmissiveIntensity = 0,
  risoEmissiveIntensity = 0
): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({
    color: rallyHex,
    emissive: emissiveHex,
    emissiveIntensity: rallyEmissiveIntensity,
    roughness: 0.28,
    metalness: 0.05,
  });
  registry.push({
    mat,
    risoHex,
    rallyHex,
    risoEmissiveIntensity,
    rallyEmissiveIntensity,
  });
  return mat;
}

function buildCowClown(
  isSoftwareGl: boolean,
  registry: ThemedVinylEntry[]
): { swayPivot: THREE.Group; parts: THREE.Object3D[] } {
  const swayPivot = new THREE.Group();
  const whiteMat = makeThemedVinylMat(registry, RISO_HEX.paper, 0xfaf7f0);
  const spotMat = makeThemedVinylMat(registry, RISO_HEX.ink, 0x23252c);
  const pinkMat = makeThemedVinylMat(registry, RISO_HEX.pink, RISO_HEX.pink);
  const yellowMat = makeThemedVinylMat(registry, RISO_HEX.yellow, RISO_HEX.yellow);
  const blueMat = makeThemedVinylMat(registry, RISO_HEX.blue, RISO_HEX.blue);
  const redMat = makeThemedVinylMat(registry, RISO_HEX.pink, 0xe1392d, 0xe1392d, 0.14, 0.0);

  // Chubby cow torso
  const body = new THREE.Mesh(new THREE.CapsuleGeometry(1.15, 1.5, 8, 16), whiteMat);
  body.rotation.z = Math.PI / 2;
  body.position.set(0, 1.75, 0);
  body.castShadow = !isSoftwareGl;
  addInkEdges(body, 32);
  swayPivot.add(body);

  // Cow spots
  for (const [sx, sy, sz, r] of [
    [-0.45, 2.15, 0.92, 0.44],
    [0.55, 1.85, -0.92, 0.48],
    [0.15, 2.55, -0.25, 0.36],
  ]) {
    const spot = new THREE.Mesh(new THREE.SphereGeometry(r, 10, 10), spotMat);
    spot.scale.set(1, 0.72, 0.72);
    spot.position.set(sx, sy, sz);
    swayPivot.add(spot);
  }

  // 4 Stumpy inflated legs
  const legGeo = new THREE.CylinderGeometry(0.32, 0.36, 1.2, 12);
  for (const [lx, lz] of [
    [-0.78, -0.58],
    [0.78, -0.58],
    [-0.78, 0.58],
    [0.78, 0.58],
  ]) {
    const leg = new THREE.Mesh(legGeo, whiteMat);
    leg.position.set(lx, 0.65, lz);
    addInkEdges(leg, 32);
    swayPivot.add(leg);
  }

  // Head & Clown Hat group (animated bounce!)
  const headPivot = new THREE.Group();
  headPivot.position.set(1.25, 2.65, 0);

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.88, 14, 12), whiteMat);
  head.scale.set(1.12, 0.96, 0.94);
  addInkEdges(head, 32);
  headPivot.add(head);

  const snout = new THREE.Mesh(new THREE.BoxGeometry(0.88, 0.58, 1.04), pinkMat);
  snout.position.set(0.75, -0.24, 0);
  addInkEdges(snout, 28);
  headPivot.add(snout);

  // Big bright clown nose!
  const clownNose = new THREE.Mesh(new THREE.SphereGeometry(0.34, 12, 12), redMat);
  clownNose.position.set(1.22, -0.1, 0);
  addInkEdges(clownNose, 32);
  headPivot.add(clownNose);

  // Expressive eyes
  for (const ez of [-0.36, 0.36]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.16, 10, 10), spotMat);
    eye.position.set(0.72, 0.25, ez);
    headPivot.add(eye);
  }

  // Ruffled collar
  const collar = new THREE.Mesh(new THREE.TorusGeometry(0.78, 0.2, 8, 18), yellowMat);
  collar.rotation.y = Math.PI / 2;
  collar.position.set(-0.3, -0.45, 0);
  addInkEdges(collar, 32);
  headPivot.add(collar);

  // Tall polka-dot Clown Cone Hat + giant yellow pom-pom
  const hat = new THREE.Mesh(new THREE.ConeGeometry(0.68, 1.75, 16), blueMat);
  hat.position.set(-0.05, 1.48, 0);
  hat.rotation.z = 0.14;
  addInkEdges(hat, 32);
  headPivot.add(hat);

  const hatBrim = new THREE.Mesh(new THREE.TorusGeometry(0.68, 0.16, 8, 18), pinkMat);
  hatBrim.rotation.x = Math.PI / 2;
  hatBrim.position.set(-0.08, 0.72, 0);
  addInkEdges(hatBrim, 32);
  headPivot.add(hatBrim);

  const pom = new THREE.Mesh(new THREE.SphereGeometry(0.3, 12, 12), yellowMat);
  pom.position.set(-0.2, 2.38, 0);
  addInkEdges(pom, 32);
  headPivot.add(pom);

  // Floppy ears
  const earL = new THREE.Mesh(new THREE.CapsuleGeometry(0.18, 0.45, 6, 8), pinkMat);
  earL.position.set(-0.05, 0.3, 0.92);
  earL.rotation.x = 0.85;
  addInkEdges(earL, 32);
  const earR = new THREE.Mesh(new THREE.CapsuleGeometry(0.18, 0.45, 6, 8), pinkMat);
  earR.position.set(-0.05, 0.3, -0.92);
  earR.rotation.x = -0.85;
  addInkEdges(earR, 32);
  headPivot.add(earL, earR);

  swayPivot.add(headPivot);

  return { swayPivot, parts: [headPivot, earL, earR] };
}

function buildTubeMan(
  isSoftwareGl: boolean,
  registry: ThemedVinylEntry[]
): { swayPivot: THREE.Group; parts: THREE.Object3D[] } {
  const swayPivot = new THREE.Group();
  const pinkMat = makeThemedVinylMat(registry, RISO_HEX.pink, RISO_HEX.pink, RISO_HEX.pink, 0.08, 0.0);
  const yellowMat = makeThemedVinylMat(registry, RISO_HEX.yellow, RISO_HEX.yellow);
  const blueMat = makeThemedVinylMat(registry, RISO_HEX.blue, RISO_HEX.blue);
  const whiteMat = makeThemedVinylMat(registry, RISO_HEX.paper, 0xfaf7f0);
  const redMat = makeThemedVinylMat(registry, RISO_HEX.pink, 0xe1392d);

  // Blower cylinder base
  const blower = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 1.05, 0.7, 16), blueMat);
  blower.position.y = 0.35;
  addInkEdges(blower, 30);
  swayPivot.add(blower);

  // Segmented articulated torso so wind makes an unmistakable Wavy Tube Man!
  const seg1 = new THREE.Group();
  seg1.position.y = 0.65;
  const m1 = new THREE.Mesh(new THREE.CylinderGeometry(0.68, 0.74, 1.65, 14), pinkMat);
  m1.position.y = 0.82;
  m1.castShadow = !isSoftwareGl;
  addInkEdges(m1, 32);
  seg1.add(m1);
  swayPivot.add(seg1);

  const seg2 = new THREE.Group();
  seg2.position.y = 1.6;
  const m2 = new THREE.Mesh(new THREE.CylinderGeometry(0.64, 0.68, 1.65, 14), yellowMat);
  m2.position.y = 0.82;
  addInkEdges(m2, 32);
  seg2.add(m2);
  seg1.add(seg2);

  const seg3 = new THREE.Group();
  seg3.position.y = 1.6;
  const m3 = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 0.64, 1.45, 14), blueMat);
  m3.position.y = 0.72;
  addInkEdges(m3, 32);
  seg3.add(m3);
  seg2.add(seg3);

  // Flailing arms attached to upper chest
  const armL = new THREE.Group();
  armL.position.set(-0.62, 1.2, 0);
  const armLMesh = new THREE.Mesh(new THREE.CapsuleGeometry(0.24, 1.9, 6, 10), pinkMat);
  armLMesh.position.set(-0.85, 0.55, 0);
  armLMesh.rotation.z = 0.95;
  addInkEdges(armLMesh, 32);
  armL.add(armLMesh);
  seg3.add(armL);

  const armR = new THREE.Group();
  armR.position.set(0.62, 1.2, 0);
  const armRMesh = new THREE.Mesh(new THREE.CapsuleGeometry(0.24, 1.9, 6, 10), yellowMat);
  armRMesh.position.set(0.85, 0.55, 0);
  armRMesh.rotation.z = -0.95;
  addInkEdges(armRMesh, 32);
  armR.add(armRMesh);
  seg3.add(armR);

  // Goofy clown head + ruffled collar + hair tufts
  const headGrp = new THREE.Group();
  headGrp.position.y = 1.48;
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.76, 14, 12), whiteMat);
  head.position.y = 0.58;
  addInkEdges(head, 32);
  headGrp.add(head);

  const nose = new THREE.Mesh(new THREE.SphereGeometry(0.24, 10, 10), redMat);
  nose.position.set(0, 0.58, 0.76);
  addInkEdges(nose, 32);
  headGrp.add(nose);

  for (const sx of [-0.58, 0.58]) {
    const tuft = new THREE.Mesh(new THREE.SphereGeometry(0.32, 10, 10), redMat);
    tuft.position.set(sx, 0.85, 0);
    addInkEdges(tuft, 32);
    headGrp.add(tuft);
  }
  const hatCone = new THREE.Mesh(new THREE.ConeGeometry(0.42, 0.95, 12), pinkMat);
  hatCone.position.set(0, 1.52, 0);
  addInkEdges(hatCone, 32);
  headGrp.add(hatCone);

  seg3.add(headGrp);

  return { swayPivot, parts: [seg1, seg2, seg3, armL, armR, headGrp] };
}

function buildGiantChameleon(
  isSoftwareGl: boolean,
  registry: ThemedVinylEntry[]
): { swayPivot: THREE.Group; parts: THREE.Object3D[] } {
  const swayPivot = new THREE.Group();
  const limeMat = makeThemedVinylMat(registry, RISO_HEX.teal, 0x4db870);
  const tealMat = makeThemedVinylMat(registry, RISO_HEX.blue, 0x0096a8);
  const yellowMat = makeThemedVinylMat(registry, RISO_HEX.yellow, RISO_HEX.yellow);
  const eyeWhiteMat = makeThemedVinylMat(registry, RISO_HEX.paper, 0xfaf7f0);
  const pupilMat = makeThemedVinylMat(registry, RISO_HEX.ink, 0x181818);

  // Arched body
  const torso = new THREE.Mesh(new THREE.SphereGeometry(1.55, 16, 14), limeMat);
  torso.scale.set(1.55, 0.95, 0.85);
  torso.position.set(-0.2, 1.65, 0);
  torso.castShadow = !isSoftwareGl;
  addInkEdges(torso, 32);
  swayPivot.add(torso);

  // Dorsal spine ridges
  for (let i = 0; i < 7; i++) {
    const spike = new THREE.Mesh(new THREE.ConeGeometry(0.28, 0.65, 8), yellowMat);
    const px = -1.6 + i * 0.55;
    const py = 2.85 + Math.sin((i / 6) * Math.PI) * 0.42;
    spike.position.set(px, py, 0);
    addInkEdges(spike, 28);
    swayPivot.add(spike);
  }

  // Head + casque crest + snout
  const head = new THREE.Mesh(new THREE.ConeGeometry(1.08, 1.9, 12), tealMat);
  head.rotation.z = -Math.PI / 2;
  head.position.set(2.0, 2.05, 0);
  addInkEdges(head, 30);
  swayPivot.add(head);

  const crest = new THREE.Mesh(new THREE.ConeGeometry(0.65, 1.2, 8), limeMat);
  crest.position.set(1.35, 3.05, 0);
  crest.rotation.z = 0.35;
  addInkEdges(crest, 30);
  swayPivot.add(crest);

  // Two bulging independent swiveling eyes
  const eyeL = new THREE.Group();
  eyeL.position.set(1.85, 2.45, 0.72);
  const coneL = new THREE.Mesh(new THREE.SphereGeometry(0.45, 12, 12), eyeWhiteMat);
  const pupL = new THREE.Mesh(new THREE.SphereGeometry(0.18, 8, 8), pupilMat);
  pupL.position.set(0.22, 0, 0.36);
  eyeL.add(coneL, pupL);
  swayPivot.add(eyeL);

  const eyeR = new THREE.Group();
  eyeR.position.set(1.85, 2.45, -0.72);
  const coneR = new THREE.Mesh(new THREE.SphereGeometry(0.45, 12, 12), eyeWhiteMat);
  const pupR = new THREE.Mesh(new THREE.SphereGeometry(0.18, 8, 8), pupilMat);
  pupR.position.set(0.22, 0, -0.36);
  eyeR.add(coneR, pupR);
  swayPivot.add(eyeR);

  // Spiraled curly tail
  const tailPivot = new THREE.Group();
  tailPivot.position.set(-2.3, 1.65, 0);
  const spiralOuter = new THREE.Mesh(new THREE.TorusGeometry(0.95, 0.32, 10, 22, Math.PI * 1.55), tealMat);
  spiralOuter.position.set(-0.75, 0.45, 0);
  spiralOuter.rotation.z = 0.4;
  addInkEdges(spiralOuter, 32);
  const spiralInner = new THREE.Mesh(new THREE.TorusGeometry(0.45, 0.22, 10, 18, Math.PI * 1.65), yellowMat);
  spiralInner.position.set(-0.78, 0.55, 0);
  spiralInner.rotation.z = 1.1;
  addInkEdges(spiralInner, 32);
  tailPivot.add(spiralOuter, spiralInner);
  swayPivot.add(tailPivot);

  // 4 gripping chameleon legs
  for (const [lx, lz] of [
    [-1.2, 0.95],
    [1.0, 0.92],
    [-1.2, -0.95],
    [1.0, -0.92],
  ]) {
    const leg = new THREE.Mesh(new THREE.CapsuleGeometry(0.26, 0.85, 6, 8), tealMat);
    leg.position.set(lx, 0.72, lz);
    leg.rotation.x = lz > 0 ? -0.35 : 0.35;
    addInkEdges(leg, 30);
    swayPivot.add(leg);
  }

  return { swayPivot, parts: [eyeL, eyeR, tailPivot] };
}

function buildUpsideDownEiffel(
  isSoftwareGl: boolean,
  registry: ThemedVinylEntry[]
): { swayPivot: THREE.Group; parts: THREE.Object3D[] } {
  const swayPivot = new THREE.Group();
  const brassMat = makeThemedVinylMat(registry, RISO_HEX.yellow, 0xd99b38);
  const pinkMat = makeThemedVinylMat(registry, RISO_HEX.pink, RISO_HEX.pink);

  // Cushion ring where inverted spire plants into roundabout island
  const cushion = new THREE.Mesh(new THREE.CylinderGeometry(1.15, 1.35, 0.55, 18), pinkMat);
  cushion.position.y = 0.28;
  addInkEdges(cushion, 30);
  swayPivot.add(cushion);

  // Inverted tower body: tip at bottom (y=0.45), wide four-legged base up at y=6.2!
  const spireShaft = new THREE.Mesh(new THREE.CylinderGeometry(0.48, 0.16, 2.7, 12), brassMat);
  spireShaft.position.y = 1.8;
  spireShaft.castShadow = !isSoftwareGl;
  addInkEdges(spireShaft, 28);
  swayPivot.add(spireShaft);

  // Inverted 2nd deck balcony
  const midDeck = new THREE.Mesh(new THREE.BoxGeometry(1.45, 0.32, 1.45), brassMat);
  midDeck.position.y = 3.15;
  addInkEdges(midDeck, 24);
  swayPivot.add(midDeck);

  // Mid lattice flare (inverted widening upward)
  const midBody = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 0.55, 1.65, 4), brassMat);
  midBody.rotation.y = Math.PI / 4;
  midBody.position.y = 4.05;
  addInkEdges(midBody, 24);
  swayPivot.add(midBody);

  // Upper sky-pointing 1st observation deck + 4 splayed Eiffel legs aiming upward
  const wideDeck = new THREE.Mesh(new THREE.BoxGeometry(2.85, 0.38, 2.85), pinkMat);
  wideDeck.position.y = 4.95;
  addInkEdges(wideDeck, 24);
  swayPivot.add(wideDeck);

  for (const [sx, sz] of [
    [-1, -1],
    [1, -1],
    [-1, 1],
    [1, 1],
  ]) {
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.24, 1.75, 8), brassMat);
    leg.position.set(sx * 1.25, 5.82, sz * 1.25);
    leg.rotation.z = -sx * 0.32;
    leg.rotation.x = sz * 0.32;
    addInkEdges(leg, 26);
    swayPivot.add(leg);

    const pad = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.22, 0.68), pinkMat);
    pad.position.set(sx * 1.55, 6.62, sz * 1.55);
    addInkEdges(pad, 24);
    swayPivot.add(pad);
  }

  return { swayPivot, parts: [] };
}

function buildLibertyTilted(
  isSoftwareGl: boolean,
  registry: ThemedVinylEntry[]
): { swayPivot: THREE.Group; parts: THREE.Object3D[] } {
  const swayPivot = new THREE.Group();
  const patinaMat = makeThemedVinylMat(registry, RISO_HEX.teal, 0x58b89a);
  const sandMat = makeThemedVinylMat(registry, RISO_HEX.paper, 0xe2c994);
  const goldMat = makeThemedVinylMat(registry, RISO_HEX.yellow, 0xffb511, 0xffb511, 0.55, 0.0);

  // Sandy beach mound at base ("Planet of the Apes" coastline finale!)
  const sandMound = new THREE.Mesh(new THREE.CylinderGeometry(1.85, 2.45, 0.72, 16), sandMat);
  sandMound.position.y = 0.36;
  addInkEdges(sandMound, 32);
  swayPivot.add(sandMound);

  // Tilted statue torso & upper body emerging ~26 degrees from sand
  const statueTilt = new THREE.Group();
  statueTilt.position.set(0, 0.35, 0);
  statueTilt.rotation.z = -0.44;
  statueTilt.rotation.x = 0.12;

  const robe = new THREE.Mesh(new THREE.CylinderGeometry(0.85, 1.38, 3.85, 14), patinaMat);
  robe.position.y = 1.95;
  robe.castShadow = !isSoftwareGl;
  addInkEdges(robe, 30);
  statueTilt.add(robe);

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.72, 14, 12), patinaMat);
  head.position.set(0, 4.28, 0);
  addInkEdges(head, 32);
  statueTilt.add(head);

  // 7-ray iconic spiky crown
  const crownBand = new THREE.Mesh(new THREE.TorusGeometry(0.68, 0.11, 8, 16), patinaMat);
  crownBand.rotation.x = Math.PI / 2;
  crownBand.position.set(0, 4.68, 0);
  addInkEdges(crownBand, 32);
  statueTilt.add(crownBand);

  for (let i = 0; i < 7; i++) {
    const a = -Math.PI * 0.44 + (i / 6) * Math.PI * 0.88;
    const spike = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.92, 6), patinaMat);
    spike.position.set(Math.sin(a) * 0.72, 4.88, Math.cos(a) * 0.72);
    spike.rotation.x = Math.cos(a) * 0.95;
    spike.rotation.z = -Math.sin(a) * 0.95;
    addInkEdges(spike, 28);
    statueTilt.add(spike);
  }

  // Tablet arm (left)
  const tablet = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.85, 0.18), patinaMat);
  tablet.position.set(-0.98, 3.15, 0.42);
  tablet.rotation.z = 0.25;
  addInkEdges(tablet, 24);
  statueTilt.add(tablet);

  // Raised Torch arm + glowing flame
  const torchArm = new THREE.Group();
  torchArm.position.set(0.82, 3.55, 0.1);
  const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.24, 2.05, 10), patinaMat);
  arm.position.set(0.28, 0.95, 0);
  arm.rotation.z = -0.22;
  addInkEdges(arm, 28);
  torchArm.add(arm);

  const torchCup = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.16, 0.42, 10), goldMat);
  torchCup.position.set(0.5, 2.05, 0);
  addInkEdges(torchCup, 28);
  const flame = new THREE.Mesh(new THREE.ConeGeometry(0.32, 0.75, 10), goldMat);
  flame.position.set(0.5, 2.52, 0);
  addInkEdges(flame, 28);
  torchArm.add(torchCup, flame);

  statueTilt.add(torchArm);
  swayPivot.add(statueTilt);

  return { swayPivot, parts: [statueTilt, torchArm] };
}

export function buildRoundaboutInflatables(isSoftwareGl: boolean): InflatablesBuildResult {
  const group = new THREE.Group();
  const staticColliders: CANNON.Body[] = [];

  // Every roundabout center island acts as a landing exclusion disc
  const obstacleDiscs: LandingObstacle[] = ROUNDABOUTS.map((rb, idx) => ({
    id: `roundabout_center_${idx}`,
    x: rb.x,
    z: rb.z,
    radius: rb.radius * 0.44 + 0.8,
  }));

  const placements: {
    x: number;
    z: number;
    yaw: number;
    kind: AnimatedInflatable['kind'];
    scale: number;
  }[] = [
    { x: 0, z: 142, yaw: -Math.PI / 2, kind: 'cow_clown', scale: 1.05 }, // South Coastal Gateway
    { x: 60, z: -46, yaw: 0.4, kind: 'tube_man', scale: 1.0 }, // East Tunnel & Pond Blvd 3-Way Junction
    { x: 138, z: 32, yaw: -2.1, kind: 'chameleon', scale: 0.96 }, // East Luna Park & Bridge Junction
    { x: 0, z: 10, yaw: 0.25, kind: 'eiffel_upside_down', scale: 1.0 }, // South Tunnel Plaza
    { x: -146, z: 16, yaw: 0.95, kind: 'liberty_tilted', scale: 0.98 }, // West Coastal Junction
  ];

  const animated: AnimatedInflatable[] = [];
  const themedMaterials: ThemedVinylEntry[] = [];

  placements.forEach((pl, idx) => {
    const rb = ROUNDABOUTS.find((r) => Math.hypot(r.x - pl.x, r.z - pl.z) < 2.0);
    const baseR = rb ? rb.radius * 0.36 : 3.2;
    const groundY = groundHeightAt(pl.x, pl.z) + 0.52;

    const root = new THREE.Group();
    root.position.set(pl.x, groundY, pl.z);
    root.rotation.y = pl.yaw;
    root.scale.setScalar(pl.scale);

    let built: { swayPivot: THREE.Group; parts: THREE.Object3D[] };
    switch (pl.kind) {
      case 'cow_clown':
        built = buildCowClown(isSoftwareGl, themedMaterials);
        break;
      case 'tube_man':
        built = buildTubeMan(isSoftwareGl, themedMaterials);
        break;
      case 'chameleon':
        built = buildGiantChameleon(isSoftwareGl, themedMaterials);
        break;
      case 'eiffel_upside_down':
        built = buildUpsideDownEiffel(isSoftwareGl, themedMaterials);
        break;
      case 'liberty_tilted':
        built = buildLibertyTilted(isSoftwareGl, themedMaterials);
        break;
    }

    root.add(built.swayPivot);
    group.add(root);

    animated.push({
      kind: pl.kind,
      root,
      swayPivot: built.swayPivot,
      phase: idx * 1.45,
      parts: built.parts,
    });

    // Solid roundabout plinth collider so vehicles bounce off instead of clipping inside
    const plinthBody = new CANNON.Body({ mass: 0, type: CANNON.Body.STATIC });
    plinthBody.addShape(new CANNON.Cylinder(baseR, baseR * 1.06, 2.8, 12));
    plinthBody.position.set(pl.x, groundY + 1.2, pl.z);
    staticColliders.push(plinthBody);
  });

  const update = (
    _dt: number,
    elapsed: number,
    windDirDeg: number,
    windSpeedKmh: number
  ) => {
    const speedFactor = THREE.MathUtils.clamp(windSpeedKmh / 18, 0.38, 2.25);
    const windRad = THREE.MathUtils.degToRad(windDirDeg);
    const wx = -Math.sin(windRad);
    const wz = -Math.cos(windRad);

    for (const item of animated) {
      const gust = Math.sin(elapsed * (1.8 + speedFactor * 0.9) + item.phase);
      const secondary = Math.cos(elapsed * (2.6 + speedFactor * 1.1) + item.phase * 1.7);

      // Rotate wind direction into inflatable local space
      const cosY = Math.cos(-item.root.rotation.y);
      const sinY = Math.sin(-item.root.rotation.y);
      const lx = wx * cosY - wz * sinY;
      const lz = wx * sinY + wz * cosY;

      if (item.kind === 'tube_man') {
        const [seg1, seg2, seg3, armL, armR, headGrp] = item.parts;
        const amp = 0.14 * speedFactor;
        item.swayPivot.rotation.z = -lx * amp * 0.45 + gust * amp * 0.4;
        item.swayPivot.rotation.x = lz * amp * 0.45;
        if (seg1) seg1.rotation.z = Math.sin(elapsed * 4.2 * speedFactor) * 0.22;
        if (seg2) seg2.rotation.z = Math.sin(elapsed * 4.2 * speedFactor - 0.9) * 0.34;
        if (seg3) seg3.rotation.x = Math.cos(elapsed * 3.8 * speedFactor) * 0.26;
        if (armL) armL.rotation.z = Math.sin(elapsed * 7.8 * speedFactor) * 0.72;
        if (armR) armR.rotation.z = -Math.cos(elapsed * 8.4 * speedFactor) * 0.72;
        if (headGrp) headGrp.rotation.y = Math.sin(elapsed * 3.2) * 0.35;
      } else if (item.kind === 'cow_clown') {
        const [headPivot, earL, earR] = item.parts;
        const lean = 0.055 * speedFactor;
        item.swayPivot.rotation.z = -lx * lean + gust * 0.03 * speedFactor;
        item.swayPivot.rotation.x = lz * lean + secondary * 0.025 * speedFactor;
        if (headPivot) {
          headPivot.rotation.z = Math.sin(elapsed * 2.4 + item.phase) * 0.12;
          headPivot.rotation.y = Math.cos(elapsed * 1.6) * 0.18;
        }
        if (earL) earL.rotation.z = Math.sin(elapsed * 4.5) * 0.18;
        if (earR) earR.rotation.z = -Math.sin(elapsed * 4.5) * 0.18;
      } else if (item.kind === 'chameleon') {
        const [eyeL, eyeR, tailPivot] = item.parts;
        const lean = 0.04 * speedFactor;
        item.swayPivot.rotation.z = -lx * lean + gust * 0.02 * speedFactor;
        item.swayPivot.rotation.x = lz * lean;
        if (eyeL) {
          eyeL.rotation.y = Math.sin(elapsed * 1.9) * 0.65;
          eyeL.rotation.z = Math.cos(elapsed * 2.5) * 0.35;
        }
        if (eyeR) {
          eyeR.rotation.y = Math.cos(elapsed * 2.3 + 1.2) * 0.65;
          eyeR.rotation.z = Math.sin(elapsed * 1.7 + 0.8) * 0.35;
        }
        if (tailPivot) {
          tailPivot.rotation.z = Math.sin(elapsed * 2.2) * 0.16 * speedFactor;
        }
      } else if (item.kind === 'eiffel_upside_down') {
        const lean = 0.05 * speedFactor;
        item.swayPivot.rotation.z = -lx * lean + gust * 0.04 * speedFactor;
        item.swayPivot.rotation.x = lz * lean + secondary * 0.03 * speedFactor;
      } else if (item.kind === 'liberty_tilted') {
        const [statueTilt, torchArm] = item.parts;
        const lean = 0.045 * speedFactor;
        item.swayPivot.rotation.z = -lx * lean + gust * 0.03 * speedFactor;
        item.swayPivot.rotation.x = lz * lean;
        if (statueTilt) {
          statueTilt.rotation.y = Math.sin(elapsed * 1.4) * 0.04;
        }
        if (torchArm) {
          torchArm.rotation.z = Math.sin(elapsed * 2.6) * 0.08 * speedFactor;
        }
      }
    }
  };

  const applyTheme = (theme: ThemeStyle) => {
    const isRiso = theme === 'riso';
    for (const entry of themedMaterials) {
      entry.mat.color.setHex(isRiso ? entry.risoHex : entry.rallyHex);
      entry.mat.roughness = isRiso ? 0.72 : 0.28;
      entry.mat.metalness = isRiso ? 0.02 : 0.05;
      entry.mat.emissiveIntensity = isRiso
        ? (entry.risoEmissiveIntensity ?? 0)
        : (entry.rallyEmissiveIntensity ?? 0);
    }
    setInkEdgesVisible(group, isRiso);
  };

  return {
    group,
    staticColliders,
    obstacleDiscs,
    update,
    applyTheme,
  };
}
