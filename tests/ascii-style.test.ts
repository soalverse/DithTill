// =============================================================================
// The ASCII style: a layer drawn in letters. Pins the letter choice, the shades, the anchor,
// thin strokes, the animation window, text layers staying dots, the moving Letter size, the
// SVG matching the pixels, and saving.
// =============================================================================
import { describe, expect, it } from 'vitest';
import {
  ASCII_BLANK,
  ASCII_CELL_H,
  ASCII_CELL_W,
  ASCII_LETTERS,
  asciiLetter,
  letterDots,
} from '../src/core/ascii-letters';
import { LETTER_SIZE_DEFAULT, ROUND_AA_LEVELS } from '../src/core/cell-style';
import { paletteRgbAt } from '../src/core/dither-constants';
import { CANVAS_FX_KINDS, applyCanvasFx, layOnCanvas } from '../src/core/canvas-fx';
import { encodeElementFile, parseElementFile } from '../src/core/element-file';
import { applyLayerFx } from '../src/core/layer-fx';
import { smearRaster } from '../src/core/layer-trail';
import {
  buildElement,
  referencedHashes,
  serializeLook,
  type CompositeLook,
  type ElementScreen,
} from '../src/core/library';
import { drawnColour } from '../src/core/picture-colour';
import { resolveSceneGrid, sceneToneComposite, type CachedAsset } from '../src/core/scene-resolver';
import { evaluateScene } from '../src/core/loop-events';
import { dropTone, movedLetter, twinkleShade } from '../src/core/letter-moves';
import { newWave } from '../src/core/modulators';
import {
  LAYER_LOOK_KEYS,
  LOOK_SCREEN_DEFAULT,
  SCREEN_LOOK_DEFAULT,
  printScreenSvg,
  renderPrintScreen,
  type PrintFrame,
  type ScreenLayer,
  type ScreenLook,
  type ScreenRaster,
} from '../src/core/print-screen';
import { printFrameToRaster, sceneScreenLayers } from '../src/core/scene-screen';
import { makeRng } from '../src/core/seeded-rng';
import type { Rgb } from '../src/core/color';
import { SCENE_LOOK_DEFAULT, layerLookFrom, type SceneNode } from '../src/state/scene-store';
import { movableParams } from '../src/ui/moves';

const BLACK: Rgb = [0, 0, 0];
const ascii = (patch: Partial<ScreenLook> = {}): ScreenLook => ({
  ...SCREEN_LOOK_DEFAULT,
  style: 'ascii',
  letterSize: 2,
  colour: { mode: 'ink', ink: [240, 240, 240] },
  ...patch,
});
function raster(w: number, h: number, tone: (x: number, y: number) => number): ScreenRaster {
  const tones = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) tones[y * w + x] = tone(x, y);
  return { w, h, tones, covered: new Uint8Array(w * h).fill(1) };
}
const layer = (r: ScreenRaster, look = ascii(), x = 12, extra: Partial<ScreenLayer> = {}) => ({
  raster: r,
  placement: { x, y: 12, scaleX: 1, scaleY: 1, rotationDeg: 0 },
  look,
  ...extra,
});
const draw = (l: ScreenLayer, background: Rgb | null = BLACK): PrintFrame =>
  renderPrintScreen({ layers: [l], dims: { w: 24, h: 24 }, scale: 10, background });
const at = (f: PrintFrame, x: number, y: number): number[] => [
  ...f.rgba.slice((y * f.w + x) * 4, (y * f.w + x) * 4 + 4),
];
const values = (f: PrintFrame): Set<number> => {
  const s = new Set<number>();
  for (let i = 0; i < f.rgba.length; i += 4) s.add(f.rgba[i]);
  return s;
};
const lit = (f: PrintFrame): number => f.rgba.filter((v, i) => i % 4 === 0 && v > 0).length;

describe('the letters', () => {
  it('every letter has dots, all inside its cell', () => {
    for (const ch of ASCII_LETTERS) {
      expect(letterDots(ch).length, ch).toBeGreaterThan(0);
      for (const [x, y] of letterDots(ch)) {
        expect(x).toBeLessThan(ASCII_CELL_W - 1);
        expect(y).toBeLessThan(ASCII_CELL_H - 1);
      }
    }
  });

  it('near-black is empty; brighter tones use heavier letters; a place keeps its letter', () => {
    expect(asciiLetter(ASCII_BLANK / 2, 3, 4)).toBe('');
    const weight = (t: number): number => {
      let n = 0;
      for (let j = 0; j < 20; j++)
        for (let i = 0; i < 20; i++) n += letterDots(asciiLetter(t, i, j)).length;
      return n;
    };
    const w = [0.1, 0.3, 0.6, 0.95].map(weight);
    expect([...w].sort((a, b) => a - b)).toEqual(w);
    expect(asciiLetter(0.6, -7, 9)).toBe(asciiLetter(0.6, -7, 9));
  });

  it('a flat tone is a mix of letters, not one repeated', () => {
    const seen = new Set<string>();
    for (let i = 0; i < 40; i++) seen.add(asciiLetter(0.95, i, 0));
    expect(seen.size).toBeGreaterThan(3);
  });
});

