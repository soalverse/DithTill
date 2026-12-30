// =============================================================================
// The ASCII style's own animations, on a layer's Effects list:
//   Scramble — letters keep swapping for others of the same weight, so the picture holds.
//   Drop     — streams of letters fall down (or up) through the picture: a bright head, a
//              fading tail, and the letters travel with their stream.
//   Rain     — streams that pour out of the picture's edges and past it (core/letter-rain).
// All are pure functions of the frame and the letter's grid place, and all go round a whole
// number of times in one loop, so a loop closes without a jump. At rest they show frame 0.
// =============================================================================
import { gridHash, letterOfWeight } from './ascii-letters';

export type FallDir = 'down' | 'up';
export const FALL_DIRS: readonly FallDir[] = ['down', 'up'];

export interface LetterMoves {
  /** Loops played so far (a fraction inside a loop). */
  turns: number;
  /** Beats in one loop: what a speed in beats is measured against. */
  beats: number;
  /** `amount` 0..100 = how many of the letters change; `speed` = changes per beat. */
  scramble?: { amount: number; speed: number };
  /** `amount` 0..100 = how far the picture between streams dims; `speed` = rows per beat. */
  drop?: { dir: FallDir; amount: number; speed: number };
  /** Streams pouring out of the picture's edges (core/letter-rain). `amount` 0..100 = how
   *  many streams; `speed` = rows per beat. */
  rain?: { dir: FallDir; amount: number; speed: number };
  /** The Look's Twinkle, 0..100: how far each letter brightens and fades in its own time. */
  twinkle?: number;
}

/** Rows from one stream's head to the next in a column. */
const STREAM = 28;
/** A stream's length: this many rows, plus up to `TAIL_MORE`. */
const TAIL = 10;
const TAIL_MORE = 12;

const mod = (v: number, n: number): number => ((v % n) + n) % n;
/** A keyed 0..1 value for a grid place. */
const chance = (i: number, j: number, key: number): number =>
  (gridHash(i + key * 7919, j - key * 104729) % 4096) / 4096;

/** Where grid place (i, j) sits in its column's stream: 0 = the head, then up the tail. */
function behindHead(m: LetterMoves, i: number, j: number): number {
  const r = m.drop!;
  // Whole trips per loop; every other column or so runs one trip faster.
  const trips =
    Math.max(1, Math.round((r.speed * m.beats) / STREAM)) + (chance(i, 0, 1) < 0.4 ? 1 : 0);
  const head = Math.floor(chance(i, 0, 2) * STREAM) + Math.floor(m.turns * trips * STREAM + 1e-6);
  return r.dir === 'down' ? mod(head - j, STREAM) : mod(head + j, STREAM);
}

/** The tone (0..1) a letter is drawn from once its stream has lit or dimmed it. */
export function dropTone(m: LetterMoves, tone: number, i: number, j: number): number {
  if (!m.drop) return tone;
  const d = behindHead(m, i, j);
  const tail = TAIL + Math.floor(chance(i, 0, 3) * TAIL_MORE);
  const light = d === 0 ? 1.8 : d < tail ? 1.25 * (1 - d / tail) : 0;
  const share = Math.min(100, Math.max(0, m.drop.amount)) / 100;
  return Math.min(1, tone * (1 - share + share * light));
}

/** Beats one twinkle takes, about: each letter has its own pace. */
const TWINKLES = [2, 3, 4, 6] as const;

/** A letter's shade (0..1) at this moment of its twinkle. Its shape never changes: most
 *  letters dip and come back, about one in seven flares up as it peaks. */
export function twinkleShade(m: LetterMoves, shade: number, i: number, j: number): number {
  const t = Math.min(100, Math.max(0, m.twinkle ?? 0)) / 100;
  if (t === 0 || shade <= 0) return shade;
  const pace = TWINKLES[gridHash(i + 5, j - 11) % TWINKLES.length];
  const times = Math.max(1, Math.round(m.beats / pace));
  // Only the place inside the loop counts, so every loop is the same to the last bit.
  const turn = Math.round((m.turns - Math.floor(m.turns)) * 1e6) / 1e6;
  const up = 0.5 + 0.5 * Math.cos(2 * Math.PI * (turn * times + chance(i, j, 9)));
  const flare = chance(i, j, 10) < 0.15 ? up ** 6 * 0.8 * (1 - shade) : 0;
  return shade * (1 - 0.85 * t * (1 - up)) + t * flare;
}

/** The letter shown at (i, j) instead of its usual one, or null to leave it alone. */
export function movedLetter(m: LetterMoves, tone: number, i: number, j: number): string | null {
  let key: number | null = null;
  // Falling letters belong to their stream, so they travel with it.
  if (m.drop && m.drop.amount > 0) key = gridHash(i, behindHead(m, i, j));
  const s = m.scramble;
  if (s && chance(i, j, 4) * 100 < s.amount) {
    // Every letter changes at its own moment; the last change leads back to the first.
    const changes = Math.max(2, Math.round(s.speed * m.beats));
    const step = Math.floor(m.turns * changes + chance(i, j, 5) + 1e-6);
    key = gridHash((key ?? i) + mod(step, changes) * 31, j + mod(step, changes) * 17);
  }
  return key === null ? null : letterOfWeight(tone, i, j, key);
}
