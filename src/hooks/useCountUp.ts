import { useEffect, useRef, useState } from 'react';
import * as Reanimated from 'react-native-reanimated';

// Test mocks of Reanimated may leave this out; then motion is simply on.
const useReducedMotion: () => boolean = Reanimated.useReducedMotion ?? (() => false);

const DURATION_MS = 600;

/**
 * A number that counts up to `target` once when a screen opens, then follows it exactly.
 * Off when the phone asks for reduced motion.
 */
export function useCountUp(target: number): number {
  const reduced = useReducedMotion();
  const [value, setValue] = useState(reduced ? target : 0);
  const done = useRef(reduced);
  useEffect(() => {
    if (done.current) {
      setValue(target);
      return;
    }
    const start = Date.now();
    let frame = 0;
    const tick = () => {
      const t = Math.min(1, (Date.now() - start) / DURATION_MS);
      const eased = 1 - Math.pow(1 - t, 3);
      setValue(Math.round(target * eased));
      if (t < 1) {
        frame = requestAnimationFrame(tick);
      } else {
        done.current = true;
      }
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [target]);
  return value;
}
