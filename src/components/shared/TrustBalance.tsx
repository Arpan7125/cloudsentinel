import { useEffect, useRef, useState } from 'react';
import { HIGH_RISK, type Points } from '@/lib/trust';
import { cn } from '@/lib/utils';
import type { Balance } from '@/three/balance';

/** Whether to load three.js at all: not on a data saver, and not without WebGL. */
let drawable: boolean | undefined;
function canDraw() {
  const connection = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
  if (connection?.saveData) return false;
  if (drawable === undefined) {
    const probe = document.createElement('canvas').getContext('webgl2');
    drawable = Boolean(probe);
    probe?.getExtension('WEBGL_lose_context')?.loseContext();
  }
  return drawable;
}

/**
 * The balance in 3D. It is a picture of `points`, so it is hidden from assistive
 * tech: every caller also gives the score and its parts in words. Without WebGL
 * (or while it loads) the two captions stand alone as a plain comparison.
 */
export function TrustBalance({ points, score, label, className }: {
  points: Points;
  score: number;
  label: string;
  className?: string;
}) {
  const holder = useRef<HTMLDivElement>(null);
  const balance = useRef<Balance | null>(null);
  const latest = useRef({ points, score });
  const [state, setState] = useState<'loading' | 'ready' | 'none'>('loading');
  const [places, setPlaces] = useState<[[number, number], [number, number]] | null>(null);

  useEffect(() => {
    if (!canDraw()) {
      setState('none');
      return;
    }
    let ended = false;
    let giveUp: ReturnType<typeof setTimeout> | undefined;
    import('@/three/balance')
      .then(({ createBalance }) => (ended || !holder.current) ? null : createBalance(holder.current, {
        line: HIGH_RISK,
        onPlace: setPlaces,
        // A short loss of the graphics card passes unnoticed; after 5 s the words take over.
        onLost: (lost) => {
          clearTimeout(giveUp);
          if (lost) giveUp = setTimeout(() => setState('none'), 5000);
          else setState('ready');
        },
      }))
      .then((made) => {
        if (!made) return;
        if (ended) return made.dispose();
        balance.current = made;
        made.show(latest.current.points, latest.current.score);
        setState('ready');
      })
      .catch(() => { if (!ended) setState('none'); });
    return () => {
      ended = true;
      clearTimeout(giveUp);
      balance.current?.dispose();
      balance.current = null;
    };
  }, []);

  useEffect(() => {
    latest.current = { points, score };
    balance.current?.show(points, score);
  }, [points, score]);

  const captions: Array<[string, number]> = [[label, score], ['High-risk line', HIGH_RISK]];
  return (
    <div ref={holder} data-state={state} aria-hidden="true" className={cn('trust-balance', className)}>
      {captions.map(([text, value], i) => (
        <p
          key={i}
          className="trust-caption"
          style={state === 'ready' && places ? { transform: `translate(-50%, 0) translate(${places[i][0]}px, ${places[i][1]}px)` } : undefined}
        >
          <span>{text}</span> <strong>{value}</strong>
        </p>
      ))}
    </div>
  );
}
