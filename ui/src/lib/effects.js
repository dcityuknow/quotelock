import { useEffect, useRef, useState } from 'react';

/** Cards light up under the pointer: each .glass gets the pointer position as CSS variables. */
export function useSpotlight() {
  useEffect(() => {
    const move = e => {
      const card = e.target.closest?.('.glass, .attack');
      if (!card) return;
      const box = card.getBoundingClientRect();
      card.style.setProperty('--mx', `${e.clientX - box.left}px`);
      card.style.setProperty('--my', `${e.clientY - box.top}px`);
    };
    addEventListener('pointermove', move, { passive: true });
    return () => removeEventListener('pointermove', move);
  }, []);
}

/** Counts from the previous number to the new one. */
export function useCountUp(target, ms = 700) {
  const [value, setValue] = useState(target), from = useRef(Number(target) || 0);
  useEffect(() => {
    if (target == null || matchMedia('(prefers-reduced-motion: reduce)').matches) return setValue(target);
    const start = from.current, end = Number(target), t0 = performance.now();
    let frame = requestAnimationFrame(function step(now) {
      const k = Math.min(1, (now - t0) / ms), v = start + (end - start) * (1 - (1 - k) ** 3);
      from.current = v;
      setValue(k < 1 ? Math.round(v) : target);
      if (k < 1) frame = requestAnimationFrame(step);
    });
    return () => cancelAnimationFrame(frame);
  }, [target, ms]);
  return value;
}
