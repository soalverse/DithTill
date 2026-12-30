import { useEffect, useRef, useState } from 'react';
import { useSceneStore, type SceneNode } from '../state/scene-store';
import { getAssetCache } from './scene-assets';
import { litBox } from './lit-box';
import { layerKind, type LayerKind } from './layer-names';

const W = 44;
const H = 30;
/** What stands in for a layer with nothing drawn yet. */
const SIGN: Record<LayerKind, string> = {
  photo: '▣',
  drawing: '✎',
  video: '▶',
  element: '▣',
  visualizer: '≋',
  text: 'T',
  recording: '●',
};

/** A tiny picture of one layer, cropped to what is in it. */
export function LayerThumb({ node }: { node: SceneNode }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const rev = useSceneStore((s) => s.rev);
  const [blank, setBlank] = useState(true);
  useEffect(() => {
    // A slider drag changes the scene many times a second: draw once it settles.
    const t = window.setTimeout(() => {
      const ctx = ref.current?.getContext('2d');
      const a = getAssetCache().get(node.assetId);
      const box = a && litBox(a);
      setBlank(!box);
      if (!ctx) return;
      ctx.clearRect(0, 0, W, H);
      if (!a || !box) return;
      const k = Math.min(W / box.w, H / box.h);
      const [w, h] = [Math.max(1, Math.round(box.w * k)), Math.max(1, Math.round(box.h * k))];
      const img = ctx.createImageData(w, h);
      for (let y = 0; y < h; y++)
        for (let x = 0; x < w; x++) {
          const i =
            (box.y + Math.min(box.h - 1, Math.floor((y + 0.5) / k))) * a.w +
            box.x +
            Math.min(box.w - 1, Math.floor((x + 0.5) / k));
          if (!a.covered[i]) continue;
          const o = (y * w + x) * 4;
          for (let c = 0; c < 3; c++) img.data[o + c] = a.rgb ? a.rgb[i * 3 + c] : a.tones[i];
          img.data[o + 3] = 255;
        }
      ctx.putImageData(img, Math.floor((W - w) / 2), Math.floor((H - h) / 2));
    }, 120);
    return () => window.clearTimeout(t);
  }, [node.assetId, node.image, rev]);
  return (
    <span className="scr-thumb" aria-hidden="true">
      <canvas ref={ref} width={W} height={H} />
      {blank && <span className="scr-thumb-sign">{SIGN[layerKind(node)]}</span>}
    </span>
  );
}
