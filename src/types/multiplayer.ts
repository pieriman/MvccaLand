import { GarageConfig } from './config';

export type MultiplayerZone = 'island' | 'museum';

export type MultiplayerStatus = 'offline' | 'connecting' | 'online';

export interface PresencePlayerMeta {
  id: string;
  nickname: string;
  zone: MultiplayerZone;
  shirtColor?: string;
  bestLapMs?: number | null;
}

export interface RemotePlayerPose {
  id: string;
  nickname: string;
  zone: MultiplayerZone;
  x: number;
  y: number;
  z: number;
  yaw: number;
  speedKmh: number;
  vehicle: GarageConfig['vehicle'];
  color: string;
  hat: GarageConfig['hat'];
  shirtColor?: string;
  ts: number;
}

export interface MultiplayerChatMessage {
  id: string;
  senderId: string;
  nickname: string;
  text: string;
  isEmote: boolean;
  shirtColor?: string;
  ts: number;
}

export interface MultiplayerHornEvent {
  senderId: string;
  x: number;
  y: number;
  z: number;
  ts: number;
}

export interface MultiplayerBallEvent {
  senderId: string;
  kind: 'state' | 'goal';
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  colorHex: number;
  goalSide?: 'west' | 'east';
  ts: number;
}

export interface MultiplayerLapBestEvent {
  id: string;
  nickname: string;
  bestLapMs: number;
  ts: number;
}

export interface RemoteLeaderboardEntry {
  id: string;
  nickname: string;
  bestLapMs: number;
  ts: number;
}
