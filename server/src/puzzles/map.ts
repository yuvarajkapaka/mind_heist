import type { ClueCard, MapLandmark, Quadrant } from '@shared';
import type { Rng } from '../util/random';
import { pick, randInt, shuffle } from '../util/random';
import { pickUnused, sameInput, spreadPieces, type BasePuzzle, type PuzzleModule } from './types';

/* ------------------------------------------------------------------ *
 * Split Map: an 8x8 island, columns A–H (west→east), rows 1–8 (north→south).
 * Each player sees ONE quadrant's landmarks plus one clue; clues refer to
 * landmarks in OTHER quadrants, so the crew must combine maps.
 * ------------------------------------------------------------------ */

export const SIZE = 8;
const COLS = 'ABCDEFGH';
export const QUADS: Quadrant[] = ['NW', 'NE', 'SW', 'SE'];
const QUAD_NAME: Record<Quadrant, string> = { NW: 'north-west', NE: 'north-east', SW: 'south-west', SE: 'south-east' };

export type MapRule =
  | { t: 'colOffset'; lm: string; dx: number } // col = lm.col + dx  (dx=0: same column)
  | { t: 'rowOffset'; lm: string; dy: number } // row = lm.row + dy  (dy=0: same row)
  | { t: 'dist'; lm: string; d: number } // manhattan distance
  | { t: 'dir'; lm: string; dir: 'N' | 'S' | 'E' | 'W' } // strictly north/south/east/west of
  | { t: 'quad'; q: Quadrant; not?: boolean };

export interface MapLandmarkData extends MapLandmark {
  id: string;
}

export interface MapPuzzle extends BasePuzzle {
  treasure: string;
  landmarks: MapLandmarkData[];
  /** clue[i] is handed out with quadrant QUADS[i]. */
  clues: MapRule[];
}

export const toXY = (cell: string) => ({ x: COLS.indexOf(cell[0]), y: Number(cell.slice(1)) - 1 });
export const toCell = (x: number, y: number) => `${COLS[x]}${y + 1}`;
export const quadOf = (x: number, y: number): Quadrant => (`${y < SIZE / 2 ? 'N' : 'S'}${x < SIZE / 2 ? 'W' : 'E'}` as Quadrant);

function holds(r: MapRule, x: number, y: number, lms: Map<string, MapLandmarkData>): boolean {
  if (r.t === 'quad') return (quadOf(x, y) === r.q) !== !!r.not;
  const l = lms.get(r.lm);
  if (!l) return false;
  const p = toXY(l.cell);
  switch (r.t) {
    case 'colOffset':
      return x === p.x + r.dx;
    case 'rowOffset':
      return y === p.y + r.dy;
    case 'dist':
      return Math.abs(x - p.x) + Math.abs(y - p.y) === r.d;
    case 'dir':
      return r.dir === 'N' ? y < p.y : r.dir === 'S' ? y > p.y : r.dir === 'E' ? x > p.x : x < p.x;
  }
}

export function solveMap(p: Pick<MapPuzzle, 'landmarks'>, rules: MapRule[]): string[] {
  const lms = new Map(p.landmarks.map((l) => [l.id, l]));
  const occupied = new Set(p.landmarks.map((l) => l.cell));
  const out: string[] = [];
  for (let y = 0; y < SIZE; y++)
    for (let x = 0; x < SIZE; x++) {
      const c = toCell(x, y);
      if (!occupied.has(c) && rules.every((r) => holds(r, x, y, lms))) out.push(c);
    }
  return out;
}

export function checkMap(p: MapPuzzle): string | null {
  const sols = solveMap(p, p.clues);
  if (sols.length !== 1 || sols[0] !== p.treasure) return `${p.id}: solutions ${sols.join(',') || 'none'}`;
  for (let i = 0; i < p.clues.length; i++) {
    if (solveMap(p, p.clues.filter((_, j) => j !== i)).length === 1) return `${p.id}: clue ${i + 1} redundant`;
    const r = p.clues[i];
    if (r.t !== 'quad') {
      const lm = p.landmarks.find((l) => l.id === r.lm)!;
      const { x, y } = toXY(lm.cell);
      if (quadOf(x, y) === QUADS[i]) return `${p.id}: clue ${i + 1} references its own quadrant`;
    }
  }
  return null;
}

const n = (k: number, unit: string) => `${k} ${unit}${k === 1 ? '' : 's'}`;
export function mapRuleText(r: MapRule, p: MapPuzzle): string {
  if (r.t === 'quad') return r.not ? `The treasure is NOT in the ${QUAD_NAME[r.q]} quarter.` : `The treasure is in the ${QUAD_NAME[r.q]} quarter.`;
  const l = p.landmarks.find((x) => x.id === r.lm)!;
  const L = `the ${l.icon} ${l.name}`;
  switch (r.t) {
    case 'colOffset':
      return r.dx === 0 ? `The treasure is in the same column as ${L}.` : `The treasure is exactly ${n(Math.abs(r.dx), 'column')} ${r.dx > 0 ? 'east' : 'west'} of ${L}.`;
    case 'rowOffset':
      return r.dy === 0 ? `The treasure is in the same row as ${L}.` : `The treasure is exactly ${n(Math.abs(r.dy), 'row')} ${r.dy > 0 ? 'south' : 'north'} of ${L}.`;
    case 'dist':
      return `The treasure is exactly ${n(r.d, 'step')} from ${L} (no diagonals).`;
    case 'dir':
      return `The treasure is somewhere ${{ N: 'north', S: 'south', E: 'east', W: 'west' }[r.dir]} of ${L}.`;
  }
}

