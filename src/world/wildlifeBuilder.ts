import * as THREE from 'three';
import { POND_CENTER, POND_WATER_LEVEL, SCHOOL_HEIGHT, SCHOOL_POS, groundHeightAt } from './terrainMath';
import { RISO_HEX, addInkEdges } from './materials';

interface WalkingCow {
  group: THREE.Group;
  centerX: number;
  centerZ: number;
  angle: number;
  radius: number;
  speed: number;
}

interface SwimmingDuck {
  group: THREE.Group;
  angle: number;
  radius: number;
  speed: number;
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
}

export function buildWildlifeSystem(): WildlifeSystem {
  const group = new THREE.Group();
  const cows: WalkingCow[] = [];
  const ducks: SwimmingDuck[] = [];
  const birds: PaperBird[] = [];

  // 1. 5 Low-Poly Chianine Cows with Clown Hats grazing on meadows
  const cowZones: [number, number, number][] = [
    [-36, 42, 11],
    [34, 38, 12],
    [-48, -14, 10],
    [32, -10, 9],
    [-16, 62, 10],
  ];

  cowZones.forEach(([cx, cz, rad], idx) => {
    const cow = buildChianinaWithClownHat(idx);
    const y = groundHeightAt(cx + rad, cz);
    cow.position.set(cx + rad, y, cz);
    group.add(cow);
    cows.push({
      group: cow,
      centerX: cx,
      centerZ: cz,
      angle: idx * 1.3,
      radius: rad,
      speed: 0.18 + idx * 0.03,
    });
  });

  // 2. 4 Ducks swimming forward along natural wandering paths in the East Pond
  for (let i = 0; i < 4; i++) {
    const duck = buildPaperDuck();
    const angle = (i / 4) * Math.PI * 2;
    const radius = 5.5 + i * 2.4;
    duck.position.set(
      POND_CENTER.x + Math.cos(angle) * radius,
      POND_WATER_LEVEL + 0.08,
      POND_CENTER.z + Math.sin(angle) * radius
    );
    group.add(duck);
    ducks.push({
      group: duck,
      angle,
      radius,
      speed: 0.35 + i * 0.06,
      wobblePhase: i * 1.4,
    });
  }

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
    // Cows walk forward along circular meadow paths & stay grounded
    for (const c of cows) {
      c.angle += c.speed * dt;
      const nx = c.centerX + Math.cos(c.angle) * c.radius;
      const nz = c.centerZ + Math.sin(c.angle) * c.radius;
      const ny = groundHeightAt(nx, nz);
      const tx = c.centerX + Math.cos(c.angle + 0.05) * c.radius;
      const tz = c.centerZ + Math.sin(c.angle + 0.05) * c.radius;
      c.group.position.set(nx, ny + Math.abs(Math.sin(elapsed * 4 + c.angle)) * 0.06, nz);
      c.group.lookAt(tx, ny, tz);
    }

    // Ducks swim forward along undulating pond trajectories
    for (const d of ducks) {
      d.angle += d.speed * dt;
      const rMod = d.radius + Math.sin(elapsed * 0.7 + d.wobblePhase) * 2.2;
      const nx = POND_CENTER.x + Math.cos(d.angle) * rMod;
      const nz = POND_CENTER.z + Math.sin(d.angle) * rMod;
      const aheadAngle = d.angle + 0.08;
      const rAhead = d.radius + Math.sin((elapsed + 0.15) * 0.7 + d.wobblePhase) * 2.2;
      const tx = POND_CENTER.x + Math.cos(aheadAngle) * rAhead;
      const tz = POND_CENTER.z + Math.sin(aheadAngle) * rAhead;
      d.group.position.set(nx, POND_WATER_LEVEL + 0.05 + Math.sin(elapsed * 3 + d.wobblePhase) * 0.03, nz);
      d.group.lookAt(tx, POND_WATER_LEVEL + 0.05, tz);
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

  return { group, update };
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

function buildPaperDuck(): THREE.Group {
  const g = new THREE.Group();
  const body = new THREE.Mesh(
    new THREE.BoxGeometry(0.55, 0.35, 0.78),
    new THREE.MeshStandardMaterial({ color: RISO_HEX.paper, roughness: 0.7 })
  );
  body.position.y = 0.18;
  addInkEdges(body);
  g.add(body);

  const head = new THREE.Mesh(
    new THREE.BoxGeometry(0.32, 0.34, 0.32),
    new THREE.MeshStandardMaterial({ color: RISO_HEX.green, roughness: 0.65 })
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

  return g;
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
