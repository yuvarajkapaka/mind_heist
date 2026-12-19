import { memo, useEffect, useRef, useState } from 'react';
import { AnimatePresence, m } from 'motion/react';
import { lockoutMs, PUZZLE_META, WRONG_COST } from '@shared';
import { Button, Screen } from '../components/ui';
import { ClueCard } from '../components/ClueCard';
import { AnswerInput } from '../components/answers';
import { Chat } from '../components/Chat';
import { TimerRing, fmtClock, timeColor, useNow } from '../components/TimerRing';
import { selectIsHost, toLocal, useGame } from '../state/game';
import { useFx } from '../state/fx';
import { nextRound, requestHint, submitAnswer } from '../net/client';
import { buzz } from '../fx/feedback';
import { COPY } from '../lib/copy';
import { celebrate, alarm } from '../fx/effects';

export default function Round() {
  const round = useGame((s) => s.round);
  const team = useGame((s) => s.teams.find((t) => t.id === s.round?.teamId));
  const accent = team?.color ?? '#00f0ff';
  const shakeRef = useRef<HTMLDivElement>(null);

  // Background mood follows this round's clock.
  const start = round ? toLocal(round.startedAt) : 0;
  const end = round ? toLocal(round.endsAt) : 0;
  useEffect(() => {
    if (round) useFx.getState().setMood('round', start, end);
  }, [round?.index, start, end]); // eslint-disable-line react-hooks/exhaustive-deps

  // Answer feedback
  const lastAnswer = useGame((s) => s.lastAnswer);
  useEffect(() => {
    if (!lastAnswer) return;
    if (lastAnswer.correct) {
      buzz([30, 40, 80]);
      celebrate(shakeRef.current);
    } else {
      buzz([90, 50, 90]);
      alarm(shakeRef.current);
    }
  }, [lastAnswer]);

  if (!round) {
    return (
      <Screen className="items-center justify-center text-center">
        <p className="font-mono text-sm text-dim">You're watching this round — you'll be dealt in next round.</p>
      </Screen>
    );
  }

  return (
    <Screen className="gap-3">
      <RoundHeader accent={accent} teamName={team?.name} />
      <p className="text-sm leading-snug text-dim">{round.brief}</p>
      <div ref={shakeRef} className="flex min-h-0 flex-1 flex-col gap-3">
        <section aria-label="Your clues" className="flex flex-col gap-2.5">
          {round.clues.map((c, i) => (
            <ClueCard key={`${round.index}-${c.id}`} card={c} index={i} accent={accent} />
          ))}
          <Hints />
        </section>
        <TeamStrip />
        <ActionPanel accent={accent} />
      </div>
    </Screen>
  );
}

const RoundHeader = memo(function RoundHeader({ accent, teamName }: { accent: string; teamName?: string }) {
  const round = useGame((s) => s.round)!;
  const multi = useGame((s) => s.teams.length > 1);
  const meta = PUZZLE_META[round.type];
  return (
    <header className="flex items-center gap-3">
      <div className="min-w-0 flex-1">
        <p className="label truncate">
          Round {round.index + 1}/{round.total} · {meta.icon} {meta.name}
        </p>
        <h1 className="line-clamp-2 font-display text-lg leading-tight">{round.title}</h1>
        {multi && teamName && (
          <p className="truncate font-mono text-xs" style={{ color: accent }}>
            ● {teamName}
          </p>
        )}
      </div>
      <RoundTimer />
    </header>
  );
});

function RoundTimer() {
  const round = useGame((s) => s.round)!;
  const now = useNow(250);
  const start = toLocal(round.startedAt);
  const end = toLocal(round.endsAt);
  const left = end - now;
  const color = timeColor(left, end - start);
  return (
    <TimerRing start={start} end={end} size={64} stroke={5} color={color} pulse={left <= 10_000 && left > 0}>
      <span className="font-mono text-sm font-bold" style={{ color }} aria-label={`${Math.ceil(left / 1000)} seconds left`}>
        {fmtClock(left)}
      </span>
    </TimerRing>
  );
}

