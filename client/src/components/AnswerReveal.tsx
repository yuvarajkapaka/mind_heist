import { memo } from 'react';
import { m } from 'motion/react';
import type { RoundEndPayload } from '@shared';
import { Reels } from './RoomCode';

/** Shows the correct answer in the style of its puzzle type. */
export const AnswerReveal = memo(function AnswerReveal({ result }: { result: RoundEndPayload }) {
  if (result.type === 'vault') {
    return <Reels value={result.answer} alphabet="0123456789" color="text-gold" className="text-[clamp(2.6rem,14vw,4rem)]" delay={0.3} />;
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
