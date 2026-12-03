import { useState, type FormEvent } from 'react';
import { m } from 'motion/react';
import { LIMITS, ROOM_CODE_ALPHABET } from '@shared';
import { Button, Logo, Screen } from '../components/ui';
import { createRoom, joinRoom } from '../net/client';
import { lastName } from '../net/session';
import { requestTiltPermission } from '../fx/shader';

const codeFromUrl = () => {
  const q = new URLSearchParams(location.search).get('room')?.toUpperCase() ?? '';
  return q.length === LIMITS.ROOM_CODE_LEN ? q : '';
};
const cleanCode = (v: string) =>
  v
    .toUpperCase()
    .split('')
    .filter((c) => ROOM_CODE_ALPHABET.includes(c))
    .join('')
    .slice(0, LIMITS.ROOM_CODE_LEN);

export default function Home() {
  const [mode, setMode] = useState<'create' | 'join'>(codeFromUrl() ? 'join' : 'create');
  const [name, setName] = useState(lastName);
  const [code, setCode] = useState(codeFromUrl);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function submit(e: FormEvent) {
    e.preventDefault();
    requestTiltPermission();
    const n = name.trim();
    if (!n) return setError('Pick a nickname');
    if (mode === 'join' && code.length !== LIMITS.ROOM_CODE_LEN) return setError('Room codes are 4 letters');
    setBusy(true);
    setError('');
    const res = mode === 'create' ? await createRoom(n) : await joinRoom(code, n);
    setBusy(false);
    if (!res.ok) setError(res.error);
    else if (location.search) history.replaceState(null, '', '/');
  }

  return (
    <Screen className="justify-between gap-8">
      <header className="pt-[6vh]">
        <m.p initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.1 }} className="label mb-4 text-cyan/80">
          // a team puzzle race
        </m.p>
        <Logo />
        <m.p initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.35 }} className="mt-5 max-w-[19rem] text-[0.95rem] leading-relaxed text-dim">
          Everyone holds <span className="text-fg">one clue</span> on their phone. Nobody can crack the vault alone.
        </m.p>
      </header>

      <form onSubmit={submit} className="panel flex flex-col gap-4 p-4" noValidate>
        <div className="relative grid grid-cols-2 rounded-xl bg-ink/60 p-1" role="tablist">
          <m.span
            aria-hidden
            className="absolute inset-y-1 left-1 w-[calc(50%-0.25rem)] rounded-lg bg-white/10"
            animate={{ x: mode === 'create' ? '0%' : '100%' }}
            transition={{ type: 'spring', stiffness: 500, damping: 38 }}
          />
          {(['create', 'join'] as const).map((m_) => (
            <button
              key={m_}
              type="button"
              role="tab"
              aria-selected={mode === m_}
              onClick={() => (setMode(m_), setError(''))}
              className={`relative z-10 h-10 rounded-lg font-display text-xs uppercase tracking-widest transition-colors ${mode === m_ ? 'text-fg' : 'text-dim'}`}
            >
              {m_ === 'create' ? 'Create room' : 'Join room'}
            </button>
          ))}
        </div>

        {mode === 'join' && (
          <label className="flex flex-col gap-2">
            <span className="label">Room code</span>
            <input
              className="field text-center font-mono text-3xl font-bold uppercase tracking-[0.5em] text-cyan"
              value={code}
              onChange={(e) => setCode(cleanCode(e.target.value))}
              inputMode="text"
              autoCapitalize="characters"
              autoComplete="off"
              autoCorrect="off"
              spellCheck={false}
              placeholder="ABCD"
              maxLength={LIMITS.ROOM_CODE_LEN}
              aria-label="Room code"
            />
          </label>
        )}

        <label className="flex flex-col gap-2">
          <span className="label">Nickname</span>
          <input
            className="field text-lg"
            value={name}
            onChange={(e) => setName(e.target.value.slice(0, LIMITS.NAME_MAX))}
            placeholder="e.g. Nightfox"
            autoComplete="nickname"
            enterKeyHint="go"
            maxLength={LIMITS.NAME_MAX}
          />
        </label>

        {error && (
          <m.p key={error} initial={{ opacity: 0, x: -6 }} animate={{ opacity: 1, x: 0 }} className="font-mono text-sm text-danger" role="alert">
            ⚠ {error}
          </m.p>
        )}

        <Button type="submit" size="lg" tone={mode === 'create' ? 'cyan' : 'magenta'} busy={busy}>
          {mode === 'create' ? 'Create room' : 'Join the crew'}
        </Button>
      </form>

      <ol className="grid grid-cols-3 gap-2 pb-2 text-center font-mono text-[0.68rem] leading-snug text-dim">
        {[
          ['01', 'Get your secret clue'],
          ['02', 'Talk it out with your crew'],
          ['03', 'Crack it before the clock'],
        ].map(([n, t]) => (
          <li key={n} className="rounded-xl border border-line bg-ink/40 p-2.5">
            <span className="block text-gold">{n}</span>
            {t}
          </li>
        ))}
      </ol>
    </Screen>
  );
}
