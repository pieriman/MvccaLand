import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeGokartLeaderboard,
  isSupabaseConfigured,
  normalizeSupabaseOrigin,
} from './multiplayerService';

test('normalizeSupabaseOrigin strips /rest/v1/ cleanly for Realtime client init', () => {
  assert.equal(
    normalizeSupabaseOrigin('https://whtvhswphxnkvirsmzrl.supabase.co/rest/v1/'),
    'https://whtvhswphxnkvirsmzrl.supabase.co'
  );
  assert.equal(normalizeSupabaseOrigin('   '), '');
});

test('isSupabaseConfigured detects empty credentials for silent offline fallback', () => {
  assert.equal(isSupabaseConfigured('', 'abc'), false);
  assert.equal(isSupabaseConfigured('https://x.supabase.co/rest/v1/', ''), false);
  assert.equal(
    isSupabaseConfigured('https://whtvhswphxnkvirsmzrl.supabase.co/rest/v1/', 'sb_publishable_123'),
    true
  );
});

test('computeGokartLeaderboard sorts fastest laps ascending across local and remote players', () => {
  const board = computeGokartLeaderboard('me', 'Creativo #42', 42500, [
    { id: 'p2', nickname: 'Giulia', bestLapMs: 39800 },
    { id: 'p3', nickname: 'Marco', bestLapMs: 45100 },
    { id: 'p4', nickname: 'Zero', bestLapMs: null },
  ]);
  assert.equal(board.length, 3);
  assert.deepEqual(
    board.map((b) => ({ id: b.id, bestLapMs: b.bestLapMs, isSelf: b.isSelf })),
    [
      { id: 'p2', bestLapMs: 39800, isSelf: false },
      { id: 'me', bestLapMs: 42500, isSelf: true },
      { id: 'p3', bestLapMs: 45100, isSelf: false },
    ]
  );
});
