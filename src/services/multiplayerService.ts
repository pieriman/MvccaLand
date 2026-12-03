import { createClient, RealtimeChannel, SupabaseClient } from '@supabase/supabase-js';
import {
  MULTIPLAYER_CHANNEL_NAME,
  SUPABASE_ANON_KEY,
  SUPABASE_URL,
} from '../config/multiplayerConfig';
import {
  MultiplayerBallEvent,
  MultiplayerChatMessage,
  MultiplayerHornEvent,
  MultiplayerLapBestEvent,
  PresencePlayerMeta,
  RemoteLeaderboardEntry,
  RemotePlayerPose,
} from '../types/multiplayer';
import {
  CHAT_RATE_LIMIT_MS,
  canSendChatNow,
  filterIncomingChatText,
  validateChatMessage,
  validateNickname,
} from '../utils/profanityFilter';
import { normalizeShirtColor } from '../utils/shirtPalette';

export interface MultiplayerCallbacks {
  onStatusChange: (status: 'offline' | 'connecting' | 'online', onlineCount: number) => void;
  onRemotePose: (pose: RemotePlayerPose) => void;
  onRemoteLeave: (clientId: string) => void;
  onChatMessage: (msg: MultiplayerChatMessage) => void;
  onHorn: (ev: MultiplayerHornEvent) => void;
  onBallSync: (ev: MultiplayerBallEvent) => void;
  onLeaderboardChange: (entries: RemoteLeaderboardEntry[]) => void;
}

export function isSupabaseConfigured(url = SUPABASE_URL, key = SUPABASE_ANON_KEY): boolean {
  return Boolean(url && url.trim().length > 0 && key && key.trim().length > 0);
}

export function computeOnlineCount(
  presenceState: Record<string, PresencePlayerMeta[]>
): number {
  const keys = Object.keys(presenceState);
  return Math.max(1, keys.length);
}

export function mergeRemotePose(
  map: Map<string, RemotePlayerPose>,
  pose: RemotePlayerPose,
  selfId: string
): RemotePlayerPose | null {
  if (!pose || !pose.id || pose.id === selfId) return null;
  const safeNick = validateNickname(pose.nickname, 'Creativo').nickname;
  const clean: RemotePlayerPose = {
    ...pose,
    nickname: safeNick,
    shirtColor: normalizeShirtColor(pose.shirtColor),
    ts: Number.isFinite(pose.ts) ? pose.ts : Date.now(),
  };
  map.set(clean.id, clean);
  return clean;
}

export function pruneStaleRemotePlayers(
  map: Map<string, RemotePlayerPose>,
  nowMs = Date.now(),
  ttlMs = 8500
): string[] {
  const removed: string[] = [];
  for (const [id, pose] of map.entries()) {
    if (nowMs - pose.ts > ttlMs) {
      map.delete(id);
      removed.push(id);
    }
  }
  return removed;
}

export function upsertLeaderboardEntry(
  entries: RemoteLeaderboardEntry[],
  incoming: RemoteLeaderboardEntry,
  limit = 8
): RemoteLeaderboardEntry[] {
  if (!Number.isFinite(incoming.bestLapMs) || incoming.bestLapMs < 10_000) {
    return entries;
  }
  const safeNick = validateNickname(incoming.nickname, 'Creativo').nickname;
  const next = entries.filter((e) => e.id !== incoming.id);
  const existing = entries.find((e) => e.id === incoming.id);
  const bestLapMs = existing ? Math.min(existing.bestLapMs, incoming.bestLapMs) : incoming.bestLapMs;
  next.push({
    id: incoming.id,
    nickname: safeNick,
    bestLapMs,
    ts: incoming.ts || Date.now(),
  });
  next.sort((a, b) => a.bestLapMs - b.bestLapMs);
  return next.slice(0, limit);
}

export class MvccaMultiplayerClient {
  public readonly clientId: string;
  private supabase: SupabaseClient | null = null;
  private channel: RealtimeChannel | null = null;
  private callbacks: MultiplayerCallbacks;
  private remotePoses = new Map<string, RemotePlayerPose>();
  private leaderboard: RemoteLeaderboardEntry[] = [];
  private presenceMeta: PresencePlayerMeta | null = null;
  private lastChatSentMs = 0;
  private connected = false;
  private disposed = false;
  private onlineCount = 1;

