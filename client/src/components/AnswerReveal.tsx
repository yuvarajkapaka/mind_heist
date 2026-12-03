import { memo } from 'react';
import { m } from 'motion/react';
import type { RoundEndPayload } from '@shared';
import { Reels } from './RoomCode';
import { MapGrid, Painting } from './visuals';

/** Shows the correct answer in the style of its puzzle type. */
export const AnswerReveal = memo(function AnswerReveal({ result }: { result: RoundEndPayload }) {
  if (result.type === 'vault') {
    return <Reels value={result.answer} alphabet="0123456789" color="text-gold" className="text-[clamp(2.6rem,14vw,4rem)]" delay={0.3} />;
  }
  const rv = result.reveal;
  if (rv?.kind === 'cell') {
    return (
      <m.div initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }} transition={{ delay: 0.3 }} className="flex w-full max-w-[17rem] flex-col items-center gap-2">
        <MapGrid size={rv.size} landmarks={[]} reveal={rv.cell} />
        <p className="font-display text-2xl text-gold">💰 {rv.cell}</p>
      </m.div>
    );
  }
  if (rv?.kind === 'image') {
    return (
      <m.div initial={{ opacity: 0, rotateY: 90 }} animate={{ opacity: 1, rotateY: 0 }} transition={{ delay: 0.3, type: 'spring', stiffness: 120, damping: 14 }} className="w-40">
        <Painting image={rv.image} />
      </m.div>
    );
  }
  return (
    <m.p
      initial={{ opacity: 0, scale: 0.8 }}
      animate={{ opacity: 1, scale: 1 }}
      transition={{ delay: 0.3, type: 'spring', stiffness: 200, damping: 16 }}
      className="text-center font-display text-3xl uppercase text-gold"
      style={{ textShadow: '0 0 24px rgba(255,201,74,.45)' }}
    >
      {result.answer}
    </m.p>
  );
});
