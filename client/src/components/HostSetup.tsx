import { memo } from 'react';
import { m } from 'motion/react';
import { LIMITS, PUZZLE_META, PUZZLE_TYPES, type PuzzleType } from '@shared';
import { Avatar, Button } from './ui';
import { useGame } from '../state/game';
import { assignTeam, shuffleTeams, updateSettings } from '../net/client';

const TIMERS = [60, 120, 180, 240, 300, 420];

/** Host Setup sheet: teams (auto/manual), rounds, timer, puzzle types. Slides up (transform only). */
export default function HostSetup({ onClose }: { onClose: () => void }) {
  const s = useGame((st) => st.settings)!;
  const count = useGame((st) => st.order.length);
  const autoTeams = count <= 5 ? 1 : Math.min(LIMITS.MAX_TEAMS, Math.ceil(count / 5));

  const toggleType = (t: PuzzleType) => {
    const has = s.puzzleTypes.includes(t);
    if (has && s.puzzleTypes.length === 1) return;
    void updateSettings({ puzzleTypes: has ? s.puzzleTypes.filter((x) => x !== t) : [...s.puzzleTypes, t] });
  };

  return (
    <>
      <m.div
        className="fixed inset-0 z-40 bg-black/60"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        onClick={onClose}
      />
      <m.div
        role="dialog"
        aria-modal
        aria-label="Heist setup"
        className="panel fixed inset-x-0 bottom-0 z-50 mx-auto flex max-h-[88dvh] max-w-md flex-col gap-5 overflow-y-auto rounded-b-none p-5 pb-[max(env(safe-area-inset-bottom),1.25rem)]"
        initial={{ y: '100%' }}
        animate={{ y: 0 }}
        exit={{ y: '100%' }}
        transition={{ type: 'spring', stiffness: 380, damping: 36 }}
      >
        <div className="flex items-center justify-between">
          <h2 className="font-display text-lg">Heist setup</h2>
          <Button tone="ghost" size="sm" onClick={onClose}>
            Done
          </Button>
        </div>

        <Row label="Rounds">
          <Stepper value={s.rounds} min={LIMITS.MIN_ROUNDS} max={LIMITS.MAX_ROUNDS} onChange={(rounds) => updateSettings({ rounds })} />
        </Row>

        <div className="flex flex-col gap-2">
          <span className="label">Round timer</span>
          <div className="grid grid-cols-6 gap-1.5">
            {TIMERS.map((t) => (
              <Chip key={t} on={s.timerSec === t} onClick={() => updateSettings({ timerSec: t })}>
                {t < 60 ? `${t}s` : `${t / 60}m`}
              </Chip>
            ))}
          </div>
        </div>

        <div className="flex flex-col gap-2">
          <span className="label">Puzzle types</span>
          <div className="grid grid-cols-1 gap-1.5">
            {PUZZLE_TYPES.map((t) => (
              <Chip key={t} on={s.puzzleTypes.includes(t)} onClick={() => toggleType(t)} wide>
                <span className="text-base">{PUZZLE_META[t].icon}</span>
                <span className="flex-1 text-left">{PUZZLE_META[t].name}</span>
                <span className="font-mono text-[0.65rem] normal-case tracking-normal text-dim">{PUZZLE_META[t].tagline}</span>
              </Chip>
            ))}
          </div>
        </div>

        <div className="flex flex-col gap-2">
          <span className="label">Teams</span>
          <div className="grid grid-cols-2 gap-1.5">
            <Chip on={s.teamMode === 'auto'} onClick={() => updateSettings({ teamMode: 'auto' })}>
              Auto
            </Chip>
            <Chip on={s.teamMode === 'manual'} onClick={() => updateSettings({ teamMode: 'manual', teamCount: Math.max(s.teamCount, autoTeams) })}>
              Manual
            </Chip>
          </div>
          {s.teamMode === 'auto' ? (
            <p className="font-mono text-xs text-dim">
              {autoTeams === 1 ? `${count} players → one team vs the clock.` : `${count} players → ${autoTeams} teams of 3–5, shuffled at start.`}
            </p>
          ) : (
            <ManualTeams />
          )}
        </div>
      </m.div>
    </>
  );
}

const ManualTeams = memo(function ManualTeams() {
  const s = useGame((st) => st.settings)!;
  const teams = useGame((st) => st.teams);
  const order = useGame((st) => st.order);
  const players = useGame((st) => st.players);
  const cycle = (pid: string) => {
    const cur = teams.findIndex((t) => t.id === players[pid]?.teamId);
    const next = teams[(cur + 1) % teams.length];
    if (next) assignTeam(pid, next.id);
  };
  return (
    <div className="flex flex-col gap-3">
      <Row label="Number of teams">
        <Stepper value={s.teamCount} min={LIMITS.MIN_TEAMS} max={LIMITS.MAX_TEAMS} onChange={(teamCount) => updateSettings({ teamCount })} />
      </Row>
      <p className="font-mono text-xs text-dim">Tap a player to move them to the next team.</p>
      <ul className="flex flex-col gap-1.5">
        {order.map((pid) => {
          const p = players[pid];
          const team = teams.find((t) => t.id === p?.teamId);
          return (
            <li key={pid}>
              <button
                onClick={() => cycle(pid)}
                className="flex w-full items-center gap-3 rounded-xl border border-line bg-ink/50 p-2 text-left active:scale-[0.98]"
                style={{ transition: 'transform .12s' }}
              >
                <Avatar avatar={p.avatar} size={32} color={team?.color} />
                <span className="flex-1 truncate text-sm">{p.name}</span>
                <span className="rounded-md px-2 py-1 font-mono text-[0.65rem]" style={{ color: team?.color ?? '#8a90b4', background: `${team?.color ?? '#8a90b4'}1a` }}>
                  {team?.name ?? 'Unassigned'}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      <Button tone="ghost" size="sm" onClick={shuffleTeams}>
        🔀 Shuffle teams
      </Button>
    </div>
  );
});

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <span className="label">{label}</span>
      {children}
    </div>
  );
}

function Stepper({ value, min, max, onChange }: { value: number; min: number; max: number; onChange: (v: number) => void }) {
  return (
    <div className="flex items-center gap-1 rounded-xl border border-line bg-ink/60 p-1">
      <StepBtn disabled={value <= min} onClick={() => onChange(value - 1)} label="−" />
      <span className="w-8 text-center font-mono text-lg font-bold text-cyan">{value}</span>
      <StepBtn disabled={value >= max} onClick={() => onChange(value + 1)} label="+" />
    </div>
  );
}
function StepBtn({ label, ...rest }: { label: string; disabled: boolean; onClick: () => void }) {
  return (
    <m.button whileTap={{ scale: 0.85 }} className="h-9 w-9 rounded-lg bg-white/5 text-lg disabled:opacity-30" aria-label={label === '+' ? 'increase' : 'decrease'} {...rest}>
      {label}
    </m.button>
  );
}

function Chip({ on, onClick, children, wide }: { on: boolean; onClick: () => void; children: React.ReactNode; wide?: boolean }) {
  return (
    <m.button
      whileTap={{ scale: 0.95 }}
      onClick={onClick}
      aria-pressed={on}
      className={`flex h-11 items-center gap-2 rounded-xl border px-3 font-display text-xs uppercase tracking-wider transition-colors ${wide ? 'justify-start' : 'justify-center'} ${
        on ? 'border-cyan bg-cyan/12 text-cyan' : 'border-line bg-ink/50 text-dim'
      }`}
    >
      {children}
    </m.button>
  );
}
