import { memo, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, m } from 'motion/react';
import { PUZZLE_META, type TeamInfo, type TeamProgress } from '@shared';
import { Avatar, Logo, Spinner } from '../components/ui';
import { RoomCode } from '../components/RoomCode';
import { TimerRing, fmtClock, timeColor, useNow } from '../components/TimerRing';
import { AnswerReveal } from '../components/AnswerReveal';
import { Scoreboard } from '../components/Scoreboard';
import { Podium } from '../components/Podium';
import { COPY } from '../lib/copy';
import { toLocal, useGame } from '../state/game';
import { useFx } from '../state/fx';
import { screenCode } from '../lib/route';
import { QrCode } from '../components/QrCode';
import { initSound, play, toggleSound, useSound } from '../fx/sound';

/**
 * /screen/:roomCode: a read-only spectator view for a TV or projector.
 * It joins the room channel as a watcher, so it only ever receives public events:
 * no clues, no answers before the round ends.
 */
export default function BigScreen() {
  const code = screenCode ?? '';
  const phase = useGame((s) => s.phase);
  const joined = useGame((s) => s.code === code);

  useEffect(() => {
    document.title = `MIND HEIST · ${code} · Big screen`;
  }, [code]);
  useEffect(initSound, []);

  // Background mood follows the phase (RoundView drives the timer-based mood itself).
  useEffect(() => {
    if (phase === 'lobby') useFx.getState().setMood('calm');
    else if (phase === 'round_result' || phase === 'game_over') useFx.getState().setMood('result');
  }, [phase]);

  if (!joined) {
    return (
      <div className="grid min-h-dvh place-items-center">
        <div className="flex flex-col items-center gap-4">
          <Logo />
          <Spinner />
          <p className="font-mono text-sm text-dim">Tuning in to room {code}…</p>
          <SlowHint />
        </div>
      </div>
    );
  }

  return (
    <div className="relative mx-auto flex min-h-dvh w-full max-w-[110rem] flex-col px-[4vw] py-[3vh]">
      <header className="flex items-center justify-between">
        <Logo small />
        <div className="flex items-center gap-5">
          <SoundButton />
          <span className="font-mono text-[clamp(0.8rem,1.2vw,1.1rem)] tracking-[0.3em] text-dim">
            ROOM <span className="text-cyan">{code}</span>
          </span>
        </div>
      </header>
      <AnimatePresence mode="wait">
        <m.div
          key={phase}
          className="flex flex-1 flex-col"
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -20 }}
          transition={{ duration: 0.35 }}
        >
          {phase === 'lobby' && <LobbyView code={code} />}
          {phase === 'round' && <RoundView />}
          {phase === 'round_result' && <ResultView />}
          {phase === 'game_over' && <FinalView />}
        </m.div>
      </AnimatePresence>
    </div>
  );
}

function SoundButton() {
  const on = useSound((s) => s.on);
  const blocked = useSound((s) => s.blocked);
  const label = !on ? '🔇 Sound off' : blocked ? '🔈 Click for sound' : '🔊 Sound on';
  return (
    <button
      onClick={toggleSound}
      className={`h-11 rounded-xl border px-4 font-mono text-[clamp(0.75rem,1vw,0.95rem)] ${on && blocked ? 'border-gold/50 text-gold' : 'border-line text-dim'}`}
    >
      {label}
    </button>
  );
}

/** After a few seconds without a room, suggest why (re-renders only itself). */
function SlowHint() {
  const [t0] = useState(Date.now);
  const now = useNow(1000);
  if (now - t0 < 5000) return null;
  return <p className="max-w-xs text-center font-mono text-xs text-dim/70">Still nothing? Check the room code, or create a room on a phone first.</p>;
}

/* ---------------- Lobby: giant code + who's in ---------------- */

