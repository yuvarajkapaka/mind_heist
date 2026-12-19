# MIND HEIST

A real-time multiplayer party puzzle game played on phones. Each round a puzzle is split into clue pieces. **Every player sees only their own clue**, so the crew has to talk to crack it before the clock runs out.

- **3–5 players:** one crew against the clock.
- **6–30 players:** several crews of 3–5 race each other on the same puzzle.
- **Puzzle types:** 🔐 Vault Code · 🧩 Broken Riddle · 🗺 Split Map · 🃏 Odd One Out · 🖼 Describe & Pick
- **Big Screen mode** (`/screen/ROOM`) for a TV or projector: QR code to join, live team progress, sound effects, results and the podium.

The server is the only authority. Full puzzles and answers never leave it: each client gets only its own clue cards, and the answer arrives only in the round-end payload.

## Stack

| | |
|---|---|
| Client | React 19 · Vite · TypeScript · Tailwind v4 · Motion (LazyMotion) · Zustand · raw WebGL shader background · tiny WebSocket client (`shared/src/miniSocket.ts`) |
| Server | Node ≥ 20 · Express · `ws` · zod validation · token-bucket rate limits — or a Cloudflare Worker + Durable Object running the same game code |
| Shared | `shared/` holds the TypeScript types, socket event contracts, the wire protocol and constants (imported as `@shared`) |
| Storage | In-memory rooms behind an async `RoomStore` interface (Redis-swappable); JSON puzzle bank behind a `PuzzleBank` interface (Mongo-ready) |

```
client/   React app (screens are lazy chunks; fx/ = shader, particles, effects)
server/   game server (game/ = rooms + rounds, puzzles/ = one module per type, puzzles/data/ = puzzle bank,
          net/hub.ts = socket rooms/acks over any WebSocket, cf/ = Cloudflare Worker + Durable Object)
shared/   types + events + constants used by both
```

## Setup

```bash
npm install          # installs both workspaces
npm run dev          # server on :3001 + client on :5173 (Vite proxies the /ws websocket to the server)
```

Open http://localhost:5173.

Other scripts:

```bash
npm test                          # server integration tests (spawns a real server, drives websocket clients; Node >= 22)
npm run typecheck                 # server + client
npm run build                     # server -> server/dist, client -> client/dist
npm start                         # production server; also serves client/dist when it exists
npm run bank:verify -w server     # check every bank puzzle is solvable, unique and has no redundant clues
npm run bank:generate -w server   # regenerate vault/map entries from seeds
```

## Testing with 3+ browser tabs (one machine)

Each tab keeps its own identity (sessionStorage), so ordinary tabs act as separate players.

1. Tab 1: enter a name → **Create room**. Note the 4-letter code.
2. Tabs 2 and 3: open `http://localhost:5173/?room=CODE` (the code is pre-filled) → **Join**.
3. Optional tab 4: open `http://localhost:5173/screen/CODE` for the Big Screen.
4. In tab 1 (the host), open **Heist setup**: rounds, timer, puzzle types, auto/manual teams. Then **Start heist**.
5. Things to try:
   - Refresh a player tab mid-round: it rejoins and gets its own clue back.
   - Enter a wrong answer: it costs 100 points and locks the whole team out (10 s, then 20 s, then 30 s each).
   - Buy a hint: it costs points and every teammate sees it.
   - Use 2+ manual teams to race.

## Testing on real phones (same Wi-Fi)

1. Run `npm run dev`. Vite prints a **Network** URL such as `http://192.168.1.23:5173` (the dev script runs Vite with `--host`).
2. Open that URL on each phone. Only Vite's port is needed, because it proxies the websocket to the game server.
3. If phones can't connect, allow Node through the computer's firewall for private networks.

Tilt parallax on iOS asks for motion permission the first time you tap **Create** or **Join**.

## Realtime protocol

Clients talk to the server over one plain WebSocket at `/ws`. Frames are small JSON arrays (`shared/src/wire.ts`): events, acks, and a 20 s heartbeat so dead phone connections are noticed. `server/src/net/hub.ts` provides socket.io-style rooms, `to()` and acks on top, so the game code is transport-agnostic. The same protocol is served by Node (`ws`) and by the Cloudflare Durable Object.

## Deploy

The game needs a long-lived process (or a Durable Object) for its websockets and round timers.

### Cloudflare: Worker + Durable Object (recommended, free, never sleeps)

`wrangler.jsonc` deploys one Worker that serves `client/dist` as static assets and routes `/ws` to a single Durable Object (`GameHub`) running the game. Rooms are also written to the object's storage, so a game survives the object being evicted (everyone's phone asleep) or a redeploy; players rejoin with their clue.

