import { memo, useEffect, useMemo, useState, type FormEvent } from 'react';
import { m } from 'motion/react';
import { LIMITS, type AnswerSpec } from '@shared';
import { buzz } from '../fx/feedback';
import { Button } from './ui';
import { MapGrid, Painting } from './visuals';
import { useGame } from '../state/game';

export interface AnswerProps {
  disabled: boolean;
  /** Resolves true when the answer was correct. */
  onSubmit: (answer: string) => Promise<boolean>;
}

/** Dispatch by the answer spec the server sent this player. */
export const AnswerInput = memo(function AnswerInput({ spec, ...p }: AnswerProps & { spec: AnswerSpec }) {
  switch (spec.kind) {
    case 'digits':
      return <DigitPad length={spec.length} {...p} />;
    case 'text':
      return <TextAnswer placeholder={spec.placeholder} {...p} />;
    case 'cell':
      return <CellPicker size={spec.size} {...p} />;
    case 'choice':
      return <ChoicePicker options={spec.options} {...p} />;
    case 'none':
      return <p className="rounded-xl border border-line bg-ink/50 p-4 text-center font-mono text-sm text-dim">{spec.reason}</p>;
  }
});

/* ---------------- Vault: thumb-friendly keypad ---------------- */

function DigitPad({ length, disabled, onSubmit }: AnswerProps & { length: number }) {
  const [val, setVal] = useState('');
  const [busy, setBusy] = useState(false);

  const press = (k: string) => {
    if (disabled || busy) return;
    buzz(8);
    if (k === '⌫') setVal((v) => v.slice(0, -1));
    else if (k === '✓') void submit();
    else setVal((v) => (v.length < length ? v + k : v));
  };
  async function submit() {
    if (val.length !== length || disabled || busy) return;
    setBusy(true);
    const ok = await onSubmit(val);
    setBusy(false);
    if (!ok) setVal('');
  }

  // Physical keyboard support (desktop), ignored while typing in chat.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.closest('input,textarea')) return;
      if (/^\d$/.test(e.key)) press(e.key);
      else if (e.key === 'Backspace') press('⌫');
      else if (e.key === 'Enter') press('✓');
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  return (
    <div className="flex flex-col gap-3">
      <div className="flex justify-center gap-2" aria-live="polite" aria-label={`Code entered: ${val || 'empty'}`}>
        {Array.from({ length }, (_, i) => (
          <div
            key={i}
            className={`grid h-14 w-12 place-items-center rounded-xl border font-mono text-3xl font-bold transition-colors ${
              i === val.length && !disabled ? 'border-cyan bg-cyan/5' : 'border-line bg-ink/60'
            }`}
          >
            {val[i] ? (
              <m.span key={val[i] + i} initial={{ y: -12, opacity: 0 }} animate={{ y: 0, opacity: 1 }} className="text-cyan">
                {val[i]}
              </m.span>
            ) : (
              <span className="text-dim/30">•</span>
            )}
          </div>
        ))}
      </div>
      <div className="grid grid-cols-3 gap-2">
        {['1', '2', '3', '4', '5', '6', '7', '8', '9', '⌫', '0', '✓'].map((k) => (
          <m.button
            key={k}
            type="button"
            whileTap={{ scale: 0.9 }}
            disabled={disabled || busy || (k === '✓' && val.length !== length)}
            onClick={() => press(k)}
            aria-label={k === '⌫' ? 'delete' : k === '✓' ? 'submit code' : k}
            className={`h-12 rounded-xl font-mono text-2xl font-bold disabled:opacity-30 ${
              k === '✓' ? 'bg-gold text-ink' : k === '⌫' ? 'bg-white/5 text-dim' : 'border border-line bg-ink-3/80 text-fg'
            }`}
          >
            {k}
          </m.button>
        ))}
      </div>
    </div>
  );
}

/* ---------------- Riddle / Odd One Out: free text ---------------- */

function TextAnswer({ placeholder, disabled, onSubmit }: AnswerProps & { placeholder: string }) {
  const [val, setVal] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!val.trim() || disabled || busy) return;
    setBusy(true);
    const ok = await onSubmit(val.trim());
    setBusy(false);
    if (!ok) setVal('');
  };
  return (
    <form onSubmit={submit} className="flex flex-col gap-2">
      <input
        className="field h-14 text-center font-mono text-xl uppercase tracking-wider"
        value={val}
        onChange={(e) => setVal(e.target.value)}
        maxLength={LIMITS.ANSWER_MAX}
        placeholder={placeholder}
        autoComplete="off"
        autoCorrect="off"
        spellCheck={false}
        enterKeyHint="done"
        disabled={disabled}
        aria-label="Your answer"
      />
      <Button type="submit" tone="gold" size="lg" busy={busy} disabled={disabled || !val.trim()}>
        Submit answer
      </Button>
    </form>
  );
}

/* ---------------- Split Map: tap the treasure cell ---------------- */

function CellPicker({ size, disabled, onSubmit }: AnswerProps & { size: number }) {
  const [cell, setCell] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // Overlay every landmark this player can see, so they don't have to flip back to the card.
  const clues = useGame((s) => s.round?.clues);
  const landmarks = useMemo(() => clues?.flatMap((c) => (c.kind === 'map' ? c.landmarks : [])) ?? [], [clues]);
  return (
    <div className="flex flex-col gap-3">
      <MapGrid size={size} landmarks={landmarks} selected={cell} onSelect={disabled ? undefined : (c) => (buzz(6), setCell(c))} />
      <Button
        tone="gold"
        size="lg"
        busy={busy}
        disabled={disabled || !cell}
        onClick={async () => {
          if (!cell) return;
          setBusy(true);
          const ok = await onSubmit(cell);
          setBusy(false);
          if (!ok) setCell(null);
        }}
      >
        {cell ? `Dig at ${cell}` : 'Tap a cell'}
      </Button>
    </div>
  );
}

/* ---------------- Describe & Pick: six paintings ---------------- */

function ChoicePicker({ options, disabled, onSubmit }: AnswerProps & { options: { id: string; image: Parameters<typeof Painting>[0]['image'] }[] }) {
  const [sel, setSel] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  return (
    <div className="flex flex-col gap-3">
      <div className="grid grid-cols-3 gap-2">
        {options.map((o, i) => (
          <m.button
            key={o.id}
            type="button"
            whileTap={{ scale: 0.94 }}
            disabled={disabled}
            onClick={() => (buzz(6), setSel(o.id))}
            aria-pressed={sel === o.id}
            aria-label={`Painting ${i + 1}`}
            className={`relative rounded-xl p-0.5 ${sel === o.id ? 'bg-gold' : 'bg-transparent'}`}
          >
            <Painting image={o.image} />
            <span className="absolute left-1.5 top-1 font-mono text-[0.6rem] text-white/60">{i + 1}</span>
          </m.button>
        ))}
      </div>
      <Button
        tone="gold"
        size="lg"
        busy={busy}
        disabled={disabled || !sel}
        onClick={async () => {
          if (!sel) return;
          setBusy(true);
          const ok = await onSubmit(sel);
          setBusy(false);
          if (!ok) setSel(null);
        }}
      >
        {sel ? `Pick painting ${options.findIndex((o) => o.id === sel) + 1}` : 'Choose a painting'}
      </Button>
    </div>
  );
}
