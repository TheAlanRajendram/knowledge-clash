import { useEffect } from 'react';

interface WakeLockSentinelLike {
  release: () => Promise<void>;
}

export function useWakeLock(active: boolean) {
  useEffect(() => {
    if (!active || typeof navigator === 'undefined') return;
    const nav = navigator as Navigator & {
      wakeLock?: { request: (type: 'screen') => Promise<WakeLockSentinelLike> };
    };
    if (!nav.wakeLock) return;

    let sentinel: WakeLockSentinelLike | null = null;
    let cancelled = false;

    async function request() {
      try {
        if (!nav.wakeLock || cancelled || document.visibilityState !== 'visible') return;
        sentinel = await nav.wakeLock.request('screen');
      } catch {
        // Silently ignore unsupported or denied wake lock requests
      }
    }

    function onVisibility() {
      if (document.visibilityState === 'visible') request();
    }

    request();
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', onVisibility);
      sentinel?.release().catch(() => {});
    };
  }, [active]);
}
