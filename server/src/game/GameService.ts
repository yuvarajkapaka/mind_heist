import {
  AVATAR_COUNT,
  DEFAULT_SETTINGS,
  LIMITS,
  TEAM_PALETTE,
  type JoinOk,
  type PublicPlayer,
  type RoomSettings,
  type RoomSnapshot,
  type TeamInfo,
} from '@shared';
import type { RoomStore } from '../store/RoomStore';
import type { Room, ServerPlayer } from './model';
import { roomCode, secureId, shuffle, defaultRng } from '../util/random';
import { IS_TEST } from '../util/env';
import type { RoundEngine } from './RoundEngine';
import type { Hub, HubSocket } from '../net/hub';

export type IO = Hub;
export type GameSocket = HubSocket;

export class GameError extends Error {}

export const ch = {
  room: (code: string) => `r:${code}`,
  team: (code: string, teamId: string) => `t:${code}:${teamId}`,
};

const HOST_HANDOVER_MS = IS_TEST ? 1_500 : 20_000;
const LOBBY_DROP_MS = 120_000;
const EMPTY_ROOM_TTL_MS = 10 * 60_000;

/**
 * Rooms, lobby and identity. Round logic lives in RoundEngine.
 * Process-local state here (socket ids, timers) is intentionally NOT in the Room model.
 */
export class GameService {
  /** playerId -> socket id of the live connection. */
  readonly sockets = new Map<string, string>();
  private hostTimers = new Map<string, ReturnType<typeof setTimeout>>();
  rounds!: RoundEngine;

  constructor(
    readonly io: IO,
    readonly store: RoomStore,
  ) {}

  /* ---------------- helpers ---------------- */

  publicPlayer(p: ServerPlayer): PublicPlayer {
    return { id: p.id, name: p.name, avatar: p.avatar, teamId: p.teamId, connected: p.connected };
  }

  snapshot(room: Room): RoomSnapshot {
    return {
      code: room.code,
      hostId: room.hostId,
      phase: room.phase,
      settings: room.settings,
      players: room.order.map((id) => this.publicPlayer(room.players[id])),
      teams: room.teams,
      round: room.round && room.phase === 'round' ? this.rounds.publicInfo(room) : null,
      lastResult: room.phase === 'round_result' ? room.lastResult : null,
      final: room.phase === 'game_over' ? room.final : null,
    };
  }

  async requireRoom(code: string | undefined): Promise<Room> {
    const room = code ? await this.store.get(code) : undefined;
    if (!room) throw new GameError('Room not found');
    return room;
  }

  async ctx(socket: GameSocket): Promise<{ room: Room; player: ServerPlayer }> {
    const room = await this.requireRoom(socket.data.code);
    const player = socket.data.playerId ? room.players[socket.data.playerId] : undefined;
    if (!player) throw new GameError('Not in a room');
    return { room, player };
  }

  requireHost(room: Room, player: ServerPlayer) {
    if (room.hostId !== player.id) throw new GameError('Only the host can do that');
  }

  emitToPlayer(playerId: string) {
    const sid = this.sockets.get(playerId);
    return sid ? this.io.to(sid) : null;
  }

  private uniqueName(room: Room, name: string): string {
    const taken = new Set(Object.values(room.players).map((p) => p.name.toLowerCase()));
    if (!taken.has(name.toLowerCase())) return name;
    for (let i = 2; i < 100; i++) {
      const candidate = `${name.slice(0, LIMITS.NAME_MAX - String(i).length)}${i}`;
      if (!taken.has(candidate.toLowerCase())) return candidate;
    }
    return name;
  }

  private nextAvatar(room: Room): number {
    const used = new Set(Object.values(room.players).map((p) => p.avatar));
    const free = [...Array(AVATAR_COUNT).keys()].filter((a) => !used.has(a));
    return free.length ? free[Math.floor(Math.random() * free.length)] : Math.floor(Math.random() * AVATAR_COUNT);
  }

  private newPlayer(room: Room, name: string): ServerPlayer {
    return {
      id: secureId(8),
      token: secureId(18),
      name: this.uniqueName(room, name),
      avatar: this.nextAvatar(room),
      teamId: null,
      connected: true,
      joinedAt: Date.now(),
      disconnectedAt: null,
      stats: { correct: 0, wrong: 0, hints: 0, chats: 0 },
    };
  }

