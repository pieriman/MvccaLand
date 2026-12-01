import { RealtimeChannel, SupabaseClient, createClient } from '@supabase/supabase-js';
import {
  MULTIPLAYER_CHANNEL_NAME,
  SUPABASE_ANON_KEY,
  SUPABASE_URL,
} from '../config/multiplayerConfig';
import { GarageConfig } from '../types/config';
import {
  GiantBallSyncPayload,
  GokartLapBroadcastPayload,
  GokartLeaderboardEntry,
  HornBroadcastPayload,
  MultiplayerChatMessage,
  MultiplayerStatus,
  PlayerPosePayload,
  PlayerSceneMode,
  RemotePlayerState,
} from '../types/multiplayer';
import { filterIncomingChatText, validateNickname } from '../utils/profanityFilter';

export function normalizeSupabaseOrigin(rawUrl: string): string {
  const trimmed = rawUrl.trim();
  if (!trimmed) return '';
  try {
    const parsed = new URL(trimmed);
    return parsed.origin;
  } catch {
    return trimmed.replace(/\/rest\/v1\/?$/i, '').replace(/\/+$/, '');
  }
}

export function isSupabaseConfigured(
  url = SUPABASE_URL,
  anonKey = SUPABASE_ANON_KEY
): boolean {
  return Boolean(normalizeSupabaseOrigin(url) && anonKey.trim().length > 0);
}

export function computeGokartLeaderboard(
  selfId: string,
  selfNickname: string,
  selfBestLapMs: number | null,
  remotes: Iterable<Pick<RemotePlayerState, 'id' | 'nickname' | 'bestLapMs'>>
): GokartLeaderboardEntry[] {
  const rows: GokartLeaderboardEntry[] = [];
  if (typeof selfBestLapMs === 'number' && Number.isFinite(selfBestLapMs) && selfBestLapMs > 0) {
    rows.push({
      id: selfId,
      nickname: selfNickname,
      bestLapMs: selfBestLapMs,
      isSelf: true,
    });
  }
  for (const r of remotes) {
    if (r.id === selfId) continue;
    if (typeof r.bestLapMs === 'number' && Number.isFinite(r.bestLapMs) && r.bestLapMs > 0) {
      rows.push({
        id: r.id,
        nickname: r.nickname,
        bestLapMs: r.bestLapMs,
        isSelf: false,
      });
    }
  }
  rows.sort((a, b) => a.bestLapMs - b.bestLapMs);
  return rows;
}

export interface PresenceMetaPayload {
  id: string;
  nickname: string;
  scene: PlayerSceneMode;
  garage: GarageConfig;
  bestLapMs: number | null;
  joinedAt: number;
}

export interface MultiplayerHandlers {
  onStatusChange: (status: MultiplayerStatus) => void;
  onOnlineCountChange: (count: number) => void;
  onRemotesChange: (remotes: RemotePlayerState[]) => void;
  onLeaderboardChange: (entries: GokartLeaderboardEntry[]) => void;
  onChatMessage: (msg: MultiplayerChatMessage) => void;
  onRemoteHorn: (payload: HornBroadcastPayload) => void;
  onRemoteGiantBall: (payload: GiantBallSyncPayload) => void;
}

export class MvccaMultiplayerClient {
  public readonly clientId: string;
  private supabase: SupabaseClient | null = null;
  private channel: RealtimeChannel | null = null;
  private handlers: MultiplayerHandlers;

  private status: MultiplayerStatus = 'offline';
  private nickname: string;
  private scene: PlayerSceneMode = 'island';
  private garage: GarageConfig;
  private bestLapMs: number | null;

  private remoteMap = new Map<string, RemotePlayerState>();
  private lastGiantBallTs = 0;

  constructor(
    clientId: string,
    initialNickname: string,
    initialGarage: GarageConfig,
    initialBestLapMs: number | null,
    handlers: MultiplayerHandlers
  ) {
    this.clientId = clientId;
    this.nickname = initialNickname;
    this.garage = initialGarage;
    this.bestLapMs = initialBestLapMs;
    this.handlers = handlers;
  }

