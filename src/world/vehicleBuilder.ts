import * as THREE from 'three';
import { HatId, ThemeStyle, VehicleId } from '../types/config';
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
  bevelSize = 0.08,
  bevelSegments = 3
): THREE.ExtrudeGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(points[0][0], points[0][1]);
  for (let i = 1; i < points.length; i++) {
    shape.lineTo(points[i][0], points[i][1]);
  }
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: Math.max(0.05, depth - bevelSize * 2),
    bevelEnabled: true,
    bevelSegments,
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
  hatId: HatId,
  themeStyle: ThemeStyle
): VehicleVisualRig {
  const isRiso = themeStyle === 'riso';
  const root = new THREE.Group();
  const bodyColor = new THREE.Color(colorHex);

  const paintMat = new THREE.MeshStandardMaterial({
    color: bodyColor,
    roughness: isRiso ? 0.62 : 0.24,
    metalness: isRiso ? 0.04 : 0.28,
  });
  const paperMat = new THREE.MeshStandardMaterial({
    color: isRiso ? RISO_HEX.paper : 0xf4f1ea,
    roughness: isRiso ? 0.75 : 0.22,
    metalness: isRiso ? 0.0 : 0.08,
  });
  const darkMat = new THREE.MeshStandardMaterial({
    color: isRiso ? RISO_HEX.ink : 0x20242c,
    roughness: isRiso ? 0.68 : 0.45,
    metalness: isRiso ? 0.04 : 0.35,
  });
  const alloyMat = new THREE.MeshStandardMaterial({
    color: isRiso ? RISO_HEX.paper : 0xd5dbe3,
    roughness: isRiso ? 0.6 : 0.2,
    metalness: isRiso ? 0.05 : 0.78,
  });
  const springMat = new THREE.MeshStandardMaterial({
    color: isRiso ? RISO_HEX.pink : 0xf25c2a,
    roughness: 0.35,
    metalness: 0.4,
  });
  const glassMat = new THREE.MeshStandardMaterial({
    color: isRiso ? 0x1c3448 : 0x192e42,
    roughness: isRiso ? 0.25 : 0.05,
    metalness: isRiso ? 0.35 : 0.85,
    envMapIntensity: isRiso ? 0.5 : 1.5,
  });

  const maybeEdge = (mesh: THREE.Mesh, angle = 20) => {
    if (isRiso) addInkEdges(mesh, angle);
  };

  const headlightMats: THREE.MeshStandardMaterial[] = [];
  const brakelightMat = new THREE.MeshStandardMaterial({
    color: 0xd82222,
    emissive: 0xff2211,
    emissiveIntensity: 0.25,
    roughness: 0.22,
  });

  let roofY = 1.35;
  let roofZ = 0;

  // Sculpted wide wheel arches + visible coilover suspension struts (Rally detail!)
  const addWheelArchesAndSuspension = (zCoords: number[], xHalf: number, yBase: number) => {
    const archGeo = new THREE.CylinderGeometry(
      0.48,
      0.51,
      isRiso ? 0.32 : 0.4,
      isRiso ? 10 : 18,
      1,
      false,
      -Math.PI / 2,
      Math.PI
    );
    archGeo.rotateZ(Math.PI / 2);
    archGeo.rotateX(-Math.PI / 2);

    for (const wz of zCoords) {
      for (const side of [-1, 1]) {
        const arch = new THREE.Mesh(archGeo, isRiso ? darkMat : paintMat);
        arch.position.set(side * xHalf, yBase, wz);
        maybeEdge(arch, 28);
        root.add(arch);

        if (!isRiso) {
          // Visible suspension damper + coil spring inside wheel arch
          const strut = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.46, 8), springMat);
          strut.position.set(side * (xHalf - 0.14), yBase + 0.06, wz);
          strut.rotation.z = side * 0.22;
          root.add(strut);
        }
      }
    }
  };

  if (vehicleId === 'rally80') {
    const bevelSegs = isRiso ? 1 : 4;
    const bevelSz = isRiso ? 0.04 : 0.11;
    const sideProfileGeo = createRoundedProfileGeometry(
      [
        [-1.92, 0.16],
        [1.92, 0.16],
        [1.92, 0.5],
        [1.02, 0.7],
        [0.48, 1.24],
        [-1.08, 1.24],
        [-1.78, 0.72],
      ],
      1.86,
      bevelSz,
      bevelSegs
    );
    sideProfileGeo.rotateY(Math.PI / 2);
    const hull = new THREE.Mesh(sideProfileGeo, paintMat);
    hull.position.set(0, 0.68, 0);
    hull.castShadow = true;
    maybeEdge(hull, 20);
    root.add(hull);

    // Sculpted Rally mudguards & flared widebody fenders
    const fenderGeo = createRoundedProfileGeometry(
      [
        [-0.48, -0.18],
        [0.48, -0.18],
        [0.36, 0.2],
        [-0.36, 0.2],
      ],
      2.08,
      isRiso ? 0.03 : 0.08,
      bevelSegs
    );
    fenderGeo.rotateY(Math.PI / 2);
    for (const fz of [1.22, -1.22]) {
      const f = new THREE.Mesh(fenderGeo, paintMat);
      f.position.set(0, 0.42, fz);
      maybeEdge(f, 22);
      root.add(f);
    }
    addWheelArchesAndSuspension([1.25, -1.25], 0.94, 0.34);

    if (!isRiso) {
      // Rear rubber mudflaps + front bumper lip
      for (const mx of [-0.82, 0.82]) {
        const flap = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.26, 0.05), darkMat);
        flap.position.set(mx, 0.22, -1.78);
        flap.rotation.x = 0.24;
        root.add(flap);
      }
      const frontLip = new THREE.Mesh(new THREE.BoxGeometry(1.94, 0.1, 0.24), darkMat);
      frontLip.position.set(0, 0.2, 1.9);
      root.add(frontLip);
    }

    // Sloped reflective cabin glass + tubular roll-bar visible inside
    const glassGeo = createRoundedProfileGeometry(
      [
        [-1.14, -0.21],
        [0.92, -0.21],
        [0.46, 0.25],
        [-0.96, 0.25],
      ],
      1.64,
      isRiso ? 0.02 : 0.06,
      bevelSegs
    );
    glassGeo.rotateY(Math.PI / 2);
    const cabin = new THREE.Mesh(glassGeo, glassMat);
    cabin.position.set(0, 0.99, -0.16);
    maybeEdge(cabin, 22);
    root.add(cabin);

    const roof = new THREE.Mesh(new THREE.BoxGeometry(1.48, 0.08, 1.42), paperMat);
    roof.position.set(0, 1.27, -0.26);
    maybeEdge(roof);
    root.add(roof);

    const scoop = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.11, 0.48), darkMat);
    scoop.position.set(0, 1.32, -0.02);
    maybeEdge(scoop);
    root.add(scoop);

    const wing = new THREE.Mesh(new THREE.BoxGeometry(1.88, 0.11, 0.42), darkMat);
    wing.position.set(0, 1.23, -1.72);
    maybeEdge(wing);
    root.add(wing);

    // Quad rally fog lamps
    for (const lx of [-0.62, -0.24, 0.24, 0.62]) {
      const hMat = new THREE.MeshStandardMaterial({
        color: 0xfff6d2,
        emissive: 0xffe484,
        emissiveIntensity: 0.25,
        roughness: 0.15,
      });
      headlightMats.push(hMat);
      const lamp = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.13, 0.14, 14), hMat);
      lamp.rotation.x = Math.PI / 2;
      lamp.position.set(lx, 0.58, 1.9);
      maybeEdge(lamp);
      root.add(lamp);
    }

    for (const bx of [-0.64, 0.64]) {
      const tail = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.15, 0.08), brakelightMat);
      tail.position.set(bx, 0.64, -1.88);
      root.add(tail);
    }

    roofY = 1.34;
    roofZ = -0.3;
  } else if (vehicleId === 'apecar') {
    const bevelSegs = isRiso ? 1 : 4;
    const cabGeo = createRoundedProfileGeometry(
      [
        [-0.68, -0.55],
        [0.7, -0.55],
        [0.74, 0.05],
        [0.44, 0.58],
        [-0.58, 0.58],
      ],
      1.42,
      isRiso ? 0.04 : 0.11,
      bevelSegs
    );
    cabGeo.rotateY(Math.PI / 2);
    const cab = new THREE.Mesh(cabGeo, paintMat);
    cab.position.set(0, 0.92, 0.88);
    cab.castShadow = true;
    maybeEdge(cab);
    root.add(cab);

    const windshield = new THREE.Mesh(new THREE.BoxGeometry(1.24, 0.54, 0.12), glassMat);
    windshield.position.set(0, 1.12, 1.48);
    windshield.rotation.x = -0.26;
    maybeEdge(windshield);
    root.add(windshield);

    const bedGeo = createRoundedProfileGeometry(
      [
        [-1.05, -0.22],
        [1.05, -0.22],
        [1.05, 0.22],
        [-1.05, 0.22],
      ],
      1.78,
      isRiso ? 0.02 : 0.07,
      bevelSegs
    );
    bedGeo.rotateY(Math.PI / 2);
    const bed = new THREE.Mesh(bedGeo, paperMat);
    bed.position.set(0, 0.56, -0.85);
    maybeEdge(bed);
    root.add(bed);
    addWheelArchesAndSuspension([1.18, -1.2], 0.88, 0.34);

    if (!isRiso) {
      // Tubular chrome/dark roll-bar behind cab
      const rollBar = new THREE.Mesh(new THREE.TorusGeometry(0.62, 0.05, 8, 16, Math.PI), darkMat);
      rollBar.position.set(0, 0.82, 0.12);
      root.add(rollBar);
    }

    const drumPink = new THREE.Mesh(
      new THREE.CylinderGeometry(0.28, 0.28, 0.72, 16),
      new THREE.MeshStandardMaterial({ color: isRiso ? RISO_HEX.pink : 0xe85d4a, roughness: 0.32 })
    );
    drumPink.position.set(-0.4, 1.12, -0.85);
    maybeEdge(drumPink);
    root.add(drumPink);

    const drumBlue = new THREE.Mesh(
      new THREE.CylinderGeometry(0.28, 0.28, 0.72, 16),
      new THREE.MeshStandardMaterial({ color: isRiso ? RISO_HEX.blue : 0x3b8bc4, roughness: 0.32 })
    );
    drumBlue.position.set(0.4, 1.12, -0.85);
    maybeEdge(drumBlue);
    root.add(drumBlue);

    const hMat = new THREE.MeshStandardMaterial({
      color: 0xfff6d2,
      emissive: 0xffe484,
      emissiveIntensity: 0.25,
    });
    headlightMats.push(hMat);
    const lamp = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.16, 16), hMat);
    lamp.rotation.x = Math.PI / 2;
    lamp.position.set(0, 0.62, 1.58);
    maybeEdge(lamp);
    root.add(lamp);

    for (const bx of [-0.66, 0.66]) {
      const tail = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.14, 0.08), brakelightMat);
      tail.position.set(bx, 0.52, -1.91);
      root.add(tail);
    }

    roofY = 1.52;
    roofZ = 0.84;
  } else if (vehicleId === 'wacom') {
    const bevelSegs = isRiso ? 1 : 4;
    const tabletGeo = createRoundedProfileGeometry(
      [
        [-1.8, -0.15],
        [1.8, -0.15],
        [1.72, 0.15],
        [-1.72, 0.15],
      ],
      2.06,
      isRiso ? 0.04 : 0.1,
      bevelSegs
    );
    tabletGeo.rotateY(Math.PI / 2);
    const tabletBase = new THREE.Mesh(tabletGeo, darkMat);
    tabletBase.position.y = 0.46;
    tabletBase.castShadow = true;
    maybeEdge(tabletBase);
    root.add(tabletBase);
    addWheelArchesAndSuspension([1.22, -1.22], 0.94, 0.34);

    const activePad = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.08, 2.52), paintMat);
    activePad.position.set(0, 0.63, 0.22);
    maybeEdge(activePad);
    root.add(activePad);

    for (let i = 0; i < 4; i++) {
      const key = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.12, 0.24), paperMat);
      key.position.set(-0.6 + i * 0.4, 0.64, -1.35);
      maybeEdge(key);
      root.add(key);
    }

    const stylus = new THREE.Mesh(
      new THREE.CylinderGeometry(0.11, 0.14, 2.1, 14),
      new THREE.MeshStandardMaterial({ color: RISO_HEX.yellow, roughness: 0.28 })
    );
    stylus.rotation.x = -0.35;
    stylus.position.set(0, 1.25, -0.5);
    maybeEdge(stylus);
    root.add(stylus);

    for (const lx of [-0.7, 0.7]) {
      const hMat = new THREE.MeshStandardMaterial({
        color: 0xfff6d2,
        emissive: 0xffe484,
        emissiveIntensity: 0.25,
      });
      headlightMats.push(hMat);
      const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.12, 0.1), hMat);
      lamp.position.set(lx, 0.48, 1.84);
      root.add(lamp);
    }
    for (const bx of [-0.7, 0.7]) {
      const tail = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.12, 0.08), brakelightMat);
      tail.position.set(bx, 0.48, -1.84);
      root.add(tail);
    }

    roofY = 0.68;
    roofZ = 0.2;
  } else if (vehicleId === 'applemouse') {
    // Sleek glossy pearl-white ergonomic Apple Mouse shell with scroll pearl & recessed arches!
    const mouseMat = new THREE.MeshStandardMaterial({
      color: 0xf7f7f5,
      roughness: isRiso ? 0.5 : 0.14,
      metalness: isRiso ? 0.04 : 0.18,
    });
    const underChassis = new THREE.Mesh(
      createRoundedProfileGeometry(
        [
          [-1.78, -0.14],
          [1.78, -0.14],
          [1.72, 0.12],
          [-1.72, 0.12],
        ],
        1.78,
        0.08,
        3
      ),
      alloyMat
    );
    underChassis.rotation.y = Math.PI / 2;
    underChassis.position.y = 0.36;
    maybeEdge(underChassis, 24);
    root.add(underChassis);

    // Smooth curved ergonomic dome (scaled sphere cut flat underneath + paint accent side trim)
    const domeGeo = new THREE.SphereGeometry(1.0, isRiso ? 16 : 28, isRiso ? 12 : 20, 0, Math.PI * 2, 0, Math.PI * 0.56);
    domeGeo.scale(0.96, 0.78, 1.88);
    const dome = new THREE.Mesh(domeGeo, mouseMat);
    dome.position.set(0, 0.44, 0);
    dome.castShadow = true;
    maybeEdge(dome, 32);
    root.add(dome);

    // Subtle colored bumper band & scroll ball / click seam on front
    const clickSeam = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.05, 0.72), darkMat);
    clickSeam.position.set(0, 1.07, 0.92);
    clickSeam.rotation.x = 0.34;
    root.add(clickSeam);

    const scrollBall = new THREE.Mesh(
      new THREE.SphereGeometry(0.14, 16, 12),
      paintMat
    );
    scrollBall.position.set(0, 1.15, 0.62);
    maybeEdge(scrollBall);
    root.add(scrollBall);

    // Side touch grip pads in selected vehicle color
    for (const sx of [-0.9, 0.9]) {
      const pad = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.18, 0.9), paintMat);
      pad.position.set(sx, 0.54, 0.05);
      root.add(pad);
    }

    addWheelArchesAndSuspension([1.22, -1.22], 0.92, 0.34);

    // Optical sensor LED glow headlights & tail
    for (const lx of [-0.48, 0.48]) {
      const hMat = new THREE.MeshStandardMaterial({
        color: 0xfff8e0,
        emissive: 0xffe484,
        emissiveIntensity: 0.25,
      });
      headlightMats.push(hMat);
      const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.11, 12, 10), hMat);
      lamp.position.set(lx, 0.44, 1.76);
      root.add(lamp);
    }
    const rearLed = new THREE.Mesh(new THREE.BoxGeometry(0.64, 0.09, 0.08), brakelightMat);
    rearLed.position.set(0, 0.42, -1.78);
    root.add(rearLed);

    roofY = 1.2;
    roofZ = -0.18;
  } else {
    // MUU-KART (beveled cow kart)
    const bevelSegs = isRiso ? 1 : 4;
    const kartGeo = createRoundedProfileGeometry(
      [
        [-1.62, -0.25],
        [1.62, -0.25],
        [1.54, 0.28],
        [-1.54, 0.28],
      ],
      1.68,
      isRiso ? 0.05 : 0.12,
      bevelSegs
    );
    kartGeo.rotateY(Math.PI / 2);
    const kartBody = new THREE.Mesh(kartGeo, paperMat);
    kartBody.position.y = 0.48;
    kartBody.castShadow = true;
    maybeEdge(kartBody);
    root.add(kartBody);
    addWheelArchesAndSuspension([1.15, -1.15], 0.88, 0.34);

    const spot1 = new THREE.Mesh(new THREE.BoxGeometry(1.72, 0.28, 0.82), paintMat);
    spot1.position.set(0, 0.56, 0.55);
    maybeEdge(spot1);
    root.add(spot1);

    const spot2 = new THREE.Mesh(new THREE.BoxGeometry(1.72, 0.28, 0.72), paintMat);
    spot2.position.set(0, 0.56, -0.8);
    maybeEdge(spot2);
    root.add(spot2);

    const snout = new THREE.Mesh(
      new THREE.BoxGeometry(1.28, 0.4, 0.58),
      new THREE.MeshStandardMaterial({ color: RISO_HEX.sand, roughness: 0.7 })
    );
    snout.position.set(0, 0.46, 1.66);
    maybeEdge(snout);
    root.add(snout);

    const clownNose = new THREE.Mesh(
      new THREE.SphereGeometry(0.2, 16, 12),
      new THREE.MeshStandardMaterial({ color: RISO_HEX.pink, roughness: 0.25 })
    );
    clownNose.position.set(0, 0.54, 1.98);
    root.add(clownNose);

    for (const hx of [-0.55, 0.55]) {
      const horn = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.52, 12), paperMat);
      horn.rotation.z = hx > 0 ? -0.45 : 0.45;
      horn.position.set(hx, 1.0, 1.1);
      maybeEdge(horn);
      root.add(horn);
    }

    for (const lx of [-0.45, 0.45]) {
      const hMat = new THREE.MeshStandardMaterial({
        color: 0xfff6d2,
        emissive: 0xffe484,
        emissiveIntensity: 0.25,
      });
      headlightMats.push(hMat);
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.18, 14, 12), hMat);
      eye.position.set(lx, 0.84, 1.38);
      maybeEdge(eye);
      root.add(eye);
    }
    for (const bx of [-0.55, 0.55]) {
      const tail = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.16, 0.08), brakelightMat);
      tail.position.set(bx, 0.54, -1.64);
      root.add(tail);
    }

    roofY = 0.82;
    roofZ = -0.15;
  }

  if (hatId !== 'none') {
    const hatGroup = buildRoofHat(hatId, isRiso);
    hatGroup.position.set(0, roofY, roofZ);
    root.add(hatGroup);
  }

  // 4 Visual Wheels with rich spoked rims in Rally or clean inked wheels in Riso
  const wheelMeshes: THREE.Group[] = [];
  for (let i = 0; i < 4; i++) {
    const wg = new THREE.Group();
    const tire = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.38, 0.32, isRiso ? 16 : 24), darkMat);
    tire.rotation.z = Math.PI / 2;
    maybeEdge(tire, 24);
    wg.add(tire);

    const rim = new THREE.Mesh(new THREE.CylinderGeometry(0.23, 0.23, 0.34, 14), alloyMat);
    rim.rotation.z = Math.PI / 2;
    wg.add(rim);

    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.36, 10), paintMat);
    hub.rotation.z = Math.PI / 2;
    wg.add(hub);

    wheelMeshes.push(wg);
  }

  // Night headlights (SpotLights pointing forward +Z)
  const headlightSpotLeft = new THREE.SpotLight(0xfff4c2, 0, 44, Math.PI / 5, 0.45, 1.3);
  headlightSpotLeft.position.set(-0.6, 0.75, 1.7);
  headlightSpotLeft.target.position.set(-0.6, 0.0, 14);
  root.add(headlightSpotLeft);
  root.add(headlightSpotLeft.target);

  const headlightSpotRight = new THREE.SpotLight(0xfff4c2, 0, 44, Math.PI / 5, 0.45, 1.3);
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

