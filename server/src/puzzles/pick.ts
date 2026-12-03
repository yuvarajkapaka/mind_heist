import type { ClueCard, PickColor, PickImage, PickShape } from '@shared';
import type { Rng } from '../util/random';
import { pick, secureId, shuffle } from '../util/random';
import type { BasePuzzle, Distribution, PuzzleModule } from './types';

/**
 * Describe & Pick: one player (the describer) sees a secret picture; everyone else sees six
 * near-identical options. The describer talks, the pickers pick. Fully procedural.
 */
export interface PickPuzzle extends BasePuzzle {
  target: PickImage;
  options: { id: string; image: PickImage }[];
  answerId: string;
}

const SHAPES: PickShape[] = ['circle', 'square', 'triangle', 'star', 'ring', 'diamond'];
const COLORS: PickColor[] = ['red', 'blue', 'green', 'yellow', 'purple', 'white'];
const SIZES = ['s', 'm', 'l'] as const;
const BGS: PickImage['bg'][] = ['dark', 'navy', 'plum'];
const TITLES = ['The Forged Painting', 'Gallery Swap', 'Spot the Fake', 'The Collector', 'Night at the Museum'];

const key = (img: PickImage) => JSON.stringify([img.bg, [...img.shapes].sort((a, b) => a.y * 3 + a.x - (b.y * 3 + b.x))]);

function randomImage(rng: Rng): PickImage {
  const cells = shuffle(rng, [0, 1, 2, 3, 4, 5, 6, 7, 8]).slice(0, 3);
  const shapes = shuffle(rng, SHAPES).slice(0, 3);
  const colors = shuffle(rng, COLORS).slice(0, 3);
  return {
    bg: pick(rng, BGS),
    shapes: cells.map((c, i) => ({ shape: shapes[i], color: colors[i], x: c % 3, y: Math.floor(c / 3), size: pick(rng, SIZES) })),
  };
}

/** One small, describable change. */
function mutate(img: PickImage, rng: Rng): PickImage {
  const out: PickImage = structuredClone(img);
  const s = pick(rng, out.shapes);
  const kind = pick(rng, ['color', 'shape', 'pos', 'size', 'swap', 'bg'] as const);
  if (kind === 'color') s.color = pick(rng, COLORS.filter((c) => c !== s.color));
  else if (kind === 'shape') s.shape = pick(rng, SHAPES.filter((x) => x !== s.shape));
  else if (kind === 'size') s.size = pick(rng, SIZES.filter((x) => x !== s.size));
  else if (kind === 'bg') out.bg = pick(rng, BGS.filter((b) => b !== out.bg));
  else if (kind === 'swap') {
    const o = pick(rng, out.shapes.filter((x) => x !== s));
    [s.color, o.color] = [o.color, s.color];
  } else {
    const taken = new Set(out.shapes.map((x) => x.y * 3 + x.x));
    const free = [0, 1, 2, 3, 4, 5, 6, 7, 8].filter((c) => !taken.has(c));
    const c = pick(rng, free);
    s.x = c % 3;
    s.y = Math.floor(c / 3);
  }
  return out;
}

export function generatePick(rng: Rng): PickPuzzle {
  const target = randomImage(rng);
  const seen = new Set([key(target)]);
  const decoys: PickImage[] = [];
  while (decoys.length < 5) {
    const d = mutate(target, rng);
    if (seen.has(key(d))) continue;
    seen.add(key(d));
    decoys.push(d);
  }
  const options = shuffle(rng, [target, ...decoys]).map((image) => ({ id: secureId(4), image }));
  const answerId = options.find((o) => key(o.image) === key(target))!.id;
  return { id: `pick-${secureId(6)}`, title: pick(rng, TITLES), target, options, answerId };
}

export const pickModule: PuzzleModule<PickPuzzle> = {
  type: 'pick',
  create: (_bank, _exclude, rng) => generatePick(rng),
  brief: () => 'One of you sees the real painting. Describe it — shapes, colours, positions. Everyone else picks it out of six fakes.',
  distribute(p, playerIds, rng): Distribution {
    const order = shuffle(rng, playerIds);
    const describer = order[0];
    const clues: Distribution['clues'] = {};
    const inputs: Distribution['inputs'] = {};
    const solo = playerIds.length === 1;
    for (const id of playerIds) {
      if (id === describer) {
        clues[id] = [
          {
            kind: 'image',
            id: 'target',
            heading: 'The real painting',
            image: p.target,
            note: solo ? 'Solo run: match it below yourself.' : "You're the describer. Talk your crew through it — they can't see this.",
          },
        ];
        inputs[id] = solo ? { kind: 'choice', options: p.options } : { kind: 'none', reason: 'Describers describe — your crew picks.' };
      } else {
        const info: ClueCard = {
          kind: 'info',
          id: 'picker',
          heading: 'Picker',
          lines: ['Your describer sees the real painting.', 'Ask about shapes, colours and positions, then pick it below.'],
        };
        clues[id] = [info];
        inputs[id] = { kind: 'choice', options: p.options };
      }
    }
    return { clues, inputs };
  },
  validate: (p, answer) => answer.trim() === p.answerId,
  hints(p) {
    const s = p.target.shapes[0];
    return [`The painting has a ${s.color} ${s.shape}.`, `The background is ${p.target.bg}.`];
  },
  reveal: (p) => ({ answer: 'The real painting', explanation: 'Every fake differed by one small detail.', reveal: { kind: 'image', image: p.target } }),
};
