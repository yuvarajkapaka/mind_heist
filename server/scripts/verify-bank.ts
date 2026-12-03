/**
 * Verifies every puzzle in the JSON bank:
 *  - Vault: exactly one code satisfies the clues, and no clue is redundant.
 *  - Split Map: exactly one treasure cell, no redundant clue, clues point at other players' quarters.
 *  - Riddle / Odd One Out: structural checks.
 *   npm run bank:verify -w server
 */
import { JsonPuzzleBank } from '../src/puzzles/JsonPuzzleBank';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { checkVault, type VaultPuzzle } from '../src/puzzles/vault';
import { checkMap, type MapPuzzle } from '../src/puzzles/map';
import { checkRiddle, type RiddlePuzzle } from '../src/puzzles/riddle';
import { checkOdd, type OddPuzzle } from '../src/puzzles/odd';

export async function verifyBank(): Promise<{ counts: Record<string, number>; errors: string[] }> {
  const bank = new JsonPuzzleBank(path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../src/puzzles/data'));
  await bank.init();
  const errors: string[] = [];
  const run = <T extends { id: string }>(type: 'vault' | 'map' | 'riddle' | 'odd', check: (p: T) => string | null) => {
    const list = bank.byType<T>(type);
    const ids = new Set<string>();
    for (const p of list) {
      if (ids.has(p.id)) errors.push(`${type}: duplicate id ${p.id}`);
      ids.add(p.id);
      const e = check(p);
      if (e) errors.push(e);
    }
    return list.length;
  };
  const counts = {
    vault: run<VaultPuzzle>('vault', checkVault),
    map: run<MapPuzzle>('map', checkMap),
    riddle: run<RiddlePuzzle>('riddle', checkRiddle),
    odd: run<OddPuzzle>('odd', checkOdd),
  };
  return { counts, errors };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  const { counts, errors } = await verifyBank();
  console.log(counts);
  if (errors.length) {
    console.error(errors.join('\n'));
    process.exit(1);
  }
  console.log('bank OK');
}
