'use client';

import {
  lazy,
  Suspense,
  useEffect,
  useRef,
  useState,
  type ComponentType,
  type CSSProperties,
} from 'react';
import { artOf, artSrc, isLean, OPENED_IDS, sideOf, type OpenedId } from '@/content/opened';
import { OpenedFace } from './OpenedFace';
import { PhoneClip } from './PhoneClip';
import { SpinTarget } from './SpinTarget';
import { Steam } from './Steam';
import { isSpin } from '@/lib/spin/spin';
import { liveOver } from '@/lib/weather/hold';

/** If the 3D view's code can't be fetched, the picture simply stays: it reports the failure. */
function NoSpinView({ onFail }: { onFail: () => void }) {
  useEffect(() => onFail(), [onFail]);
  return null;
}
type SpinViewProps = Parameters<typeof import('./SpinView').default>[0];
/** The spinnable object in 3D: loaded (three.js with it) only when a visitor first grabs one. */
const SpinView = lazy<ComponentType<SpinViewProps>>(() =>
  import('./SpinView').catch(() => ({
    default: NoSpinView,
  })),
);

/** What is open is shown well lit at any hour: its day render, whatever the room's light. */
const MODE = 'day' as const;

// A 1×1 AVIF: whether this browser decodes AVIF (once per page).
const AVIF_PROBE =
  'data:image/avif;base64,AAAAHGZ0eXBhdmlmAAAAAG1pZjFhdmlmbWlhZgAAANZtZXRhAAAAAAAAACFoZGxyAAAAAAAAAABwaWN0AAAAAAAAAAAAAAAAAAAAACJpbG9jAAAAAERAAAEAAQAAAAAA+gABAAAAAAAAAB0AAAAjaWluZgAAAAAAAQAAABVpbmZlAgAAAAABAABhdjAxAAAAAA5waXRtAAAAAAABAAAAVmlwcnAAAAA4aXBjbwAAAAxhdjFDgSACAAAAABRpc3BlAAAAAAAAAAEAAAABAAAAEHBpeGkAAAAAAwgICAAAABZpcG1hAAAAAAAAAAEAAQOBAgMAAAAlbWRhdBIACgc4AAaQENBpMhAZQmMEwAA0AACQQM6Xt10S';
let avif: Promise<boolean> | null = null;
export function avifOk(): Promise<boolean> {
  avif ??= new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img.naturalWidth === 1);
    img.onerror = () => resolve(false);
    img.src = AVIF_PROBE;
  });
  return avif;
}

/** The smallest of the art's widths that covers the box in device pixels. */
function widthFor(id: OpenedId, cssWidth: number): number {
  const ws = artOf(id).widths;
  return ws.find((w) => w >= cssWidth * devicePixelRatio) ?? ws[ws.length - 1]!;
}

async function urlFor(id: OpenedId, cssWidth: number) {
  return artSrc(id, MODE, widthFor(id, cssWidth), (await avifOk()) ? 'avif' : 'webp');
}

/**
 * Warms the art an object would show if it opened now (pointer over its hotspot, or focus on its
 * Sections button), so it is drawn as it comes out. Never on the first load.
 */
const warmed = new Set<string>();
export function prefetchArt(id: string) {
  if (!(OPENED_IDS as readonly string[]).includes(id)) return;
  // The slot is the window less the panel (wide) or the full width (portrait): near enough to pick.
  const portrait = innerWidth / innerHeight <= 1.2;
  const box = portrait
    ? innerWidth * 0.88
    : (innerWidth - 460) * (isLean(id as OpenedId) ? 0.88 : 0.72);
  void urlFor(id as OpenedId, box).then((url) => {
    if (warmed.has(url)) return;
    warmed.add(url);
    new Image().src = url;
  });
}

/**
 * Draws the opened render into a canvas sized to its box, so it is never the
 * page's largest element (an <img> would be, on a section route). Picks 800 or 1600 px by
 * the box and the pixel ratio, AVIF where it decodes; redraws on resize.
 */
function useArtCanvas(id: OpenedId) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    let img: HTMLImageElement | null = null;
    let want = '';
    let gone = false;
    const draw = () => {
      if (!img) return;
      const r = canvas.getBoundingClientRect();
      canvas.width = Math.max(1, Math.round(r.width * devicePixelRatio));
      canvas.height = Math.max(1, Math.round(r.height * devicePixelRatio));
      canvas.getContext('2d')?.drawImage(img, 0, 0, canvas.width, canvas.height);
      canvas.dataset.drawn = 'true';
      canvas.dataset.src = img.src;
    };
    const load = async () => {
      const url = await urlFor(id, canvas.getBoundingClientRect().width);
      if (gone || url === want) return draw();
      want = url;
      const next = new Image();
      next.src = url;
      try {
        await next.decode();
      } catch {
        return; // the desk stays dimmed with its panel; the art just doesn't show
      }
      if (gone || want !== url) return;
      img = next;
      draw();
    };
    void load();
    const ro = new ResizeObserver(() => void load());
    ro.observe(canvas);
    return () => {
      gone = true;
      ro.disconnect();
    };
  }, [id]);
  return ref;
}

type Props = { id: OpenedId; leaving?: boolean };

/**
 * The object that came forward, or the face the view leaned in to: its render in a slot on its own
 * side of the window, the panel on the other (in portrait, above the panel). A lean-in's edge
 * feathers into the dimmed desk. Decorative: the
 * panel carries the words, so it is hidden from assistive tech. A click on it keeps it out.
 */
export function Opened({ id, leaving }: Props) {
  const ref = useArtCanvas(id);
  // The still view's spin: off until the first grab, then loading, then the 3D object over the
  // picture (or the picture stays, if it can't load). The live view draws its own.
  const [spin3d, setSpin3d] = useState<'off' | 'loading' | 'ready' | 'failed'>('off');
  return (
    <>
      {/* Its own side, not the desk's: the desk drops data-side the moment it closes, while this
          art fades out for 300 ms where it was. */}
      <div
        className="opened"
        aria-hidden="true"
        data-id={id}
        data-kind={isLean(id) ? 'lean' : 'mover'}
        data-side={sideOf(id)}
        data-leaving={leaving || undefined}
        data-spun={spin3d === 'ready' || undefined}
      >
        <div className="opened__slot">
          <div className="opened__art" style={{ '--aspect': artOf(id).aspect } as CSSProperties}>
            <canvas ref={ref} className="opened__canvas" />
            <OpenedFace id={id} />
            {id === 'phone' && <PhoneClip leaving={leaving} />}
            {id === 'mug' && <Steam at={artOf('mug').steam} />}
          </div>
        </div>
      </div>
      {isSpin(id) && (
        <SpinTarget
          id={id}
          side={sideOf(id)}
          leaving={leaving}
          onFirstInput={() => {
            if (!liveOver(document.querySelector('.desk'))) setSpin3d('loading');
          }}
        >
          {(spin3d === 'loading' || spin3d === 'ready') && (
            <Suspense fallback={null}>
              <SpinView
                id={id}
                mode={MODE}
                onReady={() => setSpin3d('ready')}
                onFail={() => setSpin3d('failed')}
              />
            </Suspense>
          )}
        </SpinTarget>
      )}
    </>
  );
}
