// Which side menus are open. Each side keeps its own choice between visits; while something
// plays or records, open menus step aside as slim bars on their own and come back when it
// stops (opening one by hand during playback keeps it open until then).
export type Side = 'l' | 'r';
export type Sides = Record<Side, boolean>;

export const MENUS_KEY = 'dithtill:side-menus';
export const NONE: Sides = { l: false, r: false };

export function loadMenus(): Sides {
  try {
    const v = JSON.parse(localStorage.getItem(MENUS_KEY) ?? '') as Partial<Sides>;
    return { l: v.l === true, r: v.r === true };
  } catch {
    return NONE; // never chosen (or storage denied): both slim
  }
}

export function saveMenus(open: Sides): void {
  try {
    localStorage.setItem(MENUS_KEY, JSON.stringify(open));
  } catch {
    /* storage denied — the choice just won't be remembered */
  }
}

/** Is this side's full menu showing? `peek` = opened by hand during playback. */
export const menuShown = (side: Side, open: Sides, peek: Sides, running: boolean): boolean =>
  running ? peek[side] : open[side];

/** The sides after an arrow is pressed on `side`, to show or slim its menu. */
export function setMenu(
  side: Side,
  show: boolean,
  was: { open: Sides; peek: Sides },
  running: boolean,
): { open: Sides; peek: Sides } {
  // During playback slimming one again is just for now; opening a slim one is a choice.
  const open = running && !show ? was.open : { ...was.open, [side]: show };
  return { open, peek: running ? { ...was.peek, [side]: show } : was.peek };
}
