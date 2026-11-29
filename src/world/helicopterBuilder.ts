import * as THREE from 'three';
import { ThemeStyle } from '../types/config';
import { RISO_HEX, addInkEdges } from './materials';

export interface HelicopterRig {
  group: THREE.Group;
  mainRotor: THREE.Group;
  tailRotor: THREE.Mesh;
  cableLine: THREE.Mesh;
  applyTheme: (theme: ThemeStyle) => void;
}

export function buildMvccaHelicopter(): HelicopterRig {
  const group = new THREE.Group();
  group.visible = false;

  const bodyMat = new THREE.MeshStandardMaterial({ color: RISO_HEX.paper, roughness: 0.55 });
  const stripeMat = new THREE.MeshStandardMaterial({ color: RISO_HEX.pink, roughness: 0.42 });
  const tailMat = new THREE.MeshStandardMaterial({ color: RISO_HEX.blue, roughness: 0.45 });
  const inkMat = new THREE.MeshStandardMaterial({ color: RISO_HEX.ink, roughness: 0.6 });
  const glassMat = new THREE.MeshStandardMaterial({ color: 0x203546, roughness: 0.18, metalness: 0.45 });

  // Fuselage
  const body = new THREE.Mesh(new THREE.BoxGeometry(2.1, 1.7, 3.6), bodyMat);
  body.position.y = 1.4;
  addInkEdges(body);
  group.add(body);

  // Off-register Risograph stripes / Rally rescue livery band
  const stripe = new THREE.Mesh(new THREE.BoxGeometry(2.18, 0.42, 3.66), stripeMat);
  stripe.position.y = 1.15;
  group.add(stripe);

  // Canopy nose
  const nose = new THREE.Mesh(new THREE.BoxGeometry(1.85, 1.2, 1.1), glassMat);
  nose.position.set(0, 1.35, 2.1);
  addInkEdges(nose);
  group.add(nose);

  // Tail boom
  const tail = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.55, 3.5), tailMat);
  tail.position.set(0, 1.6, -3.4);
  addInkEdges(tail);
  group.add(tail);

  // Skids
  for (const sx of [-0.9, 0.9]) {
    const skid = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.14, 3.4), inkMat);
    skid.position.set(sx, 0.2, 0.2);
    group.add(skid);
    const strutF = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.55, 0.12), inkMat);
    strutF.position.set(sx, 0.48, 1.0);
    group.add(strutF);
    const strutB = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.55, 0.12), inkMat);
    strutB.position.set(sx, 0.48, -0.8);
    group.add(strutB);
  }

  // Main Rotor
  const mainRotor = new THREE.Group();
  mainRotor.position.set(0, 2.48, 0);
  const blade1 = new THREE.Mesh(new THREE.BoxGeometry(7.6, 0.08, 0.38), inkMat);
  const blade2 = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.08, 7.6), inkMat);
  mainRotor.add(blade1, blade2);
  group.add(mainRotor);

  // Tail Rotor
  const tailRotor = new THREE.Mesh(new THREE.BoxGeometry(0.08, 1.6, 0.24), stripeMat);
  tailRotor.position.set(0.35, 1.75, -5.0);
  group.add(tailRotor);

  // Rescue Winch Cable
  const cableLine = new THREE.Mesh(
    new THREE.CylinderGeometry(0.04, 0.04, 6.0, 6),
    inkMat
  );
  cableLine.position.set(0, -2.5, 0);
  group.add(cableLine);

  const applyTheme = (theme: ThemeStyle) => {
    if (theme === 'riso') {
      bodyMat.color.setHex(RISO_HEX.paper);
      bodyMat.roughness = 0.65;
      bodyMat.metalness = 0.0;
      stripeMat.color.setHex(RISO_HEX.pink);
      tailMat.color.setHex(RISO_HEX.blue);
    } else {
      // Warm photographic Rally Rescue Helicopter (cream/white + rescue terracotta red + charcoal tail)
      bodyMat.color.setHex(0xf4efe3);
      bodyMat.roughness = 0.34;
      bodyMat.metalness = 0.15;
      stripeMat.color.setHex(0xd94238);
      tailMat.color.setHex(0x3a404a);
    }
  };

  return { group, mainRotor, tailRotor, cableLine, applyTheme };
}