describe('drawing', () => {
  const ramp = raster(24, 24, (x) => (x * 255) / 23);

  it('one ink prints in shades, never more than the ink steps', () => {
    const v = values(draw(layer(ramp)));
    expect(v.size).toBeGreaterThan(4);
    expect(v.size).toBeLessThanOrEqual(ROUND_AA_LEVELS + 1);
  });

  it('a palette colours each letter with one of its shades', () => {
    const f = draw(layer(ramp, ascii({ colour: { mode: 'palette', palette: 'dusk' } })));
    const shades = new Set([0, 1, 2, 3, 4, 5].map((i) => paletteRgbAt('dusk', i).join()));
    const used = new Set<string>();
    for (let y = 0; y < f.h; y++)
      for (let x = 0; x < f.w; x++) used.add(at(f, x, y).slice(0, 3).join());
    used.delete('0,0,0');
    expect(used.size).toBeGreaterThan(3);
    for (const u of used) expect(shades.has(u), u).toBe(true);
  });

  it('moving a layer moves its letters exactly', () => {
    const r = raster(10, 10, (x, y) => (x * 20 + y * 5) % 256);
    const a = draw(layer(r, ascii(), 9));
    const b = draw(layer(r, ascii(), 12.3));
    for (let y = 0; y < a.h; y++)
      for (let x = 0; x + 33 < a.w; x++) expect(at(b, x + 33, y)).toEqual(at(a, x, y));
  });

  it('a thin stroke still shows in big letters', () => {
    const r = raster(24, 24, () => 255);
    r.covered.fill(0);
    for (let y = 0; y < 24; y++) r.covered[y * 24 + 11] = 1;
    expect(lit(draw(layer(r, ascii({ letterSize: 6 }))))).toBeGreaterThan(0);
  });

  it('through an animation window only whole letters show', () => {
    const white = raster(24, 24, () => 255);
    const full = draw(layer(white));
    const cut = draw(layer(white, ascii(), 12, { window: { x: 6.1, y: 6.1, w: 9, h: 9 } }));
    const [cw, ch] = [ASCII_CELL_W * 2, ASCII_CELL_H * 2];
    let shown = 0;
    // The grid starts at the layer's centre (120, 120).
    for (let j = 0; j * ch < 240; j++)
      for (let i = 0; i * cw < 240; i++) {
        let all = 0;
        let some = 0;
        for (let y = j * ch + (120 % ch); y < (j + 1) * ch + (120 % ch) && y < 240; y++)
          for (let x = i * cw; x < (i + 1) * cw; x++) {
            if (at(full, x, y)[0]) all++;
            if (at(cut, x, y)[0]) some++;
          }
        expect(some === 0 || some === all).toBe(true);
        if (some) shown++;
      }
    expect(shown).toBeGreaterThan(0);
    expect(lit(cut)).toBeLessThan(lit(full));
  });

  it('the SVG prints the same colours as the pixels, and see-through ink with no background', () => {
    // A light paper takes a dark ink (inks darken on it).
    const input = (background: Rgb | null) => ({
      layers: [
        layer(
          ramp,
          ascii({
            colour: { mode: 'ink', ink: background?.[0] === 250 ? [20, 30, 60] : [240, 200, 90] },
          }),
        ),
      ],
      dims: { w: 24, h: 24 },
      scale: 10,
      background,
    });
    for (const bg of [BLACK, [250, 240, 220]] as Rgb[]) {
      const f = renderPrintScreen(input(bg));
      const px = new Set<string>();
      for (let y = 0; y < f.h; y++)
        for (let x = 0; x < f.w; x++)
          px.add(
            '#' +
              at(f, x, y)
                .slice(0, 3)
                .map((v) => v.toString(16).padStart(2, '0'))
                .join(''),
          );
      const svg = new Set(
        [...printScreenSvg(input(bg)).matchAll(/fill="(#\w+)"/g)].map((m) => m[1]),
      );
      expect([...svg].sort()).toEqual([...px].sort());
    }
    expect(printScreenSvg(input(null))).toContain('fill-opacity=');
  });
});

const node = (patch: Partial<SceneNode> = {}): SceneNode => ({
  id: 'n',
  kind: 'image',
  motion: null,
  opacity: 100,
  assetId: 'a',
  placement: { x: 12, y: 12, scaleX: 1, scaleY: 1, rotationDeg: 0 },
  look: { ...layerLookFrom({ ...SCENE_LOOK_DEFAULT, style: 'ascii' }) },
  z: 0,
  crop: null,
  ...patch,
});

