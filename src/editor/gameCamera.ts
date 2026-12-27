/**
 * Purpose: how the game looks at a map for each zoom and lens, measured from recordings of it.
 * State: none.
 * Public API: GameView, ZOOM_OPTIONS, NORMAL_LENS, MAX_LENS, getStartZoom, getStartLens, setStartCamera, getStartView, getZoneView.
 */
import { DEFAULT_ZOOM } from "../level/createLevel.ts";
import { ADVANCED_CAMERA_ZOOM } from "../level/levelTypes.ts";
import type { CameraValue, Level } from "../level/levelTypes.ts";
import type { CameraLook } from "./cameraZones.ts";
import type { Option } from "./fieldBuilders.ts";

/** How many blocks fit in the height of the screen, at the distance of the player's cube. */
const BLOCKS_IN_VIEW: Record<number, number> = { 1: 8.4, 2: 12.6, 3: 21.1, 4: 33.7, 5: 3.4 };
/** Vertical angle in degrees. */
export const NORMAL_LENS = 22;
export const MAX_LENS = 120;
/** Above the normal lens the game widens the view by less than the map asks for. */
const WIDE_LENS_STEP = 0.4222;

/** From close to far. The game's numbers are not in that order. */
export const ZOOM_OPTIONS: readonly Option[] = [
  [5, "5, very close"],
  [1, "1, close"],
  [2, "2, medium"],
  [3, "3, far"],
  [4, "4, very far"],
];

export type GameView = { blocksInView: number; lens: number };

function getLens(value: number): number {
  if (value <= NORMAL_LENS) {
    return value;
  }
  return NORMAL_LENS + (value - NORMAL_LENS) * WIDE_LENS_STEP;
}

function getHalfHeight(lens: number): number {
  return Math.tan((lens * Math.PI) / 360);
}

/** With an angle the cube keeps its size. With a field of view the camera stays put. */
function applyLens(view: GameView, { value, valueIsAngle }: CameraValue): GameView {
  const lens = getLens(value);
  if (valueIsAngle) {
    return { blocksInView: view.blocksInView, lens };
  }
  return { blocksInView: (view.blocksInView * getHalfHeight(lens)) / getHalfHeight(view.lens), lens };
}

function getZoomView(zoom: number): GameView {
  return { blocksInView: BLOCKS_IN_VIEW[zoom] ?? BLOCKS_IN_VIEW[DEFAULT_ZOOM]!, lens: NORMAL_LENS };
}

/** A negative zoom means the map starts with a lens. */
export function getStartZoom(level: Level): number {
  return Math.abs(level.zoom);
}

export function getStartLens(level: Level): number {
  return level.camera?.value ?? NORMAL_LENS;
}

export function setStartCamera(level: Level, zoom: number, lens: number): void {
  if (lens !== getStartLens(level)) {
    level.camera = null;
    if (lens !== NORMAL_LENS) {
      level.camera = { value: lens, valueIsAngle: true };
    }
  }
  level.zoom = zoom;
  if (level.camera) {
    level.zoom = -zoom;
  }
}

function applyStartLens(level: Level, view: GameView): GameView {
  if (!level.camera) {
    return view;
  }
  return applyLens(view, level.camera);
}

export function getStartView(level: Level): GameView {
  return applyStartLens(level, getZoomView(getStartZoom(level)));
}

/** Earlier zones are not known, so the rest is as at the start. */
export function getZoneView(level: Level, { zoom, advanced }: CameraLook): GameView {
  let view = getZoomView(zoom);
  if (zoom === ADVANCED_CAMERA_ZOOM) {
    view = getZoomView(getStartZoom(level));
  }
  if (!advanced) {
    return applyStartLens(level, view);
  }
  if (advanced.reset) {
    return view;
  }
  return applyLens(view, advanced);
}
