import {
  HINT_COST,
  LIMITS,
  LOCKOUT_MS,
  SCORE,
  type ChatMessage,
  type FinalStanding,
  type GameOverPayload,
  type GameStat,
  type NextRoundFrom,
  type PublicRoundInfo,
  type PuzzleType,
  type RoundEndPayload,
  type RoundStartPayload,
  type TeamProgress,
} from '@shared';
import { ch, GameError, type GameService, type GameSocket } from './GameService';
import type { Room, RoundState, TeamRoundState } from './model';
import type { BasePuzzle, PuzzleBank } from '../puzzles/types';
import { availableTypes, getModule } from '../puzzles/registry';
import { defaultRng, secureId, shuffle } from '../util/random';
import { IS_TEST } from '../util/env';

const CLUE_SHARE_MS = IS_TEST ? 1_500 : 20_000;
const ALL_SOLVED_GRACE_MS = 1_600;

/**
 * Round lifecycle: start -> clues out -> chat/answers/hints -> end (timer or all solved) -> results.
 * The full puzzle (with answer) lives only in `room.round.puzzle`, on the server.
 */
export class RoundEngine {
  private timers = new Map<string, ReturnType<typeof setTimeout>>();
  private shareTimers = new Map<string, ReturnType<typeof setTimeout>>();

  constructor(
    readonly game: GameService,
    readonly bank: PuzzleBank,
  ) {}

  private get io() {
    return this.game.io;
  }

  /* ---------------- read models ---------------- */

  progress(t: TeamRoundState): TeamProgress {
    return { teamId: t.teamId, solved: t.solved, solveMs: t.solveMs, rank: t.rank, wrong: t.wrong, hints: t.hintsUsed };
  }

  publicInfo(room: Room): PublicRoundInfo | null {
    const r = room.round;
    if (!r) return null;
    return {
      index: r.index,
      total: room.settings.rounds,
      type: r.type,
      title: r.title,
      startedAt: r.startedAt,
      endsAt: r.endsAt,
      serverNow: Date.now(),
      progress: Object.values(r.teams).map((t) => this.progress(t)),
    };
  }

  private teamOf(room: Room, playerId: string): TeamRoundState | undefined {
    const r = room.round;
    if (!r) return undefined;
    return Object.values(r.teams).find((t) => t.members.includes(playerId));
  }

  /** Private per-player payload: only this player's clue cards. */
  payloadFor(room: Room, playerId: string): RoundStartPayload | null {
    const r = room.round;
    if (!r || room.phase !== 'round') return null;
    const t = this.teamOf(room, playerId);
    if (!t) return null;
    const mod = getModule(r.type);
    const hints = mod.hints(r.puzzle as BasePuzzle);
    return {
      index: r.index,
      total: room.settings.rounds,
      type: r.type,
      title: r.title,
      brief: r.brief,
      startedAt: r.startedAt,
      endsAt: r.endsAt,
      serverNow: Date.now(),
      teamId: t.teamId,
      clues: t.clues[playerId] ?? [],
      input: t.inputs[playerId] ?? { kind: 'none', reason: 'Spectating this round' },
      hintsAvailable: hints.length - t.hintsUsed,
      hintCost: HINT_COST,
      hints: hints.slice(0, t.hintsUsed),
      lockoutUntil: t.lockoutUntil > Date.now() ? t.lockoutUntil : 0,
      solved: t.solved,
      chat: t.chat,
      progress: Object.values(r.teams).map((x) => this.progress(x)),
      guesses: t.guesses,
    };
  }

  /* ---------------- game flow ---------------- */

  async startGame(socket: GameSocket) {
    const { room, player } = await this.game.ctx(socket);
    this.game.requireHost(room, player);
    if (room.phase !== 'lobby') throw new GameError('Game already running');
    if (!room.order.some((id) => room.players[id].connected)) throw new GameError('Nobody is here');

    // Teams
    if (room.settings.teamMode === 'auto') {
      room.teams = this.game.makeTeams(this.game.autoTeamCount(room.order.length));
      for (const id of room.order) room.players[id].teamId = null;
      this.game.autoAssign(room);
    } else {
      this.game.autoAssign(room, true);
      const used = new Set(room.order.map((id) => room.players[id].teamId));
      room.teams = room.teams.filter((t) => used.has(t.id));
    }
    for (const t of room.teams) t.score = 0;
    for (const id of room.order) room.players[id].stats = { correct: 0, wrong: 0, hints: 0, chats: 0 };

    // Puzzle plan: cycle through the chosen (and implemented) types in shuffled order.
    const avail = new Set(availableTypes());
    const types = room.settings.puzzleTypes.filter((t) => avail.has(t));
    const pool: PuzzleType[] = types.length ? types : ['vault'];
    room.plannedTypes = [];
    while (room.plannedTypes.length < room.settings.rounds) room.plannedTypes.push(...shuffle(defaultRng, pool));
    room.plannedTypes.length = room.settings.rounds;
    room.history = [];
    // usedPuzzles is kept across games in the same room so "play again" serves fresh puzzles.
    room.usedPuzzles = (room.usedPuzzles ?? []).slice(-400);
    room.final = null;

    this.game.resyncTeamChannels(room);
    this.game.broadcastTeams(room);
    this.startRound(room, 0);
    await this.game.store.save(room);
  }

