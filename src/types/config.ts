export type TimeMode = 'dawn' | 'day' | 'sunset' | 'night';
export type TimeSetting = 'live' | 'day' | 'night';
export type ThemeStyle = 'riso' | 'rally';
export type DriveControlMode = 'joypad' | 'pedals_arrows' | 'pedals_gyro';

export type VehicleId = 'rally80' | 'apecar' | 'wacom' | 'muukart' | 'applemouse';
export type HatId =
  | 'none'
  | 'clown'
  | 'horns'
  | 'stylus'
  | 'apple'
  | 'chameleon'
  | 'beret'
  | 'crown'
  | 'antenna';

export interface GarageConfig {
  vehicle: VehicleId;
  color: string;
  hat: HatId;
}

export type GameId =
  | 'bowling'
  | 'cans'
  | 'ghigliottina'
  | 'ruota'
  | 'chianine'
  | 'slot'
  | 'enigma'
  | 'omnichord';

export interface GhigliottinaRound {
  id: string;
  pairs: [string, string][];
  solution: string;
  hint: string;
}

export interface RuotaPhrase {
  category: string;
  phrase: string;
}

export type RewardType = 'boost' | 'trail' | 'heli' | 'hat' | 'badge';

export interface RewardItem {
  id: string;
  name: string;
  cost: number;
  type: RewardType;
  description?: string;
}

export interface MvccaConfig {
  gamesEnabled: Record<GameId, boolean>;
  driveSpeed: number;
  trailsEnabled: boolean;
  timeMode: TimeMode | 'auto';
  defaultTheme: ThemeStyle;
  museumInkUrl: string;
  museumRallyUrl: string;
  startCoins: number;
  rewardsList: RewardItem[];
  ghigliottinaRounds: GhigliottinaRound[];
  ruotaPhrases: RuotaPhrase[];
  enigmaClues: string[];
  signs: string[];
  logoUrl: string;
}

export interface CrystalState {
  collectedIds: number[];
  secretUnlocked: boolean;
}

export interface WorldHudSnapshot {
  speedKmh: number;
  playerX: number;
  playerZ: number;
  playerYaw: number;
  nearSchoolParking: boolean;
  nearFerrisWheel: boolean;
  ridingFerrisWheel: boolean;
  inTunnel: boolean;
  nearbyGameId: GameId | null;
  nearbySignText: string | null;
  nearbyCrystalId: number | null;
  isInWater: boolean;
  helicopterActive: boolean;
  turboActive: boolean;
  turboCooldown01: number;
  bowlingKnocked: number;
  cansKnocked: number;
  inGokartZone: boolean;
  gokartLapMs: number;
  gokartBestLapMs: number | null;
  gokartLastLapMs: number | null;
  gokartLapCount: number;
  inUnderpass?: boolean;
  speedLimiterActive?: boolean;
  gokartSectorsVisited?: number;
  gokartTotalSectors?: number;
}
