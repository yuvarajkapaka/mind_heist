import { Component, lazy, Suspense, useEffect, type ComponentType, type LazyExoticComponent, type ReactNode } from 'react';
import { AnimatePresence, m } from 'motion/react';
import { useGame } from './state/game';
import { useFx } from './state/fx';
import { VaultDoors } from './components/VaultDoors';
import { ConnBadge, Spinner, Toasts } from './components/ui';
import { loadSession } from './net/session';
import { screenCode } from './lib/route';
import { useWakeLock } from './lib/wakeLock';

// Every screen is its own chunk.
const load = {
  home: () => import('./screens/Home'),
  lobby: () => import('./screens/Lobby'),
  round: () => import('./screens/Round'),
  round_result: () => import('./screens/RoundResult'),
  game_over: () => import('./screens/Final'),
  screen: () => import('./screens/BigScreen'),
};
const screens: Record<keyof typeof load, LazyExoticComponent<ComponentType>> = {
  home: lazy(load.home),
  lobby: lazy(load.lobby),
  round: lazy(load.round),
  round_result: lazy(load.round_result),
  game_over: lazy(load.game_over),
  screen: lazy(load.screen),
};
/** Warm the chunk the player is most likely to need next, when the browser is idle. */
const NEXT: Partial<Record<keyof typeof load, (keyof typeof load)[]>> = {
  home: ['lobby'],
  lobby: ['round'],
  round: ['round_result'],
  round_result: ['round', 'game_over'],
};
const idle = (fn: () => void) => ('requestIdleCallback' in window ? requestIdleCallback(fn, { timeout: 2500 }) : setTimeout(fn, 1200));

const Background = lazy(() => import('./fx/Background'));

const isBigScreen = !!screenCode;

export function App() {
  const phase = useGame((s) => s.phase);
  const booting = useGame((s) => s.booting);
  const key: keyof typeof load = isBigScreen ? 'screen' : (phase ?? 'home');
  const restoring = booting && !isBigScreen && !phase && !!loadSession();

  useWakeLock(isBigScreen || (!!phase && phase !== 'game_over'));

  useEffect(() => {
    for (const n of NEXT[key] ?? []) idle(() => void load[n]());
    // background mood follows the screen (Round sets its own timer-driven mood)
    if (key === 'home' || key === 'lobby') useFx.getState().setMood('calm');
    if (key === 'round_result' || key === 'game_over') useFx.getState().setMood('result');
  }, [key]);

  const Current = screens[key];
  return (
    <>
      <Suspense fallback={null}>
        <Background />
      </Suspense>
      <div className="grain" aria-hidden />
      <AnimatePresence mode="wait" initial={false}>
        <m.main
          key={restoring ? 'restoring' : key}
          className="relative z-10"
          initial={{ opacity: 0, scale: 0.985 }}
          animate={{ opacity: 1, scale: 1, transition: { delay: 0.16, duration: 0.3 } }}
          exit={{ opacity: 0, scale: 1.01, transition: { duration: 0.2 } }}
        >
          {restoring ? (
            <Loader label="Rejoining your heist…" />
          ) : (
            <Boundary>
              <Suspense fallback={<Loader />}>
                <Current />
              </Suspense>
            </Boundary>
          )}
        </m.main>
      </AnimatePresence>
      <VaultDoors trigger={isBigScreen ? `screen-${phase ?? 'lobby'}` : key} />
      <Toasts />
      <ConnBadge />
    </>
  );
}

/** Never leave a blank page: show a way back instead. */
class Boundary extends Component<{ children: ReactNode }, { err: Error | null }> {
  state = { err: null as Error | null };
  static getDerivedStateFromError(err: Error) {
    return { err };
  }
  componentDidCatch(err: Error) {
    console.error('[MIND HEIST] screen crashed', err);
  }
  render() {
    if (!this.state.err) return this.props.children;
    return (
      <div className="grid min-h-dvh place-items-center p-6 text-center">
        <div className="panel flex max-w-xs flex-col gap-3 p-5">
          <p className="font-display text-lg text-danger">Signal lost</p>
          <p className="font-mono text-xs text-dim">Something glitched on this screen.</p>
          <button className="h-11 rounded-xl bg-cyan font-display text-sm uppercase text-ink" onClick={() => location.reload()}>
            Reload
          </button>
        </div>
      </div>
    );
  }
}

function Loader({ label }: { label?: string }) {
  return (
    <div className="grid min-h-dvh place-items-center">
      <div className="flex items-center gap-3 font-mono text-sm text-dim">
        <Spinner className="text-cyan" /> {label}
      </div>
    </div>
  );
}
