import { memo, useEffect, useState, type ReactNode } from 'react';

/**
 * Countdown ring drawn with two rotating half-rings inside two clipped viewports.
 * It's a pure CSS animation (transform: rotate only) whose duration is the whole span and whose
 * negative delay jumps to "now", so it costs no JS per frame and survives reconnects.
 */
export const TimerRing = memo(function TimerRing({
  start,
  end,
  size = 64,
  stroke = 5,
  color,
  track = 'rgba(255,255,255,.08)',
  pulse,
  children,
}: {
  start: number; // local ms
  end: number; // local ms
  size?: number;
  stroke?: number;
  color: string;
  track?: string;
  pulse?: boolean;
  children?: ReactNode;
}) {
  const dur = Math.max(1, end - start);
  const elapsed = Math.min(dur, Math.max(0, Date.now() - start));
  const anim = (name: string) => `${name} ${dur}ms linear ${-elapsed}ms 1 reverse both`;
  const ring = {
    position: 'absolute' as const,
    inset: 0,
    borderRadius: '50%',
    border: `${stroke}px solid ${color}`,
    transition: 'border-color .4s',
  };
  return (
    <div className={`relative shrink-0 ${pulse ? 'animate-pulse-scale' : ''}`} style={{ width: size, height: size }} role="timer">
      <div style={{ ...ring, borderColor: track }} />
      <div key={`${start}-${end}`} className="absolute inset-0">
        <div className="absolute inset-0" style={{ clipPath: 'inset(0 0 0 50%)' }}>
          <div style={{ ...ring, clipPath: 'inset(0 50% 0 0)', animation: anim('ring-a') }} />
        </div>
        <div className="absolute inset-0" style={{ clipPath: 'inset(0 50% 0 0)' }}>
          <div style={{ ...ring, clipPath: 'inset(0 0 0 50%)', animation: anim('ring-b') }} />
        </div>
      </div>
      <div className="absolute inset-0 grid place-items-center">{children}</div>
    </div>
  );
});

/** Re-render every `ms` (only the component that uses it). */
export function useNow(ms = 1000) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(id);
  }, [ms]);
  return now;
}

export const fmtClock = (ms: number) => {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

/** Cyan -> gold -> red as time runs out. */
export const timeColor = (left: number, total: number) => (left <= 10_000 ? '#ff3b5c' : left / total < 0.35 ? '#ffc94a' : '#00f0ff');
