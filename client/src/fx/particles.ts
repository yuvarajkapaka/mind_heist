/**
 * Pooled 2D-canvas particle system.
 * - Fixed-size pool (MAX) in typed arrays: zero allocation per frame, hard cap on cost.
 * - The canvas is created on first use, the rAF loop runs only while particles are alive,
 *   and the canvas is removed from the DOM shortly after the last one dies.
 */
const MAX = 220;

const px = new Float32Array(MAX);
const py = new Float32Array(MAX);
const vx = new Float32Array(MAX);
const vy = new Float32Array(MAX);
const life = new Float32Array(MAX); // remaining seconds; <=0 = free slot
const maxLife = new Float32Array(MAX);
const size = new Float32Array(MAX);
const rot = new Float32Array(MAX);
const vr = new Float32Array(MAX);
const grav = new Float32Array(MAX);
const drag = new Float32Array(MAX);
const color = new Uint8Array(MAX);
const shape = new Uint8Array(MAX); // 0 dot, 1 rect (confetti), 2 spark (streak)

let palette: string[] = [];
let canvas: HTMLCanvasElement | null = null;
let ctx: CanvasRenderingContext2D | null = null;
let raf = 0;
let last = 0;
let alive = 0;
let removeTimer = 0;
let dpr = 1;

function ensureCanvas() {
  clearTimeout(removeTimer);
  if (canvas) return;
  canvas = document.createElement('canvas');
  canvas.setAttribute('aria-hidden', 'true');
  canvas.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;pointer-events:none;z-index:55';
  document.body.appendChild(canvas);
  ctx = canvas.getContext('2d');
  resize();
  window.addEventListener('resize', resize);
}

function resize() {
  if (!canvas) return;
  dpr = Math.min(window.devicePixelRatio || 1, 1.5);
  canvas.width = Math.round(innerWidth * dpr);
  canvas.height = Math.round(innerHeight * dpr);
}

function teardown() {
  window.removeEventListener('resize', resize);
  canvas?.remove();
  canvas = null;
  ctx = null;
}

function colorIndex(c: string) {
  let i = palette.indexOf(c);
  if (i < 0) {
    palette.push(c);
    i = palette.length - 1;
    if (palette.length > 32) palette = palette.slice(-32);
  }
  return i;
}

export interface EmitOptions {
  count: number;
  x: number; // css px
  y: number;
  /** radians; default full circle */
  angle?: number;
  spread?: number;
  speed: [number, number]; // px/s
  life: [number, number]; // s
  size: [number, number]; // px
  gravity?: number; // px/s^2
  drag?: number; // 0..1 per second
  colors: string[];
  shape?: 'dot' | 'rect' | 'spark';
  /** spawn area (for confetti from the top edge) */
  width?: number;
}

const rand = (a: number, b: number) => a + Math.random() * (b - a);

export function emit(o: EmitOptions) {
  ensureCanvas();
  const sh = o.shape === 'rect' ? 1 : o.shape === 'spark' ? 2 : 0;
  const ci = o.colors.map(colorIndex);
  let spawned = 0;
  for (let i = 0; i < MAX && spawned < o.count; i++) {
    if (life[i] > 0) continue;
    const a = (o.angle ?? 0) + (o.spread ?? Math.PI * 2) * (Math.random() - 0.5);
    const s = rand(o.speed[0], o.speed[1]);
    px[i] = o.x + (o.width ? (Math.random() - 0.5) * o.width : 0);
    py[i] = o.y;
    vx[i] = Math.cos(a) * s;
    vy[i] = Math.sin(a) * s;
    life[i] = maxLife[i] = rand(o.life[0], o.life[1]);
    size[i] = rand(o.size[0], o.size[1]);
    rot[i] = Math.random() * Math.PI;
    vr[i] = rand(-8, 8);
    grav[i] = o.gravity ?? 0;
    drag[i] = o.drag ?? 0.9;
    color[i] = ci[spawned % ci.length];
    shape[i] = sh;
    spawned++;
    alive++;
  }
  if (!raf) {
    last = performance.now();
    raf = requestAnimationFrame(tick);
  }
}

function tick(now: number) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  const c = ctx!;
  c.setTransform(1, 0, 0, 1, 0, 0);
  c.clearRect(0, 0, canvas!.width, canvas!.height);
  c.setTransform(dpr, 0, 0, dpr, 0, 0);
  alive = 0;
  for (let i = 0; i < MAX; i++) {
    if (life[i] <= 0) continue;
    life[i] -= dt;
    if (life[i] <= 0) continue;
    alive++;
    const k = Math.pow(1 - drag[i], dt);
    vx[i] *= k;
    vy[i] = vy[i] * k + grav[i] * dt;
    px[i] += vx[i] * dt;
    py[i] += vy[i] * dt;
    rot[i] += vr[i] * dt;
    const t = life[i] / maxLife[i];
    c.globalAlpha = t < 0.3 ? t / 0.3 : 1;
    c.fillStyle = palette[color[i]] ?? '#fff';
    const s = size[i];
    if (shape[i] === 0) {
      c.beginPath();
      c.arc(px[i], py[i], s * (0.4 + 0.6 * t), 0, Math.PI * 2);
      c.fill();
    } else if (shape[i] === 1) {
      c.save();
      c.translate(px[i], py[i]);
      c.rotate(rot[i]);
      c.fillRect(-s / 2, -s / 4, s, (s / 2) * Math.abs(Math.cos(rot[i] * 1.7)) + 1);
      c.restore();
    } else {
      c.save();
      c.translate(px[i], py[i]);
      c.rotate(Math.atan2(vy[i], vx[i]));
      c.fillRect(-s * 2, -1, s * 2, 2);
      c.restore();
    }
  }
  c.globalAlpha = 1;
  if (alive > 0 && !document.hidden) {
    raf = requestAnimationFrame(tick);
  } else {
    raf = 0;
    life.fill(0);
    alive = 0;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.clearRect(0, 0, canvas!.width, canvas!.height);
    removeTimer = window.setTimeout(teardown, 2000);
  }
}