  private startRound(room: Room, index: number) {
    const type = room.plannedTypes[index];
    const mod = getModule(type);
    const puzzle = mod.create(this.bank, new Set(room.usedPuzzles), defaultRng);
    room.usedPuzzles.push(puzzle.id);
    const now = Date.now();
    const round: RoundState = {
      index,
      type: mod.type,
      puzzleId: puzzle.id,
      puzzle,
      title: puzzle.title,
      brief: mod.brief(puzzle),
      startedAt: now,
      endsAt: now + room.settings.timerSec * 1000,
      teams: {},
      ended: false,
    };
    for (const team of room.teams) {
      const members = room.order.filter((id) => room.players[id].teamId === team.id);
      if (!members.length) continue;
      const dist = mod.distribute(puzzle, members, defaultRng);
      round.teams[team.id] = {
        teamId: team.id,
        members,
        clues: dist.clues,
        inputs: dist.inputs,
        solved: false,
        solveMs: null,
        rank: null,
        solvedBy: null,
        wrong: 0,
        hintsUsed: 0,
        lockoutUntil: 0,
        chat: [],
        guesses: [],
        points: 0,
      };
    }
    room.round = round;
    room.phase = 'round';
    room.lastResult = null;

    for (const t of Object.values(round.teams)) {
      for (const pid of t.members) {
        const payload = this.payloadFor(room, pid);
        if (payload) this.game.emitToPlayer(pid)?.emit('round_start', payload);
      }
      // Members whose transport is already gone hand their clues over after the grace period.
      for (const pid of t.members) if (!room.players[pid].connected) this.scheduleClueShare(room.code, pid);
    }
    this.io.to(ch.room(room.code)).emit('round_public', this.publicInfo(room)!);
    this.setTimer(room.code, room.settings.timerSec * 1000, () => this.endRound(room.code, index));
  }

  private setTimer(code: string, ms: number, fn: () => Promise<void> | void) {
    clearTimeout(this.timers.get(code));
    this.timers.set(
      code,
      setTimeout(() => {
        this.timers.delete(code);
        void fn();
      }, ms),
    );
  }

  /**
   * After a cold start (Cloudflare Durable Object evicted / redeployed) rooms are reloaded from
   * storage but timers are not: re-arm the round clock and the clue hand-over for everyone.
   */
  resume(room: Room) {
    const r = room.round;
    if (room.phase !== 'round' || !r || r.ended) return;
    this.setTimer(room.code, Math.max(0, r.endsAt - Date.now()), () => this.endRound(room.code, r.index));
    for (const t of Object.values(r.teams)) for (const pid of t.members) this.scheduleClueShare(room.code, pid);
  }

  clearTimers(code: string) {
    clearTimeout(this.timers.get(code));
    this.timers.delete(code);
    for (const [k, t] of this.shareTimers) if (k.startsWith(`${code}:`)) (clearTimeout(t), this.shareTimers.delete(k));
  }

  async endRound(code: string, index: number) {
    const room = await this.game.store.get(code);
    const r = room?.round;
    if (!room || !r || r.index !== index || r.ended || room.phase !== 'round') return;
    r.ended = true;
    this.clearTimers(code);
    const mod = getModule(r.type);
    const rev = mod.reveal(r.puzzle as BasePuzzle);
    const payload: RoundEndPayload = {
      index: r.index,
      total: room.settings.rounds,
      type: r.type,
      title: r.title,
      answer: rev.answer,
      explanation: rev.explanation,
      reveal: rev.reveal,
      results: Object.values(r.teams)
        .map((t) => ({
          teamId: t.teamId,
          solved: t.solved,
          solveMs: t.solveMs,
          rank: t.rank,
          points: t.points,
          hintsUsed: t.hintsUsed,
          wrong: t.wrong,
        }))
        .sort((a, b) => (a.rank ?? 99) - (b.rank ?? 99)),
      teams: room.teams,
      isLast: r.index + 1 >= room.settings.rounds,
    };
    room.lastResult = payload;
    room.history.push(payload);
    room.phase = 'round_result';
    await this.game.store.save(room);
    this.io.to(ch.room(code)).emit('round_end', payload);
  }

