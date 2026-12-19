import { useMemo } from 'react';
import { m } from 'motion/react';
import { PUZZLE_META } from '@shared';
import { Button, Screen } from '../components/ui';
import { AnswerReveal } from '../components/AnswerReveal';
import { CountUp, Scoreboard } from '../components/Scoreboard';
import { selectIsHost, useGame } from '../state/game';
import { nextRound } from '../net/client';
import { COPY } from '../lib/copy';

const secs = (ms: number | null) => (ms == null ? '—' : `${(ms / 1000).toFixed(1)}s`);

export default function RoundResult() {
  const r = useGame((s) => s.result);
  const teams = useGame((s) => s.teams);
  const myTeam = useGame((s) => (s.me ? s.players[s.me]?.teamId : null));
  const isHost = useGame(selectIsHost);
  const deltas = useMemo(() => Object.fromEntries((r?.results ?? []).map((x) => [x.teamId, x.points])), [r]);
  if (!r) return null;

  const multi = teams.length > 1;
  const winner = r.results.find((x) => x.rank === 1);
  const winTeam = teams.find((t) => t.id === winner?.teamId);
  const mine = r.results.find((x) => x.teamId === myTeam);
  const meta = PUZZLE_META[r.type];

  return (
    <Screen className="gap-4">
      <p className="label text-center">
        Round {r.index + 1}/{r.total} complete · {meta.icon} {meta.name}
      </p>

      <m.header initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} className="text-center">
        {winTeam ? (
          multi ? (
            <h1 className="font-display text-2xl leading-tight">
              <span style={{ color: winTeam.color }}>{winTeam.name}</span>
              <br />
              cracked it first
            </h1>
          ) : (
            <h1 className="font-display text-3xl text-gold">Cracked in {secs(winner!.solveMs)}</h1>
          )
        ) : (
          <h1 className="font-display text-3xl text-danger">{COPY[r.type].failed}</h1>
        )}
      </m.header>

      <section className="panel flex flex-col items-center gap-3 p-5">
        <span className="label">The answer</span>
        <AnswerReveal result={r} />
        <p className="text-center font-mono text-[0.72rem] leading-relaxed text-dim">{r.explanation}</p>
      </section>

      {mine && (
        <m.div
          initial={{ opacity: 0, scale: 0.9 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ delay: 0.5 }}
          className="flex items-center justify-between rounded-2xl border border-gold/30 bg-gold/5 px-4 py-3"
        >
          <div className="font-mono text-xs text-dim">
            {mine.solved ? `Your crew · ${secs(mine.solveMs)}` : 'Your crew · not cracked'}
            <br />
            {mine.hintsUsed} hint{mine.hintsUsed === 1 ? '' : 's'} · {mine.wrong} wrong
          </div>
          <span className="font-display text-2xl text-gold">
            +<CountUp to={mine.points} delay={500} />
          </span>
        </m.div>
      )}

      <section className="flex flex-col gap-2">
        <h2 className="label">{multi ? 'Leaderboard' : 'Score'}</h2>
        <Scoreboard teams={teams} deltas={deltas} highlight={myTeam ?? undefined} />
      </section>

      <div className="sticky bottom-[max(env(safe-area-inset-bottom),1rem)] mt-auto">
        {isHost ? (
          <Button tone="gold" size="lg" className="w-full" onClick={() => nextRound('round_result', r.index)}>
            {r.isLast ? 'Final results 🏆' : 'Next round →'}
          </Button>
        ) : (
          <p className="panel px-4 py-3 text-center font-mono text-sm text-dim">
            <span className="animate-blink text-gold">▍</span> Waiting for the host…
          </p>
        )}
      </div>
    </Screen>
  );
}
