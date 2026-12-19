import assert from 'node:assert/strict';
import { DurableRoomStore, type DurableStorage } from '../src/cf/DurableRoomStore';
import type { Room } from '../src/game/model';
import { test } from './harness';

/** In-memory stand-in for Durable Object storage that records every write. */
function fakeStorage() {
  const data = new Map<string, unknown>();
  const writes: string[][] = [];
  const state = { fail: false, onPut: () => {} };
  const storage: DurableStorage = {
    get: async <T>(k: string) => data.get(k) as T | undefined,
    list: async <T>() => new Map(data) as Map<string, T>,
    put: async (entries) => {
      if (state.fail) throw new Error('quota');
      writes.push(Object.keys(entries));
      for (const [k, v] of Object.entries(entries)) data.set(k, structuredClone(v));
      state.onPut();
      await Promise.resolve();
    },
    delete: async (k) => data.delete(k),
  };
  return { storage, data, writes, state };
}
const room = (code: string) => ({ code, players: {}, lastActive: Date.now() }) as unknown as Room;

test('durable store: only rooms that changed are written', async () => {
  const { storage, writes } = fakeStorage();
  const store = new DurableRoomStore(storage);
  for (const c of ['AAAA', 'BBBB', 'CCCC']) await store.save(room(c));
  await store.flush();
  assert.deepEqual(writes, [['room:AAAA', 'room:BBBB', 'room:CCCC']]);
  await store.flush();
  assert.equal(writes.length, 1, 'nothing changed, nothing written');
  await store.save((await store.get('BBBB'))!);
  await store.flush();
  assert.deepEqual(writes[1], ['room:BBBB']);
});

test('durable store: failed writes retry, saves during a write are kept, deleted rooms stay deleted', async () => {
  const { storage, data, writes, state } = fakeStorage();
  const store = new DurableRoomStore(storage);
  await store.save(room('AAAA'));
  state.fail = true;
  const error = console.error;
  console.error = () => {};
  await store.flush();
  console.error = error;
  assert.equal(data.size, 0);
  state.fail = false;
  state.onPut = () => {
    state.onPut = () => {};
    void store.save(room('BBBB'));
  };
  await store.flush();
  assert.deepEqual(writes, [['room:AAAA'], ['room:BBBB']]);
  await store.save(room('AAAA'));
  await store.delete('AAAA');
  await store.flush();
  assert.equal(data.has('room:AAAA'), false);
});
