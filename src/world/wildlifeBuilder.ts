import * as THREE from 'three';
import { ThemeStyle } from '../types/config';
import { POND_CENTER, POND_WATER_LEVEL, SCHOOL_HEIGHT, SCHOOL_POS, groundHeightAt } from './terrainMath';
import { RISO_HEX, addInkEdges } from './materials';

interface WalkingCow {
  group: THREE.Group;
  centerX: number;
  centerZ: number;
  angle: number;
  radius: number;
  speed: number;
  dodgeX: number;
  dodgeZ: number;
  dodgeVx: number;
  dodgeVz: number;
  hopY: number;
  hopVy: number;
  dodgeDecayTimer: number;
  bumpCooldown: number;
  worldX: number;
  worldZ: number;
  headingYaw: number;
}

interface SwimmingDuck {
  group: THREE.Group;
  x: number;
  z: number;
  yaw: number;
  targetX: number;
  targetZ: number;
  speed: number;
  turnRate: number;
  wobblePhase: number;
}

interface PaperBird {
  group: THREE.Group;
  leftWing: THREE.Mesh;
  rightWing: THREE.Mesh;
  angle: number;
  radius: number;
  altitude: number;
  speed: number;
  flapPhase: number;
}

export interface WildlifeSystem {
  group: THREE.Group;
  update: (dt: number, elapsed: number) => void;
  applyTheme: (theme: ThemeStyle) => void;
  getCowPositions: () => { x: number; z: number }[];
  getDuckPositions: () => { x: number; z: number }[];
  bumpCow: (
    index: number,
    carX: number,
    carZ: number,
    dropPoopChance?: number
  ) => { dodged: boolean; droppedPoop: boolean };
}

function pickPondTarget(margin = 4.2): { x: number; z: number } {
  const maxR = 14.5 - margin * 0.25;
  const r = Math.sqrt(Math.random()) * maxR;
  const a = Math.random() * Math.PI * 2;
  return {
    x: POND_CENTER.x + Math.cos(a) * r,
    z: POND_CENTER.z + Math.sin(a) * r,
  };
}

