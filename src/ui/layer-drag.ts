// Dragging a layer up or down its list to reorder the stack, shared by the
// Layers list and the slim bar. Press a row and move past a few px → it follows the pointer;
// release over another row's slot to move it there (ONE undo step). A press without movement
// is a plain pick. Pointer events (not HTML5 drag) so it works the same in the desktop
// webview, where file-drop handling can swallow native drags.
import { useRef, useState, type PointerEvent, type RefObject } from 'react';
import { useSceneStore } from '../state/scene-store';

/** The slot (0 = top) a pointer at `y` is over, given each row's top + height in order. */
export function slotUnder(rows: readonly { top: number; height: number }[], y: number): number {
  const i = rows.findIndex((r) => y < r.top + r.height);
  return i < 0 ? Math.max(0, rows.length - 1) : i;
}

/** `count` layers, top first, each row marked `data-slot` inside `listRef`. */
export function useLayerDrag(
  listRef: RefObject<HTMLElement | null>,
  count: number,
  locked: boolean,
  onPick: (id: string) => void,
) {
  const [drag, setDrag] = useState<{ id: string; over: number } | null>(null);
  const press = useRef<{ id: string; y: number; moved: boolean } | null>(null);
  const cancel = () => {
    press.current = null;
    setDrag(null);
  };
  return {
    drag,
    /** The pointer handlers for one layer's row. */
    row: (id: string) => ({
      onPointerDown: (e: PointerEvent<HTMLButtonElement>) => {
        if (locked || e.button !== 0) return;
        press.current = { id, y: e.clientY, moved: false };
        e.currentTarget.setPointerCapture(e.pointerId);
      },
      onPointerMove: (e: PointerEvent<HTMLButtonElement>) => {
        const p = press.current;
        if (!p) return;
        if (!p.moved && Math.abs(e.clientY - p.y) < 5) return;
        p.moved = true;
        const rows = [...(listRef.current?.querySelectorAll('[data-slot]') ?? [])];
        const over = slotUnder(
          rows.map((r) => r.getBoundingClientRect()),
          e.clientY,
        );
        setDrag({ id: p.id, over });
      },
      onPointerUp: () => {
        const p = press.current;
        press.current = null;
        setDrag(null);
        if (!p) return;
        // Stack slot (top-first) → bottom-up z index.
        if (p.moved && drag) useSceneStore.getState().moveLayer(drag.id, count - 1 - drag.over);
        else onPick(id);
      },
      onPointerCancel: cancel,
    }),
  };
}
