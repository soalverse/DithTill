// =============================================================================
// Rain: code pouring out of an ASCII layer's edges. Streams of letters slide out from under
// the picture's lowest letter in each column and fall to the bottom of the canvas (Down), or
// out of its highest and rise to the top (Up). Three sizes of stream give depth: small, faint
// and slow at the back, big, bright and quick in front. Every stream has a bright head and a
// fading tail, and makes a whole number of trips per loop, so a loop closes without a jump.
// Works in the layer's own screen units, whole letter dots at a time; pure.
// =============================================================================
import { ASCII_CELL_H, ASCII_CELL_W, gridHash, letterDots, streamLetter } from './ascii-letters';
import type { LetterMoves } from './letter-moves';

/** Rows from one stream's head to the next down a column. */
const APART = 44;
/** A stream's length in letters: this many, plus up to `LONGER`. */
const LENGTH = 9;
const LONGER = 24;
/** Tones under this don't count as the picture's edge (a faint haze shouldn't drip). */
export const RAIN_EDGE_TONE = 0.12;

/** The three depths, back to front: letter size against the layer's own, how many of the
 *  columns carry a stream, how bright, and how fast. */
const DEPTHS = [
  { size: 0.5, columns: 0.95, light: 0.55, pace: 0.7 },
  { size: 1, columns: 0.6, light: 0.95, pace: 1 },
  { size: 1.6, columns: 0.3, light: 1, pace: 1.35 },
] as const;

/** Where a column of the picture ends, and the ink it ends in. */
export interface RainEdge {
  /** Screen units: the bottom (Down) or top (Up) of its last letter. */
  at: number;
  /** The ink for a light 0..1. */
  colour: (light: number) => number;
}

const mod = (v: number, n: number): number => ((v % n) + n) % n;
const chance = (a: number, b: number, key: number): number =>
  (gridHash(a * 31 + key * 7919, b - key * 104729) % 4096) / 4096;

/** Draw this frame's streams. `edgeAt` gives the picture's edge under a screen x (undefined =
 *  no picture there); `put` takes each letter dot's centre, size, colour and ink steps. */
export function rainStreams(
  m: LetterMoves,
  letterPx: number,
  from: { x0: number; x1: number; y0: number; y1: number },
  edgeAt: (x: number) => RainEdge | undefined,
  put: (x: number, y: number, size: number, colour: number, ink: number) => void,
): void {
  const rain = m.rain!;
  const down = rain.dir === 'down';
  const share = Math.min(100, Math.max(0, rain.amount)) / 100;
  DEPTHS.forEach((depth, k) => {
    const px = Math.max(1, Math.round(letterPx * depth.size));
    const cw = ASCII_CELL_W * px;
    const ch = ASCII_CELL_H * px;
    const span = APART * ch;
    for (let c = Math.floor(from.x0 / cw); c * cw < from.x1; c++) {
      // Amount 60 is the look as designed; 100 fills nearly every column.
      if (chance(c, k, 1) >= Math.min(1, (depth.columns * share) / 0.6)) continue;
      const edge = edgeAt(c * cw + (ASCII_CELL_W - 1) * 0.5 * px);
      if (!edge) continue;
      const trips =
        Math.max(1, Math.round((rain.speed * depth.pace * m.beats) / APART)) +
        (chance(c, k, 2) < 0.4 ? 1 : 0);
      // How far along its way the head is, in whole letter dots.
      const head =
        (Math.floor(chance(c, k, 3) * APART * ASCII_CELL_H) +
          Math.floor(m.turns * trips * APART * ASCII_CELL_H + 1e-6)) *
        px;
      const length = LENGTH + Math.floor(chance(c, k, 4) * LONGER);
      for (let r = 0; r < length; r++) {
        if (r > 0 && chance(c * 64 + r, k, 5) < 0.07) continue; // a gap here and there
        const fade = r === 0 ? 1 : (1 - r / length) ** 0.6 * (0.6 + 0.4 * chance(c * 64 + r, k, 6));
        const light = Math.min(1, fade * depth.light * 1.1);
        const ink = Math.round(light * 4) * 2;
        if (ink === 0) continue;
        const dots = letterDots(streamLetter(scrambled(m, gridHash(c * 64 + r, k), c, r)));
        const colour = edge.colour(light);
        // The stream repeats every `span`; y is the letter's top.
        const first = down ? mod(head - r * ch, span) : mod(-head + r * ch, span);
        for (
          let y = first + Math.floor((from.y0 - ch - first) / span) * span;
          y < from.y1;
          y += span
        ) {
          if (y + ch <= from.y0) continue;
          for (const [dx, dy] of dots) {
            const Y = y + (dy + 0.5) * px;
            // It slides out from under the picture, dot by dot.
            if (down ? Y < edge.at : Y > edge.at) continue;
            put(c * cw + (dx + 0.5) * px, Y, px, colour, ink);
          }
        }
      }
    }
  });
}

/** With Scramble on too, the falling letters keep changing. */
function scrambled(m: LetterMoves, key: number, c: number, r: number): number {
  const s = m.scramble;
  if (!s || chance(c * 64 + r, 9, 7) * 100 >= s.amount) return key;
  const changes = Math.max(2, Math.round(s.speed * m.beats));
  const step = mod(Math.floor(m.turns * changes + chance(c * 64 + r, 9, 8) + 1e-6), changes);
  return gridHash(key + step * 31, step * 17);
}