  public connect(): boolean {
    if (!isSupabaseConfigured()) {
      this.setStatus('offline');
      this.handlers.onOnlineCountChange(1);
      this.emitLeaderboard();
      return false;
    }

    if (this.channel) return true;

    const origin = normalizeSupabaseOrigin(SUPABASE_URL);
    this.setStatus('connecting');

    try {
      this.supabase = createClient(origin, SUPABASE_ANON_KEY.trim(), {
        auth: {
          persistSession: false,
          autoRefreshToken: false,
          detectSessionInUrl: false,
        },
        realtime: {
          params: {
            eventsPerSecond: 20,
          },
        },
      });

      const ch = this.supabase.channel(MULTIPLAYER_CHANNEL_NAME, {
        config: {
          presence: { key: this.clientId },
          broadcast: { self: false },
        },
      });

      ch.on('presence', { event: 'sync' }, () => {
        this.reconcilePresence(ch);
      });

      ch.on('presence', { event: 'join' }, () => {
        this.reconcilePresence(ch);
      });

      ch.on('presence', { event: 'leave' }, ({ key }) => {
        if (key && this.remoteMap.has(key)) {
          this.remoteMap.delete(key);
          this.emitRemotes();
        }
        this.reconcilePresence(ch);
      });

      ch.on('broadcast', { event: 'player_state' }, ({ payload }) => {
        const p = payload as Partial<PlayerPosePayload> | null;
        if (!p || !p.id || p.id === this.clientId) return;
        const safeNick = validateNickname(String(p.nickname || 'Creativo')).nickname;
        const existing = this.remoteMap.get(p.id);
        this.remoteMap.set(p.id, {
          id: p.id,
          nickname: safeNick,
          scene: p.scene === 'museum' ? 'museum' : 'island',
          x: Number(p.x) || 0,
          y: Number(p.y) || 0,
          z: Number(p.z) || 0,
          yaw: Number(p.yaw) || 0,
          speedKmh: Number(p.speedKmh) || 0,
          garage: p.garage ?? existing?.garage ?? this.garage,
          headlightsFlashUntil: p.headlightsFlashUntil ?? existing?.headlightsFlashUntil,
          bestLapMs: existing?.bestLapMs ?? null,
          ts: Number(p.ts) || Date.now(),
        });
        this.emitRemotes();
      });

      ch.on('broadcast', { event: 'chat' }, ({ payload }) => {
        const p = payload as Partial<MultiplayerChatMessage> | null;
        if (!p || !p.senderId || p.senderId === this.clientId) return;
        const safeText = filterIncomingChatText(String(p.text || ''));
        if (!safeText) return;
        const safeNick = validateNickname(String(p.nickname || 'Creativo')).nickname;
        this.handlers.onChatMessage({
          id: p.id || `${p.senderId}-${Date.now()}`,
          senderId: p.senderId,
          nickname: safeNick,
          text: safeText,
          isEmote: Boolean(p.isEmote),
          ts: Number(p.ts) || Date.now(),
          accentColor: typeof p.accentColor === 'string' ? p.accentColor : '#FF48B0',
        });
      });

      ch.on('broadcast', { event: 'horn' }, ({ payload }) => {
        const p = payload as Partial<HornBroadcastPayload> | null;
        if (!p || !p.senderId || p.senderId === this.clientId) return;
        this.handlers.onRemoteHorn({
          senderId: p.senderId,
          nickname: validateNickname(String(p.nickname || 'Creativo')).nickname,
          x: Number(p.x) || 0,
          y: Number(p.y) || 0,
          z: Number(p.z) || 0,
          scene: p.scene === 'museum' ? 'museum' : 'island',
          ts: Number(p.ts) || Date.now(),
        });
      });

      ch.on('broadcast', { event: 'giant_ball' }, ({ payload }) => {
        const p = payload as Partial<GiantBallSyncPayload> | null;
        if (!p || !p.senderId || p.senderId === this.clientId) return;
        const ts = Number(p.ts) || 0;
        if (ts < this.lastGiantBallTs - 250) return;
        this.lastGiantBallTs = ts;
        this.handlers.onRemoteGiantBall({
          senderId: p.senderId,
          x: Number(p.x) || 0,
          y: Number(p.y) || 0,
          z: Number(p.z) || 0,
          vx: Number(p.vx) || 0,
          vy: Number(p.vy) || 0,
          vz: Number(p.vz) || 0,
          qx: Number(p.qx) || 0,
          qy: Number(p.qy) || 0,
          qz: Number(p.qz) || 0,
          qw: Number(p.qw) || 1,
          ts,
        });
      });

      ch.on('broadcast', { event: 'gokart_lap' }, ({ payload }) => {
        const p = payload as Partial<GokartLapBroadcastPayload> | null;
        if (!p || !p.senderId || p.senderId === this.clientId) return;
        const best = Number(p.bestLapMs);
        if (!Number.isFinite(best) || best <= 0) return;
        const existing = this.remoteMap.get(p.senderId);
        if (existing) {
          existing.bestLapMs =
            existing.bestLapMs === null ? best : Math.min(existing.bestLapMs, best);
          this.emitRemotes();
        }
        this.emitLeaderboard();
      });

      this.channel = ch;
      ch.subscribe(async (subStatus) => {
        if (subStatus === 'SUBSCRIBED') {
          this.setStatus('online');
          await this.trackPresence();
        } else if (subStatus === 'CHANNEL_ERROR' || subStatus === 'TIMED_OUT' || subStatus === 'CLOSED') {
          this.setStatus('offline');
        }
      });
      return true;
    } catch {
      this.setStatus('offline');
      return false;
    }
  }