  constructor(clientId: string, callbacks: MultiplayerCallbacks) {
    this.clientId = clientId;
    this.callbacks = callbacks;
  }

  public isConfigured(): boolean {
    return isSupabaseConfigured();
  }

  public isConnected(): boolean {
    return this.connected;
  }

  public connect(initialMeta: PresencePlayerMeta): void {
    this.presenceMeta = initialMeta;
    if (this.disposed) return;

    if (!isSupabaseConfigured()) {
      this.callbacks.onStatusChange('offline', 1);
      return;
    }

    if (this.channel) return;
    this.callbacks.onStatusChange('connecting', 1);

    try {
      if (!this.supabase) {
        this.supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
          realtime: {
            params: {
              eventsPerSecond: 15,
            },
          },
        });
      }

      const channel = this.supabase.channel(MULTIPLAYER_CHANNEL_NAME, {
        config: {
          presence: { key: this.clientId },
          broadcast: { self: false },
        },
      });
      this.channel = channel;

      channel
        .on('presence', { event: 'sync' }, () => {
          if (this.disposed || !this.channel) return;
          const state = this.channel.presenceState<PresencePlayerMeta>();
          this.onlineCount = computeOnlineCount(state);
          this.callbacks.onStatusChange(this.connected ? 'online' : 'connecting', this.onlineCount);

          // Pull bestLapMs from presence metas
          for (const metas of Object.values(state)) {
            for (const m of metas) {
              if (m?.id && typeof m.bestLapMs === 'number' && m.bestLapMs >= 10_000) {
                this.leaderboard = upsertLeaderboardEntry(this.leaderboard, {
                  id: m.id,
                  nickname: m.nickname,
                  bestLapMs: m.bestLapMs,
                  ts: Date.now(),
                });
              }
            }
          }
          this.callbacks.onLeaderboardChange(this.leaderboard);
        })
        .on('presence', { event: 'leave' }, ({ key }) => {
          if (!key || key === this.clientId) return;
          this.remotePoses.delete(key);
          this.callbacks.onRemoteLeave(key);
        })
        .on('broadcast', { event: 'pose' }, ({ payload }) => {
          if (this.disposed || !payload) return;
          const merged = mergeRemotePose(this.remotePoses, payload as RemotePlayerPose, this.clientId);
          if (merged) {
            this.callbacks.onRemotePose(merged);
          }
        })
        .on('broadcast', { event: 'chat' }, ({ payload }) => {
          if (this.disposed || !payload) return;
          const raw = payload as MultiplayerChatMessage;
          if (!raw.senderId || raw.senderId === this.clientId) return;
          const cleanText = filterIncomingChatText(raw.text);
          if (!cleanText) return;
          const safeNick = validateNickname(raw.nickname, 'Creativo').nickname;
          this.callbacks.onChatMessage({
            ...raw,
            nickname: safeNick,
            text: cleanText,
            shirtColor: normalizeShirtColor(raw.shirtColor),
          });
        })
        .on('broadcast', { event: 'horn' }, ({ payload }) => {
          if (this.disposed || !payload) return;
          const ev = payload as MultiplayerHornEvent;
          if (!ev.senderId || ev.senderId === this.clientId) return;
          this.callbacks.onHorn(ev);
        })
        .on('broadcast', { event: 'ball' }, ({ payload }) => {
          if (this.disposed || !payload) return;
          const ev = payload as MultiplayerBallEvent;
          if (!ev.senderId || ev.senderId === this.clientId) return;
          this.callbacks.onBallSync(ev);
        })
        .on('broadcast', { event: 'lap_best' }, ({ payload }) => {
          if (this.disposed || !payload) return;
          const ev = payload as MultiplayerLapBestEvent;
          if (!ev.id) return;
          this.leaderboard = upsertLeaderboardEntry(this.leaderboard, {
            id: ev.id,
            nickname: ev.nickname,
            bestLapMs: ev.bestLapMs,
            ts: ev.ts || Date.now(),
          });
          this.callbacks.onLeaderboardChange(this.leaderboard);
        })
        .subscribe((status) => {
          if (this.disposed) return;
          if (status === 'SUBSCRIBED') {
            this.connected = true;
            if (this.presenceMeta) {
              void channel.track(this.presenceMeta).catch(() => {});
            }
            this.callbacks.onStatusChange('online', this.onlineCount);
          } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
            this.connected = false;
            this.callbacks.onStatusChange('offline', 1);
          }
        });
    } catch {
      this.connected = false;
      this.callbacks.onStatusChange('offline', 1);
    }
  }

  public updatePresence(nextMeta: PresencePlayerMeta): void {
    this.presenceMeta = nextMeta;
    if (nextMeta.bestLapMs && nextMeta.bestLapMs >= 10_000) {
      this.leaderboard = upsertLeaderboardEntry(this.leaderboard, {
        id: this.clientId,
        nickname: nextMeta.nickname,
        bestLapMs: nextMeta.bestLapMs,
        ts: Date.now(),
      });
      this.callbacks.onLeaderboardChange(this.leaderboard);
    }
    if (this.channel && this.connected) {
      void this.channel.track(nextMeta).catch(() => {});
    }
  }

  public broadcastPose(pose: RemotePlayerPose): void {
    if (!this.channel || !this.connected) return;
    void this.channel
      .send({
        type: 'broadcast',
        event: 'pose',
        payload: pose,
      })
      .catch(() => {});
  }

  public broadcastHorn(x: number, y: number, z: number): void {
    if (!this.channel || !this.connected) return;
    const payload: MultiplayerHornEvent = {
      senderId: this.clientId,
      x,
      y,
      z,
      ts: Date.now(),
    };
    void this.channel
      .send({
        type: 'broadcast',
        event: 'horn',
        payload,
      })
      .catch(() => {});
  }

  public broadcastBall(ev: Omit<MultiplayerBallEvent, 'senderId'>): void {
    if (!this.channel || !this.connected) return;
    void this.channel
      .send({
        type: 'broadcast',
        event: 'ball',
        payload: { ...ev, senderId: this.clientId } satisfies MultiplayerBallEvent,
      })
      .catch(() => {});
  }

  public broadcastLapBest(nickname: string, bestLapMs: number): void {
    const safeNick = validateNickname(nickname, 'Creativo').nickname;
    const entry: RemoteLeaderboardEntry = {
      id: this.clientId,
      nickname: safeNick,
      bestLapMs,
      ts: Date.now(),
    };
    this.leaderboard = upsertLeaderboardEntry(this.leaderboard, entry);
    this.callbacks.onLeaderboardChange(this.leaderboard);

    if (!this.channel || !this.connected) return;
    const payload: MultiplayerLapBestEvent = {
      id: this.clientId,
      nickname: safeNick,
      bestLapMs,
      ts: Date.now(),
    };
    void this.channel
      .send({
        type: 'broadcast',
        event: 'lap_best',
        payload,
      })
      .catch(() => {});
  }

  public sendChat(
    rawText: string,
    nickname: string,
    isEmote = false,
    shirtColor?: string
  ):
    | { ok: true; msg: MultiplayerChatMessage }
    | { ok: false; reason: 'empty' | 'too_long' | 'profanity' | 'rate_limit'; message: string } {
    const now = Date.now();
    const gate = canSendChatNow(this.lastChatSentMs, now, CHAT_RATE_LIMIT_MS);
    if (!gate.allowed) {
      const secs = Math.max(1, Math.ceil(gate.waitMs / 1000));
      return {
        ok: false,
        reason: 'rate_limit',
        message: `Attendi ${secs}s prima di inviare un altro messaggio.`,
      };
    }

    const check = validateChatMessage(rawText);
    if (!check.ok) {
      return check;
    }

    this.lastChatSentMs = now;
    const safeNick = validateNickname(nickname, 'Creativo').nickname;
    const msg: MultiplayerChatMessage = {
      id: `${this.clientId}-${now}-${Math.floor(Math.random() * 999)}`,
      senderId: this.clientId,
      nickname: safeNick,
      text: check.text,
      isEmote,
      shirtColor: normalizeShirtColor(shirtColor ?? this.presenceMeta?.shirtColor),
      ts: now,
    };

    if (this.channel && this.connected) {
      void this.channel
        .send({
          type: 'broadcast',
          event: 'chat',
          payload: msg,
        })
        .catch(() => {});
    }

    return { ok: true, msg };
  }

  public pruneStale(): string[] {
    return pruneStaleRemotePlayers(this.remotePoses);
  }

  public disconnect(): void {
    this.disposed = true;
    this.connected = false;
    if (this.channel && this.supabase) {
      void this.supabase.removeChannel(this.channel).catch(() => {});
    }
    this.channel = null;
  }
}
