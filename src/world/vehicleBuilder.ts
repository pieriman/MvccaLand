import * as THREE from 'three';
import { HatId, VehicleId } from '../types/config';
import { RISO_HEX, addInkEdges } from './materials';

export interface VehicleVisualRig {
  root: THREE.Group;
  wheelMeshes: THREE.Group[];
  headlightMats: THREE.MeshStandardMaterial[];
  brakelightMat: THREE.MeshStandardMaterial;
  headlightSpotLeft: THREE.SpotLight;
  headlightSpotRight: THREE.SpotLight;
}

export function buildVehicleVisual(
  vehicleId: VehicleId,
  colorHex: string,
  hatId: HatId
): VehicleVisualRig {
  const root = new THREE.Group();
  const bodyColor = new THREE.Color(colorHex);
  const paintMat = new THREE.MeshStandardMaterial({
    color: bodyColor,
    roughness: 0.35,
    metalness: 0.15,
  });
  const paperMat = new THREE.MeshStandardMaterial({
    color: RISO_HEX.paper,
    roughness: 0.72,
    metalness: 0.05,
  });
  const darkMat = new THREE.MeshStandardMaterial({
    color: 0x222630,
    roughness: 0.6,
    metalness: 0.25,
  });
  const glassMat = new THREE.MeshStandardMaterial({
    color: 0x203242,
    roughness: 0.15,
    metalness: 0.5,
  });

  const headlightMats: THREE.MeshStandardMaterial[] = [];
  const brakelightMat = new THREE.MeshStandardMaterial({
    color: 0xcc2222,
    emissive: 0xff1111,
    emissiveIntensity: 0.15,
    roughness: 0.3,
  });

  let roofY = 1.35;
  let roofZ = 0;

  if (vehicleId === 'rally80') {
    // Art of Rally 80s boxy hatchback with flared arches, hood scoop, quad rally lamps, spoiler
    const lowerHull = new THREE.Mesh(new THREE.BoxGeometry(1.92, 0.52, 3.75), paintMat);
    lowerHull.position.y = 0.48;
    addInkEdges(lowerHull);
    root.add(lowerHull);

    // Flared fenders
    const fenderGeo = new THREE.BoxGeometry(2.08, 0.36, 0.95);
    const frontFender = new THREE.Mesh(fenderGeo, paintMat);
    frontFender.position.set(0, 0.42, 1.12);
    addInkEdges(frontFender);
    root.add(frontFender);

    const rearFender = new THREE.Mesh(fenderGeo, paintMat);
    rearFender.position.set(0, 0.42, -1.12);
    addInkEdges(rearFender);
    root.add(rearFender);

    // Cabin greenhouse
    const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.56, 0.56, 1.85), glassMat);
    cabin.position.set(0, 0.96, -0.15);
    addInkEdges(cabin);
    root.add(cabin);

    // Roof cap
    const roof = new THREE.Mesh(new THREE.BoxGeometry(1.52, 0.09, 1.65), paperMat);
    roof.position.set(0, 1.26, -0.18);
    addInkEdges(roof);
    root.add(roof);

    // Rear rally spoiler
    const wing = new THREE.Mesh(new THREE.BoxGeometry(1.86, 0.12, 0.42), darkMat);
    wing.position.set(0, 1.18, -1.78);
    addInkEdges(wing);
    root.add(wing);

    // Quad rally headlights on hood
    for (const lx of [-0.62, -0.26, 0.26, 0.62]) {
      const hMat = new THREE.MeshStandardMaterial({
        color: 0xfff4c2,
        emissive: 0xffe484,
        emissiveIntensity: 0.25,
      });
      headlightMats.push(hMat);
      const lamp = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.13, 0.14, 12), hMat);
      lamp.rotation.x = Math.PI / 2;
      lamp.position.set(lx, 0.56, 1.88);
      addInkEdges(lamp);
      root.add(lamp);
    }

    // Brake lights
    for (const bx of [-0.65, 0.65]) {
      const tail = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.14, 0.08), brakelightMat);
      tail.position.set(bx, 0.58, -1.89);
      root.add(tail);
    }

    roofY = 1.32;
    roofZ = -0.18;
  } else if (vehicleId === 'apecar') {
    // Apecar Vintage Italian 3-wheeler vibe (stabilized 4-wheel chassis under body for physics)
    const cab = new THREE.Mesh(new THREE.BoxGeometry(1.38, 1.18, 1.35), paintMat);
    cab.position.set(0, 0.92, 0.85);
    addInkEdges(cab);
    root.add(cab);

    const windshield = new THREE.Mesh(new THREE.BoxGeometry(1.22, 0.56, 0.12), glassMat);
    windshield.position.set(0, 1.08, 1.5);
    addInkEdges(windshield);
    root.add(windshield);

    // Rear wooden/paper flatbed carrying Risograph ink canisters
    const bed = new THREE.Mesh(new THREE.BoxGeometry(1.72, 0.45, 2.05), paperMat);
    bed.position.set(0, 0.58, -0.85);
    addInkEdges(bed);
    root.add(bed);

    const drumPink = new THREE.Mesh(
      new THREE.CylinderGeometry(0.28, 0.28, 0.72, 12),
      new THREE.MeshStandardMaterial({ color: RISO_HEX.pink, roughness: 0.4 })
    );
    drumPink.position.set(-0.4, 1.12, -0.85);
    addInkEdges(drumPink);
    root.add(drumPink);

    const drumBlue = new THREE.Mesh(
      new THREE.CylinderGeometry(0.28, 0.28, 0.72, 12),
      new THREE.MeshStandardMaterial({ color: RISO_HEX.blue, roughness: 0.4 })
    );
    drumBlue.position.set(0.4, 1.12, -0.85);
    addInkEdges(drumBlue);
    root.add(drumBlue);

    // Single iconic front cyclops headlight + side markers
    const hMat = new THREE.MeshStandardMaterial({
      color: 0xfff4c2,
      emissive: 0xffe484,
      emissiveIntensity: 0.25,
    });
    headlightMats.push(hMat);
    const lamp = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.16, 12), hMat);
    lamp.rotation.x = Math.PI / 2;
    lamp.position.set(0, 0.58, 1.56);
    addInkEdges(lamp);
    root.add(lamp);

    for (const bx of [-0.66, 0.66]) {
      const tail = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.14, 0.08), brakelightMat);
      tail.position.set(bx, 0.52, -1.89);
      root.add(tail);
    }

    roofY = 1.52;
    roofZ = 0.85;
  } else if (vehicleId === 'wacom') {
    // Tavoletta Grafica Wacom su Ruote!
    const tabletBase = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.28, 3.6), darkMat);
    tabletBase.position.y = 0.46;
    addInkEdges(tabletBase);
    root.add(tabletBase);

    // Drawing active area on top in chosen Risograph color
    const activePad = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.08, 2.55), paintMat);
    activePad.position.set(0, 0.62, 0.22);
    addInkEdges(activePad);
    root.add(activePad);

    // ExpressKeys strip on the back
    for (let i = 0; i < 4; i++) {
      const key = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.12, 0.24), paperMat);
      key.position.set(-0.6 + i * 0.4, 0.63, -1.35);
      addInkEdges(key);
      root.add(key);
    }

    // Giant Stylus mounted diagonally as rollbar / driver seatback
    const stylus = new THREE.Mesh(
      new THREE.CylinderGeometry(0.11, 0.14, 2.1, 10),
      new THREE.MeshStandardMaterial({ color: RISO_HEX.yellow, roughness: 0.35 })
    );
    stylus.rotation.x = -0.35;
    stylus.position.set(0, 1.25, -0.5);
    addInkEdges(stylus);
    root.add(stylus);

    // Front LED bar headlights
    for (const lx of [-0.7, 0.7]) {
      const hMat = new THREE.MeshStandardMaterial({
        color: 0xfff4c2,
        emissive: 0xffe484,
        emissiveIntensity: 0.25,
      });
      headlightMats.push(hMat);
      const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.12, 0.1), hMat);
      lamp.position.set(lx, 0.48, 1.82);
      root.add(lamp);
    }
    for (const bx of [-0.7, 0.7]) {
      const tail = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.12, 0.08), brakelightMat);
      tail.position.set(bx, 0.48, -1.82);
      root.add(tail);
    }

    roofY = 0.68;
    roofZ = 0.2;
  } else {
    // Muu-Kart: Chianina Cow Kart!
    const kartBody = new THREE.Mesh(new THREE.BoxGeometry(1.65, 0.55, 3.2), paperMat);
    kartBody.position.y = 0.48;
    addInkEdges(kartBody);
    root.add(kartBody);

    // Cow spots in chosen paint color
    const spot1 = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.32, 0.85), paintMat);
    spot1.position.set(0, 0.55, 0.55);
    addInkEdges(spot1);
    root.add(spot1);

    const spot2 = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.32, 0.75), paintMat);
    spot2.position.set(0, 0.55, -0.8);
    addInkEdges(spot2);
    root.add(spot2);

    // Chianina snout + red clown nose bumper
    const snout = new THREE.Mesh(
      new THREE.BoxGeometry(1.28, 0.42, 0.6),
      new THREE.MeshStandardMaterial({ color: RISO_HEX.sand, roughness: 0.75 })
    );
    snout.position.set(0, 0.46, 1.65);
    addInkEdges(snout);
    root.add(snout);

    const clownNose = new THREE.Mesh(
      new THREE.SphereGeometry(0.2, 12, 10),
      new THREE.MeshStandardMaterial({ color: RISO_HEX.pink, roughness: 0.3 })
    );
    clownNose.position.set(0, 0.54, 1.98);
    root.add(clownNose);

    // Twin cow horns
    for (const hx of [-0.55, 0.55]) {
      const horn = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.52, 8), paperMat);
      horn.rotation.z = hx > 0 ? -0.45 : 0.45;
      horn.position.set(hx, 1.0, 1.1);
      addInkEdges(horn);
      root.add(horn);
    }

    // Chameleon eye headlights
    for (const lx of [-0.45, 0.45]) {
      const hMat = new THREE.MeshStandardMaterial({
        color: 0xfff4c2,
        emissive: 0xffe484,
        emissiveIntensity: 0.25,
      });
      headlightMats.push(hMat);
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.18, 10, 10), hMat);
      eye.position.set(lx, 0.84, 1.38);
      addInkEdges(eye);
      root.add(eye);
    }
    for (const bx of [-0.55, 0.55]) {
      const tail = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.16, 0.08), brakelightMat);
      tail.position.set(bx, 0.54, -1.62);
      root.add(tail);
    }

    roofY = 0.82;
    roofZ = -0.15;
  }

  // Optional Roof Hat / Accessory
  if (hatId !== 'none') {
    const hatGroup = buildRoofHat(hatId);
    hatGroup.position.set(0, roofY, roofZ);
    root.add(hatGroup);
  }

  // 4 Visual Wheels (synced to cannon-es RaycastVehicle wheel transforms)
  const wheelMeshes: THREE.Group[] = [];
  for (let i = 0; i < 4; i++) {
    const wg = new THREE.Group();
    const tire = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.38, 0.32, 16), darkMat);
    tire.rotation.z = Math.PI / 2;
    addInkEdges(tire, 24);
    wg.add(tire);

    const rim = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.34, 10), paperMat);
    rim.rotation.z = Math.PI / 2;
    wg.add(rim);
    wheelMeshes.push(wg);
  }

  // Night headlights (SpotLights pointing forward +Z)
  const headlightSpotLeft = new THREE.SpotLight(0xfff4c2, 0, 38, Math.PI / 5, 0.45, 1.3);
  headlightSpotLeft.position.set(-0.6, 0.75, 1.7);
  headlightSpotLeft.target.position.set(-0.6, 0.0, 14);
  root.add(headlightSpotLeft);
  root.add(headlightSpotLeft.target);

  const headlightSpotRight = new THREE.SpotLight(0xfff4c2, 0, 38, Math.PI / 5, 0.45, 1.3);
  headlightSpotRight.position.set(0.6, 0.75, 1.7);
  headlightSpotRight.target.position.set(0.6, 0.0, 14);
  root.add(headlightSpotRight);
  root.add(headlightSpotRight.target);

  return {
    root,
    wheelMeshes,
    headlightMats,
    brakelightMat,
    headlightSpotLeft,
    headlightSpotRight,
  };
}

