import { useEffect } from 'react';

/**
 * Keep the screen on while `active`. A sleeping phone drops its websocket, and after a while its seat.
 * The browser releases the lock whenever the page is hidden, so take it again on return. Some browsers
 * refuse until the user has touched the page, so retry on the next tap. No-op where unsupported.
 */
export function useWakeLock(active: boolean) {
  useEffect(() => {
    if (!active || !('wakeLock' in navigator)) return;
    let lock: WakeLockSentinel | null = null;
    let pending = false;
    let done = false;

    const acquire = async () => {
      if (done || pending || (lock && !lock.released) || document.visibilityState !== 'visible') return;
      pending = true;
      try {
        const got = await navigator.wakeLock.request('screen');
        if (done) void got.release();
        else lock = got;
      } catch {
        /* refused (no tap yet, battery saver): the listeners below try again */
      } finally {
        pending = false;
      }
    };

    void acquire();
    document.addEventListener('visibilitychange', acquire);
    document.addEventListener('pointerup', acquire);
    return () => {
      done = true;
      document.removeEventListener('visibilitychange', acquire);
      document.removeEventListener('pointerup', acquire);
      void lock?.release();
    };
  }, [active]);
}
