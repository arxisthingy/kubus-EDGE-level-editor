/**
 * Purpose: show the copy that is about to be put down.
 * State: the copy that is shown. Moving it only moves the group it is in.
 * Public API: ClipGhost.
 */
import { BoxGeometry, Group, MeshBasicMaterial } from "three";
import { listClipCells } from "../../src/editor/clip.ts";
import type { Clip } from "../../src/editor/clip.ts";
import type { Vector } from "../../src/level/levelTypes.ts";
import { createPlacement, InstancedPiece } from "./instancedPiece.ts";

const SOLID_SIZE = 1.02;
const SMALL_SIZE = 0.5;

export class ClipGhost {
  readonly group = new Group();
  private readonly solid: InstancedPiece;
  private readonly small: InstancedPiece;

  constructor() {
    const material = new MeshBasicMaterial({ color: "#ffb347", transparent: true, opacity: 0.55, depthWrite: false });
    const createPiece = (size: number) => new InstancedPiece({ geometry: new BoxGeometry(size, size, size), material, isAid: true }, this.group);
    this.solid = createPiece(SOLID_SIZE);
    this.small = createPiece(SMALL_SIZE);
    this.group.visible = false;
  }

  show(clip: Clip | null): void {
    if (!clip) {
      this.group.visible = false;
      return;
    }
    const { solid, small } = listClipCells(clip);
    this.solid.show(solid.map((cell) => createPlacement(cell)));
    this.small.show(small.map((cell) => createPlacement(cell)));
  }

  /** Null hides it. */
  moveTo(place: Vector | null): void {
    this.group.visible = place !== null;
    if (place) {
      this.group.position.set(place.x, place.z, place.y);
    }
  }
}
