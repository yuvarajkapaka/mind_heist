import { memo, type ReactNode } from 'react';
import { m } from 'motion/react';
import type { ClueCard as Card } from '@shared';
import { ScrambleText } from './ScrambleText';
import { ClueBody } from './clues';

const FLIP_DELAY = 0.25;

/**
 * The player's secret card: starts face-down ("ENCRYPTED"), flips in 3D, then the text decrypts.
 * Only transform/opacity animate. Reduced motion: MotionConfig skips the flip; text appears instantly.
 */
export const ClueCard = memo(function ClueCard({ card, index, accent }: { card: Card; index: number; accent: string }) {
  const delay = FLIP_DELAY + index * 0.18;
  return (
    // Opacity/translate live on the wrapper: opacity < 1 on a preserve-3d element flattens it
    // and would show the mirrored front face mid-flip.
    <m.div
      style={{ perspective: 1000 }}
      className="w-full"
      initial={{ opacity: 0, y: 24 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ opacity: { delay, duration: 0.2 }, y: { delay, type: 'spring', stiffness: 260, damping: 24 } }}
    >
      <m.div
        className="relative w-full"
        style={{ transformStyle: 'preserve-3d' }}
        initial={{ rotateY: 180 }}
        animate={{ rotateY: 0 }}
        transition={{ delay: delay + 0.35, type: 'spring', stiffness: 120, damping: 15 }}
      >
        {/* front */}
        <Face accent={accent}>
          <div className="mb-2 flex items-center justify-between">
            <span className="label" style={{ color: accent }}>
              ◆ {card.heading}
            </span>
            <span className="font-mono text-[0.6rem] uppercase tracking-widest text-dim">eyes only</span>
          </div>
          <ClueBody card={card} decryptDelay={(delay + 0.6) * 1000} />
        </Face>
        {/* back */}
        <div className="absolute inset-0" style={{ transform: 'rotateY(180deg)', backfaceVisibility: 'hidden', WebkitBackfaceVisibility: 'hidden' }}>
          <div className="grid h-full place-items-center rounded-2xl border border-magenta/40 bg-[repeating-linear-gradient(45deg,#12121f_0_10px,#0b0b14_10px_20px)]">
            <div className="text-center font-mono">
              <div className="text-2xl">🔒</div>
              <ScrambleText className="text-xs tracking-[0.3em] text-magenta" text="ENCRYPTED" duration={4000} />
            </div>
          </div>
        </div>
      </m.div>
    </m.div>
  );
});

function Face({ children, accent }: { children: ReactNode; accent: string }) {
  return (
    <div
      className="relative overflow-hidden rounded-2xl border bg-gradient-to-b from-ink-3/95 to-ink-2/95 p-4"
      style={{ borderColor: `${accent}55`, backfaceVisibility: 'hidden', WebkitBackfaceVisibility: 'hidden', boxShadow: `0 0 0 1px ${accent}14, 0 18px 40px -20px ${accent}66` }}
    >
      <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 h-px" style={{ background: `linear-gradient(90deg,transparent,${accent},transparent)` }} />
      {children}
    </div>
  );
}

export { ScrambleText };
