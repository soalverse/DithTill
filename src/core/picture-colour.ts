// =============================================================================
// A picture's own colours (the ASCII style's Picture colour). A layer's raster may carry a
// colour plane beside its tones: 3 bytes per cell, never treated by contrast / invert (the
// tones are) so a colour keeps its hue. A letter takes the average colour of its cell at
// full strength, snapped to a small fixed set, and its shade comes from how much ink it
// carries: the picture then stays inside the 256 colours an exported frame can hold.
// Pure and deterministic.
// =============================================================================
import type { Rgb } from './color';
import type { ColourMode, ScreenStyle } from './print-screen';

/** The colour a look is DRAWN in: only letters take the picture's own colours; dots and bits
 *  with that setting print in one ink. */
export const drawnColour = (style: ScreenStyle, mode: ColourMode): ColourMode =>
  mode === 'picture' && style !== 'ascii' ? 'ink' : mode;

/** An RGBA grid's colour plane. Averaging RGBA with see-through cells is the sampler's job. */
export function colourPlane(rgba: ArrayLike<number>, cells: number): Uint8Array {
  const out = new Uint8Array(cells * 3);
  for (let i = 0; i < cells; i++) {
    out[i * 3] = rgba[i * 4];
    out[i * 3 + 1] = rgba[i * 4 + 1];
    out[i * 3 + 2] = rgba[i * 4 + 2];
  }
  return out;
}

/** Steps each channel snaps to: 61 colours with a channel at full. */
const STEPS = 4;
/** A colour letter's shades (ink steps out of 8). 61 colours × 4 shades + the background
 *  fit in one exported frame's 256 colours. */
export const PICTURE_SHADES: readonly number[] = [2, 4, 6, 8];

/** A cell's average colour → the ink it prints in, and how much brighter that ink's strongest
 *  channel is than its grey (so a deep blue prints as bright as it looks). Null = black. */
export function pictureInk(r: number, g: number, b: number): { ink: Rgb; lift: number } | null {
  const max = Math.max(r, g, b);
  if (max < 1) return null;
  const snap = (v: number): number => Math.round((Math.round((v / max) * STEPS) * 255) / STEPS);
  const grey = (77 * r + 150 * g + 29 * b) / 256;
  return { ink: [snap(r), snap(g), snap(b)], lift: max / Math.max(1, grey) };
}

/** The ink steps for a shade 0..1, its rounding nudged by `noise` (0..1) so a smooth
 *  gradient mixes two shades instead of showing a step. */
export function pictureShade(level: number, noise: number): number {
  const at = Math.min(1, Math.max(0, level)) * (PICTURE_SHADES.length - 1);
  return PICTURE_SHADES[Math.min(PICTURE_SHADES.length - 1, Math.floor(at + noise))];
}
