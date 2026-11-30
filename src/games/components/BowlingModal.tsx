import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import * as CANNON from 'cannon-es';
import { Coins, RotateCcw, Sparkles, Trophy, Users, Bot, X } from 'lucide-react';
import { ThemeStyle } from '../../types/config';
import {
  BOWLING_BET_COST,
  BOWLING_TOTAL_FRAMES,
  calculateBowlingBallLaunch,
  calculateBowlingPayout,
  computeBowlingScoreboard,
  formatBowlingRollMarks,
  isBowlingFrameComplete,
  shouldResetBowlingPinsForNextRoll,
} from '../gameLogic';
import { audioSynth } from '../../world/audioSynth';

interface Props {
  themeStyle: ThemeStyle;
  coins: number;
  onSpendCoins: (amount: number) => boolean;
  onAddCoins: (amount: number) => void;
  onClose: () => void;
}

type ThrowPhase = 'aim' | 'power' | 'rolling' | 'ai_wait' | 'finished';

interface PinEntity {
  id: number;
  mesh: THREE.Group;
  body: CANNON.Body;
  initPos: CANNON.Vec3;
  standing: boolean;
}

function detectSoftwareGl(gl: WebGLRenderingContext | WebGL2RenderingContext): boolean {
  try {
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    if (ext) {
      const r = String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) || '');
      if (/swiftshader|llvmpipe|software/i.test(r)) return true;
    }
  } catch {
    // ignore
  }
  return false;
}