function normalizeAngle(rad: number): number {
  let a = rad;
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

export function buildWildlifeSystem(): WildlifeSystem {
  const group = new THREE.Group();
  const cows: WalkingCow[] = [];
  const ducks: SwimmingDuck[] = [];
  const birds: PaperBird[] = [];

  // 1. 6 Low-Poly Chianine Cows with Clown Hats grazing on meadows
  const cowZones: [number, number, number][] = [
    [-46, 48, 12],
    [42, 46, 12],
    [-64, -14, 11],
    [36, -6, 10],
    [-22, 86, 12],
    [88, 34, 11],
  ];

  cowZones.forEach(([cx, cz, rad], idx) => {
    const cow = buildChianinaWithClownHat(idx);
    const startX = cx + rad;
    const startZ = cz;
    const y = groundHeightAt(startX, startZ);
    cow.position.set(startX, y, startZ);
    group.add(cow);
    cows.push({
      group: cow,
      centerX: cx,
      centerZ: cz,
      angle: idx * 1.3,
      radius: rad,
      speed: 0.18 + idx * 0.03,
      dodgeX: 0,
      dodgeZ: 0,
      dodgeVx: 0,
      dodgeVz: 0,
      hopY: 0,
      hopVy: 0,
      dodgeDecayTimer: 0,
      bumpCooldown: 0,
      worldX: startX,
      worldZ: startZ,
      headingYaw: 0,
    });
  });

  // Pooled 3D Pink Spiral Poops (#FF48B0) dropped playfully behind bumped cows
  const POOP_POOL_CAP = 24;
  const poops: THREE.Group[] = [];
  for (let i = 0; i < POOP_POOL_CAP; i++) {
    const p = buildPinkSpiralPoop();
    p.visible = false;
    group.add(p);
    poops.push(p);
  }
  let poopCursor = 0;
  const spawnPinkPoop = (x: number, z: number) => {
    const p = poops[poopCursor];
    poopCursor = (poopCursor + 1) % POOP_POOL_CAP;
    p.position.set(x, groundHeightAt(x, z), z);
    p.rotation.y = Math.random() * Math.PI * 2;
    p.scale.setScalar(1.0);
    p.visible = true;
  };

  const duckHeadMats: THREE.MeshStandardMaterial[] = [];

  // 2. 4 Ducks swimming forward along fluid random wandering paths in the East Pond
  for (let i = 0; i < 4; i++) {
    const { group: duck, headMat } = buildPaperDuck();
    duckHeadMats.push(headMat);
    const angle = (i / 4) * Math.PI * 2 + 0.3;
    const radius = 4.5 + i * 2.1;
    const startX = POND_CENTER.x + Math.cos(angle) * radius;
    const startZ = POND_CENTER.z + Math.sin(angle) * radius;
    const firstTarget = pickPondTarget();
    const initialYaw = Math.atan2(firstTarget.x - startX, firstTarget.z - startZ);
    duck.position.set(startX, POND_WATER_LEVEL + 0.06, startZ);
    duck.rotation.y = initialYaw;
    group.add(duck);
    ducks.push({
      group: duck,
      x: startX,
      z: startZ,
      yaw: initialYaw,
      targetX: firstTarget.x,
      targetZ: firstTarget.z,
      speed: 1.55 + i * 0.22,
      turnRate: 1.45 + i * 0.15,
      wobblePhase: i * 1.4,
    });
  }

  // 2b. East Pond Easter Eggs: Shark Fin (visible 30% of cycle) & Loch Ness Monster (visible 5% of cycle)
  const { group: sharkFin, finMat: sharkFinMat } = buildPondSharkFin();
  sharkFin.position.set(POND_CENTER.x + 8, POND_WATER_LEVEL - 1.6, POND_CENTER.z);
  group.add(sharkFin);

  const {
    group: nessie,
    skinMat: nessieSkinMat,
    bellyMat: nessieBellyMat,
    hornMat: nessieHornMat,
  } = buildLochNessMonster();
  nessie.position.set(POND_CENTER.x - 5, POND_WATER_LEVEL - 2.6, POND_CENTER.z - 4);
  group.add(nessie);

  // 3. Flock of Paper Birds circling above the school
  for (let i = 0; i < 7; i++) {
    const { birdGroup, leftWing, rightWing } = buildPaperBird(i);
    const angle = (i / 7) * Math.PI * 2;
    const radius = 14 + (i % 3) * 5;
    const altitude = SCHOOL_HEIGHT + 16 + (i % 3) * 2.5;
    birdGroup.position.set(
      SCHOOL_POS.x + Math.cos(angle) * radius,
      altitude,
      SCHOOL_POS.z + Math.sin(angle) * radius
    );
    group.add(birdGroup);
    birds.push({
      group: birdGroup,
      leftWing,
      rightWing,
      angle,
      radius,
      altitude,
      speed: 0.42 + (i % 3) * 0.08,
      flapPhase: i * 0.9,
    });
  }

  const update = (dt: number, elapsed: number) => {
    // Cows walk forward along circular meadow paths, dodge cars with a startled hop, & stay grounded
    for (const c of cows) {
      c.bumpCooldown = Math.max(0, c.bumpCooldown - dt);
      c.dodgeDecayTimer = Math.max(0, c.dodgeDecayTimer - dt);

      c.angle += c.speed * dt;
      c.dodgeX += c.dodgeVx * dt;
      c.dodgeZ += c.dodgeVz * dt;
      const dampVel = Math.exp(-5.5 * dt);
      c.dodgeVx *= dampVel;
      c.dodgeVz *= dampVel;
      if (c.dodgeDecayTimer <= 0) {
        const recover = Math.exp(-1.5 * dt);
        c.dodgeX *= recover;
        c.dodgeZ *= recover;
      }

      if (c.hopY > 0 || c.hopVy > 0) {
        c.hopVy -= 16 * dt;
        c.hopY += c.hopVy * dt;
        if (c.hopY <= 0) {
          c.hopY = 0;
          c.hopVy = 0;
        }
      }

      const baseX = c.centerX + Math.cos(c.angle) * c.radius;
      const baseZ = c.centerZ + Math.sin(c.angle) * c.radius;
      const nx = baseX + c.dodgeX;
      const nz = baseZ + c.dodgeZ;
      const ny = groundHeightAt(nx, nz);
      const tx = c.centerX + Math.cos(c.angle + 0.05) * c.radius + c.dodgeX;
      const tz = c.centerZ + Math.sin(c.angle + 0.05) * c.radius + c.dodgeZ;
      c.worldX = nx;
      c.worldZ = nz;
      c.headingYaw = Math.atan2(tx - nx, tz - nz);
      c.group.position.set(
        nx,
        ny + c.hopY + Math.abs(Math.sin(elapsed * 4 + c.angle)) * 0.06,
        nz
      );
      c.group.lookAt(tx, ny + c.hopY, tz);
    }

    // Ducks swim forward smoothly toward fluid randomized pond waypoints
    for (const d of ducks) {
      const dx = d.targetX - d.x;
      const dz = d.targetZ - d.z;
      if (Math.hypot(dx, dz) < 2.2) {
        const next = pickPondTarget();
        d.targetX = next.x;
        d.targetZ = next.z;
      }

      const desiredYaw = Math.atan2(d.targetX - d.x, d.targetZ - d.z);
      const diff = normalizeAngle(desiredYaw - d.yaw);
      const maxStep = d.turnRate * dt;
      d.yaw = normalizeAngle(d.yaw + Math.max(-maxStep, Math.min(maxStep, diff)));

      // Subtle natural glide speed modulation + forward displacement along beak (+Z)
      const curSpeed = d.speed * (0.85 + 0.15 * Math.sin(elapsed * 1.8 + d.wobblePhase));
      d.x += Math.sin(d.yaw) * curSpeed * dt;
      d.z += Math.cos(d.yaw) * curSpeed * dt;

      // Soft containment inside pond basin
      const distFromCenter = Math.hypot(d.x - POND_CENTER.x, d.z - POND_CENTER.z);
      if (distFromCenter > 17.5) {
        const next = pickPondTarget(5);
        d.targetX = next.x;
        d.targetZ = next.z;
        const pull = 17.5 / distFromCenter;
        d.x = POND_CENTER.x + (d.x - POND_CENTER.x) * pull;
        d.z = POND_CENTER.z + (d.z - POND_CENTER.z) * pull;
      }

      const bob = Math.sin(elapsed * 3.4 + d.wobblePhase) * 0.03;
      const pitch = Math.sin(elapsed * 2.8 + d.wobblePhase) * 0.05;
      d.group.position.set(d.x, POND_WATER_LEVEL + 0.05 + bob, d.z);
      d.group.rotation.set(pitch, d.yaw, Math.sin(elapsed * 2.2 + d.wobblePhase) * 0.04);
    }

    // Shark Fin: cruises in an oval loop inside the East Pond, visible 30% of each 24s cycle (0..7.2s)
    const sharkCycle = elapsed % 24;
    if (sharkCycle < 7.2) {
      const emerge =
        sharkCycle < 0.9
          ? sharkCycle / 0.9
          : sharkCycle > 6.3
            ? Math.max(0, (7.2 - sharkCycle) / 0.9)
            : 1;
      const sAngle = elapsed * 0.72;
      const sx = POND_CENTER.x + Math.cos(sAngle) * 9.5;
      const sz = POND_CENTER.z + Math.sin(sAngle) * 6.8;
      const tx = POND_CENTER.x + Math.cos(sAngle + 0.08) * 9.5;
      const tz = POND_CENTER.z + Math.sin(sAngle + 0.08) * 6.8;
      sharkFin.visible = true;
      sharkFin.position.set(sx, POND_WATER_LEVEL - 1.15 + emerge * 1.12, sz);
      sharkFin.rotation.y = Math.atan2(tx - sx, tz - sz);
      sharkFin.rotation.z = Math.sin(elapsed * 5.0) * 0.08;
    } else {
      sharkFin.visible = false;
    }

    // Loch Ness Monster: peeks out cleanly for 5% of each 40s cycle (2.0s visible window)
    const nessieCycle = (elapsed + 9) % 40;
    if (nessieCycle < 2.0) {
      const pop = Math.sin((nessieCycle / 2.0) * Math.PI);
      const nx = POND_CENTER.x - 4.5 + Math.sin(elapsed * 0.4) * 2.5;
      const nz = POND_CENTER.z - 3.0 + Math.cos(elapsed * 0.35) * 2.0;
      nessie.visible = true;
      nessie.position.set(nx, POND_WATER_LEVEL - 2.2 + pop * 2.28, nz);
      nessie.rotation.y = Math.sin(elapsed * 1.4) * 0.35 + 0.6;
      nessie.rotation.x = Math.sin(elapsed * 3.8) * 0.08;
    } else {
      nessie.visible = false;
    }

    // Paper birds circle & flap wings over the school
    for (const b of birds) {
      b.angle += b.speed * dt;
      const nx = SCHOOL_POS.x + Math.cos(b.angle) * b.radius;
      const nz = SCHOOL_POS.z + Math.sin(b.angle) * b.radius;
      const ny = b.altitude + Math.sin(elapsed * 1.6 + b.flapPhase) * 1.1;
      const tx = SCHOOL_POS.x + Math.cos(b.angle + 0.08) * b.radius;
      const tz = SCHOOL_POS.z + Math.sin(b.angle + 0.08) * b.radius;
      b.group.position.set(nx, ny, nz);
      b.group.lookAt(tx, ny, tz);
      const flap = Math.sin(elapsed * 7.5 + b.flapPhase) * 0.55;
      b.leftWing.rotation.z = flap;
      b.rightWing.rotation.z = -flap;
    }
  };

  const bumpCow = (
    index: number,
    carX: number,
    carZ: number,
    dropPoopChance = 0.35
  ): { dodged: boolean; droppedPoop: boolean } => {
    const c = cows[index];
    if (!c || c.bumpCooldown > 0) {
      return { dodged: false, droppedPoop: false };
    }
    c.bumpCooldown = 1.1;
    c.dodgeDecayTimer = 2.2;

    let awayX = c.worldX - carX;
    let awayZ = c.worldZ - carZ;
    const len = Math.hypot(awayX, awayZ);
    if (len > 0.05) {
      awayX /= len;
      awayZ /= len;
    } else {
      awayX = Math.cos(c.headingYaw + Math.PI / 2);
      awayZ = Math.sin(c.headingYaw + Math.PI / 2);
    }

    // Add perpendicular sidestep so cow hops cleanly out of vehicle path
    const sideSign = index % 2 === 0 ? 1 : -1;
    const sidestepX = awayX * 0.72 - awayZ * 0.68 * sideSign;
    const sidestepZ = awayZ * 0.72 + awayX * 0.68 * sideSign;
    const sLen = Math.hypot(sidestepX, sidestepZ) || 1;
    c.dodgeVx = (sidestepX / sLen) * 8.4;
    c.dodgeVz = (sidestepZ / sLen) * 8.4;
    c.hopVy = 5.2;

    let droppedPoop = false;
    if (Math.random() < dropPoopChance) {
      const behindX = c.worldX - Math.sin(c.headingYaw) * 1.15;
      const behindZ = c.worldZ - Math.cos(c.headingYaw) * 1.15;
      spawnPinkPoop(behindX, behindZ);
      droppedPoop = true;
    }

    return { dodged: true, droppedPoop };
  };

  const applyTheme = (theme: ThemeStyle) => {
    const isRiso = theme === 'riso';
    sharkFinMat.color.setHex(isRiso ? RISO_HEX.ink : 0x3b4859);
    sharkFinMat.roughness = isRiso ? 0.72 : 0.42;

    nessieSkinMat.color.setHex(isRiso ? RISO_HEX.teal : 0x2b8a6e);
    nessieSkinMat.roughness = isRiso ? 0.72 : 0.52;
    nessieBellyMat.color.setHex(isRiso ? RISO_HEX.paper : 0xa7f3d0);
    nessieBellyMat.roughness = isRiso ? 0.75 : 0.62;
    nessieHornMat.color.setHex(isRiso ? RISO_HEX.yellow : 0xfaf7f0);
    nessieHornMat.roughness = isRiso ? 0.68 : 0.45;

    for (const mat of duckHeadMats) {
      mat.color.setHex(isRiso ? RISO_HEX.teal : RISO_HEX.green);
      mat.roughness = isRiso ? 0.72 : 0.65;
    }
  };

  return {
    group,
    update,
    applyTheme,
    getCowPositions: () => cows.map((c) => ({ x: c.worldX, z: c.worldZ })),
    getDuckPositions: () => ducks.map((d) => ({ x: d.x, z: d.z })),
    bumpCow,
  };
}

function buildPinkSpiralPoop(): THREE.Group {
  const g = new THREE.Group();
  const pinkMat = new THREE.MeshStandardMaterial({
    color: RISO_HEX.pink,
    roughness: 0.36,
    metalness: 0.05,
  });

  const baseCoil = new THREE.Mesh(new THREE.TorusGeometry(0.21, 0.085, 8, 16), pinkMat);
  baseCoil.rotation.x = Math.PI / 2;
  baseCoil.position.y = 0.085;
  addInkEdges(baseCoil);

  const midCoil = new THREE.Mesh(new THREE.TorusGeometry(0.135, 0.068, 8, 14), pinkMat);
  midCoil.rotation.x = Math.PI / 2;
  midCoil.position.y = 0.21;
  addInkEdges(midCoil);

  const topSwirl = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.19, 10), pinkMat);
  topSwirl.position.set(0.015, 0.34, 0);
  topSwirl.rotation.z = -0.14;
  addInkEdges(topSwirl);

  g.add(baseCoil, midCoil, topSwirl);
  return g;
}

