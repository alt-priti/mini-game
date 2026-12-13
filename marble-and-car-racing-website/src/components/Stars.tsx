// Full-screen celebration when the player's pick wins.

import { useEffect, useRef } from 'react';
import { startStars } from './stars-fx';

export function Stars({ color }: { color: string }) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    return startStars(canvas, color);
  }, [color]);

  return <canvas ref={ref} data-testid="stars" className="pointer-events-none fixed inset-0 z-10 h-full w-full" />;
}
