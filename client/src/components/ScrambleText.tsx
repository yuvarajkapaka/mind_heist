import { memo, useEffect, useRef } from 'react';
import { isReduced } from '../state/fx';

const GLYPHS = '!<>-_\\/[]{}=+*^?#0123456789ABCDEF';

/**
 * "Decrypt" effect: characters resolve left-to-right out of random glyphs. Writes textContent
 * directly from rAF (no React renders per frame). Screen readers get the real text via aria-label.
 */
export const ScrambleText = memo(function ScrambleText({
  text,
  delay = 0,
  duration = 900,
  className,
}: {
  text: string;
  delay?: number;
  duration?: number;
  className?: string;
}) {
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (isReduced()) {
      el.textContent = text;
      return;
    }
    let raf = 0;
    let t0 = 0;
    const tick = (now: number) => {
      if (!t0) t0 = now;
      const p = Math.min(1, (now - t0 - delay) / duration);
      if (p < 0) {
        el.textContent = scramble(text, 0);
      } else {
        el.textContent = scramble(text, p);
      }
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [text, delay, duration]);
  return (
    <span ref={ref} aria-label={text} className={className}>
      {text}
    </span>
  );
});

function scramble(text: string, p: number) {
  const solved = Math.floor(text.length * p);
  let out = text.slice(0, solved);
  for (let i = solved; i < text.length; i++) {
    const c = text[i];
    out += c === ' ' ? ' ' : i < solved + 14 || p === 0 ? GLYPHS[(Math.random() * GLYPHS.length) | 0] : c === c.toUpperCase() ? '▒' : '░';
  }
  return out;
}
