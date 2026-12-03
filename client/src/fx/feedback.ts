import { isReduced } from '../state/fx';

/** Haptics where supported (Android). Silently ignored elsewhere. */
export function buzz(pattern: number | number[]) {
  if (isReduced()) return;
  try {
    navigator.vibrate?.(pattern);
  } catch {
    /* ignore */
  }
}
