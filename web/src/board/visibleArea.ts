import type { Size } from './model';

/** What an open side panel covers on the right: its width plus the gap beside it (see Panels.module.css). */
const PANEL_SPACE = 380 + 12;

/** On a window too narrow to leave this much beside the panel, the panel is ignored. */
const MIN_WIDTH_BESIDE_PANEL = 480;

/** The part of the window where the board can be seen, measured from its top-left corner. */
export function visibleArea(window: Size, panelOpen: boolean): Size {
  const width = window.width - PANEL_SPACE;
  return panelOpen && width >= MIN_WIDTH_BESIDE_PANEL ? { ...window, width } : window;
}