function buildRoofHat(hatId: HatId): THREE.Group {
  const g = new THREE.Group();
  if (hatId === 'clown') {
    const cone = new THREE.Mesh(
      new THREE.ConeGeometry(0.38, 0.72, 10),
      new THREE.MeshStandardMaterial({ color: RISO_HEX.pink, roughness: 0.45 })
    );
    cone.position.y = 0.36;
    addInkEdges(cone);
    g.add(cone);

    const pom = new THREE.Mesh(
      new THREE.SphereGeometry(0.14, 10, 8),
      new THREE.MeshStandardMaterial({ color: RISO_HEX.yellow, roughness: 0.35 })
    );
    pom.position.y = 0.76;
    addInkEdges(pom);
    g.add(pom);
  } else if (hatId === 'beret') {
    const beret = new THREE.Mesh(
      new THREE.CylinderGeometry(0.48, 0.34, 0.22, 14),
      new THREE.MeshStandardMaterial({ color: RISO_HEX.blue, roughness: 0.7 })
    );
    beret.position.y = 0.12;
    beret.rotation.z = 0.15;
    addInkEdges(beret);
    g.add(beret);
    const stem = new THREE.Mesh(
      new THREE.CylinderGeometry(0.04, 0.04, 0.16, 6),
      new THREE.MeshStandardMaterial({ color: RISO_HEX.ink })
    );
    stem.position.y = 0.26;
    g.add(stem);
  } else if (hatId === 'crown') {
    const crown = new THREE.Mesh(
      new THREE.CylinderGeometry(0.45, 0.35, 0.42, 6),
      new THREE.MeshStandardMaterial({ color: RISO_HEX.yellow, roughness: 0.3, metalness: 0.2 })
    );
    crown.position.y = 0.21;
    addInkEdges(crown);
    g.add(crown);
  } else if (hatId === 'antenna') {
    const pole = new THREE.Mesh(
      new THREE.CylinderGeometry(0.03, 0.04, 0.95, 6),
      new THREE.MeshStandardMaterial({ color: RISO_HEX.ink })
    );
    pole.position.y = 0.48;
    g.add(pole);

    const flag = new THREE.Mesh(
      new THREE.BoxGeometry(0.06, 0.34, 0.5),
      new THREE.MeshStandardMaterial({ color: RISO_HEX.pink, emissive: RISO_HEX.pink, emissiveIntensity: 0.2 })
    );
    flag.position.set(0, 0.78, -0.25);
    addInkEdges(flag);
    g.add(flag);
  }
  return g;
}