  async nextRound(socket: GameSocket, at?: NextRoundFrom) {
    const { room, player } = await this.game.ctx(socket);
    this.game.requireHost(room, player);
    // A double tap, or "End round" just as the clock ran out: the game has already moved on.
    if (at && (room.phase !== at.from || room.round?.index !== at.index)) return;
    if (room.phase === 'round') {
      // host may cut a round short
      await this.endRound(room.code, room.round!.index);
      return;
    }
    if (room.phase !== 'round_result' || !room.round) throw new GameError('Nothing to advance');
    const nextIndex = room.round.index + 1;
    if (nextIndex >= room.settings.rounds) this.gameOver(room);
    else this.startRound(room, nextIndex);
    await this.game.store.save(room);
  }

  private gameOver(room: Room) {
    const standings: FinalStanding[] = [...room.teams]
      .sort((a, b) => b.score - a.score)
      .map((t) => ({
        teamId: t.id,
        name: t.name,
        color: t.color,
        score: t.score,
        members: room.order.filter((id) => room.players[id].teamId === t.id).map((id) => room.players[id].name),
      }));
    const final: GameOverPayload = { standings, stats: this.stats(room), rounds: room.history.length };
    room.final = final;
    room.phase = 'game_over';
    room.round = null;
    this.io.to(ch.room(room.code)).emit('game_over', final);
  }

  private stats(room: Room): GameStat[] {
    const out: GameStat[] = [];
    const teamName = (id: string) => room.teams.find((t) => t.id === id)?.name ?? '?';
    let fastest: { ms: number; team: string; round: number } | null = null;
    const hintsBy = new Map<string, number>();
    const wrongBy = new Map<string, number>();
    for (const h of room.history)
      for (const r of h.results) {
        if (r.solveMs != null && (!fastest || r.solveMs < fastest.ms)) fastest = { ms: r.solveMs, team: r.teamId, round: h.index + 1 };
        hintsBy.set(r.teamId, (hintsBy.get(r.teamId) ?? 0) + r.hintsUsed);
        wrongBy.set(r.teamId, (wrongBy.get(r.teamId) ?? 0) + r.wrong);
      }
    if (fastest)
      out.push({ icon: '⚡', label: 'Fastest crack', value: `${(fastest.ms / 1000).toFixed(1)}s`, detail: `${teamName(fastest.team)} · round ${fastest.round}` });
    const top = (m: Map<string, number>) => [...m.entries()].sort((a, b) => b[1] - a[1])[0];
    const h = top(hintsBy);
    if (h && h[1] > 0) out.push({ icon: '💡', label: 'Most hints bought', value: String(h[1]), detail: teamName(h[0]) });
    const w = top(wrongBy);
    if (w && w[1] > 0) out.push({ icon: '🚨', label: 'Most alarms tripped', value: String(w[1]), detail: `${teamName(w[0])} (wrong guesses)` });
    const players = room.order.map((id) => room.players[id]);
    const closer = [...players].sort((a, b) => b.stats.correct - a.stats.correct)[0];
    if (closer?.stats.correct) out.push({ icon: '🔓', label: 'Safecracker', value: closer.name, detail: `${closer.stats.correct} winning code${closer.stats.correct > 1 ? 's' : ''} entered` });
    const talker = [...players].sort((a, b) => b.stats.chats - a.stats.chats)[0];
    if (talker?.stats.chats) out.push({ icon: '📡', label: 'Chief comms', value: talker.name, detail: `${talker.stats.chats} messages` });
    return out;
  }

  async playAgain(socket: GameSocket) {
    const { room, player } = await this.game.ctx(socket);
    this.game.requireHost(room, player);
    if (room.phase === 'lobby') return;
    this.clearTimers(room.code);
    room.phase = 'lobby';
    room.round = null;
    room.lastResult = null;
    room.final = null;
    room.history = [];
    if (room.settings.teamMode === 'auto') {
      room.teams = [];
      for (const id of room.order) room.players[id].teamId = null;
    } else for (const t of room.teams) t.score = 0;
    this.game.resyncTeamChannels(room);
    await this.game.store.save(room);
    this.io.to(ch.room(room.code)).emit('room_reset', this.game.snapshot(room));
  }