function createBowlingBackdropTexture(isRiso: boolean): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 192;
  const ctx = c.getContext('2d');
  if (ctx) {
    ctx.fillStyle = isRiso ? '#181818' : '#252B3B';
    ctx.fillRect(0, 0, c.width, c.height);
    ctx.strokeStyle = isRiso ? '#FF48B0' : '#FFB511';
    ctx.lineWidth = 8;
    ctx.strokeRect(10, 10, c.width - 20, c.height - 20);
    ctx.fillStyle = '#FAF7F0';
    ctx.font = '900 40px "PP Mori", Manrope, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('BOWLING TIPOGRAFICO', c.width / 2, 76);
    ctx.fillStyle = isRiso ? '#FFB511' : '#E85D4A';
    ctx.font = '800 22px "PP Mori", Manrope, sans-serif';
    ctx.fillText('MVCCA · 3 FRAME · STRIKE & SPARE', c.width / 2, 132);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export const BowlingModal: React.FC<Props> = ({
  themeStyle,
  coins,
  onSpendCoins,
  onAddCoins,
  onClose,
}) => {
  const isRiso = themeStyle === 'riso';
  const mountRef = useRef<HTMLDivElement | null>(null);

  const [opponentMode, setOpponentMode] = useState<'bot' | '2p'>('bot');
  const [betActive, setBetActive] = useState(false);
  const [matchStarted, setMatchStarted] = useState(false);

  // [player0Frames, player1Frames]
  const [frames, setFrames] = useState<[number[][], number[][]]>([
    [[], [], []],
    [[], [], []],
  ]);
  const [activePlayer, setActivePlayer] = useState<0 | 1>(0);
  const [activeFrameIdx, setActiveFrameIdx] = useState(0);
  const [phase, setPhase] = useState<ThrowPhase>('aim');
  const [statusBanner, setStatusBanner] = useState<string>(
    'Step 1: Fissa direzione ed effetto curva (Clicca o [Spazio])!'
  );
  const [highlightCallout, setHighlightCallout] = useState<string | null>(null);
  const [coinsAwarded, setCoinsAwarded] = useState<number>(0);

  // UI oscillating bars (throttled/synced via refs + RAF)
  const [aimUi, setAimUi] = useState(0); // -1..1
  const [powerUi, setPowerUi] = useState(0.5); // 0..1

  const aimRef = useRef(0);
  const aimDirRef = useRef(1);
  const powerRef = useRef(0.5);
  const powerDirRef = useRef(1);
  const lockedAimRef = useRef(0);

  const phaseRef = useRef<ThrowPhase>('aim');
  phaseRef.current = phase;
  const activePlayerRef = useRef<0 | 1>(0);
  activePlayerRef.current = activePlayer;
  const activeFrameRef = useRef(0);
  activeFrameRef.current = activeFrameIdx;
  const framesRef = useRef(frames);
  framesRef.current = frames;
  const opponentModeRef = useRef(opponentMode);
  opponentModeRef.current = opponentMode;
  const betActiveRef = useRef(betActive);
  betActiveRef.current = betActive;
  const matchStartedRef = useRef(matchStarted);
  matchStartedRef.current = matchStarted;

  // Imperative 3D physics controller refs
  const simApiRef = useRef<{
    launchBall: (aimNorm: number, power01: number) => void;
    preparePins: (resetAll: boolean) => void;
    updateAimGuide: (aimNorm: number, visible: boolean) => void;
  } | null>(null);

  const p1Score = useMemo(() => computeBowlingScoreboard(frames[0]), [frames]);
  const p2Score = useMemo(() => computeBowlingScoreboard(frames[1]), [frames]);

  const p2Label = opponentMode === 'bot' ? 'Bot MVCCA' : 'Giocatore 2';

  const resolveRollResult = useCallback(
    (knockedThisRoll: number) => {
      const pIdx = activePlayerRef.current;
      const fIdx = activeFrameRef.current;
      const nextFrames: [number[][], number[][]] = [
        framesRef.current[0].map((r) => [...r]),
        framesRef.current[1].map((r) => [...r]),
      ];

      // Clamp pins knocked to remaining pins if not a reset
      const currentRolls = nextFrames[pIdx][fIdx];
      let maxPossible = 10;
      if (fIdx < BOWLING_TOTAL_FRAMES - 1 && currentRolls.length === 1) {
        maxPossible = Math.max(0, 10 - currentRolls[0]);
      } else if (fIdx === BOWLING_TOTAL_FRAMES - 1) {
        if (currentRolls.length === 1 && currentRolls[0] < 10) {
          maxPossible = Math.max(0, 10 - currentRolls[0]);
        } else if (
          currentRolls.length === 2 &&
          currentRolls[0] === 10 &&
          currentRolls[1] < 10
        ) {
          maxPossible = Math.max(0, 10 - currentRolls[1]);
        }
      }
      const cleanKnocked = Math.min(maxPossible, Math.max(0, knockedThisRoll));
      currentRolls.push(cleanKnocked);
      setFrames(nextFrames);

      const playerName =
        pIdx === 0 ? 'Giocatore 1' : opponentModeRef.current === 'bot' ? 'Bot MVCCA' : 'Giocatore 2';

      // Callout badge for Strike / Spare / Gutter
      const isStrikeRoll =
        cleanKnocked === 10 &&
        (currentRolls.length === 1 ||
          (fIdx === BOWLING_TOTAL_FRAMES - 1 &&
            ((currentRolls.length === 2 && currentRolls[0] === 10) ||
              (currentRolls.length === 3 &&
                (currentRolls[1] === 10 || currentRolls[0] + currentRolls[1] === 10)))));
      const isSpareRoll =
        !isStrikeRoll &&
        ((currentRolls.length === 2 && currentRolls[0] < 10 && currentRolls[0] + currentRolls[1] === 10) ||
          (fIdx === BOWLING_TOTAL_FRAMES - 1 &&
            currentRolls.length === 3 &&
            currentRolls[0] === 10 &&
            currentRolls[1] < 10 &&
            currentRolls[1] + currentRolls[2] === 10));

      if (isStrikeRoll) {
        setHighlightCallout(`🎳 STRIKE di ${playerName}!`);
        audioSynth.playFanfare();
      } else if (isSpareRoll) {
        setHighlightCallout(`✨ SPARE di ${playerName}!`);
        audioSynth.playTone(620, 0.16, 'triangle', 0.11);
      } else if (cleanKnocked === 0) {
        setHighlightCallout(`Canalina! 0 birilli per ${playerName}`);
      } else {
        setHighlightCallout(`${playerName} abbatte ${cleanKnocked} birill${cleanKnocked === 1 ? 'o' : 'i'}!`);
      }

      const frameDone = isBowlingFrameComplete(currentRolls, fIdx);
      const resetAllPins = shouldResetBowlingPinsForNextRoll(currentRolls, fIdx);

      // Determine next turn
      let nextPlayer: 0 | 1 = pIdx;
      let nextFrame = fIdx;
      if (frameDone) {
        if (pIdx === 0) {
          nextPlayer = 1;
        } else {
          nextPlayer = 0;
          nextFrame = fIdx + 1;
        }
      }

      if (nextFrame >= BOWLING_TOTAL_FRAMES) {
        // Match complete!
        const s1 = computeBowlingScoreboard(nextFrames[0]).total;
        const s2 = computeBowlingScoreboard(nextFrames[1]).total;
        const payout = calculateBowlingPayout(
          s1,
          s2,
          opponentModeRef.current,
          betActiveRef.current
        );
        setCoinsAwarded(payout.coinsAwarded);
        if (payout.coinsAwarded > 0) {
          onAddCoins(payout.coinsAwarded);
          audioSynth.playCoinClink(1.3);
        }
        if (payout.winner === 'p1') {
          setStatusBanner(`🏆 Vince Giocatore 1 (${s1} vs ${s2})! +${payout.coinsAwarded} Monete`);
          audioSynth.playFanfare();
        } else if (payout.winner === 'p2') {
          const wName = opponentModeRef.current === 'bot' ? 'Bot MVCCA' : 'Giocatore 2';
          setStatusBanner(
            payout.coinsAwarded > 0
              ? `🏆 Vince ${wName} (${s2} vs ${s1})! +${payout.coinsAwarded} Monete`
              : `🤖 Vince ${wName} (${s2} vs ${s1})! Ritenta la rivincita.`
          );
        } else {
          setStatusBanner(`🤝 Pareggio (${s1} - ${s2})! Rimborso +${payout.coinsAwarded} Monete`);
        }
        setPhase('finished');
        return;
      }

      // Advance to next throw
      setActivePlayer(nextPlayer);
      setActiveFrameIdx(nextFrame);
      simApiRef.current?.preparePins(resetAllPins);

      if (nextPlayer === 1 && opponentModeRef.current === 'bot') {
        setPhase('ai_wait');
        setStatusBanner('🤖 Bot MVCCA prende la mira sulla pista...');
      } else {
        setPhase('aim');
        const nextName = nextPlayer === 0 ? 'Giocatore 1' : 'Giocatore 2';
        setStatusBanner(`${nextName} · Frame ${nextFrame + 1}: Fissa la direzione [Spazio]`);
      }
    },
    [onAddCoins]
  );

  const resolveRollRef = useRef(resolveRollResult);
  resolveRollRef.current = resolveRollResult;

  // Mount isolated 3D Bowling Lane + cannon-es Physics
  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const width = container.clientWidth || 680;
    const height = container.clientHeight || 340;
    const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    const gl = renderer.getContext();
    const isSoftwareGl = detectSoftwareGl(gl);

    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.setSize(width, height);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(isRiso ? '#FAF7F0' : '#DCE9F2');
    scene.fog = new THREE.Fog(isRiso ? '#FAF7F0' : '#DCE9F2', 22, 46);

    const camera = new THREE.PerspectiveCamera(48, width / height, 0.1, 80);
    camera.position.set(0, 2.25, 13.3);
    camera.lookAt(0, 0.35, 1.5);

    const hemi = new THREE.HemisphereLight('#FFFDF7', isRiso ? '#D9D2C5' : '#6A7B8C', 1.15);
    scene.add(hemi);
    const keyLight = new THREE.DirectionalLight('#FFF6E3', 1.25);
    keyLight.position.set(5, 11, 8);
    scene.add(keyLight);

    // Grounded Alley Deck Floor
    const deckFloor = new THREE.Mesh(
      new THREE.PlaneGeometry(36, 36),
      new THREE.MeshStandardMaterial({
        color: isRiso ? '#EAE3D2' : '#B7C4D0',
        roughness: 0.85,
      })
    );
    deckFloor.rotation.x = -Math.PI / 2;
    deckFloor.position.set(0, -0.27, 0);
    scene.add(deckFloor);

    // Bowling Lane Visuals
    const laneMat = new THREE.MeshStandardMaterial({
      color: isRiso ? '#EFE0BE' : '#D9A76A',
      roughness: 0.42,
    });
    const laneMesh = new THREE.Mesh(new THREE.BoxGeometry(2.7, 0.24, 19.5), laneMat);
    laneMesh.position.set(0, -0.12, 0.5);
    scene.add(laneMesh);

    if (isRiso) {
      laneMesh.add(
        new THREE.LineSegments(
          new THREE.EdgesGeometry(laneMesh.geometry),
          new THREE.LineBasicMaterial({ color: '#181818' })
        )
      );
    }

    // Lane stripes + foul line + guide arrows
    const foulLine = new THREE.Mesh(
      new THREE.BoxGeometry(2.72, 0.015, 0.1),
      new THREE.MeshBasicMaterial({ color: isRiso ? '#FF48B0' : '#E85D4A' })
    );
    foulLine.position.set(0, 0.008, 6.2);
    scene.add(foulLine);

    // Guide planks & pocket target chevrons
    for (let i = -3; i <= 3; i++) {
      const strip = new THREE.Mesh(
        new THREE.BoxGeometry(0.03, 0.008, 15.5),
        new THREE.MeshBasicMaterial({ color: i === 0 ? '#0078BF' : '#181818', transparent: true, opacity: i === 0 ? 0.35 : 0.12 })
      );
      strip.position.set(i * 0.32, 0.005, -0.5);
      scene.add(strip);
    }

    // Gutters + side bumpers
    const gutterMat = new THREE.MeshStandardMaterial({
      color: isRiso ? '#181818' : '#252B3B',
      roughness: 0.75,
    });
    const railMat = new THREE.MeshStandardMaterial({
      color: isRiso ? '#0078BF' : '#E85D4A',
      roughness: 0.45,
    });
    [-1.58, 1.58].forEach((gx) => {
      const gutter = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.18, 19.5), gutterMat);
      gutter.position.set(gx, -0.18, 0.5);
      scene.add(gutter);

      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.5, 19.5), railMat);
      rail.position.set(gx + (gx < 0 ? -0.26 : 0.26), 0.14, 0.5);
      scene.add(rail);
    });

    // Backboard sign
    const signTex = createBowlingBackdropTexture(isRiso);
    const backboard = new THREE.Mesh(
      new THREE.BoxGeometry(4.4, 1.65, 0.3),
      new THREE.MeshStandardMaterial({ map: signTex, roughness: 0.5 })
    );
    backboard.position.set(0, 1.85, -9.2);
    scene.add(backboard);

    const pitWall = new THREE.Mesh(
      new THREE.BoxGeometry(4.4, 1.0, 0.3),
      gutterMat
    );
    pitWall.position.set(0, 0.5, -9.2);
    scene.add(pitWall);

    // Aim Guide Line + Arrow on lane
    const guideGroup = new THREE.Group();
    const guideArrow = new THREE.Mesh(
      new THREE.ConeGeometry(0.18, 0.55, 8),
      new THREE.MeshBasicMaterial({ color: isRiso ? '#FF48B0' : '#FFB511' })
    );
    guideArrow.rotation.x = -Math.PI / 2;
    guideArrow.position.set(0, 0.14, 5.2);
    guideGroup.add(guideArrow);

    const guideDots: THREE.Mesh[] = [];
    const dotGeo = new THREE.SphereGeometry(0.06, 8, 8);
    const dotMat = new THREE.MeshBasicMaterial({ color: isRiso ? '#0078BF' : '#E85D4A' });
    for (let i = 0; i < 12; i++) {
      const d = new THREE.Mesh(dotGeo, dotMat);
      guideDots.push(d);
      guideGroup.add(d);
    }
    scene.add(guideGroup);

    // Physics World
    const world = new CANNON.World({ gravity: new CANNON.Vec3(0, -9.82, 0) });
    world.allowSleep = true;
    const lanePhysMat = new CANNON.Material('lane');
    const ballPhysMat = new CANNON.Material('ball');
    const pinPhysMat = new CANNON.Material('pin');
    world.addContactMaterial(
      new CANNON.ContactMaterial(lanePhysMat, ballPhysMat, { friction: 0.08, restitution: 0.1 })
    );
    world.addContactMaterial(
      new CANNON.ContactMaterial(lanePhysMat, pinPhysMat, { friction: 0.42, restitution: 0.25 })
    );
    world.addContactMaterial(
      new CANNON.ContactMaterial(ballPhysMat, pinPhysMat, { friction: 0.25, restitution: 0.55 })
    );

    const floorBody = new CANNON.Body({ mass: 0, material: lanePhysMat });
    floorBody.addShape(new CANNON.Box(new CANNON.Vec3(2.2, 0.5, 11)));
    floorBody.position.set(0, -0.5, 0);
    world.addBody(floorBody);

    [-1.76, 1.76].forEach((wx) => {
      const wall = new CANNON.Body({ mass: 0, material: lanePhysMat });
      wall.addShape(new CANNON.Box(new CANNON.Vec3(0.2, 0.8, 11)));
      wall.position.set(wx, 0.4, 0);
      world.addBody(wall);
    });

    const backWallBody = new CANNON.Body({ mass: 0, material: lanePhysMat });
    backWallBody.addShape(new CANNON.Box(new CANNON.Vec3(2.4, 1.5, 0.25)));
    backWallBody.position.set(0, 1.0, -9.1);
    world.addBody(backWallBody);

    // Composite 3D Bowling Ball (hull + stripe + 3 finger holes)
    const ballGroup = new THREE.Group();
    const ballCore = new THREE.Mesh(
      new THREE.SphereGeometry(0.34, 24, 18),
      new THREE.MeshStandardMaterial({
        color: isRiso ? '#FF48B0' : '#E85D4A',
        roughness: 0.25,
        metalness: 0.15,
      })
    );
    const ballBand = new THREE.Mesh(
      new THREE.TorusGeometry(0.335, 0.025, 8, 28),
      new THREE.MeshBasicMaterial({ color: '#FAF7F0' })
    );
    const holeMat = new THREE.MeshBasicMaterial({ color: '#181818' });
    [
      [0.08, 0.31, 0.06],
      [-0.08, 0.31, 0.06],
      [0, 0.3, -0.09],
    ].forEach(([hx, hy, hz]) => {
      const hole = new THREE.Mesh(new THREE.SphereGeometry(0.042, 8, 8), holeMat);
      hole.position.set(hx, hy, hz);
      ballGroup.add(hole);
    });
    ballGroup.add(ballCore, ballBand);
    scene.add(ballGroup);

    const ballShadow = new THREE.Mesh(
      new THREE.CircleGeometry(0.34, 16),
      new THREE.MeshBasicMaterial({ color: '#181818', transparent: true, opacity: 0.32, depthWrite: false })
    );
    ballShadow.rotation.x = -Math.PI / 2;
    ballShadow.position.set(0, 0.015, 7.6);
    scene.add(ballShadow);

    const ballBody = new CANNON.Body({
      mass: 7.5,
      material: ballPhysMat,
      shape: new CANNON.Sphere(0.34),
      position: new CANNON.Vec3(0, 0.35, 7.6),
      linearDamping: 0.04,
      angularDamping: 0.06,
    });
    ballBody.sleep();
    world.addBody(ballBody);

    ballBody.addEventListener('collide', (ev: { body: CANNON.Body }) => {
      if (ev.body.mass > 0.5) {
        audioSynth.playPlasticClack();
      }
    });

    // 10 Composite Pins
    const pinGeo = new THREE.CylinderGeometry(0.14, 0.23, 1.18, 12);
    const pinMat = new THREE.MeshStandardMaterial({ color: '#FAF7F0', roughness: 0.38 });
    const collarMat = new THREE.MeshBasicMaterial({ color: isRiso ? '#FF48B0' : '#E85D4A' });
    const pinOffsets: [number, number][] = [
      [0, 0],
      [-0.44, -0.72],
      [0.44, -0.72],
      [-0.88, -1.44],
      [0, -1.44],
      [0.88, -1.44],
      [-1.32, -2.16],
      [-0.44, -2.16],
      [0.44, -2.16],
      [1.32, -2.16],
    ];

    const pins: PinEntity[] = pinOffsets.map(([ox, oz], idx) => {
      const px = ox;
      const py = 0.6;
      const pz = -5.6 + oz;
      const pinMesh = new THREE.Group();
      const bodyMesh = new THREE.Mesh(pinGeo, pinMat);
      const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.165, 0.175, 0.14, 12), collarMat);
      collar.position.y = 0.24;
      const topKnob = new THREE.Mesh(new THREE.SphereGeometry(0.135, 10, 8), pinMat);
      topKnob.position.y = 0.55;
      pinMesh.add(bodyMesh, collar, topKnob);
      if (isRiso) {
        bodyMesh.add(
          new THREE.LineSegments(
            new THREE.EdgesGeometry(pinGeo, 25),
            new THREE.LineBasicMaterial({ color: '#181818' })
          )
        );
      }
      pinMesh.position.set(px, py, pz);
      scene.add(pinMesh);

      const pinBody = new CANNON.Body({
        mass: 1.35,
        material: pinPhysMat,
        shape: new CANNON.Cylinder(0.15, 0.23, 1.18, 8),
        position: new CANNON.Vec3(px, py, pz),
        linearDamping: 0.18,
        angularDamping: 0.22,
      });
      pinBody.addEventListener('collide', (ev: { body: CANNON.Body }) => {
        if (ev.body.mass > 0.5) {
          audioSynth.playPlasticClack();
        }
      });
      world.addBody(pinBody);

      return {
        id: idx,
        mesh: pinMesh,
        body: pinBody,
        initPos: new CANNON.Vec3(px, py, pz),
        standing: true,
      };
    });

    let activeCurveAccel = 0;
    let isRolling = false;
    let rollElapsed = 0;
    let frameReqId = 0;
    let disposed = false;

    const preparePins = (resetAll: boolean) => {
      pins.forEach((p) => {
        if (resetAll) {
          p.standing = true;
          p.mesh.visible = true;
          p.body.collisionResponse = true;
          p.body.mass = 1.35;
          p.body.updateMassProperties();
          p.body.position.copy(p.initPos);
          p.body.quaternion.set(0, 0, 0, 1);
          p.body.velocity.setZero();
          p.body.angularVelocity.setZero();
          p.body.wakeUp();
        } else if (!p.standing) {
          // Clear knocked pin away between Throw 1 and Throw 2
          p.mesh.visible = false;
          p.body.collisionResponse = false;
          p.body.position.set(0, -10, 0);
          p.body.velocity.setZero();
          p.body.angularVelocity.setZero();
          p.body.sleep();
        } else {
          // Re-stabilize standing pin slightly
          p.body.velocity.setZero();
          p.body.angularVelocity.setZero();
        }
      });

      // Reset ball to start
      ballBody.position.set(0, 0.35, 7.6);
      ballBody.quaternion.set(0, 0, 0, 1);
      ballBody.velocity.setZero();
      ballBody.angularVelocity.setZero();
      ballBody.sleep();
      ballGroup.position.set(0, 0.35, 7.6);
      ballGroup.quaternion.set(0, 0, 0, 1);
    };

    const updateAimGuide = (aimNorm: number, visible: boolean) => {
      guideGroup.visible = visible;
      if (!visible) return;
      const launch = calculateBowlingBallLaunch(aimNorm, 0.85);
      ballBody.position.x = launch.startX;
      ballGroup.position.x = launch.startX;
      guideArrow.position.set(launch.startX, 0.14, 6.1);
      guideArrow.rotation.z = -aimNorm * 0.18;

      for (let i = 0; i < guideDots.length; i++) {
        const t = (i + 1) * 0.065;
        const x = launch.startX + launch.vx * t + 0.5 * launch.curveAccelX * t * t;
        const z = 7.4 + launch.vz * t * 0.72;
        guideDots[i].position.set(Math.max(-1.25, Math.min(1.25, x)), 0.08, z);
      }
    };

    const launchBall = (aimNorm: number, power01: number) => {
      const launch = calculateBowlingBallLaunch(aimNorm, power01);
      activeCurveAccel = launch.curveAccelX;
      ballBody.position.set(launch.startX, 0.35, 7.6);
      ballBody.velocity.set(launch.vx, 0, launch.vz);
      ballBody.angularVelocity.set(-14, 0, launch.spinZ);
      ballBody.wakeUp();
      isRolling = true;
      rollElapsed = 0;
      guideGroup.visible = false;
      audioSynth.playTone(170 + power01 * 90, 0.14, 'triangle', 0.1);
    };

    simApiRef.current = { launchBall, preparePins, updateAimGuide };

    const upScratch = new THREE.Vector3();
    const quatScratch = new THREE.Quaternion();
    const upAxis = new THREE.Vector3(0, 1, 0);

    const afterDraw = (cb: () => void) => {
      const sync = (gl as WebGL2RenderingContext).fenceSync?.(
        (gl as WebGL2RenderingContext).SYNC_GPU_COMMANDS_COMPLETE,
        0
      );
      gl.flush();
      const poll = () => {
        if (disposed) {
          if (sync) (gl as WebGL2RenderingContext).deleteSync?.(sync);
          return;
        }
        const status = sync
          ? (gl as WebGL2RenderingContext).getSyncParameter(
              sync,
              (gl as WebGL2RenderingContext).SYNC_STATUS
            )
          : (gl as WebGL2RenderingContext).SIGNALED;
        if (status === (gl as WebGL2RenderingContext).UNSIGNALED) {
          frameReqId = window.setTimeout(poll, 5);
        } else {
          if (sync) (gl as WebGL2RenderingContext).deleteSync?.(sync);
          frameReqId = requestAnimationFrame(cb);
        }
      };
      frameReqId = window.setTimeout(poll, 0);
    };

    let last = performance.now();
    const tick = () => {
      if (disposed) return;
      const now = performance.now();
      const dt = Math.min(0.05, Math.max(0.004, (now - last) / 1000));
      last = now;

      const curPhase = phaseRef.current;

      // Update oscillating aim / power sliders cleanly
      if (curPhase === 'aim') {
        aimRef.current += aimDirRef.current * dt * 2.1;
        if (aimRef.current >= 1) {
          aimRef.current = 1;
          aimDirRef.current = -1;
        } else if (aimRef.current <= -1) {
          aimRef.current = -1;
          aimDirRef.current = 1;
        }
        setAimUi(aimRef.current);
        updateAimGuide(aimRef.current, true);
      } else if (curPhase === 'power') {
        powerRef.current += powerDirRef.current * dt * 2.65;
        if (powerRef.current >= 1) {
          powerRef.current = 1;
          powerDirRef.current = -1;
        } else if (powerRef.current <= 0) {
          powerRef.current = 0;
          powerDirRef.current = 1;
        }
        setPowerUi(powerRef.current);
        updateAimGuide(lockedAimRef.current, true);
      } else {
        guideGroup.visible = false;
      }

      if (isRolling) {
        rollElapsed += dt;
        if (ballBody.position.z > -4.5) {
          ballBody.applyForce(new CANNON.Vec3(activeCurveAccel * 5.2, 0, 0), ballBody.position);
        }
        world.step(1 / 60, dt, 3);

        // Smooth follow camera down the lane
        const targetCamZ = Math.max(4.4, ballBody.position.z + 4.4);
        camera.position.z += (targetCamZ - camera.position.z) * Math.min(1, dt * 4.2);
        camera.position.y += (2.45 - camera.position.y) * Math.min(1, dt * 3.5);
        camera.lookAt(0, 0.65, -6.2);

        if (rollElapsed >= 2.55 || (ballBody.position.z < -8.2 && rollElapsed >= 1.65)) {
          isRolling = false;
          let knockedNow = 0;
          pins.forEach((p) => {
            if (!p.standing) return;
            quatScratch.set(
              p.body.quaternion.x,
              p.body.quaternion.y,
              p.body.quaternion.z,
              p.body.quaternion.w
            );
            upScratch.copy(upAxis).applyQuaternion(quatScratch);
            const dist = Math.hypot(
              p.body.position.x - p.initPos.x,
              p.body.position.z - p.initPos.z
            );
            if (upScratch.y < 0.78 || p.body.position.y < 0.36 || dist > 0.55) {
              p.standing = false;
              knockedNow++;
            }
          });
          resolveRollRef.current(knockedNow);
        }
      } else {
        // Ease camera back to behind ball
        camera.position.z += (13.3 - camera.position.z) * Math.min(1, dt * 5);
        camera.position.y += (2.25 - camera.position.y) * Math.min(1, dt * 5);
        camera.lookAt(0, 0.35, 1.5);
      }

      // Sync visual meshes
      ballGroup.position.set(ballBody.position.x, ballBody.position.y, ballBody.position.z);
      ballGroup.quaternion.set(
        ballBody.quaternion.x,
        ballBody.quaternion.y,
        ballBody.quaternion.z,
        ballBody.quaternion.w
      );
      ballShadow.position.set(ballBody.position.x, 0.015, ballBody.position.z);

      pins.forEach((p) => {
        if (!p.mesh.visible) return;
        p.mesh.position.set(p.body.position.x, p.body.position.y, p.body.position.z);
        p.mesh.quaternion.set(
          p.body.quaternion.x,
          p.body.quaternion.y,
          p.body.quaternion.z,
          p.body.quaternion.w
        );
      });

      renderer.render(scene, camera);
      if (isSoftwareGl) {
        afterDraw(tick);
      } else {
        frameReqId = requestAnimationFrame(tick);
      }
    };

    if (isSoftwareGl) {
      afterDraw(tick);
    } else {
      frameReqId = requestAnimationFrame(tick);
    }

    const handleResize = () => {
      if (!container) return;
      const w = container.clientWidth || 680;
      const h = container.clientHeight || 340;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener('resize', handleResize);

    return () => {
      disposed = true;
      window.removeEventListener('resize', handleResize);
      cancelAnimationFrame(frameReqId);
      clearTimeout(frameReqId);
      signTex.dispose();
      renderer.dispose();
    };
  }, [isRiso]);

  // Bot AI automatic throw sequence
  useEffect(() => {
    if (phase !== 'ai_wait') return;
    let cancelled = false;
    const t1 = window.setTimeout(() => {
      if (cancelled) return;
      const botAim = (Math.random() - 0.5) * 0.42;
      lockedAimRef.current = botAim;
      setAimUi(botAim);
      const botPower = 0.72 + Math.random() * 0.24;
      setPowerUi(botPower);
      setStatusBanner('🤖 Bot MVCCA lancia la boccia!');
      setPhase('rolling');
      simApiRef.current?.launchBall(botAim, botPower);
    }, 850);
    return () => {
      cancelled = true;
      window.clearTimeout(t1);
    };
  }, [phase]);

  const handleActionStep = useCallback(() => {
    if (phase === 'aim') {
      if (!matchStartedRef.current) {
        if (betActiveRef.current) {
          const ok = onSpendCoins(BOWLING_BET_COST);
          if (!ok) setBetActive(false);
        }
        setMatchStarted(true);
      }
      lockedAimRef.current = aimRef.current;
      setPhase('power');
      setStatusBanner('Step 2: Fissa la POTENZA di lancio (Clicca o [Spazio])!');
      audioSynth.playTone(460, 0.08, 'triangle');
    } else if (phase === 'power') {
      setPhase('rolling');
      setStatusBanner('Boccia in corsa lungo la pista...');
      simApiRef.current?.launchBall(lockedAimRef.current, powerRef.current);
    }
  }, [phase, onSpendCoins]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'Space') {
        e.preventDefault();
        handleActionStep();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [handleActionStep]);

  const handleNewGame = () => {
    setMatchStarted(false);
    setFrames([
      [[], [], []],
      [[], [], []],
    ]);
    setActivePlayer(0);
    setActiveFrameIdx(0);
    setHighlightCallout(null);
    setCoinsAwarded(0);
    setPhase('aim');
    setStatusBanner('Step 1: Fissa direzione ed effetto curva (Clicca o [Spazio])!');
    simApiRef.current?.preparePins(true);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-3 sm:p-4 pointer-events-auto">
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Bowling Tipografico MVCCA"
        className={`${isRiso ? 'riso-box' : 'riso-box rounded-2xl'} w-full max-w-4xl p-4 sm:p-5 max-h-[94vh] overflow-y-auto`}
      >
        {/* Header & Mode Switch */}
        <div
          className={`flex flex-wrap items-center justify-between gap-3 pb-2.5 ${
            isRiso
              ? 'border-b-2 border-[#181818] dark:border-[#FAF7F0]'
              : 'border-b border-[#181818]/15 dark:border-white/15'
          }`}
        >
          <div>
            <p className="text-[11px] font-extrabold uppercase tracking-wider text-[#FF48B0]">
              LUNA PARK CHIUSI · 3 FRAME · FISICA 3D REALE
            </p>
            <h2 className="text-xl sm:text-2xl font-extrabold">🎳 Bowling Tipografico</h2>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1" role="group" aria-label="Modalità Bowling">
              <button
                type="button"
                disabled={matchStarted && phase !== 'finished'}
                data-testid="bowling-mode-bot"
                onClick={() => setOpponentMode('bot')}
                className={`px-2.5 py-1 text-xs font-extrabold flex items-center gap-1 disabled:opacity-50 ${
                  opponentMode === 'bot' ? 'riso-btn-pink' : 'riso-btn'
                }`}
              >
                <Bot className="h-3.5 w-3.5" /> vs Bot AI
              </button>
              <button
                type="button"
                disabled={matchStarted && phase !== 'finished'}
                data-testid="bowling-mode-2p"
                onClick={() => setOpponentMode('2p')}
                className={`px-2.5 py-1 text-xs font-extrabold flex items-center gap-1 disabled:opacity-50 ${
                  opponentMode === '2p' ? 'riso-btn-pink' : 'riso-btn'
                }`}
              >
                <Users className="h-3.5 w-3.5" /> 1 vs 1 (2P)
              </button>
            </div>

            <button
              type="button"
              disabled={(matchStarted && phase !== 'finished') || (!betActive && coins < BOWLING_BET_COST)}
              data-testid="bowling-bet-toggle"
              onClick={() => setBetActive((b) => !b)}
              className={`px-2.5 py-1 text-xs font-extrabold flex items-center gap-1 disabled:opacity-45 ${
                betActive
                  ? isRiso
                    ? 'border-2 border-[#181818] bg-[#FFB511] text-[#181818]'
                    : 'rounded-xl bg-[#FFB511] text-[#1E242E]'
                  : 'riso-btn'
              }`}
            >
              <Coins className="h-3.5 w-3.5" />
              <span>{betActive ? `Puntata ${BOWLING_BET_COST} (+45)` : `Punta ${BOWLING_BET_COST}`}</span>
            </button>

            <button
              type="button"
              onClick={onClose}
              aria-label="Chiudi Bowling Tipografico"
              className="riso-btn px-2.5 py-1.5 text-sm font-bold"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* 3-Frame Scoreboard */}
        <div className="mt-2.5 grid grid-cols-1 md:grid-cols-2 gap-2" data-testid="bowling-scoreboard">
          {[0, 1].map((pIdx) => {
            const pFrames = frames[pIdx];
            const scoreInfo = pIdx === 0 ? p1Score : p2Score;
            const isTurn = phase !== 'finished' && activePlayer === pIdx;
            const label = pIdx === 0 ? 'Giocatore 1' : p2Label;
            return (
              <div
                key={pIdx}
                className={`p-2 flex items-center justify-between gap-2 ${
                  isRiso
                    ? `border-2 border-[#181818] ${isTurn ? 'bg-[#FFB511] text-[#181818]' : 'bg-[#FAF7F0] text-[#181818]'}`
                    : `rounded-xl border ${isTurn ? 'border-[#E85D4A] bg-[#FFB511]/30 text-[#1E242E]' : 'border-black/10 bg-white/80 text-[#1E242E]'}`
                }`}
              >
                <div className="min-w-[88px]">
                  <div className="text-[10px] font-extrabold uppercase opacity-75">
                    {isTurn ? '▶ TURNO' : `PLAYER ${pIdx + 1}`}
                  </div>
                  <div className="text-xs font-black truncate">{label}</div>
                </div>

                <div className="flex items-center gap-1.5">
                  {[0, 1, 2].map((fIdx) => {
                    const marks = formatBowlingRollMarks(pFrames[fIdx], fIdx);
                    const total = scoreInfo.frameTotals[fIdx];
                    const isCurrentFrame = isTurn && activeFrameIdx === fIdx;
                    return (
                      <div
                        key={fIdx}
                        className={`w-14 sm:w-16 text-center px-1 py-0.5 ${
                          isRiso
                            ? `border-2 ${isCurrentFrame ? 'border-[#FF48B0] bg-white' : 'border-[#181818] bg-white/80'}`
                            : `rounded-lg border ${isCurrentFrame ? 'border-[#E85D4A] bg-white' : 'border-black/15 bg-white/80'}`
                        }`}
                      >
                        <div className="text-[10px] font-black tracking-tight h-4 flex items-center justify-center gap-1">
                          {marks.length > 0 ? marks.map((m, mi) => <span key={mi}>{m}</span>) : <span className="opacity-30">·</span>}
                        </div>
                        <div className="text-[11px] font-extrabold tabular-nums border-t border-black/15 mt-0.5">
                          {total !== null ? total : '—'}
                        </div>
                      </div>
                    );
                  })}
                </div>

                <div className="text-right min-w-[46px]">
                  <div className="text-[9px] font-extrabold uppercase opacity-70">TOT</div>
                  <div className="text-lg font-black tabular-nums leading-none">{scoreInfo.total}</div>
                </div>
              </div>
            );
          })}
        </div>

        {/* Dedicated 3D Interactive Lane Viewport */}
        <div
          onClick={handleActionStep}
          className={`relative mt-2.5 w-full h-[250px] sm:h-[300px] overflow-hidden cursor-pointer select-none ${
            isRiso ? 'border-2 border-[#181818]' : 'rounded-2xl border border-black/15 shadow-inner'
          }`}
        >
          <div ref={mountRef} data-testid="bowling-3d-canvas" className="w-full h-full" />

          {highlightCallout && (
            <div
              className={`pointer-events-none absolute top-3 left-1/2 -translate-x-1/2 px-3 py-1 text-xs font-black ${
                isRiso
                  ? 'border-2 border-[#181818] bg-[#FAF7F0] text-[#181818] shadow-[3px_3px_0_#FF48B0]'
                  : 'rounded-full bg-white/95 text-[#1E242E] shadow-md'
              }`}
            >
              {highlightCallout}
            </div>
          )}
        </div>

        {/* 2-Step Precision Aim + Power Controls */}
        <div className="mt-2.5 grid grid-cols-1 sm:grid-cols-2 gap-3">
          {/* Step 1: Precision / Direction Slider */}
          <div
            className={`p-2.5 ${
              phase === 'aim'
                ? isRiso
                  ? 'border-2 border-[#FF48B0] bg-[#FF48B0]/10'
                  : 'rounded-xl border-2 border-[#E85D4A] bg-[#E85D4A]/10'
                : isRiso
                  ? 'border-2 border-[#181818]/30 bg-white/60'
                  : 'rounded-xl border border-black/10 bg-white/70'
            }`}
          >
            <div className="flex justify-between text-[11px] font-extrabold uppercase mb-1.5">
              <span>1. Direzione & Curva</span>
              <span className="tabular-nums text-[#0078BF]">
                {aimUi < -0.15 ? 'Sinistra' : aimUi > 0.15 ? 'Destra' : 'Centro Pocket'}
              </span>
            </div>
            <div
              className={`relative h-5 bg-[#FAF7F0] ${
                isRiso ? 'border-2 border-[#181818]' : 'rounded-lg border border-black/20 overflow-hidden'
              }`}
            >
              <div className="absolute top-0 bottom-0 left-[40%] w-[20%] bg-[#4DB870]/40" />
              <div
                className="absolute top-0 bottom-0 w-2.5 bg-[#FF48B0]"
                style={{ left: `calc(${((aimUi + 1) / 2) * 100}% - 5px)` }}
              />
            </div>
          </div>

          {/* Step 2: Power Meter */}
          <div
            className={`p-2.5 ${
              phase === 'power'
                ? isRiso
                  ? 'border-2 border-[#FF48B0] bg-[#FF48B0]/10'
                  : 'rounded-xl border-2 border-[#E85D4A] bg-[#E85D4A]/10'
                : isRiso
                  ? 'border-2 border-[#181818]/30 bg-white/60'
                  : 'rounded-xl border border-black/10 bg-white/70'
            }`}
          >
            <div className="flex justify-between text-[11px] font-extrabold uppercase mb-1.5">
              <span>2. Potenza Lancio</span>
              <span className="tabular-nums text-[#E85D4A]">{Math.round(powerUi * 100)}%</span>
            </div>
            <div
              className={`relative h-5 bg-[#FAF7F0] ${
                isRiso ? 'border-2 border-[#181818]' : 'rounded-lg border border-black/20 overflow-hidden'
              }`}
            >
              <div
                className="absolute top-0 bottom-0 left-0 bg-gradient-to-r from-[#0078BF] via-[#FFB511] to-[#FF48B0]"
                style={{ width: `${Math.round(powerUi * 100)}%` }}
              />
            </div>
          </div>
        </div>

        {/* Footer Actions */}
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2.5">
          <div className="text-xs sm:text-sm font-extrabold flex items-center gap-2">
            {phase === 'finished' ? <Trophy className="h-4 w-4 text-[#FFB511]" /> : <Sparkles className="h-4 w-4 text-[#FF48B0]" />}
            <span>{statusBanner}</span>
            {phase === 'finished' && coinsAwarded > 0 && (
              <span className="text-[#4DB870] font-black">(+{coinsAwarded} Monete)</span>
            )}
          </div>

          {phase === 'finished' ? (
            <button
              type="button"
              data-testid="bowling-play-again"
              onClick={handleNewGame}
              className="riso-btn-pink px-5 py-2 text-sm font-extrabold flex items-center gap-1.5"
            >
              <RotateCcw className="h-4 w-4" /> Nuova Partita
            </button>
          ) : (
            <button
              type="button"
              data-testid="bowling-action-btn"
              disabled={phase === 'rolling' || phase === 'ai_wait'}
              onClick={handleActionStep}
              className="riso-btn-pink px-5 py-2 text-sm font-extrabold disabled:opacity-45"
            >
              {phase === 'aim'
                ? 'Fissa Direzione [Spazio]'
                : phase === 'power'
                  ? 'Lancia Boccia! [Spazio]'
                  : phase === 'ai_wait'
                    ? 'Turno Bot AI...'
                    : 'Boccia in pista...'}
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
