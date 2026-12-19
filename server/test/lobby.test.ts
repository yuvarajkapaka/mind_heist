import assert from 'node:assert/strict';
import type { JoinOk, PublicPlayer, RoomSnapshot } from '@shared';
import { ask, client, next, sleep, test } from './harness';

export async function room3() {
  const a = await client();
  const b = await client();
  const c = await client();
  const ra = await ask<{ ok: true } & JoinOk>(a, 'create_room', { name: 'Alice' });
  assert.equal(ra.ok, true);
  const code = ra.session.code;
  const rb = await ask<{ ok: true } & JoinOk>(b, 'join_room', { code: code.toLowerCase(), name: 'Bob' });
  const rc = await ask<{ ok: true } & JoinOk>(c, 'join_room', { code, name: 'Cara' });
  assert.equal(rb.ok && rc.ok, true);
  return { a, b, c, code, ra, rb, rc };
}

test('create + join: live player list via diffs', async () => {
  const a = await client();
  const ra = await ask<{ ok: true } & JoinOk>(a, 'create_room', { name: '  Alice  ' });
  assert.equal(ra.ok, true);
  assert.match(ra.session.code, /^[A-Z]{4}$/);
  assert.equal(ra.snapshot.players[0].name, 'Alice');
  assert.equal(ra.snapshot.hostId, ra.session.playerId);

  const b = await client();
  const joined = next<PublicPlayer>(a, 'player_joined');
  const rb = await ask<{ ok: true } & JoinOk>(b, 'join_room', { code: ra.session.code, name: 'Bob' });
  assert.equal(rb.ok, true);
  assert.equal(rb.snapshot.players.length, 2);
  assert.equal((await joined).name, 'Bob');
  // token never leaks to other players
  assert.ok(!JSON.stringify(rb.snapshot).includes(ra.session.token));
});

test('validation: bad codes, names, unknown rooms, duplicate names', async () => {
  const a = await client();
  assert.deepEqual(await ask(a, 'create_room', { name: '   ' }), { ok: false, error: 'Pick a nickname' });
  assert.equal((await ask(a, 'create_room', { name: 'x'.repeat(17) })).ok, false);
  assert.equal((await ask(a, 'create_room', { name: 42 })).ok, false);
  assert.equal((await ask(a, 'join_room', { code: 'AB1!', name: 'Bob' })).error, 'Invalid room code');
  assert.equal((await ask(a, 'join_room', { code: 'ZZZZ', name: 'Bob' })).error, 'Room not found');
  const a2 = await client();
  const ra = await ask<JoinOk>(a2, 'create_room', { name: 'Sam' });
  const b = await client();
  const rb = await ask<JoinOk>(b, 'join_room', { code: ra.session.code, name: 'sam' });
  assert.equal(rb.snapshot.players[1].name, 'sam2');
});

test('reconnect: same identity, presence updates, bad token rejected', async () => {
  const { a, c, code, rc } = await room3();
  const off = next<PublicPlayer>(a, 'player_updated', (p) => !p.connected);
  c.disconnect();
  assert.equal((await off).id, rc.session.playerId);

  const c2 = await client();
  const bad = await ask(c2, 'player_reconnect', { ...rc.session, token: 'nope-nope-nope' });
  assert.equal(bad.ok, false);
  const on = next<PublicPlayer>(a, 'player_updated', (p) => p.connected);
  const ok = await ask<JoinOk>(c2, 'player_reconnect', { ...rc.session, takeover: true });
  assert.equal(ok.session.playerId, rc.session.playerId);
  assert.equal(ok.snapshot.code, code);
  assert.equal(ok.snapshot.players.length, 3);
  assert.equal((await on).name, 'Cara');
});

test('reconnect from another tab: in_use unless takeover; takeover kicks the old socket', async () => {
  const { b, rb } = await room3();
  const b2 = await client();
  assert.deepEqual(await ask(b2, 'player_reconnect', { ...rb.session, takeover: false }), { ok: false, error: 'in_use' });
  const kicked = next(b, 'kicked');
  const ok = await ask(b2, 'player_reconnect', { ...rb.session, takeover: true });
  assert.equal(ok.ok, true);
  await kicked;
});

test('host leaves -> host passes to next player; leaver removed', async () => {
  const { a, b, rb } = await room3();
  const hc = next<{ hostId: string }>(b, 'host_changed');
  const left = next<{ playerId: string }>(b, 'player_left');
  a.emit('leave_room');
  assert.equal((await hc).hostId, rb.session.playerId);
  await left;
});

test('host hand-over still happens when the whole crew was offline for a while', async () => {
  const { a, b, c, ra, rb } = await room3();
  for (const s of [a, b, c]) s.disconnect();
  await sleep(2000); // the hand-over fires with nobody there to take over
  const b2 = await client();
  const changed = next<{ hostId: string }>(b2, 'host_changed');
  assert.equal((await ask<JoinOk>(b2, 'player_reconnect', rb.session)).snapshot.hostId, ra.session.playerId);
  assert.equal((await changed).hostId, rb.session.playerId);
});

test('host keeps the role when they return within the grace period', async () => {
  const { a, b, ra } = await room3();
  a.disconnect();
  await sleep(300);
  const a2 = await client();
  await ask(a2, 'player_reconnect', ra.session);
  await sleep(1800);
  assert.equal(b.log.some((e) => e.ev === 'host_changed'), false);
});

test('settings: host only, validated, broadcast', async () => {
  const { a, b } = await room3();
  assert.equal((await ask(b, 'update_settings', { rounds: 5 })).error, 'Only the host can do that');
  assert.equal((await ask(a, 'update_settings', { rounds: 99 })).ok, false);
  assert.equal((await ask(a, 'update_settings', { hack: true })).ok, false);
  const upd = next(b, 'settings_updated');
  assert.equal((await ask(a, 'update_settings', { rounds: 5, timerSec: 120 })).ok, true);
  const s = await upd;
  assert.equal(s.rounds, 5);
  assert.equal(s.timerSec, 120);
});

test('manual teams: switch mode, assign, shuffle', async () => {
  const { a, b, rb } = await room3();
  const tu = next(b, 'teams_updated');
  await ask(a, 'update_settings', { teamMode: 'manual', teamCount: 2 });
  const t = await tu;
  assert.equal(t.teams.length, 2);
  assert.ok(Object.values(t.assignments).every(Boolean), 'everyone auto-placed');
  const tu2 = next(b, 'teams_updated');
  a.emit('assign_team', { playerId: rb.session.playerId, teamId: 'T2' });
  assert.equal((await tu2).assignments[rb.session.playerId], 'T2');
});

test('big screen spectator gets a snapshot and live joins', async () => {
  const { code } = await room3();
  const scr = await client();
  const res = await ask<{ ok: true; snapshot: RoomSnapshot }>(scr, 'watch_room', { code });
  assert.equal(res.snapshot.players.length, 3);
  const d = await client();
  const joined = next<PublicPlayer>(scr, 'player_joined');
  await ask(d, 'join_room', { code, name: 'Dee' });
  assert.equal((await joined).name, 'Dee');
});

test('rate limit: join spam is throttled', async () => {
  const a = await client();
  const results = await Promise.all(Array.from({ length: 8 }, () => ask(a, 'join_room', { code: 'QQQQ', name: 'x' })));
  assert.ok(results.some((r) => r.error === 'Slow down!'));
  await sleep(10);
});
