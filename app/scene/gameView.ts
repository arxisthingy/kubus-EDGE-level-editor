/**
 * Purpose: the angle EDGE looks at its levels from, the flat views, and fitting things into them.
 * State: none.
 * Public API: GAME_VIEW_DIRECTION, VIEW_DIRECTIONS, ViewAngle, CAMERA_DISTANCE, aimCamera, measureExtent.
 */
import type { Box3, OrthographicCamera } from "three";
import { Vector3 } from "three";

/** Close to the angle the game looks from. */
export const GAME_VIEW_DIRECTION = new Vector3(0.62, 0.6, 0.78).normalize();
export const CAMERA_DISTANCE = 1000;

export type ViewAngle = "game" | "top" | "front" | "side";

/** From the map to the viewer. Exactly straight down would not say which side is up. */
export const VIEW_DIRECTIONS: Record<ViewAngle, Vector3> = {
  game: GAME_VIEW_DIRECTION,
  top: new Vector3(0, 1, 1e-6).normalize(),
  front: new Vector3(0, 0, 1),
  side: new Vector3(1, 0, 0),
};

export function aimCamera(camera: OrthographicCamera, target: Vector3, direction = GAME_VIEW_DIRECTION): void {
  camera.position.copy(target).addScaledVector(direction, CAMERA_DISTANCE);
  camera.lookAt(target);
  camera.updateMatrixWorld();
}

/** As a share of half the picture's width and height. */
export function measureExtent(camera: OrthographicCamera, box: Box3): { across: number; up: number } {
  const extent = { across: 0, up: 0 };
  for (const x of [box.min.x, box.max.x]) {
    for (const y of [box.min.y, box.max.y]) {
      for (const z of [box.min.z, box.max.z]) {
        const projected = new Vector3(x, y, z).project(camera);
        extent.across = Math.max(extent.across, Math.abs(projected.x));
        extent.up = Math.max(extent.up, Math.abs(projected.y));
      }
    }
  }
  return extent;
}
