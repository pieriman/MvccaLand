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
  Palette,
  Eye,
} from 'lucide-react';
import {
  CrystalState,
  GameId,
  GarageConfig,
  MvccaConfig,
  ThemeStyle,
  TimeMode,
  WorldHudSnapshot,
} from './types/config';
import {
  DEFAULT_CONFIG,
  VEHICLE_COLORS,
  fetchMvccaConfig,
  resolveTimeModeFromClock,
} from './services/configService';
import {
  FALLBACK_MUSEUM_DATA,
  MuseumArtwork,
  MuseumExhibitionData,
  fetchMuseumExhibition,
} from './services/museumService';
import { MvccaWorldEngine } from './world/MvccaWorldEngine';
import { MuseumInteriorEngine } from './world/MuseumInteriorEngine';
import { GAMES_REGISTRY } from './games/registry';
import { audioSynth } from './world/audioSynth';
import { Joypad } from './components/Joypad';
import { Minimap } from './components/Minimap';
import { GarageModal } from './components/GarageModal';
import { MapModal } from './components/MapModal';
import { ArtworkModal } from './components/ArtworkModal';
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

function getInitialThemeFromUrl(): ThemeStyle | null {
  if (typeof window === 'undefined') return null;
  const param = new URLSearchParams(window.location.search).get('theme');
  if (param === 'rally' || param === 'riso') return param;
  return null;
}

