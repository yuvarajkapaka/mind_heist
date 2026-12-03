import { memo, useEffect, useRef, useState, type FormEvent } from 'react';
import { m } from 'motion/react';
import { LIMITS } from '@shared';
import { useGame } from '../state/game';
import { useFx } from '../state/fx';
import { sendChat, sendTyping } from '../net/client';

/** Team-only chat. Messages arrive as single events; typing pings are throttled client + server side. */
export const Chat = memo(function Chat({ accent }: { accent: string }) {
  const chat = useGame((s) => s.chat);
  const me = useGame((s) => s.me);
  const [text, setText] = useState('');
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = listRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [chat.length]);

  const send = (e: FormEvent) => {
    e.preventDefault();
    const t = text.trim();
    if (!t) return;
    sendChat(t);
    setText('');
  };

  // Mobile: while the keyboard is up the background isn't visible anyway — pause the shader.
  const coarse = typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches;
  const setPaused = useFx((s) => s.setPaused);
  useEffect(() => () => setPaused(false), [setPaused]);

  return (
    <div className="flex h-full min-h-0 flex-col gap-2">
      <div ref={listRef} className="flex min-h-[9rem] flex-1 flex-col gap-1.5 overflow-y-auto overscroll-contain pr-1" aria-live="polite">
        {chat.length === 0 && <p className="m-auto max-w-[16rem] text-center font-mono text-xs text-dim">Read your clue out loud — or type it here. Only your team can see this.</p>}
        {chat.map((msg) =>
          msg.from === 'system' ? (
            <p key={msg.id} className="self-center rounded-full bg-white/5 px-3 py-1 text-center font-mono text-[0.68rem] text-dim">
              {msg.text}
            </p>
          ) : (
            <m.div
              key={msg.id}
              initial={{ opacity: 0, y: 8, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              className={`max-w-[85%] rounded-2xl px-3 py-2 text-sm ${msg.from === me ? 'self-end rounded-br-sm text-ink' : 'self-start rounded-bl-sm border border-line bg-ink-3/90'}`}
              style={msg.from === me ? { background: accent } : undefined}
            >
              {msg.from !== me && <span className="block font-mono text-[0.65rem] text-dim">{msg.name}</span>}
              <span className="break-words">{msg.text}</span>
            </m.div>
          ),
        )}
      </div>
      <TypingLine />
      <form onSubmit={send} className="flex gap-2">
        <input
          className="field h-12 flex-1 py-0"
          value={text}
          maxLength={LIMITS.CHAT_MAX}
          onChange={(e) => {
            setText(e.target.value);
            if (e.target.value) sendTyping();
          }}
          onFocus={() => coarse && setPaused(true)}
          onBlur={() => setPaused(false)}
          placeholder="Message your crew…"
          enterKeyHint="send"
          aria-label="Team chat message"
        />
        <m.button whileTap={{ scale: 0.9 }} type="submit" className="h-12 w-12 shrink-0 rounded-xl font-bold text-ink" style={{ background: accent }} aria-label="Send">
          ➤
        </m.button>
      </form>
    </div>
  );
});

function TypingLine() {
  const typing = useGame((s) => s.typing);
  const players = useGame((s) => s.players);
  const [, force] = useState(0);
  const now = Date.now();
  const names = Object.entries(typing)
    .filter(([, t]) => now - t < 3500)
    .map(([id]) => players[id]?.name)
    .filter(Boolean);
  useEffect(() => {
    if (!names.length) return;
    const t = setTimeout(() => force((x) => x + 1), 3600);
    return () => clearTimeout(t);
  });
  return (
    <div className="h-4 font-mono text-[0.68rem] text-dim">
      {names.length > 0 && (
        <>
          {names.join(', ')} {names.length > 1 ? 'are' : 'is'} typing
          {[0, 1, 2].map((i) => (
            <span key={i} className="inline-block" style={{ animation: `typing-dot 1s ${i * 0.15}s infinite` }}>
              .
            </span>
          ))}
        </>
      )}
    </div>
  );
}
