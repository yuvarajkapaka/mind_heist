import { isReduced } from '../state/fx';
import { emit } from './particles';

/** Loaded on demand (dynamic import) the first time someone solves — keeps it out of the main bundle. */

const GOLD = ['#ffc94a', '#ffe08a', '#fff3c4'];
const NEON = ['#00f0ff', '#ff2bd6', '#ffc94a', '#7cff6b'];

/** Correct answer: vault-unlock overlay + particle burst. */
export function burstCelebration() {
  vaultUnlock();
  if (isReduced()) return;
  const x = innerWidth / 2;
  const y = innerHeight * 0.42;
  emit({ count: 70, x, y, speed: [180, 620], life: [0.6, 1.3], size: [2, 5], drag: 0.92, gravity: 380, colors: [...GOLD, '#00f0ff'] });
  emit({ count: 36, x, y, shape: 'spark', speed: [400, 900], life: [0.35, 0.7], size: [4, 9], drag: 0.97, colors: GOLD });
}

/** Final scoreboard: confetti curtain from the top edge. */
export function confetti(amount = 1) {
  if (isReduced()) return;
  const n = Math.round(150 * amount);
  emit({
    count: n,
    x: innerWidth / 2,
    y: -20,
    width: innerWidth,
    angle: Math.PI / 2,
    spread: 0.9,
    speed: [80, 260],
    life: [2.4, 4],
    size: [6, 11],
    gravity: 220,
    drag: 0.6,
    colors: NEON,
    shape: 'rect',
  });
}

/**
 * A vault dial spins, the bolts retract, "UNLOCKED" stamps in. Pure DOM + WAAPI
 * (transform/opacity only); the node removes itself when done.
 */
function vaultUnlock() {
  const reduced = isReduced();
  const root = document.createElement('div');
  root.setAttribute('aria-hidden', 'true');
  root.style.cssText = 'position:fixed;inset:0;z-index:54;pointer-events:none;display:grid;place-items:center';
  root.innerHTML = `
    <div data-dial style="position:relative;width:min(56vw,15rem);aspect-ratio:1;">
      <svg viewBox="0 0 200 200" style="position:absolute;inset:0;width:100%;height:100%">
        <circle cx="100" cy="100" r="92" fill="rgba(7,7,12,.82)" stroke="#ffc94a" stroke-width="6"/>
        <circle cx="100" cy="100" r="70" fill="none" stroke="rgba(255,201,74,.35)" stroke-width="2" stroke-dasharray="4 7"/>
        <g data-wheel style="transform-origin:100px 100px">
          ${[0, 60, 120].map((a) => `<rect x="96" y="22" width="8" height="156" rx="4" fill="#ffc94a" transform="rotate(${a} 100 100)"/>`).join('')}
          <circle cx="100" cy="100" r="20" fill="#ffc94a"/>
        </g>
      </svg>
      ${[0, 90, 180, 270]
        .map(
          (a) =>
            `<div data-bolt style="position:absolute;left:50%;top:50%;width:16%;height:6%;margin:-3% 0 0 -8%;border-radius:4px;background:#ffc94a;transform:rotate(${a}deg) translateX(330%)"></div>`,
        )
        .join('')}
    </div>
    <div data-stamp style="position:absolute;font-family:Unbounded,sans-serif;font-weight:800;font-size:clamp(1.6rem,9vw,3rem);color:#ffc94a;letter-spacing:.08em;text-shadow:0 0 30px rgba(255,201,74,.6);opacity:0">UNLOCKED</div>`;
  document.body.appendChild(root);

  const dial = root.querySelector<HTMLElement>('[data-dial]')!;
  const wheel = root.querySelector<SVGGElement>('[data-wheel]')!;
  const stamp = root.querySelector<HTMLElement>('[data-stamp]')!;
  const total = reduced ? 1100 : 1700;

  dial.animate(
    reduced
      ? [{ opacity: 0 }, { opacity: 1, offset: 0.2 }, { opacity: 1, offset: 0.6 }, { opacity: 0 }]
      : [
          { opacity: 0, transform: 'scale(.6)' },
          { opacity: 1, transform: 'scale(1)', offset: 0.18 },
          { opacity: 1, transform: 'scale(1)', offset: 0.62 },
          { opacity: 0, transform: 'scale(1.35)' },
        ],
    { duration: total, easing: 'cubic-bezier(.2,.8,.2,1)', fill: 'forwards' },
  );
  if (!reduced) {
    wheel.animate([{ transform: 'rotate(0deg)' }, { transform: 'rotate(-200deg)', offset: 0.5 }, { transform: 'rotate(-180deg)' }], {
      duration: total * 0.55,
      delay: 120,
      easing: 'cubic-bezier(.3,.7,.2,1)',
      fill: 'forwards',
    });
    root.querySelectorAll<HTMLElement>('[data-bolt]').forEach((b) => {
      const base = b.style.transform.replace(/translateX\([^)]*\)/, '');
      b.animate([{ transform: `${base} translateX(330%)` }, { transform: `${base} translateX(150%)` }], {
        duration: 260,
        delay: total * 0.42,
        easing: 'ease-in',
        fill: 'forwards',
      });
    });
  }
  stamp.animate(
    reduced
      ? [{ opacity: 0 }, { opacity: 1, offset: 0.3 }, { opacity: 1, offset: 0.7 }, { opacity: 0 }]
      : [
          { opacity: 0, transform: 'scale(2.2) rotate(-8deg)' },
          { opacity: 1, transform: 'scale(1) rotate(-8deg)', offset: 0.25 },
          { opacity: 1, transform: 'scale(1) rotate(-8deg)', offset: 0.75 },
          { opacity: 0, transform: 'scale(.9) rotate(-8deg)' },
        ],
    { duration: total * 0.6, delay: total * 0.45, easing: 'cubic-bezier(.2,.8,.2,1)', fill: 'forwards' },
  ).onfinish = () => root.remove();
}
