import * as THREE from 'three';
import { ThemeStyle } from '../types/config';
import { RISO_HEX, addInkEdges } from './materials';

export interface HelicopterRig {
  group: THREE.Group;
  mainRotor: THREE.Group;
  tailRotor: THREE.Mesh;
  cableLine: THREE.Mesh;
  applyTheme: (theme: ThemeStyle) => void;
  setGoldMode: (gold: boolean) => void;
}

export function buildMvccaHelicopter(): HelicopterRig {
  const group = new THREE.Group();
  group.visible = false;

  const risoVisual = new THREE.Group();
  const rallyVisual = new THREE.Group();

  // --- 1. RISO HELICOPTER (Editorial Inked Risograph Blocks) ---
  const risoBodyMat = new THREE.MeshStandardMaterial({ color: RISO_HEX.paper, roughness: 0.65 });
  const risoStripeMat = new THREE.MeshStandardMaterial({ color: RISO_HEX.pink, roughness: 0.42 });
  const risoTailMat = new THREE.MeshStandardMaterial({ color: RISO_HEX.blue, roughness: 0.45 });
  const inkMat = new THREE.MeshStandardMaterial({ color: RISO_HEX.ink, roughness: 0.6 });
  const risoGlassMat = new THREE.MeshStandardMaterial({ color: 0x203546, roughness: 0.2, metalness: 0.35 });

  const rBody = new THREE.Mesh(new THREE.BoxGeometry(2.1, 1.7, 3.6), risoBodyMat);
  rBody.position.y = 1.4;
  addInkEdges(rBody);
  risoVisual.add(rBody);

  const rStripe = new THREE.Mesh(new THREE.BoxGeometry(2.18, 0.42, 3.66), risoStripeMat);
  rStripe.position.y = 1.15;
  risoVisual.add(rStripe);

  const rNose = new THREE.Mesh(new THREE.BoxGeometry(1.85, 1.2, 1.1), risoGlassMat);
  rNose.position.set(0, 1.35, 2.1);
  addInkEdges(rNose);
  risoVisual.add(rNose);

  const rTail = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.55, 3.5), risoTailMat);
  rTail.position.set(0, 1.6, -3.4);
  addInkEdges(rTail);
  risoVisual.add(rTail);

  for (const sx of [-0.9, 0.9]) {
    const skid = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.14, 3.4), inkMat);
    skid.position.set(sx, 0.2, 0.2);
    risoVisual.add(skid);
    for (const sz of [1.0, -0.8]) {
      const strut = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.55, 0.12), inkMat);
      strut.position.set(sx, 0.48, sz);
      risoVisual.add(strut);
    }
  }
  group.add(risoVisual);

  // --- 2. RALLY HELICOPTER (Sleek Curved Art-of-Rally / Rescue Bird, ZERO Ink Edges!) ---
  const rallyCreamMat = new THREE.MeshStandardMaterial({ color: 0xf4efe3, roughness: 0.28, metalness: 0.18 });
  const rallyRedMat = new THREE.MeshStandardMaterial({ color: 0xd94238, roughness: 0.3, metalness: 0.15 });
  const rallyDarkMat = new THREE.MeshStandardMaterial({ color: 0x323741, roughness: 0.45, metalness: 0.38 });
  const rallyGlassMat = new THREE.MeshStandardMaterial({
    color: 0x1a3044,
    roughness: 0.06,
    metalness: 0.85,
    envMapIntensity: 1.4,
  });

  const podGeo = new THREE.SphereGeometry(1.4, 24, 18);
  podGeo.scale(0.86, 0.72, 1.55);
  const pod = new THREE.Mesh(podGeo, rallyCreamMat);
  pod.position.set(0, 1.42, 0.35);
  rallyVisual.add(pod);

  const cockpitGeo = new THREE.SphereGeometry(1.06, 20, 16, 0, Math.PI * 2, 0, Math.PI * 0.65);
  cockpitGeo.rotateX(Math.PI / 2);
  cockpitGeo.scale(0.95, 0.75, 1.15);
  const cockpit = new THREE.Mesh(cockpitGeo, rallyGlassMat);
  cockpit.position.set(0, 1.45, 1.35);
  rallyVisual.add(cockpit);

  const bellyBand = new THREE.Mesh(new THREE.CylinderGeometry(1.18, 1.12, 0.38, 22), rallyRedMat);
  bellyBand.scale.set(1.02, 1, 1.75);
  bellyBand.position.set(0, 1.15, 0.32);
  rallyVisual.add(bellyBand);

  const boom = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.38, 3.8, 14), rallyDarkMat);
  boom.rotation.x = Math.PI / 2;
  boom.position.set(0, 1.58, -3.2);
  rallyVisual.add(boom);

  const tailFin = new THREE.Mesh(new THREE.BoxGeometry(0.14, 1.25, 0.75), rallyRedMat);
  tailFin.position.set(0, 1.95, -4.95);
  tailFin.rotation.x = -0.25;
  rallyVisual.add(tailFin);

  for (const sx of [-0.92, 0.92]) {
    const skidCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(sx, 0.42, 1.95),
      new THREE.Vector3(sx, 0.2, 1.55),
      new THREE.Vector3(sx, 0.2, -1.45),
    ]);
    const skidTube = new THREE.Mesh(new THREE.TubeGeometry(skidCurve, 16, 0.075, 8, false), rallyDarkMat);
    rallyVisual.add(skidTube);
    for (const sz of [0.95, -0.75]) {
      const strut = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.65, 8), rallyDarkMat);
      strut.position.set(sx * 0.84, 0.52, sz);
      strut.rotation.z = sx > 0 ? 0.3 : -0.3;
      rallyVisual.add(strut);
    }
  }
  group.add(rallyVisual);

  // Shared Rotors & Rescue Cable
  const rotorHub = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.26, 0.4, 12), rallyDarkMat);
  rotorHub.position.set(0, 2.38, 0);
  group.add(rotorHub);

  const mainRotor = new THREE.Group();
  mainRotor.position.set(0, 2.54, 0);
  const blade1 = new THREE.Mesh(new THREE.BoxGeometry(7.8, 0.07, 0.34), inkMat);
  const blade2 = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.07, 7.8), inkMat);
  mainRotor.add(blade1, blade2);
  group.add(mainRotor);

  const tailRotor = new THREE.Mesh(new THREE.BoxGeometry(0.08, 1.65, 0.22), risoStripeMat);
  tailRotor.position.set(0.35, 1.75, -5.0);
  group.add(tailRotor);

  const cableLine = new THREE.Mesh(
    new THREE.CylinderGeometry(0.04, 0.04, 6.0, 6),
    inkMat
  );
  cableLine.position.set(0, -2.5, 0);
  group.add(cableLine);

  let isGoldMode = false;
  let currentTheme: ThemeStyle = 'riso';

  const syncMaterials = () => {
    const isRiso = currentTheme === 'riso';
    risoVisual.visible = isRiso;
    rallyVisual.visible = !isRiso;

    if (isGoldMode) {
      risoBodyMat.color.setHex(0xffd24c);
      risoBodyMat.metalness = 0.72;
      risoBodyMat.roughness = 0.24;
      risoStripeMat.color.setHex(0xfff1a8);
      risoTailMat.color.setHex(0xd49b1a);
      risoTailMat.metalness = 0.65;

      rallyCreamMat.color.setHex(0xffd24c);
      rallyCreamMat.metalness = 0.78;
      rallyCreamMat.roughness = 0.18;
      rallyRedMat.color.setHex(0xb8760b);
      rallyRedMat.metalness = 0.65;
      tailRotor.material = risoStripeMat;
    } else {
      risoBodyMat.color.setHex(RISO_HEX.paper);
      risoBodyMat.metalness = 0.0;
      risoBodyMat.roughness = 0.65;
      risoStripeMat.color.setHex(RISO_HEX.pink);
      risoTailMat.color.setHex(RISO_HEX.blue);
      risoTailMat.metalness = 0.0;

      rallyCreamMat.color.setHex(0xf4efe3);
      rallyCreamMat.metalness = 0.18;
      rallyCreamMat.roughness = 0.28;
      rallyRedMat.color.setHex(0xd94238);
      rallyRedMat.metalness = 0.15;
      tailRotor.material = isRiso ? risoStripeMat : rallyRedMat;
    }
  };

  const applyTheme = (theme: ThemeStyle) => {
    currentTheme = theme;
    syncMaterials();
  };

  const setGoldMode = (gold: boolean) => {
    isGoldMode = gold;
    syncMaterials();
  };

  return { group, mainRotor, tailRotor, cableLine, applyTheme, setGoldMode };
}
