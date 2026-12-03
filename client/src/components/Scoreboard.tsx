import { memo, useEffect, useRef, useState } from 'react';
import { m } from 'motion/react';
import type { TeamInfo } from '@shared';
import { isReduced } from '../state/fx';

/** Number that counts up via rAF + textContent (no React renders per frame). */
export const CountUp = memo(function CountUp({ from = 0, to, ms = 1200, delay = 0, className }: { from?: number; to: number; ms?: number; delay?: number; className?: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (isReduced() || from === to) {
      el.textContent = to.toLocaleString();
      return;
    }
    let raf = 0;
    let t0 = 0;
    const tick = (now: number) => {
      if (!t0) t0 = now + delay;
      const p = Math.min(1, Math.max(0, (now - t0) / ms));
      const e = 1 - Math.pow(1 - p, 3);
      el.textContent = Math.round(from + (to - from) * e).toLocaleString();
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [from, to, ms, delay]);
  return (
    <span ref={ref} className={className}>
      {from.toLocaleString()}
    </span>
  );
});

/**
 * Bars race: rows start in the previous order (score minus this round's points), then
 * re-sort with layout (transform) animation while bars grow with scaleX — never width.
 */
export const Scoreboard = memo(function Scoreboard({
  teams,
  deltas,
  highlight,
  big,
}: {
  teams: TeamInfo[];
  deltas?: Record<string, number>;
  highlight?: string;
  big?: boolean;
}) {
  const [settled, setSettled] = useState(!deltas);
  useEffect(() => {
    if (settled) return;
    const t = setTimeout(() => setSettled(true), 650);
    return () => clearTimeout(t);
  }, [settled]);
  const score = (t: TeamInfo) => (settled ? t.score : t.score - (deltas?.[t.id] ?? 0));
  const sorted = [...teams].sort((a, b) => score(b) - score(a));
  const max = Math.max(1, ...teams.map((t) => t.score));

  return (
    <ol className={`flex flex-col ${big ? 'gap-3' : 'gap-2'}`}>
      {sorted.map((t, i) => {
        const prev = t.score - (deltas?.[t.id] ?? 0);
        return (
          <m.li
            key={t.id}
            layout
            transition={{ type: 'spring', stiffness: 260, damping: 28 }}
            className={`relative overflow-hidden rounded-xl border bg-ink/60 ${big ? 'h-16 px-5' : 'h-12 px-3'} flex items-center gap-3`}
            style={{ borderColor: t.id === highlight ? t.color : 'rgba(140,160,255,.14)' }}
          >
            <m.div
              aria-hidden
              className="absolute inset-y-0 left-0 w-full origin-left"
              style={{ background: `linear-gradient(90deg, ${t.color}40, ${t.color}10)` }}
              initial={{ scaleX: prev / max }}
              animate={{ scaleX: score(t) / max }}
              transition={{ duration: 1.1, ease: [0.2, 0.8, 0.2, 1] }}
            />
            <span className={`relative font-mono font-bold ${big ? 'w-8 text-2xl' : 'w-6 text-sm'} text-dim`}>{i + 1}</span>
            <span className={`relative flex-1 truncate font-display ${big ? 'text-2xl' : 'text-sm'}`} style={{ color: t.color }}>
              {t.name}
            </span>
            {deltas?.[t.id] ? <span className={`relative font-mono text-gold ${big ? 'text-lg' : 'text-xs'}`}>+{deltas[t.id]}</span> : null}
            <CountUp className={`relative font-mono font-bold tabular-nums ${big ? 'text-3xl' : 'text-base'}`} from={prev} to={t.score} delay={deltas ? 650 : 0} />
          </m.li>
        );
      })}
    </ol>
  );
});
