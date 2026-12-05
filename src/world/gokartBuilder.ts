import * as THREE from 'three';
import { ThemeStyle } from '../types/config';
import { RISO_HEX, addInkEdges } from './materials';
import { AiKartSpec } from './gokartAi';

export interface AiKartVisualRig {
  spec: AiKartSpec;
  root: THREE.Group;
  frontWheelLeftPivot: THREE.Group;
  frontWheelRightPivot: THREE.Group;
  wheelMeshes: THREE.Mesh[];
  applyTheme: (theme: ThemeStyle) => void;
}

const RISO_KART_PALETTE: Readonly<
  Record<string, { bodyHex: number; noseHex: number; helmetHex: number }>
> = {
  kart_red: { bodyHex: RISO_HEX.pink, noseHex: RISO_HEX.pink, helmetHex: RISO_HEX.paper },
  kart_grey: { bodyHex: RISO_HEX.paper, noseHex: RISO_HEX.teal, helmetHex: RISO_HEX.ink },
  kart_blue_yellow: { bodyHex: RISO_HEX.blue, noseHex: RISO_HEX.yellow, helmetHex: RISO_HEX.yellow },
  kart_orange: { bodyHex: RISO_HEX.yellow, noseHex: RISO_HEX.teal, helmetHex: RISO_HEX.blue },
};

export function getAiKartRisoColors(spec: AiKartSpec): {
  bodyHex: number;
  noseHex: number;
  helmetHex: number;
} {
  return (
    RISO_KART_PALETTE[spec.id] ?? {
      bodyHex: RISO_HEX.pink,
      noseHex: RISO_HEX.yellow,
      helmetHex: RISO_HEX.paper,
    }
  );
}

