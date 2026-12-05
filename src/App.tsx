import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Sun,
  Moon,
  Clock,
  Car,
  Map as MapIcon,
  Volume2,
  VolumeX,
  Compass,
  Maximize,
  Minimize,
  Gem,
  Eye,
  Music,
  Cloud,
  CloudFog,
  CloudLightning,
  CloudRain,
  Snowflake,
  Wind,
  Coins,
  Trophy,
  Zap,
  Gamepad2,
  ChevronLeft,
  ChevronRight,
  Flag,
  Megaphone,
  EyeOff,
  Users,
  RotateCw,
  X,
} from 'lucide-react';
import {
  ChiusiWeather,
  WeatherCondition,
  classifySeaState,
  fetchChiusiWeather,
} from './services/weatherService';
import {
  CrystalState,
  DriveControlMode,
  GameId,
  GarageConfig,
  MvccaConfig,
  RewardItem,
  RewardType,
  ThemeStyle,
  TimeMode,
  TimeSetting,
  WorldHudSnapshot,
} from './types/config';
import {
  DEFAULT_CONFIG,
  RANDOMIZABLE_VEHICLES,
  VEHICLE_COLORS,
  fetchMvccaConfig,
  generateRandomGarageConfig,
  resolveSeasonalLightingFromDate,
} from './services/configService';
import {
  MuseumArtwork,
  MuseumExhibitionData,
  fetchMuseumExhibition,
} from './services/museumService';
import { MvccaWorldEngine, PARKING_POS } from './world/MvccaWorldEngine';
import { MuseumInteriorEngine } from './world/MuseumInteriorEngine';
import { GAMES_REGISTRY, getGameDisplayTitle } from './games/registry';
import { audioSynth } from './world/audioSynth';
import {
  GYRO_STEER_DEADZONE_DEG,
  GYRO_STEER_MAX_TILT_DEG,
  computeCalibratedGyroSteer,
  computeQuaternionGyroTiltRightDeg,
} from './world/controlCurves';
import {
  HeadAnglesRad,
  computeMuseumGyroHeadDelta,
  extractMuseumGyroHeadAngles,
} from './world/museumLayout';
import { formatLapTimeMs } from './world/gokartTrack';
import { FOOTBALL_BALL_COLOR_NAMES, FOOTBALL_PITCH } from './world/footballPitch';
import { MvccaMultiplayerClient } from './services/multiplayerService';
import {
  MultiplayerChatMessage,
  MultiplayerStatus,
  RemoteLeaderboardEntry,
} from './types/multiplayer';
import { generateFallbackNickname, validateNickname } from './utils/profanityFilter';
import { normalizeShirtColor, pickRandomShirtColor } from './utils/shirtPalette';
import {
  ViewportLayoutMode,
  classifyViewportMode,
  detectTouchDevice,
  readScreenOrientationAngle,
} from './utils/viewportMode';
import { Joypad } from './components/Joypad';
import { Minimap } from './components/Minimap';
import { GarageModal } from './components/GarageModal';
import { MapModal } from './components/MapModal';
import { RewardsModal } from './components/RewardsModal';
import { ArtworkModal } from './components/ArtworkModal';
import { OmnichordModal } from './components/OmnichordModal';
import { NicknameModal } from './components/NicknameModal';
import { MultiplayerChatBox } from './components/MultiplayerChatBox';
import { GhigliottinaModal } from './games/components/GhigliottinaModal';
import { RuotaBriefModal } from './games/components/RuotaBriefModal';
import { CorsaChianineModal } from './games/components/CorsaChianineModal';
import { SlotCreativaModal } from './games/components/SlotCreativaModal';
import { EnigmaModal } from './games/components/EnigmaModal';
import { BowlingModal } from './games/components/BowlingModal';
import { CansModal } from './games/components/CansModal';

const GARAGE_STORAGE_KEY = 'mvcca_garage_v1';
const CRYSTALS_STORAGE_KEY = 'mvcca_crystals_v1';
const COINS_STORAGE_KEY = 'mvcca_coins_v1';
const REWARDS_STORAGE_KEY = 'mvcca_rewards_v1';
const DRIVE_MODE_STORAGE_KEY = 'mvcca_drive_mode_v1';
const GYRO_INVERT_STORAGE_KEY = 'mvcca_gyro_invert_v1';
const CLIENT_ID_STORAGE_KEY = 'mvcca_client_id_v1';
const NICKNAME_STORAGE_KEY = 'mvcca_nickname_v1';
const SHIRT_COLOR_STORAGE_KEY = 'mvcca_shirt_color_v1';

