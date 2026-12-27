/**
 * Purpose: describe what a camera zone does to the view.
 * State: none. Applying a field changes the level it is given.
 * Public API: describeCamera.
 */
import { ADVANCED_CAMERA_ZOOM } from "../level/levelTypes.ts";
import type { AdvancedCamera, Level } from "../level/levelTypes.ts";
import { getLook, setLook } from "./cameraZones.ts";
import type { CameraLook } from "./cameraZones.ts";
import { MAX_LENS, ZOOM_OPTIONS } from "./gameCamera.ts";
import { createChoice, createGroup, createNumber, createTicks, describePosition, describeReach, NO, YES } from "./fieldBuilders.ts";
import type { ElementDetails, Field, Option } from "./fieldBuilders.ts";

const DEFAULT_ZOOM = 2;
/** The angle and time most official maps use. */
const DEFAULT_ANGLE = 21;
const DEFAULT_MOVE_TICKS = 12;

const Effect = { Zoom: 0, Lens: 1, NormalLens: 2, Other: 3, ZoomAndLens: 4, ZoomAndNormalLens: 5 } as const;

const EFFECTS: readonly Option[] = [
  [Effect.Zoom, "Changes the zoom"],
  [Effect.Lens, "Changes the lens"],
  [Effect.ZoomAndLens, "Changes the zoom and the lens"],
  [Effect.NormalLens, "Back to the normal lens"],
  [Effect.ZoomAndNormalLens, "Changes the zoom, back to the normal lens"],
];

function changesZoom({ zoom }: CameraLook): boolean {
  return zoom !== ADVANCED_CAMERA_ZOOM;
}

function chooseEffect(look: CameraLook, withZoom: number, lensOnly: number): number {
  if (changesZoom(look)) {
    return withZoom;
  }
  return lensOnly;
}

function getEffect(look: CameraLook): number {
  const { advanced } = look;
  if (!advanced) {
    return Effect.Zoom;
  }
  if (advanced.reset) {
    return chooseEffect(look, Effect.ZoomAndNormalLens, Effect.NormalLens);
  }
  if (advanced.valueIsAngle) {
    return chooseEffect(look, Effect.ZoomAndLens, Effect.Lens);
  }
  return Effect.Other;
}

function createMove(change: Partial<AdvancedCamera>): AdvancedCamera {
  return { reset: false, startDelay: 0, duration: DEFAULT_MOVE_TICKS, value: 0, singleUse: false, valueIsAngle: false, ...change };
}

function createLook(old: CameraLook, effect: number): CameraLook {
  const look: CameraLook = { zoom: ADVANCED_CAMERA_ZOOM, advanced: null };
  if (effect === Effect.Zoom || effect === Effect.ZoomAndLens || effect === Effect.ZoomAndNormalLens) {
    look.zoom = DEFAULT_ZOOM;
    if (changesZoom(old)) {
      look.zoom = old.zoom;
    }
  }
  const resets = effect === Effect.NormalLens || effect === Effect.ZoomAndNormalLens;
  if (resets) {
    look.advanced = createMove({ reset: true });
  } else if (effect !== Effect.Zoom) {
    look.advanced = createMove({ value: DEFAULT_ANGLE, valueIsAngle: true });
  }
  if (look.advanced && old.advanced?.reset === resets && (resets || old.advanced.valueIsAngle)) {
    look.advanced = old.advanced;
  }
  return look;
}

function setEffect(level: Level, index: number, effect: number): void {
  const old = getLook(level, index);
  if (effect !== getEffect(old)) {
    setLook(level, index, createLook(old, effect));
  }
}

function describeMove(advanced: AdvancedCamera, get: (level: Level) => AdvancedCamera): Field[][] {
  const rows: Field[][] = [];
  if (!advanced.reset) {
    const angle = createNumber("Lens angle", advanced.value, 1, MAX_LENS, (level, value) => (get(level).value = value));
    rows.push([{ ...angle, hasSlider: true }]);
  }
  rows.push([
    createTicks("Starts after", advanced.startDelay, (level, value) => (get(level).startDelay = value)),
    createTicks("Takes", advanced.duration, (level, value) => (get(level).duration = value)),
  ]);
  rows.push([createChoice("Works", Number(advanced.singleUse), [[NO, "Every time"], [YES, "Once"]], (level, value) => (get(level).singleUse = value === YES))]);
  return rows;
}

const LENS_INFO = "A small lens angle makes the level look flat, a large one makes it look deep.";

export function describeCamera(level: Level, index: number): Omit<ElementDetails, "name"> {
  const look = getLook(level, index);
  const get = (draft: Level) => draft.cameraTriggers[index]!;
  const effect = createChoice("Effect", getEffect(look), EFFECTS, (draft, value) => setEffect(draft, index, value));
  const rows = [describePosition(level, { kind: "camera", index }), describeReach(get(level), get), [effect]];
  if (changesZoom(look)) {
    rows.push([createChoice("Zoom", look.zoom, ZOOM_OPTIONS, (draft, value) => (get(draft).zoom = value))]);
  }
  if (look.advanced) {
    rows.push(...describeMove(look.advanced, (draft) => getLook(draft, index).advanced!));
  }
  return { note: null, info: LENS_INFO, groups: [createGroup(rows)], viewActions: [] };
}
