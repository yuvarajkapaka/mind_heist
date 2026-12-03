import { memo, type ReactNode } from 'react';
import { m, AnimatePresence, type HTMLMotionProps } from 'motion/react';
import { useGame } from '../state/game';

type Tone = 'cyan' | 'magenta' | 'gold' | 'ghost' | 'danger';

const toneCls: Record<Tone, string> = {
  cyan: 'bg-cyan text-ink',
  magenta: 'bg-magenta text-white',
  gold: 'bg-gold text-ink',
  danger: 'bg-danger text-white',
  ghost: 'bg-white/5 text-fg border border-line',
};
const glowCls: Record<Tone, string> = {
  cyan: 'shadow-[0_0_28px_rgba(0,240,255,.55)]',
  magenta: 'shadow-[0_0_28px_rgba(255,43,214,.55)]',
  gold: 'shadow-[0_0_28px_rgba(255,201,74,.55)]',
  danger: 'shadow-[0_0_28px_rgba(255,59,92,.55)]',
  ghost: 'shadow-[0_0_20px_rgba(140,160,255,.25)]',
};

interface BtnProps extends Omit<HTMLMotionProps<'button'>, 'children'> {
  tone?: Tone;
  size?: 'md' | 'lg' | 'sm';
  children: ReactNode;
  busy?: boolean;
}

/**
 * Micro-interactions: press scale (transform) + a pre-rendered glow layer whose
 * *opacity* fades on hover/focus. Box-shadow itself is never animated.
 */
export function Button({ tone = 'cyan', size = 'md', className = '', children, busy, disabled, ...rest }: BtnProps) {
  const sz = size === 'lg' ? 'h-14 px-6 text-base' : size === 'sm' ? 'h-9 px-3 text-xs' : 'h-12 px-5 text-sm';
  return (
    <m.button
      whileTap={disabled || busy ? undefined : { scale: 0.95 }}
      transition={{ type: 'spring', stiffness: 600, damping: 30 }}
      disabled={disabled || busy}
      className={`group relative isolate inline-flex select-none items-center justify-center gap-2 rounded-xl font-display font-medium uppercase tracking-wider ${sz} ${toneCls[tone]} disabled:opacity-40 ${className}`}
      {...rest}
    >
      <span
        aria-hidden
        className={`pointer-events-none absolute inset-0 -z-10 rounded-xl opacity-0 transition-opacity duration-200 group-hover:opacity-100 group-focus-visible:opacity-100 ${glowCls[tone]}`}
      />
      {busy ? <Spinner /> : children}
    </m.button>
  );
}

export function Spinner({ className = '' }: { className?: string }) {
  return (
    <span
      aria-label="loading"
      className={`inline-block h-4 w-4 rounded-full border-2 border-current border-t-transparent ${className}`}
      style={{ animation: 'spin .7s linear infinite' }}
    />
  );
}

export const AVATARS = ['🦊', '🐺', '🦉', '🐙', '🦇', '🐍', '🦂', '🐱', '🐼', '🐯', '🦁', '🐸', '🐵', '🦄', '🐲', '🤖'];

export const Avatar = memo(function Avatar({ avatar, size = 44, color, dim }: { avatar: number; size?: number; color?: string; dim?: boolean }) {
  const hue = (avatar * 47) % 360;
  return (
    <span
      className="relative inline-grid shrink-0 place-items-center rounded-2xl"
      style={{
        width: size,
        height: size,
        fontSize: size * 0.52,
        background: `linear-gradient(145deg, hsl(${hue} 70% 22%), hsl(${(hue + 60) % 360} 70% 12%))`,
        boxShadow: `inset 0 0 0 2px ${color ?? `hsl(${hue} 90% 60% / .6)`}`,
        opacity: dim ? 0.4 : 1,
      }}
    >
      <span aria-hidden>{AVATARS[avatar % AVATARS.length]}</span>
    </span>
  );
});

export function Toasts() {
  const toasts = useGame((s) => s.toasts);
  return (
    <div className="pointer-events-none fixed inset-x-0 top-[max(env(safe-area-inset-top),0.75rem)] z-[60] flex flex-col items-center gap-2 px-4">
      <AnimatePresence initial={false}>
        {toasts.map((t) => (
          <m.div
            key={t.id}
            initial={{ opacity: 0, y: -16, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -10 }}
            className={`panel max-w-sm px-4 py-2.5 text-sm font-medium ${t.tone === 'bad' ? 'text-danger' : t.tone === 'good' ? 'text-ok' : 'text-fg'}`}
            role="status"
          >
            {t.text}
          </m.div>
        ))}
      </AnimatePresence>
    </div>
  );
}

export function ConnBadge() {
  const conn = useGame((s) => s.conn);
  return (
    <AnimatePresence>
      {conn !== 'online' && (
        <m.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: 20 }}
          className="fixed bottom-[max(env(safe-area-inset-bottom),1rem)] left-1/2 z-[60] -translate-x-1/2 rounded-full border border-gold/40 bg-ink/90 px-4 py-2 font-mono text-xs text-gold"
        >
          <span className="animate-blink">●</span> {conn === 'connecting' ? 'Connecting…' : 'Offline — reconnecting…'}
        </m.div>
      )}
    </AnimatePresence>
  );
}

export function Logo({ small }: { small?: boolean }) {
  return (
    <h1 className={`font-display font-extrabold leading-[0.9] tracking-tight ${small ? 'text-xl' : 'text-[clamp(2.6rem,13vw,4.5rem)]'}`}>
      <span className="neon-text text-cyan">MIND</span>
      <br className={small ? 'hidden' : ''} />
      {small ? ' ' : ''}
      <span className="text-magenta" style={{ textShadow: '0 0 18px rgba(255,43,214,.45)' }}>
        HEIST
      </span>
    </h1>
  );
}

export function Screen({ children, className = '' }: { children: ReactNode; className?: string }) {
  return (
    <div
      className={`relative z-10 mx-auto flex min-h-dvh w-full max-w-md flex-col px-4 pb-[max(env(safe-area-inset-bottom),1rem)] pt-[max(env(safe-area-inset-top),1rem)] ${className}`}
    >
      {children}
    </div>
  );
}
