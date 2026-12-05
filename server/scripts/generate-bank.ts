/**
 * Regenerates the procedurally-built parts of the JSON puzzle bank with fixed seeds,
 * so the output is reproducible. Hand-written puzzles are kept at the front.
 *   npm run bank:generate -w server
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { mulberry32 } from '../src/util/random';
import { checkVault, generateVault, type VaultPuzzle } from '../src/puzzles/vault';
import { checkMap, generateMap, type MapPuzzle } from '../src/puzzles/map';
import type { RiddlePuzzle } from '../src/puzzles/riddle';
import type { OddPuzzle } from '../src/puzzles/odd';
import { CATEGORY_WORDS, generateLetterRiddles, generateOdd } from './bank-extra';

const dataDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../src/puzzles/data');
const TARGET = 1000;
/** Extra titles beyond the hand-picked ones: '<place> <thing>' combos, deterministic order. */
function moreTitles(base: string[], places: string[], things: string[]): string[] {
  if (places.length * things.length + base.length < TARGET) throw new Error('not enough title combos');
  const out = [...base];
  const seen = new Set(base);
  for (let i = 0; out.length < TARGET; i++) {
    const t = `${places[i % places.length]} ${things[Math.floor(i / places.length) % things.length]}`;
    if (!seen.has(t)) {
      out.push(t);
      seen.add(t);
    }
  }
  return out;
}
const write = (file: string, data: unknown) => writeFileSync(path.join(dataDir, file), JSON.stringify(data, null, 2) + '\n');

/* ---------- Vault ---------- */
const VAULT_BASE = [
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
const VAULT_TITLES = moreTitles(
  VAULT_BASE,
  ['Midnight', 'Harbor', 'Velvet', 'Iron', 'Crystal', 'Neon', 'Marble', 'Glacier', 'Copper', 'Obsidian', 'Sapphire', 'Desert', 'Skyline', 'Monte Carlo', 'Tokyo', 'Zurich', 'Cairo', 'Vienna', 'Havana', 'Arctic', 'Riviera', 'Bayou', 'Kremlin', 'Shanghai', 'Dubai', 'Vegas', 'Lisbon', 'Prague', 'Istanbul', 'Bombay', 'Sterling', 'Onyx', 'Phantom', 'Silent', 'Golden', 'Shadow', 'Ivory', 'Scarlet', 'Emerald', 'Cobalt', 'Platinum', 'Rogue', 'Royal', 'Imperial', 'Baron', 'Duchess', 'Admiral', 'Cardinal', 'Senator', 'Tycoon'],
  ['Strongbox', 'Lockbox', 'Safe', 'Deposit Box', 'Cash Cage', 'Panic Room', 'Bullion Room', 'Wall Safe', 'Floor Safe', 'Cipher Lock', 'Treasury', 'Ledger Room', 'Coin Vault', 'Gem Locker', 'Reserve', 'Combination Safe', 'Time Lock', 'Bunker', 'Lockup', 'Strongroom', 'Chest', 'Coffer', 'Cash Box', 'Jewel Safe', 'Archive', 'Depository', 'Escrow', 'Locker', 'Sealed Room'],
);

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
const MAP_BASE = [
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
const MAP_TITLES = moreTitles(
  MAP_BASE,
  ['Blackbeard', 'Mermaid', 'Kraken', 'Doubloon', 'Hurricane', 'Shipwreck', 'Coconut', 'Jolly Roger', 'Sabre', 'Seagull', 'Barnacle', 'Galleon', 'Tortuga', 'Starfish', 'Thunder', 'Sunken', 'Emerald', 'Scurvy', 'Pearl', 'Compass', 'Cannonball', 'Plank', 'Rum', 'Spyglass', 'Treasure', 'Buccaneer', 'Corsair', 'Lobster', 'Turtle', 'Mango', 'Pelican', 'Hammerhead', 'Marooned', 'Silver', 'Bones', 'Lantern', 'Anchor', 'Parrot', 'Cutthroat', 'Privateer', 'Mutineer', 'Davy Jones', 'Siren', 'Monsoon', 'Typhoon', 'Moonlit', 'Bootleg', 'Crimson'],
  ['Isle', 'Cove', 'Key', 'Reef', 'Bay', 'Atoll', 'Lagoon', 'Point', 'Sands', 'Island', 'Shoal', 'Harbour', 'Bluff', 'Cay', 'Inlet', 'Rock', 'Shore', 'Strand', 'Peninsula', 'Haven', 'Creek', 'Isles', 'Grotto', 'Spit', 'Beach', 'Keys', 'Sound'],
);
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

/* ---------- Riddles & Odd One Out: hand-written first, then generated ---------- */
const readList = <T extends { id: string }>(file: string): T[] =>
  (JSON.parse(readFileSync(path.join(dataDir, file), 'utf8')) as T[]).filter((p) => !p.id.includes('-gen-'));

const riddles = readList<RiddlePuzzle>('riddle.json');
const letterRiddles = generateLetterRiddles(mulberry32(7000), riddles, CATEGORY_WORDS);
write('riddle.json', [...riddles, ...letterRiddles]);
console.log(`riddle.json: ${riddles.length} hand-written + ${letterRiddles.length} letter riddles`);

const odds = readList<OddPuzzle>('odd.json');
const genOdds = generateOdd(mulberry32(9000), TARGET - odds.length, odds);
write('odd.json', [...odds, ...genOdds]);
console.log(`odd.json: ${odds.length} hand-written + ${genOdds.length} generated`);