  /* ---------------- in-round actions ---------------- */

  private async inRound(socket: GameSocket) {
    const { room, player } = await this.game.ctx(socket);
    const team = this.teamOf(room, player.id);
    if (room.phase !== 'round' || !room.round || !team) throw new GameError('No round in progress');
    return { room, player, team, round: room.round };
  }

  private systemMsg(room: Room, team: TeamRoundState, text: string) {
    const msg: ChatMessage = { id: secureId(6), from: 'system', name: 'SYSTEM', text, ts: Date.now() };
    team.chat.push(msg);
    if (team.chat.length > LIMITS.CHAT_HISTORY) team.chat.splice(0, team.chat.length - LIMITS.CHAT_HISTORY);
    this.io.to(ch.team(room.code, team.teamId)).emit('team_chat', msg);
  }

  async chat(socket: GameSocket, text: string) {
    const { room, player, team } = await this.inRound(socket);
    const msg: ChatMessage = { id: secureId(6), from: player.id, name: player.name, text, ts: Date.now() };
    team.chat.push(msg);
    if (team.chat.length > LIMITS.CHAT_HISTORY) team.chat.splice(0, team.chat.length - LIMITS.CHAT_HISTORY);
    player.stats.chats++;
    await this.game.store.save(room);
    // Team room only: other teams never see this.
    this.io.to(ch.team(room.code, team.teamId)).emit('team_chat', msg);
  }

  async typing(socket: GameSocket) {
    const { room, player, team } = await this.inRound(socket);
    socket.to(ch.team(room.code, team.teamId)).emit('team_typing', { playerId: player.id });
  }

  async submit(socket: GameSocket, answer: string): Promise<{ correct: boolean }> {
    const { room, player, team, round } = await this.inRound(socket);
    const now = Date.now();
    if (team.solved) throw new GameError('Already cracked!');
    if (now >= round.endsAt) throw new GameError("Time's up");
    if (team.lockoutUntil > now) throw new GameError(`Locked out for ${Math.ceil((team.lockoutUntil - now) / 1000)}s`);
    const input = team.inputs[player.id];
    if (input?.kind === 'none') throw new GameError(input.reason);

    const mod = getModule(round.type);
    const correct = mod.validate(round.puzzle as BasePuzzle, answer);
    const guess = answer.slice(0, LIMITS.ANSWER_MAX);
    if (correct) {
      team.solved = true;
      team.solveMs = now - round.startedAt;
      team.rank = Object.values(round.teams).filter((t) => t.solved).length;
      team.solvedBy = player.id;
      team.points = this.score(round, team, now);
      const t = room.teams.find((x) => x.id === team.teamId);
      if (t) t.score += team.points;
      player.stats.correct++;
    } else {
      team.wrong++;
      team.lockoutUntil = now + LOCKOUT_MS;
      team.guesses.push(guess);
      if (team.guesses.length > 8) team.guesses.shift();
      player.stats.wrong++;
    }
    await this.game.store.save(room);
    this.io.to(ch.team(room.code, team.teamId)).emit('answer_result', {
      teamId: team.teamId,
      correct,
      byId: player.id,
      byName: player.name,
      guess: correct ? '' : guess,
      lockoutUntil: team.lockoutUntil,
      serverNow: now,
      points: correct ? team.points : undefined,
    });
    this.io.to(ch.room(room.code)).emit('team_progress', this.progress(team));
    if (correct) this.endIfAllDone(room);
    return { correct };
  }

  /** End early once somebody has solved it and no team is left that still could. */
  endIfAllDone(room: Room) {
    const round = room.round;
    if (room.phase !== 'round' || !round || round.ended) return;
    const teams = Object.values(round.teams);
    if (!teams.some((t) => t.solved) || !teams.every((t) => t.solved || this.isGone(room, t))) return;
    this.setTimer(room.code, ALL_SOLVED_GRACE_MS, () => this.endRound(room.code, round.index));
  }

  /** Every member left, or has been offline past the clue-share grace period (its timer has fired). */
  private isGone(room: Room, team: TeamRoundState) {
    return team.members.every((id) => !room.players[id]?.connected && !this.shareTimers.has(`${room.code}:${id}`));
  }

