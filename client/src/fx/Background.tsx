import { useEffect, useRef } from 'react';
import { startShader } from './shader';

/** Lazy-loaded so the shader never blocks first paint; the CSS gradient in index.html shows until it fades in. */
export default function Background() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => (ref.current ? startShader(ref.current) : undefined), []);
  return (
    <canvas
      ref={ref}
      aria-hidden
      className="pointer-events-none fixed inset-0 z-0 h-full w-full"
      style={{ opacity: 0, transition: 'opacity 1.2s ease' }}
    />
  );
}
