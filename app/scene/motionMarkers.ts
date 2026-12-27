/**
 * Purpose: draw the parts of a running map where they are at this moment.
 * State: which drawn copy belongs to which part, for as long as one simulation runs.
 * Public API: MotionMarkers.
 */
import { Matrix4 } from "three";
import { ButtonVisibility } from "../../src/level/levelTypes.ts";
import type { Level, Vector } from "../../src/level/levelTypes.ts";
import { BUMPER_SIDE_NAMES } from "../../src/simulation/mapSimulation.ts";
import type { BumperSideName, MapSimulation } from "../../src/simulation/mapSimulation.ts";
import type { ShadowMotion } from "../../src/simulation/shadowMotion.ts";
import { BUTTON_LIFT, PLATFORM_LIFT } from "./elementMarkers.ts";
import type { ElementPieces } from "./elementPieces.ts";
import type { InstancedPiece, PieceParts } from "./instancedPiece.ts";
import { placeCube } from "./rollPlacement.ts";

const PRESSED_DROP = 0.1;
const FALLEN_DEPTH = 25;

/** A part has the same copy number in each of its pieces. */
type Slot = { pieces: InstancedPiece[]; copy: number };
type SideSlot = Slot & { bumper: number; name: BumperSideName };

export class MotionMarkers {
  private readonly level: Level;
  private readonly simulation: MapSimulation;
  private readonly platforms: Slot[];
  private readonly buttons: (Slot | null)[];
  private readonly sides: SideSlot[] = [];
  private readonly falling: InstancedPiece;
  private readonly shadowCubes: InstancedPiece;
  private readonly matrix = new Matrix4();

  constructor(level: Level, simulation: MapSimulation, pieces: ElementPieces, getPiece: (parts: PieceParts) => InstancedPiece) {
    this.level = level;
    this.simulation = simulation;
    const copies = new Map<PieceParts, number>();
    const takeSlot = (...parts: PieceParts[]): Slot => {
      const copy = copies.get(parts[0]!) ?? 0;
      copies.set(parts[0]!, copy + 1);
      return { pieces: parts.map(getPiece), copy };
    };
    this.platforms = level.movingPlatforms.map(({ fullBlock }) => {
      if (fullBlock) {
        return takeSlot(pieces.platform, pieces.platformEdges);
      }
      return takeSlot(pieces.halfPlatform, pieces.halfPlatformEdges);
    });
    this.buttons = level.buttons.map(({ visibility }) => {
      if (visibility === ButtonVisibility.Solid) {
        return takeSlot(pieces.button);
      }
      if (visibility === ButtonVisibility.Ghosted) {
        return takeSlot(pieces.ghostButton);
      }
      return null;
    });
    level.bumpers.forEach((bumper, index) => {
      for (const name of BUMPER_SIDE_NAMES) {
        if (bumper[name].startDelay >= 0) {
          this.sides.push({ ...takeSlot(pieces.pushingSides[name]), bumper: index, name });
        }
      }
    });
    this.falling = getPiece(pieces.falling);
    this.shadowCubes = getPiece(pieces.shadowCube);
  }

  show(): void {
    this.platforms.forEach((slot, index) => this.put(slot, this.simulation.platforms[index]!.position, PLATFORM_LIFT));
    this.buttons.forEach((slot, index) => this.showButton(slot, index));
    this.sides.forEach((slot) => this.showSide(slot));
    this.level.fallingPlatforms.forEach((platform, index) => this.showFalling(platform.position, index));
    this.simulation.shadows.forEach((shadow, index) => this.showShadow(shadow, index));
  }

  private put({ pieces, copy }: Slot, { x, y, z }: Vector, lift: number): void {
    this.matrix.makeTranslation(x + 0.5, z + 0.5 + lift, y + 0.5);
    for (const piece of pieces) {
      piece.moveCopy(copy, this.matrix);
    }
  }

  private showButton(slot: Slot | null, index: number): void {
    if (!slot) {
      return;
    }
    const { placement } = this.level.buttons[index]!;
    let lift = BUTTON_LIFT;
    if (this.simulation.pressedTicks[index]! > 0) {
      lift -= PRESSED_DROP;
    }
    if (placement.kind === "onPlatform") {
      this.put(slot, this.simulation.platforms[placement.platformIndex]!.position, lift);
      return;
    }
    this.put(slot, placement.position, lift);
  }

  private showSide(slot: SideSlot): void {
    if (this.simulation.isSidePushing(slot.bumper, slot.name)) {
      this.put(slot, this.level.bumpers[slot.bumper]!.position, 0);
      return;
    }
    slot.pieces[0]!.hideCopy(slot.copy);
  }

  private showFalling({ x, y, z }: Vector, index: number): void {
    const { drop } = this.simulation.falling[index]!;
    if (drop > FALLEN_DEPTH) {
      this.falling.hideCopy(index);
      return;
    }
    this.falling.moveCopy(index, this.matrix.makeTranslation(x + 0.5, z + 0.5 - drop, y + 0.5));
  }

  private showShadow(shadow: ShadowMotion, index: number): void {
    if (!shadow.isVisible) {
      this.shadowCubes.hideCopy(index);
      return;
    }
    this.shadowCubes.moveCopy(index, placeCube(this.matrix, shadow.cube));
  }
}