function buildChianinaWithClownHat(idx: number): THREE.Group {
  const g = new THREE.Group();
  const whiteMat = new THREE.MeshStandardMaterial({ color: RISO_HEX.paper, roughness: 0.78 });
  const darkMat = new THREE.MeshStandardMaterial({ color: RISO_HEX.ink, roughness: 0.7 });
  const sandMat = new THREE.MeshStandardMaterial({ color: RISO_HEX.sand, roughness: 0.75 });

  // Torso
  const body = new THREE.Mesh(new THREE.BoxGeometry(1.15, 1.0, 2.0), whiteMat);
  body.position.set(0, 1.05, 0);
  addInkEdges(body);
  g.add(body);

  // 4 legs
  for (const [lx, lz] of [
    [-0.36, 0.65],
    [0.36, 0.65],
    [-0.36, -0.65],
    [0.36, -0.65],
  ]) {
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.62, 0.22), whiteMat);
    leg.position.set(lx, 0.31, lz);
    addInkEdges(leg);
    g.add(leg);
  }

  // Head + snout + horns
  const head = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.7, 0.75), whiteMat);
  head.position.set(0, 1.38, 1.2);
  addInkEdges(head);
  g.add(head);

  const snout = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.32, 0.28), sandMat);
  snout.position.set(0, 1.2, 1.62);
  addInkEdges(snout);
  g.add(snout);

  // Chameleon eyes (Pink & Blue!)
  const eyeL = new THREE.Mesh(
    new THREE.BoxGeometry(0.14, 0.14, 0.08),
    new THREE.MeshBasicMaterial({ color: RISO_HEX.blue })
  );
  eyeL.position.set(-0.24, 1.5, 1.58);
  g.add(eyeL);

  const eyeR = new THREE.Mesh(
    new THREE.BoxGeometry(0.14, 0.14, 0.08),
    new THREE.MeshBasicMaterial({ color: RISO_HEX.pink })
  );
  eyeR.position.set(0.24, 1.5, 1.58);
  g.add(eyeR);

  // Iconic Clown Hat on top of the Chianina head!
  const hatColors = [RISO_HEX.pink, RISO_HEX.blue, RISO_HEX.yellow, RISO_HEX.terracotta];
  const hat = new THREE.Mesh(
    new THREE.ConeGeometry(0.28, 0.58, 8),
    new THREE.MeshStandardMaterial({ color: hatColors[idx % hatColors.length], roughness: 0.45 })
  );
  hat.position.set(0, 2.0, 1.2);
  addInkEdges(hat);
  g.add(hat);

  const pom = new THREE.Mesh(
    new THREE.SphereGeometry(0.1, 8, 8),
    new THREE.MeshStandardMaterial({ color: RISO_HEX.yellow })
  );
  pom.position.set(0, 2.32, 1.2);
  g.add(pom);

  // Tiny tail
  const tail = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.6, 0.1), darkMat);
  tail.position.set(0, 0.95, -1.06);
  tail.rotation.x = 0.2;
  g.add(tail);

  return g;
}