export function buildAiKartVisual(spec: AiKartSpec, isSoftwareGl: boolean): AiKartVisualRig {
  const root = new THREE.Group();

  const bodyMat = new THREE.MeshStandardMaterial({
    color: spec.bodyHex,
    roughness: 0.36,
    metalness: 0.14,
  });
  const noseMat = new THREE.MeshStandardMaterial({
    color: spec.noseHex,
    roughness: 0.32,
    metalness: 0.12,
  });
  const chassisMat = new THREE.MeshStandardMaterial({
    color: 0x20232a,
    roughness: 0.55,
    metalness: 0.35,
  });
  const tireMat = new THREE.MeshStandardMaterial({
    color: 0x18191c,
    roughness: 0.85,
  });
  const helmetMat = new THREE.MeshStandardMaterial({
    color: spec.helmetHex,
    roughness: 0.25,
    metalness: 0.18,
  });
  const visorMat = new THREE.MeshStandardMaterial({
    color: 0x111622,
    roughness: 0.12,
    metalness: 0.65,
  });

  // Floor tray & tubular bumper frame
  const floorTray = new THREE.Mesh(new THREE.BoxGeometry(1.12, 0.14, 2.24), chassisMat);
  floorTray.position.set(0, 0.22, 0);
  floorTray.castShadow = !isSoftwareGl;
  addInkEdges(floorTray);
  root.add(floorTray);

  // Front nose fairing (colored noseHex — distinct yellow nose on Blue Kart!)
  const frontNose = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.28, 0.72), noseMat);
  frontNose.position.set(0, 0.37, 0.88);
  frontNose.rotation.x = 0.14;
  frontNose.castShadow = !isSoftwareGl;
  addInkEdges(frontNose);
  root.add(frontNose);

  // Front bumper spoiler bar
  const frontBumper = new THREE.Mesh(new THREE.BoxGeometry(1.36, 0.12, 0.18), noseMat);
  frontBumper.position.set(0, 0.24, 1.18);
  addInkEdges(frontBumper);
  root.add(frontBumper);

  // Left & Right aerodynamic sidepods
  for (const sx of [-0.56, 0.56]) {
    const pod = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.24, 1.1), bodyMat);
    pod.position.set(sx, 0.32, 0.02);
    pod.castShadow = !isSoftwareGl;
    addInkEdges(pod);
    root.add(pod);
  }

  // Rear engine block + compact rear racing wing
  const rearEngine = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.34, 0.44), chassisMat);
  rearEngine.position.set(0, 0.42, -0.78);
  addInkEdges(rearEngine);
  root.add(rearEngine);

  const rearSpoiler = new THREE.Mesh(new THREE.BoxGeometry(1.26, 0.12, 0.32), bodyMat);
  rearSpoiler.position.set(0, 0.74, -1.0);
  addInkEdges(rearSpoiler);
  root.add(rearSpoiler);

  const spoilerPostL = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.34, 0.12), chassisMat);
  spoilerPostL.position.set(-0.36, 0.56, -0.96);
  addInkEdges(spoilerPostL);
  const spoilerPostR = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.34, 0.12), chassisMat);
  spoilerPostR.position.set(0.36, 0.56, -0.96);
  addInkEdges(spoilerPostR);
  root.add(spoilerPostL, spoilerPostR);

  // Racing seat & driver (torso + steering wheel + helmet + visor)
  const seatBack = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.44, 0.12), chassisMat);
  seatBack.position.set(0, 0.48, -0.34);
  seatBack.rotation.x = -0.22;
  addInkEdges(seatBack);
  root.add(seatBack);

  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.44, 0.28), bodyMat);
  torso.position.set(0, 0.56, -0.14);
  torso.rotation.x = 0.12;
  addInkEdges(torso);
  root.add(torso);

  const steeringWheel = new THREE.Mesh(new THREE.TorusGeometry(0.14, 0.026, 6, 12), chassisMat);
  steeringWheel.position.set(0, 0.62, 0.32);
  steeringWheel.rotation.x = -0.38;
  addInkEdges(steeringWheel, 28);
  root.add(steeringWheel);

  const helmet = new THREE.Mesh(new THREE.SphereGeometry(0.2, 12, 10), helmetMat);
  helmet.position.set(0, 0.92, -0.08);
  addInkEdges(helmet, 32);
  root.add(helmet);

  const visor = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.1, 0.14), visorMat);
  visor.position.set(0, 0.93, 0.08);
  addInkEdges(visor);
  root.add(visor);

  // 4 Wide Slick Go-Kart Tires (Front steerable pivots + Rear fixed)
  const wheelGeo = new THREE.CylinderGeometry(0.24, 0.24, 0.22, 14);
  wheelGeo.rotateZ(Math.PI / 2);

  const wheelMeshes: THREE.Mesh[] = [];

  const frontWheelLeftPivot = new THREE.Group();
  frontWheelLeftPivot.position.set(-0.68, 0.24, 0.78);
  const flWheel = new THREE.Mesh(wheelGeo, tireMat);
  addInkEdges(flWheel, 30);
  frontWheelLeftPivot.add(flWheel);
  root.add(frontWheelLeftPivot);
  wheelMeshes.push(flWheel);

  const frontWheelRightPivot = new THREE.Group();
  frontWheelRightPivot.position.set(0.68, 0.24, 0.78);
  const frWheel = new THREE.Mesh(wheelGeo, tireMat);
  addInkEdges(frWheel, 30);
  frontWheelRightPivot.add(frWheel);
  root.add(frontWheelRightPivot);
  wheelMeshes.push(frWheel);

  const rlWheel = new THREE.Mesh(wheelGeo, tireMat);
  rlWheel.position.set(-0.7, 0.24, -0.74);
  addInkEdges(rlWheel, 30);
  root.add(rlWheel);
  wheelMeshes.push(rlWheel);

  const rrWheel = new THREE.Mesh(wheelGeo, tireMat);
  rrWheel.position.set(0.7, 0.24, -0.74);
  addInkEdges(rrWheel, 30);
  root.add(rrWheel);
  wheelMeshes.push(rrWheel);

  root.scale.setScalar(1.78);

  const risoPalette = getAiKartRisoColors(spec);
  const applyTheme = (theme: ThemeStyle) => {
    const isRiso = theme === 'riso';
    bodyMat.color.setHex(isRiso ? risoPalette.bodyHex : spec.bodyHex);
    bodyMat.roughness = isRiso ? 0.72 : 0.36;
    bodyMat.metalness = isRiso ? 0.04 : 0.14;

    noseMat.color.setHex(isRiso ? risoPalette.noseHex : spec.noseHex);
    noseMat.roughness = isRiso ? 0.7 : 0.32;
    noseMat.metalness = isRiso ? 0.04 : 0.12;

    helmetMat.color.setHex(isRiso ? risoPalette.helmetHex : spec.helmetHex);
    helmetMat.roughness = isRiso ? 0.68 : 0.25;
    helmetMat.metalness = isRiso ? 0.04 : 0.18;

    chassisMat.color.setHex(isRiso ? RISO_HEX.ink : 0x20232a);
    chassisMat.roughness = isRiso ? 0.76 : 0.55;
    chassisMat.metalness = isRiso ? 0.04 : 0.35;

    tireMat.color.setHex(isRiso ? RISO_HEX.ink : 0x18191c);
    visorMat.color.setHex(isRiso ? RISO_HEX.ink : 0x111622);
    visorMat.roughness = isRiso ? 0.38 : 0.12;
    visorMat.metalness = isRiso ? 0.15 : 0.65;
  };

  return {
    spec,
    root,
    frontWheelLeftPivot,
    frontWheelRightPivot,
    wheelMeshes,
    applyTheme,
  };
}
