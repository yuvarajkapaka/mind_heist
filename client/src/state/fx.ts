import { create } from 'zustand';

export type Tier = 'high' | 'low' | 'static';
export type Mood = 'calm' | 'round' | 'result';

/**
 * Visual-effects state. The WebGL background reads this with getState() inside its
 * rAF loop, so changes here never trigger React renders of the canvas.
 */
interface FxState {
  mood: Mood;
  /** Local-clock ms of the current round's start/end (for urgency). */
  roundStart: number;
  roundEnd: number;
  goldAt: number;
  redAt: number;
  paused: boolean;
  tier: Tier;
  reduced: boolean;
  setMood: (mood: Mood, roundStart?: number, roundEnd?: number) => void;
  gold: () => void;
  red: () => void;
  setPaused: (p: boolean) => void;
  setTier: (t: Tier) => void;
}

const mq = typeof matchMedia !== 'undefined' ? matchMedia('(prefers-reduced-motion: reduce)') : null;

export const useFx = create<FxState>((set) => ({
  mood: 'calm',
  roundStart: 0,
  roundEnd: 0,
  goldAt: 0,
  redAt: 0,
  paused: false,
  tier: 'high',
  reduced: !!mq?.matches,
  setMood: (mood, roundStart = 0, roundEnd = 0) => set({ mood, roundStart, roundEnd }),
  gold: () => set({ goldAt: performance.now() }),
  red: () => set({ redAt: performance.now() }),
  setPaused: (paused) => set({ paused }),
  setTier: (tier) => set({ tier }),
}));

mq?.addEventListener('change', (e) => useFx.setState({ reduced: e.matches }));

export const isReduced = () => useFx.getState().reduced;
