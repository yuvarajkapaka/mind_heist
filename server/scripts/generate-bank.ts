/**
 * Regenerates the procedurally-built parts of the JSON puzzle bank with fixed seeds,
 * so the output is reproducible. Hand-written puzzles are kept at the front.
 *   npm run bank:generate -w server
 */
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { mulberry32 } from '../src/util/random';
import { checkVault, generateVault, type VaultPuzzle } from '../src/puzzles/vault';
import { checkMap, generateMap, type MapPuzzle } from '../src/puzzles/map';

const dataDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../src/puzzles/data');
const write = (file: string, data: unknown) => writeFileSync(path.join(dataDir, file), JSON.stringify(data, null, 2) + '\n');

/* ---------- Vault ---------- */
const VAULT_TITLES = [
  'The Bank Job',
  'Casino Royale Safe',
  'Museum After Dark',
  'Penthouse Panic Room',
  'Diamond District',
  'Train Car 9',
  'Lighthouse Lockbox',
  'Embassy Archive',
  'Gold Reserve Sub-level',
  'Orbital Deposit Box',
  'Chess Club Strongbox',
  'Opera House Vault',
];

const vault: VaultPuzzle[] = [
  {
    id: 'vault-001',
    title: VAULT_TITLES[0],
    code: '2391',
    clues: [
      { text: 'The 2nd digit is 3.', rules: [{ t: 'digit', pos: 1, val: 3 }] },
      { text: 'The 1st digit is double the last digit.', rules: [{ t: 'mul', a: 0, b: 3, k: 2 }] },
      {
        text: 'The last digit is odd, and the 3rd digit is the biggest in the code.',
        rules: [
          { t: 'parity', pos: 3, odd: true },
          { t: 'max', pos: 2 },
        ],
      },
      { text: 'All four digits add up to 15.', rules: [{ t: 'sum', total: 15 }] },
    ],
  },
];
for (let i = 1, seed = 1000; vault.length < VAULT_TITLES.length; seed++) {
  const p = generateVault(mulberry32(seed), `vault-${String(i + 1).padStart(3, '0')}`, VAULT_TITLES[i]);
  if (!p) continue;
  vault.push(p);
  i++;
}
for (const p of vault) {
  const err = checkVault(p);
  if (err) throw new Error(err);
}
write('vault.json', vault);
console.log(`vault.json: ${vault.length} puzzles`);

/* ---------- Split Map ---------- */
const MAP_TITLES = [
  'Skull Cove',
  'Parrot Atoll',
  'Smuggler Sands',
  'Volcano Key',
  'Crocodile Creek',
  'Mutiny Reef',
  'Lantern Isle',
  'Rumrunner Bay',
  'Coral Crown',
  'Ghost Lagoon',
  'Driftwood Spit',
  'Cutlass Point',
];
const maps: MapPuzzle[] = [];
for (let i = 0, seed = 5000; maps.length < MAP_TITLES.length; seed++) {
  const p = generateMap(mulberry32(seed), `map-${String(i + 1).padStart(3, '0')}`, MAP_TITLES[i]);
  if (!p) continue;
  const err = checkMap(p);
  if (err) throw new Error(err);
  maps.push(p);
  i++;
}
write('map.json', maps);
console.log(`map.json: ${maps.length} puzzles`);