describe('on the canvas', () => {
  const assets = new Map([['a', raster(24, 24, (x) => x * 10)]]);
  const layersOf = (n: SceneNode) => sceneScreenLayers([n], SCENE_LOOK_DEFAULT, assets, null);

  it('a look with no Letter size uses the default', () => {
    const unset = layersOf(node())[0];
    expect(unset.look.style).toBe('ascii');
    const set = { ...unset, look: { ...unset.look, letterSize: LETTER_SIZE_DEFAULT } };
    expect(draw(unset).rgba).toEqual(draw(set).rgba);
  });

  it('a text layer keeps its dots', () => {
    expect(layersOf(node({ kind: 'text' }))[0].look.style).toBe('dither');
  });

  it('exports as indexed colours without losing any', () => {
    const f = draw(layersOf(node())[0]);
    const r = printFrameToRaster(f);
    for (let i = 0; i < f.w * f.h; i++) {
      const k = r.buf.get(i % f.w, Math.floor(i / f.w));
      expect(r.palette[k * 3]).toBe(f.rgba[i * 4]);
    }
  });

  it('Letter size moves with ∿, on one layer or the Whole canvas', () => {
    expect(movableParams(node(), 'ascii').slice(0, 3)).toEqual(['letterSize', 'glow', 'twinkle']);
    const wave = newWave('letterSize', LETTER_SIZE_DEFAULT);
    const sizes = (n: SceneNode, canvas: boolean) =>
      new Set(
        [0, 12, 24, 36].map(
          (frame) =>
            evaluateScene([n], SCENE_LOOK_DEFAULT, [], frame, 48, null, makeRng(1), new Set(), {
              dims: { w: 24, h: 24 },
              assetDims: () => ({ w: 24, h: 24 }),
              absFrame: frame,
              beat: { bpm: 120, offsetSec: 0, fps: 24, frames: 48, loopBeats: 4, song: false },
              canvasMods: canvas ? { letterSize: wave } : {},
            }).nodes[0].look.letterSize,
        ),
      );
    expect(sizes(node({ mods: { letterSize: wave } }), false).size).toBeGreaterThan(1);
    expect(sizes(node(), true).size).toBeGreaterThan(1);
  });
});

describe('saving', () => {
  it('each layer keeps its own Letter size', () => {
    expect(LAYER_LOOK_KEYS).toContain('letterSize');
    expect(layerLookFrom({ ...SCENE_LOOK_DEFAULT, letterSize: 7 }).letterSize).toBe(7);
  });

  it('a Library element’s id tells letter sizes apart; older elements keep their id', () => {
    const id = (patch: Partial<ElementScreen>) =>
      serializeLook({
        cellStyle: 'square',
        dotDensity: 10,
        dotSize: 10,
        dotGrow: true,
        dotInk: null,
        background: null,
        screen: { ...LOOK_SCREEN_DEFAULT, ...patch },
      } satisfies CompositeLook);
    expect(id({ style: 'ascii', letterSize: 4 })).not.toBe(id({ style: 'ascii', letterSize: 8 }));
    expect(id({ style: 'dither' })).toMatch(/\.10\.ink$/);
  });
});

// ---- Picture: the photo's or video's own colours ------------------------------------------

/** A raster whose colours come from `at`, its tones their grey (as a photo's do). */
function colourRaster(w: number, h: number, colour: (x: number, y: number) => Rgb): ScreenRaster {
  const rgb = new Uint8Array(w * h * 3);
  const r = raster(w, h, (x, y) => {
    const [a, b, c] = colour(x, y);
    rgb.set([a, b, c], (y * w + x) * 3);
    return (77 * a + 150 * b + 29 * c) >> 8;
  });
  return { ...r, rgb };
}
const picture = (patch: Partial<ScreenLook> = {}) =>
  ascii({ colour: { mode: 'picture', ink: [240, 240, 240] }, ...patch });
const RAINBOW = (x: number, y: number): Rgb => [
  (x * 37) % 256,
  (y * 53) % 256,
  ((x + y) * 29) % 256,
];