/* ---------------- generator ---------------- */

export const LANDMARK_POOL: { icon: string; name: string }[] = [
  { icon: '🌴', name: 'Palm' },
  { icon: '🗿', name: 'Statue' },
  { icon: '⛲', name: 'Fountain' },
  { icon: '🛖', name: 'Hut' },
  { icon: '🌋', name: 'Volcano' },
  { icon: '⚓', name: 'Anchor' },
  { icon: '🦴', name: 'Bones' },
  { icon: '🍄', name: 'Mushroom' },
  { icon: '🪨', name: 'Boulder' },
  { icon: '🔥', name: 'Campfire' },
  { icon: '🐊', name: 'Croc' },
  { icon: '🌵', name: 'Cactus' },
  { icon: '⛺', name: 'Tent' },
  { icon: '🗼', name: 'Tower' },
  { icon: '🦜', name: 'Parrot' },
  { icon: '💀', name: 'Skull' },
];

function candidates(t: { x: number; y: number }, lms: MapLandmarkData[], exclude: Quadrant, rng: Rng): MapRule[] {
  const out: MapRule[] = [];
  for (const l of lms) {
    const p = toXY(l.cell);
    if (quadOf(p.x, p.y) === exclude) continue;
    out.push({ t: 'colOffset', lm: l.id, dx: t.x - p.x });
    out.push({ t: 'rowOffset', lm: l.id, dy: t.y - p.y });
    const d = Math.abs(t.x - p.x) + Math.abs(t.y - p.y);
    if (d >= 2) out.push({ t: 'dist', lm: l.id, d });
    if (t.y < p.y) out.push({ t: 'dir', lm: l.id, dir: 'N' });
    if (t.y > p.y) out.push({ t: 'dir', lm: l.id, dir: 'S' });
    if (t.x > p.x) out.push({ t: 'dir', lm: l.id, dir: 'E' });
    if (t.x < p.x) out.push({ t: 'dir', lm: l.id, dir: 'W' });
  }
  const tq = quadOf(t.x, t.y);
  out.push({ t: 'quad', q: tq });
  for (const q of QUADS) if (q !== tq) out.push({ t: 'quad', q, not: true });
  return shuffle(rng, out);
}

export function generateMap(rng: Rng, id: string, title: string): MapPuzzle | null {
  for (let attempt = 0; attempt < 300; attempt++) {
    const t = { x: randInt(rng, 0, SIZE - 1), y: randInt(rng, 0, SIZE - 1) };
    const used = new Set([toCell(t.x, t.y)]);
    const icons = shuffle(rng, LANDMARK_POOL).slice(0, 8);
    const landmarks: MapLandmarkData[] = [];
    QUADS.forEach((q, qi) => {
      const x0 = q.endsWith('W') ? 0 : SIZE / 2;
      const y0 = q.startsWith('N') ? 0 : SIZE / 2;
      for (let k = 0; k < 2; k++) {
        let cell: string;
        do cell = toCell(x0 + randInt(rng, 0, 3), y0 + randInt(rng, 0, 3));
        while (used.has(cell));
        used.add(cell);
        const ic = icons[qi * 2 + k];
        landmarks.push({ id: ic.name.toLowerCase(), cell, icon: ic.icon, name: ic.name });
      }
    });
    const pools = QUADS.map((q) => candidates(t, landmarks, q, rng));
    for (let tries = 0; tries < 400; tries++) {
      const clues = pools.map((pool) => pick(rng, pool));
      // at most one landmark-free "quarter" clue, and every clue distinct
      if (clues.filter((c) => c.t === 'quad').length > 1) continue;
      if (new Set(clues.map((c) => JSON.stringify(c))).size < 4) continue;
      const p: MapPuzzle = { id, title, treasure: toCell(t.x, t.y), landmarks, clues };
      if (!checkMap(p)) return p;
    }
  }
  return null;
}

/* ---------------- module ---------------- */

export const mapModule: PuzzleModule<MapPuzzle> = {
  type: 'map',
  create(bank, exclude, rng) {
    return pickUnused(bank.byType<MapPuzzle>('map'), exclude, rng) ?? generateMap(rng, `map-gen-${Math.floor(rng() * 1e9)}`, 'Uncharted Isle')!;
  },
  brief: () => 'Each of you holds one quarter of the island map and one clue. Combine them and tap the treasure cell.',
  distribute(p, playerIds, rng) {
    const pieces: ClueCard[] = QUADS.map((q, i) => ({
      kind: 'map',
      id: `q${i}`,
      heading: `${QUAD_NAME[q]} quarter`,
      quadrant: q,
      size: SIZE,
      landmarks: p.landmarks
        .filter((l) => {
          const { x, y } = toXY(l.cell);
          return quadOf(x, y) === q;
        })
        .map(({ cell, icon, name }) => ({ cell, icon, name })),
      note: mapRuleText(p.clues[i], p),
    }));
    return { clues: spreadPieces(pieces, playerIds, rng), inputs: sameInput(playerIds, { kind: 'cell', size: SIZE }) };
  },
  validate: (p, answer) => answer.trim().toUpperCase().replace(/\s+/g, '') === p.treasure,
  hints(p) {
    const { x, y } = toXY(p.treasure);
    return [`The treasure is in the ${QUAD_NAME[quadOf(x, y)]} quarter.`, `The treasure is in column ${COLS[x]}.`];
  },
  reveal: (p) => ({
    answer: p.treasure,
    explanation: p.clues.map((c) => mapRuleText(c, p)).join(' '),
    reveal: { kind: 'cell', cell: p.treasure, size: SIZE },
  }),
};
