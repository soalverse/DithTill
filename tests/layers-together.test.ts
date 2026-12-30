// =============================================================================
// Two things people read off the Layers list: a layer's name belongs to the layer (it never
// swaps when the stack is reordered), and Whole canvas + Move takes every layer along.
// =============================================================================
import { beforeEach, describe, expect, it } from 'vitest';
import { IMAGE_PARAMS_DEFAULT, useSceneStore, type SceneNode } from '../src/state/scene-store';
import { layerNames } from '../src/ui/layer-names';

const layer = (id: string, z: number, patch: Partial<SceneNode> = {}): SceneNode => ({
  id,
  assetId: `asset-${id}`,
  kind: 'paint',
  z,
  placement: { x: 96, y: 72, scaleX: 1, scaleY: 1, rotationDeg: 0 },
  crop: null,
  look: {},
  motion: null,
  opacity: 100,
  ...patch,
});
const st = () => useSceneStore.getState();
const get = (id: string) => st().nodes.find((n) => n.id === id)!;
const names = () => Object.fromEntries(layerNames(st().nodes));
const DIMS = { w: 192, h: 144 };

beforeEach(() => {
  useSceneStore.setState({
    nodes: [
      layer('node-1', 1, { kind: 'image', image: { ...IMAGE_PARAMS_DEFAULT } }),
      layer('node-2', 2),
      layer('node-10', 3, {
        kind: 'image',
        image: { ...IMAGE_PARAMS_DEFAULT },
        placement: { x: 96, y: 72, scaleX: -1, scaleY: 1, rotationDeg: 0 },
      }),
      layer('node-11', 4, { window: { x: 10, y: 10, w: 20, h: 20 } }),
    ],
    selected: [],
  });
});

describe('layer names', () => {
  it('stay with their layer when the stack is reordered', () => {
    const before = names();
    expect(before).toEqual({
      'node-1': 'Photo 1',
      'node-10': 'Photo 2',
      'node-2': 'Drawing 1',
      'node-11': 'Drawing 2',
    });
    st().moveLayer('node-10', 0);
    st().moveLayer('node-2', 3);
    expect(names()).toEqual(before);
    expect(get('node-10').z).toBe(1);
    expect(get('node-2').z).toBe(4);
  });
});

describe('Whole canvas + Move', () => {
  it('moves every layer by the same amount, a flipped photo and a window too', () => {
    st().shiftAll(st().nodes, 24, -12, DIMS);
    expect(get('node-2').placement).toMatchObject({ x: 120, y: 60 });
    expect(get('node-11').placement).toMatchObject({ x: 120, y: 60 });
    expect(get('node-11').window).toEqual({ x: 34, y: -2, w: 20, h: 20 });
    // A photo's frame stays; its picture moves inside it (mirrored when flipped).
    expect(get('node-1').placement).toMatchObject({ x: 96, y: 72 });
    expect(get('node-1').image).toMatchObject({ offsetX: 24 / 192, offsetY: -12 / 144 });
    expect(get('node-10').image).toMatchObject({ offsetX: -24 / 192, offsetY: -12 / 144 });
  });

  it('always measures from the start of the drag, so going back puts everything back', () => {
    const from = st().nodes;
    st().shiftAll(from, 30, 30, DIMS);
    st().shiftAll(from, 5, 0, DIMS);
    expect(get('node-2').placement).toMatchObject({ x: 101, y: 72 });
    st().shiftAll(from, 0, 0, DIMS);
    for (const n of from) {
      expect(get(n.id).placement).toEqual(n.placement);
      if (n.image) expect(get(n.id).image).toMatchObject({ offsetY: n.image.offsetY });
    }
  });
});
