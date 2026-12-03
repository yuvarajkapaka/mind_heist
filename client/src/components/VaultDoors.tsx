import { useEffect, useRef, useState } from 'react';
import { m } from 'motion/react';
import { useFx } from '../state/fx';

const DUR = 0.78;
const TIMES = [0, 0.38, 0.55, 1];

/**
 * Page transition: two vault doors slam shut (with a glitch band), then slide open on the
 * new screen. Transform/opacity only. Disabled for reduced motion (plain crossfade remains).
 */
export function VaultDoors({ trigger }: { trigger: string }) {
  const reduced = useFx((s) => s.reduced);
  const [run, setRun] = useState(0);
  const prev = useRef(trigger);
  useEffect(() => {
    if (prev.current === trigger) return; // StrictMode-safe: only real screen changes
    prev.current = trigger;
    if (!reduced) setRun((r) => r + 1);
  }, [trigger, reduced]);

  if (!run) return null;
  const t = { duration: DUR, times: TIMES, ease: ['easeIn', 'linear', 'easeOut'] as ('easeIn' | 'linear' | 'easeOut')[] };
  return (
    <div key={run} aria-hidden className="pointer-events-none fixed inset-0 z-50 overflow-hidden">
      <m.div
        className="absolute inset-y-0 left-0 w-1/2 overflow-hidden will-change-transform"
        initial={{ x: '-101%' }}
        animate={{ x: ['-101%', '0%', '0%', '-101%'] }}
        transition={t}
        onAnimationComplete={() => setRun(0)}
        style={{ background: 'linear-gradient(90deg,#05050a 0%,#11111f 85%,#1a1a2e 100%)', borderRight: '2px solid rgba(0,240,255,.7)' }}
      >
        <DoorHalf side="left" />
      </m.div>
      <m.div
        className="absolute inset-y-0 right-0 w-1/2 overflow-hidden will-change-transform"
        initial={{ x: '101%' }}
        animate={{ x: ['101%', '0%', '0%', '101%'] }}
        transition={t}
        style={{ background: 'linear-gradient(270deg,#05050a 0%,#11111f 85%,#1a1a2e 100%)', borderLeft: '2px solid rgba(255,43,214,.7)' }}
      >
        <DoorHalf side="right" />
      </m.div>
      {/* glitch slices */}
      {[18, 47, 71].map((top, i) => (
        <m.div
          key={top}
          className="absolute left-0 h-[3vh] w-full"
          style={{ top: `${top}%`, background: i % 2 ? 'rgba(255,43,214,.55)' : 'rgba(0,240,255,.55)', mixBlendMode: 'screen' }}
          initial={{ opacity: 0, x: 0 }}
          animate={{ opacity: [0, 1, 0, 1, 0], x: ['-30%', '12%', '-6%', '20%', '0%'] }}
          transition={{ duration: 0.42, delay: 0.12 + i * 0.05, ease: 'linear' }}
        />
      ))}
    </div>
  );
}

function DoorHalf({ side }: { side: 'left' | 'right' }) {
  // Half of the vault wheel sits on each door's inner edge; together they form the full dial.
  return (
    <div className={`absolute top-1/2 h-[46vmin] w-[46vmin] -translate-y-1/2 ${side === 'left' ? 'right-0 translate-x-1/2' : 'left-0 -translate-x-1/2'}`}>
      <div className="absolute inset-0 rounded-full border-[6px] border-cyan/60" />
      <div className="absolute inset-[18%] rounded-full border-2 border-magenta/50" />
      <div className="absolute inset-[42%] rounded-full bg-gold/80" />
      {[0, 45, 90, 135].map((a) => (
        <div key={a} className="absolute left-1/2 top-[6%] h-[88%] w-[3px] bg-cyan/30" style={{ transform: `translateX(-50%) rotate(${a}deg)` }} />
      ))}
    </div>
  );
}