  private setStatus(next: MultiplayerStatus): void {
    if (this.status === next) return;
    this.status = next;
    this.handlers.onStatusChange(next);
  }

  private async trackPresence(): Promise<void> {
    if (!this.channel || this.status !== 'online') return;
    try {
      const payload: PresenceMetaPayload = {
        id: this.clientId,
        nickname: this.nickname,
        scene: this.scene,
        garage: this.garage,
        bestLapMs: this.bestLapMs,
        joinedAt: Date.now(),
      };
      await this.channel.track(payload);
    } catch {
      // ignore transient track errors
    }
  }

  private reconcilePresence(ch: RealtimeChannel): void {
    const state = ch.presenceState<PresenceMetaPayload>();
    const activeIds = new Set<string>();
    let count = 0;

    for (const key of Object.keys(state)) {
      const metas = state[key];
      if (!Array.isArray(metas) || metas.length === 0) continue;
      count += 1;
      const meta = metas[metas.length - 1];
      const pid = meta.id || key;
      activeIds.add(pid);
      if (pid === this.clientId) continue;

      const existing = this.remoteMap.get(pid);
      const safeNick = validateNickname(String(meta.nickname || 'Creativo')).nickname;
      const nextBest =
        typeof meta.bestLapMs === 'number' && meta.bestLapMs > 0
          ? existing?.bestLapMs
            ? Math.min(existing.bestLapMs, meta.bestLapMs)
            : meta.bestLapMs
          : existing?.bestLapMs ?? null;

      if (existing) {
        existing.nickname = safeNick;
        existing.scene = meta.scene === 'museum' ? 'museum' : 'island';
        if (meta.garage) existing.garage = meta.garage;
        existing.bestLapMs = nextBest;
      } else {
        this.remoteMap.set(pid, {
          id: pid,
          nickname: safeNick,
          scene: meta.scene === 'museum' ? 'museum' : 'island',
          x: meta.scene === 'museum' ? 0 : -26,
          y: meta.scene === 'museum' ? 0 : 1.5,
          z: meta.scene === 'museum' ? 16.5 : 142,
          yaw: meta.scene === 'museum' ? 0 : Math.PI / 2,
          speedKmh: 0,
          garage: meta.garage ?? this.garage,
          bestLapMs: nextBest,
          ts: Date.now(),
        });
      }
    }

    for (const pid of Array.from(this.remoteMap.keys())) {
      if (!activeIds.has(pid)) {
        this.remoteMap.delete(pid);
      }
    }

    this.handlers.onOnlineCountChange(Math.max(1, count));
    this.emitRemotes();
    this.emitLeaderboard();
  }

