import { memo, useMemo } from 'react';
import { m } from 'motion/react';
import { ROOM_CODE_ALPHABET } from '@shared';
import { useFx } from '../state/fx';

const SPIN = 14;

/** Slot-machine reels: each character is a strip of random glyphs that rolls (translateY) onto the real one. */
export const RoomCode = memo(function RoomCode({ code, size = 'lg' }: { code: string; size?: 'lg' | 'xl' }) {
  const reduced = useFx((s) => s.reduced);
  const reels = useMemo(
    () =>
      code.split('').map((ch) => {
        const strip = Array.from({ length: SPIN }, () => ROOM_CODE_ALPHABET[Math.floor(Math.random() * ROOM_CODE_ALPHABET.length)]);
        strip.push(ch);
        return strip;
      }),
    [code],
  );
  const cls = size === 'xl' ? 'text-[clamp(4rem,14vw,10rem)]' : 'text-[clamp(3rem,17vw,4.5rem)]';
  return (
    <div className={`flex gap-[0.12em] font-mono font-bold ${cls}`} aria-label={`Room code ${code.split('').join(' ')}`} role="img">
      {reels.map((strip, i) => (
        <div
          key={i}
          className="relative h-[1.15em] w-[0.86em] overflow-hidden rounded-[0.18em] border border-cyan/30 bg-ink/80 text-center leading-[1.15em] text-cyan"
          style={{ boxShadow: 'inset 0 0.25em 0.35em -0.2em rgba(0,0,0,.9), inset 0 -0.25em 0.35em -0.2em rgba(0,0,0,.9)' }}
        >
          <m.div
            initial={{ y: reduced ? `-${(SPIN / (SPIN + 1)) * 100}%` : '0%' }}
            animate={{ y: `-${(SPIN / (SPIN + 1)) * 100}%` }}
            transition={reduced ? { duration: 0 } : { duration: 1.1 + i * 0.28, ease: [0.15, 0.85, 0.25, 1.04] }}
            className="will-change-transform"
          >
            {strip.map((c, j) => (
              <div key={j} className={j === strip.length - 1 ? 'neon-text' : 'opacity-60 blur-[0.5px]'}>
                {c}
              </div>
            ))}
          </m.div>
        </div>
      ))}
    </div>
  );
});
