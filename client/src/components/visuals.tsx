import { Fragment, memo } from 'react';
import type { MapLandmark, PickImage, Quadrant } from '@shared';

/* ---------------- Split Map grid ---------------- */

const COLS = 'ABCDEFGH';
/**
 * 8x8 island grid. As a clue it's cropped to the holder's quarter (real coordinates kept);
 * as an answer it's the full island and a cell picker. Plain DOM grid: cheap and crisp.
 */
export const MapGrid = memo(function MapGrid({
  size,
  landmarks,
  quadrant,
  selected,
  reveal,
  onSelect,
  accent = '#00f0ff',
}: {
  size: number;
  landmarks: MapLandmark[];
  quadrant?: Quadrant;
  selected?: string | null;
  reveal?: string;
  onSelect?: (cell: string) => void;
  accent?: string;
}) {
  const byCell = new Map(landmarks.map((l) => [l.cell, l]));
  const half = size / 2;
  const range = (from: number, n: number) => Array.from({ length: n }, (_, i) => from + i);
  const xs = quadrant ? range(quadrant[1] === 'W' ? 0 : half, half) : range(0, size);
  const ys = quadrant ? range(quadrant[0] === 'N' ? 0 : half, half) : range(0, size);
  return (
    <div
      className={`grid select-none gap-[2px] font-mono text-[0.6rem] text-dim ${quadrant ? 'mx-auto w-full max-w-[13rem]' : ''}`}
      style={{ gridTemplateColumns: `1.1rem repeat(${xs.length}, minmax(0,1fr))` }}
    >
      <span />
      {xs.map((x) => (
        <span key={x} className="text-center">
          {COLS[x]}
        </span>
      ))}
      {ys.map((y) => (
        <Fragment key={y}>
          <span className="grid place-items-center">{y + 1}</span>
          {xs.map((x) => {
            const cell = `${COLS[x]}${y + 1}`;
            const lm = byCell.get(cell);
            const isSel = selected === cell;
            const isReveal = reveal === cell;
            const qColor = (x < half) === (y < half) ? 'bg-[#0f2a33]' : 'bg-[#122433]';
            const cls = `relative grid aspect-square place-items-center rounded-[3px] text-[clamp(0.8rem,3.8vw,1.15rem)] leading-none ${qColor} ${isReveal ? 'ring-2 ring-gold' : ''}`;
            const content = (
              <>
                {lm && <span title={lm.name}>{lm.icon}</span>}
                {isSel && <span className="absolute inset-0 rounded-[3px]" style={{ boxShadow: `inset 0 0 0 2px ${accent}`, background: `${accent}33` }} />}
                {isReveal && <span className="absolute inset-0 grid place-items-center text-base">💰</span>}
              </>
            );
            return onSelect ? (
              <button key={cell} type="button" className={cls} onClick={() => onSelect(cell)} aria-label={`Cell ${cell}${lm ? `, ${lm.name}` : ''}`} aria-pressed={isSel}>
                {content}
              </button>
            ) : (
              <span key={cell} className={cls} aria-label={lm ? `${lm.name} at ${cell}` : undefined}>
                {content}
              </span>
            );
          })}
        </Fragment>
      ))}
    </div>
  );
});

/* ---------------- Describe & Pick painting ---------------- */

export const PICK_COLORS: Record<string, string> = {
  red: '#ff4d6d',
  blue: '#3d8bff',
  green: '#3dff8a',
  yellow: '#ffd23d',
  purple: '#b06bff',
  white: '#f2f2f2',
};
const BG: Record<PickImage['bg'], string> = { dark: '#111118', navy: '#0d1b3d', plum: '#2a1033' };
const R = { s: 15, m: 23, l: 31 };

function star(cx: number, cy: number, r: number) {
  const pts: string[] = [];
  for (let i = 0; i < 10; i++) {
    const a = (Math.PI / 5) * i - Math.PI / 2;
    const rr = i % 2 ? r * 0.45 : r;
    pts.push(`${(cx + Math.cos(a) * rr).toFixed(1)},${(cy + Math.sin(a) * rr).toFixed(1)}`);
  }
  return pts.join(' ');
}

export const Painting = memo(function Painting({ image, className = '' }: { image: PickImage; className?: string }) {
  return (
    <svg viewBox="0 0 300 300" className={`block aspect-square w-full rounded-xl ${className}`} role="img" aria-label="painting">
      <rect width="300" height="300" rx="14" fill={BG[image.bg]} />
      <rect x="6" y="6" width="288" height="288" rx="10" fill="none" stroke="#ffffff22" strokeWidth="2" />
      {image.shapes.map((s, i) => {
        const cx = 50 + s.x * 100;
        const cy = 50 + s.y * 100;
        const r = R[s.size];
        const fill = PICK_COLORS[s.color];
        switch (s.shape) {
          case 'circle':
            return <circle key={i} cx={cx} cy={cy} r={r} fill={fill} />;
          case 'ring':
            return <circle key={i} cx={cx} cy={cy} r={r - 4} fill="none" stroke={fill} strokeWidth="9" />;
          case 'square':
            return <rect key={i} x={cx - r} y={cy - r} width={r * 2} height={r * 2} rx="3" fill={fill} />;
          case 'diamond':
            return <polygon key={i} points={`${cx},${cy - r * 1.2} ${cx + r * 1.2},${cy} ${cx},${cy + r * 1.2} ${cx - r * 1.2},${cy}`} fill={fill} />;
          case 'triangle':
            return <polygon key={i} points={`${cx},${cy - r * 1.15} ${cx + r * 1.15},${cy + r * 0.9} ${cx - r * 1.15},${cy + r * 0.9}`} fill={fill} />;
          case 'star':
            return <polygon key={i} points={star(cx, cy, r * 1.25)} fill={fill} />;
        }
      })}
    </svg>
  );
});
