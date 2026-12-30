import { useRef, useState, type ReactNode } from 'react';
import { useSceneStore } from '../../state/scene-store';
import { useLoopStore } from '../../state/loop-store';
import { useModeStore } from '../../state/mode-store';
import { liveAbsFrame } from '../audio-engine';
import { redo, undo, useHistory } from '../history';
import { hasCutout, toggleBackground, useRemoving } from '../image-layers';
import { useLayerDrag } from '../layer-drag';
import { LayerMenu, type LayerMenuAt } from '../LayerMenu';
import { layerNames } from '../layer-names';
import { AddLayerMenu } from '../LayersDoor';
import { LayerThumb } from '../LayerThumb';

// The side menus stepped aside: the everyday buttons, each a picture with its word under it.

const icon = (d: string) => (
  <svg viewBox="0 0 20 20" width="20" height="20" aria-hidden="true">
    <path
      d={d}
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinejoin="round"
      strokeLinecap="round"
    />
  </svg>
);
const ICON = {
  menu: icon('M3 5h14M3 10h14M3 15h14'),
  draw: icon('M4 16l1.6-5L13.5 3.2l3.3 3.3L9 14.4z'),
  erase: icon('M3 13l7-8 6 5-6 6H6zM8.5 16.5H17'),
  move: icon(
    'M10 2v16M2 10h16M7.5 4.5L10 2l2.5 2.5M7.5 15.5L10 18l2.5-2.5M4.5 7.5L2 10l2.5 2.5M15.5 7.5L18 10l-2.5 2.5',
  ),
  library: icon('M3 3h6v6H3zM11 3h6v6h-6zM3 11h6v6H3zM11 11h6v6h-6z'),
  // A figure with its surroundings dashed away.
  background: icon(
    'M10 6.2a2.3 2.3 0 1 0 0 4.6 2.3 2.3 0 0 0 0-4.6M5.8 17c0-2.8 1.8-4.3 4.2-4.3s4.2 1.5 4.2 4.3M2.5 6V2.5H6M14 2.5h3.5V6M2.5 11v2M17.5 11v2',
  ),
  play: icon('M6 3.5l10 6.5-10 6.5z'),
  pause: icon('M6.5 4v12M13.5 4v12'),
  save: icon('M10 3v9M6.5 8.5L10 12l3.5-3.5M3.5 13v3.5h13V13'),
  settings: icon('M3 6h7M14 6h3M12 4v4M3 14h3M10 14h7M8 12v4'),
};

function SlimButton({
  glyph,
  label,
  title,
  on,
  disabled,
  onClick,
}: {
  glyph: ReactNode;
  label: string;
  title: string;
  /** Lit; leave out for a button that is never "on". */
  on?: boolean;
  disabled?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      className={`scr-slim-b${on ? ' is-on' : ''}`}
      aria-pressed={on}
      title={title}
      disabled={disabled}
      onClick={onClick}
    >
      {glyph}
      <span className="scr-slim-word">{label}</span>
    </button>
  );
}

/** Left: the tools, the brush's size and the way to the Library. */
export function SlimLeft({ onOpen }: { onOpen: () => void }) {
  const tool = useSceneStore((s) => s.tool);
  const brush = useSceneStore((s) => s.brush);
  const recording = useLoopStore((s) => s.transport === 'recording');
  const now = tool === 'arrange' ? 'move' : brush.tool === 'eraser' ? 'erase' : 'draw';
  const pick = (t: 'draw' | 'erase' | 'move') => {
    const st = useSceneStore.getState();
    if (t === 'move') return st.setTool('arrange');
    st.setTool('paint');
    st.setBrush({ tool: t === 'erase' ? 'eraser' : 'brush' });
  };
  const resize = (by: number) =>
    useSceneStore.getState().setBrush({ size: Math.min(24, Math.max(1, brush.size + by)) });
  return (
    <aside className="scr-slim scr-slim--l" aria-label="Tools">
      <SlimButton
        glyph={ICON.menu}
        label="Look"
        title="Open the full menu: tools, look, colours and canvas"
        onClick={onOpen}
      />
      <span className="scr-slim-sep" />
      <SlimButton
        glyph={ICON.draw}
        label="Draw"
        title="Draw on the canvas"
        on={now === 'draw'}
        onClick={() => pick('draw')}
      />
      <SlimButton
        glyph={ICON.erase}
        label="Erase"
        title="Rub out what you drew, or parts of a photo"
        on={now === 'erase'}
        onClick={() => pick('erase')}
      />
      <SlimButton
        glyph={ICON.move}
        label="Move"
        title="Move and resize layers"
        on={now === 'move'}
        onClick={() => pick('move')}
      />
      {now !== 'move' && (
        <div className="scr-slim-size" role="group" aria-label="Brush size">
          <span className="scr-slim-word">Size {brush.size}</span>
          <button
            type="button"
            className="scr-slim-half"
            aria-label="Smaller brush"
            title="Smaller brush"
            disabled={brush.size <= 1}
            onClick={() => resize(-1)}
          >
            −
          </button>
          <button
            type="button"
            className="scr-slim-half"
            aria-label="Bigger brush"
            title="Bigger brush"
            disabled={brush.size >= 24}
            onClick={() => resize(1)}
          >
            +
          </button>
        </div>
      )}
      <span className="scr-slim-sep" />
      <SlimButton
        glyph={ICON.library}
        label="Library"
        title={recording ? 'Finish the take first' : 'Your projects and saved pictures'}
        disabled={recording}
        onClick={() => useModeStore.getState().setMode('library')}
      />
    </aside>
  );
}

