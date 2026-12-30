// =============================================================================
// The ASCII style's Glow: light spilling from bright letters, drawn as scattered dots the
// size of a letter's own (never a soft blur, which an exported frame's 256 colours would
// turn into bands). The letters' light is spread over the grid of letter dots, and an even
// scatter decides which dots catch it: many close to a bright letter, few further out. A
// glow dot takes the colour of the letter lighting it, at one of the ink's faint shades.
// Whole-number sums on a grid that travels with the layer, so moving the layer moves its
// glow exactly.
// =============================================================================
import { ASCII_CELL_H, ASCII_CELL_W, letterDots, letterNoise } from './ascii-letters';

/** One pass's half-width in letter dots; two passes make the spread round. */
const SPREAD = 6;
/** How far a glow reaches, in letter dots. */
export const GLOW_REACH = SPREAD * 2;
/** Cells of letters around the drawn area whose light still reaches into it. */
export const GLOW_CELLS = 3;
/** The spread light that Glow 100 turns into a full scatter. */
const FULL = 0.2;
/** At most this share of dots light up, so a glow stays a scatter behind the letters. */
const MOST = 0.6;
/** Past this much light a glow dot takes the ink's second shade instead of its faintest. */
const BRIGHT = 1.1;

/** One drawn letter: its colour and how strongly it shines (0..255). */
export interface LitLetter {
  letter: string;
  colour: number;
  light: number;
}

/** One pass of a running sum over `2·SPREAD + 1` values along each line. */
function spread(
  src: Int32Array,
  lines: number,
  length: number,
  step: number,
  lineStep: number,
): Int32Array {
  const out = new Int32Array(src.length);
  for (let l = 0; l < lines; l++) {
    let sum = 0;
    for (let k = -SPREAD; k < length; k++) {
      if (k + SPREAD < length) sum += src[l * lineStep + (k + SPREAD) * step];
      if (k - SPREAD - 1 >= 0) sum -= src[l * lineStep + (k - SPREAD - 1) * step];
      if (k >= 0) out[l * lineStep + k * step] = sum;
    }
  }
  return out;
}

/** Scatter the glow of a `cols` × `rows` block of letters whose first cell is grid place
 *  (i0, j0): `put` gets each dot's grid place (in letter dots), colour and ink steps. */
export function scatterGlow(
  letters: readonly (LitLetter | undefined)[],
  cols: number,
  rows: number,
  i0: number,
  j0: number,
  amount: number,
  put: (dx: number, dy: number, colour: number, ink: number) => void,
  /** Light from letters off the grid (Rain), by grid letter dot. */
  loose: readonly { dx: number; dy: number; colour: number; light: number }[] = [],
): void {
  const w = cols * ASCII_CELL_W;
  const h = rows * ASCII_CELL_H;
  let light: Int32Array = new Int32Array(w * h);
  const lit = new Uint8Array(w * h);
  letters.forEach((l, n) => {
    if (!l) return;
    const x0 = (n % cols) * ASCII_CELL_W;
    const y0 = Math.floor(n / cols) * ASCII_CELL_H;
    for (const [dx, dy] of letterDots(l.letter)) {
      light[(y0 + dy) * w + x0 + dx] = l.light;
      lit[(y0 + dy) * w + x0 + dx] = 1;
    }
  });
  const sources: (Pick<LitLetter, 'colour' | 'light'> | undefined)[] = loose.length
    ? [...letters]
    : (letters as LitLetter[]);
  for (const d of loose) {
    const x = d.dx - i0 * ASCII_CELL_W;
    const y = d.dy - j0 * ASCII_CELL_H;
    if (x < 0 || y < 0 || x >= w || y >= h) continue;
    light[y * w + x] = Math.max(light[y * w + x], d.light);
    lit[y * w + x] = 1;
    const cell = Math.floor(y / ASCII_CELL_H) * cols + Math.floor(x / ASCII_CELL_W);
    if (d.light > (sources[cell]?.light ?? 0)) sources[cell] = d;
  }
  for (let pass = 0; pass < 2; pass++) {
    light = spread(light, h, w, 1, w);
    light = spread(light, w, h, w, 1);
  }
  const gain = Math.min(100, amount) / 100 / (FULL * 255 * (2 * SPREAD + 1) ** 4);
  for (let r = 0; r < rows; r++)
    for (let c = 0; c < cols; c++) {
      // The letter lighting this cell: the brightest near it, the nearer the better.
      let from: Pick<LitLetter, 'colour' | 'light'> | undefined;
      let best = 0;
      for (let y = Math.max(0, r - 2); y <= Math.min(rows - 1, r + 2); y++)
        for (let x = Math.max(0, c - 2); x <= Math.min(cols - 1, c + 2); x++) {
          const l = sources[y * cols + x];
          if (!l) continue;
          const score = l.light / (1 + 0.6 * (x - c) ** 2 + (y - r) ** 2);
          if (score > best) {
            best = score;
            from = l;
          }
        }
      if (!from) continue;
      for (let dy = 0; dy < ASCII_CELL_H; dy++)
        for (let dx = 0; dx < ASCII_CELL_W; dx++) {
          const n = (r * ASCII_CELL_H + dy) * w + c * ASCII_CELL_W + dx;
          if (lit[n] || !light[n]) continue;
          const glow = light[n] * gain;
          const X = (c + i0) * ASCII_CELL_W + dx;
          const Y = (r + j0) * ASCII_CELL_H + dy;
          if (Math.min(MOST, glow) > letterNoise(X, Y))
            put(X, Y, from.colour, glow > BRIGHT ? 4 : 2);
        }
    }
}
