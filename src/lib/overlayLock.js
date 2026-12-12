import { useEffect, useRef } from 'react';

let lockCount = 0;
let prevHtmlOverflow = '';
let prevBodyOverflow = '';
let prevHtmlOverscroll = '';
let prevBodyOverscroll = '';
let prevBodyPosition = '';
let prevBodyTop = '';
let prevBodyWidth = '';
let prevBodyLeft = '';
let scrollY = 0;

/**
 * Coordinates body scroll locking across multiple overlapping modals, drawers,
 * and lightboxes so opening or dismissing layered overlays never breaks scroll
 * restoration. Optionally invokes `onEscape` when Escape is pressed.
 *
 * On touch devices, `overflow: hidden` on the body is often ignored, so the
 * page behind the overlay can still scroll. To stop that, the body is made
 * `position: fixed` while locked (saving and restoring the scroll offset).
 */
export function useBodyScrollLock(isLocked, onEscape) {
  const onEscapeRef = useRef(onEscape);
  onEscapeRef.current = onEscape;

  useEffect(() => {
    if (!isLocked) return undefined;

    if (lockCount === 0) {
      prevHtmlOverflow = document.documentElement.style.overflow;
      prevBodyOverflow = document.body.style.overflow;
      prevHtmlOverscroll = document.documentElement.style.overscrollBehavior;
      prevBodyOverscroll = document.body.style.overscrollBehavior;
      prevBodyPosition = document.body.style.position;
      prevBodyTop = document.body.style.top;
      prevBodyWidth = document.body.style.width;
      prevBodyLeft = document.body.style.left;
      scrollY = window.scrollY || window.pageYOffset || 0;

      document.documentElement.style.overflow = 'hidden';
      document.body.style.overflow = 'hidden';
      // Phones still rubber-band the page without this, even with overflow hidden.
      document.documentElement.style.overscrollBehavior = 'none';
      document.body.style.overscrollBehavior = 'none';

      // Prevent touch scrolling of the page behind the overlay on iOS/Android.
      document.body.style.position = 'fixed';
      document.body.style.top = `-${scrollY}px`;
      document.body.style.left = '0';
      document.body.style.width = '100%';
    }
    lockCount += 1;

    const handleKeyDown = (e) => {
      if (e.key === 'Escape' && onEscapeRef.current) {
        onEscapeRef.current(e);
      }
    };
    document.addEventListener('keydown', handleKeyDown);

    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      lockCount = Math.max(0, lockCount - 1);
      if (lockCount === 0) {
        document.documentElement.style.overflow = prevHtmlOverflow;
        document.body.style.overflow = prevBodyOverflow;
        document.documentElement.style.overscrollBehavior = prevHtmlOverscroll;
        document.body.style.overscrollBehavior = prevBodyOverscroll;
        document.body.style.position = prevBodyPosition;
        document.body.style.top = prevBodyTop;
        document.body.style.left = prevBodyLeft;
        document.body.style.width = prevBodyWidth;
        window.scrollTo(0, scrollY);
      }
    };
  }, [isLocked]);
}
