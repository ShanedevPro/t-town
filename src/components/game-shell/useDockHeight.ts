import { useLayoutEffect, useRef } from 'react';

/** Reserve the dock's actual height when wrapping or browser text sizing makes it taller. */
export function useDockHeight() {
  const dockRef = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    const dock = dockRef.current;
    const frame = dock?.closest<HTMLElement>('.webgame-viewport-frame');
    if (!dock || !frame) return;
    const update = () => {
      frame.style.setProperty('--ttown-dock-height', `${dock.offsetHeight}px`);
    };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(dock);
    return () => {
      observer.disconnect();
      frame.style.removeProperty('--ttown-dock-height');
    };
  }, []);
  return dockRef;
}