function buildPaperDuck(): { group: THREE.Group; headMat: THREE.MeshStandardMaterial } {
  const g = new THREE.Group();
  const body = new THREE.Mesh(
    new THREE.BoxGeometry(0.55, 0.35, 0.78),
    new THREE.MeshStandardMaterial({ color: RISO_HEX.paper, roughness: 0.7 })
  );
  body.position.y = 0.18;
  addInkEdges(body);
  g.add(body);

  const headMat = new THREE.MeshStandardMaterial({ color: RISO_HEX.green, roughness: 0.65 });
  const head = new THREE.Mesh(
    new THREE.BoxGeometry(0.32, 0.34, 0.32),
    headMat
  );
  head.position.set(0, 0.42, 0.32);
  addInkEdges(head);
  g.add(head);

  const beak = new THREE.Mesh(
    new THREE.BoxGeometry(0.18, 0.1, 0.24),
    new THREE.MeshStandardMaterial({ color: RISO_HEX.yellow, roughness: 0.5 })
  );
  beak.position.set(0, 0.38, 0.54);
  addInkEdges(beak);
  g.add(beak);

  return { group: g, headMat };
}

function buildPaperBird(idx: number): {
  birdGroup: THREE.Group;
  leftWing: THREE.Mesh;
  rightWing: THREE.Mesh;
} {
  const birdGroup = new THREE.Group();
  const colors = [RISO_HEX.paper, RISO_HEX.pink, RISO_HEX.blue, RISO_HEX.yellow];
  const mat = new THREE.MeshStandardMaterial({
    color: colors[idx % colors.length],
    roughness: 0.6,
    side: THREE.DoubleSide,
  });

  const body = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.75, 4), mat);
  body.rotation.x = Math.PI / 2;
  addInkEdges(body);
  birdGroup.add(body);

  const wingGeo = new THREE.BoxGeometry(0.75, 0.04, 0.36);
  wingGeo.translate(0.38, 0, 0);
  const leftWing = new THREE.Mesh(wingGeo, mat);
  leftWing.position.set(0, 0, 0);
  addInkEdges(leftWing);
  birdGroup.add(leftWing);

  const rightWingGeo = new THREE.BoxGeometry(0.75, 0.04, 0.36);
  rightWingGeo.translate(-0.38, 0, 0);
  const rightWing = new THREE.Mesh(rightWingGeo, mat);
  rightWing.position.set(0, 0, 0);
  addInkEdges(rightWing);
  birdGroup.add(rightWing);

  return { birdGroup, leftWing, rightWing };
}