function Hints() {
  const hints = useGame((s) => s.hints);
  if (!hints.length) return null;
  return (
    <ul className="flex flex-col gap-1.5">
      {hints.map((h, i) => (
        <m.li key={i} initial={{ opacity: 0, x: -10 }} animate={{ opacity: 1, x: 0 }} className="rounded-xl border border-gold/30 bg-gold/5 px-3 py-2 font-mono text-sm text-gold">
          💡 {h}
        </m.li>
      ))}
    </ul>
  );
}

/** Other teams' progress (only when teams race each other). */
const TeamStrip = memo(function TeamStrip() {
  const teams = useGame((s) => s.teams);
  const progress = useGame((s) => s.progress);
  const myTeam = useGame((s) => s.round?.teamId);
  if (teams.length < 2) return null;
  return (
    <div className="flex gap-1.5 overflow-x-auto pb-1" aria-label="Team progress">
      {teams.map((t) => {
        const p = progress[t.id];
        return (
          <div
            key={t.id}
            className={`flex shrink-0 items-center gap-1.5 rounded-full border px-2.5 py-1 font-mono text-[0.68rem] ${t.id === myTeam ? 'bg-white/5' : ''}`}
            style={{ borderColor: `${t.color}55`, color: t.color }}
          >
            <span>{p?.solved ? `✓ #${p.rank}` : '●'}</span>
            <span className="max-w-[6rem] truncate">{t.name}</span>
            {!!p?.wrong && !p.solved && <span className="text-danger">✕{p.wrong}</span>}
          </div>
        );
      })}
    </div>
  );
});

function ActionPanel({ accent }: { accent: string }) {
  const [tab, setTab] = useState<'crack' | 'chat'>('crack');
  const chatLen = useGame((s) => s.chat.length);
  const seen = useRef(chatLen);
  if (tab === 'chat') seen.current = chatLen;
  const unread = chatLen - seen.current;

  return (
    <section className="panel mt-auto flex min-h-0 flex-col gap-3 p-3">
      <div className="relative grid grid-cols-2 rounded-xl bg-ink/60 p-1" role="tablist">
        <m.span
          aria-hidden
          className="absolute inset-y-1 left-1 w-[calc(50%-0.25rem)] rounded-lg bg-white/10"
          animate={{ x: tab === 'crack' ? '0%' : '100%' }}
          transition={{ type: 'spring', stiffness: 500, damping: 38 }}
        />
        {(['crack', 'chat'] as const).map((t) => (
          <button
            key={t}
            role="tab"
            aria-selected={tab === t}
            onClick={() => setTab(t)}
            className={`relative z-10 flex h-10 items-center justify-center gap-2 font-display text-xs uppercase tracking-widest ${tab === t ? 'text-fg' : 'text-dim'}`}
          >
            {t === 'crack' ? '🔓 Crack it' : '💬 Team chat'}
            {t === 'chat' && unread > 0 && (
              <m.span key={unread} initial={{ scale: 0.4 }} animate={{ scale: 1 }} className="grid h-5 min-w-5 place-items-center rounded-full bg-magenta px-1 font-mono text-[0.65rem] text-white">
                {unread}
              </m.span>
            )}
          </button>
        ))}
      </div>
      {tab === 'crack' ? <CrackPanel accent={accent} /> : <Chat accent={accent} />}
    </section>
  );
}

