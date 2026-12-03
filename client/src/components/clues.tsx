import { memo } from 'react';
import type { ClueCard } from '@shared';
import { ScrambleText } from './ScrambleText';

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
    default:
      return <p className="font-mono text-sm text-dim">Unsupported clue</p>;
  }
});
