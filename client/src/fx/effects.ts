import { isReduced } from '../state/fx';

/**
 * One-shot screen effects. Implemented with WAAPI on transform/opacity only and short-lived
 * DOM nodes that remove themselves. Particles/vault-unlock are layered on in fx/celebrate.
 */

function shake(el: HTMLElement | null, strength: number, ms: number) {
  if (!el || isReduced()) return;
  const s = strength;
  el.animate(
    [0, -s, s, -s * 0.7, s * 0.7, -s * 0.3, 0].map((x, i) => ({ transform: `translate3d(${x}px, ${i % 2 ? s * 0.25 : 0}px, 0)` })),
    { duration: ms, easing: 'ease-out' },
  );
}

function flash(color: string, ms: number, glitch: boolean) {
  const el = document.createElement('div');
  el.setAttribute('aria-hidden', 'true');
  el.style.cssText = `position:fixed;inset:0;z-index:45;pointer-events:none;background:${color};mix-blend-mode:screen;`;
  if (glitch && !isReduced()) {
    // a few offset slices for the "glitch" feel
    for (let i = 0; i < 4; i++) {
      const s = document.createElement('div');
      const top = 10 + Math.random() * 75;
      s.style.cssText = `position:absolute;left:0;right:0;top:${top}%;height:${2 + Math.random() * 5}%;background:${color};opacity:.9`;
      s.animate([{ transform: 'translateX(-8%)' }, { transform: 'translateX(6%)' }, { transform: 'translateX(-3%)' }, { transform: 'translateX(0)' }], {
        duration: ms * 0.6,
        easing: 'steps(4)',
      });
      el.appendChild(s);
    }
  }
  document.body.appendChild(el);
  el.animate([{ opacity: 0 }, { opacity: 1, offset: 0.12 }, { opacity: 0.3, offset: 0.3 }, { opacity: 0.8, offset: 0.4 }, { opacity: 0 }], {
    duration: ms,
    easing: 'ease-out',
  }).onfinish = () => el.remove();
}

export function alarm(el: HTMLElement | null) {
  flash('rgba(255,40,80,.35)', 550, true);
  shake(el, 12, 420);
}

export function celebrate(el: HTMLElement | null) {
  flash('rgba(255,201,74,.35)', 900, false);
  shake(el, 7, 380);
  void import('./celebrate').then((m) => m.burstCelebration());
}