  /** Bind a socket to a player: channels, socket map, stale-socket eviction. */
  private attach(socket: GameSocket, room: Room, player: ServerPlayer) {
    const prev = this.sockets.get(player.id);
    if (prev && prev !== socket.id) {
      const old = this.io.sockets.sockets.get(prev);
      if (old) {
        old.data = {};
        old.emit('kicked', { reason: 'You opened this game somewhere else.' });
        old.disconnect(true);
      }
    }
    this.sockets.set(player.id, socket.id);
    socket.data = { code: room.code, playerId: player.id };
    socket.join(ch.room(room.code));
    if (player.teamId) socket.join(ch.team(room.code, player.teamId));
    player.connected = true;
    player.disconnectedAt = null;
    room.lastActive = Date.now();
  }

  private joinOk(room: Room, player: ServerPlayer): JoinOk {
    return {
      session: { code: room.code, playerId: player.id, token: player.token },
      snapshot: this.snapshot(room),
      round: this.rounds.payloadFor(room, player.id),
    };
  }

  /* ---------------- teams (lobby) ---------------- */

  makeTeams(count: number): TeamInfo[] {
    return Array.from({ length: count }, (_, i) => ({
      id: `T${i + 1}`,
      name: TEAM_PALETTE[i].name,
      color: TEAM_PALETTE[i].color,
      score: 0,
    }));
  }

  /** Auto team count: one team up to 5 players, else teams of ~4-5. */
  autoTeamCount(n: number): number {
    return n <= 5 ? 1 : Math.min(LIMITS.MAX_TEAMS, Math.ceil(n / 5));
  }

  /** Balanced random assignment into `room.teams` (callers clear teamIds first for a full reshuffle). */
  autoAssign(room: Room, onlyUnassigned = false) {
    const ids = shuffle(defaultRng, room.order.filter((id) => !onlyUnassigned || !room.players[id].teamId));
    for (const id of ids) {
      const sizes = room.teams.map((t) => ({ t, n: room.order.filter((pid) => room.players[pid].teamId === t.id).length }));
      const min = Math.min(...sizes.map((s) => s.n));
      const smallest = sizes.filter((s) => s.n === min);
      room.players[id].teamId = smallest[Math.floor(Math.random() * smallest.length)].t.id;
    }
  }

  broadcastTeams(room: Room) {
    const assignments: Record<string, string | null> = {};
    for (const id of room.order) assignments[id] = room.players[id].teamId;
    this.io.to(ch.room(room.code)).emit('teams_updated', { teams: room.teams, assignments });
  }

  /** Make sure every live socket sits in its current team channel. */
  resyncTeamChannels(room: Room) {
    for (const id of room.order) {
      const sid = this.sockets.get(id);
      const s = sid ? this.io.sockets.sockets.get(sid) : undefined;
      if (!s) continue;
      for (const r of s.rooms) if (r.startsWith(`t:${room.code}:`)) s.leave(r);
      const teamId = room.players[id].teamId;
      if (teamId) s.join(ch.team(room.code, teamId));
    }
  }

  /* ---------------- lobby events ---------------- */

  async createRoom(socket: GameSocket, name: string): Promise<JoinOk> {
    await this.detach(socket, false);
    let code = roomCode();
    for (let i = 0; (await this.store.has(code)) && i < 50; i++) code = roomCode();
    const now = Date.now();
    const room: Room = {
      code,
      hostId: '',
      phase: 'lobby',
      settings: { ...DEFAULT_SETTINGS, puzzleTypes: [...DEFAULT_SETTINGS.puzzleTypes] },
      players: {},
      order: [],
      teams: [],
      round: null,
      plannedTypes: [],
      history: [],
      lastResult: null,
      final: null,
      usedPuzzles: [],
      createdAt: now,
      lastActive: now,
    };
    const host = this.newPlayer(room, name);
    room.players[host.id] = host;
    room.order.push(host.id);
    room.hostId = host.id;
    this.attach(socket, room, host);
    await this.store.save(room);
    return this.joinOk(room, host);
  }