function LobbyView({ code }: { code: string }) {
  const order = useGame((s) => s.order);
  const players = useGame((s) => s.players);
  const settings = useGame((s) => s.settings);
  return (
    <div className="grid flex-1 items-center gap-[4vw] lg:grid-cols-[1.1fr_1fr]">
      <section className="flex flex-col items-center gap-[3vh] text-center lg:items-start lg:text-left">
        <div className="flex flex-col items-center gap-[2vw] sm:flex-row">
          <QrCode text={`${location.origin}/?room=${code}`} label={`QR code to join room ${code}`} className="w-[clamp(10rem,32vh,24rem)] shrink-0" />
          <div className="flex flex-col gap-[1.5vh]">
            <p className="font-display text-[clamp(1.4rem,2.6vw,2.6rem)] leading-tight">Scan to join</p>
            <p className="label !text-[clamp(0.75rem,1.1vw,1rem)]">or open</p>
            <p className="break-all font-mono text-[clamp(0.9rem,1.3vw,1.4rem)] text-cyan">{location.host}</p>
            <p className="label !text-[clamp(0.75rem,1.1vw,1rem)]">and enter the code</p>
          </div>
        </div>
        <RoomCode code={code} size="xl" />
        {settings && (
          <p className="font-mono text-[clamp(0.8rem,1.3vw,1.2rem)] text-dim">
            {settings.rounds} rounds · {Math.round(settings.timerSec / 60)} min each · {settings.puzzleTypes.map((t) => PUZZLE_META[t].icon).join(' ')}
          </p>
        )}
      </section>
      <section className="panel flex min-h-[40vh] flex-col gap-4 p-[2vw]">
        <h2 className="font-display text-[clamp(1.2rem,2vw,2rem)]">
          Crew <span className="text-cyan">{order.length}</span>
        </h2>
        <ul className="grid grid-cols-[repeat(auto-fill,minmax(9rem,1fr))] gap-3">
          <AnimatePresence>
            {order.map((id) => {
              const p = players[id];
              if (!p) return null;
              return (
                <m.li
                  key={id}
                  layout
                  initial={{ opacity: 0, scale: 0.4 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.4 }}
                  transition={{ type: 'spring', stiffness: 380, damping: 20 }}
                  className="flex items-center gap-3 rounded-2xl border border-line bg-ink/60 p-2"
                >
                  <Avatar avatar={p.avatar} size={48} dim={!p.connected} />
                  <span className="truncate font-display text-[clamp(0.9rem,1.3vw,1.3rem)]">{p.name}</span>
                </m.li>
              );
            })}
          </AnimatePresence>
        </ul>
        {order.length === 0 && <p className="m-auto font-mono text-dim">Waiting for the crew…</p>}
      </section>
    </div>
  );
}

/* ---------------- Round: clock + team progress ---------------- */

function RoundView() {
  const info = useGame((s) => s.publicRound);
  const teams = useGame((s) => s.teams);
  const progress = useGame((s) => s.progress);
  const start = info ? toLocal(info.startedAt) : 0;
  const end = info ? toLocal(info.endsAt) : 0;

  useEffect(() => {
    if (info) useFx.getState().setMood('round', start, end);
  }, [info?.index, start, end]); // eslint-disable-line react-hooks/exhaustive-deps

  // Only when the round really is starting, not when the screen is opened or refreshed mid-round.
  useEffect(() => {
    if (Date.now() - start > 3000) return;
    const t = setTimeout(() => play('start'), 50);
    return () => clearTimeout(t);
  }, [info?.index]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!info) return null;
  const meta = PUZZLE_META[info.type];
  return (
    <div className="flex flex-1 flex-col gap-[4vh] pt-[3vh]">
      <div className="flex items-center justify-between gap-6">
        <div>
          <p className="label !text-[clamp(0.8rem,1.3vw,1.2rem)]">
            Round {info.index + 1}/{info.total} · {meta.icon} {meta.name}
          </p>
          <h1 className="font-display text-[clamp(2rem,5vw,4.5rem)] leading-tight">{info.title}</h1>
          <p className="font-mono text-[clamp(0.9rem,1.4vw,1.3rem)] text-dim">{meta.tagline}</p>
        </div>
        <BigClock start={start} end={end} />
      </div>
      <div className={`grid gap-[1.5vw] ${teams.length > 4 ? 'grid-cols-4' : teams.length > 1 ? 'grid-cols-2' : 'grid-cols-1'}`}>
        {teams.map((t) => (
          <TeamCard key={t.id} team={t} p={progress[t.id]} />
        ))}
      </div>
    </div>
  );
}

