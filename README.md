# MIND HEIST

A real-time multiplayer party puzzle game played on phones. Each round a puzzle is split into clue pieces. **Every player sees only their own clue**, so the crew has to talk to crack it before the clock runs out.

- **3–5 players:** one crew against the clock.
- **6–30 players:** several crews of 3–5 race each other on the same puzzle.
- **Puzzle types:** 🔐 Vault Code · 🧩 Broken Riddle · 🗺 Split Map · 🃏 Odd One Out · 🖼 Describe & Pick
- **Big Screen mode** (`/screen/ROOM`) for a TV or projector: room code, live team progress, results and the podium.

The server is the only authority. Full puzzles and answers never leave it: each client gets only its own clue cards, and the answer arrives only in the round-end payload.

## Stack

| | |
|---|---|
| Client | React 19 · Vite · TypeScript · Tailwind v4 · Motion (LazyMotion) · Zustand · raw WebGL shader background |
| Server | Node ≥ 20 · Express · Socket.io · zod validation · token-bucket rate limits |
| Shared | `shared/` holds the TypeScript types, socket event contracts and constants (imported as `@shared`) |
| Storage | In-memory rooms behind an async `RoomStore` interface (Redis-swappable); JSON puzzle bank behind a `PuzzleBank` interface (Mongo-ready) |

```
client/   React app (screens are lazy chunks; fx/ = shader, particles, effects)
server/   game server (game/ = rooms + rounds, puzzles/ = one module per type, puzzles/data/ = puzzle bank)
shared/   types + events + constants used by both
```

## Setup

```bash
npm install          # installs both workspaces
npm run dev          # server on :3001 + client on :5173 (Vite proxies /socket.io to the server)
```

Open http://localhost:5173.

Other scripts:

```bash
npm test                          # server integration tests (spawns a real server, drives socket.io clients)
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
   - Enter a wrong answer: the whole team is locked out for 10 s.
   - Buy a hint: it costs points and every teammate sees it.
   - Use 2+ manual teams to race.

## Testing on real phones (same Wi-Fi)

1. Run `npm run dev`. Vite prints a **Network** URL such as `http://192.168.1.23:5173` (the dev script runs Vite with `--host`).
2. Open that URL on each phone. Only Vite's port is needed, because it proxies the websocket to the game server.
3. If phones can't connect, allow Node through the computer's firewall for private networks.

Tilt parallax on iOS asks for motion permission the first time you tap **Create** or **Join**.

## Deploy

Socket.io needs a long-lived process, so the server can't run on a serverless host.

### Easiest: one Render service (recommended for playing with friends)

`render.yaml` builds the client **and** the server, and the server serves the game pages itself. You get one URL to share and need no environment variables.

1. Sign in at [render.com](https://render.com) with GitHub.
2. **New → Blueprint** → pick this repo → **Apply**.
3. Wait for the first build (~3–5 min). Open `https://mind-heist-xxxx.onrender.com`, create a room and send friends the link (or the 4-letter code).

The free plan sleeps after ~15 min with no visitors. The next visit takes ~30–60 s to wake it, and sleeping or redeploying ends any game in progress.

### Split: client on Vercel, server on Render / Railway

Use this if you want the client on a CDN.

- **Server (Render or Railway).** Build with `npm ci && npm run build -w server` and start with `npm start`. Health check: `/health`. Set `CLIENT_ORIGIN=https://your-app.vercel.app` (comma-separate several origins).
- **Client (Vercel).** Root directory `client`; `client/vercel.json` sets the build, the SPA rewrite for `/screen/:code` and cache headers. Env: `VITE_SERVER_URL=https://your-server.onrender.com`.

### Any Node host

Run `npm ci && npm run build && npm start`. `PORT` is read from the environment.

### Scaling notes

- Rooms live in memory, so a restart or redeploy ends live games. Free Render instances also sleep when idle.
- Run **one** server instance, or swap `MemoryRoomStore` for a Redis implementation and add `@socket.io/redis-adapter` before scaling out. Round timers would then need a single owner per room.

## Performance budget

- **Home initial JS:** ~106 KB gzipped (`index` + `Home`; CSS 8 KB). Every other screen, the shader, Motion's layout features and the particle system load lazily.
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