describe('Picture colours', () => {
  it('each letter takes the colour under it', () => {
    const f = draw(
      layer(
        colourRaster(24, 24, (x) => (x < 12 ? [255, 0, 0] : [0, 0, 255])),
        picture(),
      ),
    );
    const seen = (x0: number, x1: number) => {
      const s = [0, 0, 0];
      for (let y = 0; y < f.h; y++)
        for (let x = x0; x < x1; x++) at(f, x, y).forEach((v, c) => c < 3 && (s[c] += v));
      return s.map((v) => v > 0);
    };
    expect(seen(0, 120)).toEqual([true, false, false]);
    expect(seen(120, 240)).toEqual([false, false, true]);
  });

  it('a deep blue prints as bright as it looks, not as dark as its grey', () => {
    const f = draw(
      layer(
        colourRaster(24, 24, () => [0, 0, 255]),
        picture(),
      ),
    );
    let max = 0;
    for (let i = 2; i < f.rgba.length; i += 4) max = Math.max(max, f.rgba[i]);
    expect(max).toBe(255);
  });

  it('any picture fits the colours an exported frame can hold', () => {
    const f = renderPrintScreen({
      layers: [layer(colourRaster(192, 144, RAINBOW), picture(), 96)].map((l) => ({
        ...l,
        placement: { ...l.placement, y: 72 },
      })),
      dims: { w: 192, h: 144 },
      scale: 10,
      background: [6, 7, 14],
    });
    const r = printFrameToRaster(f);
    expect(r.palette.length / 3).toBeLessThanOrEqual(256);
    let wrong = 0;
    for (let i = 0; i < f.w * f.h; i++) {
      const k = r.buf.get(i % f.w, Math.floor(i / f.w)) * 3;
      for (let c = 0; c < 3; c++) if (r.palette[k + c] !== f.rgba[i * 4 + c]) wrong++;
    }
    expect(wrong).toBe(0);
  });

  it('a layer with no colours of its own prints in one ink; dots and bits always do', () => {
    const plain = raster(24, 24, (x) => x * 10);
    expect(draw(layer(plain, picture())).rgba).toEqual(draw(layer(plain)).rgba);
    expect(drawnColour('dither', 'picture')).toBe('ink');
    expect(drawnColour('ascii', 'picture')).toBe('picture');
    const l = sceneScreenLayers(
      [node({ look: { style: 'dither', colourMode: 'picture' } })],
      SCENE_LOOK_DEFAULT,
      new Map([['a', colourRaster(24, 24, RAINBOW)]]),
      null,
    )[0];
    expect(l.look.colour.mode).toBe('ink');
  });

  it('effects, a canvas effect and a Smear trail carry the colours along', () => {
    const r = colourRaster(24, 24, (x) => (x < 12 ? [200, 0, 0] : [0, 0, 200]));
    const cell = (a: CachedAsset, x: number) => [
      ...a.rgb!.slice((12 * 24 + x) * 3, (12 * 24 + x) * 3 + 3),
    ];
    const mirrored = applyLayerFx(r, { mirror: { mode: 'lr' } });
    expect(cell(mirrored, 20)).toEqual([200, 0, 0]);
    const blurred = applyLayerFx(r, { blur: { radius: 2 } });
    expect(cell(blurred, 12)[0]).toBeGreaterThan(0);
    expect(cell(blurred, 12)[2]).toBeGreaterThan(0);
    for (const fx of [{ posterize: { steps: 3 } }, { outline: { strength: 60 } }])
      expect(applyLayerFx(r, fx).rgb).toEqual(r.rgb);
    const laid = layOnCanvas(r, node(), { w: 24, h: 24 });
    expect(laid.rgb).toEqual(r.rgb);
    const now = colourRaster(24, 24, () => [0, 40, 0]);
    expect(cell(smearRaster(now, [{ raster: r, weight: 256 }]), 2)).toEqual([200, 0, 0]);
  });

  it('a canvas saved in its colours comes back with them; others save as before', async () => {
    const r = colourRaster(24, 24, RAINBOW);
    const grid = (mode: 'picture' | 'ink') =>
      resolveSceneGrid({
        nodes: [node({ look: { style: 'ascii', colourMode: mode } })],
        scene: SCENE_LOOK_DEFAULT,
        dims: { w: 24, h: 24 },
        assets: new Map([['a', r]]),
      });
    expect(grid('ink').rgb).toBeUndefined();
    const composite = sceneToneComposite(grid('picture'));
    expect(composite.rgb).toEqual(r.rgb);
    const build = (c: typeof composite) =>
      buildElement({
        composite: c,
        png: new Uint8Array([1, 2, 3]),
        thumbnail: 'data:image/png;base64,AAAA',
        source: 'record',
        aspect: 'square',
        palette: 'two',
        matrix: 8,
        createdAt: 1,
      });
    const built = await build(composite);
    const { rgb: _rgb, ...noColour } = composite;
    void _rgb;
    expect((await build(noColour)).record.id).not.toBe(built.record.id);
    expect(referencedHashes(built.record)).toContain(built.record.rgbHash);
    const back = await parseElementFile(encodeElementFile(built));
    expect(back.blobs.find((b) => b.hash === back.record.rgbHash)?.bytes).toEqual(r.rgb);
  });
});

// ---- Glow: a halo of dots around bright letters ---------------------------------------------

