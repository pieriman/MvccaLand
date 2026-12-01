import { GarageConfig } from './config';

export type PlayerSceneMode = 'island' | 'museum';

export type MultiplayerStatus = 'offline' | 'connecting' | 'online';

export interface PlayerPosePayload {
  id: string;
  nickname: string;
  scene: PlayerSceneMode;
  x: number;
  y: number;
  z: number;
  yaw: number;
  speedKmh: number;
  garage: GarageConfig;
  headlightsFlashUntil?: number;
  ts: number;
}

export interface RemotePlayerState extends PlayerPosePayload {
  bestLapMs: number | null;
}

export interface MultiplayerChatMessage {
  id: string;
  senderId: string;
  nickname: string;
  text: string;
  isEmote: boolean;
  ts: number;
  accentColor: string;
}

export interface GiantBallSyncPayload {
  senderId: string;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  qx: number;
  qy: number;
  qz: number;
  qw: number;
  ts: number;
}

export interface HornBroadcastPayload {
  senderId: string;
  nickname: string;
  x: number;
  y: number;
  z: number;
  scene: PlayerSceneMode;
  ts: number;
}

export interface GokartLapBroadcastPayload {
  senderId: string;
  nickname: string;
  lapMs: number;
  bestLapMs: number;
  ts: number;
}

export interface GokartLeaderboardEntry {
  id: string;
  nickname: string;
  bestLapMs: number;
  isSelf: boolean;
}
