import { memo, useEffect, useState } from 'react';
import { m } from 'motion/react';
import type { AnswerSpec } from '@shared';
import { buzz } from '../fx/feedback';

export interface AnswerProps {
  disabled: boolean;
  onSubmit: (answer: string) => Promise<boolean>;
}

/** Dispatch by the answer spec the server sent this player. */
export const AnswerInput = memo(function AnswerInput({ spec, ...p }: AnswerProps & { spec: AnswerSpec }) {
  switch (spec.kind) {
    case 'digits':
      return <DigitPad length={spec.length} {...p} />;
    case 'none':
      return <p className="rounded-xl border border-line bg-ink/50 p-4 text-center font-mono text-sm text-dim">{spec.reason}</p>;
    default:
      return <p className="font-mono text-sm text-dim">Unsupported answer type</p>;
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
            className={`grid h-16 w-14 place-items-center rounded-xl border font-mono text-4xl font-bold transition-colors ${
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
            className={`h-14 rounded-xl font-mono text-2xl font-bold disabled:opacity-30 ${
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