function BigClock({ start, end }: { start: number; end: number }) {
  const now = useNow(250);
  const left = Math.max(0, end - now);
  const color = timeColor(left, end - start);
  const secs = Math.ceil(left / 1000);
  useEffect(() => {
    if (secs > 0 && secs <= 10) play(secs <= 3 ? 'tickHigh' : 'tick');
  }, [secs]);
  return (
    <TimerRing start={start} end={end} size={Math.min(260, innerWidth * 0.17)} stroke={12} color={color} pulse={left > 0 && left <= 10_000}>
      <span className="font-mono text-[clamp(1.6rem,3.6vw,3.6rem)] font-bold tabular-nums" style={{ color }}>
        {fmtClock(left)}
      </span>
    </TimerRing>
  );
}

const TeamCard = memo(function TeamCard({ team, p }: { team: TeamInfo; p?: TeamProgress }) {
  const members = useGame((s) => s.order.filter((id) => s.players[id]?.teamId === team.id).length);
  const ref = useRef<HTMLDivElement>(null);
  const prevWrong = useRef(p?.wrong ?? 0);
  const prevSolved = useRef(!!p?.solved);

  // A team's alarm or solve is felt on the big screen too.
  useEffect(() => {
    if (!p) return;
    if (p.wrong > prevWrong.current) {
      useFx.getState().red();
      play('alarm');
      ref.current?.animate(
        [{ transform: 'translateX(0)' }, { transform: 'translateX(-10px)' }, { transform: 'translateX(8px)' }, { transform: 'translateX(-4px)' }, { transform: 'translateX(0)' }],
        { duration: 360 },
      );
    }
    if (p.solved && !prevSolved.current) {
      useFx.getState().gold();
      play('unlock');
      void import('../fx/celebrate').then((m) => m.burstCelebration());
    }
    prevWrong.current = p.wrong;
    prevSolved.current = p.solved;
  }, [p]);

  const solved = !!p?.solved;
  return (
    <div
      ref={ref}
      className="panel relative flex items-center justify-between gap-4 overflow-hidden p-[1.6vw]"
      style={{ borderColor: solved ? '#ffc94a' : `${team.color}66`, boxShadow: solved ? '0 0 40px rgba(255,201,74,.25)' : undefined }}
    >
      <div className="flex flex-col gap-1">
        <span className="font-display text-[clamp(1.1rem,2vw,2rem)]" style={{ color: team.color }}>
          {team.name}
        </span>
        <span className="font-mono text-[clamp(0.75rem,1.1vw,1rem)] text-dim">
          {members} crew · {p?.wrong ?? 0} alarm{p?.wrong === 1 ? '' : 's'} · {p?.hints ?? 0} hint{p?.hints === 1 ? '' : 's'}
        </span>
      </div>
      <AnimatePresence mode="wait">
        {solved ? (
          <m.div
            key="solved"
            initial={{ scale: 2, opacity: 0, rotate: -10 }}
            animate={{ scale: 1, opacity: 1, rotate: -6 }}
            transition={{ type: 'spring', stiffness: 260, damping: 15 }}
            className="text-right"
          >
            <div className="font-display text-[clamp(1.2rem,2.4vw,2.4rem)] text-gold">#{p!.rank} CRACKED</div>
            <div className="font-mono text-[clamp(0.8rem,1.2vw,1.1rem)] text-gold/80">{((p!.solveMs ?? 0) / 1000).toFixed(1)}s</div>
          </m.div>
        ) : (
          <m.div key="working" exit={{ opacity: 0 }} className="flex items-center gap-2 font-mono text-[clamp(0.8rem,1.2vw,1.1rem)] text-dim">
            <span className="inline-flex gap-1">
              {[0, 1, 2].map((i) => (
                <span key={i} className="h-2 w-2 animate-[typing-dot_1.2s_infinite] rounded-full bg-current" style={{ animationDelay: `${i * 0.15}s` }} />
              ))}
            </span>
            cracking
          </m.div>
        )}
      </AnimatePresence>
    </div>
  );
});

