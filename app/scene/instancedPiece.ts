/**
 * Purpose: draw the same thing in many places at once.
 * State: each InstancedPiece owns its drawn copies.
 * Public API: InstancedPiece, PieceParts, createPlacement.
 */
import { InstancedMesh, Matrix4 } from "three";
import type { BufferGeometry, Group, Material } from "three";
import type { Vector } from "../../src/level/levelTypes.ts";
import { AID_LAYER } from "./layers.ts";

export type PieceParts<PieceMaterial extends Material = Material> = {
  geometry: BufferGeometry;
  material: PieceMaterial;
  /** Only shown in the editor. */
  isAid?: boolean;
};

const HIDDEN = new Matrix4().makeScale(0, 0, 0);

export function createPlacement({ x, y, z }: Vector, lift = 0): Matrix4 {
  return new Matrix4().makeTranslation(x + 0.5, z + 0.5 + lift, y + 0.5);
}

export class InstancedPiece {
  private readonly parts: PieceParts;
  private readonly group: Group;
  private mesh: InstancedMesh | null = null;

  constructor(parts: PieceParts, group: Group) {
    this.parts = parts;
    this.group = group;
  }

  moveCopy(copy: number, placement: Matrix4): void {
    if (this.mesh) {
      this.mesh.setMatrixAt(copy, placement);
      this.mesh.instanceMatrix.needsUpdate = true;
    }
  }

  hideCopy(copy: number): void {
    this.moveCopy(copy, HIDDEN);
  }

  show(placements: readonly Matrix4[]): void {
    if (this.mesh) {
      this.group.remove(this.mesh);
      this.mesh.dispose();
      this.mesh = null;
    }
    if (placements.length === 0) {
      return;
    }
    const mesh = new InstancedMesh(this.parts.geometry, this.parts.material, placements.length);
    placements.forEach((placement, index) => mesh.setMatrixAt(index, placement));
    // Bounds are computed once, which would hide copies added later.
    mesh.frustumCulled = false;
    if (this.parts.isAid) {
      mesh.layers.set(AID_LAYER);
    }
    this.mesh = mesh;
    this.group.add(mesh);
  }
}
