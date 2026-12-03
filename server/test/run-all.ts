import { readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { run, startServer, stopServer } from './harness';

const dir = path.dirname(fileURLToPath(import.meta.url));
const only = process.argv[2];
const files = readdirSync(dir)
  .filter((f) => f.endsWith('.test.ts') && (!only || f.includes(only)))
  .sort();

let failed = 0;
try {
  await startServer({ MH_TEST: '1' });
  for (const f of files) {
    await import(path.join(dir, f).startsWith('/') ? path.join(dir, f) : `file:///${path.join(dir, f).replace(/\\/g, '/')}`);
    failed += await run(f);
  }
} finally {
  stopServer();
}
console.log(failed ? `\n${failed} test(s) failed` : '\nall tests passed');
process.exit(failed ? 1 : 0);
