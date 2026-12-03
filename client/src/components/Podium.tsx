import { m } from 'motion/react';
import type { FinalStanding } from '@shared';
import { CountUp } from './Scoreboard';

const PODIUM = [
  { place: 1, h: 'h-36', bigH: 'h-[38vh]', order: 'order-2', delay: 0.9, medal: '🥇' },
  { place: 2, h: 'h-28', bigH: 'h-[28vh]', order: 'order-1', delay: 0.5, medal: '🥈' },
  { place: 3, h: 'h-20', bigH: 'h-[19vh]', order: 'order-3', delay: 0.2, medal: '🥉' },
];

/** Podium blocks rise (translateY) from below, 3rd -> 2nd -> 1st. */
export function Podium({ standings, big }: { standings: FinalStanding[]; big?: boolean }) {
  return (
    <div className={`mx-auto grid w-full items-end gap-2 overflow-hidden pt-4 ${standings.length >= 3 ? 'grid-cols-3' : big ? 'max-w-[50vw] grid-cols-2' : 'max-w-[16rem] grid-cols-2'}`}>
      {PODIUM.filter((p) => standings[p.place - 1]).map(({ place, h, bigH, order, delay, medal }) => {
        const s = standings[place - 1];
        return (
          <div key={place} className={`flex flex-col items-center gap-2 ${order}`}>
            <m.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: delay + 0.5 }} className="text-center">
              <div className={big ? 'text-6xl' : 'text-2xl'}>{medal}</div>
              <div className={big ? 'max-w-[22vw] truncate font-display text-3xl' : 'max-w-[6.5rem] truncate font-display text-xs'} style={{ color: s.color }}>
                {s.name}
              </div>
              <CountUp to={s.score} delay={(delay + 0.5) * 1000} className={big ? 'font-mono text-3xl font-bold' : 'font-mono text-sm font-bold'} />
            </m.div>
            <m.div
              className={`w-full ${big ? bigH : h} rounded-t-xl border-x border-t`}
              style={{ background: `linear-gradient(180deg, ${s.color}55, ${s.color}08)`, borderColor: `${s.color}88` }}
              initial={{ y: '110%' }}
              animate={{ y: 0 }}
              transition={{ delay, type: 'spring', stiffness: 140, damping: 18 }}
            >
              <div className="pt-2 text-center font-display text-3xl text-white/80">{place}</div>
            </m.div>
          </div>
        );
      })}
    </div>
  );
}