From the dashboard (auto-deploys on push):
1. Cloudflare dashboard → **Workers & Pages → Create → Import a repository** → pick this repo.
2. Build command: `npm run build -w client`. Deploy command: `npx wrangler deploy`. Root directory: `/`.
3. Deploy, then open `https://play.<your-subdomain>.workers.dev` (the Worker is named `play` in `wrangler.jsonc`; the subdomain is your account's workers.dev subdomain, changeable under Workers & Pages → Account details).

From your terminal:
```bash
npx wrangler login
npm ci && npm run build -w client
npx wrangler deploy
```

Local Cloudflare run: `npm run build -w client && npx wrangler dev`. Run the test suite against it with `MH_URL=http://127.0.0.1:8787 npm test` (start wrangler with `--compatibility-flags nodejs_compat --var MH_TEST:1` for the short test timers).

The free plan is plenty for friends: SQLite-backed Durable Objects are included, and the object is billed only while someone is connected.

### One Render service

`render.yaml` builds the client **and** the server, and the server serves the game pages itself. You get one URL to share and need no environment variables.

1. Sign in at [render.com](https://render.com) with GitHub.
2. **New → Blueprint** → pick this repo → **Apply**.
3. Wait for the first build (~3–5 min). Open `https://mind-heist-xxxx.onrender.com`, create a room and send friends the link (or the 4-letter code).

The free plan sleeps after ~15 min with no visitors. The next visit takes ~30–60 s to wake it, and sleeping or redeploying ends any game in progress.

### Split: client on Vercel, server on Render / Railway

Use this if you want the client on a CDN.

- **Server (Render or Railway).** Build with `npm ci && npm run build -w server` and start with `npm start`. Health check: `/health`. Set `CLIENT_ORIGIN=https://your-app.vercel.app` (comma-separate several origins); other origins can't open the websocket.
- **Client (Vercel).** Root directory `client`; `client/vercel.json` sets the build, the SPA rewrite for `/screen/:code` and cache headers. Env: `VITE_SERVER_URL=https://your-server.onrender.com`.

### Any Node host

Run `npm ci && npm run build && npm start`. `PORT` is read from the environment.

### Scaling notes

- **Node:** rooms live in memory, so a restart or redeploy ends live games. Free Render instances also sleep when idle. Run **one** instance; scaling out needs a shared `RoomStore` (e.g. Redis), a pub/sub fan-out for `hub.to()`, and a single owner per room for round timers.
- **Cloudflare:** all rooms share one Durable Object (one single-threaded process, like the Node server), which comfortably handles many concurrent party games. For very large scale, shard rooms across objects by room code.

## Performance budget

- **Home initial JS:** ~95 KB gzipped (`index` + `Home`; CSS 8 KB). Every other screen, the shader, Motion's layout features and the particle system load lazily.
- **Animation:** transform/opacity only.
  - The timer ring is a pure CSS rotation.
  - Scramble and count-up text write `textContent` from rAF, with no React renders.
- **Shader:** a single full-screen draw.
  - Rendered at reduced resolution with a DPR cap (1 on mobile, 1.5 on desktop).
  - Paused when the tab is hidden or while the mobile keyboard is open.
  - An FPS probe drops it high → low → static (a CSS gradient); the tier is remembered per session.
- **Particles:** one pooled canvas, capped at 220 particles, typed arrays, no per-frame allocation. The canvas exists only while particles are alive.
- **`prefers-reduced-motion`:**
  - Respected by Motion (`reducedMotion="user"`), the shader (slow, no parallax), vault doors (skipped), particles and confetti (off), and the unlock overlay (fade only).
- **Network and state:**
  - Minimal diff events (e.g. `team_progress` for one team).
  - Typing pings throttled to one per 2 s.
  - Zustand with narrow selectors.

## Adding a puzzle type

1. Add the id to `PUZZLE_TYPES` / `PUZZLE_META` in `shared/src/types.ts`. Add new clue or answer shapes to the `ClueCard` / `AnswerSpec` unions if needed.
2. Create `server/src/puzzles/<type>.ts` implementing `PuzzleModule`:
   - `create`
   - `brief`
   - `distribute` (deal clue cards and the answer input per player)
   - `validate`
   - `hints`
   - `reveal`
3. Register it in `server/src/puzzles/registry.ts`. Optionally add `server/src/puzzles/data/<type>.json`.
4. Render any new card or input kinds in `client/src/components/clues.tsx` / `answers.tsx`.