function CrackPanel({ accent }: { accent: string }) {
  const input = useGame((s) => s.round!.input);
  const solved = useGame((s) => s.solved);
  const lockoutUntil = useGame((s) => s.lockoutUntil);
  const guesses = useGame((s) => s.guesses);
  const isHost = useGame(selectIsHost);
  const now = useNow(lockoutUntil > Date.now() ? 250 : 5000);
  const locked = lockoutUntil > now;

  if (solved) return <Solved accent={accent} />;

  return (
    <div className="flex flex-col gap-3">
      {/* The lockout covers only the input; min-h keeps room for its ring over short inputs. */}
      <div className={`relative ${locked ? 'min-h-32' : ''}`}>
        <div className={locked ? 'pointer-events-none opacity-25 transition-opacity' : 'transition-opacity'}>
          <AnswerInput spec={input} disabled={locked} onSubmit={async (a) => (await submitAnswer(a)).ok && !!useGame.getState().solved} />
        </div>
        <AnimatePresence>{locked && <Lockout until={lockoutUntil} now={now} total={lockoutMs(guesses.length)} />}</AnimatePresence>
      </div>
      {guesses.length === 0 && input.kind !== 'none' && (
        <p className="text-center font-mono text-[0.7rem] text-dim">Wrong answers cost {WRONG_COST} pts and lock your crew out</p>
      )}
      {guesses.length > 0 && (
        <p className="font-mono text-[0.7rem] text-dim">
          Tried: {guesses.map((g, i) => (
            <span key={i} className="mr-2 text-danger/80 line-through">
              {g}
            </span>
          ))}
        </p>
      )}
      <div className="flex items-center justify-between gap-2">
        <HintButton />
        {isHost && <EndRoundButton />}
      </div>
    </div>
  );
}

function Lockout({ until, now, total }: { until: number; now: number; total: number }) {
  return (
    <m.div
      initial={{ opacity: 0, scale: 0.9 }}
      animate={{ opacity: 1, scale: 1 }}
      exit={{ opacity: 0, scale: 1.05 }}
      className="absolute inset-0 grid place-items-center"
      role="alert"
    >
      <div className="flex flex-col items-center gap-2">
        <TimerRing start={until - total} end={until} size={96} stroke={6} color="#ff3b5c" track="rgba(255,59,92,.15)">
          <span className="font-mono text-3xl font-bold text-danger">{Math.ceil((until - now) / 1000)}</span>
        </TimerRing>
        <p className="font-display text-xs uppercase tracking-widest text-danger">Alarm tripped · −{WRONG_COST} pts</p>
      </div>
    </m.div>
  );
}

function Solved({ accent }: { accent: string }) {
  const type = useGame((s) => s.round?.type ?? 'vault');
  const last = useGame((s) => s.lastAnswer);
  const multi = useGame((s) => s.teams.length > 1);
  return (
    <m.div initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }} className="flex flex-col items-center gap-1 py-6 text-center">
      <span className="text-4xl">🔓</span>
      <p className="font-display text-2xl text-gold">{COPY[type].solved}</p>
      {last?.correct && (
        <p className="font-mono text-sm text-dim">
          by <span style={{ color: accent }}>{last.byName}</span> · <span className="text-gold">+{last.points} pts</span>
        </p>
      )}
      <p className="mt-2 font-mono text-xs text-dim">{multi ? 'Waiting for the other crews…' : 'Hang tight for the results…'}</p>
    </m.div>
  );
}

/** First tap arms a button, a second one within 3 s confirms. */
function useArmed() {
  const [armed, setArmed] = useState(false);
  useEffect(() => {
    if (!armed) return;
    const t = setTimeout(() => setArmed(false), 3000);
    return () => clearTimeout(t);
  }, [armed]);
  return [armed, setArmed] as const;
}

function EndRoundButton() {
  const index = useGame((s) => s.round!.index);
  const [armed, setArmed] = useArmed();
  return (
    <Button
      tone={armed ? 'danger' : 'ghost'}
      size="sm"
      onClick={() => {
        if (armed) nextRound('round', index);
        setArmed(!armed);
      }}
    >
      {armed ? 'End for everyone?' : 'End round ⏭'}
    </Button>
  );
}

function HintButton() {
  const left = useGame((s) => s.round!.hintsAvailable);
  const cost = useGame((s) => s.round!.hintCost);
  const [armed, setArmed] = useArmed();
  if (left <= 0) return <span className="font-mono text-xs text-dim">No hints left</span>;
  return (
    <Button
      tone={armed ? 'gold' : 'ghost'}
      size="sm"
      onClick={async () => {
        if (!armed) return setArmed(true);
        setArmed(false);
        await requestHint();
      }}
    >
      {armed ? `Buy for −${cost} pts?` : `💡 Hint (${left})`}
    </Button>
  );
}

