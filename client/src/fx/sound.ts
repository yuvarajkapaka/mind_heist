import { create } from 'zustand';

/**
 * Big Screen sound effects, synthesised with Web Audio (no files to load). Phones stay silent: a room
 * full of them playing the same alarm slightly out of step is noise.
 *
 * Browsers keep audio suspended until someone clicks or presses a key on the page. Until then `blocked`
 * is true and sounds are skipped rather than queued, so they don't all play at once on the first click.
 */
const KEY = 'mh.sound';

const stored = () => {
  try {
    return localStorage.getItem(KEY) !== 'off';
  } catch {
    return true;
  }
};

export const useSound = create<{ on: boolean; blocked: boolean }>(() => ({ on: stored(), blocked: true }));

let ctx: AudioContext | null = null;
let out: GainNode | null = null;

function unlock() {
  if (ctx?.state === 'suspended') void ctx.resume().catch(() => {});
}

/** Set up audio for this page; returns a cleanup. */
export function initSound() {
  if (!('AudioContext' in window)) return () => {};
  const c = new AudioContext();
  ctx = c;
  out = c.createGain();
  out.gain.value = 0.5;
  // Several teams can trip the alarm at once: compress instead of clipping.
  out.connect(c.createDynamicsCompressor()).connect(c.destination);
  const sync = () => useSound.setState({ blocked: c.state !== 'running' });
  c.addEventListener('statechange', sync);
  sync();
  window.addEventListener('click', unlock);
  window.addEventListener('keydown', unlock);
  return () => {
    window.removeEventListener('click', unlock);
    window.removeEventListener('keydown', unlock);
    c.removeEventListener('statechange', sync);
    if (ctx === c) ctx = out = null;
    void c.close();
  };
}

/** The sound button: the first press unlocks audio, later ones mute and unmute. */
export function toggleSound() {
  const { on, blocked } = useSound.getState();
  const next = blocked ? true : !on;
  unlock();
  useSound.setState({ on: next });
  try {
    localStorage.setItem(KEY, next ? 'on' : 'off');
  } catch {
    /* private mode */
  }
}

/* ---------------- building blocks ---------------- */

interface Note {
  /** Hz, or a [from, to] glide. */
  f: number | [number, number];
  /** Seconds from now. */
  at?: number;
  dur: number;
  type?: OscillatorType;
  vol?: number;
}

/** Quick attack, exponential fade to silence. */
function envelope(c: AudioContext, at: number, dur: number, vol: number) {
  const g = c.createGain();
  g.gain.setValueAtTime(0.0001, at);
  g.gain.exponentialRampToValueAtTime(vol, at + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
  g.connect(out!);
  return g;
}

function tone(c: AudioContext, { f, at = 0, dur, type = 'triangle', vol = 0.3 }: Note) {
  const t = c.currentTime + at;
  const o = c.createOscillator();
  const [from, to] = typeof f === 'number' ? [f, f] : f;
  o.type = type;
  o.frequency.setValueAtTime(from, t);
  if (to !== from) o.frequency.exponentialRampToValueAtTime(to, t + dur);
  o.connect(envelope(c, t, dur, vol));
  o.start(t);
  o.stop(t + dur);
}

/** Filtered noise burst: bolts and the heavy door. */
function thud(c: AudioContext, at: number, dur: number, cutoff: number, vol: number) {
  const t = c.currentTime + at;
  const buf = c.createBuffer(1, Math.ceil(c.sampleRate * dur), c.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  const src = c.createBufferSource();
  src.buffer = buf;
  const lp = c.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.value = cutoff;
  src.connect(lp).connect(envelope(c, t, dur, vol));
  src.start(t);
}

const chord = (c: AudioContext, notes: number[], at: number, step: number, dur: number, vol = 0.25) =>
  notes.forEach((f, i) => tone(c, { f, at: at + i * step, dur, vol }));

/* ---------------- the sounds ---------------- */

const SOUNDS = {
  /** Round starts: low riser into a hit. */
  start(c) {
    tone(c, { f: [90, 360], dur: 0.5, type: 'sawtooth', vol: 0.12 });
    chord(c, [392, 523.25, 783.99], 0.48, 0, 0.5, 0.18);
  },
  /** One per second in the last ten. */
  tick: (c) => tone(c, { f: 1000, dur: 0.07, type: 'square', vol: 0.12 }),
  /** The last three seconds. */
  tickHigh: (c) => tone(c, { f: 1500, dur: 0.14, type: 'square', vol: 0.18 }),
  /** Wrong answer: two-tone klaxon. */
  alarm(c) {
    for (let i = 0; i < 4; i++) tone(c, { f: i % 2 ? 440 : 620, at: i * 0.14, dur: 0.14, type: 'sawtooth', vol: 0.18 });
  },
  /** A team cracks it: bolts slide, the door swings, gold. */
  unlock(c) {
    for (let i = 0; i < 3; i++) thud(c, i * 0.12, 0.08, 1800, 0.5);
    thud(c, 0.4, 0.5, 220, 1);
    chord(c, [523.25, 659.25, 783.99, 1046.5], 0.5, 0.08, 0.6);
  },
  /** Round over and nobody solved it. */
  fail(c) {
    [392, 370, 349, 330].forEach((f, i) => tone(c, { f: i === 3 ? [f, 165] : f, at: i * 0.22, dur: i === 3 ? 0.9 : 0.2, vol: 0.28 }));
  },
  /** Final results. */
  fanfare(c) {
    chord(c, [523.25, 523.25, 523.25], 0, 0.13, 0.12);
    chord(c, [523.25, 659.25, 783.99, 1046.5], 0.42, 0, 1.4, 0.16);
  },
} satisfies Record<string, (c: AudioContext) => void>;

export function play(name: keyof typeof SOUNDS) {
  if (!useSound.getState().on || ctx?.state !== 'running') return;
  SOUNDS[name](ctx);
}
