/**
 * Purpose: show a zoom zone and a lens zone in the same place as one camera zone.
 * State: none. Pairs are recognized from the level, because a zone in the file changes only one of the two.
 * Public API: CameraLook, isLensPartner, getLook, setLook, keepCameraPairs.
 *
 * The game applies every zone the cube is in, and its own maps combine zones like this. The lens comes right after its
 * zoom in the list, so zones that only happen to meet are not taken for a pair.
 */
import { ADVANCED_CAMERA_ZOOM } from "../level/levelTypes.ts";
import type { CameraTrigger, Level } from "../level/levelTypes.ts";
import { isSameCell } from "./mapCells.ts";

/** zoom is ADVANCED_CAMERA_ZOOM when the zone does not change it. */
export type CameraLook = Pick<CameraTrigger, "zoom" | "advanced">;

type CameraPair = { zoom: CameraTrigger; lens: CameraTrigger };

/** True for the lens half of a pair. */
export function isLensPartner(level: Level, index: number): boolean {
  const zoom = level.cameraTriggers[index - 1];
  const lens = level.cameraTriggers[index];
  if (!zoom || !lens || zoom.advanced || !lens.advanced) {
    return false;
  }
  return isSameCell(zoom.position, lens.position) && zoom.radiusX === lens.radiusX && zoom.radiusY === lens.radiusY;
}

export function getLook(level: Level, index: number): CameraLook {
  const { zoom, advanced } = level.cameraTriggers[index]!;
  if (isLensPartner(level, index + 1)) {
    return { zoom, advanced: level.cameraTriggers[index + 1]!.advanced };
  }
  return { zoom, advanced };
}

export function setLook(level: Level, index: number, { zoom, advanced }: CameraLook): void {
  const { cameraTriggers } = level;
  const trigger = cameraTriggers[index]!;
  if (isLensPartner(level, index + 1)) {
    cameraTriggers.splice(index + 1, 1);
  }
  const changesBoth = zoom !== ADVANCED_CAMERA_ZOOM && advanced !== null;
  if (!changesBoth) {
    Object.assign(trigger, { zoom, advanced });
    return;
  }
  Object.assign(trigger, { zoom, advanced: null });
  cameraTriggers.splice(index + 1, 0, { ...trigger, position: { ...trigger.position }, zoom: ADVANCED_CAMERA_ZOOM, advanced });
}

function listPairs(level: Level): CameraPair[] {
  const { cameraTriggers } = level;
  return cameraTriggers.flatMap((zoom, index) => {
    if (!isLensPartner(level, index + 1)) {
      return [];
    }
    return [{ zoom, lens: cameraTriggers[index + 1]! }];
  });
}

export function keepCameraPairs(level: Level, change: (level: Level) => void): void {
  const pairs = listPairs(level);
  change(level);
  const { cameraTriggers } = level;
  for (const { zoom, lens } of pairs) {
    const place = cameraTriggers.indexOf(lens);
    if (place < 0) {
      continue;
    }
    if (cameraTriggers.includes(zoom)) {
      Object.assign(lens, { position: { ...zoom.position }, radiusX: zoom.radiusX, radiusY: zoom.radiusY });
    } else {
      cameraTriggers.splice(place, 1);
    }
  }
}
