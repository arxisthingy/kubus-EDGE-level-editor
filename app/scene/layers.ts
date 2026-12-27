/**
 * Purpose: which camera sees what. The game's own view must not show the editor's outlines and zones.
 * State: none.
 * Public API: AID_LAYER, PREVIEW_LAYER.
 */
/** Editor-only things, such as zones, paths and arrows. */
export const AID_LAYER = 1;
/** Only in the preview of the game's view. */
export const PREVIEW_LAYER = 2;
