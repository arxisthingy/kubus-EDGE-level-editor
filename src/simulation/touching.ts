/**
 * Purpose: tell what a cube stands on, and press the buttons it comes onto.
 * State: ButtonToucher keeps which buttons its cube is on, and whether it is rolling off them.
 * Public API: isCubeOn, ButtonToucher.
 */
import type { Level, Vector } from "../level/levelTypes.ts";
import type { MapSimulation } from "./mapSimulation.ts";
import type { Box } from "./solidWorld.ts";

const SAME_HEIGHT = 0.3;

export function isCubeOn({ x, y, z, size }: Box, cell: Vector): boolean {
  const across = x + size / 2 - cell.x;
  const along = y + size / 2 - cell.y;
  return across > 0 && across < 1 && along > 0 && along < 1 && Math.abs(z - cell.z) < SAME_HEIGHT;
}

export class ButtonToucher {
  private touched: readonly number[] = [];
  private isRollingOff = false;

  clone(): ButtonToucher {
    const copy = new ButtonToucher();
    copy.touched = this.touched;
    copy.isRollingOff = this.isRollingOff;
    return copy;
  }

  describe(): string {
    return `${this.touched.join(",")}.${this.isRollingOff}`;
  }

  /** Its buttons count as left, but tipping back does not press them again. */
  rollOff(simulation: MapSimulation): void {
    if (this.isRollingOff) {
      return;
    }
    this.isRollingOff = true;
    this.touched.forEach((index) => simulation.release(index));
  }

  touch(level: Level, simulation: MapSimulation, box: Box): void {
    const touched: number[] = [];
    level.buttons.forEach(({ placement }, index) => {
      let position;
      if (placement.kind === "fixed") {
        ({ position } = placement);
      } else {
        ({ position } = simulation.platforms[placement.platformIndex]!);
      }
      if (isCubeOn(box, position)) {
        touched.push(index);
      }
    });
    const earlier = this.touched;
    this.touched = touched;
    if (this.isRollingOff) {
      this.isRollingOff = false;
      earlier.filter((index) => touched.includes(index)).forEach((index) => simulation.hold(index));
    } else {
      earlier.filter((index) => !touched.includes(index)).forEach((index) => simulation.release(index));
    }
    touched.filter((index) => !earlier.includes(index)).forEach((index) => simulation.press({ kind: "button", index }));
  }
}