describe('Glow', () => {
  /** A bright square in the middle of an otherwise empty layer. */
  const lamp = (colour: Rgb = [255, 255, 255]): ScreenRaster => {
    const r = colourRaster(24, 24, (x, y) =>
      x >= 9 && x < 15 && y >= 9 && y < 15 ? colour : [0, 0, 0],
    );
    return r;
  };

  it('0 (and a look with none) draws exactly the letters', () => {
    const r = lamp();
    expect(draw(layer(r, ascii({ glow: 0 }))).rgba).toEqual(draw(layer(r)).rgba);
  });

  it('more Glow lights more dots, never touches a letter, and fades with distance', () => {
    const r = lamp();
    const plain = draw(layer(r));
    const dots = [30, 60, 100].map((glow) => {
      const f = draw(layer(r, ascii({ glow })));
      let changed = 0;
      for (let i = 0; i < f.rgba.length; i += 4)
        if (plain.rgba[i] && f.rgba[i] !== plain.rgba[i]) changed++;
      expect(changed).toBe(0);
      return lit(f) - lit(plain);
    });
    expect(dots[0]).toBeGreaterThan(0);
    expect(dots[1]).toBeGreaterThan(dots[0]);
    expect(dots[2]).toBeGreaterThan(dots[1]);
    // Rows just above the lamp (its top is at 90) hold more light than rows further out.
    const f = draw(layer(r, ascii({ glow: 100 })));
    const row = (y0: number, y1: number) => {
      let n = 0;
      for (let y = y0; y < y1; y++) for (let x = 90; x < 150; x++) if (at(f, x, y)[0]) n++;
      return n;
    };
    expect(row(76, 84)).toBeGreaterThan(row(66, 74));
    expect(row(0, 40)).toBe(0);
  });

  it('moving a layer moves its glow exactly, at the edge of the canvas too', () => {
    const r = lamp();
    const a = draw(layer(r, ascii({ glow: 80 }), 9));
    const b = draw(layer(r, ascii({ glow: 80 }), 12.3));
    let off = 0;
    for (let y = 0; y < a.h; y++)
      for (let x = 0; x + 33 < a.w; x++) if (at(b, x + 33, y)[0] !== at(a, x, y)[0]) off++;
    expect(off).toBe(0);
    // Half off the canvas: what is left shows the same glow.
    const c = draw(layer(r, ascii({ glow: 80 }), 0));
    for (let y = 0; y < c.h; y++)
      for (let x = 0; x + 123 < b.w; x++) if (at(b, x + 123, y)[0] !== at(c, x, y)[0]) off++;
    expect(off).toBe(0);
  });

  it('takes the colour of the letter lighting it and stays inside one frame of colours', () => {
    const f = draw(layer(lamp([255, 0, 0]), picture({ glow: 100 })));
    for (let i = 0; i < f.rgba.length; i += 4) expect(f.rgba[i + 2]).toBe(0);
    const busy = renderPrintScreen({
      layers: [
        {
          ...layer(colourRaster(192, 144, RAINBOW), picture({ glow: 100, letterSize: 4 })),
          placement: { x: 96, y: 72, scaleX: 1, scaleY: 1, rotationDeg: 0 },
        },
      ],
      dims: { w: 192, h: 144 },
      scale: 10,
      background: [6, 7, 14],
    });
    const seen = new Set<number>();
    for (let i = 0; i < busy.rgba.length; i += 4)
      seen.add((busy.rgba[i] << 16) | (busy.rgba[i + 1] << 8) | busy.rgba[i + 2]);
    expect(seen.size).toBeLessThanOrEqual(255);
  });

  it('is saved, moves with ∿ and tells Library elements apart', () => {
    expect(layerLookFrom({ ...SCENE_LOOK_DEFAULT, glow: 40 }).glow).toBe(40);
    const wave = newWave('glow', 20);
    const at0 = (frame: number, canvas: boolean) =>
      evaluateScene(
        [node(canvas ? {} : { mods: { glow: wave } })],
        SCENE_LOOK_DEFAULT,
        [],
        frame,
        48,
        null,
        makeRng(1),
        new Set(),
        {
          dims: { w: 24, h: 24 },
          assetDims: () => ({ w: 24, h: 24 }),
          absFrame: frame,
          beat: { bpm: 120, offsetSec: 0, fps: 24, frames: 48, loopBeats: 4, song: false },
          canvasMods: canvas ? { glow: wave } : {},
        },
      ).nodes[0].look.glow;
    for (const canvas of [false, true])
      expect(new Set([0, 6, 12, 24].map((f) => at0(f, canvas))).size).toBeGreaterThan(1);
    const id = (glow?: number) =>
      serializeLook({
        cellStyle: 'square',
        dotDensity: 10,
        dotSize: 10,
        dotGrow: true,
        dotInk: null,
        background: null,
        screen: {
          ...LOOK_SCREEN_DEFAULT,
          style: 'ascii',
          letterSize: 4,
          ...(glow ? { glow } : {}),
        },
      } satisfies CompositeLook);
    expect(id(40)).not.toBe(id());
  });
});