function buildRoofHat(hatId: HatId, isRiso: boolean): THREE.Group {
  const g = new THREE.Group();
  const maybeEdge = (mesh: THREE.Mesh) => {
    if (isRiso) addInkEdges(mesh);
  };

  if (hatId === 'clown') {
    const cone = new THREE.Mesh(
      new THREE.ConeGeometry(0.38, 0.72, 16),
      new THREE.MeshStandardMaterial({ color: RISO_HEX.pink, roughness: 0.45 })
    );
    cone.position.y = 0.36;
    maybeEdge(cone);
    g.add(cone);

    const pom = new THREE.Mesh(
      new THREE.SphereGeometry(0.14, 14, 12),
      new THREE.MeshStandardMaterial({ color: RISO_HEX.yellow, roughness: 0.35 })
    );
    pom.position.y = 0.76;
    maybeEdge(pom);
    g.add(pom);
  } else if (hatId === 'horns') {
    const hornMat = new THREE.MeshStandardMaterial({ color: 0xf4efe3, roughness: 0.42 });
    const tipMat = new THREE.MeshStandardMaterial({ color: 0x262626, roughness: 0.5 });
    for (const side of [-1, 1]) {
      const curve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(side * 0.24, 0.05, 0),
        new THREE.Vector3(side * 0.65, 0.25, 0.12),
        new THREE.Vector3(side * 0.85, 0.62, 0.28),
      ]);
      const hMesh = new THREE.Mesh(new THREE.TubeGeometry(curve, 12, 0.08, 10, false), hornMat);
      maybeEdge(hMesh);
      g.add(hMesh);
      const tip = new THREE.Mesh(new THREE.ConeGeometry(0.075, 0.2, 10), tipMat);
      tip.position.set(side * 0.88, 0.7, 0.31);
      tip.rotation.z = -side * 0.45;
      g.add(tip);
    }
  } else if (hatId === 'stylus') {
    // Designer graphic pen / nib angled across the roof
    const barrel = new THREE.Mesh(
      new THREE.CylinderGeometry(0.08, 0.09, 1.35, 14),
      new THREE.MeshStandardMaterial({ color: 0x222630, roughness: 0.3 })
    );
    barrel.rotation.x = Math.PI / 2 - 0.32;
    barrel.position.set(0, 0.34, 0);
    maybeEdge(barrel);
    g.add(barrel);

    const ring = new THREE.Mesh(
      new THREE.CylinderGeometry(0.095, 0.095, 0.16, 14),
      new THREE.MeshStandardMaterial({ color: RISO_HEX.blue, roughness: 0.25 })
    );
    ring.rotation.x = Math.PI / 2 - 0.32;
    ring.position.set(0, 0.42, 0.26);
    g.add(ring);

    const nib = new THREE.Mesh(
      new THREE.ConeGeometry(0.08, 0.28, 12),
      new THREE.MeshStandardMaterial({ color: RISO_HEX.yellow, roughness: 0.25, metalness: 0.45 })
    );
    nib.rotation.x = Math.PI / 2 - 0.32;
    nib.position.set(0, 0.56, 0.72);
    maybeEdge(nib);
    g.add(nib);
  } else if (hatId === 'apple') {
    // 🍏 Glossy Mela Morsicata (bitten apple)
    const appleMat = new THREE.MeshStandardMaterial({
      color: 0x67c74a,
      roughness: 0.22,
      metalness: 0.08,
    });
    const fleshMat = new THREE.MeshStandardMaterial({
      color: 0xf9f1d0,
      roughness: 0.6,
    });
    const appleBody = new THREE.Mesh(new THREE.SphereGeometry(0.38, 18, 14), appleMat);
    appleBody.scale.set(1.06, 0.94, 1.0);
    appleBody.position.y = 0.36;
    maybeEdge(appleBody);
    g.add(appleBody);

    // Visual bite notch on the right flank
    const bite = new THREE.Mesh(new THREE.SphereGeometry(0.19, 14, 12), fleshMat);
    bite.position.set(0.28, 0.38, 0.12);
    g.add(bite);

    const stem = new THREE.Mesh(
      new THREE.CylinderGeometry(0.03, 0.04, 0.26, 8),
      new THREE.MeshStandardMaterial({ color: 0x6b4423, roughness: 0.85 })
    );
    stem.position.set(0, 0.76, 0);
    stem.rotation.z = -0.22;
    g.add(stem);

    const leaf = new THREE.Mesh(
      new THREE.SphereGeometry(0.14, 10, 8),
      new THREE.MeshStandardMaterial({ color: 0x3b9e62, roughness: 0.4 })
    );
    leaf.scale.set(1.4, 0.32, 0.8);
    leaf.position.set(0.14, 0.84, 0);
    leaf.rotation.z = 0.42;
    g.add(leaf);
  } else if (hatId === 'chameleon') {
    // 🦎 Curled spiral chameleon tail trailing behind the vehicle roof!
    const spiralPts: THREE.Vector3[] = [];
    for (let i = 0; i <= 26; i++) {
      const t = i / 26;
      const z = 0.15 - t * 1.45;
      if (t < 0.45) {
        const y = 0.12 + Math.sin((t / 0.45) * Math.PI * 0.5) * 0.22;
        spiralPts.push(new THREE.Vector3(0, y, z));
      } else {
        const st = (t - 0.45) / 0.55;
        const ang = st * Math.PI * 2.25;
        const rad = 0.44 * (1 - st * 0.68);
        spiralPts.push(
          new THREE.Vector3(
            Math.sin(st * Math.PI) * 0.08,
            0.34 + rad - Math.cos(ang) * rad,
            -0.55 - Math.sin(ang) * rad
          )
        );
      }
    }
    const curve = new THREE.CatmullRomCurve3(spiralPts);
    const tailMat = new THREE.MeshStandardMaterial({
      color: 0x45c476,
      roughness: 0.35,
      metalness: 0.08,
    });
    const tailMesh = new THREE.Mesh(new THREE.TubeGeometry(curve, 32, 0.11, 10, false), tailMat);
    maybeEdge(tailMesh);
    g.add(tailMesh);

    const tip = new THREE.Mesh(
      new THREE.SphereGeometry(0.12, 10, 10),
      new THREE.MeshStandardMaterial({ color: RISO_HEX.pink, roughness: 0.32 })
    );
    const last = spiralPts[spiralPts.length - 1];
    tip.position.copy(last);
    g.add(tip);
  } else if (hatId === 'beret') {
    const beret = new THREE.Mesh(
      new THREE.CylinderGeometry(0.48, 0.34, 0.22, 18),
      new THREE.MeshStandardMaterial({ color: RISO_HEX.blue, roughness: 0.65 })
    );
    beret.position.y = 0.12;
    beret.rotation.z = 0.15;
    maybeEdge(beret);
    g.add(beret);
    const stem = new THREE.Mesh(
      new THREE.CylinderGeometry(0.04, 0.04, 0.16, 6),
      new THREE.MeshStandardMaterial({ color: RISO_HEX.ink })
    );
    stem.position.y = 0.26;
    g.add(stem);
  } else if (hatId === 'crown') {
    const goldMat = new THREE.MeshStandardMaterial({
      color: 0xffd24c,
      roughness: 0.22,
      metalness: 0.62,
    });
    const crownBand = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.36, 0.24, 12), goldMat);
    crownBand.position.y = 0.14;
    maybeEdge(crownBand);
    g.add(crownBand);

    for (let i = 0; i < 6; i++) {
      const ang = (i / 6) * Math.PI * 2;
      const spike = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.28, 6), goldMat);
      spike.position.set(Math.sin(ang) * 0.34, 0.34, Math.cos(ang) * 0.34);
      maybeEdge(spike);
      g.add(spike);
    }

    const gem = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.09, 0),
      new THREE.MeshStandardMaterial({ color: RISO_HEX.pink, emissive: RISO_HEX.pink, emissiveIntensity: 0.35 })
    );
    gem.position.set(0, 0.16, 0.42);
    g.add(gem);
  } else if (hatId === 'antenna') {
    const pole = new THREE.Mesh(
      new THREE.CylinderGeometry(0.03, 0.04, 0.95, 8),
      new THREE.MeshStandardMaterial({ color: RISO_HEX.ink })
    );
    pole.position.y = 0.48;
    g.add(pole);

    const flag = new THREE.Mesh(
      new THREE.BoxGeometry(0.06, 0.34, 0.5),
      new THREE.MeshStandardMaterial({ color: RISO_HEX.pink, roughness: 0.45 })
    );
    flag.position.set(0, 0.78, -0.25);
    maybeEdge(flag);
    g.add(flag);
  }
  return g;
}
