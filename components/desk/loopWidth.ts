import loop from '@/content/scene/screen-loop.json';

/** The terminal frame's file width for a frame drawn cssW px wide: the smallest at least as sharp. */
export function frameWidth(
  cssW: number,
  dpr: number,
  widths: readonly number[] = loop.widths,
): number {
  return widths.find((x) => x >= cssW * dpr) ?? widths.at(-1)!;
}
