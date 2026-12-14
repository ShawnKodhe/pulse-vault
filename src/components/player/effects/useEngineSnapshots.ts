import { useEffect, useState } from 'react';
import { getEffectsSnapshots } from '../AudioEngine';
import type { EffectsSnapshots } from '../../../types/effects';

/**
 * Polls the live effects chain a few times per second. Returns null until the
 * first reading is available (for example before the audio graph is unlocked).
 */
export function useEffectsSnapshots(interval = 120): EffectsSnapshots | null {
  const [snapshots, setSnapshots] = useState<EffectsSnapshots | null>(null);

  useEffect(() => {
    let mounted = true;
    const read = () => {
      const next = getEffectsSnapshots();
      if (mounted && next) setSnapshots({ ...next });
    };
    read();
    const id = window.setInterval(read, interval);
    return () => {
      mounted = false;
      window.clearInterval(id);
    };
  }, [interval]);

  return snapshots;
}
