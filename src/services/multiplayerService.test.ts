import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeOnlineCount,
  isSupabaseConfigured,
  mergeRemotePose,
  pruneStaleRemotePlayers,
  upsertLeaderboardEntry,
} from './multiplayerService';
import { RemotePlayerPose } from '../types/multiplayer';

function makePose(id: string, nickname: string, ts: number): RemotePlayerPose {
  return {
    id,
    nickname,
    zone: 'island',
    x: 10,
    y: 2,
    z: 20,
    yaw: 0.5,
    speedKmh: 45,
    vehicle: 'rally80',
    color: 'pink',
    hat: 'none',
    ts,
  };
}

test('isSupabaseConfigured checks both URL and ANON key presence', () => {
  assert.equal(isSupabaseConfigured('https://example.supabase.co', 'anon-key'), true);
  assert.equal(isSupabaseConfigured('', 'anon-key'), false);
  assert.equal(isSupabaseConfigured('https://example.supabase.co', ''), false);
});

test('mergeRemotePose ignores self and sanitizes profanity in remote nicknames', () => {
  const map = new Map<string, RemotePlayerPose>();
  assert.equal(mergeRemotePose(map, makePose('me', 'Mario', 1000), 'me'), null);
  assert.equal(map.size, 0);

  const merged = mergeRemotePose(map, makePose('other', 'cazzo', 2000), 'me');
  assert.ok(merged);
  assert.equal(merged.nickname, 'Creativo');
  assert.equal(map.size, 1);
});

test('pruneStaleRemotePlayers removes disconnected stale players after TTL', () => {
  const map = new Map<string, RemotePlayerPose>();
  mergeRemotePose(map, makePose('p1', 'Luca', 1000), 'me');
  mergeRemotePose(map, makePose('p2', 'Anna', 9500), 'me');

  const removed = pruneStaleRemotePlayers(map, 10_000, 8000);
  assert.deepEqual(removed, ['p1']);
  assert.equal(map.has('p2'), true);
});

test('upsertLeaderboardEntry sorts ascending by bestLapMs and keeps personal best', () => {
  let board = upsertLeaderboardEntry([], {
    id: 'p1',
    nickname: 'Luca',
    bestLapMs: 36500,
    ts: 1,
  });
  board = upsertLeaderboardEntry(board, {
    id: 'p2',
    nickname: 'Anna',
    bestLapMs: 33200,
    ts: 2,
  });
  // Slower lap for p2 should not overwrite faster bestLapMs
  board = upsertLeaderboardEntry(board, {
    id: 'p2',
    nickname: 'Anna',
    bestLapMs: 39000,
    ts: 3,
  });

  assert.equal(board[0].id, 'p2');
  assert.equal(board[0].bestLapMs, 33200);
  assert.equal(board[1].id, 'p1');
  assert.equal(computeOnlineCount({ p1: [], p2: [] }), 2);
});

import { MvccaMultiplayerClient } from './multiplayerService';
import { PLAYER_SHIRT_PALETTE } from '../utils/shirtPalette';

test('mergeRemotePose and group sendChat normalize and preserve distinct player shirtColors', () => {
  const map = new Map<string, RemotePlayerPose>();
  const validColor = PLAYER_SHIRT_PALETTE[3];
  const merged = mergeRemotePose(
    map,
    { ...makePose('u1', 'Giulia', 5000), shirtColor: validColor },
    'me'
  );
  assert.ok(merged);
  assert.equal(merged.shirtColor, validColor);

  const client = new MvccaMultiplayerClient('me-client', {
    onStatusChange: () => {},
    onRemotePose: () => {},
    onRemoteLeave: () => {},
    onChatMessage: () => {},
    onHorn: () => {},
    onBallSync: () => {},
    onLeaderboardChange: () => {},
  });

  const sent = client.sendChat('Ciao gruppo!', 'Marco', false, PLAYER_SHIRT_PALETTE[5]);
  assert.equal(sent.ok, true);
  if (sent.ok) {
    assert.equal(sent.msg.shirtColor, PLAYER_SHIRT_PALETTE[5]);
    assert.equal(sent.msg.nickname, 'Marco');
  }
});

