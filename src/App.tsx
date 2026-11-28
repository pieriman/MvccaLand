import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Sun,
  Sunset,
  Moon,
  Car,
  Map as MapIcon,
  Volume2,
  VolumeX,
  Compass,
  Maximize,
  Minimize,
  RotateCcw,
  Target,
  Gem,
} from 'lucide-react';
import {
  CrystalState,
  GameId,
  GarageConfig,
  MvccaConfig,
  TimeMode,
  WorldHudSnapshot,
} from './types/config';
import {
  DEFAULT_CONFIG,
  VEHICLE_COLORS,
  fetchMvccaConfig,
  resolveTimeModeFromClock,
} from './services/configService';
import { MvccaWorldEngine } from './world/MvccaWorldEngine';
import { GAMES_REGISTRY } from './games/registry';
import { audioSynth } from './world/audioSynth';
import { Joypad } from './components/Joypad';
import { Minimap } from './components/Minimap';
import { GarageModal } from './components/GarageModal';
import { MapModal } from './components/MapModal';
import { GhigliottinaModal } from './games/components/GhigliottinaModal';
import { RuotaBriefModal } from './games/components/RuotaBriefModal';
import { CorsaChianineModal } from './games/components/CorsaChianineModal';
import { SlotCreativaModal } from './games/components/SlotCreativaModal';
import { EnigmaModal } from './games/components/EnigmaModal';

const GARAGE_STORAGE_KEY = 'mvcca_garage_v1';
const CRYSTALS_STORAGE_KEY = 'mvcca_crystals_v1';

function loadGarage(): GarageConfig {
  try {
    const raw = localStorage.getItem(GARAGE_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<GarageConfig>;
      return {
        vehicle: parsed.vehicle || 'rally80',
        color: parsed.color || VEHICLE_COLORS[0].hex,
        hat: parsed.hat || 'clown',
      };
    }
  } catch {
    // ignore storage errors
  }
  return { vehicle: 'rally80', color: VEHICLE_COLORS[0].hex, hat: 'clown' };
}

function loadCrystals(): CrystalState {
  try {
    const raw = localStorage.getItem(CRYSTALS_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<CrystalState>;
      return {
        collectedIds: Array.isArray(parsed.collectedIds) ? parsed.collectedIds : [],
        secretUnlocked: Boolean(parsed.secretUnlocked),
      };
    }
  } catch {
    // ignore
  }
  return { collectedIds: [], secretUnlocked: false };
}

