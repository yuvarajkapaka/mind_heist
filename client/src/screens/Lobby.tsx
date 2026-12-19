import { lazy, memo, Suspense, useRef, useState } from 'react';
import { AnimatePresence, m } from 'motion/react';
import { LIMITS, PUZZLE_META } from '@shared';
import { Avatar, Button, Logo, Screen } from '../components/ui';
import { RoomCode } from '../components/RoomCode';
import { selectIsHost, toast, useGame } from '../state/game';
import { leaveRoom, startGame } from '../net/client';

const HostSetup = lazy(() => import('../components/HostSetup'));

export default function Lobby() {
  // Keep the last code: this screen keeps rendering during its exit animation after a reset.
  const liveCode = useGame((s) => s.code);
  const kept = useRef(liveCode ?? '');
  if (liveCode) kept.current = liveCode;
  const code = kept.current;
  const isHost = useGame(selectIsHost);
  const count = useGame((s) => s.order.length);
  const settings = useGame((s) => s.settings);
  const [setupOpen, setSetupOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  const share = async () => {
    const url = `${location.origin}/?room=${code}`;
    try {
      if (navigator.share) await navigator.share({ title: 'MIND HEIST', text: `Join my heist — room ${code}`, url });
      else {
        await navigator.clipboard.writeText(url);
        toast('Invite link copied', 'good');
      }
    } catch {
      /* dismissed */
    }
  };

  const start = async () => {
    setBusy(true);
    await startGame();
    setBusy(false);
  };

  return (
    <Screen className="gap-5">
      <div className="flex items-center justify-between">
        <Logo small />
        <Button tone="ghost" size="sm" onClick={leaveRoom} aria-label="Leave room">
          Leave
        </Button>
      </div>

      <section className="panel flex flex-col items-center gap-3 p-5">
        <span className="label">Room code</span>
        <RoomCode code={code} />
        <div className="flex gap-2">
          <Button tone="ghost" size="sm" onClick={share}>
            Invite
          </Button>
          <Button tone="ghost" size="sm" onClick={() => window.open(`/screen/${code}`, '_blank', 'noopener')}>
            Big screen ↗
          </Button>
        </div>
      </section>

      <section className="flex min-h-0 flex-1 flex-col gap-3">
        <div className="flex items-baseline justify-between">
          <h2 className="font-display text-sm uppercase tracking-widest">The crew</h2>
          <span className="font-mono text-xs text-dim">
            {count}/{LIMITS.MAX_PLAYERS}
          </span>
        </div>
        <PlayerGrid />
        <WaitingLine count={count} />
      </section>

      {settings && (
        <p className="text-center font-mono text-[0.7rem] text-dim">
          {settings.rounds} rounds · {Math.round(settings.timerSec / 60 * 10) / 10} min ·{' '}
          {settings.teamMode === 'auto' ? 'auto teams' : `${settings.teamCount} teams`} · {settings.puzzleTypes.map((t) => PUZZLE_META[t].icon).join(' ')}
        </p>
      )}

      {isHost ? (
        <div className="sticky bottom-[max(env(safe-area-inset-bottom),1rem)] grid grid-cols-[auto_1fr] gap-2">
          <Button tone="ghost" size="lg" onClick={() => setSetupOpen(true)} aria-label="Heist setup">
            ⚙ Setup
          </Button>
          <Button tone="gold" size="lg" onClick={start} busy={busy}>
            Start heist
          </Button>
        </div>
      ) : (
        <p className="panel px-4 py-3 text-center font-mono text-sm text-dim">
          <span className="animate-blink text-gold">▍</span> Waiting for the host to start the heist
        </p>
      )}

      <AnimatePresence>
        {setupOpen && (
          <Suspense fallback={null}>
            <HostSetup onClose={() => setSetupOpen(false)} />
          </Suspense>
        )}
      </AnimatePresence>
    </Screen>
  );
}

function WaitingLine({ count }: { count: number }) {
  const msg = count < 3 ? `Need ${3 - count} more for a proper heist (you can test solo)` : count <= 5 ? 'Small crew: one team vs the clock' : 'Big crew: teams will race each other';
  return <p className="font-mono text-xs text-dim">{msg}</p>;
}

const PlayerGrid = memo(function PlayerGrid() {
  const order = useGame((s) => s.order);
  return (
    <ul className="grid grid-cols-3 gap-2 sm:grid-cols-4">
      <AnimatePresence initial={false}>
        {order.map((id) => (
          <PlayerChip key={id} id={id} />
        ))}
      </AnimatePresence>
    </ul>
  );
});

const PlayerChip = memo(function PlayerChip({ id }: { id: string }) {
  const p = useGame((s) => s.players[id]);
  const isHost = useGame((s) => s.hostId === id);
  const isMe = useGame((s) => s.me === id);
  const team = useGame((s) => (p?.teamId ? s.teams.find((t) => t.id === p.teamId) : undefined));
  if (!p) return null;
  return (
    <m.li
      layout
      initial={{ opacity: 0, scale: 0.3, y: 12 }}
      animate={{ opacity: p.connected ? 1 : 0.45, scale: 1, y: 0 }}
      exit={{ opacity: 0, scale: 0.5 }}
      transition={{ type: 'spring', stiffness: 520, damping: 22 }}
      className="relative flex flex-col items-center gap-1.5 rounded-2xl border border-line bg-ink/50 px-1 py-3"
      style={team ? { borderColor: `${team.color}66` } : undefined}
    >
      {isHost && <span className="absolute -top-2 right-2 text-sm" title="Host">👑</span>}
      <Avatar avatar={p.avatar} color={team?.color} />
      <span className={`max-w-full truncate px-1 text-xs font-medium ${isMe ? 'text-cyan' : ''}`}>{p.name}</span>
      {isMe && <span className="font-mono text-[0.6rem] uppercase text-cyan/70">you</span>}
      {!p.connected && <span className="font-mono text-[0.6rem] uppercase text-gold">offline</span>}
    </m.li>
  );
});
