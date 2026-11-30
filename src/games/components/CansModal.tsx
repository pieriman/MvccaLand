import React, { useCallback, useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import * as CANNON from 'cannon-es';
import { Bot, Coins, Crosshair, RotateCcw, Sparkles, Trophy, Users, X } from 'lucide-react';
import { ThemeStyle } from '../../types/config';
import {
  CANS_BET_COST,
  CANS_PYRAMID_COUNT,
  CANS_TOTAL_THROWS,
  calculateCansBallLaunch,
  calculateCansPayout,
} from '../gameLogic';
import { audioSynth } from '../../world/audioSynth';

interface Props {
  themeStyle: ThemeStyle;
  coins: number;
  onSpendCoins: (amount: number) => boolean;
  onAddCoins: (amount: number) => void;
  onClose: () => void;
}

type CansPhase = 'aimX' | 'aimY' | 'power' | 'flying' | 'ai_wait' | 'finished';

interface CanEntity {
  id: number;
  mesh: THREE.Group;
  body: CANNON.Body;
  initPos: CANNON.Vec3;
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

function createBoothBannerTexture(isRiso: boolean): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 160;
  const ctx = c.getContext('2d');
  if (ctx) {
    ctx.fillStyle = isRiso ? '#FAF7F0' : '#252B3B';
    ctx.fillRect(0, 0, c.width, c.height);
    ctx.strokeStyle = isRiso ? '#181818' : '#E85D4A';
    ctx.lineWidth = 8;
    ctx.strokeRect(8, 8, c.width - 16, c.height - 16);
    ctx.fillStyle = isRiso ? '#0078BF' : '#FFB511';
    ctx.font = '900 28px "PP Mori", Manrope, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('TIRO AI BARATTOLI RISOGRAPH', c.width / 2, 62, c.width - 48);
    ctx.fillStyle = isRiso ? '#FF48B0' : '#FAF7F0';
    ctx.font = '800 19px "PP Mori", Manrope, sans-serif';
    ctx.fillText('6 BARATTOLI · MIRA X/Y + POTENZA', c.width / 2, 112, c.width - 48);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export const CansModal: React.FC<Props> = ({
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

  // [player0Throws, player1Throws] up to 3 throws each
  const [throwsByPlayer, setThrowsByPlayer] = useState<[number[], number[]]>([[], []]);
  const [activePlayer, setActivePlayer] = useState<0 | 1>(0);
  const [roundIdx, setRoundIdx] = useState(0); // 0..2
  const [phase, setPhase] = useState<CansPhase>('aimX');
  const [statusBanner, setStatusBanner] = useState<string>(
    'Step 1: Ferma la mira ORIZZONTALE (X) sul banchetto [Spazio]!'
  );
  const [callout, setCallout] = useState<string | null>(null);
  const [coinsAwarded, setCoinsAwarded] = useState(0);

  const [aimXUi, setAimXUi] = useState(0);
  const [aimYUi, setAimYUi] = useState(0);
  const [powerUi, setPowerUi] = useState(0.5);

  const aimXRef = useRef(0);
  const aimXDirRef = useRef(1);
  const aimYRef = useRef(0);
  const aimYDirRef = useRef(1);
  const powerRef = useRef(0.5);
  const powerDirRef = useRef(1);
  const lockedAimXRef = useRef(0);
  const lockedAimYRef = useRef(0);

  const phaseRef = useRef<CansPhase>('aimX');
  phaseRef.current = phase;
  const activePlayerRef = useRef<0 | 1>(0);
  activePlayerRef.current = activePlayer;
  const roundIdxRef = useRef(0);
  roundIdxRef.current = roundIdx;
  const throwsRef = useRef(throwsByPlayer);
  throwsRef.current = throwsByPlayer;
  const opponentModeRef = useRef(opponentMode);
  opponentModeRef.current = opponentMode;
  const betActiveRef = useRef(betActive);
  betActiveRef.current = betActive;
  const matchStartedRef = useRef(matchStarted);
  matchStartedRef.current = matchStarted;

  const simApiRef = useRef<{
    launchBall: (aimX: number, aimY: number, power01: number) => void;
    resetPyramid: () => void;
  } | null>(null);

  const p1Total = throwsByPlayer[0].reduce((a, b) => a + b, 0);
  const p2Total = throwsByPlayer[1].reduce((a, b) => a + b, 0);
  const p2Label = opponentMode === 'bot' ? 'Bot MVCCA' : 'Giocatore 2';

  const resolveThrow = useCallback(
    (knockedCount: number) => {
      const pIdx = activePlayerRef.current;
      const rIdx = roundIdxRef.current;
      const nextThrows: [number[], number[]] = [
        [...throwsRef.current[0]],
        [...throwsRef.current[1]],
      ];
      nextThrows[pIdx].push(knockedCount);
      setThrowsByPlayer(nextThrows);

      const pName =
        pIdx === 0 ? 'Giocatore 1' : opponentModeRef.current === 'bot' ? 'Bot MVCCA' : 'Giocatore 2';

      if (knockedCount === CANS_PYRAMID_COUNT) {
        setCallout(`🎯 FULL CLEAR 6/6 di ${pName}!`);
        audioSynth.playFanfare();
      } else if (knockedCount >= 4) {
        setCallout(`💥 Gran colpo! ${knockedCount}/6 barattoli per ${pName}`);
        audioSynth.playTone(540, 0.14, 'triangle', 0.1);
      } else if (knockedCount === 0) {
        setCallout(`A vuoto! 0/6 per ${pName}`);
      } else {
        setCallout(`${pName} abbatte ${knockedCount}/6 barattoli`);
      }

      let nextPlayer: 0 | 1 = pIdx === 0 ? 1 : 0;
      let nextRound = pIdx === 1 ? rIdx + 1 : rIdx;

      if (nextRound >= CANS_TOTAL_THROWS) {
        const s1 = nextThrows[0].reduce((a, b) => a + b, 0);
        const s2 = nextThrows[1].reduce((a, b) => a + b, 0);
        const payout = calculateCansPayout(s1, s2, opponentModeRef.current, betActiveRef.current);
        setCoinsAwarded(payout.coinsAwarded);
        if (payout.coinsAwarded > 0) {
          onAddCoins(payout.coinsAwarded);
          audioSynth.playCoinClink(1.25);
        }
        if (payout.winner === 'p1') {
          setStatusBanner(`🏆 Vince Giocatore 1 (${s1} vs ${s2})! +${payout.coinsAwarded} Monete`);
          audioSynth.playFanfare();
        } else if (payout.winner === 'p2') {
          const wName = opponentModeRef.current === 'bot' ? 'Bot MVCCA' : 'Giocatore 2';
          setStatusBanner(
            payout.coinsAwarded > 0
              ? `🏆 Vince ${wName} (${s2} vs ${s1})! +${payout.coinsAwarded} Monete`
              : `🤖 Vince ${wName} (${s2} vs ${s1})! Ritenta la sfida.`
          );
        } else {
          setStatusBanner(`🤝 Pareggio (${s1} - ${s2})! +${payout.coinsAwarded} Monete`);
        }
        setPhase('finished');
        return;
      }

      setActivePlayer(nextPlayer);
      setRoundIdx(nextRound);
      simApiRef.current?.resetPyramid();

      if (nextPlayer === 1 && opponentModeRef.current === 'bot') {
        setPhase('ai_wait');
        setStatusBanner('🤖 Bot MVCCA regola la mira sul banchetto...');
      } else {
        setPhase('aimX');
        const nextName = nextPlayer === 0 ? 'Giocatore 1' : 'Giocatore 2';
        setStatusBanner(`${nextName} · Lancio ${nextRound + 1}/3: Ferma mira X [Spazio]`);
      }
    },
    [onAddCoins]
  );

  const resolveThrowRef = useRef(resolveThrow);
  resolveThrowRef.current = resolveThrow;

  // Mount isolated 3D Carnival Booth + 6 Cans Pyramid Physics
  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const width = container.clientWidth || 680;
    const height = container.clientHeight || 320;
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
    scene.background = new THREE.Color(isRiso ? '#FAF7F0' : '#E3EDF4');
    scene.fog = new THREE.Fog(isRiso ? '#FAF7F0' : '#E3EDF4', 18, 40);

    const camera = new THREE.PerspectiveCamera(48, width / height, 0.1, 60);
    camera.position.set(0, 2.55, 8.55);
    camera.lookAt(0, 2.2, 0);

    scene.add(new THREE.HemisphereLight('#FFFDF7', isRiso ? '#D9D2C5' : '#697B8D', 1.15));
    const keyLight = new THREE.DirectionalLight('#FFF5E0', 1.25);
    keyLight.position.set(4, 9, 7);
    scene.add(keyLight);

    // Booth Counter Table & Frame
    const tableMat = new THREE.MeshStandardMaterial({
      color: isRiso ? '#0078BF' : '#34699A',
      roughness: 0.55,
    });
    const tableMesh = new THREE.Mesh(new THREE.BoxGeometry(4.8, 1.25, 2.0), tableMat);
    tableMesh.position.set(0, 0.625, 0);
    scene.add(tableMesh);
    if (isRiso) {
      tableMesh.add(
        new THREE.LineSegments(
          new THREE.EdgesGeometry(tableMesh.geometry),
          new THREE.LineBasicMaterial({ color: '#181818' })
        )
      );
    }

    const groundMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(32, 32),
      new THREE.MeshStandardMaterial({ color: isRiso ? '#EFE0BE' : '#B7C79E', roughness: 0.9 })
    );
    groundMesh.rotation.x = -Math.PI / 2;
    scene.add(groundMesh);

    // Carnival Booth Posts, Banner & Striped Awning
    const postMat = new THREE.MeshStandardMaterial({ color: isRiso ? '#181818' : '#2C3344', roughness: 0.6 });
    [-2.25, 2.25].forEach((px) => {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.18, 3.7, 0.18), postMat);
      post.position.set(px, 2.4, -0.75);
      scene.add(post);
    });

    const bannerTex = createBoothBannerTexture(isRiso);
    const backSign = new THREE.Mesh(
      new THREE.BoxGeometry(4.5, 1.25, 0.15),
      new THREE.MeshStandardMaterial({ map: bannerTex, roughness: 0.45 })
    );
    backSign.position.set(0, 3.6, -0.82);
    scene.add(backSign);

    const stripeColors = isRiso ? ['#FF48B0', '#FAF7F0', '#FFB511'] : ['#E85D4A', '#FAF7F0', '#34699A'];
    for (let i = 0; i < 6; i++) {
      const plank = new THREE.Mesh(
        new THREE.BoxGeometry(0.8, 0.14, 1.8),
        new THREE.MeshStandardMaterial({ color: stripeColors[i % stripeColors.length], roughness: 0.5 })
      );
      plank.position.set(-2.0 + i * 0.8, 4.35, -0.1);
      plank.rotation.x = 0.2;
      scene.add(plank);
    }

    // Physics World
    const world = new CANNON.World({ gravity: new CANNON.Vec3(0, -9.82, 0) });
    world.allowSleep = true;
    const tablePhysMat = new CANNON.Material('table');
    const canPhysMat = new CANNON.Material('can');
    const ballPhysMat = new CANNON.Material('ball');
    world.addContactMaterial(
      new CANNON.ContactMaterial(tablePhysMat, canPhysMat, { friction: 0.55, restitution: 0.15 })
    );
    world.addContactMaterial(
      new CANNON.ContactMaterial(canPhysMat, canPhysMat, { friction: 0.4, restitution: 0.3 })
    );
    world.addContactMaterial(
      new CANNON.ContactMaterial(ballPhysMat, canPhysMat, { friction: 0.25, restitution: 0.65 })
    );

    const floorBody = new CANNON.Body({ mass: 0, material: tablePhysMat });
    floorBody.addShape(new CANNON.Box(new CANNON.Vec3(16, 0.5, 16)));
    floorBody.position.set(0, -0.5, 0);
    world.addBody(floorBody);

    const tableBody = new CANNON.Body({ mass: 0, material: tablePhysMat });
    tableBody.addShape(new CANNON.Box(new CANNON.Vec3(2.4, 0.625, 1.0)));
    tableBody.position.set(0, 0.625, 0);
    world.addBody(tableBody);

    // 6 Colorful Composite Cans (3-2-1 Pyramid)
    const canColors = isRiso
      ? ['#FF48B0', '#FFB511', '#0078BF', '#4DB870', '#E85D4A', '#FF48B0']
      : ['#E85D4A', '#FFB511', '#34699A', '#4DB870', '#E85D4A', '#FFB511'];
    const canGeo = new THREE.CylinderGeometry(0.28, 0.28, 0.82, 14);
    const rimMat = new THREE.MeshStandardMaterial({ color: '#E5E7EB', roughness: 0.25, metalness: 0.5 });

    const pyramidOffsets: [number, number][] = [
      [-0.78, 0],
      [0, 0],
      [0.78, 0],
      [-0.39, 0.84],
      [0.39, 0.84],
      [0, 1.68],
    ];

    const cans: CanEntity[] = pyramidOffsets.map(([ox, oy], idx) => {
      const cx = ox;
      const cy = 1.25 + 0.415 + oy;
      const cz = 0;

      const mesh = new THREE.Group();
      const bodyMesh = new THREE.Mesh(
        canGeo,
        new THREE.MeshStandardMaterial({ color: canColors[idx % canColors.length], roughness: 0.38 })
      );
      const topRim = new THREE.Mesh(new THREE.TorusGeometry(0.275, 0.025, 8, 20), rimMat);
      topRim.rotation.x = Math.PI / 2;
      topRim.position.y = 0.4;
      const botRim = topRim.clone();
      botRim.position.y = -0.4;
      mesh.add(bodyMesh, topRim, botRim);
      if (isRiso) {
        bodyMesh.add(
          new THREE.LineSegments(
            new THREE.EdgesGeometry(canGeo, 25),
            new THREE.LineBasicMaterial({ color: '#181818' })
          )
        );
      }
      mesh.position.set(cx, cy, cz);
      scene.add(mesh);

      const body = new CANNON.Body({
        mass: 0.78,
        material: canPhysMat,
        shape: new CANNON.Cylinder(0.28, 0.28, 0.82, 10),
        position: new CANNON.Vec3(cx, cy, cz),
        linearDamping: 0.12,
        angularDamping: 0.16,
      });
      body.addEventListener('collide', (ev: { body: CANNON.Body }) => {
        if (ev.body.mass > 0.4) {
          audioSynth.playMetalImpact(idx >= 3);
        }
      });
      world.addBody(body);

      return { id: idx, mesh, body, initPos: new CANNON.Vec3(cx, cy, cz) };
    });

    // Physical Throw Ball
    const ballMesh = new THREE.Group();
    const ballSphere = new THREE.Mesh(
      new THREE.SphereGeometry(0.24, 20, 16),
      new THREE.MeshStandardMaterial({ color: isRiso ? '#FF48B0' : '#E85D4A', roughness: 0.3 })
    );
    const ballStripe = new THREE.Mesh(
      new THREE.TorusGeometry(0.236, 0.022, 8, 22),
      new THREE.MeshBasicMaterial({ color: '#FAF7F0' })
    );
    ballMesh.add(ballSphere, ballStripe);
    scene.add(ballMesh);

    const ballBody = new CANNON.Body({
      mass: 2.2,
      material: ballPhysMat,
      shape: new CANNON.Sphere(0.24),
      position: new CANNON.Vec3(0, 1.55, 5.6),
      linearDamping: 0.02,
      angularDamping: 0.04,
    });
    ballBody.sleep();
    world.addBody(ballBody);
    ballBody.addEventListener('collide', (ev: { body: CANNON.Body }) => {
      if (ev.body.mass > 0.4) {
        audioSynth.playMetalImpact(true);
      }
    });

    let isFlying = false;
    let flyElapsed = 0;
    let frameReqId = 0;
    let disposed = false;

    const resetPyramid = () => {
      cans.forEach((c) => {
        c.body.position.copy(c.initPos);
        c.body.quaternion.set(0, 0, 0, 1);
        c.body.velocity.setZero();
        c.body.angularVelocity.setZero();
        c.body.wakeUp();
      });
      ballBody.position.set(0, 1.55, 5.6);
      ballBody.quaternion.set(0, 0, 0, 1);
      ballBody.velocity.setZero();
      ballBody.angularVelocity.setZero();
      ballBody.sleep();
    };

    const launchBall = (aimXNorm: number, aimYNorm: number, power01: number) => {
      const vel = calculateCansBallLaunch(aimXNorm, aimYNorm, power01);
      ballBody.position.set(aimXNorm * 0.25, 1.55, 5.6);
      ballBody.velocity.set(vel.vx, vel.vy, vel.vz);
      ballBody.angularVelocity.set(-10, 0, aimXNorm * 5);
      ballBody.wakeUp();
      isFlying = true;
      flyElapsed = 0;
      audioSynth.playTone(220 + power01 * 140, 0.12, 'triangle', 0.1);
    };

    simApiRef.current = { launchBall, resetPyramid };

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
      if (curPhase === 'aimX') {
        aimXRef.current += aimXDirRef.current * dt * 2.15;
        if (aimXRef.current >= 1) {
          aimXRef.current = 1;
          aimXDirRef.current = -1;
        } else if (aimXRef.current <= -1) {
          aimXRef.current = -1;
          aimXDirRef.current = 1;
        }
        setAimXUi(aimXRef.current);
      } else if (curPhase === 'aimY') {
        aimYRef.current += aimYDirRef.current * dt * 2.25;
        if (aimYRef.current >= 1) {
          aimYRef.current = 1;
          aimYDirRef.current = -1;
        } else if (aimYRef.current <= -1) {
          aimYRef.current = -1;
          aimYDirRef.current = 1;
        }
        setAimYUi(aimYRef.current);
      } else if (curPhase === 'power') {
        powerRef.current += powerDirRef.current * dt * 2.7;
        if (powerRef.current >= 1) {
          powerRef.current = 1;
          powerDirRef.current = -1;
        } else if (powerRef.current <= 0) {
          powerRef.current = 0;
          powerDirRef.current = 1;
        }
        setPowerUi(powerRef.current);
      }

      if (isFlying) {
        flyElapsed += dt;
        world.step(1 / 60, dt, 3);

        if (flyElapsed >= 2.15) {
          isFlying = false;
          let knocked = 0;
          cans.forEach((c) => {
            quatScratch.set(
              c.body.quaternion.x,
              c.body.quaternion.y,
              c.body.quaternion.z,
              c.body.quaternion.w
            );
            upScratch.copy(upAxis).applyQuaternion(quatScratch);
            const movedDist = Math.hypot(
              c.body.position.x - c.initPos.x,
              c.body.position.z - c.initPos.z
            );
            if (
              c.body.position.y < c.initPos.y - 0.38 ||
              upScratch.y < 0.72 ||
              movedDist > 0.65
            ) {
              knocked++;
            }
          });
          resolveThrowRef.current(knocked);
        }
      }

      ballMesh.position.set(ballBody.position.x, ballBody.position.y, ballBody.position.z);
      ballMesh.quaternion.set(
        ballBody.quaternion.x,
        ballBody.quaternion.y,
        ballBody.quaternion.z,
        ballBody.quaternion.w
      );
      cans.forEach((c) => {
        c.mesh.position.set(c.body.position.x, c.body.position.y, c.body.position.z);
        c.mesh.quaternion.set(
          c.body.quaternion.x,
          c.body.quaternion.y,
          c.body.quaternion.z,
          c.body.quaternion.w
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
      const h = container.clientHeight || 320;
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
      bannerTex.dispose();
      renderer.dispose();
    };
  }, [isRiso]);

  // Bot AI automatic throw sequence
  useEffect(() => {
    if (phase !== 'ai_wait') return;
    let cancelled = false;
    const t1 = window.setTimeout(() => {
      if (cancelled) return;
      const bx = (Math.random() - 0.5) * 0.44;
      const by = -0.35 + (Math.random() - 0.5) * 0.4;
      const bp = 0.7 + Math.random() * 0.25;
      lockedAimXRef.current = bx;
      lockedAimYRef.current = by;
      setAimXUi(bx);
      setAimYUi(by);
      setPowerUi(bp);
      setStatusBanner('🤖 Bot MVCCA scaglia la pallina!');
      setPhase('flying');
      simApiRef.current?.launchBall(bx, by, bp);
    }, 850);
    return () => {
      cancelled = true;
      window.clearTimeout(t1);
    };
  }, [phase]);

  const handleActionStep = useCallback(() => {
    if (phase === 'aimX') {
      if (!matchStartedRef.current) {
        if (betActiveRef.current) {
          const ok = onSpendCoins(CANS_BET_COST);
          if (!ok) setBetActive(false);
        }
        setMatchStarted(true);
      }
      lockedAimXRef.current = aimXRef.current;
      setPhase('aimY');
      setStatusBanner('Step 2: Ferma la mira VERTICALE (Y) sulla piramide [Spazio]!');
      audioSynth.playTone(460, 0.08, 'triangle');
    } else if (phase === 'aimY') {
      lockedAimYRef.current = aimYRef.current;
      setPhase('power');
      setStatusBanner('Step 3: Fissa la POTENZA del tiro [Spazio]!');
      audioSynth.playTone(560, 0.08, 'triangle');
    } else if (phase === 'power') {
      setPhase('flying');
      setStatusBanner('Pallina in volo contro i barattoli...');
      simApiRef.current?.launchBall(lockedAimXRef.current, lockedAimYRef.current, powerRef.current);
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
    setThrowsByPlayer([[], []]);
    setActivePlayer(0);
    setRoundIdx(0);
    setCallout(null);
    setCoinsAwarded(0);
    setPhase('aimX');
    setStatusBanner('Step 1: Ferma la mira ORIZZONTALE (X) sul banchetto [Spazio]!');
    simApiRef.current?.resetPyramid();
  };

  // Screen percentage coordinates for X/Y crosshair overlay over the 3D pyramid
  const displayX = phase === 'aimX' ? aimXUi : lockedAimXRef.current;
  const displayY = phase === 'aimX' ? 0 : phase === 'aimY' ? aimYUi : lockedAimYRef.current;
  const reticleLeftPct = 50 + displayX * 26;
  const reticleTopPct = 54 - displayY * 24;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-3 sm:p-4 pointer-events-auto">
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Tiro ai Barattoli Risograph"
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
            <p className="text-[11px] font-extrabold uppercase tracking-wider text-[#0078BF]">
              LUNA PARK CHIUSI · 3 LANCI A TESTA · FISICA 3D REALE
            </p>
            <h2 className="text-xl sm:text-2xl font-extrabold">🥫 Tiro ai Barattoli Risograph</h2>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1" role="group" aria-label="Modalità Barattoli">
              <button
                type="button"
                disabled={matchStarted && phase !== 'finished'}
                data-testid="cans-mode-bot"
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
                data-testid="cans-mode-2p"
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
              disabled={(matchStarted && phase !== 'finished') || (!betActive && coins < CANS_BET_COST)}
              data-testid="cans-bet-toggle"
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
              <span>{betActive ? `Puntata ${CANS_BET_COST} (+35)` : `Punta ${CANS_BET_COST}`}</span>
            </button>

            <button
              type="button"
              onClick={onClose}
              aria-label="Chiudi Tiro ai Barattoli"
              className="riso-btn px-2.5 py-1.5 text-sm font-bold"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* 3-Throw Scoreboard */}
        <div className="mt-2.5 grid grid-cols-1 md:grid-cols-2 gap-2" data-testid="cans-scoreboard">
          {[0, 1].map((pIdx) => {
            const pThrows = throwsByPlayer[pIdx];
            const total = pIdx === 0 ? p1Total : p2Total;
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
                  {[0, 1, 2].map((tIdx) => {
                    const val = pThrows[tIdx];
                    const isCur = isTurn && roundIdx === tIdx;
                    return (
                      <div
                        key={tIdx}
                        className={`w-14 text-center px-1.5 py-1 ${
                          isRiso
                            ? `border-2 ${isCur ? 'border-[#FF48B0] bg-white' : 'border-[#181818] bg-white/80'}`
                            : `rounded-lg border ${isCur ? 'border-[#E85D4A] bg-white' : 'border-black/15 bg-white/80'}`
                        }`}
                      >
                        <div className="text-[9px] font-extrabold opacity-60">T{tIdx + 1}</div>
                        <div className="text-xs font-black tabular-nums">
                          {val !== undefined ? `${val}/6` : '—'}
                        </div>
                      </div>
                    );
                  })}
                </div>

                <div className="text-right min-w-[46px]">
                  <div className="text-[9px] font-extrabold uppercase opacity-70">TOT</div>
                  <div className="text-lg font-black tabular-nums leading-none">{total}</div>
                </div>
              </div>
            );
          })}
        </div>

        {/* Dedicated 3D Booth Viewport + Oscillating X/Y Crosshair Overlay */}
        <div
          onClick={handleActionStep}
          className={`relative mt-2.5 w-full h-[250px] sm:h-[300px] overflow-hidden cursor-crosshair select-none ${
            isRiso ? 'border-2 border-[#181818]' : 'rounded-2xl border border-black/15 shadow-inner'
          }`}
        >
          <div ref={mountRef} data-testid="cans-3d-canvas" className="w-full h-full" />

          {/* Oscillating X / Y Aim Crosshair */}
          {(phase === 'aimX' || phase === 'aimY' || phase === 'power') && (
            <div className="pointer-events-none absolute inset-0">
              {/* Vertical X guide line */}
              <div
                className={`absolute top-0 bottom-0 w-[2px] ${
                  phase === 'aimX' ? 'bg-[#FF48B0]' : 'bg-[#0078BF]/65'
                }`}
                style={{ left: `${reticleLeftPct}%` }}
              />
              {/* Horizontal Y guide line (visible once X is locked or during aimY) */}
              {phase !== 'aimX' && (
                <div
                  className={`absolute left-0 right-0 h-[2px] ${
                    phase === 'aimY' ? 'bg-[#FF48B0]' : 'bg-[#0078BF]/65'
                  }`}
                  style={{ top: `${reticleTopPct}%` }}
                />
              )}
              {/* Target Reticle Ring */}
              <div
                className="absolute -translate-x-1/2 -translate-y-1/2 flex items-center justify-center"
                style={{ left: `${reticleLeftPct}%`, top: `${reticleTopPct}%` }}
              >
                <div
                  className={`w-11 h-11 rounded-full border-[3px] flex items-center justify-center ${
                    phase === 'power'
                      ? 'border-[#4DB870] bg-[#4DB870]/20'
                      : 'border-[#FF48B0] bg-[#FF48B0]/15'
                  }`}
                >
                  <Crosshair className="h-5 w-5 text-[#181818]" />
                </div>
              </div>
            </div>
          )}

          {callout && (
            <div
              className={`pointer-events-none absolute top-3 left-1/2 -translate-x-1/2 px-3 py-1 text-xs font-black ${
                isRiso
                  ? 'border-2 border-[#181818] bg-[#FAF7F0] text-[#181818] shadow-[3px_3px_0_#0078BF]'
                  : 'rounded-full bg-white/95 text-[#1E242E] shadow-md'
              }`}
            >
              {callout}
            </div>
          )}
        </div>

        {/* Aim X/Y + Power Meters */}
        <div className="mt-2.5 grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div
            className={`p-2.5 ${
              phase === 'aimX' || phase === 'aimY'
                ? isRiso
                  ? 'border-2 border-[#FF48B0] bg-[#FF48B0]/10'
                  : 'rounded-xl border-2 border-[#E85D4A] bg-[#E85D4A]/10'
                : isRiso
                  ? 'border-2 border-[#181818]/30 bg-white/60'
                  : 'rounded-xl border border-black/10 bg-white/70'
            }`}
          >
            <div className="flex justify-between text-[11px] font-extrabold uppercase mb-1.5">
              <span>1-2. Mirino X / Y</span>
              <span className="tabular-nums text-[#0078BF]">
                X:{Math.round(displayX * 100)} · Y:{Math.round(displayY * 100)}
              </span>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div
                className={`relative h-4 bg-[#FAF7F0] ${
                  isRiso ? 'border-2 border-[#181818]' : 'rounded-md border border-black/20 overflow-hidden'
                }`}
              >
                <div
                  className="absolute top-0 bottom-0 w-2 bg-[#0078BF]"
                  style={{ left: `calc(${((displayX + 1) / 2) * 100}% - 4px)` }}
                />
              </div>
              <div
                className={`relative h-4 bg-[#FAF7F0] ${
                  isRiso ? 'border-2 border-[#181818]' : 'rounded-md border border-black/20 overflow-hidden'
                }`}
              >
                <div
                  className="absolute top-0 bottom-0 w-2 bg-[#FF48B0]"
                  style={{ left: `calc(${((displayY + 1) / 2) * 100}% - 4px)` }}
                />
              </div>
            </div>
          </div>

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
              <span>3. Potenza Lancio</span>
              <span className="tabular-nums text-[#E85D4A]">{Math.round(powerUi * 100)}%</span>
            </div>
            <div
              className={`relative h-4 bg-[#FAF7F0] ${
                isRiso ? 'border-2 border-[#181818]' : 'rounded-md border border-black/20 overflow-hidden'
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
            {phase === 'finished' ? (
              <Trophy className="h-4 w-4 text-[#FFB511]" />
            ) : (
              <Sparkles className="h-4 w-4 text-[#0078BF]" />
            )}
            <span>{statusBanner}</span>
            {phase === 'finished' && coinsAwarded > 0 && (
              <span className="text-[#4DB870] font-black">(+{coinsAwarded} Monete)</span>
            )}
          </div>

          {phase === 'finished' ? (
            <button
              type="button"
              data-testid="cans-play-again"
              onClick={handleNewGame}
              className="riso-btn-pink px-5 py-2 text-sm font-extrabold flex items-center gap-1.5"
            >
              <RotateCcw className="h-4 w-4" /> Nuova Partita
            </button>
          ) : (
            <button
              type="button"
              data-testid="cans-action-btn"
              disabled={phase === 'flying' || phase === 'ai_wait'}
              onClick={handleActionStep}
              className="riso-btn-pink px-5 py-2 text-sm font-extrabold disabled:opacity-45"
            >
              {phase === 'aimX'
                ? 'Ferma Mira X [Spazio]'
                : phase === 'aimY'
                  ? 'Ferma Mira Y [Spazio]'
                  : phase === 'power'
                    ? 'Lancia Pallina! [Spazio]'
                    : phase === 'ai_wait'
                      ? 'Turno Bot AI...'
                      : 'Pallina in volo...'}
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
