import { useEffect, useMemo } from 'react';
import { m } from 'motion/react';
import type { FinalStanding } from '@shared';
import { Button, Screen } from '../components/ui';
import { CountUp, Scoreboard } from '../components/Scoreboard';
import { Podium } from '../components/Podium';
import { selectIsHost, useGame } from '../state/game';
import { leaveRoom, playAgain } from '../net/client';
import { isReduced } from '../state/fx';

export default function Final() {
  const final = useGame((s) => s.final);
  const isHost = useGame(selectIsHost);
  const myTeam = useGame((s) => (s.me ? s.players[s.me]?.teamId : null));
  const teams = useMemo(
    () => (final?.standings ?? []).map((s) => ({ id: s.teamId, name: s.name, color: s.color, score: s.score })),
    [final],
  );

  const iWon = !!final && final.standings[0]?.teamId === myTeam;
  useEffect(() => {
    if (!final || isReduced()) return;
    const t = setTimeout(() => void import('../fx/celebrate').then((m) => m.confetti(iWon ? 1 : 0.4)), 1300);
    return () => clearTimeout(t);
  }, [final, iWon]);

  if (!final) return null;
  const multi = final.standings.length > 1;

  return (
    <Screen className="gap-5">
      <header className="pt-2 text-center">
        <p className="label">Heist complete · {final.rounds} rounds</p>
        <h1 className="mt-1 font-display text-3xl">{multi ? (iWon ? 'You won the heist!' : 'The loot is counted') : 'Final haul'}</h1>
      </header>

      {multi ? <Podium standings={final.standings} /> : <SoloScore s={final.standings[0]} />}

      {multi && (
        <section className="flex flex-col gap-2">
          <h2 className="label">Full standings</h2>
          <Scoreboard teams={teams} highlight={myTeam ?? undefined} />
        </section>
      )}

      {final.stats.length > 0 && (
        <section className="grid grid-cols-2 gap-2">
          {final.stats.map((s, i) => (
            <m.div
              key={s.label}
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 1.4 + i * 0.12 }}
              className="panel flex flex-col gap-0.5 p-3"
            >
              <span className="text-xl">{s.icon}</span>
              <span className="label !tracking-[0.12em]">{s.label}</span>
              <span className="truncate font-display text-lg text-cyan">{s.value}</span>
              <span className="truncate font-mono text-[0.68rem] text-dim">{s.detail}</span>
            </m.div>
          ))}
        </section>
      )}

      <div className="mt-auto grid grid-cols-[auto_1fr] gap-2">
        <Button tone="ghost" size="lg" onClick={leaveRoom}>
          Leave
        </Button>
        {isHost ? (
          <Button tone="cyan" size="lg" onClick={playAgain}>
            Play again ↻
          </Button>
        ) : (
          <p className="panel grid place-items-center px-3 text-center font-mono text-xs text-dim">Host can start a new heist</p>
        )}
      </div>
    </Screen>
  );
}

function SoloScore({ s }: { s: FinalStanding }) {
  return (
    <m.section initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }} className="panel flex flex-col items-center gap-2 p-6">
      <span className="text-4xl">💰</span>
      <CountUp to={s.score} ms={1800} delay={300} className="font-display text-5xl text-gold" />
      <span className="font-mono text-xs text-dim">points · {s.members.join(', ')}</span>
    </m.section>
  );
}
