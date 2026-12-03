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
 * Writes are batched: `save()` and any socket activity mark the store dirty; `flush()` persists
 * every live room. The game mutates rooms in place, so snapshotting all of them is the safe choice
 * (rooms are a few KB each).
 */
export class DurableRoomStore implements RoomStore {
  private rooms = new Map<string, Room>();
  private dirty = false;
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
    this.touch();
    clearTimeout(this.soon);
    this.soon = setTimeout(() => void this.flush(), 300);
  }

  async delete(code: string) {
    this.rooms.delete(code);
    await this.storage.delete(KEY(code));
  }

  /** Something may have changed (a socket message, a disconnect). */
  touch() {
    this.dirty = true;
  }

  async flush(): Promise<void> {
    if (this.flushing) return this.flushing;
    if (!this.dirty) return;
    this.dirty = false;
    const entries: Record<string, unknown> = {};
    for (const room of this.rooms.values()) entries[KEY(room.code)] = room;
    const keys = Object.keys(entries);
    this.flushing = (async () => {
      try {
        // put() takes at most 128 keys per call.
        for (let i = 0; i < keys.length; i += 128) {
          const chunk: Record<string, unknown> = {};
          for (const k of keys.slice(i, i + 128)) chunk[k] = entries[k];
          await this.storage.put(chunk);
        }
      } catch (e) {
        this.dirty = true;
        console.error('[store] flush failed', e);
      } finally {
        this.flushing = null;
      }
    })();
    return this.flushing;
  }
}
