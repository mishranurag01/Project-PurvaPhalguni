import { useEffect, type RefObject } from 'react';

const DEFAULT_ROOT_MARGIN = '256px 0px';

/**
 * Pauses CSS animations owned by one visual region while it is safely outside
 * the viewport. animation-play-state preserves the current phase on resume.
 */
export function useOffscreenAnimationPause<T extends HTMLElement>(
  ref: RefObject<T | null>,
  reducedMotion = false,
  rootMargin = DEFAULT_ROOT_MARGIN,
) {
  useEffect(() => {
    const owner = ref.current;
    if (!owner) return;
    if (reducedMotion) {
      delete owner.dataset.animationPaused;
      return;
    }

    let nearViewport = true;
    const sync = () => {
      owner.dataset.animationPaused = String(
        document.visibilityState === 'hidden' || !nearViewport,
      );
    };

    document.addEventListener('visibilitychange', sync);
    if (!('IntersectionObserver' in window)) {
      sync();
      return () => {
        document.removeEventListener('visibilitychange', sync);
        delete owner.dataset.animationPaused;
      };
    }

    const observer = new IntersectionObserver(([entry]) => {
      nearViewport = entry?.isIntersecting ?? true;
      sync();
    }, { rootMargin, threshold: 0 });
    observer.observe(owner);

    return () => {
      observer.disconnect();
      document.removeEventListener('visibilitychange', sync);
      delete owner.dataset.animationPaused;
    };
  }, [reducedMotion, ref, rootMargin]);
}