  private emitRemotes(): void {
    this.handlers.onRemotesChange(Array.from(this.remoteMap.values()));
  }

  private emitLeaderboard(): void {
    this.handlers.onLeaderboardChange(
      computeGokartLeaderboard(
        this.clientId,
        this.nickname,
        this.bestLapMs,
        this.remoteMap.values()
      )
    );
  }

  public updateLocalMeta(meta: {
    nickname?: string;
    scene?: PlayerSceneMode;
    garage?: GarageConfig;
    bestLapMs?: number | null;
  }): void {
    if (meta.nickname !== undefined) this.nickname = meta.nickname;
    if (meta.scene !== undefined) this.scene = meta.scene;
    if (meta.garage !== undefined) this.garage = meta.garage;
    if (meta.bestLapMs !== undefined) this.bestLapMs = meta.bestLapMs;
    this.emitLeaderboard();
    void this.trackPresence();
  }

  public sendPose(pose: {
    scene: PlayerSceneMode;
    x: number;
    y: number;
    z: number;
    yaw: number;
    speedKmh: number;
    headlightsFlashUntil?: number;
  }): void {
    if (!this.channel || this.status !== 'online') return;
    const payload: PlayerPosePayload = {
      id: this.clientId,
      nickname: this.nickname,
      scene: pose.scene,
      x: Math.round(pose.x * 100) / 100,
      y: Math.round(pose.y * 100) / 100,
      z: Math.round(pose.z * 100) / 100,
      yaw: Math.round(pose.yaw * 1000) / 1000,
      speedKmh: Math.round(pose.speedKmh),
      garage: this.garage,
      headlightsFlashUntil: pose.headlightsFlashUntil,
      ts: Date.now(),
    };
    void this.channel.send({
      type: 'broadcast',
      event: 'player_state',
      payload,
    });
  }

  public sendChat(msg: MultiplayerChatMessage): void {
    if (!this.channel || this.status !== 'online') return;
    void this.channel.send({
      type: 'broadcast',
      event: 'chat',
      payload: msg,
    });
  }

  public sendHorn(pos: { x: number; y: number; z: number; scene: PlayerSceneMode }): void {
    if (!this.channel || this.status !== 'online') return;
    const payload: HornBroadcastPayload = {
      senderId: this.clientId,
      nickname: this.nickname,
      x: pos.x,
      y: pos.y,
      z: pos.z,
      scene: pos.scene,
      ts: Date.now(),
    };
    void this.channel.send({
      type: 'broadcast',
      event: 'horn',
      payload,
    });
  }

  public sendGiantBall(ball: Omit<GiantBallSyncPayload, 'senderId' | 'ts'>): void {
    if (!this.channel || this.status !== 'online') return;
    const payload: GiantBallSyncPayload = {
      ...ball,
      senderId: this.clientId,
      ts: Date.now(),
    };
    void this.channel.send({
      type: 'broadcast',
      event: 'giant_ball',
      payload,
    });
  }

  public sendGokartLap(lapMs: number, bestLapMs: number): void {
    this.bestLapMs = bestLapMs;
    this.emitLeaderboard();
    void this.trackPresence();
    if (!this.channel || this.status !== 'online') return;
    const payload: GokartLapBroadcastPayload = {
      senderId: this.clientId,
      nickname: this.nickname,
      lapMs,
      bestLapMs,
      ts: Date.now(),
    };
    void this.channel.send({
      type: 'broadcast',
      event: 'gokart_lap',
      payload,
    });
  }

  public async disconnect(): Promise<void> {
    const ch = this.channel;
    this.channel = null;
    this.remoteMap.clear();
    if (ch && this.supabase) {
      try {
        await ch.untrack();
      } catch {
        // ignore
      }
      try {
        await this.supabase.removeChannel(ch);
      } catch {
        // ignore
      }
    }
    this.setStatus('offline');
  }
}
