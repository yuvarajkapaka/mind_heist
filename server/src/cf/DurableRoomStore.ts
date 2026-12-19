import type { RoomStore } from '../store/RoomStore';
import type { Room } from '../game/model';

/** The slice of the Durable Object storage API this store needs. */
export interface DurableStorage {
  get<T>(key: string): Promise<T | undefined>;
  list<T>(opts: { prefix: string }): Promise<Map<string, T>>;
  put(entries: Record<string, unknown>): Promise<void>;
  delete(key: string): Promise<boolean>;
}

const KEY = (code: string) => `room:${code}`;
/** Rooms untouched for this long are dropped when the object wakes up. */
const STALE_MS = 6 * 60 * 60_000;

/**
 * Write-behind room store for the Cloudflare Durable Object.
 * Reads come from memory (live objects, like MemoryRoomStore, so game code needs no changes).
 * Writes are batched: `save()` marks that room dirty and `flush()` persists only the dirty ones, so
 * game code must `save()` after every mutation. Each room written costs one row of the free plan's
 * daily quota, which is why heartbeats and other rooms' activity must not cause writes.
 */
export class DurableRoomStore implements RoomStore {
  private rooms = new Map<string, Room>();
  private dirty = new Set<string>();
  private soon: ReturnType<typeof setTimeout> | undefined;
  private flushing: Promise<void> | null = null;

  constructor(private storage: DurableStorage) {}

  /** Load persisted rooms after a cold start. Everyone counts as disconnected until they rejoin. */
  async load(): Promise<Room[]> {
    const now = Date.now();
    const all = await this.storage.list<Room>({ prefix: 'room:' });
    for (const [key, room] of all) {
      if (now - room.lastActive > STALE_MS) {
        await this.storage.delete(key);
        continue;
      }
      for (const p of Object.values(room.players)) {
        if (p.connected) {
          p.connected = false;
          p.disconnectedAt = now;
        }
      }
      // Give returning players the usual grace period before lobby cleanup / deletion.
      room.lastActive = now;
      this.rooms.set(room.code, room);
    }
    return [...this.rooms.values()];
  }

  async get(code: string) {
    return this.rooms.get(code);
  }

  async has(code: string) {
    return this.rooms.has(code);
  }

  async list() {
    return [...this.rooms.values()];
  }

  async save(room: Room) {
    this.rooms.set(room.code, room);
    this.dirty.add(room.code);
    clearTimeout(this.soon);
    this.soon = setTimeout(() => void this.flush(), 300);
  }

  async delete(code: string) {
    this.rooms.delete(code);
    this.dirty.delete(code);
    await this.storage.delete(KEY(code));
  }

  /** Persist dirty rooms, including any saved while a write is in flight. Failed writes stay dirty. */
  async flush(): Promise<void> {
    this.flushing ??= this.writeDirty().finally(() => {
      this.flushing = null;
    });
    return this.flushing;
  }

  private async writeDirty() {
    while (this.dirty.size) {
      // put() takes at most 128 keys per call.
      const codes = [...this.dirty].slice(0, 128);
      const chunk: Record<string, unknown> = {};
      for (const code of codes) {
        this.dirty.delete(code);
        chunk[KEY(code)] = this.rooms.get(code);
      }
      try {
        await this.storage.put(chunk);
      } catch (e) {
        for (const code of codes) if (this.rooms.has(code)) this.dirty.add(code);
        console.error('[store] flush failed', e);
        return; // the worker's periodic flush retries
      }
    }
  }
}
