import { memo } from 'react';
import { m } from 'motion/react';
import type { ClueCard } from '@shared';
import { ScrambleText } from './ScrambleText';
import { MapGrid, Painting } from './visuals';

/** Renders the body of a clue card by kind. Each puzzle type's visuals live here. */
export const ClueBody = memo(function ClueBody({ card, decryptDelay }: { card: ClueCard; decryptDelay: number }) {
  switch (card.kind) {
    case 'text':
    case 'info':
      return (
        <div className="flex flex-col gap-2">
          {card.lines.map((l, i) => (
            <p key={i} className={`font-mono leading-relaxed ${card.kind === 'text' ? 'text-[1.05rem] text-fg' : 'text-sm text-dim'}`}>
              <ScrambleText text={l} delay={decryptDelay + i * 250} duration={Math.min(1400, 300 + l.length * 18)} />
            </p>
          ))}
        </div>
      );
    case 'map':
      return (
        <div className="flex flex-col gap-3">
          <MapGrid size={card.size} landmarks={card.landmarks} quadrant={card.quadrant} />
          <p className="font-mono text-[0.95rem] leading-relaxed text-fg">
            <ScrambleText text={card.note} delay={decryptDelay} duration={1200} />
          </p>
        </div>
      );
    case 'items':
      return (
        <ul className="grid grid-cols-3 gap-2">
          {card.items.map((it, i) => (
            <m.li
              key={it}
              initial={{ opacity: 0, y: 10, rotate: -4 }}
              animate={{ opacity: 1, y: 0, rotate: 0 }}
              transition={{ delay: decryptDelay / 1000 + i * 0.12, type: 'spring', stiffness: 300, damping: 18 }}
              className="grid min-h-16 place-items-center rounded-xl border border-line bg-ink/70 px-1 py-3 text-center font-mono text-sm font-bold text-fg"
            >
              {it}
            </m.li>
          ))}
        </ul>
      );
    case 'image':
      return (
        <div className="flex flex-col gap-2">
          <Painting image={card.image} className="mx-auto max-w-[15rem]" />
          <p className="font-mono text-xs text-dim">{card.note}</p>
        </div>
      );
  }
});
