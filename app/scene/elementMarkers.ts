/**
 * Purpose: draw every moving and reacting part of the map.
 * State: owns one InstancedPiece for each look a part can have.
 * Public API: ElementMarkers, PLATFORM_LIFT, BUTTON_LIFT.
 */
import { Group, Matrix4 } from "three";
import { isLensPartner } from "../../src/editor/cameraZones.ts";
import { BUMPER_SIDE_OFF, getElementPosition } from "../../src/editor/elements.ts";
import { ButtonVisibility, ResizerDirection } from "../../src/level/levelTypes.ts";
import type { Level, Vector } from "../../src/level/levelTypes.ts";
import { BUMPER_SIDE_NAMES } from "../../src/simulation/mapSimulation.ts";
import type { MapSimulation } from "../../src/simulation/mapSimulation.ts";
import type { GameArt } from "../gameArt.ts";
import { createElementPieces } from "./elementPieces.ts";
import type { ElementPieces } from "./elementPieces.ts";
import { createPlacement, InstancedPiece } from "./instancedPiece.ts";
import type { PieceParts } from "./instancedPiece.ts";
import { MotionMarkers } from "./motionMarkers.ts";

const ZONE_THICKNESS = 0.03;
const HIDDEN_BUTTON_RADIUS = -0.25;
/** Platforms fill the cell below their position. */
export const PLATFORM_LIFT = -1;
/** The button model starts at its bottom. */
export const BUTTON_LIFT = -0.5;

function createZonePlacement({ x, y, z }: Vector, radiusX: number, radiusY: number): Matrix4 {
  return new Matrix4()
    .makeScale(1 + radiusX * 2, ZONE_THICKNESS, 1 + radiusY * 2)
    .setPosition(x + 0.5, z + ZONE_THICKNESS, y + 0.5);
}

export class ElementMarkers {
  readonly group = new Group();
  private readonly pieces: ElementPieces;
  private readonly drawn = new Map<PieceParts, InstancedPiece>();

  constructor(art: GameArt) {
    this.pieces = createElementPieces(art);
  }

  update(level: Level): void {
    this.pieces.showTheme(level.theme);
    this.showPlatforms(level);
    this.showButtons(level);
    this.showBumpers(level);
    this.showResizers(level);
    this.showZones(level);
    const cubes = level.otherCubes.map((cube) => createPlacement(cube.cubePosition));
    this.show(this.pieces.shadowCube, cubes);
  }

  createMotion(level: Level, simulation: MapSimulation): MotionMarkers {
    return new MotionMarkers(level, simulation, this.pieces, (parts) => this.getPiece(parts));
  }

  private getPiece(parts: PieceParts): InstancedPiece {
    let piece = this.drawn.get(parts);
    if (!piece) {
      piece = new InstancedPiece(parts, this.group);
      this.drawn.set(parts, piece);
    }
    return piece;
  }

  private show(parts: PieceParts, placements: readonly Matrix4[]): void {
    this.getPiece(parts).show(placements);
  }

  private showPlatforms(level: Level): void {
    const place = (isFullBlock: boolean) =>
      level.movingPlatforms
        .filter((platform) => platform.fullBlock === isFullBlock)
        .map((platform) => createPlacement(platform.waypoints[0]!.position, PLATFORM_LIFT));
    const full = place(true);
    const half = place(false);
    this.show(this.pieces.platform, full);
    this.show(this.pieces.platformEdges, full);
    this.show(this.pieces.halfPlatform, half);
    this.show(this.pieces.halfPlatformEdges, half);
    this.show(this.pieces.falling, level.fallingPlatforms.map((platform) => createPlacement(platform.position)));
  }

  private showButtons(level: Level): void {
    const positions = level.buttons.map((button, index) => ({
      visibility: button.visibility,
      position: getElementPosition(level, { kind: "button", index }),
    }));
    const find = (visibility: number) => positions.filter((button) => button.visibility === visibility).map((button) => button.position);
    this.show(this.pieces.button, find(ButtonVisibility.Solid).map((position) => createPlacement(position, BUTTON_LIFT)));
    this.show(this.pieces.ghostButton, find(ButtonVisibility.Ghosted).map((position) => createPlacement(position, BUTTON_LIFT)));
    const hidden = find(ButtonVisibility.Invisible).map((position) => createZonePlacement(position, HIDDEN_BUTTON_RADIUS, HIDDEN_BUTTON_RADIUS));
    this.show(this.pieces.zones.hiddenButton, hidden);
  }

  private showBumpers(level: Level): void {
    this.show(this.pieces.bumper, level.bumpers.map((bumper) => createPlacement(bumper.position)));
    for (const name of BUMPER_SIDE_NAMES) {
      const pushing = level.bumpers.filter((bumper) => bumper[name].startDelay !== BUMPER_SIDE_OFF);
      this.show(this.pieces.pushingSides[name], pushing.map((bumper) => createPlacement(bumper.position)));
    }
  }

  private showResizers(level: Level): void {
    const place = (direction: number, isVisible: boolean) =>
      level.resizers
        .filter((resizer) => resizer.direction === direction && resizer.visible === isVisible)
        .map((resizer) => createPlacement(resizer.position));
    this.show(this.pieces.shrinker, place(ResizerDirection.Shrink, true));
    this.show(this.pieces.hiddenShrinker, place(ResizerDirection.Shrink, false));
    this.show(this.pieces.grower, place(ResizerDirection.Grow, true));
    this.show(this.pieces.hiddenGrower, place(ResizerDirection.Grow, false));
  }

  private showZones(level: Level): void {
    const { checkpoint, camera, trigger } = this.pieces.zones;
    this.show(checkpoint, level.checkpoints.map((zone) => createZonePlacement(zone.position, zone.radiusX, zone.radiusY)));
    this.show(camera, level.cameraTriggers.filter((_, index) => !isLensPartner(level, index)).map((zone) => createZonePlacement(zone.position, zone.radiusX, zone.radiusY)));
    const triggers = level.otherCubes.map(({ triggerPosition, darkCube }) =>
      createZonePlacement(triggerPosition, darkCube?.radiusX ?? 0, darkCube?.radiusY ?? 0),
    );
    this.show(trigger, triggers);
  }
}