export default function App() {
  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<MvccaWorldEngine | null>(null);

  const autostart =
    typeof window !== 'undefined' &&
    new URLSearchParams(window.location.search).get('autostart') === '1';

  const [started, setStarted] = useState(autostart);
  const [config, setConfig] = useState<MvccaConfig>(DEFAULT_CONFIG);
  const [garage, setGarage] = useState<GarageConfig>(() => loadGarage());
  const [crystals, setCrystals] = useState<CrystalState>(() => loadCrystals());
  const [timeMode, setTimeMode] = useState<TimeMode>(() =>
    resolveTimeModeFromClock(new Date().getHours())
  );

  const [audioOn, setAudioOn] = useState(false);
  const [gyroOn, setGyroOn] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);

  const [activeModal, setActiveModal] = useState<
    null | 'garage' | 'map' | 'ghigliottina' | 'ruota' | 'chianine' | 'slot' | 'enigma'
  >(null);

  const [hud, setHud] = useState<WorldHudSnapshot>({
    speedKmh: 0,
    playerX: -24,
    playerZ: 95.5,
    playerYaw: Math.PI / 2,
    nearSchoolParking: false,
    nearbyGameId: null,
    nearbySignText: null,
    nearbyCrystalId: null,
    isInWater: false,
    helicopterActive: false,
    bowlingKnocked: 0,
    cansKnocked: 0,
  });

  const [crystalToast, setCrystalToast] = useState<string | null>(null);

  // Keep body.dataset.state & html.dark synced
  useEffect(() => {
    document.body.dataset.state = started ? (activeModal ? 'modal' : 'playing') : 'title';
    if (engineRef.current) {
      engineRef.current.setMode(started ? (activeModal ? 'modal' : 'playing') : 'title');
    }
  }, [started, activeModal]);

  useEffect(() => {
    if (timeMode === 'night') {
      document.documentElement.classList.add('dark');
    } else {
      document.documentElement.classList.remove('dark');
    }
    engineRef.current?.applyTimeMode(timeMode);
  }, [timeMode]);

  // Fetch WordPress config on boot
  useEffect(() => {
    let alive = true;
    fetchMvccaConfig().then((cfg) => {
      if (!alive) return;
      setConfig(cfg);
      if (cfg.timeMode !== 'auto') {
        setTimeMode(cfg.timeMode);
      }
    });
    return () => {
      alive = false;
    };
  }, []);

  // Stable refs for engine callbacks
  const handleTriggerGameRef = useRef<(gameId: GameId) => void>(() => {});
  handleTriggerGameRef.current = (gameId: GameId) => {
    if (gameId === 'bowling') {
      engineRef.current?.throwBallAtActiveGame('bowling');
    } else if (gameId === 'cans') {
      engineRef.current?.throwBallAtActiveGame('cans');
    } else {
      setActiveModal(gameId);
    }
  };

  const handleCollectCrystalRef = useRef<(id: number) => void>(() => {});
  handleCollectCrystalRef.current = (id: number) => {
    setCrystals((prev) => {
      if (prev.collectedIds.includes(id)) return prev;
      const next: CrystalState = {
        ...prev,
        collectedIds: [...prev.collectedIds, id],
      };
      try {
        localStorage.setItem(CRYSTALS_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // ignore
      }
      setCrystalToast(`Cristallo Blu #${id} raccolto! (${next.collectedIds.length}/3)`);
      window.setTimeout(() => setCrystalToast(null), 3500);
      return next;
    });
  };

  // Mount Three.js + cannon-es Engine ONCE
  useEffect(() => {
    const el = canvasMountRef.current;
    if (!el) return;

    const engine = new MvccaWorldEngine(el, config, garage, timeMode, crystals, {
      onHudUpdate: (snap) => setHud(snap),
      onTriggerGame: (gid) => handleTriggerGameRef.current(gid),
      onCollectCrystal: (cid) => handleCollectCrystalRef.current(cid),
    });
    engine.setMode(autostart ? 'playing' : 'title');
    engineRef.current = engine;

    return () => {
      engine.dispose();
      engineRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleStart = useCallback(() => {
    setStarted(true);
    document.body.dataset.state = 'playing';
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
  }, []);

  // Title Screen Enter/Space handshake
  useEffect(() => {
    if (started) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        handleStart();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [started, handleStart]);

  // Gyroscope orientation listener
  useEffect(() => {
    if (!gyroOn) {
      engineRef.current?.setGyroSteer(false, 0);
      return;
    }
    const onOrientation = (e: DeviceOrientationEvent) => {
      const gamma = e.gamma ?? 0; // left/right tilt [-90, 90]
      const steer = Math.max(-1, Math.min(1, -gamma / 32));
      engineRef.current?.setGyroSteer(true, steer);
    };
    window.addEventListener('deviceorientation', onOrientation);
    return () => window.removeEventListener('deviceorientation', onOrientation);
  }, [gyroOn]);

  const handleGarageChange = (next: GarageConfig) => {
    setGarage(next);
    engineRef.current?.setGarageConfig(next);
    try {
      localStorage.setItem(GARAGE_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // ignore
    }
  };

  const cycleTimeMode = (e: React.MouseEvent<HTMLButtonElement>) => {
    e.currentTarget.blur();
    setTimeMode((prev) => (prev === 'day' ? 'sunset' : prev === 'sunset' ? 'night' : 'day'));
  };

  const toggleAudio = (e: React.MouseEvent<HTMLButtonElement>) => {
    e.currentTarget.blur();
    const next = audioSynth.toggle();
    setAudioOn(next);
  };

  const toggleGyro = async (e: React.MouseEvent<HTMLButtonElement>) => {
    e.currentTarget.blur();
    const devEvent = DeviceOrientationEvent as unknown as {
      requestPermission?: () => Promise<'granted' | 'denied'>;
    };
    if (!gyroOn && typeof devEvent?.requestPermission === 'function') {
      try {
        const perm = await devEvent.requestPermission();
        if (perm !== 'granted') return;
      } catch {
        return;
      }
    }
    setGyroOn((v) => !v);
  };

  const toggleFullscreen = (e: React.MouseEvent<HTMLButtonElement>) => {
    e.currentTarget.blur();
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen?.().then(() => setIsFullscreen(true)).catch(() => {});
    } else {
      document.exitFullscreen?.().then(() => setIsFullscreen(false)).catch(() => {});
    }
  };

  const handleUnlockSecret = () => {
    setCrystals((prev) => {
      const next = { ...prev, secretUnlocked: true };
      try {
        localStorage.setItem(CRYSTALS_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // ignore
      }
      return next;
    });
  };

  const nearbyGame = hud.nearbyGameId ? GAMES_REGISTRY[hud.nearbyGameId] : null;

  return (
    <div className="relative w-full h-full overflow-hidden">
      {/* Isolated WebGL Canvas Container */}
      <div
        ref={canvasMountRef}
        data-testid="mvcca-canvas"
        className="absolute inset-0 w-full h-full"
      />

      {/* TITLE SCREEN OVERLAY */}
      {!started && (
        <div className="fixed inset-0 z-40 flex items-center justify-start p-6 sm:p-12 pointer-events-none">
          <div className="riso-box max-w-md p-6 sm:p-8 pointer-events-auto">
            <div className="flex items-center gap-3 mb-4">
              <div className="bg-[#181818] text-[#FAF7F0] px-2.5 py-1 text-lg font-extrabold tracking-tight">
                MVCCA
              </div>
              <span className="text-xs font-extrabold uppercase tracking-wider text-[#FF48B0]">
                IIS VALDICHIANA · CHIUSI
              </span>
            </div>

            <h1 className="text-3xl sm:text-4xl font-extrabold leading-[1.08] tracking-tight">
              Benvenuto a <span className="riso-squiggle">MVCCA Land</span>.
            </h1>

            <p className="mt-3 text-sm font-medium opacity-85 leading-relaxed">
              Esplora l’isola di Chiusi in stile Risograph e China Minimal: sali per Via delle Fontanelle fino alla scuola, guida tra mucche Chianine e papere e prova le 7 attrazioni creative.
            </p>

            <div className="mt-6 flex flex-wrap items-center gap-3">
              <button
                type="button"
                data-start="true"
                onClick={handleStart}
                className="riso-btn-pink px-6 py-3 text-sm font-extrabold uppercase tracking-wide"
              >
                Scendi in Strada
              </button>
              <a
                href="https://mvcca.altervista.org/"
                target="_top"
                className="riso-btn px-4 py-3 text-sm font-bold whitespace-nowrap"
              >
                ← Torna al Sito
              </a>
            </div>

            <p className="mt-5 text-[11px] font-bold opacity-70">
              WASD / Frecce Guida · Trascina Visuale 360° · E Interagisci · R Raddrizza
            </p>
          </div>
        </div>
      )}

      {/* ACTIVE GAMEPLAY HUD */}
      {started && (
        <div className="fixed inset-0 z-20 pointer-events-none flex flex-col justify-between p-3 sm:p-4">
          {/* TOP BAR */}
          <div className="flex flex-wrap items-start justify-between gap-3">
            {/* Top-Left MVCCA Navigation */}
            <nav
              aria-label="Navigazione MVCCA"
              className="flex flex-wrap items-center gap-2 pointer-events-auto"
            >
              <a
                href="https://mvcca.altervista.org/"
                target="_top"
                className="riso-btn px-3 py-1.5 text-xs font-extrabold whitespace-nowrap shrink-0"
              >
                ← Torna al Sito
              </a>

              <button
                type="button"
                onClick={(e) => {
                  e.currentTarget.blur();
                  engineRef.current?.focusRoadSpawn();
                }}
                className="riso-btn-pink px-3 py-1.5 text-xs font-extrabold whitespace-nowrap shrink-0"
              >
                🚜 Scendi in strada
              </button>

              <a
                href="https://mvcca.altervista.org/museo-3/"
                target="_top"
                className={`px-3 py-1.5 text-xs font-extrabold whitespace-nowrap shrink-0 border-2 border-[#181818] transition-transform ${
                  hud.nearSchoolParking
                    ? 'bg-[#FFB511] text-[#181818] shadow-[4px_4px_0_#FF48B0] -translate-y-0.5'
                    : 'riso-btn'
                }`}
              >
                🎨 Sali all’ultimo piano
              </a>
            </nav>

            {/* Top-Right Utility Controls */}
            <div className="flex flex-wrap items-center gap-1.5 pointer-events-auto">
              <button
                type="button"
                onClick={cycleTimeMode}
                aria-label="Cambia ora del giorno"
                className="riso-btn px-2.5 py-1.5 text-xs font-extrabold flex items-center gap-1.5 whitespace-nowrap shrink-0"
              >
                {timeMode === 'day' && <Sun className="h-3.5 w-3.5 text-[#FFB511]" />}
                {timeMode === 'sunset' && <Sunset className="h-3.5 w-3.5 text-[#E85D4A]" />}
                {timeMode === 'night' && <Moon className="h-3.5 w-3.5 text-[#0078BF]" />}
                <span>
                  {timeMode === 'day' ? 'Giorno' : timeMode === 'sunset' ? 'Tramonto' : 'Notte'}
                </span>
              </button>

              <button
                type="button"
                onClick={(e) => {
                  e.currentTarget.blur();
                  setActiveModal('garage');
                }}
                aria-label="Apri Garage"
                className="riso-btn px-2.5 py-1.5 text-xs font-extrabold flex items-center gap-1.5 whitespace-nowrap shrink-0"
              >
                <Car className="h-3.5 w-3.5 text-[#FF48B0]" />
                <span>Garage</span>
              </button>

              <button
                type="button"
                onClick={(e) => {
                  e.currentTarget.blur();
                  setActiveModal('map');
                }}
                aria-label="Apri Mappa ed Elicottero"
                className="riso-btn px-2.5 py-1.5 text-xs font-extrabold flex items-center gap-1.5 whitespace-nowrap shrink-0"
              >
                <MapIcon className="h-3.5 w-3.5 text-[#0078BF]" />
                <span>Mappa</span>
              </button>

              <button
                type="button"
                onClick={toggleAudio}
                aria-label={audioOn ? 'Disattiva Audio' : 'Attiva Audio'}
                className={`riso-btn px-2.5 py-1.5 text-xs font-extrabold flex items-center gap-1 whitespace-nowrap shrink-0 ${
                  audioOn ? 'bg-[#4DB870] text-[#181818]' : ''
                }`}
              >
                {audioOn ? <Volume2 className="h-3.5 w-3.5" /> : <VolumeX className="h-3.5 w-3.5" />}
                <span className="hidden sm:inline">Audio</span>
              </button>

              <button
                type="button"
                onClick={toggleGyro}
                aria-label="Attiva o disattiva Giroscopio"
                className={`riso-btn px-2.5 py-1.5 text-xs font-extrabold flex items-center gap-1 whitespace-nowrap shrink-0 ${
                  gyroOn ? 'bg-[#FFB511] text-[#181818]' : ''
                }`}
              >
                <Compass className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Giroscopio</span>
              </button>

              <button
                type="button"
                onClick={toggleFullscreen}
                aria-label="Schermo intero"
                className="riso-btn px-2.5 py-1.5 text-xs font-extrabold flex items-center gap-1 whitespace-nowrap shrink-0"
              >
                {isFullscreen ? <Minimize className="h-3.5 w-3.5" /> : <Maximize className="h-3.5 w-3.5" />}
              </button>
            </div>
          </div>

          {/* CENTER NOTIFICATIONS (Road sign, Helicopter, School Parking, Crystal) */}
          <div className="flex flex-col items-center gap-2 my-auto pointer-events-none">
            {hud.helicopterActive && (
              <div className="riso-box-blue px-4 py-2 text-xs font-extrabold uppercase tracking-wider">
                🚁 Elicottero MVCCA in arrivo — Trasporto a riva in corso...
              </div>
            )}

            {crystalToast && (
              <div className="riso-box-blue px-4 py-2 text-xs font-extrabold flex items-center gap-2">
                <Gem className="h-4 w-4 text-[#0078BF]" />
                <span>{crystalToast}</span>
              </div>
            )}

            {hud.nearbySignText && (
              <div className="riso-box px-4 py-2 text-xs font-extrabold max-w-md text-center">
                🪧 {hud.nearbySignText}
              </div>
            )}
          </div>

          {/* BOTTOM ROW: Joypad + Contextual Station Action + Radar Minimap */}
          <div className="flex items-end justify-between gap-3">
            <div className="flex items-end gap-3">
              <Joypad
                onChange={(steer, throttle) => {
                  engineRef.current?.setJoypad(steer, throttle);
                }}
              />
              <div className="riso-box px-3 py-2 hidden sm:block">
                <div className="text-[10px] font-extrabold uppercase opacity-70">Velocità</div>
                <div className="text-xl font-extrabold tabular-nums leading-tight">
                  {hud.speedKmh} <span className="text-xs font-bold">km/h</span>
                </div>
                <div className="text-[10px] font-bold opacity-75 mt-0.5 flex items-center gap-1">
                  <Gem className="h-3 w-3 text-[#0078BF]" />
                  <span className="tabular-nums">{crystals.collectedIds.length}/3 Cristalli</span>
                </div>
              </div>
            </div>

            {/* Contextual Interactive Prompt */}
            <div className="flex flex-col items-center gap-2 pointer-events-auto">
              {hud.nearSchoolParking && (
                <a
                  href="https://mvcca.altervista.org/museo-3/"
                  target="_top"
                  className="riso-box px-4 py-2.5 text-xs font-extrabold flex items-center gap-2 bg-[#FFB511] text-[#181818]"
                >
                  <span>🏫 Parcheggiato all’IIS Valdichiana · Entra nel Museo (Ultimo Piano)</span>
                </a>
              )}

              {nearbyGame && nearbyGame.id === 'bowling' && (
                <div className="riso-box px-4 py-2.5 flex flex-wrap items-center gap-3">
                  <div className="text-xs font-extrabold">
                    🎳 Bowling Tipografico · Abbattuti:{' '}
                    <span className="tabular-nums text-[#FF48B0]">{hud.bowlingKnocked}/10</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => engineRef.current?.throwBallAtActiveGame('bowling')}
                    className="riso-btn-pink px-3 py-1 text-xs font-extrabold flex items-center gap-1"
                  >
                    <Target className="h-3.5 w-3.5" /> Lancia Palla [E]
                  </button>
                  <button
                    type="button"
                    onClick={() => engineRef.current?.resetBowlingPins()}
                    className="riso-btn px-3 py-1 text-xs font-extrabold flex items-center gap-1"
                  >
                    <RotateCcw className="h-3.5 w-3.5" /> Reset Birilli
                  </button>
                </div>
              )}

              {nearbyGame && nearbyGame.id === 'cans' && (
                <div className="riso-box-blue px-4 py-2.5 flex flex-wrap items-center gap-3">
                  <div className="text-xs font-extrabold">
                    🥫 Barattoli Risograph · Abbattuti:{' '}
                    <span className="tabular-nums text-[#0078BF]">{hud.cansKnocked}/6</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => engineRef.current?.throwBallAtActiveGame('cans')}
                    className="riso-btn-pink px-3 py-1 text-xs font-extrabold flex items-center gap-1"
                  >
                    <Target className="h-3.5 w-3.5" /> Lancia Palla 3D [E]
                  </button>
                  <button
                    type="button"
                    onClick={() => engineRef.current?.resetCansPyramid()}
                    className="riso-btn px-3 py-1 text-xs font-extrabold flex items-center gap-1"
                  >
                    <RotateCcw className="h-3.5 w-3.5" /> Reset Barattoli
                  </button>
                </div>
              )}

              {nearbyGame && nearbyGame.mode === 'modal' && (
                <button
                  type="button"
                  onClick={() => setActiveModal(nearbyGame.id as typeof activeModal)}
                  className="riso-btn-pink px-5 py-2.5 text-sm font-extrabold"
                >
                  [E] Gioca: {nearbyGame.title}
                </button>
              )}
            </div>

            <Minimap
              playerX={hud.playerX}
              playerZ={hud.playerZ}
              playerYaw={hud.playerYaw}
              crystals={crystals}
              isNight={timeMode === 'night'}
              onOpenMap={() => setActiveModal('map')}
            />
          </div>
        </div>
      )}

      {/* MODALS */}
      {activeModal === 'garage' && (
        <GarageModal
          garage={garage}
          onChange={handleGarageChange}
          onClose={() => setActiveModal(null)}
        />
      )}

      {activeModal === 'map' && (
        <MapModal
          config={config}
          playerX={hud.playerX}
          playerZ={hud.playerZ}
          crystals={crystals}
          onAirliftTo={(x, z) => engineRef.current?.summonHelicopterAirlift(x, z)}
          onClose={() => setActiveModal(null)}
        />
      )}

      {activeModal === 'ghigliottina' && (
        <GhigliottinaModal
          rounds={config.ghigliottinaRounds}
          onClose={() => setActiveModal(null)}
        />
      )}

      {activeModal === 'ruota' && (
        <RuotaBriefModal
          phrases={config.ruotaPhrases}
          onClose={() => setActiveModal(null)}
        />
      )}

      {activeModal === 'chianine' && (
        <CorsaChianineModal onClose={() => setActiveModal(null)} />
      )}

      {activeModal === 'slot' && (
        <SlotCreativaModal onClose={() => setActiveModal(null)} />
      )}

      {activeModal === 'enigma' && (
        <EnigmaModal
          crystals={crystals}
          clues={config.enigmaClues}
          onUnlockSecret={handleUnlockSecret}
          onClose={() => setActiveModal(null)}
        />
      )}
    </div>
  );
}