function buildPondSharkFin(): { group: THREE.Group; finMat: THREE.MeshStandardMaterial } {
  const g = new THREE.Group();
  const finMat = new THREE.MeshStandardMaterial({ color: 0x3b4859, roughness: 0.42 });
  const shape = new THREE.Shape();
  shape.moveTo(0, 0);
  shape.quadraticCurveTo(0.18, 0.85, -0.35, 1.18);
  shape.quadraticCurveTo(-0.38, 0.55, -0.78, 0);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, { depth: 0.12, bevelEnabled: false });
  geo.center();
  // Rotate so dorsal fin points forward along +Z
  const fin = new THREE.Mesh(geo, finMat);
  fin.rotation.y = Math.PI / 2;
  fin.position.y = 0.52;
  addInkEdges(fin, 26);
  g.add(fin);
  return { group: g, finMat };
}

function buildLochNessMonster(): {
  group: THREE.Group;
  skinMat: THREE.MeshStandardMaterial;
  bellyMat: THREE.MeshStandardMaterial;
  hornMat: THREE.MeshStandardMaterial;
} {
  const g = new THREE.Group();
  const skinMat = new THREE.MeshStandardMaterial({ color: 0x2b8a6e, roughness: 0.52 });
  const bellyMat = new THREE.MeshStandardMaterial({ color: 0xa7f3d0, roughness: 0.62 });
  const hornMat = new THREE.MeshStandardMaterial({ color: 0xfaf7f0, roughness: 0.45 });

  // S-curved neck tube rising out of the pond
  const neckCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, -0.45),
    new THREE.Vector3(0, 0.95, -0.15),
    new THREE.Vector3(0, 1.75, 0.2),
    new THREE.Vector3(0, 2.25, 0.02),
  ]);
  const neck = new THREE.Mesh(new THREE.TubeGeometry(neckCurve, 14, 0.24, 10, false), skinMat);
  addInkEdges(neck, 30);
  g.add(neck);

  const head = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.38, 0.72), skinMat);
  head.position.set(0, 2.34, 0.34);
  addInkEdges(head);
  g.add(head);

  const snout = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.16, 0.35), bellyMat);
  snout.position.set(0, 2.25, 0.66);
  addInkEdges(snout);
  g.add(snout);

  for (const sx of [-0.14, 0.14]) {
    const horn = new THREE.Mesh(new THREE.ConeGeometry(0.055, 0.26, 6), hornMat);
    horn.position.set(sx, 2.62, 0.18);
    addInkEdges(horn, 26);
    g.add(horn);
    const eye = new THREE.Mesh(
      new THREE.SphereGeometry(0.055, 6, 6),
      new THREE.MeshBasicMaterial({ color: RISO_HEX.yellow })
    );
    eye.position.set(sx * 1.4, 2.42, 0.56);
    g.add(eye);
  }

  // Trailing water hump behind neck
  const hump = new THREE.Mesh(new THREE.SphereGeometry(0.48, 12, 10, 0, Math.PI * 2, 0, Math.PI * 0.55), skinMat);
  hump.scale.set(0.72, 0.85, 1.35);
  hump.position.set(0, 0.05, -1.25);
  addInkEdges(hump, 28);
  g.add(hump);

  return { group: g, skinMat, bellyMat, hornMat };
}