/* ---------------- Round result ---------------- */

function ResultView() {
  const r = useGame((s) => s.result);
  const teams = useGame((s) => s.teams);
  const deltas = useMemo(() => Object.fromEntries((r?.results ?? []).map((x) => [x.teamId, x.points])), [r]);
  const failed = !!r && !r.results.some((x) => x.solved);
  useEffect(() => {
    if (!failed) return;
    const t = setTimeout(() => play('fail'), 300);
    return () => clearTimeout(t);
  }, [failed, r?.index]);
  if (!r) return null;
  const winner = r.results.find((x) => x.rank === 1);
  const winTeam = teams.find((t) => t.id === winner?.teamId);
  return (
    <div className="grid flex-1 items-center gap-[4vw] pt-[3vh] lg:grid-cols-2">
      <section className="flex flex-col items-center gap-[3vh] text-center">
        <p className="label !text-[clamp(0.8rem,1.3vw,1.2rem)]">
          Round {r.index + 1}/{r.total} · {r.title}
        </p>
        <h1 className="font-display text-[clamp(2rem,4.5vw,4rem)] leading-tight">
          {winTeam ? (
            <>
              <span style={{ color: winTeam.color }}>{winTeam.name}</span> cracked it
            </>
          ) : (
            <span className="text-danger">{COPY[r.type].failed}</span>
          )}
        </h1>
        <div className="panel flex w-full max-w-xl flex-col items-center gap-4 p-[2vw] [&_.font-display]:text-[clamp(2rem,4vw,3.5rem)]">
          <span className="label">The answer</span>
          <AnswerReveal result={r} />
          <p className="font-mono text-[clamp(0.8rem,1.1vw,1rem)] text-dim">{r.explanation}</p>
        </div>
      </section>
      <section className="flex flex-col gap-3">
        <h2 className="label !text-[clamp(0.8rem,1.3vw,1.2rem)]">Leaderboard</h2>
        <Scoreboard teams={teams} deltas={deltas} big />
      </section>
    </div>
  );
}

/* ---------------- Final ---------------- */

function FinalView() {
  const final = useGame((s) => s.final);
  const teams = useMemo(() => (final?.standings ?? []).map((s) => ({ id: s.teamId, name: s.name, color: s.color, score: s.score })), [final]);
  useEffect(() => {
    if (!final) return;
    const t = setTimeout(() => {
      play('fanfare');
      void import('../fx/celebrate').then((m) => m.confetti(1.3));
    }, 1400);
    return () => clearTimeout(t);
  }, [final]);
  if (!final) return null;
  const multi = final.standings.length > 1;
  return (
    <div className="flex flex-1 flex-col gap-[3vh] pt-[2vh]">
      <h1 className="text-center font-display text-[clamp(2rem,4.5vw,4rem)]">
        {multi ? (
          <>
            <span style={{ color: final.standings[0].color }}>{final.standings[0].name}</span> wins the heist
          </>
        ) : (
          <>
            Final haul <span className="text-gold">{final.standings[0]?.score ?? 0}</span>
          </>
        )}
      </h1>
      <div className={`grid flex-1 gap-[4vw] lg:grid-cols-[1.3fr_1fr] ${multi ? 'items-end' : 'items-center'}`}>
        {multi ? <Podium standings={final.standings} big /> : <Scoreboard teams={teams} big />}
        <section className="grid grid-cols-2 gap-3 self-center">
          {final.stats.map((s, i) => (
            <m.div
              key={s.label}
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 1.6 + i * 0.15 }}
              className="panel flex flex-col gap-1 p-[1.2vw]"
            >
              <span className="text-3xl">{s.icon}</span>
              <span className="label">{s.label}</span>
              <span className="truncate font-display text-[clamp(1rem,1.6vw,1.6rem)] text-cyan">{s.value}</span>
              <span className="truncate font-mono text-xs text-dim">{s.detail}</span>
            </m.div>
          ))}
        </section>
      </div>
    </div>
  );
}