// ---- Scramble and Drop: the letters' own animations ------------------------------------------

describe('Scramble and Drop', () => {
  const white = new Map([['a', raster(24, 24, () => 200)]]);
  const beat = { bpm: 120, offsetSec: 0, fps: 24, frames: 48, loopBeats: 4, song: false };
  /** The layer as frame `frame` of a 48-frame loop draws it (null = at rest). */
  const frameOf = (fx: SceneNode['fx'], frame: number | null, patch: Partial<SceneNode> = {}) => {
    const n = node({ fx, ...patch });
    const nodes =
      frame === null
        ? [n]
        : evaluateScene([n], SCENE_LOOK_DEFAULT, [], frame % 48, 48, null, makeRng(1), new Set(), {
            dims: { w: 24, h: 24 },
            assetDims: () => ({ w: 24, h: 24 }),
            absFrame: frame,
            beat,
          }).nodes;
    return draw(sceneScreenLayers(nodes, SCENE_LOOK_DEFAULT, white, null)[0]);
  };
  const same = (a: PrintFrame, b: PrintFrame) => Buffer.from(a.rgba).equals(Buffer.from(b.rgba));
  const scramble = { scramble: { amount: 100, speed: 4 } };
  const drop = (dir: 'down' | 'up', amount = 100) => ({ drop: { dir, amount, speed: 14 } });

  it('both move, close their loop exactly, and rest on frame 0', () => {
    for (const fx of [scramble, drop('down'), drop('up'), { ...scramble, ...drop('down') }]) {
      const first = frameOf(fx, 0);
      expect(same(first, frameOf(fx, 7))).toBe(false);
      expect(same(first, frameOf(fx, 48))).toBe(true);
      expect(same(frameOf(fx, 11), frameOf(fx, 59))).toBe(true);
      expect(same(first, frameOf(fx, null))).toBe(true);
    }
  });

  it('Scramble keeps the picture: letters of the same weight, only as many as Amount says', () => {
    const count = (amount: number) => {
      let changed = 0;
      for (let j = 0; j < 40; j++)
        for (let i = 0; i < 40; i++) {
          const m = { turns: 0.5, beats: 4, scramble: { amount, speed: 4 } };
          const l = movedLetter(m, 0.95, i, j);
          if (l === null) continue;
          changed++;
          expect(letterDots(l).length).toBeGreaterThan(9);
        }
      return changed / 1600;
    };
    expect(count(0)).toBe(0);
    expect(count(100)).toBe(1);
    expect(count(30)).toBeGreaterThan(0.2);
    expect(count(30)).toBeLessThan(0.4);
  });

  it('Drop falls down or up: its bright heads move that way', () => {
    for (const dir of ['down', 'up'] as const) {
      const heads = (turns: number, i: number) => {
        const m = { turns, beats: 4, ...drop(dir) };
        const tones = Array.from({ length: 28 }, (_, j) => dropTone(m, 0.5, i, j));
        return tones.indexOf(Math.max(...tones));
      };
      let moved = 0;
      for (let i = 0; i < 20; i++) {
        const step = (heads(0.04, i) - heads(0, i) + 28 * 2) % 28;
        const forward = dir === 'down' ? step : (28 - step) % 28;
        expect(forward).toBeLessThan(14);
        moved += forward;
      }
      expect(moved).toBeGreaterThan(20);
    }
  });

  it('Drop at 0 leaves the picture as bright as it was; dark places stay dark', () => {
    const m = { turns: 0.3, beats: 4, ...drop('down', 0) };
    expect(dropTone(m, 0.7, 3, 9)).toBe(0.7);
    expect(dropTone({ ...m, ...drop('down') }, 0, 3, 9)).toBe(0);
  });

  it('only letters move, and a Whole canvas effect keeps them moving', () => {
    const dither = { look: { style: 'dither' as const } };
    expect(same(frameOf(scramble, 0, dither), frameOf(scramble, 9, dither))).toBe(true);
    const fxd = applyCanvasFx(
      [node({ fx: { ...scramble, ...drop('up') } })],
      white,
      { w: 24, h: 24 },
      {
        mirror: { mode: 'lr' },
      },
    );
    expect(fxd.nodes[0].fx).toEqual({ ...scramble, ...drop('up') });
    expect(CANVAS_FX_KINDS).not.toContain('drop');
  });

  it('the amounts move with ∿', () => {
    const seen = new Set<number>();
    for (const f of [0, 6, 12, 24]) {
      const n = evaluateScene(
        [node({ fx: drop('down', 50), mods: { 'fx.drop.amount': newWave('fx.drop.amount', 50) } })],
        SCENE_LOOK_DEFAULT,
        [],
        f,
        48,
        null,
        makeRng(1),
        new Set(),
        { dims: { w: 24, h: 24 }, assetDims: () => ({ w: 24, h: 24 }), absFrame: f, beat },
      ).nodes[0];
      seen.add(n.fx!.drop!.amount);
    }
    expect(seen.size).toBeGreaterThan(1);
  });
});

