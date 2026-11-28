import * as THREE from 'three';
import * as CANNON from 'cannon-es';
import { PARKING_POS, SCHOOL_HEIGHT, SCHOOL_POS } from './terrainMath';
import {
  RISO_HEX,
  addInkEdges,
  createMvccaLogoTexture,
  createSchoolFacadeTexture,
} from './materials';
import { buildSoftTree } from './terrainBuilder';

export interface SchoolBuildResult {
  group: THREE.Group;
  colliders: CANNON.Body[];
  neonBannerMesh: THREE.Mesh;
}

/**
 * Rebuilds IIS Valdichiana (Sede di Chiusi) faithfully from the aerial & Street View photos:
 * - 3-story square cloister palazzo in warm tuff/paper (#EADBC0)
 * - Terracotta hipped roof (#E85D4A)
 * - Central tree-filled courtyard
 * - 4-story corner tower on the right (+X)
 * - Adjacent paved parking lot on the left (-X)
 * - White MVCCA top-floor pavilion with Pink/Blue off-register stripe + Logo on parking wall
 */
export function buildSchoolComplex(
  renderer: THREE.WebGLRenderer,
  isSoftwareGl: boolean
): SchoolBuildResult {
  const group = new THREE.Group();
  const colliders: CANNON.Body[] = [];
  const maxAniso = renderer.capabilities.getMaxAnisotropy();

  const facadeTex3Story = createSchoolFacadeTexture(3, 8, maxAniso);
  const facadeTexSide = createSchoolFacadeTexture(3, 4, maxAniso);
  const facadeTexTower = createSchoolFacadeTexture(4, 3, maxAniso);
  const logoTex = createMvccaLogoTexture(maxAniso);

  const wallMatLong = new THREE.MeshStandardMaterial({
    map: facadeTex3Story,
    roughness: 0.85,
  });
  const wallMatSide = new THREE.MeshStandardMaterial({
    map: facadeTexSide,
    roughness: 0.85,
  });
  const towerMat = new THREE.MeshStandardMaterial({
    map: facadeTexTower,
    roughness: 0.85,
  });
  const plainTuffMat = new THREE.MeshStandardMaterial({
    color: RISO_HEX.tuff,
    roughness: 0.88,
  });
  const roofMat = new THREE.MeshStandardMaterial({
    color: RISO_HEX.terracotta,
    roughness: 0.78,
  });

  const baseX = SCHOOL_POS.x;
  const baseY = SCHOOL_HEIGHT;
  const baseZ = SCHOOL_POS.z;

  // Stone hill retaining plinth around the building so it sits flush on the hill
  const plinth = new THREE.Mesh(
    new THREE.BoxGeometry(36, 3.0, 36),
    new THREE.MeshStandardMaterial({ color: 0xd5c4a1, roughness: 0.92 })
  );
  plinth.position.set(baseX, baseY - 1.5, baseZ);
  addInkEdges(plinth);
  group.add(plinth);

  // Cloister outer size: 32m x 32m, wing width: 7.5m, 3 stories height: 9.6m
  const wingH = 9.6;
  const wingLen = 32;
  const wingThick = 7.5;
  const halfSpan = (wingLen - wingThick) / 2; // 12.25

  const wings: [number, number, number, number, THREE.Material][] = [
    // North wing (front facing Via delle Fontanelle)
    [baseX, baseZ - halfSpan, wingLen, wingThick, wallMatLong],
    // South wing
    [baseX, baseZ + halfSpan, wingLen, wingThick, wallMatLong],
    // West wing (facing parking lot)
    [baseX - halfSpan, baseZ, wingThick, wingLen - wingThick * 2, wallMatSide],
    // East wing
    [baseX + halfSpan, baseZ, wingThick, wingLen - wingThick * 2, wallMatSide],
  ];

  for (const [wx, wz, sx, sz, wMat] of wings) {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(sx, wingH, sz), wMat);
    mesh.position.set(wx, baseY + wingH / 2, wz);
    mesh.castShadow = !isSoftwareGl;
    mesh.receiveShadow = !isSoftwareGl;
    addInkEdges(mesh);
    group.add(mesh);

    // Physics box collider for each wing
    const body = new CANNON.Body({ mass: 0, type: CANNON.Body.STATIC });
    body.addShape(new CANNON.Box(new CANNON.Vec3(sx / 2, wingH / 2, sz / 2)));
    body.position.set(wx, baseY + wingH / 2, wz);
    colliders.push(body);
  }

  // Terracotta pitched roofs on the 4 cloister wings
  const roofN = new THREE.Mesh(new THREE.BoxGeometry(wingLen + 1.0, 1.3, wingThick + 0.8), roofMat);
  roofN.position.set(baseX, baseY + wingH + 0.65, baseZ - halfSpan);
  addInkEdges(roofN);
  group.add(roofN);

  const roofS = new THREE.Mesh(new THREE.BoxGeometry(wingLen + 1.0, 1.3, wingThick + 0.8), roofMat);
  roofS.position.set(baseX, baseY + wingH + 0.65, baseZ + halfSpan);
  addInkEdges(roofS);
  group.add(roofS);

  const roofW = new THREE.Mesh(new THREE.BoxGeometry(wingThick + 0.8, 1.3, wingLen + 1.0), roofMat);
  roofW.position.set(baseX - halfSpan, baseY + wingH + 0.65, baseZ);
  addInkEdges(roofW);
  group.add(roofW);

  const roofE = new THREE.Mesh(new THREE.BoxGeometry(wingThick + 0.8, 1.3, wingLen + 1.0), roofMat);
  roofE.position.set(baseX + halfSpan, baseY + wingH + 0.65, baseZ);
  addInkEdges(roofE);
  group.add(roofE);

  // 4-story Corner Tower on the right (North-East corner matching Street View photo)
  const towerW = 8.4;
  const towerH = 13.2;
  const towerX = baseX + halfSpan + 1.2;
  const towerZ = baseZ - halfSpan - 0.6;
  const tower = new THREE.Mesh(new THREE.BoxGeometry(towerW, towerH, towerW), towerMat);
  tower.position.set(towerX, baseY + towerH / 2, towerZ);
  tower.castShadow = !isSoftwareGl;
  addInkEdges(tower);
  group.add(tower);

  const towerRoof = new THREE.Mesh(new THREE.ConeGeometry(towerW * 0.78, 2.2, 4), roofMat);
  towerRoof.rotation.y = Math.PI / 4;
  towerRoof.position.set(towerX, baseY + towerH + 1.1, towerZ);
  addInkEdges(towerRoof);
  group.add(towerRoof);

  // Lower Entrance Wing + external stair ramp on the front-left matching Street View photo
  const entryWing = new THREE.Mesh(new THREE.BoxGeometry(10, 3.6, 5.5), plainTuffMat);
  entryWing.position.set(baseX - 9, baseY + 1.8, baseZ - halfSpan - 4.8);
  addInkEdges(entryWing);
  group.add(entryWing);

  // Courtyard inner greenery (4 soft multi-sphere trees, NO ink edges!)
  const courtyardOffsets: [number, number][] = [
    [-4, -4],
    [4, -3],
    [-3, 4],
    [4, 4],
  ];
  for (const [cx, cz] of courtyardOffsets) {
    const t = buildSoftTree(1.05);
    t.position.set(baseX + cx, baseY, baseZ + cz);
    group.add(t);
  }

  // White MVCCA Top-Floor Pavilion ("ultimo piano") on top of the West/Front wing
  const pavW = 14.5;
  const pavH = 3.2;
  const pavD = 6.2;
  const pavX = baseX - 8.2;
  const pavY = baseY + wingH + 1.3 + pavH / 2;
  const pavZ = baseZ - halfSpan + 0.2;

  const pavilion = new THREE.Mesh(
    new THREE.BoxGeometry(pavW, pavH, pavD),
    new THREE.MeshStandardMaterial({ color: RISO_HEX.paper, roughness: 0.6 })
  );
  pavilion.position.set(pavX, pavY, pavZ);
  addInkEdges(pavilion);
  group.add(pavilion);

  // Off-register Pink & Blue Risograph stripes on the MVCCA Pavilion
  const pinkBand = new THREE.Mesh(
    new THREE.BoxGeometry(pavW + 0.3, 0.55, pavD + 0.3),
    new THREE.MeshStandardMaterial({
      color: RISO_HEX.pink,
      emissive: RISO_HEX.pink,
      emissiveIntensity: 0.2,
      roughness: 0.4,
    })
  );
  pinkBand.position.set(pavX - 0.15, pavY + 0.6, pavZ + 0.15);
  group.add(pinkBand);

  const blueBand = new THREE.Mesh(
    new THREE.BoxGeometry(pavW + 0.3, 0.45, pavD + 0.3),
    new THREE.MeshStandardMaterial({
      color: RISO_HEX.blue,
      emissive: RISO_HEX.blue,
      emissiveIntensity: 0.2,
      roughness: 0.4,
    })
  );
  blueBand.position.set(pavX + 0.15, pavY - 0.5, pavZ - 0.15);
  group.add(blueBand);

  // MVCCA Logo mounted prominently on the parking-facing (-X) school wall
  const logoSign = new THREE.Mesh(
    new THREE.BoxGeometry(0.3, 4.6, 9.2),
    new THREE.MeshStandardMaterial({
      map: logoTex,
      roughness: 0.5,
      emissive: 0xffffff,
      emissiveMap: logoTex,
      emissiveIntensity: 0.15,
    })
  );
  logoSign.position.set(baseX - wingLen / 2 - 0.25, baseY + 5.6, baseZ - 2);
  addInkEdges(logoSign);
  group.add(logoSign);

  // Adjacent Paved Parking Lot on the left (-30, 11.5, -46)
  const lotW = 24;
  const lotD = 28;
  const lotMesh = new THREE.Mesh(
    new THREE.BoxGeometry(lotW, 0.2, lotD),
    new THREE.MeshStandardMaterial({ color: 0x3b3f4b, roughness: 0.88 })
  );
  lotMesh.position.set(PARKING_POS.x, baseY + 0.05, PARKING_POS.z);
  lotMesh.receiveShadow = !isSoftwareGl;
  addInkEdges(lotMesh);
  group.add(lotMesh);

  // Crisp parking bay markings
  const stripeMat = new THREE.MeshBasicMaterial({ color: RISO_HEX.paper });
  for (let i = -2; i <= 2; i++) {
    const line = new THREE.Mesh(new THREE.BoxGeometry(4.2, 0.04, 0.22), stripeMat);
    line.position.set(PARKING_POS.x - 7.5, baseY + 0.17, PARKING_POS.z + i * 4.2);
    group.add(line);
  }

  // Glowing parking-zone archway / totem "ULTIMO PIANO MVCCA"
  const totem = new THREE.Mesh(
    new THREE.BoxGeometry(0.6, 3.8, 2.2),
    new THREE.MeshStandardMaterial({ color: RISO_HEX.pink, roughness: 0.4 })
  );
  totem.position.set(baseX - wingLen / 2 - 2.2, baseY + 1.9, baseZ + 8);
  addInkEdges(totem);
  group.add(totem);

  return { group, colliders, neonBannerMesh: pinkBand };
}
