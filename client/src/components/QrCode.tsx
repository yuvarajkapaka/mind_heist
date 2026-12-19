import { memo, useMemo } from 'react';
import { encode } from 'uqr';

/** Dark-on-white whatever the theme, with the standard 4-module quiet zone: phone cameras need both. */
export const QrCode = memo(function QrCode({ text, label, className = '' }: { text: string; label: string; className?: string }) {
  const { size, path } = useMemo(() => {
    const qr = encode(text, { ecc: 'M', border: 4 });
    let d = '';
    qr.data.forEach((row, y) => row.forEach((on, x) => on && (d += `M${x} ${y}h1v1h-1z`)));
    return { size: qr.size, path: d };
  }, [text]);
  return (
    <svg viewBox={`0 0 ${size} ${size}`} role="img" aria-label={label} shapeRendering="crispEdges" className={`rounded-2xl bg-white ${className}`}>
      <path d={path} fill="#07070c" />
    </svg>
  );
});
