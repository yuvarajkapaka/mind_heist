import { spawn, type ChildProcess } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { WS_PATH, type ClientToServerEvents, type ServerToClientEvents } from '@shared';
import { MiniSocket } from '../../shared/src/miniSocket';

export type TestClient = MiniSocket<ServerToClientEvents, ClientToServerEvents> & { log: { ev: string; data: unknown }[] };

/** Base URL of the server under test (MH_URL lets the suite run against `wrangler dev`). */
export let BASE = '';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export let PORT = 0;
let proc: ChildProcess | null = null;

export async function startServer(env: Record<string, string> = {}): Promise<void> {
  if (process.env.MH_URL) {
    BASE = process.env.MH_URL.replace(/^http/, 'ws');
    return;
  }
  PORT = 4100 + Math.floor(Math.random() * 800);
  BASE = `ws://localhost:${PORT}`;
  proc = spawn(process.execPath, ['--import', 'tsx', 'src/index.ts'], {
    cwd: root,
    env: { ...process.env, PORT: String(PORT), ...env },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  proc.stderr!.on('data', (d) => process.stderr.write(`[server] ${d}`));
  await new Promise<void>((resolve, reject) => {
    const t = setTimeout(() => reject(new Error('server did not start')), 20_000);
    proc!.stdout!.on('data', (d: Buffer) => {
      if (process.env.VERBOSE) process.stdout.write(`[server] ${d}`);
      if (d.toString().includes('MIND HEIST server')) {
        clearTimeout(t);
        resolve();
      }
    });
    proc!.on('exit', (c) => reject(new Error(`server exited ${c}`)));
  });
}

export function stopServer() {
  proc?.kill();
  proc = null;
}

const clients: TestClient[] = [];

export async function client(): Promise<TestClient> {
  const s = new MiniSocket(`${BASE}${WS_PATH}`, { reconnection: false }) as TestClient;
  s.log = [];
  s.onAny((ev, data) => s.log.push({ ev, data }));
  clients.push(s);
  await new Promise<void>((res, rej) => {
    s.once('connect', () => res());
    s.once('connect_error', rej as never);
  });
  return s;
}

export function closeAll() {
  for (const c of clients.splice(0)) c.disconnect();
}

/** emitWithAck with a timeout. */
export async function ask<R = any>(s: TestClient, ev: keyof ClientToServerEvents, ...args: unknown[]): Promise<R> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return (s.timeout(4000) as any).emitWithAck(ev, ...args);
}

/** Resolve with the next event of this name (or one already logged after `since`). */
export function next<T = any>(s: TestClient, ev: keyof ServerToClientEvents, pred: (d: T) => boolean = () => true, ms = 4000): Promise<T> {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => {
      s.off(ev, h as never);
      reject(new Error(`timeout waiting for ${String(ev)}`));
    }, ms);
    const h = (d: T) => {
      if (!pred(d)) return;
      clearTimeout(t);
      s.off(ev, h as never);
      resolve(d);
    };
    s.on(ev, h as never);
  });
}

export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

type Test = { name: string; fn: () => Promise<void> };
const tests: Test[] = [];
export function test(name: string, fn: () => Promise<void>) {
  tests.push({ name, fn });
}

export async function run(suite: string) {
  let failed = 0;
  console.log(`\n▶ ${suite}`);
  for (const t of tests.splice(0)) {
    const t0 = Date.now();
    try {
      await t.fn();
      console.log(`  ✔ ${t.name} (${Date.now() - t0}ms)`);
    } catch (e) {
      failed++;
      console.log(`  ✘ ${t.name}\n    ${(e as Error).stack?.split('\n').slice(0, 4).join('\n    ')}`);
    } finally {
      closeAll();
    }
  }
  return failed;
}