function loadGyroInverted(): boolean {
  try {
    return localStorage.getItem(GYRO_INVERT_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

function loadOrCreateShirtColor(): string {
  try {
    const raw = localStorage.getItem(SHIRT_COLOR_STORAGE_KEY);
    if (raw && raw.trim()) {
      return normalizeShirtColor(raw);
    }
    const picked = pickRandomShirtColor();
    localStorage.setItem(SHIRT_COLOR_STORAGE_KEY, picked);
    return picked;
  } catch {
    return pickRandomShirtColor();
  }
}

function loadOrCreateClientId(): string {
  try {
    const existing = localStorage.getItem(CLIENT_ID_STORAGE_KEY);
    if (existing && existing.length >= 6) return existing;
    const generated =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : `mv-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
    localStorage.setItem(CLIENT_ID_STORAGE_KEY, generated);
    return generated;
  } catch {
    return `mv-${Date.now().toString(36)}`;
  }
}

function loadSavedNickname(): string | null {
  try {
    const raw = localStorage.getItem(NICKNAME_STORAGE_KEY);
    if (!raw || !raw.trim()) return null;
    const check = validateNickname(raw, 'Creativo');
    return check.ok ? check.nickname : null;
  } catch {
    return null;
  }
}

function loadDriveMode(): DriveControlMode {
  try {
    const raw = localStorage.getItem(DRIVE_MODE_STORAGE_KEY);
    if (raw === 'joypad' || raw === 'pedals_arrows' || raw === 'pedals_gyro') {
      return raw;
    }
  } catch {
    // ignore
  }
  return 'joypad';
}

function loadInitialCoins(defaultStart: number): { value: number; hasSaved: boolean } {
  try {
    const raw = localStorage.getItem(COINS_STORAGE_KEY);
    if (raw !== null) {
      const parsed = Number(raw);
      if (Number.isFinite(parsed) && parsed >= 0) {
        return { value: Math.round(parsed), hasSaved: true };
      }
    }
  } catch {
    // ignore storage errors
  }
  return { value: defaultStart, hasSaved: false };
}

function loadUnlockedRewardIds(): string[] {
  try {
    const raw = localStorage.getItem(REWARDS_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        return parsed.filter((x): x is string => typeof x === 'string');
      }
    }
  } catch {
    // ignore
  }
  return [];
}

function loadGarage(): GarageConfig {
  try {
    const raw = localStorage.getItem(GARAGE_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<GarageConfig> | null;
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        const validVehicle =
          parsed.vehicle && RANDOMIZABLE_VEHICLES.includes(parsed.vehicle)
            ? parsed.vehicle
            : generateRandomGarageConfig().vehicle;
        const validColor =
          typeof parsed.color === 'string' && /^#[0-9A-Fa-f]{6}$/.test(parsed.color)
            ? parsed.color
            : VEHICLE_COLORS[0].hex;
        const validHat = typeof parsed.hat === 'string' ? parsed.hat : 'none';
        return {
          vehicle: validVehicle,
          color: validColor,
          hat: validHat,
        };
      }
    }
    // Brand-new visitor: generate a unique random vehicle, color, and roof accessory & persist it
    const generated = generateRandomGarageConfig();
    localStorage.setItem(GARAGE_STORAGE_KEY, JSON.stringify(generated));
    return generated;
  } catch {
    return generateRandomGarageConfig();
  }
}

function loadCrystals(): CrystalState {
  try {
    const raw = localStorage.getItem(CRYSTALS_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<CrystalState> | null;
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        return {
          collectedIds: Array.isArray(parsed.collectedIds) ? parsed.collectedIds : [],
          secretUnlocked: Boolean(parsed.secretUnlocked),
        };
      }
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

function navigateTopWindow(targetUrl: string): void {
  try {
    if (window.top && window.top !== window) {
      window.top.location.href = targetUrl;
      return;
    }
  } catch {
    // cross-origin iframe fallback
  }
  window.location.href = targetUrl;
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
  const startDirectOnRoad = autostart || urlTheme === 'riso';

  const [configReady, setConfigReady] = useState(startDirectOnRoad);
  const [started, setStarted] = useState(startDirectOnRoad);
  const [viewMode, setViewMode] = useState<'island' | 'museum'>('island');
  const [config, setConfig] = useState<MvccaConfig>(DEFAULT_CONFIG);
  const [themeStyle, setThemeStyle] = useState<ThemeStyle>(urlTheme ?? 'rally');
  const userToggledThemeRef = useRef(Boolean(urlTheme));

  const [garage, setGarage] = useState<GarageConfig>(() => loadGarage());
  const [crystals, setCrystals] = useState<CrystalState>(() => loadCrystals());
  const initialCoinsMeta = useRef(loadInitialCoins(DEFAULT_CONFIG.startCoins));
  const [coins, setCoins] = useState<number>(initialCoinsMeta.current.value);
  const coinsRef = useRef<number>(initialCoinsMeta.current.value);
  const [unlockedRewardIds, setUnlockedRewardIds] = useState<string[]>(() => loadUnlockedRewardIds());

  const [timeSetting, setTimeSetting] = useState<TimeSetting>('live');
  const [timeMode, setTimeMode] = useState<TimeMode>(() =>
    resolveSeasonalLightingFromDate(new Date())
  );

  const [layoutMode, setLayoutMode] = useState<ViewportLayoutMode>(() =>
    typeof window !== 'undefined'
      ? classifyViewportMode(window.innerWidth, window.innerHeight, detectTouchDevice())
      : 'desktop'
  );
  const isMobileLayout = layoutMode !== 'desktop';
  const isTouchCapable =
    isMobileLayout || (typeof window !== 'undefined' && detectTouchDevice());

  const [audioOn, setAudioOn] = useState(false);
  const [driveMode, setDriveMode] = useState<DriveControlMode>(() => loadDriveMode());
  const [gyroInverted, setGyroInverted] = useState<boolean>(() => loadGyroInverted());
  const touchButtonsRef = useRef({ left: false, right: false, gas: false, brake: false });
  const lastGyroTiltRef = useRef(0);
  const gyroZeroTiltRef = useRef<number>(0);
  const lastGyroSteerOutRef = useRef(0);
  const [museumGyroOn, setMuseumGyroOn] = useState<boolean>(
    () => typeof window !== 'undefined' && (detectTouchDevice() || window.innerWidth < 900)
  );
  const museumGyroBaseRef = useRef<HeadAnglesRad | null>(null);
  const museumGyroLastRef = useRef<HeadAnglesRad | null>(null);
  const [showMuseumTip, setShowMuseumTip] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [fsBannerDismissed, setFsBannerDismissed] = useState(false);
  const mobileBottomPadding = isFullscreen
    ? 'calc(24px + env(safe-area-inset-bottom))'
    : 'calc(68px + env(safe-area-inset-bottom))';
  const [orientToast, setOrientToast] = useState<string | null>(null);
  const [limiterToast, setLimiterToast] = useState<string | null>(null);
  const limiterToastTimerRef = useRef<number | null>(null);
  const lapToastTimerRef = useRef<number | null>(null);

  const [activeModal, setActiveModal] = useState<
    | null
    | 'garage'
    | 'map'
    | 'rewards'
    | 'bowling'
    | 'cans'
    | 'ghigliottina'
    | 'ruota'
    | 'chianine'
    | 'slot'
    | 'enigma'
    | 'omnichord'
  >(null);

  // Museum & Weather state
  const [museumData, setMuseumData] = useState<MuseumExhibitionData | null>(null);
  const [museumReloadKey, setMuseumReloadKey] = useState(0);
  const [museumCategories, setMuseumCategories] = useState<string[]>([]);
  const [nearArtwork, setNearArtwork] = useState<MuseumArtwork | null>(null);
  const [selectedArtwork, setSelectedArtwork] = useState<MuseumArtwork | null>(null);
  const [nearElevator, setNearElevator] = useState(false);
  const [elevatorFloor, setElevatorFloor] = useState<string | null>(null);
  const [weather, setWeather] = useState<ChiusiWeather | null>(null);

  const [hud, setHud] = useState<WorldHudSnapshot>({
    speedKmh: 0,
    playerX: -26,
    playerZ: 142,
    playerYaw: Math.PI / 2,
    nearSchoolParking: false,
    nearFerrisWheel: false,
    ridingFerrisWheel: false,
    nearbyGameId: null,
    nearbySignText: null,
    nearbyCrystalId: null,
    isInWater: false,
    inTunnel: false,
    helicopterActive: false,
    turboActive: false,
    turboCooldown01: 0,
    bowlingKnocked: 0,
    cansKnocked: 0,
    inGokartZone: false,
    gokartLapMs: 0,
    gokartBestLapMs: null,
    gokartLastLapMs: null,
    gokartLapCount: 0,
    inUnderpass: false,
    speedLimiterActive: true,
    gokartSectorsVisited: 0,
    gokartTotalSectors: 6,
  });

  const [crystalToast, setCrystalToast] = useState<string | null>(null);
  const [lapToast, setLapToast] = useState<string | null>(null);
  const [goalToast, setGoalToast] = useState<string | null>(null);
  const [engineError, setEngineError] = useState<string | null>(null);

  // Multiplayer Online Real-Time State
  const clientIdRef = useRef<string>(loadOrCreateClientId());
  const mpClientRef = useRef<MvccaMultiplayerClient | null>(null);
  const initialSavedNickRef = useRef<string | null>(loadSavedNickname());
  const [nickname, setNickname] = useState<string>(
    () => initialSavedNickRef.current ?? generateFallbackNickname()
  );
  const [shirtColor] = useState<string>(() => loadOrCreateShirtColor());
  const [showNicknameModal, setShowNicknameModal] = useState<boolean>(false);
  const [mpStatus, setMpStatus] = useState<MultiplayerStatus>('offline');
  const [mpOnlineCount, setMpOnlineCount] = useState<number>(1);
  const [showRemotePlayers, setShowRemotePlayers] = useState<boolean>(true);
  const [chatMuted, setChatMuted] = useState<boolean>(false);
  const chatMutedRef = useRef<boolean>(false);
  const [chatMessages, setChatMessages] = useState<MultiplayerChatMessage[]>([]);
  const [mpLeaderboard, setMpLeaderboard] = useState<RemoteLeaderboardEntry[]>([]);

  const isRiso = themeStyle === 'riso';

  const hasRewardType = useCallback(
    (type: RewardType): boolean => {
      const list = Array.isArray(config?.rewardsList) ? config.rewardsList : [];
      return list.some(
        (item) => item.type === type && unlockedRewardIds.includes(item.id)
      );
    },
    [config?.rewardsList, unlockedRewardIds]
  );

  const boostUnlocked = hasRewardType('boost');
  const trailUnlocked = hasRewardType('trail');
  const heliUnlocked = hasRewardType('heli');
  const hatUnlocked = hasRewardType('hat');

  const addCoins = useCallback((amount: number) => {
    const delta = Math.max(0, Math.round(amount));
    if (delta === 0) return;
    const next = coinsRef.current + delta;
    coinsRef.current = next;
    setCoins(next);
    try {
      localStorage.setItem(COINS_STORAGE_KEY, String(next));
    } catch {
      // ignore
    }
  }, []);

  const spendCoins = useCallback((amount: number): boolean => {
    const cost = Math.max(0, Math.round(amount));
    if (coinsRef.current < cost) return false;
    const next = coinsRef.current - cost;
    coinsRef.current = next;
    setCoins(next);
    try {
      localStorage.setItem(COINS_STORAGE_KEY, String(next));
    } catch {
      // ignore
    }
    return true;
  }, []);

  const handleUnlockReward = useCallback(
    (item: RewardItem): boolean => {
      if (unlockedRewardIds.includes(item.id)) return true;
      if (!spendCoins(item.cost)) return false;
      setUnlockedRewardIds((prev) => {
        const next = [...prev, item.id];
        try {
          localStorage.setItem(REWARDS_STORAGE_KEY, JSON.stringify(next));
        } catch {
          // ignore
        }
        return next;
      });
      return true;
    },
    [unlockedRewardIds, spendCoins]
  );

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
      const shouldPause =
        viewMode === 'museum' || activeModal === 'bowling' || activeModal === 'cans';
      engineRef.current.setPaused(shouldPause);
      engineRef.current.setMode(started ? (isModalOrMuseum ? 'modal' : 'playing') : 'title');
    }
    if (viewMode === 'museum') {
      audioSynth.silenceEngine();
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

  useEffect(() => {
    engineRef.current?.setRewardPerks({
      boostUnlocked,
      confettiTrailUnlocked: trailUnlocked,
      goldHeliUnlocked: heliUnlocked,
    });
  }, [boostUnlocked, trailUnlocked, heliUnlocked]);

  useEffect(() => {
    engineRef.current?.applyWeather(weather);
    museumEngineRef.current?.applyWeather(weather);
  }, [weather]);

  // Real-time 60s seasonal lighting check when timeSetting === 'live'
  useEffect(() => {
    if (timeSetting !== 'live') {
      setTimeMode(timeSetting);
      return;
    }
    const syncSeasonal = () => {
      const next = resolveSeasonalLightingFromDate(new Date());
      setTimeMode((prev) => (prev === next ? prev : next));
    };
    syncSeasonal();
    const id = window.setInterval(syncSeasonal, 60_000);
    return () => window.clearInterval(id);
  }, [timeSetting]);

  // Real-time Open-Meteo Chiusi (SI) weather polling on startup + every 15 minutes
  useEffect(() => {
    let alive = true;
    const pollWeather = () => {
      fetchChiusiWeather().then((w) => {
        if (alive && w) setWeather(w);
      });
    };
    pollWeather();
    const id = window.setInterval(pollWeather, 15 * 60_000);
    return () => {
      alive = false;
      window.clearInterval(id);
    };
  }, []);

  // Fetch WordPress config on boot (cap wait at 1.2s so welcome popup opens crisply even offline)
  useEffect(() => {
    let alive = true;
    const readyCap = window.setTimeout(() => {
      if (alive) setConfigReady(true);
    }, 1200);
    fetchMvccaConfig().then((cfg) => {
      if (!alive) return;
      window.clearTimeout(readyCap);
      setConfig(cfg);
      if (cfg.timeMode === 'day' || cfg.timeMode === 'night') {
        setTimeSetting(cfg.timeMode);
      } else if (cfg.timeMode === 'sunset' || cfg.timeMode === 'dawn') {
        setTimeMode(cfg.timeMode);
      }
      if (!initialCoinsMeta.current.hasSaved) {
        initialCoinsMeta.current.hasSaved = true;
        coinsRef.current = cfg.startCoins;
        setCoins(cfg.startCoins);
        try {
          localStorage.setItem(COINS_STORAGE_KEY, String(cfg.startCoins));
        } catch {
          // ignore
        }
      }
      setConfigReady(true);
    });
    return () => {
      alive = false;
      window.clearTimeout(readyCap);
    };
  }, []);

  // Load WordPress museum posts & categories exclusively from live WP API (no fake fallback works)
  useEffect(() => {
    let alive = true;
    fetchMuseumExhibition().then((data) => {
      if (alive) setMuseumData(data);
    });
    return () => {
      alive = false;
    };
  }, [museumReloadKey]);

  // Mount/Dispose 3D Interior Museum Engine when viewMode === 'museum'
  useEffect(() => {
    if (viewMode !== 'museum') return;
    audioSynth.silenceEngine();
    if (!museumData) return;
    const el = museumMountRef.current;
    if (!el) return;

    let museumEngine: MuseumInteriorEngine | null = null;
    try {
      museumEngine = new MuseumInteriorEngine(el, museumData, timeMode, {
        onSelectArtwork: (art) => setSelectedArtwork(art),
        onNearArtwork: (art) => setNearArtwork(art),
        onNearElevator: (near) => setNearElevator(near),
        onElevatorFloorChange: (label) => setElevatorFloor(label),
        onExitMuseum: () => {
          setSelectedArtwork(null);
          setNearElevator(false);
          setElevatorFloor(null);
          setViewMode('island');
          engineRef.current?.teleportTo(PARKING_POS.x, PARKING_POS.z + 10, Math.PI);
        },
      });
      museumEngine.applyWeather(weather);
      museumEngineRef.current = museumEngine;
      setMuseumCategories(museumEngine.getCategoryAnchorNames());
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Errore inizializzazione Museo 3D';
      setEngineError(msg);
    }

    return () => {
      museumEngine?.dispose();
      museumEngineRef.current = null;
      setNearArtwork(null);
      setNearElevator(false);
      setElevatorFloor(null);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [viewMode, museumData]);

  useEffect(() => {
    museumEngineRef.current?.setModalOpen(Boolean(selectedArtwork));
  }, [selectedArtwork]);

  // Stable refs for engine callbacks
  const handleTriggerGameRef = useRef<(gameId: GameId) => void>(() => {});
  handleTriggerGameRef.current = (gameId: GameId) => {
    setActiveModal(gameId);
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
      setCrystalToast(`Cristallo Blu #${id} raccolto! (${next.collectedIds.length}/3 · +15 🪙)`);
      addCoins(15);
      window.setTimeout(() => setCrystalToast(null), 3500);
      return next;
    });
  };

  const handleGokartLapCompleteRef = useRef<
    (lapMs: number, isNewBest: boolean, coinsAwarded: number, bestLapMs: number | null) => void
  >(() => {});
  handleGokartLapCompleteRef.current = (lapMs, isNewBest, coinsAwarded, bestLapMs) => {
    addCoins(coinsAwarded);
    const timeStr = formatLapTimeMs(lapMs);
    setLapToast(
      isNewBest
        ? `🏆 NUOVO RECORD GO-KART! ${timeStr} · +${coinsAwarded} 🪙`
        : `🏎️ Giro completato in ${timeStr} · +${coinsAwarded} 🪙`
    );
    if (lapToastTimerRef.current) window.clearTimeout(lapToastTimerRef.current);
    lapToastTimerRef.current = window.setTimeout(() => setLapToast(null), 4200);
    if (bestLapMs !== null) {
      mpClientRef.current?.broadcastLapBest(nickname, bestLapMs);
      mpClientRef.current?.updatePresence({
        id: clientIdRef.current,
        nickname,
        zone: viewMode,
        shirtColor,
        bestLapMs,
      });
    }
  };

  const handleGokartLapInvalidRef = useRef<(missingSectors: number) => void>(() => {});
  handleGokartLapInvalidRef.current = () => {
    setLapToast('⚠️ Giro non valido — curva tagliata!');
    if (lapToastTimerRef.current) window.clearTimeout(lapToastTimerRef.current);
    lapToastTimerRef.current = window.setTimeout(() => setLapToast(null), 3800);
  };

  const handleLimiterChangeRef = useRef<(limiterActive: boolean) => void>(() => {});
  handleLimiterChangeRef.current = (limiterActive) => {
    if (!limiterActive) {
      setLimiterToast('🏁 LIMITATORE DISATTIVATO — MASSIMA POTENZA!');
      if (limiterToastTimerRef.current) window.clearTimeout(limiterToastTimerRef.current);
      limiterToastTimerRef.current = window.setTimeout(() => setLimiterToast(null), 3400);
    }
  };

  const handleFootballGoalRef = useRef<
    (side: 'west' | 'east', nextColorHex: number, isRemote?: boolean) => void
  >(() => {});
  handleFootballGoalRef.current = (side, nextColorHex, isRemote) => {
    const colorName = FOOTBALL_BALL_COLOR_NAMES[nextColorHex] ?? 'Colorata';
    const sideLabel = side === 'west' ? 'Porta Ovest' : 'Porta Est';
    setGoalToast(`⚽ GOL! (${sideLabel}) · Palla ${colorName} in arrivo!`);
    window.setTimeout(() => setGoalToast(null), 3600);
    if (!isRemote && engineRef.current) {
      const ball = engineRef.current.getGiantBallState();
      mpClientRef.current?.broadcastBall({
        kind: 'goal',
        goalSide: side,
        x: ball.x,
        y: ball.y,
        z: ball.z,
        vx: ball.vx,
        vy: ball.vy,
        vz: ball.vz,
        colorHex: nextColorHex,
        ts: Date.now(),
      });
    }
  };

  const handleLocalHornRef = useRef<(x: number, y: number, z: number) => void>(() => {});
  handleLocalHornRef.current = (x, y, z) => {
    mpClientRef.current?.broadcastHorn(x, y, z);
  };

  // Mount Three.js + cannon-es Island Engine ONCE
  useEffect(() => {
    const el = canvasMountRef.current;
    if (!el) return;

    let engine: MvccaWorldEngine | null = null;
    try {
      engine = new MvccaWorldEngine(el, config, garage, timeMode, themeStyle, crystals, {
        onHudUpdate: (snap) => setHud(snap),
        onTriggerGame: (gid) => handleTriggerGameRef.current(gid),
        onCollectCrystal: (cid) => handleCollectCrystalRef.current(cid),
        onGokartLapComplete: (lapMs, isNewBest, coinsAwarded, bestLapMs) =>
          handleGokartLapCompleteRef.current(lapMs, isNewBest, coinsAwarded, bestLapMs),
        onGokartLapInvalid: (missing) => handleGokartLapInvalidRef.current(missing),
        onLimiterStateChange: (active) => handleLimiterChangeRef.current(active),
        onFootballGoal: (side, nextColorHex, isRemote) =>
          handleFootballGoalRef.current(side, nextColorHex, isRemote),
        onLocalHorn: (x, y, z) => handleLocalHornRef.current(x, y, z),
      });
      engine.setRewardPerks({
        boostUnlocked,
        confettiTrailUnlocked: trailUnlocked,
        goldHeliUnlocked: heliUnlocked,
      });
      engine.setMode(startDirectOnRoad ? 'playing' : 'title');
      engineRef.current = engine;
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Contesto WebGL non disponibile';
      setEngineError(msg);
    }

    return () => {
      engine?.dispose();
      engineRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Prompt Nickname on first entry into active gameplay if none saved yet (never block ?autostart=1 or ?theme=riso)
  useEffect(() => {
    if (started && !autostart && urlTheme !== 'riso' && !initialSavedNickRef.current) {
      setShowNicknameModal(true);
    }
  }, [started, autostart, urlTheme]);

  useEffect(() => {
    chatMutedRef.current = chatMuted;
  }, [chatMuted]);

  useEffect(() => {
    engineRef.current?.setShowRemotePlayers(showRemotePlayers);
    museumEngineRef.current?.setShowRemotePlayers(showRemotePlayers);
  }, [showRemotePlayers, viewMode, museumData]);

  // Real-time Supabase Multiplayer Presence + Broadcast
  useEffect(() => {
    const client = new MvccaMultiplayerClient(clientIdRef.current, {
      onStatusChange: (status, onlineCount) => {
        setMpStatus(status);
        setMpOnlineCount(onlineCount);
      },
      onRemotePose: (pose) => {
        if (pose.zone === 'island') {
          engineRef.current?.upsertRemotePlayer(pose);
          museumEngineRef.current?.removeRemoteVisitor(pose.id);
        } else {
          museumEngineRef.current?.upsertRemoteVisitor(pose);
          engineRef.current?.removeRemotePlayer(pose.id);
        }
      },
      onRemoteLeave: (clientId) => {
        engineRef.current?.removeRemotePlayer(clientId);
        museumEngineRef.current?.removeRemoteVisitor(clientId);
      },
      onChatMessage: (msg) => {
        if (chatMutedRef.current) return;
        setChatMessages((prev) => [...prev.slice(-79), msg]);
        engineRef.current?.showRemoteBubble(msg.senderId, msg.text);
        museumEngineRef.current?.showRemoteVisitorBubble(msg.senderId, msg.text);
      },
      onHorn: (ev) => {
        engineRef.current?.triggerRemoteHorn(ev.senderId, ev.x, ev.y, ev.z);
      },
      onBallSync: (ev) => {
        engineRef.current?.applyRemoteBallState(ev);
      },
      onLeaderboardChange: (entries) => {
        setMpLeaderboard(entries);
      },
    });
    mpClientRef.current = client;
    client.connect({
      id: clientIdRef.current,
      nickname,
      zone: viewMode,
      shirtColor,
      bestLapMs: hud.gokartBestLapMs,
    });
    return () => {
      client.disconnect();
      mpClientRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    mpClientRef.current?.updatePresence({
      id: clientIdRef.current,
      nickname,
      zone: viewMode,
      shirtColor,
      bestLapMs: hud.gokartBestLapMs,
    });
  }, [nickname, viewMode, shirtColor, hud.gokartBestLapMs]);

  // Broadcast local pose & nearby pitch ball at ~10Hz
  useEffect(() => {
    if (!started) return;
    let ballTick = 0;
    const id = window.setInterval(() => {
      const client = mpClientRef.current;
      if (!client) return;

      const removed = client.pruneStale();
      for (const remId of removed) {
        engineRef.current?.removeRemotePlayer(remId);
        museumEngineRef.current?.removeRemoteVisitor(remId);
      }

      if (viewMode === 'island' && engineRef.current) {
        const pose = engineRef.current.getMultiplayerPose();
        client.broadcastPose({
          ...pose,
          id: clientIdRef.current,
          nickname,
          shirtColor,
          ts: Date.now(),
        });
        ballTick = (ballTick + 1) % 2;
        if (ballTick === 0) {
          const distToPitch = Math.hypot(
            pose.x - FOOTBALL_PITCH.centerX,
            pose.z - FOOTBALL_PITCH.centerZ
          );
          if (distToPitch < 48) {
            const ball = engineRef.current.getGiantBallState();
            client.broadcastBall({
              kind: 'state',
              x: ball.x,
              y: ball.y,
              z: ball.z,
              vx: ball.vx,
              vy: ball.vy,
              vz: ball.vz,
              colorHex: ball.colorHex,
              ts: Date.now(),
            });
          }
        }
      } else if (viewMode === 'museum' && museumEngineRef.current) {
        const mPose = museumEngineRef.current.getPlayerPose();
        client.broadcastPose({
          id: clientIdRef.current,
          nickname,
          zone: 'museum',
          x: Number(mPose.x.toFixed(2)),
          y: Number(mPose.y.toFixed(2)),
          z: Number(mPose.z.toFixed(2)),
          yaw: Number(mPose.yaw.toFixed(3)),
          speedKmh: 0,
          vehicle: garage.vehicle,
          color: garage.color,
          hat: garage.hat,
          shirtColor,
          ts: Date.now(),
        });
      }
    }, 100);
    return () => window.clearInterval(id);
  }, [started, viewMode, nickname, shirtColor, garage]);

  const handleStart = useCallback(() => {
    setStarted(true);
    setViewMode('island');
    document.body.dataset.state = 'playing';
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
  }, []);

  // Title Screen Enter/Space handshake
  useEffect(() => {
    if (started || !configReady) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        handleStart();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [started, configReady, handleStart]);

  // Keep adaptive viewport layout mode synced on resize & orientation changes
  useEffect(() => {
    const syncLayout = () => {
      setLayoutMode(
        classifyViewportMode(window.innerWidth, window.innerHeight, detectTouchDevice())
      );
    };
    syncLayout();
    window.addEventListener('resize', syncLayout);
    window.addEventListener('orientationchange', syncLayout);
    return () => {
      window.removeEventListener('resize', syncLayout);
      window.removeEventListener('orientationchange', syncLayout);
    };
  }, []);

  // Keep fullscreen state synced with browser fullscreen events
  useEffect(() => {
    const onFs = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFs);
    return () => document.removeEventListener('fullscreenchange', onFs);
  }, []);

  // Keep global audio mute strictly authoritative at all times
  useEffect(() => {
    audioSynth.setEnabled(audioOn);
  }, [audioOn]);

  // 6-second auto-hiding tap-to-close guide tip when entering the Rally Museum on mobile/touch
  useEffect(() => {
    if (!started || viewMode !== 'museum') {
      setShowMuseumTip(false);
      return;
    }
    if (isMobileLayout || isTouchCapable) {
      setShowMuseumTip(true);
      const id = window.setTimeout(() => setShowMuseumTip(false), 6000);
      return () => window.clearTimeout(id);
    }
    setShowMuseumTip(false);
  }, [started, viewMode, isMobileLayout, isTouchCapable]);

  // Keep museum gyro automatically enabled when resizing into smartphone layout
  useEffect(() => {
    if (isMobileLayout) {
      setMuseumGyroOn(true);
    }
  }, [isMobileLayout]);

  // On smartphone, never use the circular analog joypad for driving the car (default: Frecce + Pedali)
  const activeIslandDriveMode: DriveControlMode =
    isMobileLayout && driveMode === 'joypad' ? 'pedals_arrows' : driveMode;

  // Live refs so our single global `deviceorientation` listener NEVER unmounts across Museum <-> Road switches
  const viewModeRef = useRef(viewMode);
  const activeIslandDriveModeRef = useRef(activeIslandDriveMode);
  const museumGyroOnRef = useRef(museumGyroOn);
  const gyroInvertedRef = useRef(gyroInverted);
  viewModeRef.current = viewMode;
  activeIslandDriveModeRef.current = activeIslandDriveMode;
  museumGyroOnRef.current = museumGyroOn;
  gyroInvertedRef.current = gyroInverted;

  // Single persistent global `deviceorientation` listener (gimbal-lock-free Three.js Quaternions)
  // Stays mounted across Island <-> Museum transitions so iOS/Android permissions & readings never drop!
  useEffect(() => {
    const onOrientation = (e: DeviceOrientationEvent) => {
      const angle = readScreenOrientationAngle();

      // Always keep driving quaternion tilt fresh (even while inside Museum) for instant Museum -> Road return
      const tiltRight = computeQuaternionGyroTiltRightDeg(e.alpha, e.beta, e.gamma, angle);
      if (tiltRight !== null) {
        lastGyroTiltRef.current = tiltRight;
      }

      if (viewModeRef.current === 'museum') {
        if (!museumGyroOnRef.current) return;
        const head = extractMuseumGyroHeadAngles(e.alpha, e.beta, e.gamma, angle);
        if (!head) return;
        museumGyroLastRef.current = head;
        if (museumGyroBaseRef.current === null) {
          museumGyroBaseRef.current = head;
        }
        const delta = computeMuseumGyroHeadDelta(head, museumGyroBaseRef.current);
        museumEngineRef.current?.setGyroLook(true, delta.yaw, delta.pitch);
        return;
      }

      if (activeIslandDriveModeRef.current === 'pedals_gyro' && tiltRight !== null) {
        const steer = computeCalibratedGyroSteer(
          tiltRight,
          gyroZeroTiltRef.current,
          GYRO_STEER_MAX_TILT_DEG,
          GYRO_STEER_DEADZONE_DEG,
          gyroInvertedRef.current
        );
        lastGyroSteerOutRef.current = steer;
        document.body.dataset.gyroSteer = steer.toFixed(3);
        document.body.dataset.gyroTiltDeg = tiltRight.toFixed(1);
        engineRef.current?.setGyroSteer(true, steer);
      }
    };

    const onScreenRotate = () => {
      // Reset optional custom offset back to true physical horizon (0°) on orientation change
      gyroZeroTiltRef.current = 0;
      lastGyroSteerOutRef.current = 0;
      museumGyroBaseRef.current = null;
      if (viewModeRef.current === 'museum' && museumGyroOnRef.current) {
        museumEngineRef.current?.setGyroLook(true, 0, 0);
      } else if (viewModeRef.current === 'island' && activeIslandDriveModeRef.current === 'pedals_gyro') {
        engineRef.current?.setGyroSteer(true, 0);
      }
    };

    window.addEventListener('deviceorientation', onOrientation);
    window.addEventListener('orientationchange', onScreenRotate);
    const screenOrient = typeof window !== 'undefined' ? window.screen?.orientation : undefined;
    screenOrient?.addEventListener?.('change', onScreenRotate);
    return () => {
      window.removeEventListener('deviceorientation', onOrientation);
      window.removeEventListener('orientationchange', onScreenRotate);
      screenOrient?.removeEventListener?.('change', onScreenRotate);
    };
  }, []);

  // Sync engine gyro active flags cleanly when toggling Museum <-> Road, driveMode, or invert (without removing listener!)
  useEffect(() => {
    if (viewMode === 'museum') {
      engineRef.current?.setGyroSteer(false, 0);
      if (museumGyroOn) {
        museumGyroBaseRef.current = null;
      } else {
        museumEngineRef.current?.setGyroLook(false, 0, 0);
      }
      return;
    }

    museumEngineRef.current?.setGyroLook(false, 0, 0);
    if (activeIslandDriveMode === 'pedals_gyro') {
      const steer = computeCalibratedGyroSteer(
        lastGyroTiltRef.current,
        gyroZeroTiltRef.current,
        GYRO_STEER_MAX_TILT_DEG,
        GYRO_STEER_DEADZONE_DEG,
        gyroInverted
      );
      lastGyroSteerOutRef.current = steer;
      document.body.dataset.gyroSteer = steer.toFixed(3);
      engineRef.current?.setGyroSteer(true, steer);
    } else {
      lastGyroSteerOutRef.current = 0;
      delete document.body.dataset.gyroSteer;
      delete document.body.dataset.gyroTiltDeg;
      engineRef.current?.setGyroSteer(false, 0);
    }
  }, [viewMode, activeIslandDriveMode, museumGyroOn, gyroInverted, museumData]);

  const handleToggleMuseumGyro = useCallback(
    async (e: React.MouseEvent<HTMLButtonElement>) => {
      e.currentTarget.blur();
      if (museumGyroOn) {
        setMuseumGyroOn(false);
        museumEngineRef.current?.setGyroLook(false, 0, 0);
        return;
      }
      if (typeof DeviceOrientationEvent !== 'undefined') {
        const devEvent = DeviceOrientationEvent as unknown as {
          requestPermission?: () => Promise<'granted' | 'denied' | 'prompt' | 'default'>;
        };
        if (typeof devEvent?.requestPermission === 'function') {
          try {
            const perm = await devEvent.requestPermission();
            if (perm === 'denied') return;
          } catch {
            // Allow graceful activation when requestPermission throws on non-iOS browsers
          }
        }
      }
      museumGyroBaseRef.current = museumGyroLastRef.current;
      setMuseumGyroOn(true);
    },
    [museumGyroOn]
  );

  const handleResetMuseumLook = useCallback(
    (e: React.MouseEvent<HTMLButtonElement>) => {
      e.currentTarget.blur();
      museumGyroBaseRef.current = museumGyroLastRef.current;
      museumEngineRef.current?.resetLook();
    },
    []
  );

  const syncTouchButtonsToEngine = useCallback(() => {
    const b = touchButtonsRef.current;
    const steer = (b.right ? 1 : 0) - (b.left ? 1 : 0);
    const throttle = (b.gas ? 1 : 0) - (b.brake ? 1 : 0);
    // Mark digital touch arrows so engine applies smooth progressive steering + natural self-centering
    engineRef.current?.setJoypad(steer, throttle, true);
  }, []);

  const handleChangeDriveMode = useCallback(async (next: DriveControlMode) => {
    if (next === 'pedals_gyro' && typeof DeviceOrientationEvent !== 'undefined') {
      const devEvent = DeviceOrientationEvent as unknown as {
        requestPermission?: () => Promise<'granted' | 'denied' | 'prompt' | 'default'>;
      };
      if (typeof devEvent?.requestPermission === 'function') {
        try {
          const perm = await devEvent.requestPermission();
          if (perm === 'denied') return;
        } catch {
          // On browsers that throw outside HTTPS/iOS gesture, allow UI switch without hard-blocking
        }
      }
    }
    touchButtonsRef.current = { left: false, right: false, gas: false, brake: false };
    engineRef.current?.setJoypad(0, 0, false);
    // Default to true physical horizon (0°); user can optionally tap ⌖ Centra to offset
    gyroZeroTiltRef.current = 0;
    setDriveMode(next);
    try {
      localStorage.setItem(DRIVE_MODE_STORAGE_KEY, next);
    } catch {
      // ignore
    }
  }, []);

  const handleRecenterGyro = useCallback((e: React.MouseEvent<HTMLButtonElement>) => {
    e.currentTarget.blur();
    gyroZeroTiltRef.current = lastGyroTiltRef.current;
    lastGyroSteerOutRef.current = 0;
    document.body.dataset.gyroSteer = '0.000';
    engineRef.current?.setGyroSteer(true, 0);
  }, []);

  const handleToggleGyroInverted = useCallback((e?: React.MouseEvent<HTMLButtonElement>) => {
    e?.currentTarget.blur();
    setGyroInverted((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(GYRO_INVERT_STORAGE_KEY, next ? '1' : '0');
      } catch {
        // ignore
      }
      return next;
    });
  }, []);

  const handleGarageChange = (next: GarageConfig) => {
    setGarage(next);
    engineRef.current?.setGarageConfig(next);
    try {
      localStorage.setItem(GARAGE_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // ignore
    }
  };

  const selectThemeStyle = (next: ThemeStyle, e: React.MouseEvent<HTMLButtonElement>) => {
    e.currentTarget.blur();
    userToggledThemeRef.current = true;
    setThemeStyle(next);
    if (next === 'riso' && viewMode === 'museum') {
      setSelectedArtwork(null);
      setViewMode('island');
    }
  };

  const handleEnterTopFloor = (e?: React.MouseEvent<HTMLElement>) => {
    if (e?.currentTarget instanceof HTMLElement) e.currentTarget.blur();
    if (themeStyle === 'riso') {
      navigateTopWindow('https://mvcca.altervista.org/museo-3/');
      return;
    }
    if (config.museumRallyUrl && config.museumRallyUrl.length > 0) {
      const targetUrl = /^https?:\/\//i.test(config.museumRallyUrl)
        ? config.museumRallyUrl
        : `https://mvcca.altervista.org/${config.museumRallyUrl.replace(/^\/+/, '')}`;
      navigateTopWindow(targetUrl);
      return;
    }
    setStarted(true);
    setActiveModal(null);
    setViewMode('museum');
  };

  const handleReturnToRoad = (e: React.MouseEvent<HTMLButtonElement>) => {
    e.currentTarget.blur();
    if (viewMode === 'museum') {
      setSelectedArtwork(null);
      setViewMode('island');
      engineRef.current?.teleportTo(PARKING_POS.x, PARKING_POS.z + 10, Math.PI);
      return;
    }
    engineRef.current?.focusRoadSpawn();
  };

  const handleSelectTimeSetting = (next: TimeSetting, e: React.MouseEvent<HTMLButtonElement>) => {
    e.currentTarget.blur();
    setTimeSetting(next);
  };

  const handleCycleTimeSetting = (e: React.MouseEvent<HTMLButtonElement>) => {
    e.currentTarget.blur();
    const order: TimeSetting[] = ['live', 'day', 'night'];
    const idx = order.indexOf(timeSetting);
    setTimeSetting(order[(idx + 1) % order.length]);
  };

  const toggleAudio = (e: React.MouseEvent<HTMLButtonElement>) => {
    e.currentTarget.blur();
    const next = audioSynth.toggle();
    setAudioOn(next);
  };

  const cycleDriveMode = async (e: React.MouseEvent<HTMLButtonElement>) => {
    e.currentTarget.blur();
    if (isMobileLayout) {
      const next: DriveControlMode =
        activeIslandDriveMode === 'pedals_arrows' ? 'pedals_gyro' : 'pedals_arrows';
      await handleChangeDriveMode(next);
      return;
    }
    const order: DriveControlMode[] = ['joypad', 'pedals_arrows', 'pedals_gyro'];
    const idx = order.indexOf(driveMode);
    const next = order[(idx + 1) % order.length];
    await handleChangeDriveMode(next);
  };

  const toggleFullscreen = (e: React.MouseEvent<HTMLButtonElement>) => {
    e.currentTarget.blur();
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen?.().then(() => setIsFullscreen(true)).catch(() => {});
    } else {
      document.exitFullscreen?.().then(() => setIsFullscreen(false)).catch(() => {});
    }
  };

  const handleToggleOrientLandscape = async (e: React.MouseEvent<HTMLButtonElement>) => {
    e.currentTarget.blur();
    const orientApi = window.screen?.orientation as
      | (ScreenOrientation & { lock?: (mode: string) => Promise<void>; unlock?: () => void })
      | undefined;

    if (document.fullscreenElement && layoutMode === 'mobile-landscape') {
      try {
        orientApi?.unlock?.();
      } catch {
        // ignore
      }
      try {
        await document.exitFullscreen?.();
      } catch {
        // ignore
      }
      return;
    }

    try {
      if (!document.fullscreenElement) {
        await document.documentElement.requestFullscreen?.();
      }
    } catch {
      // iOS Safari may decline fullscreen silently
    }
    try {
      if (typeof orientApi?.lock === 'function') {
        await orientApi.lock('landscape');
        return;
      }
    } catch {
      // Graceful fallback on iOS Safari / desktop browsers without orientation.lock
    }
    setOrientToast('🔄 Ruota fisicamente il telefono in orizzontale per la vista panoramica');
    window.setTimeout(() => setOrientToast(null), 2600);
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
  const nearbyGameLabel = nearbyGame ? getGameDisplayTitle(nearbyGame, themeStyle) : '';

  const seaState = weather ? classifySeaState(weather.windSpeedKmh) : null;
  const livePhaseLabel =
    timeMode === 'dawn'
      ? 'Alba'
      : timeMode === 'day'
        ? 'Giorno'
        : timeMode === 'sunset'
          ? 'Tramonto'
          : 'Notte';

  const handleSendChat = useCallback(
    (rawText: string, isEmote?: boolean) => {
      const client = mpClientRef.current;
      if (!client) return { ok: false as const, message: 'Chat non inizializzata.' };
      const res = client.sendChat(rawText, nickname, isEmote, shirtColor);
      if (res.ok) {
        setChatMessages((prev) => [...prev.slice(-79), res.msg]);
      }
      return res;
    },
    [nickname, shirtColor]
  );

  return (
    <div
      data-layout-mode={layoutMode}
      className="relative w-full h-[100dvh] overflow-hidden select-none"
    >
      {/* Island 3D WebGL Canvas */}
      <div
        ref={canvasMountRef}
        data-testid="mvcca-canvas"
        className={`absolute inset-0 w-full h-full touch-none ${viewMode === 'museum' ? 'hidden' : 'block'}`}
      />

      {/* In-App 3D Interior Museum Canvas (Rally Mode) */}
      {viewMode === 'museum' && (
        <>
          <div
            ref={museumMountRef}
            data-testid="mvcca-museum-canvas"
            className="absolute inset-0 w-full h-full touch-none"
          />

          {museumData === null && (
            <div className="fixed inset-0 z-30 flex items-center justify-center p-4 pointer-events-none">
              <div
                data-testid="museum-loading-notice"
                className="riso-box rounded-2xl px-6 py-5 max-w-md w-full text-center pointer-events-auto"
              >
                <div className="text-xs font-extrabold uppercase tracking-wider text-[#E85D4A]">
                  MUSEO MVCCA · WORDPRESS
                </div>
                <div className="text-base font-extrabold mt-1">
                  Caricamento opere reali dal Museo...
                </div>
              </div>
            </div>
          )}

          {museumData && museumData.artworks.length === 0 && (
            <div className="fixed inset-0 z-30 flex items-center justify-center p-4 pointer-events-none">
              <div
                data-testid="museum-empty-notice"
                className="riso-box rounded-2xl px-6 py-5 max-w-md w-full text-center pointer-events-auto"
              >
                <div className="text-xs font-extrabold uppercase tracking-wider text-[#E85D4A]">
                  {museumData.source === 'error' ? 'Errore Connessione Museo' : 'Museo Vuoto'}
                </div>
                <h3 className="text-lg font-extrabold mt-1">
                  Nessuna opera disponibile al momento
                </h3>
                <p className="text-xs font-medium opacity-80 mt-2">
                  {museumData.errorMessage ||
                    'Impossibile caricare le opere reali da WordPress. Verifica la connessione o riprova.'}
                </p>
                <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
                  <button
                    type="button"
                    data-testid="btn-retry-museum"
                    onClick={() => {
                      setMuseumData(null);
                      setMuseumReloadKey((k) => k + 1);
                    }}
                    className="riso-btn-pink px-4 py-2 text-xs font-extrabold"
                  >
                    Riprova Caricamento
                  </button>
                  <button
                    type="button"
                    onClick={handleReturnToRoad}
                    className="riso-btn px-4 py-2 text-xs font-extrabold"
                  >
                    Torna in strada
                  </button>
                </div>
              </div>
            </div>
          )}
        </>
      )}

      {/* WebGL Engine Fallback Notice if browser blocks WebGL */}
      {engineError && (
        <div className="fixed top-4 left-1/2 -translate-x-1/2 z-50 riso-box px-4 py-2 text-xs font-extrabold text-[#181818] pointer-events-auto">
          ⚠️ Vista 3D non disponibile ({engineError}) · Le attrazioni interattive restano attive.
        </div>
      )}

      {/* Brief Startup Loading Card while WordPress config initializes */}
      {!started && !configReady && (
        <div
          data-testid="loading-splash"
          className="fixed inset-0 z-40 flex items-center justify-center sm:justify-start p-5 sm:p-12 pointer-events-none"
        >
          <div className="riso-box px-6 py-5 pointer-events-auto">
            <div className="flex items-center gap-3">
              <span className="px-2.5 py-1 text-base font-extrabold bg-[#181818] text-[#FAF7F0]">
                MVCCA
              </span>
              <span className="text-xs font-extrabold uppercase tracking-wider text-[#FF48B0]">
                Caricamento isola di Chiusi...
              </span>
            </div>
          </div>
        </div>
      )}

      {/* INITIAL WELCOME CHOICE POPUP */}
      {!started && configReady && (
        <div
          data-testid="welcome-popup"
          className="fixed inset-0 z-40 flex items-center justify-center sm:justify-start p-5 sm:p-12 pointer-events-none"
        >
          <div
            className={`${
              isRiso ? 'riso-box' : 'riso-box rounded-3xl'
            } max-w-lg w-full p-6 sm:p-8 pointer-events-auto`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
              <div className="flex items-center gap-3">
                <div
                  className={`px-2.5 py-1 text-lg font-extrabold tracking-tight ${
                    isRiso
                      ? 'bg-[#181818] text-[#FAF7F0]'
                      : 'bg-[#E85D4A] text-white rounded-xl'
                  }`}
                >
                  MVCCA
                </div>
                <span
                  className={`text-xs font-extrabold uppercase tracking-wider ${
                    isRiso ? 'text-[#FF48B0]' : 'text-[#E85D4A]'
                  }`}
                >
                  IIS VALDICHIANA · CHIUSI
                </span>
              </div>

              {/* Segmented Style Switch: RISO | RALLY */}
              <div
                role="group"
                aria-label="Cambia stile grafico"
                data-testid="theme-switch-title"
                className={`flex items-center p-0.5 ${
                  isRiso
                    ? 'border-2 border-[#181818] bg-[#FAF7F0] text-[#181818] dark:border-[#FAF7F0] dark:bg-[#1A1D2B] dark:text-[#FAF7F0]'
                    : 'rounded-xl bg-[#FAF7F0] border border-[#1E242E]/15 text-[#1E242E] dark:bg-[#1A1D2B]/95 dark:border-white/20 dark:text-[#FAF7F0]'
                }`}
              >
                <span className="text-[10px] font-extrabold uppercase px-2 opacity-80">
                  Cambia stile:
                </span>
                <button
                  type="button"
                  data-testid="theme-btn-title-riso"
                  onClick={(e) => selectThemeStyle('riso', e)}
                  className={`px-2.5 py-1 text-[11px] font-extrabold cursor-pointer transition-colors ${
                    isRiso
                      ? 'bg-[#FF48B0] text-[#FAF7F0]'
                      : 'text-[#1E242E]/85 dark:text-[#FAF7F0]/85 hover:text-[#1E242E] dark:hover:text-white rounded-lg'
                  }`}
                >
                  RISO
                </button>
                <button
                  type="button"
                  data-testid="theme-btn-title-rally"
                  onClick={(e) => selectThemeStyle('rally', e)}
                  className={`px-2.5 py-1 text-[11px] font-extrabold cursor-pointer transition-colors ${
                    !isRiso
                      ? 'bg-[#E85D4A] text-white rounded-lg shadow-sm'
                      : 'text-[#181818]/85 dark:text-[#FAF7F0]/85 hover:text-[#181818] dark:hover:text-white'
                  }`}
                >
                  RALLY
                </button>
              </div>
            </div>

            <h1 className="text-3xl sm:text-4xl font-extrabold leading-[1.08] tracking-tight">
              Benvenuto a <span className="riso-squiggle">MVCCA Land</span>.
            </h1>

            <p className="mt-3 text-sm font-medium opacity-85 leading-relaxed">
              Questo posto non esiste. Forse. Ma ci sei dentro, quindi prova a fare un giro dentro e fuori dal museo
            </p>

            {/* Primary 2-button Choice */}
            <div className="mt-6 grid grid-cols-1 sm:grid-cols-2 gap-3">
              <button
                type="button"
                data-testid="welcome-btn-museum"
                onClick={handleEnterTopFloor}
                className="riso-btn px-4 py-3.5 text-left flex flex-col justify-between gap-1"
              >
                <span className="text-sm font-extrabold">🎨 VISITA IL MUSEO</span>
                <span className="text-[11px] font-bold opacity-75">
                  Sali all’ultimo piano
                </span>
              </button>

              <button
                type="button"
                data-start="true"
                data-testid="welcome-btn-road"
                onClick={handleStart}
                className="riso-btn-pink px-4 py-3.5 text-left flex flex-col justify-between gap-1"
              >
                <span className="text-sm font-extrabold uppercase tracking-wide">
                  🚜 SCENDI IN STRADA
                </span>
                <span className="text-[11px] font-bold opacity-90">
                  Esplora Chiusi 3D
                </span>
              </button>
            </div>

            <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
              <a
                href="https://mvcca.altervista.org/"
                target="_top"
                className="riso-btn px-3.5 py-2 text-xs font-bold whitespace-nowrap"
              >
                ← Torna al Sito
              </a>
              <span className="text-[11px] font-bold opacity-70">
                {isTouchCapable
                  ? 'Trascina visuale · Frecce / Giroscopio · Tocca per interagire'
                  : 'WASD / Joypad · E Interagisci · R Raddrizza'}
              </span>
            </div>
          </div>
        </div>
      )}

      {/* ACTIVE GAMEPLAY & MUSEUM HUD (Adaptive: Desktop / Mobile Portrait / Mobile Landscape — ZERO Hamburger Menu) */}
      {started && (
        <>
          {/* ==================== DESKTOP HUD (>= 900px non-touch) ==================== */}
          {layoutMode === 'desktop' && (
            <div className="fixed inset-0 z-20 pointer-events-none flex flex-col justify-between p-4">
              {/* TOP BAR (all controls clearly visible, zero menu grouping) */}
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
                      className={`px-3 py-1.5 text-xs font-extrabold whitespace-nowrap shrink-0 transition-transform cursor-pointer ${
                        hud.nearSchoolParking
                          ? isRiso
                            ? 'bg-[#FFB511] text-[#181818] border-2 border-[#181818] shadow-[4px_4px_0_#FF48B0] -translate-y-0.5'
                            : 'bg-[#FFB511] text-[#1E242E] rounded-xl shadow-lg -translate-y-0.5'
                          : 'riso-btn'
                      }`}
                    >
                      🎨 Sali all’ultimo piano
                    </button>
                  )}

                  {/* Segmented Style Switch: RISO | RALLY */}
                  <div
                    role="group"
                    aria-label="Cambia stile grafico RISO o RALLY"
                    data-testid="theme-switch-hud"
                    className={`flex items-center p-0.5 shrink-0 ${
                      isRiso
                        ? 'border-2 border-[#181818] bg-[#FAF7F0] text-[#181818] shadow-[3px_3px_0_#181818] dark:border-[#FAF7F0] dark:bg-[#1A1D2B] dark:text-[#FAF7F0] dark:shadow-[3px_3px_0_#0078BF]'
                        : 'rounded-xl bg-[#FBF8F1]/95 border border-[#1E242E]/15 text-[#1E242E] shadow-sm dark:bg-[#1A1D2B]/95 dark:border-white/20 dark:text-[#FAF7F0]'
                    }`}
                  >
                    <span className="text-[10px] font-extrabold uppercase px-2 opacity-80">
                      Cambia stile:
                    </span>
                    <button
                      type="button"
                      data-testid="theme-btn-hud-riso"
                      onClick={(e) => selectThemeStyle('riso', e)}
                      className={`px-2.5 py-1 text-xs font-extrabold cursor-pointer transition-colors ${
                        isRiso
                          ? 'bg-[#FF48B0] text-[#FAF7F0]'
                          : 'text-[#1E242E]/85 dark:text-[#FAF7F0]/85 hover:text-[#1E242E] dark:hover:text-white rounded-lg'
                      }`}
                    >
                      RISO
                    </button>
                    <button
                      type="button"
                      data-testid="theme-btn-hud-rally"
                      onClick={(e) => selectThemeStyle('rally', e)}
                      className={`px-2.5 py-1 text-xs font-extrabold cursor-pointer transition-colors ${
                        !isRiso
                          ? 'bg-[#E85D4A] text-white rounded-lg shadow-sm'
                          : 'text-[#181818]/85 dark:text-[#FAF7F0]/85 hover:text-[#181818] dark:hover:text-white'
                      }`}
                    >
                      RALLY
                    </button>
                  </div>
                </nav>

                {/* Top-Right Utility Controls */}
                <div className="flex flex-wrap items-center gap-1.5 pointer-events-auto">
                  <div
                    data-testid="mp-status-badge"
                    className="riso-box px-2.5 py-1.5 text-[11px] font-extrabold flex items-center gap-1.5 whitespace-nowrap shrink-0"
                  >
                    {mpStatus === 'online' ? (
                      <>
                        <span aria-hidden="true">🟢</span>
                        <span className="tabular-nums">{mpOnlineCount} Online</span>
                      </>
                    ) : mpStatus === 'connecting' ? (
                      <>
                        <Users className="h-3.5 w-3.5 text-[#FFB511]" />
                        <span>Connessione...</span>
                      </>
                    ) : (
                      <>
                        <Users className="h-3.5 w-3.5 opacity-60" />
                        <span>Modalità Offline</span>
                      </>
                    )}
                  </div>

                  <button
                    type="button"
                    data-testid="btn-edit-nickname"
                    onClick={(e) => {
                      e.currentTarget.blur();
                      setShowNicknameModal(true);
                    }}
                    title="Cambia il tuo Nickname"
                    className="riso-btn px-2.5 py-1.5 text-[11px] font-extrabold whitespace-nowrap shrink-0 flex items-center gap-1.5"
                  >
                    <span
                      aria-hidden="true"
                      className="inline-block w-2.5 h-2.5 border border-[#181818] shrink-0"
                      style={{ backgroundColor: shirtColor }}
                    />
                    <span>@{nickname}</span>
                  </button>

                  <button
                    type="button"
                    data-testid="btn-toggle-remote-players"
                    onClick={(e) => {
                      e.currentTarget.blur();
                      setShowRemotePlayers((v) => !v);
                    }}
                    title={showRemotePlayers ? 'Nascondi altri giocatori' : 'Mostra altri giocatori'}
                    aria-label={showRemotePlayers ? 'Nascondi altri giocatori' : 'Mostra altri giocatori'}
                    className={`riso-btn px-2 py-1.5 text-[11px] font-extrabold flex items-center gap-1 whitespace-nowrap shrink-0 ${
                      !showRemotePlayers ? 'opacity-65' : ''
                    }`}
                  >
                    {showRemotePlayers ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
                    <span>Altri</span>
                  </button>

                  <div
                    data-testid="coins-badge"
                    title="Portafoglio Monete MVCCA"
                    className={`px-2.5 py-1.5 text-xs font-extrabold flex items-center gap-1 whitespace-nowrap shrink-0 tabular-nums ${
                      isRiso
                        ? 'border-2 border-[#181818] bg-[#FFB511] text-[#181818] shadow-[3px_3px_0_#181818]'
                        : 'rounded-xl bg-[#FFB511] text-[#1E242E] shadow-sm'
                    }`}
                  >
                    <Coins className="h-3.5 w-3.5" />
                    <span>{coins} Monete</span>
                  </div>

                  <button
                    type="button"
                    data-testid="btn-open-rewards"
                    onClick={(e) => {
                      e.currentTarget.blur();
                      setActiveModal('rewards');
                    }}
                    aria-label="Apri Negozio Premi"
                    className="riso-btn px-2.5 py-1.5 text-xs font-extrabold flex items-center gap-1 whitespace-nowrap shrink-0"
                  >
                    <Trophy className="h-3.5 w-3.5 text-[#FF48B0]" />
                    <span>Premi</span>
                  </button>

                  {weather && seaState && (
                    <div
                      data-testid="weather-badge"
                      title={`Meteo reale Chiusi: ${weather.label} · Vento ${weather.windSpeedKmh} km/h · ${seaState.label}`}
                      className="riso-box px-2.5 py-1.5 text-[11px] font-bold flex items-center gap-1 whitespace-nowrap shrink-0"
                    >
                      {renderWeatherIcon(weather.condition)}
                      <span className="tabular-nums">Chiusi {Math.round(weather.temperatureC)}°C</span>
                      <span className="opacity-45">·</span>
                      <Wind className="h-3 w-3 opacity-70" />
                      <span className="tabular-nums">{weather.windSpeedKmh} km/h</span>
                      <span className="opacity-45 hidden lg:inline">·</span>
                      <span className="hidden lg:inline">{seaState.label}</span>
                    </div>
                  )}

                  {/* 3-Option Time Selector: Live | Giorno | Notte */}
                  <div
                    role="group"
                    aria-label="Modalità orario e luce"
                    data-testid="time-selector"
                    className={`flex items-center p-0.5 shrink-0 ${
                      isRiso
                        ? 'border-2 border-[#181818] bg-[#FAF7F0] text-[#181818] shadow-[3px_3px_0_#181818] dark:border-[#FAF7F0] dark:bg-[#1A1D2B] dark:text-[#FAF7F0] dark:shadow-[3px_3px_0_#0078BF]'
                        : 'rounded-xl bg-[#FBF8F1]/95 border border-[#1E242E]/15 text-[#1E242E] shadow-sm dark:bg-[#1A1D2B]/95 dark:border-white/20 dark:text-[#FAF7F0]'
                    }`}
                  >
                    <button
                      type="button"
                      data-testid="time-btn-live"
                      onClick={(e) => handleSelectTimeSetting('live', e)}
                      title={`Orario reale stagionale Chiusi (${livePhaseLabel})`}
                      aria-label="Orario Live"
                      className={`px-2 py-1 text-[11px] font-extrabold flex items-center gap-1 cursor-pointer transition-colors ${
                        timeSetting === 'live'
                          ? isRiso
                            ? 'bg-[#0078BF] text-[#FAF7F0]'
                            : 'bg-[#2C6B9E] text-white rounded-lg'
                          : isRiso
                            ? 'text-[#181818]/80 dark:text-[#FAF7F0]/85 hover:text-[#181818] dark:hover:text-white'
                            : 'text-[#1E242E]/80 dark:text-[#FAF7F0]/85 hover:text-[#1E242E] dark:hover:text-white rounded-lg'
                      }`}
                    >
                      <Clock className="h-3 w-3" />
                      <span>Live</span>
                    </button>
                    <button
                      type="button"
                      data-testid="time-btn-day"
                      onClick={(e) => handleSelectTimeSetting('day', e)}
                      aria-label="Modalità Giorno"
                      className={`px-2 py-1 text-[11px] font-extrabold flex items-center gap-1 cursor-pointer transition-colors ${
                        timeSetting === 'day'
                          ? isRiso
                            ? 'bg-[#FFB511] text-[#181818]'
                            : 'bg-[#FFB511] text-[#1E242E] rounded-lg'
                          : isRiso
                            ? 'text-[#181818]/80 dark:text-[#FAF7F0]/85 hover:text-[#181818] dark:hover:text-white'
                            : 'text-[#1E242E]/80 dark:text-[#FAF7F0]/85 hover:text-[#1E242E] dark:hover:text-white rounded-lg'
                      }`}
                    >
                      <Sun className="h-3 w-3" />
                      <span>Giorno</span>
                    </button>
                    <button
                      type="button"
                      data-testid="time-btn-night"
                      onClick={(e) => handleSelectTimeSetting('night', e)}
                      aria-label="Modalità Notte"
                      className={`px-2 py-1 text-[11px] font-extrabold flex items-center gap-1 cursor-pointer transition-colors ${
                        timeSetting === 'night'
                          ? isRiso
                            ? 'bg-[#181818] text-[#FAF7F0] dark:bg-[#FF48B0] dark:text-[#FAF7F0]'
                            : 'bg-[#1E242E] text-white dark:bg-[#E85D4A] rounded-lg'
                          : isRiso
                            ? 'text-[#181818]/80 dark:text-[#FAF7F0]/85 hover:text-[#181818] dark:hover:text-white'
                            : 'text-[#1E242E]/80 dark:text-[#FAF7F0]/85 hover:text-[#1E242E] dark:hover:text-white rounded-lg'
                      }`}
                    >
                      <Moon className="h-3 w-3" />
                      <span>Notte</span>
                    </button>
                  </div>

                  {viewMode === 'island' && (
                    <>
                      <button
                        type="button"
                        data-testid="btn-open-garage"
                        onClick={(e) => {
                          e.currentTarget.blur();
                          setActiveModal('garage');
                        }}
                        aria-label="Apri Garage"
                        className="riso-btn px-2.5 py-1.5 text-xs font-extrabold flex items-center gap-1 whitespace-nowrap shrink-0"
                      >
                        <Car
                          className={`h-3.5 w-3.5 ${isRiso ? 'text-[#FF48B0]' : 'text-[#E85D4A]'}`}
                        />
                        <span>Garage</span>
                      </button>

                      <button
                        type="button"
                        data-testid="btn-open-map"
                        onClick={(e) => {
                          e.currentTarget.blur();
                          setActiveModal('map');
                        }}
                        aria-label="Apri Mappa ed Elicottero"
                        className="riso-btn px-2.5 py-1.5 text-xs font-extrabold flex items-center gap-1 whitespace-nowrap shrink-0"
                      >
                        <MapIcon className="h-3.5 w-3.5 text-[#0078BF]" />
                        <span>Mappa</span>
                      </button>
                    </>
                  )}

                  <button
                    type="button"
                    data-testid="btn-toggle-audio"
                    onClick={toggleAudio}
                    aria-label={audioOn ? 'Disattiva Audio' : 'Attiva Audio'}
                    className={`riso-btn px-2.5 py-1.5 text-xs font-extrabold flex items-center gap-1 whitespace-nowrap shrink-0 ${
                      audioOn ? '!bg-[#4DB870] !text-[#181818]' : ''
                    }`}
                  >
                    {audioOn ? <Volume2 className="h-3.5 w-3.5" /> : <VolumeX className="h-3.5 w-3.5" />}
                    <span>Audio</span>
                  </button>

                  {viewMode === 'island' && (
                    <button
                      type="button"
                      data-testid="btn-cycle-drive-mode"
                      onClick={cycleDriveMode}
                      title="Cambia controlli touch: Joypad Morbido / Frecce + Pedali / Giroscopio + 2 Pedali"
                      aria-label="Cambia controlli guida touch"
                      className={`riso-btn px-2.5 py-1.5 text-xs font-extrabold flex items-center gap-1 whitespace-nowrap shrink-0 ${
                        driveMode !== 'joypad' ? '!bg-[#FFB511] !text-[#181818]' : ''
                      }`}
                    >
                      {driveMode === 'pedals_gyro' ? (
                        <Compass className="h-3.5 w-3.5" />
                      ) : (
                        <Gamepad2 className="h-3.5 w-3.5" />
                      )}
                      <span>
                        {driveMode === 'joypad'
                          ? 'Joypad'
                          : driveMode === 'pedals_arrows'
                            ? 'Frecce + Pedali'
                            : 'Giro + Pedali'}
                      </span>
                    </button>
                  )}

                  <button
                    type="button"
                    data-testid="btn-fullscreen"
                    onClick={toggleFullscreen}
                    aria-label="Schermo intero"
                    className="riso-btn px-2.5 py-1.5 text-xs font-extrabold flex items-center gap-1 whitespace-nowrap shrink-0"
                  >
                    {isFullscreen ? <Minimize className="h-3.5 w-3.5" /> : <Maximize className="h-3.5 w-3.5" />}
                  </button>
                </div>
              </div>

              {/* DESKTOP GO-KART STOPWATCH & LEADERBOARD — MID-TOP RIGHT (center road view completely clear!) */}
              {viewMode === 'island' && hud.inGokartZone && (
                <div
                  data-testid="gokart-lap-hud-container"
                  className="fixed right-4 top-28 z-20 flex flex-col items-end gap-1.5 pointer-events-none"
                >
                  <div
                    data-testid="gokart-lap-hud"
                    className={`px-3.5 py-2.5 flex flex-col gap-2 min-w-[215px] pointer-events-auto ${
                      isRiso ? 'riso-box-blue' : 'riso-box rounded-2xl'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5">
                        <Flag className="h-4 w-4 text-[#FF48B0]" />
                        <span className="text-[10px] font-extrabold uppercase tracking-wider">
                          Pista Go-Kart 1000m
                        </span>
                      </div>
                      <span
                        data-testid="gokart-sectors-badge"
                        className="text-[10px] font-black tabular-nums px-1.5 py-0.5 bg-[#181818]/10 dark:bg-white/15 rounded"
                      >
                        {hud.gokartSectorsVisited ?? 0}/{hud.gokartTotalSectors ?? 6}
                      </span>
                    </div>
                    <div className="grid grid-cols-2 gap-3 pt-1 border-t border-current/15">
                      <div>
                        <div className="text-[9px] font-extrabold uppercase opacity-70">Giro Attuale</div>
                        <div className="text-lg font-extrabold tabular-nums leading-tight">
                          {formatLapTimeMs(hud.gokartLapMs)}
                        </div>
                      </div>
                      <div>
                        <div className="text-[9px] font-extrabold uppercase opacity-70">Miglior Giro</div>
                        <div className="text-lg font-extrabold tabular-nums leading-tight text-[#0078BF]">
                          {formatLapTimeMs(hud.gokartBestLapMs)}
                        </div>
                      </div>
                    </div>
                    <div className="text-[10px] font-bold opacity-80">
                      {hud.gokartLapCount > 0
                        ? `${hud.gokartLapCount} giri completati`
                        : 'Passa sotto START · 6 settori obbligatori'}
                    </div>
                  </div>

                  {mpLeaderboard.length > 0 && (
                    <div
                      data-testid="gokart-live-leaderboard"
                      className="riso-box px-3 py-1.5 text-[11px] font-extrabold flex flex-col items-end gap-0.5 pointer-events-auto"
                    >
                      <span className="uppercase text-[10px] text-[#FF48B0]">🏁 Classifica Sessione</span>
                      {mpLeaderboard.slice(0, 3).map((entry, idx) => (
                        <span key={entry.id} className="tabular-nums">
                          #{idx + 1} {entry.nickname} ({formatLapTimeMs(entry.bestLapMs)})
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* CENTER NOTIFICATIONS */}
              <div className="flex flex-col items-center gap-2 my-auto pointer-events-none">
                {viewMode === 'island' && goalToast && (
                  <div
                    data-testid="football-goal-banner"
                    className="px-6 py-3 text-lg font-black uppercase tracking-wider bg-[#FFB511] text-[#181818] border-[3px] border-[#181818] shadow-[5px_5px_0_#FF48B0]"
                  >
                    {goalToast}
                  </div>
                )}

                {viewMode === 'island' && limiterToast && (
                  <div
                    data-testid="limiter-toast"
                    className="px-4 py-2 text-xs font-black uppercase tracking-wider bg-[#FFB511] text-[#181818] border-2 border-[#181818] shadow-[4px_4px_0_#FF48B0]"
                  >
                    {limiterToast}
                  </div>
                )}

                {viewMode === 'island' && hud.helicopterActive && (
                  <div className="riso-box-blue px-4 py-2 text-xs font-extrabold uppercase tracking-wider">
                    🚁 Elicottero MVCCA in arrivo — Trasporto in corso...
                  </div>
                )}

                {viewMode === 'island' && hud.inTunnel && (
                  <div className="riso-box px-4 py-1.5 text-xs font-extrabold uppercase tracking-wider">
                    🚇 Galleria Collina Chiusi · Sotto l’IIS Valdichiana
                  </div>
                )}

                {viewMode === 'island' && hud.inUnderpass && (
                  <div className="px-4 py-1.5 text-xs font-black uppercase tracking-wider bg-[#FF48B0] text-[#FAF7F0] border-2 border-[#181818] shadow-[3px_3px_0_#181818]">
                    ⚡ Sottopasso Boost &gt;&gt;&gt; Rampa BLOCCO CREATIVO (168 km/h)
                  </div>
                )}

                {viewMode === 'island' && lapToast && (
                  <div
                    data-testid="gokart-lap-toast"
                    className="riso-box px-4 py-2 text-xs font-extrabold flex items-center gap-2"
                  >
                    <Flag className="h-4 w-4 text-[#FF48B0]" />
                    <span>{lapToast}</span>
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

              {/* DESKTOP BOTTOM BAR: ISLAND vs MUSEUM */}
              {viewMode === 'island' ? (
                <div className="flex items-end justify-between gap-3">
                  <div className="flex items-end gap-3 min-w-0">
                    {driveMode === 'joypad' && (
                      <Joypad
                        themeStyle={themeStyle}
                        onChange={(steer, throttle) => {
                          engineRef.current?.setJoypad(steer, throttle, false);
                        }}
                      />
                    )}

                    {driveMode === 'pedals_arrows' && (
                      <div
                        data-testid="touch-arrows"
                        className="flex items-end gap-2 pointer-events-auto"
                      >
                        <button
                          type="button"
                          aria-label="Sterza a sinistra"
                          data-testid="btn-steer-left"
                          onPointerDown={(e) => {
                            e.stopPropagation();
                            e.currentTarget.setPointerCapture(e.pointerId);
                            touchButtonsRef.current.left = true;
                            syncTouchButtonsToEngine();
                          }}
                          onPointerUp={(e) => {
                            e.stopPropagation();
                            touchButtonsRef.current.left = false;
                            syncTouchButtonsToEngine();
                          }}
                          onPointerCancel={() => {
                            touchButtonsRef.current.left = false;
                            syncTouchButtonsToEngine();
                          }}
                          className="riso-btn touch-none w-16 h-16 flex items-center justify-center active:translate-y-0.5"
                        >
                          <ChevronLeft className="h-7 w-7" />
                        </button>
                        <button
                          type="button"
                          aria-label="Sterza a destra"
                          data-testid="btn-steer-right"
                          onPointerDown={(e) => {
                            e.stopPropagation();
                            e.currentTarget.setPointerCapture(e.pointerId);
                            touchButtonsRef.current.right = true;
                            syncTouchButtonsToEngine();
                          }}
                          onPointerUp={(e) => {
                            e.stopPropagation();
                            touchButtonsRef.current.right = false;
                            syncTouchButtonsToEngine();
                          }}
                          onPointerCancel={() => {
                            touchButtonsRef.current.right = false;
                            syncTouchButtonsToEngine();
                          }}
                          className="riso-btn touch-none w-16 h-16 flex items-center justify-center active:translate-y-0.5"
                        >
                          <ChevronRight className="h-7 w-7" />
                        </button>
                      </div>
                    )}

                    {driveMode === 'pedals_gyro' && (
                      <div
                        data-testid="touch-gyro-controls"
                        className="flex items-center gap-1.5 pointer-events-auto"
                      >
                        <button
                          type="button"
                          data-testid="btn-recenter-gyro"
                          onClick={handleRecenterGyro}
                          className="riso-btn-pink px-3 py-2.5 text-xs font-extrabold flex items-center gap-1.5"
                        >
                          <Compass className="h-4 w-4" />
                          <span>⌖ Centra</span>
                        </button>
                        <button
                          type="button"
                          data-testid="btn-invert-gyro"
                          aria-pressed={gyroInverted}
                          onClick={handleToggleGyroInverted}
                          className={`riso-btn px-2.5 py-2.5 text-xs font-extrabold ${
                            gyroInverted ? '!bg-[#FFB511] !text-[#181818]' : ''
                          }`}
                        >
                          ⇄ Inverti
                        </button>
                      </div>
                    )}

                    <div className="riso-box px-3.5 py-2.5">
                      <div className="flex items-center justify-between gap-2 text-[10px] font-extrabold uppercase opacity-75">
                        <span>Velocità</span>
                        <span className={hud.inUnderpass ? 'text-[#FF48B0]' : hud.speedLimiterActive ? 'opacity-70' : 'text-[#0078BF]'}>
                          {hud.inUnderpass ? '⚡ BOOST' : hud.speedLimiterActive ? 'MAX 75' : 'OPEN'}
                        </span>
                      </div>
                      <div className="text-xl font-extrabold tabular-nums leading-tight">
                        {hud.speedKmh} <span className="text-xs font-bold">km/h</span>
                      </div>
                      <div className="text-[10px] font-bold opacity-75 mt-0.5 flex items-center gap-1">
                        <Gem className="h-3 w-3 text-[#0078BF]" />
                        <span className="tabular-nums">{crystals.collectedIds.length}/3 Cristalli</span>
                      </div>
                    </div>

                    <button
                      type="button"
                      data-testid="btn-horn"
                      onClick={(e) => {
                        e.currentTarget.blur();
                        engineRef.current?.triggerHorn();
                      }}
                      title="Suona Clacson [H]"
                      aria-label="Suona Clacson"
                      className="riso-btn pointer-events-auto px-2.5 py-2 text-xs font-extrabold flex items-center gap-1"
                    >
                      <Megaphone className="h-4 w-4 text-[#FF48B0]" />
                      <span>[H]</span>
                    </button>

                    <MultiplayerChatBox
                      themeStyle={themeStyle}
                      messages={chatMessages}
                      chatMuted={chatMuted}
                      isOffline={mpStatus === 'offline'}
                      onToggleMute={() => setChatMuted((m) => !m)}
                      onSendMessage={handleSendChat}
                    />

                    {boostUnlocked && (
                      <button
                        type="button"
                        data-testid="btn-turbo"
                        disabled={hud.turboCooldown01 > 0}
                        onClick={(e) => {
                          e.currentTarget.blur();
                          engineRef.current?.triggerTurbo();
                        }}
                        className={`pointer-events-auto px-3 py-2.5 text-xs font-extrabold flex items-center gap-1.5 ${
                          hud.turboActive
                            ? 'riso-btn-pink animate-pulse'
                            : hud.turboCooldown01 > 0
                              ? 'riso-btn opacity-55 cursor-not-allowed'
                              : 'riso-btn-pink'
                        }`}
                      >
                        <Zap className="h-4 w-4" />
                        <span>
                          {hud.turboActive
                            ? 'TURBO!'
                            : hud.turboCooldown01 > 0
                              ? `${Math.ceil(hud.turboCooldown01 * 4.2)}s`
                              : 'Turbo'}
                        </span>
                      </button>
                    )}
                  </div>

                  {/* Contextual Interactive Prompt */}
                  <div className="flex flex-col items-center gap-2 pointer-events-auto">
                    {hud.nearSchoolParking && (
                      <button
                        type="button"
                        onClick={handleEnterTopFloor}
                        className={`px-4 py-2.5 text-xs font-extrabold flex items-center gap-2 cursor-pointer ${
                          isRiso
                            ? 'riso-box bg-[#FFB511] text-[#181818]'
                            : 'bg-[#FFB511] text-[#1E242E] rounded-2xl shadow-xl'
                        }`}
                      >
                        <span>🏫 Parcheggiato all’IIS Valdichiana · Entra nel Museo (Ultimo Piano)</span>
                      </button>
                    )}

                    {nearbyGame && nearbyGame.id === 'omnichord' && (
                      <button
                        type="button"
                        data-testid="btn-open-omnichord"
                        onClick={() => setActiveModal('omnichord')}
                        className="riso-btn-pink px-5 py-2.5 text-sm font-extrabold flex items-center gap-2"
                      >
                        <Music className="h-4 w-4" />
                        <span>[E] Suona Omnichord & Piano 3D</span>
                      </button>
                    )}

                    {hud.ridingFerrisWheel && (
                      <div className="riso-box px-4 py-2.5 flex flex-wrap items-center gap-3">
                        <span className="text-xs font-extrabold">
                          🎡 In cabina panoramica · Trascina per esplorare Chiusi a 360°
                        </span>
                        <button
                          type="button"
                          data-testid="btn-exit-ferris"
                          onClick={() => engineRef.current?.exitFerrisWheel()}
                          className="riso-btn-pink px-3 py-1 text-xs font-extrabold"
                        >
                          Scendi dalla Ruota [E / ESC]
                        </button>
                      </div>
                    )}

                    {!hud.ridingFerrisWheel && hud.nearFerrisWheel && !nearbyGame && (
                      <button
                        type="button"
                        data-testid="btn-enter-ferris"
                        onClick={() => engineRef.current?.enterFerrisWheel()}
                        className="riso-btn-pink px-5 py-2.5 text-sm font-extrabold"
                      >
                        🎡 [E] Sali sulla Ruota Panoramica
                      </button>
                    )}

                    {nearbyGame && nearbyGame.mode === 'modal' && nearbyGame.id !== 'omnichord' && (
                      <button
                        type="button"
                        data-testid={`btn-play-${nearbyGame.id}`}
                        onClick={() => setActiveModal(nearbyGame.id as typeof activeModal)}
                        className="riso-btn-pink px-5 py-2.5 text-sm font-extrabold"
                      >
                        [E] Gioca: {nearbyGameLabel}
                      </button>
                    )}
                  </div>

                  {/* Right Cluster: Pedals + Minimap */}
                  <div className="flex items-end gap-2.5">
                    {(driveMode === 'pedals_arrows' || driveMode === 'pedals_gyro') && (
                      <div
                        data-testid="touch-pedals"
                        className="flex items-end gap-1.5 pointer-events-auto"
                      >
                        <button
                          type="button"
                          aria-label="Freno e retromarcia"
                          data-testid="btn-pedal-brake"
                          onPointerDown={(e) => {
                            e.stopPropagation();
                            e.currentTarget.setPointerCapture(e.pointerId);
                            touchButtonsRef.current.brake = true;
                            syncTouchButtonsToEngine();
                          }}
                          onPointerUp={(e) => {
                            e.stopPropagation();
                            touchButtonsRef.current.brake = false;
                            syncTouchButtonsToEngine();
                          }}
                          onPointerCancel={() => {
                            touchButtonsRef.current.brake = false;
                            syncTouchButtonsToEngine();
                          }}
                          className="riso-btn touch-none w-14 h-24 flex flex-col items-center justify-center gap-1 text-[10px] font-extrabold uppercase"
                        >
                          <span className="text-sm">■</span>
                          <span>FRENO</span>
                        </button>
                        <button
                          type="button"
                          aria-label="Acceleratore"
                          data-testid="btn-pedal-gas"
                          onPointerDown={(e) => {
                            e.stopPropagation();
                            e.currentTarget.setPointerCapture(e.pointerId);
                            touchButtonsRef.current.gas = true;
                            syncTouchButtonsToEngine();
                          }}
                          onPointerUp={(e) => {
                            e.stopPropagation();
                            touchButtonsRef.current.gas = false;
                            syncTouchButtonsToEngine();
                          }}
                          onPointerCancel={() => {
                            touchButtonsRef.current.gas = false;
                            syncTouchButtonsToEngine();
                          }}
                          className="riso-btn-pink touch-none w-14 h-24 flex flex-col items-center justify-center gap-1 text-[10px] font-extrabold uppercase"
                        >
                          <span className="text-sm">▲</span>
                          <span>GAS</span>
                        </button>
                      </div>
                    )}

                    <Minimap
                      themeStyle={themeStyle}
                      playerX={hud.playerX}
                      playerZ={hud.playerZ}
                      playerYaw={hud.playerYaw}
                      crystals={crystals}
                      isNight={timeMode === 'night'}
                      onOpenMap={() => setActiveModal('map')}
                    />
                  </div>
                </div>
              ) : (
                <div className="flex items-end justify-between gap-3 pb-3">
                  <div className="flex items-end gap-3 min-w-0">
                    <Joypad
                      themeStyle={themeStyle}
                      onChange={(steer, throttle) => {
                        museumEngineRef.current?.setJoypad(steer, throttle);
                      }}
                    />
                    <div className="riso-box px-3.5 py-2.5 max-w-xs">
                      <div className="text-[10px] font-extrabold uppercase text-[#E85D4A]">
                        ULTIMO PIANO · IIS VALDICHIANA
                      </div>
                      <div className="text-xs font-extrabold mt-0.5">
                        Galleria Contemporanea MVCCA
                      </div>
                      <div className="text-[11px] font-bold opacity-70 mt-0.5">
                        {isTouchCapable
                          ? 'Trascina sullo schermo o ruota il dispositivo · Usa la manopola'
                          : 'WASD Cammina · Trascina Visuale · R Raddrizza · Clicca un quadro'}
                      </div>
                    </div>
                    <button
                      type="button"
                      data-testid="btn-museum-recenter"
                      onClick={handleResetMuseumLook}
                      title="Riporta lo sguardo dritto davanti a te (tasto R)"
                      aria-label="Raddrizza lo sguardo"
                      className="riso-btn pointer-events-auto px-3 py-2 text-xs font-extrabold whitespace-nowrap shrink-0"
                    >
                      ⌖ Raddrizza
                    </button>
                    <MultiplayerChatBox
                      themeStyle={themeStyle}
                      messages={chatMessages}
                      chatMuted={chatMuted}
                      isOffline={mpStatus === 'offline'}
                      onToggleMute={() => setChatMuted((m) => !m)}
                      onSendMessage={handleSendChat}
                    />
                  </div>

                  <div className="flex flex-col items-center gap-2 pointer-events-auto">
                    {elevatorFloor && (
                      <div
                        data-testid="museum-elevator-floor"
                        className="px-5 py-2.5 text-sm font-extrabold bg-[#002FA7] text-white rounded-2xl border-2 border-[#FF48B0] shadow-xl flex items-center gap-2"
                      >
                        <span>🛗 Ascensore Panoramico · {elevatorFloor}</span>
                      </div>
                    )}

                    {nearElevator && !elevatorFloor && (
                      <button
                        type="button"
                        data-testid="btn-museum-elevator"
                        onClick={() => museumEngineRef.current?.triggerElevatorExit()}
                        className="riso-btn-pink px-5 py-2.5 text-sm font-extrabold flex items-center gap-2"
                      >
                        <span>🛗 [E] Prendi Ascensore (Piano 4 → Piano 0)</span>
                      </button>
                    )}

                    {nearArtwork && !elevatorFloor && (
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

                  <div className="riso-box p-2.5 pointer-events-auto">
                    <div className="flex items-center justify-between gap-2 mb-1.5">
                      <div className="text-[10px] font-extrabold uppercase opacity-70">
                        Sale Principali ({museumData?.artworks.length ?? 0} opere)
                      </div>
                      <button
                        type="button"
                        data-testid="btn-panel-elevator"
                        onClick={(e) => {
                          e.currentTarget.blur();
                          museumEngineRef.current?.triggerElevatorExit();
                        }}
                        className="px-2 py-0.5 text-[10px] font-extrabold rounded bg-[#002FA7] text-white hover:opacity-90 cursor-pointer"
                      >
                        🛗 Piano 0
                      </button>
                    </div>
                    <div className="flex flex-wrap gap-1.5 max-w-[260px]">
                      {museumCategories.map((cat) => (
                        <button
                          key={cat}
                          type="button"
                          onClick={(e) => {
                            e.currentTarget.blur();
                            museumGyroBaseRef.current = museumGyroLastRef.current;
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

          {/* ==================== MOBILE PORTRAIT HUD (2 tidy rows, NO hamburger, NO minimap) ==================== */}
          {layoutMode === 'mobile-portrait' && (
            <div
              data-testid="mobile-portrait-hud"
              className="fixed inset-0 z-20 pointer-events-none flex flex-col justify-between px-2 pt-2"
              style={{
                paddingTop: 'max(8px, env(safe-area-inset-top))',
                paddingBottom: mobileBottomPadding,
              }}
            >
              {/* TOP 2 COMPACT ROWS */}
              <div className="flex flex-col gap-1.5">
                {/* Row 1: Navigation, Coins, Online, Weather, Style Switch, Remote Toggle */}
                <div className="flex items-center justify-between gap-1 pointer-events-auto overflow-x-auto no-scrollbar">
                  <div className="flex items-center gap-1 shrink-0">
                    <a
                      href="https://mvcca.altervista.org/"
                      target="_top"
                      aria-label="Torna al Sito"
                      className="riso-btn px-2 py-1 text-[10px] font-extrabold whitespace-nowrap shrink-0"
                    >
                      ←
                    </a>
                    {viewMode === 'island' ? (
                      <button
                        type="button"
                        data-testid="btn-top-floor"
                        onClick={handleEnterTopFloor}
                        className={`px-2 py-1 text-[10px] font-extrabold whitespace-nowrap shrink-0 cursor-pointer ${
                          hud.nearSchoolParking
                            ? 'bg-[#FFB511] text-[#181818] border-2 border-[#181818]'
                            : 'riso-btn-pink'
                        }`}
                      >
                        🎨 Museo
                      </button>
                    ) : (
                      <button
                        type="button"
                        data-testid="btn-return-road"
                        onClick={handleReturnToRoad}
                        className="riso-btn-pink px-2 py-1 text-[10px] font-extrabold whitespace-nowrap shrink-0"
                      >
                        🚜 Strada
                      </button>
                    )}
                    <div
                      data-testid="coins-badge"
                      className={`px-1.5 py-1 text-[10px] font-extrabold flex items-center gap-0.5 whitespace-nowrap shrink-0 tabular-nums ${
                        isRiso
                          ? 'border-2 border-[#181818] bg-[#FFB511] text-[#181818]'
                          : 'rounded-lg bg-[#FFB511] text-[#1E242E]'
                      }`}
                    >
                      <span aria-hidden="true">🪙</span>
                      <span>{coins}</span>
                    </div>
                    <button
                      type="button"
                      data-testid="mp-status-badge"
                      onClick={(e) => {
                        e.currentTarget.blur();
                        setShowNicknameModal(true);
                      }}
                      title={`@${nickname} · Tocca per cambiare nickname`}
                      aria-label={`Stato multiplayer e nickname ${nickname}`}
                      className="riso-box px-1.5 py-1 text-[10px] font-extrabold flex items-center gap-0.5 whitespace-nowrap shrink-0 tabular-nums cursor-pointer"
                    >
                      {mpStatus === 'online' ? (
                        <>
                          <span aria-hidden="true">🟢</span>
                          <span>{mpOnlineCount}</span>
                        </>
                      ) : (
                        <>
                          <Users className="h-3 w-3 opacity-70" />
                          <span>Off</span>
                        </>
                      )}
                    </button>
                    {weather && (
                      <div
                        data-testid="weather-badge"
                        className="riso-box px-1.5 py-1 text-[10px] font-bold flex items-center gap-0.5 whitespace-nowrap shrink-0 tabular-nums"
                      >
                        {renderWeatherIcon(weather.condition)}
                        <span>{Math.round(weather.temperatureC)}°</span>
                      </div>
                    )}
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    <div
                      role="group"
                      aria-label="Cambia stile RISO o RALLY"
                      data-testid="theme-switch-hud"
                      className={`flex items-center p-0.5 shrink-0 ${
                        isRiso
                          ? 'border-2 border-[#181818] bg-[#FAF7F0] text-[#181818]'
                          : 'rounded-lg bg-[#FBF8F1]/95 border border-[#1E242E]/15 text-[#1E242E]'
                      }`}
                    >
                      <button
                        type="button"
                        data-testid="theme-btn-hud-riso"
                        onClick={(e) => selectThemeStyle('riso', e)}
                        className={`px-1.5 py-0.5 text-[9px] font-extrabold cursor-pointer ${
                          isRiso ? 'bg-[#FF48B0] text-white' : 'opacity-75'
                        }`}
                      >
                        RISO
                      </button>
                      <button
                        type="button"
                        data-testid="theme-btn-hud-rally"
                        onClick={(e) => selectThemeStyle('rally', e)}
                        className={`px-1.5 py-0.5 text-[9px] font-extrabold cursor-pointer ${
                          !isRiso ? 'bg-[#E85D4A] text-white rounded' : 'opacity-75'
                        }`}
                      >
                        RALLY
                      </button>
                    </div>
                    <button
                      type="button"
                      data-testid="btn-toggle-remote-players"
                      onClick={(e) => {
                        e.currentTarget.blur();
                        setShowRemotePlayers((v) => !v);
                      }}
                      aria-label={showRemotePlayers ? 'Nascondi altri giocatori' : 'Mostra altri giocatori'}
                      className={`riso-btn px-1.5 py-1 text-[10px] flex items-center justify-center shrink-0 ${
                        !showRemotePlayers ? 'opacity-60' : ''
                      }`}
                    >
                      {showRemotePlayers ? <Eye className="h-3 w-3" /> : <EyeOff className="h-3 w-3" />}
                    </button>
                  </div>
                </div>

                {/* Row 2: Mappa, Audio, Orario, Garage, Premi, Controlli, Chat, Horn, Fullscreen, Orienta */}
                <div className="flex items-center justify-between gap-1 pointer-events-auto overflow-x-auto no-scrollbar">
                  <div className="flex items-center gap-1 shrink-0">
                    {viewMode === 'island' && (
                      <button
                        type="button"
                        data-testid="btn-open-map"
                        onClick={(e) => {
                          e.currentTarget.blur();
                          setActiveModal('map');
                        }}
                        aria-label="Apri Mappa ed Elicottero"
                        className="riso-btn px-2 py-1 text-[10px] font-extrabold flex items-center gap-1 whitespace-nowrap shrink-0"
                      >
                        <span aria-hidden="true">🗺️</span>
                        <span>Mappa</span>
                      </button>
                    )}

                    <button
                      type="button"
                      data-testid="btn-toggle-audio"
                      onClick={toggleAudio}
                      aria-label={audioOn ? 'Disattiva Audio' : 'Attiva Audio'}
                      className={`riso-btn px-1.5 py-1 text-[10px] font-extrabold flex items-center justify-center shrink-0 ${
                        audioOn ? '!bg-[#4DB870] !text-[#181818]' : ''
                      }`}
                    >
                      {audioOn ? <Volume2 className="h-3.5 w-3.5" /> : <VolumeX className="h-3.5 w-3.5" />}
                    </button>

                    <button
                      type="button"
                      data-testid="time-selector"
                      onClick={handleCycleTimeSetting}
                      aria-label={`Orario ${timeSetting === 'live' ? 'Live' : timeSetting === 'day' ? 'Giorno' : 'Notte'} — tocca per cambiare`}
                      className="riso-btn px-1.5 py-1 text-[10px] font-extrabold flex items-center gap-0.5 whitespace-nowrap shrink-0"
                    >
                      {timeSetting === 'live' ? (
                        <Clock className="h-3 w-3 text-[#0078BF]" />
                      ) : timeSetting === 'day' ? (
                        <Sun className="h-3 w-3 text-[#FFB511]" />
                      ) : (
                        <Moon className="h-3 w-3 text-[#FF48B0]" />
                      )}
                      <span>{timeSetting === 'live' ? 'Live' : timeSetting === 'day' ? 'Giorno' : 'Notte'}</span>
                    </button>

                    {viewMode === 'island' && (
                      <button
                        type="button"
                        data-testid="btn-open-garage"
                        onClick={(e) => {
                          e.currentTarget.blur();
                          setActiveModal('garage');
                        }}
                        aria-label="Apri Garage"
                        className="riso-btn px-1.5 py-1 text-[10px] flex items-center justify-center shrink-0"
                      >
                        <Car className={`h-3.5 w-3.5 ${isRiso ? 'text-[#FF48B0]' : 'text-[#E85D4A]'}`} />
                      </button>
                    )}

                    <button
                      type="button"
                      data-testid="btn-open-rewards"
                      onClick={(e) => {
                        e.currentTarget.blur();
                        setActiveModal('rewards');
                      }}
                      aria-label="Apri Negozio Premi"
                      className="riso-btn px-1.5 py-1 text-[10px] flex items-center justify-center shrink-0"
                    >
                      <Trophy className="h-3.5 w-3.5 text-[#FF48B0]" />
                    </button>

                    {viewMode === 'island' ? (
                      <button
                        type="button"
                        data-testid="btn-cycle-drive-mode"
                        onClick={cycleDriveMode}
                        aria-label={
                          activeIslandDriveMode === 'pedals_gyro'
                            ? 'Controlli: Giroscopio + Pedali (tocca per Frecce)'
                            : 'Controlli: Frecce + Pedali (tocca per Giroscopio)'
                        }
                        title={
                          activeIslandDriveMode === 'pedals_gyro'
                            ? 'Giroscopio + 2 Pedali'
                            : 'Frecce + Pedali'
                        }
                        className={`riso-btn px-1.5 py-1 text-[10px] font-extrabold flex items-center gap-0.5 shrink-0 ${
                          activeIslandDriveMode === 'pedals_gyro' ? '!bg-[#FFB511] !text-[#181818]' : ''
                        }`}
                      >
                        {activeIslandDriveMode === 'pedals_gyro' ? (
                          <Compass className="h-3.5 w-3.5" />
                        ) : (
                          <Gamepad2 className="h-3.5 w-3.5" />
                        )}
                      </button>
                    ) : (
                      <button
                        type="button"
                        data-testid="btn-museum-gyro"
                        onClick={(e) => {
                          void handleToggleMuseumGyro(e);
                        }}
                        aria-label={
                          museumGyroOn
                            ? 'Giroscopio visuale attivo (tocca per disattivare)'
                            : 'Attiva giroscopio visuale nel Museo'
                        }
                        title="Giroscopio visuale Museo"
                        className={`riso-btn px-1.5 py-1 text-[10px] font-extrabold flex items-center gap-0.5 shrink-0 ${
                          museumGyroOn ? '!bg-[#FFB511] !text-[#181818]' : ''
                        }`}
                      >
                        <Compass className="h-3.5 w-3.5" />
                      </button>
                    )}

                    <MultiplayerChatBox
                      compact
                      themeStyle={themeStyle}
                      messages={chatMessages}
                      chatMuted={chatMuted}
                      isOffline={mpStatus === 'offline'}
                      onToggleMute={() => setChatMuted((m) => !m)}
                      onSendMessage={handleSendChat}
                    />
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    {viewMode === 'island' && (
                      <button
                        type="button"
                        data-testid="btn-horn"
                        onClick={(e) => {
                          e.currentTarget.blur();
                          engineRef.current?.triggerHorn();
                        }}
                        aria-label="Suona Clacson"
                        className="riso-btn px-1.5 py-1 text-[10px] flex items-center justify-center shrink-0"
                      >
                        <Megaphone className="h-3.5 w-3.5 text-[#FF48B0]" />
                      </button>
                    )}

                    <button
                      type="button"
                      data-testid="btn-fullscreen"
                      onClick={toggleFullscreen}
                      aria-label={isFullscreen ? 'Esci da schermo intero' : 'Attiva schermo intero'}
                      className={`riso-btn px-1.5 py-1 text-[10px] flex items-center justify-center shrink-0 ${
                        !isFullscreen ? 'btn-fullscreen-pulse' : ''
                      }`}
                    >
                      {isFullscreen ? <Minimize className="h-3.5 w-3.5" /> : <Maximize className="h-3.5 w-3.5" />}
                    </button>

                    <button
                      type="button"
                      data-testid="btn-orient-landscape"
                      onClick={(e) => {
                        void handleToggleOrientLandscape(e);
                      }}
                      aria-label="Orienta in orizzontale"
                      title="Orienta in orizzontale"
                      className="riso-btn px-1.5 py-1 text-[10px] flex items-center justify-center shrink-0"
                    >
                      <RotateCw className="h-3.5 w-3.5 text-[#0078BF]" />
                    </button>
                  </div>
                </div>

                {/* Large, high-contrast Fullscreen invitation banner when NOT in Fullscreen (Portrait: Island & Museum) */}
                {!isFullscreen && !fsBannerDismissed && (
                  <div
                    data-testid="mobile-fullscreen-banner"
                    className={`pointer-events-auto border-[2.5px] border-[#181818] bg-[#FAF7F0] text-[#181818] shadow-[4px_4px_0px_#181818] px-3.5 py-2.5 flex flex-col gap-2 ${
                      isRiso ? '' : 'rounded-2xl'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex flex-col gap-0.5">
                        <span className="text-[13px] font-black leading-tight tracking-tight text-[#181818]">
                          📱 Schermo intero consigliato
                        </span>
                        <span className="text-[11px] font-bold leading-snug text-[#181818]/80">
                          {viewMode === 'island'
                            ? 'Rimuovi la barra del browser o ruota in orizzontale per guidare al meglio.'
                            : 'Esplora le sale a tutto schermo senza la barra del browser.'}
                        </span>
                      </div>
                      <button
                        type="button"
                        data-testid="btn-close-fs-banner"
                        onClick={() => setFsBannerDismissed(true)}
                        aria-label="Chiudi avviso schermo intero"
                        className="shrink-0 w-7 h-7 flex items-center justify-center border-2 border-[#181818] bg-white text-[#181818] hover:bg-[#181818] hover:text-white cursor-pointer rounded-md"
                      >
                        <X className="h-4 w-4" />
                      </button>
                    </div>
                    <button
                      type="button"
                      data-testid="btn-banner-fullscreen"
                      onClick={toggleFullscreen}
                      className={`w-full px-3 py-2 border-2 border-[#181818] bg-[#FFB511] hover:bg-[#FF48B0] hover:text-white active:scale-[0.99] text-[#181818] text-[12px] font-black uppercase tracking-wide flex items-center justify-center gap-2 shadow-[2px_2px_0px_#181818] cursor-pointer transition-colors ${
                        isRiso ? '' : 'rounded-xl'
                      }`}
                    >
                      <Maximize className="h-4 w-4 shrink-0" />
                      <span>VAI A SCHERMO INTERO</span>
                    </button>
                  </div>
                )}

                {/* 6-second auto-dismissible tap-to-close Museum Guide Banner (Portrait) */}
                {viewMode === 'museum' && showMuseumTip && (
                  <button
                    type="button"
                    data-testid="museum-guide-tip"
                    onClick={() => setShowMuseumTip(false)}
                    aria-label="Chiudi guida Museo"
                    className="riso-box pointer-events-auto flex items-center justify-between gap-2 px-2.5 py-1.5 text-left text-[10px] font-bold leading-snug cursor-pointer"
                  >
                    <span>
                      👆 Trascina con il dito sullo schermo o ruota il telefono per guardarti intorno · Usa la manopola per camminare
                    </span>
                    <X className="h-3.5 w-3.5 shrink-0 opacity-75" />
                  </button>
                )}

                {/* Compact Go-Kart Stopwatch under Row 2 in Portrait */}
                {viewMode === 'island' && hud.inGokartZone && (
                  <div className="flex justify-end pointer-events-none">
                    <div
                      data-testid="gokart-lap-hud"
                      className={`px-2.5 py-1.5 flex items-center gap-2.5 pointer-events-auto text-[10px] ${
                        isRiso ? 'riso-box-blue' : 'riso-box rounded-xl'
                      }`}
                    >
                      <Flag className="h-3.5 w-3.5 text-[#FF48B0] shrink-0" />
                      <div className="tabular-nums font-extrabold">
                        <span className="opacity-65 mr-1">GIRO</span>
                        {formatLapTimeMs(hud.gokartLapMs)}
                      </div>
                      <div className="tabular-nums font-extrabold text-[#0078BF]">
                        <span className="opacity-65 mr-1">BEST</span>
                        {formatLapTimeMs(hud.gokartBestLapMs)}
                      </div>
                      <span className="tabular-nums font-black px-1 bg-[#181818]/10 rounded">
                        {hud.gokartSectorsVisited ?? 0}/{hud.gokartTotalSectors ?? 6}
                      </span>
                    </div>
                  </div>
                )}
              </div>

              {/* CENTER TOASTS & INTERACTION PROMPTS */}
              <div className="flex flex-col items-center gap-1.5 my-auto pointer-events-none px-2">
                {orientToast && (
                  <div className="riso-box px-3 py-1.5 text-[11px] font-extrabold text-center">
                    {orientToast}
                  </div>
                )}
                {viewMode === 'island' && limiterToast && (
                  <div
                    data-testid="limiter-toast"
                    className="px-3 py-1.5 text-[11px] font-black uppercase text-center bg-[#FFB511] text-[#181818] border-2 border-[#181818]"
                  >
                    {limiterToast}
                  </div>
                )}
                {viewMode === 'island' && goalToast && (
                  <div
                    data-testid="football-goal-banner"
                    className="px-4 py-2 text-xs font-black uppercase text-center bg-[#FFB511] text-[#181818] border-2 border-[#181818]"
                  >
                    {goalToast}
                  </div>
                )}
                {viewMode === 'island' && hud.helicopterActive && (
                  <div className="riso-box-blue px-3 py-1.5 text-[11px] font-extrabold text-center">
                    🚁 Trasporto elicottero...
                  </div>
                )}
                {viewMode === 'island' && hud.inUnderpass && (
                  <div className="px-3 py-1 text-[10px] font-black uppercase bg-[#FF48B0] text-white border-2 border-[#181818]">
                    ⚡ BOOST &gt;&gt;&gt; BLOCCO CREATIVO
                  </div>
                )}
                {viewMode === 'island' && lapToast && (
                  <div
                    data-testid="gokart-lap-toast"
                    className="riso-box px-3 py-1.5 text-[11px] font-extrabold text-center"
                  >
                    {lapToast}
                  </div>
                )}
                {viewMode === 'island' && crystalToast && (
                  <div className="riso-box-blue px-3 py-1.5 text-[11px] font-extrabold text-center">
                    {crystalToast}
                  </div>
                )}
                {viewMode === 'island' && hud.nearbySignText && (
                  <div className="riso-box px-3 py-1.5 text-[10px] font-extrabold text-center max-w-xs">
                    🪧 {hud.nearbySignText}
                  </div>
                )}
              </div>

              {/* BOTTOM RAISED CONTROLS (NO minimap, NO circular Joypad for driving car!) */}
              <div className="flex flex-col gap-2">
                {/* Contextual Prompt right above thumb controls */}
                <div className="flex flex-col items-center gap-1.5 pointer-events-auto">
                  {viewMode === 'island' && hud.nearSchoolParking && (
                    <button
                      type="button"
                      onClick={handleEnterTopFloor}
                      className="px-3 py-1.5 text-[11px] font-extrabold bg-[#FFB511] text-[#181818] rounded-xl border-2 border-[#181818] cursor-pointer"
                    >
                      🏫 Entra nel Museo
                    </button>
                  )}
                  {viewMode === 'island' && nearbyGame && nearbyGame.id === 'omnichord' && (
                    <button
                      type="button"
                      data-testid="btn-open-omnichord"
                      onClick={() => setActiveModal('omnichord')}
                      className="riso-btn-pink px-3.5 py-2 text-xs font-extrabold flex items-center gap-1.5"
                    >
                      <Music className="h-3.5 w-3.5" />
                      <span>Suona Omnichord</span>
                    </button>
                  )}
                  {viewMode === 'island' && hud.ridingFerrisWheel && (
                    <button
                      type="button"
                      data-testid="btn-exit-ferris"
                      onClick={() => engineRef.current?.exitFerrisWheel()}
                      className="riso-btn-pink px-3.5 py-1.5 text-xs font-extrabold"
                    >
                      🎡 Scendi dalla Ruota
                    </button>
                  )}
                  {viewMode === 'island' && !hud.ridingFerrisWheel && hud.nearFerrisWheel && !nearbyGame && (
                    <button
                      type="button"
                      data-testid="btn-enter-ferris"
                      onClick={() => engineRef.current?.enterFerrisWheel()}
                      className="riso-btn-pink px-3.5 py-2 text-xs font-extrabold"
                    >
                      🎡 Sali sulla Ruota
                    </button>
                  )}
                  {viewMode === 'island' && nearbyGame && nearbyGame.mode === 'modal' && nearbyGame.id !== 'omnichord' && (
                    <button
                      type="button"
                      data-testid={`btn-play-${nearbyGame.id}`}
                      onClick={() => setActiveModal(nearbyGame.id as typeof activeModal)}
                      className="riso-btn-pink px-3.5 py-2 text-xs font-extrabold"
                    >
                      Gioca: {nearbyGameLabel}
                    </button>
                  )}
                  {viewMode === 'museum' && elevatorFloor && (
                    <div
                      data-testid="museum-elevator-floor"
                      className="px-3.5 py-1.5 text-xs font-extrabold bg-[#002FA7] text-white rounded-xl border-2 border-[#FF48B0]"
                    >
                      🛗 {elevatorFloor}
                    </div>
                  )}
                  {viewMode === 'museum' && nearElevator && !elevatorFloor && (
                    <button
                      type="button"
                      data-testid="btn-museum-elevator"
                      onClick={() => museumEngineRef.current?.triggerElevatorExit()}
                      className="riso-btn-pink px-3.5 py-2 text-xs font-extrabold"
                    >
                      🛗 Prendi Ascensore (Piano 0)
                    </button>
                  )}
                  {viewMode === 'museum' && nearArtwork && !elevatorFloor && (
                    <button
                      type="button"
                      data-testid="btn-open-near-artwork"
                      onClick={() => setSelectedArtwork(nearArtwork)}
                      className="riso-btn-pink px-3.5 py-1.5 text-xs font-extrabold"
                    >
                      Esplora: {nearArtwork.title}
                    </button>
                  )}
                </div>

                {viewMode === 'island' ? (
                  <div className="flex flex-col gap-1.5">
                    <div className="flex items-center justify-between px-1">
                      <div className="riso-box px-2 py-0.5 text-[11px] font-extrabold tabular-nums">
                        {hud.speedKmh} <span className="text-[9px] opacity-75">km/h</span>
                        <span className="ml-1.5 text-[9px] opacity-70">
                          {hud.inUnderpass ? '⚡BOOST' : hud.speedLimiterActive ? '· 75' : '· FULL'}
                        </span>
                      </div>
                      {boostUnlocked && (
                        <button
                          type="button"
                          data-testid="btn-turbo"
                          disabled={hud.turboCooldown01 > 0}
                          onClick={(e) => {
                            e.currentTarget.blur();
                            engineRef.current?.triggerTurbo();
                          }}
                          className={`pointer-events-auto px-2.5 py-1 text-[10px] font-extrabold flex items-center gap-1 ${
                            hud.turboActive
                              ? 'riso-btn-pink animate-pulse'
                              : hud.turboCooldown01 > 0
                                ? 'riso-btn opacity-55'
                                : 'riso-btn-pink'
                          }`}
                        >
                          <Zap className="h-3 w-3" />
                          <span>{hud.turboCooldown01 > 0 ? `${Math.ceil(hud.turboCooldown01 * 4.2)}s` : 'Turbo'}</span>
                        </button>
                      )}
                    </div>

                    {activeIslandDriveMode === 'pedals_arrows' ? (
                      <div className="flex items-end justify-between gap-2 px-1">
                        <div
                          data-testid="touch-arrows"
                          className="flex items-end gap-2.5 pointer-events-auto"
                        >
                          <button
                            type="button"
                            aria-label="Sterza a sinistra"
                            data-testid="btn-steer-left"
                            onPointerDown={(e) => {
                              e.stopPropagation();
                              e.currentTarget.setPointerCapture(e.pointerId);
                              touchButtonsRef.current.left = true;
                              syncTouchButtonsToEngine();
                            }}
                            onPointerUp={(e) => {
                              e.stopPropagation();
                              touchButtonsRef.current.left = false;
                              syncTouchButtonsToEngine();
                            }}
                            onPointerCancel={() => {
                              touchButtonsRef.current.left = false;
                              syncTouchButtonsToEngine();
                            }}
                            className="riso-btn touch-none w-16 h-16 flex items-center justify-center active:scale-95"
                          >
                            <ChevronLeft className="h-8 w-8" />
                          </button>
                          <button
                            type="button"
                            aria-label="Sterza a destra"
                            data-testid="btn-steer-right"
                            onPointerDown={(e) => {
                              e.stopPropagation();
                              e.currentTarget.setPointerCapture(e.pointerId);
                              touchButtonsRef.current.right = true;
                              syncTouchButtonsToEngine();
                            }}
                            onPointerUp={(e) => {
                              e.stopPropagation();
                              touchButtonsRef.current.right = false;
                              syncTouchButtonsToEngine();
                            }}
                            onPointerCancel={() => {
                              touchButtonsRef.current.right = false;
                              syncTouchButtonsToEngine();
                            }}
                            className="riso-btn touch-none w-16 h-16 flex items-center justify-center active:scale-95"
                          >
                            <ChevronRight className="h-8 w-8" />
                          </button>
                        </div>

                        <div
                          data-testid="touch-pedals"
                          className="flex items-end gap-2.5 pointer-events-auto"
                        >
                          <button
                            type="button"
                            aria-label="Freno e retromarcia"
                            data-testid="btn-pedal-brake"
                            onPointerDown={(e) => {
                              e.stopPropagation();
                              e.currentTarget.setPointerCapture(e.pointerId);
                              touchButtonsRef.current.brake = true;
                              syncTouchButtonsToEngine();
                            }}
                            onPointerUp={(e) => {
                              e.stopPropagation();
                              touchButtonsRef.current.brake = false;
                              syncTouchButtonsToEngine();
                            }}
                            onPointerCancel={() => {
                              touchButtonsRef.current.brake = false;
                              syncTouchButtonsToEngine();
                            }}
                            className="riso-btn touch-none w-16 h-20 flex flex-col items-center justify-center gap-0.5 text-[9px] font-black uppercase leading-tight active:scale-95"
                          >
                            <span className="text-sm">■</span>
                            <span>FRENO</span>
                            <span className="opacity-65 text-[8px]">RETRO</span>
                          </button>
                          <button
                            type="button"
                            aria-label="Acceleratore"
                            data-testid="btn-pedal-gas"
                            onPointerDown={(e) => {
                              e.stopPropagation();
                              e.currentTarget.setPointerCapture(e.pointerId);
                              touchButtonsRef.current.gas = true;
                              syncTouchButtonsToEngine();
                            }}
                            onPointerUp={(e) => {
                              e.stopPropagation();
                              touchButtonsRef.current.gas = false;
                              syncTouchButtonsToEngine();
                            }}
                            onPointerCancel={() => {
                              touchButtonsRef.current.gas = false;
                              syncTouchButtonsToEngine();
                            }}
                            className="riso-btn-pink touch-none w-16 h-20 flex flex-col items-center justify-center gap-1 text-[10px] font-black uppercase active:scale-95"
                          >
                            <span className="text-base">▲</span>
                            <span>GAS</span>
                          </button>
                        </div>
                      </div>
                    ) : (
                      /* Giroscopio + 2 Pedali: FRENO bottom-left, small Centra center, GAS bottom-right */
                      <div
                        data-testid="touch-gyro-controls"
                        className="flex items-end justify-between gap-2 px-1 pointer-events-auto"
                      >
                        <button
                          type="button"
                          aria-label="Freno e retromarcia"
                          data-testid="btn-pedal-brake"
                          onPointerDown={(e) => {
                            e.stopPropagation();
                            e.currentTarget.setPointerCapture(e.pointerId);
                            touchButtonsRef.current.brake = true;
                            syncTouchButtonsToEngine();
                          }}
                          onPointerUp={(e) => {
                            e.stopPropagation();
                            touchButtonsRef.current.brake = false;
                            syncTouchButtonsToEngine();
                          }}
                          onPointerCancel={() => {
                            touchButtonsRef.current.brake = false;
                            syncTouchButtonsToEngine();
                          }}
                          className="riso-btn touch-none w-20 h-20 flex flex-col items-center justify-center gap-0.5 text-[10px] font-black uppercase leading-tight active:scale-95"
                        >
                          <span className="text-sm">■</span>
                          <span>FRENO</span>
                          <span className="opacity-65 text-[8px]">RETRO</span>
                        </button>

                        <div className="flex flex-col items-center gap-1 mb-1">
                          <button
                            type="button"
                            data-testid="btn-recenter-gyro"
                            onClick={handleRecenterGyro}
                            className="riso-btn px-3 py-1.5 text-[10px] font-extrabold"
                          >
                            ⌖ Centra
                          </button>
                          <button
                            type="button"
                            data-testid="btn-invert-gyro"
                            aria-pressed={gyroInverted}
                            onClick={handleToggleGyroInverted}
                            className={`riso-btn px-2.5 py-1 text-[9px] font-extrabold ${
                              gyroInverted ? '!bg-[#FFB511] !text-[#181818]' : ''
                            }`}
                          >
                            ⇄ Inverti{gyroInverted ? ' ✓' : ''}
                          </button>
                        </div>

                        <button
                          type="button"
                          aria-label="Acceleratore"
                          data-testid="btn-pedal-gas"
                          onPointerDown={(e) => {
                            e.stopPropagation();
                            e.currentTarget.setPointerCapture(e.pointerId);
                            touchButtonsRef.current.gas = true;
                            syncTouchButtonsToEngine();
                          }}
                          onPointerUp={(e) => {
                            e.stopPropagation();
                            touchButtonsRef.current.gas = false;
                            syncTouchButtonsToEngine();
                          }}
                          onPointerCancel={() => {
                            touchButtonsRef.current.gas = false;
                            syncTouchButtonsToEngine();
                          }}
                          className="riso-btn-pink touch-none w-20 h-20 flex flex-col items-center justify-center gap-1 text-[11px] font-black uppercase active:scale-95"
                        >
                          <span className="text-base">▲</span>
                          <span>GAS</span>
                        </button>
                      </div>
                    )}
                  </div>
                ) : (
                  /* Museum interior keeps raised soft Joypad for contemplative walking */
                  <div className="flex items-end justify-between gap-2 px-1">
                    <Joypad
                      themeStyle={themeStyle}
                      onChange={(steer, throttle) => {
                        museumEngineRef.current?.setJoypad(steer, throttle);
                      }}
                    />
                    <div className="flex flex-col items-end gap-1.5 pointer-events-auto">
                      <button
                        type="button"
                        data-testid="btn-museum-recenter"
                        onClick={handleResetMuseumLook}
                        aria-label="Raddrizza lo sguardo"
                        className="riso-btn px-3 py-1.5 text-[11px] font-extrabold whitespace-nowrap cursor-pointer"
                      >
                        ⌖ Raddrizza
                      </button>
                      <button
                        type="button"
                        data-testid="btn-panel-elevator"
                        onClick={(e) => {
                          e.currentTarget.blur();
                          museumEngineRef.current?.triggerElevatorExit();
                        }}
                        className="px-3 py-2 text-xs font-extrabold rounded-xl bg-[#002FA7] text-white cursor-pointer"
                      >
                        🛗 Piano 0
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* ==================== MOBILE LANDSCAPE HUD (1 thin top strip + Left & Right vertical edge rails — NO hamburger!) ==================== */}
          {layoutMode === 'mobile-landscape' && (
            <div data-testid="mobile-landscape-hud" className="fixed inset-0 z-20 pointer-events-none">
              {/* Thin Minimal Top-Center Strip */}
              <div
                className="fixed top-1.5 left-1/2 -translate-x-1/2 z-20 flex items-center gap-1 pointer-events-auto max-w-[calc(100vw-8.5rem)] overflow-x-auto no-scrollbar"
                style={{ top: 'max(6px, env(safe-area-inset-top))' }}
              >
                <a
                  href="https://mvcca.altervista.org/"
                  target="_top"
                  className="riso-btn px-2 py-0.5 text-[10px] font-extrabold whitespace-nowrap shrink-0"
                >
                  ← Sito
                </a>
                {viewMode === 'island' ? (
                  <button
                    type="button"
                    data-testid="btn-top-floor"
                    onClick={handleEnterTopFloor}
                    className={`px-2 py-0.5 text-[10px] font-extrabold whitespace-nowrap shrink-0 cursor-pointer ${
                      hud.nearSchoolParking
                        ? 'bg-[#FFB511] text-[#181818] border-2 border-[#181818]'
                        : 'riso-btn-pink'
                    }`}
                  >
                    🎨 Museo
                  </button>
                ) : (
                  <button
                    type="button"
                    data-testid="btn-return-road"
                    onClick={handleReturnToRoad}
                    className="riso-btn-pink px-2 py-0.5 text-[10px] font-extrabold whitespace-nowrap shrink-0"
                  >
                    🚜 Strada
                  </button>
                )}
                <div
                  data-testid="coins-badge"
                  className={`px-2 py-0.5 text-[10px] font-extrabold flex items-center gap-0.5 whitespace-nowrap shrink-0 tabular-nums ${
                    isRiso
                      ? 'border-2 border-[#181818] bg-[#FFB511] text-[#181818]'
                      : 'rounded-lg bg-[#FFB511] text-[#1E242E]'
                  }`}
                >
                  <span aria-hidden="true">🪙</span>
                  <span>{coins}</span>
                </div>
                <div
                  data-testid="mp-status-badge"
                  className="riso-box px-2 py-0.5 text-[10px] font-extrabold flex items-center gap-0.5 whitespace-nowrap shrink-0 tabular-nums"
                >
                  {mpStatus === 'online' ? (
                    <>
                      <span aria-hidden="true">🟢</span>
                      <span>{mpOnlineCount}</span>
                    </>
                  ) : (
                    <>
                      <Users className="h-3 w-3 opacity-65" />
                      <span>Off</span>
                    </>
                  )}
                </div>
                {weather && (
                  <div
                    data-testid="weather-badge"
                    className="riso-box px-2 py-0.5 text-[10px] font-bold flex items-center gap-0.5 whitespace-nowrap shrink-0 tabular-nums"
                  >
                    {renderWeatherIcon(weather.condition)}
                    <span>{Math.round(weather.temperatureC)}°C</span>
                  </div>
                )}
                <button
                  type="button"
                  data-testid="btn-edit-nickname"
                  onClick={(e) => {
                    e.currentTarget.blur();
                    setShowNicknameModal(true);
                  }}
                  className="riso-btn px-1.5 py-0.5 text-[10px] font-extrabold whitespace-nowrap shrink-0"
                >
                  @{nickname}
                </button>
                {viewMode === 'island' && (
                  <div className="riso-box px-2 py-0.5 text-[10px] font-extrabold tabular-nums whitespace-nowrap shrink-0">
                    {hud.speedKmh} km/h
                  </div>
                )}
              </div>

              {/* LEFT VERTICAL EDGE RAIL: Stile, Garage, Premi, Chat, Clacson, Turbo (compact to clear raised bottom controls) */}
              <div
                data-testid="landscape-left-rail"
                className="fixed left-1.5 top-1 z-20 flex flex-col gap-0.5 pointer-events-auto"
                style={{ left: 'max(6px, env(safe-area-inset-left))' }}
              >
                <button
                  type="button"
                  data-testid="theme-switch-hud"
                  onClick={(e) => selectThemeStyle(isRiso ? 'rally' : 'riso', e)}
                  aria-label={`Stile attuale ${isRiso ? 'RISO' : 'RALLY'}, tocca per cambiare`}
                  className={`riso-btn w-11 py-0.5 px-0.5 flex flex-col items-center justify-center gap-0 text-[7.5px] font-black leading-tight ${
                    isRiso ? '!bg-[#FF48B0] !text-white' : '!bg-[#E85D4A] !text-white'
                  }`}
                >
                  <span>{isRiso ? 'RISO' : 'RALLY'}</span>
                  <span className="opacity-80 text-[6.5px] leading-none">Stile</span>
                </button>
                {viewMode === 'island' && (
                  <button
                    type="button"
                    data-testid="btn-open-garage"
                    onClick={(e) => {
                      e.currentTarget.blur();
                      setActiveModal('garage');
                    }}
                    aria-label="Apri Garage"
                    className="riso-btn w-11 py-0.5 px-0.5 flex flex-col items-center justify-center gap-0 text-[7.5px] font-extrabold leading-tight"
                  >
                    <Car className="h-3 w-3 text-[#E85D4A]" />
                    <span>Garage</span>
                  </button>
                )}
                <button
                  type="button"
                  data-testid="btn-open-rewards"
                  onClick={(e) => {
                    e.currentTarget.blur();
                    setActiveModal('rewards');
                  }}
                  aria-label="Apri Negozio Premi"
                  className="riso-btn w-11 py-0.5 px-0.5 flex flex-col items-center justify-center gap-0 text-[7.5px] font-extrabold leading-tight"
                >
                  <Trophy className="h-3 w-3 text-[#FF48B0]" />
                  <span>Premi</span>
                </button>
                <MultiplayerChatBox
                  railMode
                  themeStyle={themeStyle}
                  messages={chatMessages}
                  chatMuted={chatMuted}
                  isOffline={mpStatus === 'offline'}
                  onToggleMute={() => setChatMuted((m) => !m)}
                  onSendMessage={handleSendChat}
                />
                {viewMode === 'island' && (
                  <button
                    type="button"
                    data-testid="btn-horn"
                    onClick={(e) => {
                      e.currentTarget.blur();
                      engineRef.current?.triggerHorn();
                    }}
                    aria-label="Suona Clacson"
                    className="riso-btn w-11 py-0.5 px-0.5 flex flex-col items-center justify-center gap-0 text-[7.5px] font-extrabold leading-tight"
                  >
                    <Megaphone className="h-3 w-3 text-[#FF48B0]" />
                    <span>Clacson</span>
                  </button>
                )}
                {viewMode === 'island' && boostUnlocked && (
                  <button
                    type="button"
                    data-testid="btn-turbo"
                    disabled={hud.turboCooldown01 > 0}
                    onClick={(e) => {
                      e.currentTarget.blur();
                      engineRef.current?.triggerTurbo();
                    }}
                    className={`w-11 py-0.5 px-0.5 flex flex-col items-center justify-center gap-0 text-[7.5px] font-black leading-tight ${
                      hud.turboActive
                        ? 'riso-btn-pink animate-pulse'
                        : hud.turboCooldown01 > 0
                          ? 'riso-btn opacity-55'
                          : 'riso-btn-pink'
                    }`}
                  >
                    <Zap className="h-3 w-3" />
                    <span>{hud.turboCooldown01 > 0 ? `${Math.ceil(hud.turboCooldown01 * 4.2)}s` : 'Turbo'}</span>
                  </button>
                )}
              </div>

              {/* RIGHT VERTICAL EDGE RAIL: Mappa, Audio, Orario, Controlli, Fullscreen, Orienta */}
              <div
                data-testid="landscape-right-rail"
                className="fixed right-1.5 top-1 z-20 flex flex-col gap-0.5 pointer-events-auto"
                style={{ right: 'max(6px, env(safe-area-inset-right))' }}
              >
                {viewMode === 'island' && (
                  <button
                    type="button"
                    data-testid="btn-open-map"
                    onClick={(e) => {
                      e.currentTarget.blur();
                      setActiveModal('map');
                    }}
                    aria-label="Apri Mappa ed Elicottero"
                    className="riso-btn w-11 py-0.5 px-0.5 flex flex-col items-center justify-center gap-0 text-[7.5px] font-extrabold leading-tight"
                  >
                    <MapIcon className="h-3 w-3 text-[#0078BF]" />
                    <span>Mappa</span>
                  </button>
                )}
                <button
                  type="button"
                  data-testid="btn-toggle-audio"
                  onClick={toggleAudio}
                  aria-label={audioOn ? 'Disattiva Audio' : 'Attiva Audio'}
                  className={`riso-btn w-11 py-0.5 px-0.5 flex flex-col items-center justify-center gap-0 text-[7.5px] font-extrabold leading-tight ${
                    audioOn ? '!bg-[#4DB870] !text-[#181818]' : ''
                  }`}
                >
                  {audioOn ? <Volume2 className="h-3 w-3" /> : <VolumeX className="h-3 w-3" />}
                  <span>Audio</span>
                </button>
                <button
                  type="button"
                  data-testid="time-selector"
                  onClick={handleCycleTimeSetting}
                  aria-label={`Orario ${timeSetting}`}
                  className="riso-btn w-11 py-0.5 px-0.5 flex flex-col items-center justify-center gap-0 text-[7.5px] font-extrabold leading-tight"
                >
                  {timeSetting === 'live' ? (
                    <Clock className="h-3 w-3 text-[#0078BF]" />
                  ) : timeSetting === 'day' ? (
                    <Sun className="h-3 w-3 text-[#FFB511]" />
                  ) : (
                    <Moon className="h-3 w-3 text-[#FF48B0]" />
                  )}
                  <span>{timeSetting === 'live' ? 'Live' : timeSetting === 'day' ? 'Giorno' : 'Notte'}</span>
                </button>
                {viewMode === 'island' ? (
                  <button
                    type="button"
                    data-testid="btn-cycle-drive-mode"
                    onClick={cycleDriveMode}
                    aria-label="Cambia controlli guida"
                    className={`riso-btn w-11 py-0.5 px-0.5 flex flex-col items-center justify-center gap-0 text-[7.5px] font-extrabold leading-tight ${
                      activeIslandDriveMode === 'pedals_gyro' ? '!bg-[#FFB511] !text-[#181818]' : ''
                    }`}
                  >
                    {activeIslandDriveMode === 'pedals_gyro' ? (
                      <Compass className="h-3 w-3" />
                    ) : (
                      <Gamepad2 className="h-3 w-3" />
                    )}
                    <span>{activeIslandDriveMode === 'pedals_gyro' ? 'Giro' : 'Frecce'}</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    data-testid="btn-museum-gyro"
                    onClick={(e) => {
                      void handleToggleMuseumGyro(e);
                    }}
                    aria-label={
                      museumGyroOn
                        ? 'Giroscopio visuale attivo (tocca per disattivare)'
                        : 'Attiva giroscopio visuale nel Museo'
                    }
                    className={`riso-btn w-11 py-0.5 px-0.5 flex flex-col items-center justify-center gap-0 text-[7.5px] font-extrabold leading-tight ${
                      museumGyroOn ? '!bg-[#FFB511] !text-[#181818]' : ''
                    }`}
                  >
                    <Compass className="h-3 w-3" />
                    <span>Giro</span>
                  </button>
                )}
                <button
                  type="button"
                  data-testid="btn-fullscreen"
                  onClick={toggleFullscreen}
                  aria-label={isFullscreen ? 'Esci da schermo intero' : 'Attiva schermo intero'}
                  className={`riso-btn w-11 py-0.5 px-0.5 flex flex-col items-center justify-center gap-0 text-[7.5px] font-extrabold leading-tight ${
                    !isFullscreen ? 'btn-fullscreen-pulse' : ''
                  }`}
                >
                  {isFullscreen ? <Minimize className="h-3 w-3" /> : <Maximize className="h-3 w-3" />}
                  <span>Full</span>
                </button>
                <button
                  type="button"
                  data-testid="btn-orient-landscape"
                  onClick={(e) => {
                    void handleToggleOrientLandscape(e);
                  }}
                  aria-label="Orienta schermo"
                  className="riso-btn w-11 py-0.5 px-0.5 flex flex-col items-center justify-center gap-0 text-[7.5px] font-extrabold leading-tight"
                >
                  <RotateCw className="h-3 w-3 text-[#0078BF]" />
                  <span>Orienta</span>
                </button>
              </div>

              {/* Compact Go-Kart Stopwatch tucked top-right inside right rail */}
              {viewMode === 'island' && hud.inGokartZone && (
                <div
                  data-testid="gokart-lap-hud"
                  className={`fixed right-14 top-10 z-20 px-2.5 py-1.5 flex flex-col gap-0.5 text-[10px] pointer-events-auto ${
                    isRiso ? 'riso-box-blue' : 'riso-box rounded-xl'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 font-black">
                    <span className="text-[#FF48B0]">🏁 GO-KART</span>
                    <span className="tabular-nums">{hud.gokartSectorsVisited ?? 0}/{hud.gokartTotalSectors ?? 6}</span>
                  </div>
                  <div className="tabular-nums font-extrabold">
                    Giro: {formatLapTimeMs(hud.gokartLapMs)}
                  </div>
                  <div className="tabular-nums font-bold text-[#0078BF]">
                    Best: {formatLapTimeMs(hud.gokartBestLapMs)}
                  </div>
                </div>
              )}

              {/* Subtle Top-Center Fullscreen Banner & Toasts (clear of vehicle center and side rails) */}
              <div className="fixed top-9 left-1/2 -translate-x-1/2 z-20 flex flex-col items-center gap-1 pointer-events-none max-w-[min(560px,calc(100vw-124px))]">
                {!isFullscreen && !fsBannerDismissed && (
                  <div
                    data-testid="mobile-fullscreen-banner"
                    className={`pointer-events-auto border-2 border-[#181818] bg-[#FAF7F0] text-[#181818] shadow-[3px_3px_0px_#181818] px-3 py-1.5 flex items-center gap-2.5 ${
                      isRiso ? '' : 'rounded-xl'
                    }`}
                  >
                    <span className="text-[11px] font-extrabold leading-tight whitespace-nowrap">
                      📱 Espandi la visuale
                    </span>
                    <button
                      type="button"
                      data-testid="btn-banner-fullscreen"
                      onClick={toggleFullscreen}
                      className={`px-2.5 py-1 border-2 border-[#181818] bg-[#FFB511] hover:bg-[#FF48B0] hover:text-white active:scale-95 text-[#181818] text-[11px] font-black uppercase tracking-wide flex items-center gap-1.5 whitespace-nowrap shadow-[2px_2px_0px_#181818] cursor-pointer transition-colors ${
                        isRiso ? '' : 'rounded-lg'
                      }`}
                    >
                      <Maximize className="h-3.5 w-3.5 shrink-0" />
                      <span>VAI A SCHERMO INTERO</span>
                    </button>
                    <button
                      type="button"
                      data-testid="btn-close-fs-banner"
                      onClick={() => setFsBannerDismissed(true)}
                      aria-label="Chiudi avviso schermo intero"
                      className="shrink-0 w-6 h-6 flex items-center justify-center border-2 border-[#181818] bg-white text-[#181818] hover:bg-[#181818] hover:text-white cursor-pointer rounded"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                )}
                {orientToast && (
                  <div className="riso-box px-3 py-1 text-[10px] font-extrabold">{orientToast}</div>
                )}
                {viewMode === 'island' && limiterToast && (
                  <div
                    data-testid="limiter-toast"
                    className="px-3 py-1 text-[10px] font-black uppercase bg-[#FFB511] text-[#181818] border-2 border-[#181818]"
                  >
                    {limiterToast}
                  </div>
                )}
                {viewMode === 'island' && lapToast && (
                  <div
                    data-testid="gokart-lap-toast"
                    className="riso-box px-3 py-1 text-[10px] font-extrabold"
                  >
                    {lapToast}
                  </div>
                )}
                {viewMode === 'island' && goalToast && (
                  <div
                    data-testid="football-goal-banner"
                    className="px-3 py-1 text-xs font-black uppercase bg-[#FFB511] text-[#181818] border-2 border-[#181818]"
                  >
                    {goalToast}
                  </div>
                )}
                {viewMode === 'island' && crystalToast && (
                  <div className="riso-box-blue px-3 py-1 text-[10px] font-extrabold">{crystalToast}</div>
                )}
                {viewMode === 'museum' && showMuseumTip && (
                  <button
                    type="button"
                    data-testid="museum-guide-tip"
                    onClick={() => setShowMuseumTip(false)}
                    aria-label="Chiudi guida Museo"
                    className="riso-box pointer-events-auto flex items-center gap-2 px-3 py-1 text-[10px] font-bold leading-snug max-w-[min(560px,calc(100vw-130px))] cursor-pointer"
                  >
                    <span>
                      👆 Trascina con il dito sullo schermo o ruota il telefono per guardarti intorno · Usa la manopola per camminare
                    </span>
                    <X className="h-3 w-3 shrink-0 opacity-75" />
                  </button>
                )}
              </div>

              {/* Landscape Bottom Raised Thumb Controls */}
              <div
                className="fixed left-2 right-2 bottom-0 z-20 flex items-end justify-between pointer-events-none"
                style={{
                  left: 'max(8px, env(safe-area-inset-left))',
                  right: 'max(8px, env(safe-area-inset-right))',
                  paddingBottom: mobileBottomPadding,
                }}
              >
                {viewMode === 'island' ? (
                  <>
                    {activeIslandDriveMode === 'pedals_arrows' ? (
                      <div
                        data-testid="touch-arrows"
                        className="flex items-end gap-2.5 pointer-events-auto"
                      >
                        <button
                          type="button"
                          aria-label="Sterza a sinistra"
                          data-testid="btn-steer-left"
                          onPointerDown={(e) => {
                            e.stopPropagation();
                            e.currentTarget.setPointerCapture(e.pointerId);
                            touchButtonsRef.current.left = true;
                            syncTouchButtonsToEngine();
                          }}
                          onPointerUp={(e) => {
                            e.stopPropagation();
                            touchButtonsRef.current.left = false;
                            syncTouchButtonsToEngine();
                          }}
                          onPointerCancel={() => {
                            touchButtonsRef.current.left = false;
                            syncTouchButtonsToEngine();
                          }}
                          className="riso-btn touch-none w-16 h-16 flex items-center justify-center active:scale-95"
                        >
                          <ChevronLeft className="h-8 w-8" />
                        </button>
                        <button
                          type="button"
                          aria-label="Sterza a destra"
                          data-testid="btn-steer-right"
                          onPointerDown={(e) => {
                            e.stopPropagation();
                            e.currentTarget.setPointerCapture(e.pointerId);
                            touchButtonsRef.current.right = true;
                            syncTouchButtonsToEngine();
                          }}
                          onPointerUp={(e) => {
                            e.stopPropagation();
                            touchButtonsRef.current.right = false;
                            syncTouchButtonsToEngine();
                          }}
                          onPointerCancel={() => {
                            touchButtonsRef.current.right = false;
                            syncTouchButtonsToEngine();
                          }}
                          className="riso-btn touch-none w-16 h-16 flex items-center justify-center active:scale-95"
                        >
                          <ChevronRight className="h-8 w-8" />
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        aria-label="Freno e retromarcia"
                        data-testid="btn-pedal-brake"
                        onPointerDown={(e) => {
                          e.stopPropagation();
                          e.currentTarget.setPointerCapture(e.pointerId);
                          touchButtonsRef.current.brake = true;
                          syncTouchButtonsToEngine();
                        }}
                        onPointerUp={(e) => {
                          e.stopPropagation();
                          touchButtonsRef.current.brake = false;
                          syncTouchButtonsToEngine();
                        }}
                        onPointerCancel={() => {
                          touchButtonsRef.current.brake = false;
                          syncTouchButtonsToEngine();
                        }}
                        className="riso-btn pointer-events-auto touch-none w-20 h-20 flex flex-col items-center justify-center gap-0.5 text-[10px] font-black uppercase leading-tight active:scale-95"
                      >
                        <span className="text-sm">■</span>
                        <span>FRENO</span>
                        <span className="opacity-65 text-[8px]">RETRO</span>
                      </button>
                    )}

                    {/* Center bottom contextual action or Gyro Centra */}
                    <div className="flex flex-col items-center gap-1 pointer-events-auto">
                      {hud.nearSchoolParking && (
                        <button
                          type="button"
                          onClick={handleEnterTopFloor}
                          className="px-3 py-1.5 text-[11px] font-extrabold bg-[#FFB511] text-[#181818] rounded-xl border-2 border-[#181818] cursor-pointer"
                        >
                          🏫 Entra nel Museo
                        </button>
                      )}
                      {nearbyGame && nearbyGame.id === 'omnichord' && (
                        <button
                          type="button"
                          data-testid="btn-open-omnichord"
                          onClick={() => setActiveModal('omnichord')}
                          className="riso-btn-pink px-3 py-1.5 text-xs font-extrabold"
                        >
                          🎹 Suona Omnichord
                        </button>
                      )}
                      {hud.ridingFerrisWheel && (
                        <button
                          type="button"
                          data-testid="btn-exit-ferris"
                          onClick={() => engineRef.current?.exitFerrisWheel()}
                          className="riso-btn-pink px-3 py-1.5 text-xs font-extrabold"
                        >
                          🎡 Scendi
                        </button>
                      )}
                      {!hud.ridingFerrisWheel && hud.nearFerrisWheel && !nearbyGame && (
                        <button
                          type="button"
                          data-testid="btn-enter-ferris"
                          onClick={() => engineRef.current?.enterFerrisWheel()}
                          className="riso-btn-pink px-3 py-1.5 text-xs font-extrabold"
                        >
                          🎡 Sali Ruota
                        </button>
                      )}
                      {nearbyGame && nearbyGame.mode === 'modal' && nearbyGame.id !== 'omnichord' && (
                        <button
                          type="button"
                          data-testid={`btn-play-${nearbyGame.id}`}
                          onClick={() => setActiveModal(nearbyGame.id as typeof activeModal)}
                          className="riso-btn-pink px-3 py-1.5 text-xs font-extrabold"
                        >
                          Gioca: {nearbyGameLabel}
                        </button>
                      )}
                      {activeIslandDriveMode === 'pedals_gyro' && (
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            data-testid="btn-recenter-gyro"
                            onClick={handleRecenterGyro}
                            className="riso-btn px-2.5 py-1 text-[10px] font-extrabold"
                          >
                            ⌖ Centra
                          </button>
                          <button
                            type="button"
                            data-testid="btn-invert-gyro"
                            aria-pressed={gyroInverted}
                            onClick={handleToggleGyroInverted}
                            className={`riso-btn px-2 py-1 text-[10px] font-extrabold ${
                              gyroInverted ? '!bg-[#FFB511] !text-[#181818]' : ''
                            }`}
                          >
                            ⇄ Inverti{gyroInverted ? ' ✓' : ''}
                          </button>
                        </div>
                      )}
                    </div>

                    {activeIslandDriveMode === 'pedals_arrows' ? (
                      <div
                        data-testid="touch-pedals"
                        className="flex items-end gap-2.5 pointer-events-auto"
                      >
                        <button
                          type="button"
                          aria-label="Freno e retromarcia"
                          data-testid="btn-pedal-brake"
                          onPointerDown={(e) => {
                            e.stopPropagation();
                            e.currentTarget.setPointerCapture(e.pointerId);
                            touchButtonsRef.current.brake = true;
                            syncTouchButtonsToEngine();
                          }}
                          onPointerUp={(e) => {
                            e.stopPropagation();
                            touchButtonsRef.current.brake = false;
                            syncTouchButtonsToEngine();
                          }}
                          onPointerCancel={() => {
                            touchButtonsRef.current.brake = false;
                            syncTouchButtonsToEngine();
                          }}
                          className="riso-btn touch-none w-16 h-20 flex flex-col items-center justify-center gap-0.5 text-[9px] font-black uppercase leading-tight active:scale-95"
                        >
                          <span className="text-sm">■</span>
                          <span>FRENO</span>
                          <span className="opacity-65 text-[8px]">RETRO</span>
                        </button>
                        <button
                          type="button"
                          aria-label="Acceleratore"
                          data-testid="btn-pedal-gas"
                          onPointerDown={(e) => {
                            e.stopPropagation();
                            e.currentTarget.setPointerCapture(e.pointerId);
                            touchButtonsRef.current.gas = true;
                            syncTouchButtonsToEngine();
                          }}
                          onPointerUp={(e) => {
                            e.stopPropagation();
                            touchButtonsRef.current.gas = false;
                            syncTouchButtonsToEngine();
                          }}
                          onPointerCancel={() => {
                            touchButtonsRef.current.gas = false;
                            syncTouchButtonsToEngine();
                          }}
                          className="riso-btn-pink touch-none w-16 h-20 flex flex-col items-center justify-center gap-1 text-[10px] font-black uppercase active:scale-95"
                        >
                          <span className="text-base">▲</span>
                          <span>GAS</span>
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        aria-label="Acceleratore"
                        data-testid="btn-pedal-gas"
                        onPointerDown={(e) => {
                          e.stopPropagation();
                          e.currentTarget.setPointerCapture(e.pointerId);
                          touchButtonsRef.current.gas = true;
                          syncTouchButtonsToEngine();
                        }}
                        onPointerUp={(e) => {
                          e.stopPropagation();
                          touchButtonsRef.current.gas = false;
                          syncTouchButtonsToEngine();
                        }}
                        onPointerCancel={() => {
                          touchButtonsRef.current.gas = false;
                          syncTouchButtonsToEngine();
                        }}
                        className="riso-btn-pink pointer-events-auto touch-none w-20 h-20 flex flex-col items-center justify-center gap-1 text-[11px] font-black uppercase active:scale-95"
                      >
                        <span className="text-base">▲</span>
                        <span>GAS</span>
                      </button>
                    )}
                  </>
                ) : (
                  <>
                    <Joypad
                      themeStyle={themeStyle}
                      onChange={(steer, throttle) => {
                        museumEngineRef.current?.setJoypad(steer, throttle);
                      }}
                    />
                    <div className="flex flex-col items-center gap-1 pointer-events-auto">
                      {nearArtwork && !elevatorFloor && (
                        <button
                          type="button"
                          data-testid="btn-open-near-artwork"
                          onClick={() => setSelectedArtwork(nearArtwork)}
                          className="riso-btn-pink px-3 py-1.5 text-xs font-extrabold"
                        >
                          Esplora: {nearArtwork.title}
                        </button>
                      )}
                      {nearElevator && !elevatorFloor && (
                        <button
                          type="button"
                          data-testid="btn-museum-elevator"
                          onClick={() => museumEngineRef.current?.triggerElevatorExit()}
                          className="riso-btn-pink px-3 py-1.5 text-xs font-extrabold"
                        >
                          🛗 Ascensore Piano 0
                        </button>
                      )}
                    </div>
                    <div className="flex items-end gap-1.5 pointer-events-auto">
                      <button
                        type="button"
                        data-testid="btn-museum-recenter"
                        onClick={handleResetMuseumLook}
                        aria-label="Raddrizza lo sguardo"
                        className="riso-btn px-2.5 py-2 text-[11px] font-extrabold whitespace-nowrap cursor-pointer"
                      >
                        ⌖ Raddrizza
                      </button>
                      <button
                        type="button"
                        data-testid="btn-panel-elevator"
                        onClick={(e) => {
                          e.currentTarget.blur();
                          museumEngineRef.current?.triggerElevatorExit();
                        }}
                        className="px-3 py-2 text-xs font-extrabold rounded-xl bg-[#002FA7] text-white cursor-pointer"
                      >
                        🛗 Piano 0
                      </button>
                    </div>
                  </>
                )}
              </div>
            </div>
          )}
        </>
      )}

      {/* MODALS */}
      {activeModal === 'garage' && viewMode === 'island' && (
        <GarageModal
          themeStyle={themeStyle}
          garage={garage}
          driveMode={activeIslandDriveMode}
          gyroInverted={gyroInverted}
          isMobile={isMobileLayout}
          hatUnlocked={hatUnlocked}
          onChange={handleGarageChange}
          onChangeDriveMode={(mode) => {
            void handleChangeDriveMode(mode);
          }}
          onToggleGyroInverted={() => handleToggleGyroInverted()}
          onOpenRewards={() => setActiveModal('rewards')}
          onClose={() => setActiveModal(null)}
        />
      )}

      {activeModal === 'rewards' && (
        <RewardsModal
          themeStyle={themeStyle}
          coins={coins}
          rewardsList={config.rewardsList}
          unlockedIds={unlockedRewardIds}
          onUnlockReward={handleUnlockReward}
          onClose={() => setActiveModal(null)}
        />
      )}

      {activeModal === 'map' && viewMode === 'island' && (
        <MapModal
          themeStyle={themeStyle}
          config={config}
          playerX={hud.playerX}
          playerZ={hud.playerZ}
          crystals={crystals}
          onAirliftTo={(x, z, yaw) => engineRef.current?.summonHelicopterAirlift(x, z, yaw)}
          onClose={() => setActiveModal(null)}
        />
      )}

      {activeModal === 'omnichord' && (
        <OmnichordModal themeStyle={themeStyle} onClose={() => setActiveModal(null)} />
      )}

      {activeModal === 'ghigliottina' && (
        <GhigliottinaModal
          themeStyle={themeStyle}
          rounds={config.ghigliottinaRounds}
          onAddCoins={addCoins}
          onClose={() => setActiveModal(null)}
        />
      )}

      {activeModal === 'ruota' && (
        <RuotaBriefModal
          themeStyle={themeStyle}
          phrases={config.ruotaPhrases}
          coins={coins}
          onSpendCoins={spendCoins}
          onAddCoins={addCoins}
          onClose={() => setActiveModal(null)}
        />
      )}

      {activeModal === 'chianine' && (
        <CorsaChianineModal
          themeStyle={themeStyle}
          coins={coins}
          onSpendCoins={spendCoins}
          onAddCoins={addCoins}
          onClose={() => setActiveModal(null)}
        />
      )}

      {activeModal === 'slot' && (
        <SlotCreativaModal
          themeStyle={themeStyle}
          coins={coins}
          onSpendCoins={spendCoins}
          onAddCoins={addCoins}
          onClose={() => setActiveModal(null)}
        />
      )}

      {activeModal === 'bowling' && (
        <BowlingModal
          themeStyle={themeStyle}
          coins={coins}
          onSpendCoins={spendCoins}
          onAddCoins={addCoins}
          onClose={() => setActiveModal(null)}
        />
      )}

      {activeModal === 'cans' && (
        <CansModal
          themeStyle={themeStyle}
          coins={coins}
          onSpendCoins={spendCoins}
          onAddCoins={addCoins}
          onClose={() => setActiveModal(null)}
        />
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
          themeStyle={themeStyle}
          onClose={() => setSelectedArtwork(null)}
        />
      )}

      {showNicknameModal && (
        <NicknameModal
          themeStyle={themeStyle}
          initialNickname={initialSavedNickRef.current ?? ''}
          onConfirm={(confirmed) => {
            initialSavedNickRef.current = confirmed;
            setNickname(confirmed);
            setShowNicknameModal(false);
            try {
              localStorage.setItem(NICKNAME_STORAGE_KEY, confirmed);
            } catch {
              // ignore
            }
          }}
          onClose={
            initialSavedNickRef.current
              ? () => setShowNicknameModal(false)
              : undefined
          }
        />
      )}
    </div>
  );
}

function renderWeatherIcon(condition: WeatherCondition) {
  switch (condition) {
    case 'rain':
      return <CloudRain className="h-3.5 w-3.5 text-[#0078BF]" />;
    case 'storm':
      return <CloudLightning className="h-3.5 w-3.5 text-[#FF48B0]" />;
    case 'fog':
      return <CloudFog className="h-3.5 w-3.5 text-[#7B8794]" />;
    case 'cloudy':
      return <Cloud className="h-3.5 w-3.5 text-[#6B7280]" />;
    case 'snow':
      return <Snowflake className="h-3.5 w-3.5 text-[#0078BF]" />;
    case 'clear':
    default:
      return <Sun className="h-3.5 w-3.5 text-[#FFB511]" />;
  }
}
