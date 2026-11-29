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

function createRoundedProfileGeometry(
  points: [number, number][],
  depth: number,
  bevelSize = 0.08
): THREE.ExtrudeGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(points[0][0], points[0][1]);
  for (let i = 1; i < points.length; i++) {
    shape.lineTo(points[i][0], points[i][1]);
  }
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: depth - bevelSize * 2,
    bevelEnabled: true,
    bevelSegments: 2,
    steps: 1,
    bevelSize,
    bevelThickness: bevelSize,
  });
  geo.center();
  return geo;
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
    roughness: 0.32,
    metalness: 0.18,
  });
  const paperMat = new THREE.MeshStandardMaterial({
    color: RISO_HEX.paper,
    roughness: 0.65,
    metalness: 0.05,
  });
  const darkMat = new THREE.MeshStandardMaterial({
    color: 0x222630,
    roughness: 0.55,
    metalness: 0.25,
  });
  const glassMat = new THREE.MeshStandardMaterial({
    color: 0x22384c,
    roughness: 0.08,
    metalness: 0.72,
    envMapIntensity: 1.3,
  });

  const headlightMats: THREE.MeshStandardMaterial[] = [];
  const brakelightMat = new THREE.MeshStandardMaterial({
    color: 0xd82222,
    emissive: 0xff2211,
    emissiveIntensity: 0.25,
    roughness: 0.25,
  });

  let roofY = 1.35;
  let roofZ = 0;

  // Rounded wheel arch helper (curves cleanly over +Y above each wheel along the X axle)
  const addWheelArches = (zCoords: number[], xHalf: number, yBase: number) => {
    const archGeo = new THREE.CylinderGeometry(0.47, 0.49, 0.36, 14, 1, false, -Math.PI / 2, Math.PI);
    archGeo.rotateZ(Math.PI / 2);
    archGeo.rotateX(-Math.PI / 2);
    for (const wz of zCoords) {
      for (const side of [-1, 1]) {
        const arch = new THREE.Mesh(archGeo, darkMat);
        arch.position.set(side * xHalf, yBase, wz);
        addInkEdges(arch, 28);
        root.add(arch);
      }
    }
  };

  if (vehicleId === 'rally80') {
    // Sleek Art of Rally Group B coupe-hatchback with beveled silhouette & rounded wheel arches
    const sideProfileGeo = createRoundedProfileGeometry(
      [
        [-1.88, 0.16],
        [1.88, 0.16],
        [1.88, 0.52],
        [0.95, 0.72],
        [0.45, 1.24],
        [-1.12, 1.24],
        [-1.78, 0.72],
      ],
      1.86,
      0.07
    );
    sideProfileGeo.rotateY(Math.PI / 2);
    const hull = new THREE.Mesh(sideProfileGeo, paintMat);
    hull.position.set(0, 0.68, 0);
    hull.castShadow = true;
    addInkEdges(hull, 20);
    root.add(hull);

    // Flared widebody fenders + rounded arches
    const fenderGeo = createRoundedProfileGeometry(
      [
        [-0.46, -0.18],
        [0.46, -0.18],
        [0.38, 0.18],
        [-0.38, 0.18],
      ],
      2.06,
      0.04
    );
    fenderGeo.rotateY(Math.PI / 2);
    for (const fz of [1.18, -1.18]) {
      const f = new THREE.Mesh(fenderGeo, paintMat);
      f.position.set(0, 0.42, fz);
      addInkEdges(f, 22);
      root.add(f);
    }
    addWheelArches([1.25, -1.25], 0.94, 0.34);

    // Reflective greenhouse glass band
    const glassGeo = createRoundedProfileGeometry(
      [
        [-1.15, -0.22],
        [0.92, -0.22],
        [0.44, 0.24],
        [-0.98, 0.24],
      ],
      1.62,
      0.03
    );
    glassGeo.rotateY(Math.PI / 2);
    const cabin = new THREE.Mesh(glassGeo, glassMat);
    cabin.position.set(0, 0.99, -0.16);
    addInkEdges(cabin, 22);
    root.add(cabin);

    // Roof cap & hood rally scoop
    const roof = new THREE.Mesh(new THREE.BoxGeometry(1.48, 0.08, 1.44), paperMat);
    roof.position.set(0, 1.27, -0.26);
    addInkEdges(roof);
    root.add(roof);

    const scoop = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.11, 0.48), darkMat);
    scoop.position.set(0, 1.32, -0.02);
    addInkEdges(scoop);
    root.add(scoop);

    // Rear Group B spoiler
    const wing = new THREE.Mesh(new THREE.BoxGeometry(1.88, 0.11, 0.44), darkMat);
    wing.position.set(0, 1.22, -1.72);
    addInkEdges(wing);
    root.add(wing);

    // Quad rally lamps
    for (const lx of [-0.62, -0.25, 0.25, 0.62]) {
      const hMat = new THREE.MeshStandardMaterial({
        color: 0xfff6d2,
        emissive: 0xffe484,
        emissiveIntensity: 0.35,
        roughness: 0.15,
      });
      headlightMats.push(hMat);
      const lamp = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.13, 0.14, 12), hMat);
      lamp.rotation.x = Math.PI / 2;
      lamp.position.set(lx, 0.58, 1.88);
      addInkEdges(lamp);
      root.add(lamp);
    }

    for (const bx of [-0.64, 0.64]) {
      const tail = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.15, 0.08), brakelightMat);
      tail.position.set(bx, 0.64, -1.86);
      root.add(tail);
    }

    roofY = 1.34;
    roofZ = -0.3;
  } else if (vehicleId === 'apecar') {
    const cabGeo = createRoundedProfileGeometry(
      [
        [-0.65, -0.55],
        [0.68, -0.55],
        [0.72, 0.05],
        [0.42, 0.56],
        [-0.58, 0.56],
      ],
      1.38,
      0.06
    );
    cabGeo.rotateY(Math.PI / 2);
    const cab = new THREE.Mesh(cabGeo, paintMat);
    cab.position.set(0, 0.92, 0.85);
    cab.castShadow = true;
    addInkEdges(cab);
    root.add(cab);

    const windshield = new THREE.Mesh(new THREE.BoxGeometry(1.22, 0.52, 0.12), glassMat);
    windshield.position.set(0, 1.1, 1.46);
    windshield.rotation.x = -0.22;
    addInkEdges(windshield);
    root.add(windshield);

    const bed = new THREE.Mesh(new THREE.BoxGeometry(1.74, 0.44, 2.08), paperMat);
    bed.position.set(0, 0.56, -0.85);
    addInkEdges(bed);
    root.add(bed);
    addWheelArches([1.18, -1.2], 0.88, 0.34);

    const drumPink = new THREE.Mesh(
      new THREE.CylinderGeometry(0.28, 0.28, 0.72, 14),
      new THREE.MeshStandardMaterial({ color: RISO_HEX.pink, roughness: 0.35 })
    );
    drumPink.position.set(-0.4, 1.1, -0.85);
    addInkEdges(drumPink);
    root.add(drumPink);

    const drumBlue = new THREE.Mesh(
      new THREE.CylinderGeometry(0.28, 0.28, 0.72, 14),
      new THREE.MeshStandardMaterial({ color: RISO_HEX.blue, roughness: 0.35 })
    );
    drumBlue.position.set(0.4, 1.1, -0.85);
    addInkEdges(drumBlue);
    root.add(drumBlue);

    const hMat = new THREE.MeshStandardMaterial({
      color: 0xfff6d2,
      emissive: 0xffe484,
      emissiveIntensity: 0.35,
    });
    headlightMats.push(hMat);
    const lamp = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.16, 14), hMat);
    lamp.rotation.x = Math.PI / 2;
    lamp.position.set(0, 0.62, 1.56);
    addInkEdges(lamp);
    root.add(lamp);

    for (const bx of [-0.66, 0.66]) {
      const tail = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.14, 0.08), brakelightMat);
      tail.position.set(bx, 0.52, -1.89);
      root.add(tail);
    }

    roofY = 1.5;
    roofZ = 0.82;
  } else if (vehicleId === 'wacom') {
    const tabletGeo = createRoundedProfileGeometry(
      [
        [-1.78, -0.14],
        [1.78, -0.14],
        [1.72, 0.14],
        [-1.72, 0.14],
      ],
      2.06,
      0.05
    );
    tabletGeo.rotateY(Math.PI / 2);
    const tabletBase = new THREE.Mesh(tabletGeo, darkMat);
    tabletBase.position.y = 0.46;
    tabletBase.castShadow = true;
    addInkEdges(tabletBase);
    root.add(tabletBase);
    addWheelArches([1.22, -1.22], 0.94, 0.34);

    const activePad = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.08, 2.55), paintMat);
    activePad.position.set(0, 0.62, 0.22);
    addInkEdges(activePad);
    root.add(activePad);

    for (let i = 0; i < 4; i++) {
      const key = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.12, 0.24), paperMat);
      key.position.set(-0.6 + i * 0.4, 0.63, -1.35);
      addInkEdges(key);
      root.add(key);
    }

    const stylus = new THREE.Mesh(
      new THREE.CylinderGeometry(0.11, 0.14, 2.1, 12),
      new THREE.MeshStandardMaterial({ color: RISO_HEX.yellow, roughness: 0.32 })
    );
    stylus.rotation.x = -0.35;
    stylus.position.set(0, 1.25, -0.5);
    addInkEdges(stylus);
    root.add(stylus);

    for (const lx of [-0.7, 0.7]) {
      const hMat = new THREE.MeshStandardMaterial({
        color: 0xfff6d2,
        emissive: 0xffe484,
        emissiveIntensity: 0.35,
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
    const kartGeo = createRoundedProfileGeometry(
      [
        [-1.58, -0.25],
        [1.58, -0.25],
        [1.52, 0.28],
        [-1.52, 0.28],
      ],
      1.66,
      0.07
    );
    kartGeo.rotateY(Math.PI / 2);
    const kartBody = new THREE.Mesh(kartGeo, paperMat);
    kartBody.position.y = 0.48;
    kartBody.castShadow = true;
    addInkEdges(kartBody);
    root.add(kartBody);
    addWheelArches([1.15, -1.15], 0.88, 0.34);

    const spot1 = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.3, 0.82), paintMat);
    spot1.position.set(0, 0.55, 0.55);
    addInkEdges(spot1);
    root.add(spot1);

    const spot2 = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.3, 0.72), paintMat);
    spot2.position.set(0, 0.55, -0.8);
    addInkEdges(spot2);
    root.add(spot2);

    const snout = new THREE.Mesh(
      new THREE.BoxGeometry(1.28, 0.4, 0.58),
      new THREE.MeshStandardMaterial({ color: RISO_HEX.sand, roughness: 0.72 })
    );
    snout.position.set(0, 0.46, 1.65);
    addInkEdges(snout);
    root.add(snout);

    const clownNose = new THREE.Mesh(
      new THREE.SphereGeometry(0.2, 14, 12),
      new THREE.MeshStandardMaterial({ color: RISO_HEX.pink, roughness: 0.28 })
    );
    clownNose.position.set(0, 0.54, 1.98);
    root.add(clownNose);

    for (const hx of [-0.55, 0.55]) {
      const horn = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.52, 10), paperMat);
      horn.rotation.z = hx > 0 ? -0.45 : 0.45;
      horn.position.set(hx, 1.0, 1.1);
      addInkEdges(horn);
      root.add(horn);
    }

    for (const lx of [-0.45, 0.45]) {
      const hMat = new THREE.MeshStandardMaterial({
        color: 0xfff6d2,
        emissive: 0xffe484,
        emissiveIntensity: 0.35,
      });
      headlightMats.push(hMat);
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.18, 12, 10), hMat);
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

  if (hatId !== 'none') {
    const hatGroup = buildRoofHat(hatId);
    hatGroup.position.set(0, roofY, roofZ);
    root.add(hatGroup);
  }

  // 4 Visual Wheels with crisp alloy rim spokes
  const wheelMeshes: THREE.Group[] = [];
  for (let i = 0; i < 4; i++) {
    const wg = new THREE.Group();
    const tire = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.38, 0.32, 18), darkMat);
    tire.rotation.z = Math.PI / 2;
    addInkEdges(tire, 24);
    wg.add(tire);

    const rim = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.34, 12), paperMat);
    rim.rotation.z = Math.PI / 2;
    wg.add(rim);

    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.36, 8), paintMat);
    hub.rotation.z = Math.PI / 2;
    wg.add(hub);

    wheelMeshes.push(wg);
  }

  // Night headlights (SpotLights pointing forward +Z)
  const headlightSpotLeft = new THREE.SpotLight(0xfff4c2, 0, 40, Math.PI / 5, 0.45, 1.3);
  headlightSpotLeft.position.set(-0.6, 0.75, 1.7);
  headlightSpotLeft.target.position.set(-0.6, 0.0, 14);
  root.add(headlightSpotLeft);
  root.add(headlightSpotLeft.target);

  const headlightSpotRight = new THREE.SpotLight(0xfff4c2, 0, 40, Math.PI / 5, 0.45, 1.3);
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
      new THREE.ConeGeometry(0.38, 0.72, 12),
      new THREE.MeshStandardMaterial({ color: RISO_HEX.pink, roughness: 0.45 })
    );
    cone.position.y = 0.36;
    addInkEdges(cone);
    g.add(cone);

    const pom = new THREE.Mesh(
      new THREE.SphereGeometry(0.14, 12, 10),
      new THREE.MeshStandardMaterial({ color: RISO_HEX.yellow, roughness: 0.35 })
    );
    pom.position.y = 0.76;
    addInkEdges(pom);
    g.add(pom);
  } else if (hatId === 'beret') {
    const beret = new THREE.Mesh(
      new THREE.CylinderGeometry(0.48, 0.34, 0.22, 16),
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
      new THREE.MeshStandardMaterial({ color: RISO_HEX.pink, emissive: RISO_HEX.pink, emissiveIntensity: 0.25 })
    );
    flag.position.set(0, 0.78, -0.25);
    addInkEdges(flag);
    g.add(flag);
  }
  return g;
}
