import type { Room } from '../game/model';

/**
 * Persistence boundary for rooms. Async on purpose so a Redis (or any KV) implementation
 * can be dropped in: serialise `Room` with JSON, key by `room:{code}`, and use a TTL for cleanup.
 *
 * Note: with an external store, call `save()` after each mutation. The in-memory store hands
 * out live references, so `save()` is a no-op there.
 */
export interface RoomStore {
  get(code: string): Promise<Room | undefined>;
  save(room: Room): Promise<void>;
  delete(code: string): Promise<void>;
  has(code: string): Promise<boolean>;
  list(): Promise<Room[]>;
}

export class MemoryRoomStore implements RoomStore {
  private rooms = new Map<string, Room>();

  async get(code: string) {
    return this.rooms.get(code);
  }
  async save(room: Room) {
    this.rooms.set(room.code, room);
  }
  async delete(code: string) {
    this.rooms.delete(code);
  }
  async has(code: string) {
    return this.rooms.has(code);
  }
  async list() {
    return [...this.rooms.values()];
  }
}