export default function App() {
  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const museumMountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<MvccaWorldEngine | null>(null);
  const museumEngineRef = useRef<MuseumInteriorEngine | null>(null);

  const urlTheme = getInitialThemeFromUrl();
  const autostart =
    typeof window !== 'undefined' &&
    new URLSearchParams(window.location.search).get('autostart') === '1';

  const [started, setStarted] = useState(autostart);
  const [viewMode, setViewMode] = useState<'island' | 'museum'>('island');
  const [config, setConfig] = useState<MvccaConfig>(DEFAULT_CONFIG);
  const [themeStyle, setThemeStyle] = useState<ThemeStyle>(urlTheme ?? DEFAULT_CONFIG.defaultTheme);
  const userToggledThemeRef = useRef(Boolean(urlTheme));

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

  // Museum state
  const [museumData, setMuseumData] = useState<MuseumExhibitionData | null>(null);
  const [museumCategories, setMuseumCategories] = useState<string[]>([]);
  const [nearArtwork, setNearArtwork] = useState<MuseumArtwork | null>(null);
  const [selectedArtwork, setSelectedArtwork] = useState<MuseumArtwork | null>(null);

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

  // Keep body.dataset.state & engine mode synced
  useEffect(() => {
    const isModalOrMuseum = Boolean(activeModal) || viewMode === 'museum';
    document.body.dataset.state = started
      ? viewMode === 'museum'
        ? 'museum'
        : activeModal
          ? 'modal'
          : 'playing'
      : 'title';
    document.body.dataset.theme = themeStyle;
    if (engineRef.current) {
      engineRef.current.setPaused(viewMode === 'museum');
      engineRef.current.setMode(started ? (isModalOrMuseum ? 'modal' : 'playing') : 'title');
    }
  }, [started, activeModal, viewMode, themeStyle]);

  useEffect(() => {
    if (timeMode === 'night') {
      document.documentElement.classList.add('dark');
    } else {
      document.documentElement.classList.remove('dark');
    }
    engineRef.current?.applyTimeMode(timeMode);
    museumEngineRef.current?.applyTimeMode(timeMode);
  }, [timeMode]);

  useEffect(() => {
    engineRef.current?.applyThemeStyle(themeStyle);
  }, [themeStyle]);

  // Fetch WordPress config on boot
  useEffect(() => {
    let alive = true;
    fetchMvccaConfig().then((cfg) => {
      if (!alive) return;
      setConfig(cfg);
      if (cfg.timeMode !== 'auto') {
        setTimeMode(cfg.timeMode);
      }
      if (!userToggledThemeRef.current) {
        setThemeStyle(cfg.defaultTheme);
      }
    });
    return () => {
      alive = false;
    };
  }, []);

  // Preload WordPress museum posts & categories when entering museum or in background
  useEffect(() => {
    if (museumData) return;
    let alive = true;
    fetchMuseumExhibition().then((data) => {
      if (alive) setMuseumData(data);
    });
    return () => {
      alive = false;
    };
  }, [museumData]);

  // Mount/Dispose 3D Interior Museum Engine when viewMode === 'museum'
  useEffect(() => {
    if (viewMode !== 'museum') return;
    const el = museumMountRef.current;
    if (!el) return;

    const data = museumData ?? FALLBACK_MUSEUM_DATA;
    const museumEngine = new MuseumInteriorEngine(el, data, timeMode, {
      onSelectArtwork: (art) => setSelectedArtwork(art),
      onNearArtwork: (art) => setNearArtwork(art),
    });
    museumEngineRef.current = museumEngine;
    setMuseumCategories(museumEngine.getCategoryAnchorNames());

    return () => {
      museumEngine.dispose();
      museumEngineRef.current = null;
      setNearArtwork(null);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [viewMode, museumData]);

  useEffect(() => {
    museumEngineRef.current?.setModalOpen(Boolean(selectedArtwork));
  }, [selectedArtwork]);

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

  // Mount Three.js + cannon-es Island Engine ONCE
  useEffect(() => {
    const el = canvasMountRef.current;
    if (!el) return;

    const engine = new MvccaWorldEngine(el, config, garage, timeMode, themeStyle, crystals, {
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
    if (!gyroOn || viewMode !== 'island') {
      engineRef.current?.setGyroSteer(false, 0);
      return;
    }
    const onOrientation = (e: DeviceOrientationEvent) => {
      const gamma = e.gamma ?? 0;
      const steer = Math.max(-1, Math.min(1, -gamma / 32));
      engineRef.current?.setGyroSteer(true, steer);
    };
    window.addEventListener('deviceorientation', onOrientation);
    return () => window.removeEventListener('deviceorientation', onOrientation);
  }, [gyroOn, viewMode]);

  const handleGarageChange = (next: GarageConfig) => {
    setGarage(next);
    engineRef.current?.setGarageConfig(next);
    try {
      localStorage.setItem(GARAGE_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // ignore
    }
  };

  const toggleThemeStyle = (e: React.MouseEvent<HTMLButtonElement>) => {
    e.currentTarget.blur();
    userToggledThemeRef.current = true;
    setThemeStyle((prev) => {
      const next: ThemeStyle = prev === 'riso' ? 'rally' : 'riso';
      if (next === 'riso' && viewMode === 'museum') {
        setSelectedArtwork(null);
        setViewMode('island');
      }
      return next;
    });
  };

  const handleEnterTopFloor = (e?: React.MouseEvent<HTMLElement>) => {
    if (e?.currentTarget instanceof HTMLElement) e.currentTarget.blur();
    if (themeStyle === 'riso') {
      const rawUrl = config.museumInkUrl || 'https://mvcca.altervista.org/museo-3/';
      const targetUrl = /^https?:\/\//i.test(rawUrl)
        ? rawUrl
        : `https://mvcca.altervista.org/${rawUrl.replace(/^\/+/, '')}`;
      window.location.href = targetUrl;
      return;
    }
    // Rally mode: external URL only if configured, otherwise in-app 3D Open Space Museum!
    if (config.museumRallyUrl && config.museumRallyUrl.length > 0) {
      const targetUrl = /^https?:\/\//i.test(config.museumRallyUrl)
        ? config.museumRallyUrl
        : `https://mvcca.altervista.org/${config.museumRallyUrl.replace(/^\/+/, '')}`;
      window.location.href = targetUrl;
      return;
    }
    setActiveModal(null);
    setViewMode('museum');
  };

  const handleReturnToRoad = (e: React.MouseEvent<HTMLButtonElement>) => {
    e.currentTarget.blur();
    if (viewMode === 'museum') {
      setSelectedArtwork(null);
      setViewMode('island');
      return;
    }
    engineRef.current?.focusRoadSpawn();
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
      {/* Island 3D WebGL Canvas */}
      <div
        ref={canvasMountRef}
        data-testid="mvcca-canvas"
        className={`absolute inset-0 w-full h-full ${viewMode === 'museum' ? 'hidden' : 'block'}`}
      />

      {/* In-App 3D Interior Museum Canvas (Rally Mode) */}
      {viewMode === 'museum' && (
        <div
          ref={museumMountRef}
          data-testid="mvcca-museum-canvas"
          className="absolute inset-0 w-full h-full"
        />
      )}

      {/* Subtle Warm Risograph Paper Grain Overlay (RISO Mode only) */}
      {themeStyle === 'riso' && viewMode === 'island' && timeMode !== 'night' && (
        <div
          aria-hidden="true"
          className="riso-paper-grain fixed inset-0 z-10 pointer-events-none"
        />
      )}

      {/* TITLE SCREEN OVERLAY */}
      {!started && (
        <div className="fixed inset-0 z-40 flex items-center justify-start p-6 sm:p-12 pointer-events-none">
          <div className="riso-box max-w-md p-6 sm:p-8 pointer-events-auto">
            <div className="flex items-center justify-between gap-3 mb-4">
              <div className="flex items-center gap-3">
                <div className="bg-[#181818] text-[#FAF7F0] px-2.5 py-1 text-lg font-extrabold tracking-tight">
                  MVCCA
                </div>
                <span className="text-xs font-extrabold uppercase tracking-wider text-[#FF48B0]">
                  IIS VALDICHIANA · CHIUSI
                </span>
              </div>

              <button
                type="button"
                data-testid="theme-toggle-title"
                onClick={toggleThemeStyle}
                className="riso-btn px-2.5 py-1 text-[11px] font-extrabold whitespace-nowrap"
              >
                🎨 Stile: {themeStyle === 'riso' ? 'RISO' : 'RALLY'}
              </button>
            </div>

            <h1 className="text-3xl sm:text-4xl font-extrabold leading-[1.08] tracking-tight">
              Benvenuto a <span className="riso-squiggle">MVCCA Land</span>.
            </h1>

            <p className="mt-3 text-sm font-medium opacity-85 leading-relaxed">
              {themeStyle === 'riso'
                ? 'Esplora l’isola di Chiusi in stile Risograph e China Minimal: sali per Via delle Fontanelle fino alla scuola e prova le 7 attrazioni creative.'
                : 'Esplora le colline toscane di Chiusi in stile Art of Rally caldo e fotografico: derapa tra papaveri rossi e sali al Museo 3D all’ultimo piano.'}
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

      {/* ACTIVE GAMEPLAY & MUSEUM HUD */}
      {started && (
        <div className="fixed inset-0 z-20 pointer-events-none flex flex-col justify-between p-3 sm:p-4">
          {/* TOP BAR */}
          <div className="flex flex-wrap items-start justify-between gap-2">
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
                data-testid="btn-return-road"
                onClick={handleReturnToRoad}
                className="riso-btn-pink px-3 py-1.5 text-xs font-extrabold whitespace-nowrap shrink-0"
              >
                🚜 Scendi in strada
              </button>

              {viewMode === 'island' && (
                <button
                  type="button"
                  data-testid="btn-top-floor"
                  onClick={handleEnterTopFloor}
                  className={`px-3 py-1.5 text-xs font-extrabold whitespace-nowrap shrink-0 border-2 border-[#181818] transition-transform cursor-pointer ${
                    hud.nearSchoolParking
                      ? 'bg-[#FFB511] text-[#181818] shadow-[4px_4px_0_#FF48B0] -translate-y-0.5'
                      : 'riso-btn'
                  }`}
                >
                  🎨 Sali all’ultimo piano
                </button>
              )}

              <button
                type="button"
                data-testid="theme-toggle-hud"
                onClick={toggleThemeStyle}
                aria-label="Cambia stile grafico RISO o RALLY"
                className={`riso-btn px-3 py-1.5 text-xs font-extrabold flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
                  themeStyle === 'rally' ? 'bg-[#FFB511] text-[#181818]' : ''
                }`}
              >
                <Palette className="h-3.5 w-3.5 text-[#FF48B0]" />
                <span>Stile: {themeStyle === 'riso' ? 'RISO' : 'RALLY'}</span>
              </button>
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

              {viewMode === 'island' && (
                <>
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
                </>
              )}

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

              {viewMode === 'island' && (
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
              )}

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

          {/* CENTER NOTIFICATIONS */}
          <div className="flex flex-col items-center gap-2 my-auto pointer-events-none">
            {viewMode === 'island' && hud.helicopterActive && (
              <div className="riso-box-blue px-4 py-2 text-xs font-extrabold uppercase tracking-wider">
                🚁 Elicottero MVCCA in arrivo — Trasporto a riva in corso...
              </div>
            )}

            {viewMode === 'island' && crystalToast && (
              <div className="riso-box-blue px-4 py-2 text-xs font-extrabold flex items-center gap-2">
                <Gem className="h-4 w-4 text-[#0078BF]" />
                <span>{crystalToast}</span>
              </div>
            )}

            {viewMode === 'island' && hud.nearbySignText && (
              <div className="riso-box px-4 py-2 text-xs font-extrabold max-w-md text-center">
                🪧 {hud.nearbySignText}
              </div>
            )}
          </div>

          {/* BOTTOM BAR: ISLAND MODE vs MUSEUM MODE */}
          {viewMode === 'island' ? (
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
                  <button
                    type="button"
                    onClick={handleEnterTopFloor}
                    className="riso-box px-4 py-2.5 text-xs font-extrabold flex items-center gap-2 bg-[#FFB511] text-[#181818] cursor-pointer"
                  >
                    <span>🏫 Parcheggiato all’IIS Valdichiana · Entra nel Museo (Ultimo Piano)</span>
                  </button>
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
          ) : (
            <div className="flex items-end justify-between gap-3">
              <div className="flex items-end gap-3">
                <Joypad
                  onChange={(steer, throttle) => {
                    museumEngineRef.current?.setJoypad(steer, throttle);
                  }}
                />
                <div className="riso-box px-3 py-2 hidden sm:block max-w-xs">
                  <div className="text-[10px] font-extrabold uppercase text-[#FF48B0]">
                    ULTIMO PIANO · IIS VALDICHIANA
                  </div>
                  <div className="text-xs font-extrabold mt-0.5">
                    Galleria Contemporanea MVCCA
                  </div>
                  <div className="text-[11px] font-bold opacity-70 mt-0.5">
                    WASD Cammina · Trascina Visuale · Clicca un quadro per i dettagli
                  </div>
                </div>
              </div>

              <div className="flex flex-col items-center gap-2 pointer-events-auto">
                {nearArtwork && (
                  <button
                    type="button"
                    data-testid="btn-open-near-artwork"
                    onClick={() => setSelectedArtwork(nearArtwork)}
                    className="riso-btn-pink px-4 py-2 text-xs font-extrabold flex items-center gap-2"
                  >
                    <Eye className="h-4 w-4" />
                    <span>[E] Esplora opera: {nearArtwork.title}</span>
                  </button>
                )}
              </div>

              {/* Category Quick Jump Panel */}
              <div className="riso-box p-2.5 pointer-events-auto hidden md:block">
                <div className="text-[10px] font-extrabold uppercase opacity-70 mb-1.5">
                  Sale per Categoria ({museumData?.artworks.length ?? FALLBACK_MUSEUM_DATA.artworks.length} opere)
                </div>
                <div className="flex flex-wrap gap-1.5 max-w-[260px]">
                  {museumCategories.map((cat) => (
                    <button
                      key={cat}
                      type="button"
                      onClick={(e) => {
                        e.currentTarget.blur();
                        museumEngineRef.current?.focusCategory(cat);
                      }}
                      className="riso-btn px-2 py-1 text-[11px] font-extrabold uppercase whitespace-nowrap"
                    >
                      {cat}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* MODALS */}
      {activeModal === 'garage' && viewMode === 'island' && (
        <GarageModal
          garage={garage}
          onChange={handleGarageChange}
          onClose={() => setActiveModal(null)}
        />
      )}

      {activeModal === 'map' && viewMode === 'island' && (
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

      {selectedArtwork && (
        <ArtworkModal
          artwork={selectedArtwork}
          onClose={() => setSelectedArtwork(null)}
        />
      )}
    </div>
  );
}
