// Copies the JSON puzzle bank next to the bundled server so dist/ is self-contained.
import { cpSync } from 'node:fs';
cpSync(new URL('../src/puzzles/data', import.meta.url), new URL('../dist/data', import.meta.url), { recursive: true });
console.log('copied puzzle bank -> dist/data');
