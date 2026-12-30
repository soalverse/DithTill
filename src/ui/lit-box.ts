import type { CachedAsset } from '../core/scene-resolver';

/** Samples a side when looking for the picture (enough for a thumbnail, whatever its size). */
const LOOK = 64;

/** The part of a raster that has something in it, or null when it is blank. */
export function litBox(
  a: Pick<CachedAsset, 'w' | 'h' | 'tones' | 'covered'>,
): { x: number; y: number; w: number; h: number } | null {
  const sx = Math.max(1, Math.floor(a.w / LOOK));
  const sy = Math.max(1, Math.floor(a.h / LOOK));
  let x0 = a.w;
  let y0 = a.h;
  let x1 = -1;
  let y1 = -1;
  for (let y = 0; y < a.h; y += sy)
    for (let x = 0; x < a.w; x += sx) {
      const i = y * a.w + x;
      if (!a.covered[i] || a.tones[i] < 24) continue;
      x0 = Math.min(x0, x);
      y0 = Math.min(y0, y);
      x1 = Math.max(x1, x + sx);
      y1 = Math.max(y1, y + sy);
    }
  if (x1 < 0) return null;
  return { x: x0, y: y0, w: Math.min(a.w, x1) - x0, h: Math.min(a.h, y1) - y0 };
}