  async joinRoom(socket: GameSocket, code: string, name: string): Promise<JoinOk> {
    const room = await this.requireRoom(code);
    if (room.order.length >= LIMITS.MAX_PLAYERS) throw new GameError('Room is full (30 players)');
    if (room.phase === 'game_over') throw new GameError('That game has finished');
    await this.detach(socket, false);
    const player = this.newPlayer(room, name);
    room.players[player.id] = player;
    room.order.push(player.id);

    // Mid-game joiners slot into the smallest team and get a copy of an existing clue.
    if (room.phase !== 'lobby' || room.settings.teamMode === 'manual') {
      if (room.teams.length) this.autoAssign(room, true);
    }
    this.attach(socket, room, player);
    if (room.phase === 'round') this.rounds.addLateJoiner(room, player.id);
    this.watchHost(room);
    await this.store.save(room);

    socket.to(ch.room(room.code)).emit('player_joined', this.publicPlayer(player));
    return this.joinOk(room, player);
  }

  async reconnect(socket: GameSocket, code: string, playerId: string, token: string, takeover: boolean): Promise<JoinOk> {
    const room = await this.requireRoom(code);
    const player = room.players[playerId];
    if (!player || player.token !== token) throw new GameError('Session expired');
    const live = this.sockets.get(playerId);
    if (!takeover && live && live !== socket.id && this.io.sockets.sockets.get(live)?.connected) {
      throw new GameError('in_use');
    }
    if (socket.data.playerId !== playerId) await this.detach(socket, false);
    this.attach(socket, room, player);
    this.watchHost(room);
    await this.store.save(room);
    socket.to(ch.room(room.code)).emit('player_updated', this.publicPlayer(player));
    return this.joinOk(room, player);
  }

  async watch(socket: GameSocket, code: string): Promise<RoomSnapshot> {
    const room = await this.requireRoom(code);
    await this.detach(socket, false);
    socket.data = { code: room.code, spectator: true };
    socket.join(ch.room(room.code));
    return this.snapshot(room);
  }

  async updateSettings(socket: GameSocket, patch: Partial<RoomSettings>) {
    const { room, player } = await this.ctx(socket);
    this.requireHost(room, player);
    if (room.phase !== 'lobby') throw new GameError('Settings are locked during a game');
    const prev = room.settings;
    const next: RoomSettings = { ...prev, ...patch };
    if (patch.puzzleTypes) next.puzzleTypes = [...new Set(patch.puzzleTypes)];
    room.settings = next;

    const teamsChanged = next.teamMode !== prev.teamMode || next.teamCount !== prev.teamCount;
    if (teamsChanged) {
      if (next.teamMode === 'manual') {
        const keep = new Map(room.teams.map((t) => [t.id, t]));
        room.teams = this.makeTeams(next.teamCount).map((t) => keep.get(t.id) ?? t);
        const valid = new Set(room.teams.map((t) => t.id));
        const countChanged = next.teamCount !== prev.teamCount && prev.teamMode === 'manual';
        for (const id of room.order) {
          const p = room.players[id];
          // A new team count rebalances everyone; the host can fine-tune afterwards.
          if (countChanged || (p.teamId && !valid.has(p.teamId))) p.teamId = null;
        }
        this.autoAssign(room, true);
      } else {
        room.teams = [];
        for (const id of room.order) room.players[id].teamId = null;
      }
      this.resyncTeamChannels(room);
    }
    await this.store.save(room);
    this.io.to(ch.room(room.code)).emit('settings_updated', room.settings);
    if (teamsChanged) this.broadcastTeams(room);
  }

  async assignTeam(socket: GameSocket, playerId: string, teamId: string) {
    const { room, player } = await this.ctx(socket);
    this.requireHost(room, player);
    if (room.phase !== 'lobby' || room.settings.teamMode !== 'manual') throw new GameError('Switch to manual teams first');
    const target = room.players[playerId];
    if (!target || !room.teams.some((t) => t.id === teamId)) throw new GameError('Unknown player or team');
    target.teamId = teamId;
    this.resyncTeamChannels(room);
    await this.store.save(room);
    this.broadcastTeams(room);
  }

  async shuffleTeams(socket: GameSocket) {
    const { room, player } = await this.ctx(socket);
    this.requireHost(room, player);
    if (room.phase !== 'lobby' || room.settings.teamMode !== 'manual') throw new GameError('Switch to manual teams first');
    for (const id of room.order) room.players[id].teamId = null;
    this.autoAssign(room);
    this.resyncTeamChannels(room);
    await this.store.save(room);
    this.broadcastTeams(room);
  }

  /** Explicit leave: the player is removed from the room. */
  async leave(socket: GameSocket) {
    await this.detach(socket, true);
  }