// ---- Rain: code pouring out of the picture's edges -------------------------------------------

describe('Rain', () => {
  // A 10 × 6 block in the middle of the 24 × 24 canvas: x 70..170, y 90..150 on the output.
  const block = new Map([['a', raster(10, 6, () => 220)]]);
  const beat = { bpm: 120, offsetSec: 0, fps: 24, frames: 48, loopBeats: 4, song: false };
  const frameOf = (
    fx: SceneNode['fx'],
    frame: number | null,
    patch: Partial<SceneNode> = {},
    assets = block,
  ) => {
    const n = node({ fx, look: { ...node().look, letterSize: 2 }, ...patch });
    const nodes =
      frame === null
        ? [n]
        : evaluateScene([n], SCENE_LOOK_DEFAULT, [], frame % 48, 48, null, makeRng(1), new Set(), {
            dims: { w: 24, h: 24 },
            assetDims: () => ({ w: 10, h: 6 }),
            absFrame: frame,
            beat,
          }).nodes;
    return draw(sceneScreenLayers(nodes, SCENE_LOOK_DEFAULT, assets, null)[0]);
  };
  const rain = (dir: 'down' | 'up', amount = 100) => ({ rain: { dir, amount, speed: 12 } });
  const same = (a: PrintFrame, b: PrintFrame) => Buffer.from(a.rgba).equals(Buffer.from(b.rgba));
  /** Lit pixels in a box. */
  const inBox = (f: PrintFrame, x0: number, x1: number, y0: number, y1: number) => {
    let n = 0;
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) if (at(f, x, y)[0]) n++;
    return n;
  };

  it('Down pours out below the picture to the bottom of the canvas, Up above it to the top', () => {
    const plain = frameOf(undefined, 5);
    const down = frameOf(rain('down'), 5);
    const up = frameOf(rain('up'), 5);
    expect(inBox(plain, 0, 240, 170, 240)).toBe(0);
    expect(inBox(down, 0, 240, 170, 240)).toBeGreaterThan(100);
    expect(inBox(down, 0, 240, 0, 75)).toBe(0);
    expect(inBox(up, 0, 240, 0, 75)).toBeGreaterThan(100);
    expect(inBox(up, 0, 240, 170, 240)).toBe(0);
    // Only under the picture, never beside it.
    expect(inBox(down, 0, 40, 0, 240) + inBox(down, 200, 240, 0, 240)).toBe(0);
    // The picture itself is untouched.
    for (let y = 95; y < 145; y++)
      for (let x = 80; x < 160; x++) expect(at(down, x, y)[0]).toBe(at(plain, x, y)[0]);
  });

  it('moves, closes its loop exactly, rests on frame 0, and runs with the others', () => {
    for (const fx of [
      rain('down'),
      rain('up'),
      { ...rain('down'), scramble: { amount: 100, speed: 4 } },
    ]) {
      const first = frameOf(fx, 0);
      expect(same(first, frameOf(fx, 7))).toBe(false);
      expect(same(first, frameOf(fx, 48))).toBe(true);
      expect(same(first, frameOf(fx, null))).toBe(true);
    }
  });

  it('more Amount means more streams; 0 means none', () => {
    const lit = (amount: number) => inBox(frameOf(rain('down', amount), 5), 0, 240, 170, 240);
    expect(lit(0)).toBe(0);
    expect(lit(100)).toBeGreaterThan(lit(25));
  });

  it('a layer above the canvas still rains into it, and moving a layer moves its rain', () => {
    const above = { placement: { x: 12, y: -5, scaleX: 1, scaleY: 1, rotationDeg: 0 } };
    expect(inBox(frameOf(rain('down'), 5, above), 0, 240, 0, 240)).toBeGreaterThan(100);
    const a = frameOf(rain('down'), 5);
    const b = frameOf(rain('down'), 5, {
      placement: { x: 13.7, y: 12, scaleX: 1, scaleY: 1, rotationDeg: 0 },
    });
    let off = 0;
    for (let y = 0; y < a.h; y++)
      for (let x = 0; x + 17 < a.w; x++) if (at(b, x + 17, y)[0] !== at(a, x, y)[0]) off++;
    expect(off).toBe(0);
  });

  it('keeps the colour of the edge it falls from, inside an exported frame’s colours', () => {
    const red = new Map([
      ['a', colourRaster(10, 6, (_, y) => (y > 2 ? [255, 0, 0] : [0, 0, 255]))],
    ]);
    const look = { ...node().look, letterSize: 2, colourMode: 'picture' as const, glow: 50 };
    const f = frameOf(rain('down'), 5, { look }, red);
    let blue = 0;
    for (let y = 180; y < 240; y++) for (let x = 0; x < 240; x++) if (at(f, x, y)[2]) blue++;
    expect(blue).toBe(0);
    expect(inBox(f, 0, 240, 180, 240)).toBeGreaterThan(50);
    expect(printFrameToRaster(f).palette.length / 3).toBeLessThanOrEqual(256);
  });

  it('stays inside an animation window', () => {
    const f = frameOf(rain('down'), 5, { window: { x: 0, y: 0, w: 24, h: 18 } });
    expect(inBox(f, 0, 240, 185, 240)).toBe(0);
    expect(inBox(f, 0, 240, 160, 180)).toBeGreaterThan(0);
  });
});

