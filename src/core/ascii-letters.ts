// =============================================================================
// The ASCII style's letters: which character stands for a tone. The shading comes from how
// brightly a letter is inked (print-screen), so a tone picks a FAMILY of letters of about
// the same weight and the letter's place on the grid picks one of them: a rich mix instead
// of rows of one character. Drawn with our own dot alphabet (dot-font) plus three marks it
// lacks. Pure: the same tone at the same grid place is always the same letter.
// =============================================================================
import { bayerThreshold, matrixDenominator } from './dither-constants';
import { DOT_FONT_CHARS, GLYPH_W, glyphRows } from './dot-font';

/** A letter's cell, in letter dots: a 5 × 7 letter and a gap of one on the right and below. */
export const ASCII_CELL_W = GLYPH_W + 1;
export const ASCII_CELL_H = 8;

/** Marks the text alphabet doesn't have. */
const MARKS: Record<string, readonly string[]> = {
  '*': ['.....', '#.#.#', '.###.', '#####', '.###.', '#.#.#'],
  '~': ['.....', '.....', '.#..#', '#.#.#', '#..#.'],
  '^': ['..#..', '.#.#.', '#...#'],
};

/** Light → heavy: tones from `from` (0..1) up use these letters. */
const FAMILIES: readonly { from: number; letters: string }[] = [
  { from: 0, letters: '.:-' },
  { from: 0.2, letters: '+=~^' },
  { from: 0.45, letters: 'xo*vX' },
  { from: 0.8, letters: '#@W&%0' },
];
/** Tones under this stay empty. */
export const ASCII_BLANK = 0.04;
/** How far a tone may wander into the next family, so a smooth sky has no hard steps. */
const MIX = 0.14;

/** Every character the style draws. */
export const ASCII_LETTERS: string = FAMILIES.map((f) => f.letters).join('');

/** A letter's dots as [column, row] pairs in its cell (letters with a tail that hangs below
 *  the line don't fit one). */
const FITS = [...DOT_FONT_CHARS].filter((ch) => ch !== ' ' && glyphRows(ch).length <= 7);
const DOTS = new Map<string, readonly (readonly [number, number])[]>(
  [...new Set([...ASCII_LETTERS, ...FITS])].map((ch) => [
    ch,
    (MARKS[ch] ?? glyphRows(ch)).flatMap((row, y) =>
      [...row].flatMap((c, x) => (c === '#' ? [[x, y] as const] : [])),
    ),
  ]),
);
export const letterDots = (ch: string): readonly (readonly [number, number])[] =>
  DOTS.get(ch) ?? [];

/** A keyed 32-bit hash of a grid place (no stream, so any frame can be drawn alone). */
export function gridHash(i: number, j: number): number {
  let h = (Math.imul(i, 374761393) + Math.imul(j, 668265263)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return (h ^ (h >>> 16)) >>> 0;
}

const BLUE = matrixDenominator('blue');
/** The even scatter (0..1) at grid place (i, j) that softens steps between tones. */
export const letterNoise = (i: number, j: number): number =>
  (bayerThreshold('blue', i, j) + 0.5) / BLUE;

/** The letter for a tone (0..1) at grid place (i, j); '' = nothing. */
export function asciiLetter(tone: number, i: number, j: number): string {
  if (tone < ASCII_BLANK) return '';
  const letters = FAMILIES[familyOf(tone, i, j)].letters;
  return letters[gridHash(i, j) % letters.length];
}

/** Which weight of letter a tone takes at grid place (i, j). */
function familyOf(tone: number, i: number, j: number): number {
  const t = tone + (letterNoise(i, j) - 0.5) * MIX;
  let at = 0;
  FAMILIES.forEach((f, k) => {
    if (t >= f.from) at = k;
  });
  return at;
}

/** Every letter that fits a cell, sorted into the families' weights by how many dots it has:
 *  the wider choice a moving letter (Scramble, Drop) swaps through. */
const WEIGHTS: readonly string[][] = [[], [], [], []];
for (const [ch, dots] of DOTS)
  WEIGHTS[dots.length <= 4 ? 0 : dots.length <= 9 ? 1 : dots.length <= 13 ? 2 : 3].push(ch);

/** A falling stream's letters: the solid ones, picked by `key`. */
const SOLID = [...WEIGHTS[2], ...WEIGHTS[3]];
export const streamLetter = (key: number): string => SOLID[Math.abs(key) % SOLID.length];

/** Any letter of the weight a tone takes, picked by `key`; '' = nothing. */
export function letterOfWeight(tone: number, i: number, j: number, key: number): string {
  if (tone < ASCII_BLANK) return '';
  const letters = WEIGHTS[familyOf(tone, i, j)];
  return letters[Math.abs(key) % letters.length];
}
