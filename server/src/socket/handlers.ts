import type { z } from 'zod';
import type { Ack } from '@shared';
import { GameError, type GameService, type GameSocket } from '../game/GameService';
import { SocketLimiter, type LimitKey } from '../util/rateLimit';
import { firstError, schemas } from '../util/validate';

/**
 * Wires socket events to the game. Every inbound payload is validated with zod and
 * rate-limited per socket; errors go back through the ack (never thrown at the client).
 */
export function registerHandlers(socket: GameSocket, game: GameService) {
  const limiter = new SocketLimiter();

  const fail = (ack: unknown, error: string) => {
    if (typeof ack === 'function') (ack as Ack)({ ok: false, error });
  };

  /** Wrap a handler: rate limit -> validate -> run -> ack. */
  function on<S extends z.ZodTypeAny, R extends object>(
    event: string,
    limit: LimitKey,
    schema: S | null,
    run: (data: z.output<S>) => Promise<R | void>,
  ) {
    socket.on(event as never, (async (...args: unknown[]) => {
      const ack = typeof args[args.length - 1] === 'function' ? (args.pop() as Ack<R>) : undefined;
      if (!limiter.allow(limit)) return fail(ack, 'Slow down!');
      let data: z.output<S> = undefined as z.output<S>;
      if (schema) {
        const parsed = schema.safeParse(args[0]);
        if (!parsed.success) return fail(ack, firstError(parsed.error));
        data = parsed.data;
      }
      try {
        const res = await run(data);
        ack?.({ ok: true, ...(res || {}) } as never);
      } catch (e) {
        if (e instanceof GameError) return fail(ack, e.message);
        console.error(`[${event}]`, e);
        fail(ack, 'Server error');
      }
    }) as never);
  }

  on('create_room', 'join', schemas.create, (d) => game.createRoom(socket, d.name));
  on('join_room', 'join', schemas.join, (d) => game.joinRoom(socket, d.code, d.name));
  on('player_reconnect', 'join', schemas.reconnect, (d) =>
    game.reconnect(socket, d.code, d.playerId, d.token, d.takeover ?? false),
  );
  on('watch_room', 'join', schemas.watch, async (d) => ({ snapshot: await game.watch(socket, d.code) }));
  on('leave_room', 'join', null, () => game.leave(socket));

  on('update_settings', 'host', schemas.settings, (d) => game.updateSettings(socket, d));
  on('assign_team', 'host', schemas.assignTeam, (d) => game.assignTeam(socket, d.playerId, d.teamId));
  on('shuffle_teams', 'host', null, () => game.shuffleTeams(socket));

  const R = game.rounds;
  on('start_game', 'host', null, () => R.startGame(socket));
  on('next_round', 'host', schemas.nextRound, (d) => R.nextRound(socket, d));
  on('play_again', 'host', null, () => R.playAgain(socket));
  on('team_chat', 'team_chat', schemas.chat, (d) => R.chat(socket, d.text));
  on('typing', 'typing', null, () => R.typing(socket));
  on('submit_answer', 'submit_answer', schemas.answer, (d) => R.submit(socket, d.answer));
  on('hint_request', 'hint_request', null, () => R.hint(socket));

  socket.on('disconnect', () => {
    void game.disconnect(socket);
  });

  return on;
}