/** The layers, top first: tap one to pick it, drag it up or down to reorder. */
function SlimLayers() {
  const nodes = useSceneStore((s) => s.nodes);
  const selected = useSceneStore((s) => s.selected);
  const locked = useLoopStore((s) => s.transport !== 'stopped');
  const listRef = useRef<HTMLDivElement>(null);
  const [menu, setMenu] = useState<LayerMenuAt | null>(null);
  const stack = [...nodes].sort((a, b) => b.z - a.z);
  const names = layerNames(nodes);
  const { drag, row } = useLayerDrag(listRef, stack.length, locked, (id) =>
    useSceneStore.getState().setSelection([id]),
  );
  if (!stack.length) return null;
  return (
    <div className="scr-slim-layers" role="listbox" aria-label="Layers, top first" ref={listRef}>
      {menu && <LayerMenu at={menu} onClose={() => setMenu(null)} />}
      <button
        type="button"
        role="option"
        aria-selected={selected.length === 0}
        className={`scr-slim-all${selected.length === 0 ? ' is-sel' : ''}`}
        disabled={locked}
        title="Whole canvas: pick every layer at once"
        onClick={() => useSceneStore.getState().clearSelection()}
      >
        ◇ All
      </button>
      {stack.map((n, i) => {
        const name = names.get(n.id) ?? 'Layer';
        const dragging = drag?.id === n.id;
        return (
          <button
            type="button"
            role="option"
            key={n.id}
            data-slot={i}
            aria-selected={selected.includes(n.id)}
            className={`scr-slim-layer${selected.includes(n.id) ? ' is-sel' : ''}${dragging ? ' is-drag' : ''}${drag && !dragging && drag.over === i ? ' is-drop' : ''}${n.hidden ? ' is-hidden' : ''}`}
            disabled={locked}
            title={
              locked
                ? 'Stop the loop to arrange layers'
                : `${name}: pick it, or drag it up or down to change what is on top. Right-click for more.`
            }
            onContextMenu={(e) => {
              e.preventDefault();
              if (!locked) setMenu({ nodeId: n.id, name, x: e.clientX, y: e.clientY });
            }}
            {...row(n.id)}
          >
            <LayerThumb node={n} />
            <span className="scr-slim-word">{name}</span>
          </button>
        );
      })}
    </div>
  );
}

/** Take the picked photo's background away, or bring it back. There once a photo is. */
function SlimBackground() {
  const nodes = useSceneStore((s) => s.nodes);
  const selected = useSceneStore((s) => s.selected);
  const locked = useLoopStore((s) => s.transport !== 'stopped');
  const removing = useRemoving((s) => s.id);
  if (!nodes.some((n) => n.kind === 'image')) return null;
  const photo =
    selected.length === 1
      ? nodes.find((n) => n.id === selected[0] && n.kind === 'image')
      : undefined;
  const gone = !!photo && hasCutout(photo);
  return (
    <SlimButton
      glyph={ICON.background}
      label={removing ? 'Working…' : gone ? 'Restore background' : 'Remove background'}
      title={
        !photo
          ? 'Pick a photo first, then this removes its background'
          : gone
            ? 'Bring this photo’s background back'
            : 'Remove this photo’s background and keep the subject'
      }
      on={gone}
      disabled={!photo || locked || removing !== null}
      onClick={() => photo && void toggleBackground(photo)}
    />
  );
}

/** Right: add, the layers, background, undo, play, save and settings. */
export function SlimRight({
  onOpen,
  onProject,
  onSettings,
}: {
  onOpen: () => void;
  onProject: () => void;
  onSettings: () => void;
}) {
  const canUndo = useHistory((s) => s.canUndo);
  const canRedo = useHistory((s) => s.canRedo);
  const transport = useLoopStore((s) => s.transport);
  const animate = useLoopStore((s) => s.animate);
  const empty = useSceneStore((s) => s.nodes.length === 0);
  const playing = transport === 'playing';
  return (
    <aside className="scr-slim scr-slim--r" aria-label="Quick actions">
      <SlimButton
        glyph={ICON.menu}
        label="Edit"
        title="Open the full menu: layer settings, animation and effects"
        onClick={onOpen}
      />
      <span className="scr-slim-sep" />
      <AddLayerMenu slim />
      <SlimLayers />
      <SlimBackground />
      <span className="scr-slim-sep" />
      <div className="scr-slim-pair">
        <button
          type="button"
          className="scr-slim-half"
          disabled={!canUndo}
          aria-label="Undo"
          title="Undo"
          onClick={undo}
        >
          ↶
        </button>
        <button
          type="button"
          className="scr-slim-half"
          disabled={!canRedo}
          aria-label="Redo"
          title="Redo"
          onClick={redo}
        >
          ↷
        </button>
      </div>
      {/* With the timeline open its strip owns Play. */}
      {!animate && (
        <SlimButton
          glyph={playing ? ICON.pause : ICON.play}
          label={playing ? 'Pause' : 'Play'}
          title={playing ? 'Pause here' : 'Play the canvas'}
          on={playing}
          disabled={empty || transport === 'recording'}
          onClick={() => {
            const lp = useLoopStore.getState();
            if (playing) lp.pause(liveAbsFrame());
            else lp.setTransport('playing');
          }}
        />
      )}
      <SlimButton
        glyph={ICON.save}
        label="Save"
        title="Save or export: PNG, SVG, video, the Library, or a project file"
        disabled={transport === 'recording'}
        onClick={onProject}
      />
      <SlimButton
        glyph={ICON.settings}
        label="Settings"
        title="Settings: theme, help, CRT effects"
        onClick={onSettings}
      />
    </aside>
  );
}