  /** Transport dropped: keep the player so they can reconnect. */
  async disconnect(socket: GameSocket) {
    const { code, playerId } = socket.data;
    if (!code || !playerId) return;
    if (this.sockets.get(playerId) !== socket.id) return; // a newer socket owns this player
    this.sockets.delete(playerId);
    const room = await this.store.get(code);
    const player = room?.players[playerId];
    if (!room || !player) return;
    player.connected = false;
    player.disconnectedAt = Date.now();
    await this.store.save(room);
    this.io.to(ch.room(room.code)).emit('player_updated', this.publicPlayer(player));

    this.watchHost(room);
    if (room.phase === 'round') this.rounds.scheduleClueShare(room.code, playerId);
  }

  private async detach(socket: GameSocket, removePlayer: boolean) {
    const { code, playerId, spectator } = socket.data;
    if (!code) return;
    socket.leave(ch.room(code));
    for (const r of socket.rooms) if (r.startsWith(`t:${code}:`)) socket.leave(r);
    socket.data = {};
    if (spectator || !playerId) return;
    if (this.sockets.get(playerId) === socket.id) this.sockets.delete(playerId);
    if (!removePlayer) return;

    const room = await this.store.get(code);
    if (!room || !room.players[playerId]) return;
    if (room.phase === 'round') this.rounds.sharePlayerClues(room, playerId, 'left the heist');
    delete room.players[playerId];
    room.order = room.order.filter((id) => id !== playerId);
    if (room.round) for (const t of Object.values(room.round.teams)) t.members = t.members.filter((m) => m !== playerId);
    this.io.to(ch.room(code)).emit('player_left', { playerId });

    if (room.order.length === 0) {
      this.rounds.clearTimers(code);
      await this.store.delete(code);
      return;
    }
    if (room.hostId === playerId) this.assignNewHost(room);
    this.rounds.endIfAllDone(room);
    await this.store.save(room);
  }

  /**
   * Keep the hand-over timer in step with the host's connection. Call whenever anyone connects or
   * drops: if the whole crew went offline (or the server restarted), the hand-over has to be picked
   * up again by whoever comes back first.
   */
  private watchHost(room: Room) {
    const host = room.players[room.hostId];
    clearTimeout(this.hostTimers.get(room.code));
    this.hostTimers.delete(room.code);
    if (!host || host.connected) return;
    const wait = HOST_HANDOVER_MS - (Date.now() - (host.disconnectedAt ?? 0));
    this.hostTimers.set(
      room.code,
      setTimeout(() => {
        this.hostTimers.delete(room.code);
        void this.handOverHost(room.code, host.id);
      }, Math.max(0, wait)),
    );
  }

  private assignNewHost(room: Room) {
    const next = room.order.find((id) => room.players[id].connected) ?? room.order[0];
    if (!next || next === room.hostId) return;
    room.hostId = next;
    this.io.to(ch.room(room.code)).emit('host_changed', { hostId: next });
  }

  private async handOverHost(code: string, oldHost: string) {
    const room = await this.store.get(code);
    if (!room || room.hostId !== oldHost || room.players[oldHost]?.connected) return;
    if (!room.order.some((id) => room.players[id].connected)) return;
    this.assignNewHost(room);
    await this.store.save(room);
  }

  /** Periodic cleanup: drop long-gone lobby players and abandoned rooms. */
  async sweep() {
    const now = Date.now();
    for (const room of await this.store.list()) {
      const anyoneHere = room.order.some((id) => room.players[id].connected);
      const watchers = this.io.sockets.adapter.rooms.get(ch.room(room.code))?.size ?? 0;
      if (!anyoneHere && watchers === 0 && now - room.lastActive > EMPTY_ROOM_TTL_MS) {
        this.rounds.clearTimers(room.code);
        await this.store.delete(room.code);
        continue;
      }
      if (room.phase === 'lobby') {
        let changed = false;
        for (const id of [...room.order]) {
          const p = room.players[id];
          if (!p.connected && p.disconnectedAt && now - p.disconnectedAt > LOBBY_DROP_MS) {
            delete room.players[id];
            room.order = room.order.filter((x) => x !== id);
            this.io.to(ch.room(room.code)).emit('player_left', { playerId: id });
            changed = true;
          }
        }
        if (changed && room.order.length && !room.players[room.hostId]) this.assignNewHost(room);
        if (changed) await this.store.save(room);
      }
      if (anyoneHere) room.lastActive = now;
    }
  }
}
