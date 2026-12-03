import { memo, useMemo } from 'react';
import { m } from 'motion/react';
import { ROOM_CODE_ALPHABET } from '@shared';
import { useFx } from '../state/fx';

const SPIN = 14;

/** Slot-machine reels: each character is a strip of random glyphs that rolls (translateY) onto the real one. */
export const Reels = memo(function Reels({
  value,
  alphabet,
  className = 'text-[clamp(3rem,17vw,4.5rem)]',
  color = 'text-cyan',
  delay = 0,
}: {
  value: string;
  alphabet: string;
  className?: string;
  color?: string;
  delay?: number;
}) {
  const reduced = useFx((s) => s.reduced);
  const reels = useMemo(
    () =>
      (value ?? '').split('').map((ch) => {
        const strip = Array.from({ length: SPIN }, () => alphabet[Math.floor(Math.random() * alphabet.length)]);
        strip.push(ch);
        return strip;
      }),
    [value, alphabet],
  );
  const end = `-${(SPIN / (SPIN + 1)) * 100}%`;
  return (
    <div className={`flex gap-[0.12em] font-mono font-bold ${className}`} aria-label={(value ?? '').split('').join(' ')} role="img">
      {reels.map((strip, i) => (
        <div
          key={i}
          className={`relative h-[1.15em] w-[0.86em] overflow-hidden rounded-[0.18em] border border-current/30 bg-ink/80 text-center leading-[1.15em] ${color}`}
          style={{ boxShadow: 'inset 0 0.25em 0.35em -0.2em rgba(0,0,0,.9), inset 0 -0.25em 0.35em -0.2em rgba(0,0,0,.9)' }}
        >
          <m.div
            initial={{ y: reduced ? end : '0%' }}
            animate={{ y: end }}
            transition={reduced ? { duration: 0 } : { delay, duration: 1.1 + i * 0.28, ease: [0.15, 0.85, 0.25, 1.04] }}
            className="will-change-transform"
          >
            {strip.map((c, j) => (
              <div key={j} className={j === strip.length - 1 ? 'neon-text' : 'opacity-60'}>
                {c}
              </div>
            ))}
          </m.div>
        </div>
      ))}
    </div>
  );
});

export const RoomCode = memo(function RoomCode({ code, size = 'lg' }: { code: string; size?: 'lg' | 'xl' }) {
  return (
    <Reels
      value={code}
      alphabet={ROOM_CODE_ALPHABET}
      className={size === 'xl' ? 'text-[clamp(4rem,11vw,9rem)]' : 'text-[clamp(3rem,17vw,4.5rem)]'}
    />
  );
});