// ---- Twinkle: each letter brightens and fades in its own time ---------------------------------

describe('Twinkle', () => {
  const grey = new Map([['a', raster(24, 24, () => 150)]]);
  const beat = { bpm: 120, offsetSec: 0, fps: 24, frames: 48, loopBeats: 4, song: false };
  const evalAt = (frame: number, patch: Partial<SceneNode>, canvasMods = {}) =>
    evaluateScene(
      [node(patch)],
      SCENE_LOOK_DEFAULT,
      [],
      frame % 48,
      48,
      null,
      makeRng(1),
      new Set(),
      {
        dims: { w: 24, h: 24 },
        assetDims: () => ({ w: 24, h: 24 }),
        absFrame: frame,
        beat,
        canvasMods,
      },
    ).nodes;
  const withTwinkle = (twinkle: number, more = {}) => ({
    look: { ...node().look, letterSize: 2, twinkle, ...more },
  });
  const frameOf = (twinkle: number, frame: number | null, more = {}) => {
    const patch = withTwinkle(twinkle, more);
    const nodes = frame === null ? [node(patch)] : evalAt(frame, patch);
    return draw(sceneScreenLayers(nodes, SCENE_LOOK_DEFAULT, grey, null)[0]);
  };
  const same = (a: PrintFrame, b: PrintFrame) => Buffer.from(a.rgba).equals(Buffer.from(b.rgba));

  it('0 is still; on, it moves, closes its loop exactly and rests on frame 0', () => {
    expect(same(frameOf(0, 3), frameOf(0, 20))).toBe(true);
    for (const more of [{}, { colourMode: 'palette', palette: 'dusk' }, { glow: 60 }]) {
      const first = frameOf(80, 0, more);
      expect(same(first, frameOf(80, 9, more))).toBe(false);
      expect(same(first, frameOf(80, 48, more))).toBe(true);
      expect(same(frameOf(80, 11, more), frameOf(80, 59, more))).toBe(true);
      expect(same(first, frameOf(80, null, more))).toBe(true);
    }
  });

  it('changes how bright letters are, never which letters', () => {
    const a = frameOf(100, 0);
    const b = frameOf(100, 13);
    let moved = 0;
    for (let i = 0; i < a.rgba.length; i += 4) if (!a.rgba[i] !== !b.rgba[i]) moved++;
    expect(moved).toBe(0);
  });

  it('letters keep their own time, and stay between dark and full', () => {
    const m = { turns: 0.37, beats: 16, twinkle: 100 };
    const seen = new Set<number>();
    for (let i = 0; i < 200; i++) {
      const v = twinkleShade(m, 0.6, i, 7);
      expect(v).toBeGreaterThan(0);
      expect(v).toBeLessThanOrEqual(1);
      seen.add(Math.round(v * 20));
    }
    expect(seen.size).toBeGreaterThan(8);
    expect(twinkleShade(m, 0, 3, 3)).toBe(0);
  });

  it('is saved, moves with ∿ on a layer or the Whole canvas, and tells elements apart', () => {
    expect(layerLookFrom({ ...SCENE_LOOK_DEFAULT, twinkle: 40 }).twinkle).toBe(40);
    const wave = newWave('twinkle', 10);
    const values = (patch: Partial<SceneNode>, canvas = {}) =>
      new Set([0, 6, 12, 24].map((f) => evalAt(f, patch, canvas)[0].look.twinkle));
    expect(values({ mods: { twinkle: wave } }).size).toBeGreaterThan(1);
    expect(values({}, { twinkle: wave }).size).toBeGreaterThan(1);
    expect(evalAt(12, { mods: { twinkle: wave } })[0].lettersAt?.turns).toBe(0.25);
    const id = (twinkle?: number) =>
      serializeLook({
        cellStyle: 'square',
        dotDensity: 10,
        dotSize: 10,
        dotGrow: true,
        dotInk: null,
        background: null,
        screen: { ...LOOK_SCREEN_DEFAULT, style: 'ascii', ...(twinkle ? { twinkle } : {}) },
      } satisfies CompositeLook);
    expect(id(40)).not.toBe(id());
  });
});