  /** Faster = more. Placement bonus only matters when teams race each other. */
  private score(round: RoundState, team: TeamRoundState, now: number) {
    const total = round.endsAt - round.startedAt;
    const left = Math.max(0, round.endsAt - now);
    const timeBonus = Math.round(SCORE.TIME_BONUS_MAX * (left / total));
    const multiTeam = Object.keys(round.teams).length > 1;
    const placement = multiTeam ? (SCORE.PLACEMENT[(team.rank ?? 99) - 1] ?? 0) : 0;
    const raw = SCORE.BASE + timeBonus + placement - team.hintsUsed * HINT_COST;
    return Math.max(SCORE.MIN_SOLVE, raw);
  }

  async hint(socket: GameSocket) {
    const { room, player, team, round } = await this.inRound(socket);
    if (team.solved) throw new GameError('Already cracked!');
    const hints = getModule(round.type).hints(round.puzzle as BasePuzzle);
    if (team.hintsUsed >= hints.length) throw new GameError('No hints left');
    const text = hints[team.hintsUsed];
    team.hintsUsed++;
    player.stats.hints++;
    await this.game.store.save(room);
    this.io.to(ch.team(room.code, team.teamId)).emit('hint', {
      text,
      hintsUsed: team.hintsUsed,
      hintsAvailable: hints.length - team.hintsUsed,
      byName: player.name,
    });
    this.io.to(ch.room(room.code)).emit('team_progress', this.progress(team));
  }

  /* ---------------- membership changes mid-round ---------------- */

  /** Late joiner: slot into a team and receive a copy of a teammate's clue so nobody idles. */
  addLateJoiner(room: Room, playerId: string) {
    const r = room.round;
    if (!r) return;
    const player = room.players[playerId];
    let team = player.teamId ? r.teams[player.teamId] : undefined;
    if (!team) {
      team = Object.values(r.teams).sort((a, b) => a.members.length - b.members.length)[0];
      if (!team) return;
      player.teamId = team.teamId;
      this.game.resyncTeamChannels(room);
    }
    const donor = team.members[Math.floor(Math.random() * team.members.length)];
    team.members.push(playerId);
    team.clues[playerId] = donor ? structuredClone(team.clues[donor] ?? []) : [];
    team.inputs[playerId] = donor ? team.inputs[donor] : { kind: 'none', reason: 'Waiting for next round' };
    this.game.broadcastTeams(room);
    this.systemMsg(room, team, `${player.name} joined the crew mid-heist.`);
  }

  scheduleClueShare(code: string, playerId: string) {
    const key = `${code}:${playerId}`;
    clearTimeout(this.shareTimers.get(key));
    this.shareTimers.set(
      key,
      setTimeout(async () => {
        this.shareTimers.delete(key);
        const room = await this.game.store.get(code);
        if (!room || room.phase !== 'round' || room.players[playerId]?.connected) return;
        this.sharePlayerClues(room, playerId, 'they dropped out');
        this.endIfAllDone(room);
        await this.game.store.save(room);
      }, CLUE_SHARE_MS),
    );
  }

  /** Copy a departed player's clues to the connected teammate holding the fewest. */
  sharePlayerClues(room: Room, playerId: string, why: string) {
    const team = this.teamOf(room, playerId);
    const mine = team?.clues[playerId];
    if (!team || !mine?.length) return;
    const candidates = team.members.filter((id) => id !== playerId && room.players[id]?.connected);
    if (!candidates.length) return;
    // Only pieces nobody else (connected) already holds actually need rescuing.
    const held = new Set(candidates.flatMap((id) => team.clues[id].map((c) => c.id)));
    const missing = mine.filter((c) => !held.has(c.id));
    if (!missing.length) return;
    const to = candidates.sort((a, b) => team.clues[a].length - team.clues[b].length)[0];
    team.clues[to] = [...team.clues[to], ...missing];
    if (team.inputs[to]?.kind === 'none' && team.inputs[playerId]?.kind !== 'none') team.inputs[to] = team.inputs[playerId];
    const name = room.players[playerId]?.name ?? 'A teammate';
    this.game.emitToPlayer(to)?.emit('clue_update', { clues: team.clues[to], input: team.inputs[to], note: `You now hold ${name}'s clue (${why}).` });
    this.systemMsg(room, team, `${name}'s clue was passed to ${room.players[to].name} (${why}).`);
  }
}
