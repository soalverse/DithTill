// =============================================================================
// The side menus' rules: each side folds on its own and is remembered; playing slims both
// for now, a menu opened during playback stays until it ends, and none of that changes what
// was chosen, except opening one that was folded.
// =============================================================================
import { litBox } from '../src/ui/lit-box';
import { slotUnder } from '../src/ui/layer-drag';
import { THEMES, THEME_DEFAULT, resolveTheme } from '../src/ui/shell-theme';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  MENUS_KEY,
  NONE,
  loadMenus,
  menuShown,
  saveMenus,
  setMenu,
  type Sides,
} from '../src/ui/screen/menus';

const BOTH: Sides = { l: true, r: true };
const shown = (m: { open: Sides; peek: Sides }, running: boolean) => [
  menuShown('l', m.open, m.peek, running),
  menuShown('r', m.open, m.peek, running),
];

describe('side menus', () => {
  it('fold and open one side at a time', () => {
    const a = setMenu('l', false, { open: BOTH, peek: NONE }, false);
    expect(shown(a, false)).toEqual([false, true]);
    expect(shown(setMenu('l', true, a, false), false)).toEqual([true, true]);
  });

  it('playing slims both; stopping brings back what was open', () => {
    const m = { open: { l: true, r: false }, peek: NONE };
    expect(shown(m, true)).toEqual([false, false]);
    expect(shown(m, false)).toEqual([true, false]);
  });

  it('one opened while playing stays open; folding it again is only for now', () => {
    const start = { open: BOTH, peek: NONE };
    const a = setMenu('r', true, start, true);
    expect(shown(a, true)).toEqual([false, true]);
    const b = setMenu('r', false, a, true);
    expect(shown(b, true)).toEqual([false, false]);
    expect(b.open).toEqual(BOTH);
  });
});

describe('remembering them', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('starts with both slim, keeps a choice, and survives junk or no storage', () => {
    const kept = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => kept.get(k) ?? null,
      setItem: (k: string, v: string) => void kept.set(k, v),
    });
    expect(loadMenus()).toEqual(NONE);
    saveMenus({ l: false, r: true });
    expect(loadMenus()).toEqual({ l: false, r: true });
    kept.set(MENUS_KEY, 'nonsense');
    expect(loadMenus()).toEqual(NONE);
    vi.stubGlobal('localStorage', undefined);
    expect(loadMenus()).toEqual(NONE);
    expect(() => saveMenus(NONE)).not.toThrow();
  });
});

describe('dragging a layer in its list', () => {
  const rows = [0, 50, 100].map((top) => ({ top, height: 44 }));
  it('lands on the row under the pointer, the nearest one past either end', () => {
    expect(slotUnder(rows, -20)).toBe(0);
    expect(slotUnder(rows, 30)).toBe(0);
    expect(slotUnder(rows, 62)).toBe(1);
    expect(slotUnder(rows, 90)).toBe(1);
    expect(slotUnder(rows, 110)).toBe(2);
    expect(slotUnder(rows, 900)).toBe(2);
    expect(slotUnder([], 10)).toBe(0);
  });
});

describe('a layer’s little picture', () => {
  const raster = (w: number, h: number, on: (x: number, y: number) => boolean, tone = 200) => {
    const tones = new Uint8Array(w * h);
    const covered = new Uint8Array(w * h);
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++)
        if (on(x, y)) {
          tones[y * w + x] = tone;
          covered[y * w + x] = 1;
        }
    return { w, h, tones, covered };
  };
  it('is cropped to what is in the layer; a blank or black one has none', () => {
    const box = litBox(raster(50, 40, (x, y) => x >= 10 && x < 20 && y >= 5 && y < 9));
    expect(box).toEqual({ x: 10, y: 5, w: 10, h: 4 });
    expect(litBox(raster(50, 40, () => false))).toBeNull();
    expect(litBox(raster(50, 40, () => true, 5))).toBeNull();
    expect(litBox(raster(200, 150, () => true))).toEqual({ x: 0, y: 0, w: 200, h: 150 });
  });
});

describe('the theme', () => {
  it('starts as Soalverse violet, and falls back to it', () => {
    expect(THEMES.find((t) => t.id === THEME_DEFAULT)?.name).toBe('Soalverse violet');
    expect(resolveTheme('no-such-theme', 'two').id).toBe(THEME_DEFAULT);
    expect(resolveTheme('amber', 'two').id).toBe('amber');
  });
});
