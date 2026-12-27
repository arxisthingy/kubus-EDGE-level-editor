/**
 * Purpose: draw the start, exit, prisms, other elements, map outline and tool preview.
 * State: each MapMarkers owns its scene objects.
 * Public API: MapMarkers, PreviewArea.
 */
import {
  BoxGeometry,
  EdgesGeometry,
  Group,
  LineBasicMaterial,
  LineSegments,
  Mesh,
  MeshBasicMaterial,
} from "three";
import type { OrthographicCamera } from "three";
import { findLanding } from "../../src/editor/mapCheck.ts";
import type { CellArea } from "../../src/editor/mapEditing.ts";
import type { Slice } from "../../src/editor/mapSlice.ts";
import type { BuildSteps } from "../../src/editor/buildPlan.ts";
import type { ElementRef } from "../../src/editor/elements.ts";
import type { Level } from "../../src/level/levelTypes.ts";
import { LEVEL_BASE_HEIGHT } from "../../src/model/blockTexture.ts";
import type { MapSimulation } from "../../src/simulation/mapSimulation.ts";
import type { PlayRun } from "../../src/simulation/playRun.ts";
import type { Pose } from "../../src/simulation/runRecord.ts";
import type { GameArt } from "../gameArt.ts";
import { ElementMarkers } from "./elementMarkers.ts";
import { FloorMarks } from "./floorMarks.ts";
import type { FloorMark } from "./floorMarks.ts";
import { createCube, createExit, createPrismParts, createRival } from "./gamePieces.ts";
import { createPlacement, InstancedPiece } from "./instancedPiece.ts";
import { AID_LAYER } from "./layers.ts";
import { HeightGuide } from "./heightGuide.ts";
import { LinkLines } from "./linkLines.ts";
import type { MotionMarkers } from "./motionMarkers.ts";
import { placeCube } from "./rollPlacement.ts";

const PREVIEW_PADDING = 0.04;

export type PreviewArea = CellArea & { color: string; text?: string };

const outlineMaterial = new LineBasicMaterial({ color: "#6c8894" });

export class MapMarkers {
  readonly group = new Group();
  private readonly cube: Mesh;
  private readonly exit: Mesh;
  private readonly outline = new LineSegments(new EdgesGeometry(new BoxGeometry(1, 1, 1)), outlineMaterial);
  private readonly rival: Mesh;
  private readonly losses = new FloorMarks();
  private readonly rides = new FloorMarks();
  private readonly preview: Mesh<BoxGeometry, MeshBasicMaterial>;
  private readonly prisms: InstancedPiece;
  private readonly elements: ElementMarkers;
  private readonly lines = new LinkLines();
  private readonly guide = new HeightGuide();
  private level: Level | null = null;
  private motion: MotionMarkers | null = null;

  constructor(art: GameArt) {
    this.cube = createCube(art);
    this.exit = createExit(art);
    this.rival = createRival(art);
    this.prisms = new InstancedPiece(createPrismParts(art), this.group);
    this.elements = new ElementMarkers(art);
    this.preview = new Mesh(
      new BoxGeometry(1, 1, 1),
      new MeshBasicMaterial({ transparent: true, opacity: 0.55, depthWrite: false }),
    );
    this.preview.visible = false;
    for (const aid of [this.cube, this.rival, this.outline, this.preview]) {
      aid.layers.set(AID_LAYER);
    }
    this.group.add(this.cube, this.exit, this.outline, this.preview, this.elements.group, this.lines.group, this.guide.group);
    this.group.add(this.rival, this.losses.group, this.rides.group);
  }

  update(level: Level): void {
    this.level = level;
    const { size, exitPoint, spawnPoint } = level;
    const landing = findLanding(level) ?? { ...spawnPoint, z: LEVEL_BASE_HEIGHT };
    this.cube.position.set(landing.x + 0.5, landing.z + 0.5, landing.y + 0.5);
    this.exit.position.set(exitPoint.x + 0.5, exitPoint.z + 0.5, exitPoint.y + 0.5);
    this.outline.scale.set(size.width, size.height - LEVEL_BASE_HEIGHT, size.length);
    this.outline.position.set(size.width / 2, (size.height + LEVEL_BASE_HEIGHT) / 2, size.length / 2);
    this.prisms.show(level.prisms.map((prism) => createPlacement(prism.position)));
    this.elements.update(level);
  }

  startMotion(level: Level, simulation: MapSimulation): void {
    this.motion = this.elements.createMotion(level, simulation);
    this.motion.show();
  }

  showMotion(): void {
    this.motion?.show();
  }

  /** Also hides the collected prisms. */
  showPlayer({ player, collected }: PlayRun): void {
    this.cube.visible = !player.isLost;
    this.cube.matrixAutoUpdate = false;
    placeCube(this.cube.matrix, player);
    collected.forEach((isCollected, index) => {
      if (isCollected) {
        this.prisms.hideCopy(index);
      }
    });
  }

  /** Null removes it. */
  showRival(pose: Pose | null): void {
    this.rival.visible = pose !== null && !pose.isLost;
    if (pose) {
      placeCube(this.rival.matrix, pose);
    }
  }

  showLosses(marks: readonly FloorMark[]): void {
    this.losses.show(marks);
  }

  showRides(marks: readonly FloorMark[]): void {
    this.rides.show(marks);
  }

  /** A picture leaves out aids but keeps the cube at the start. */
  setCubeInPicture(isInPicture: boolean): void {
    let layer = AID_LAYER;
    if (isInPicture) {
      layer = 0;
    }
    this.cube.layers.set(layer);
  }

  endMotion(level: Level): void {
    this.motion = null;
    this.cube.visible = true;
    this.cube.matrixAutoUpdate = true;
    this.update(level);
  }

  /** The targets are parts that can be linked to the selected one. */
  showSelection(level: Level, selection: ElementRef | null, targets: readonly ElementRef[], plan: BuildSteps | null): void {
    this.lines.update(level, selection, targets, plan);
  }

  fitScreen(camera: OrthographicCamera): void {
    this.lines.fitScreen(camera);
    this.losses.fitScreen(camera);
    this.rides.fitScreen(camera);
  }

  showGrid(height: number | null, slice: Slice | null): void {
    if (this.level) {
      this.guide.showGrid(this.level.size, height, slice);
    }
  }

  showPreview(area: PreviewArea | null): void {
    this.preview.visible = area !== null;
    if (this.level) {
      this.guide.showUnder(this.level, area);
    }
    if (!area) {
      return;
    }
    const { from, to } = area;
    const bottom = Math.max(Math.min(from.z, to.z), LEVEL_BASE_HEIGHT);
    const top = Math.max(from.z, to.z) + 1;
    this.preview.scale.set(
      Math.abs(to.x - from.x) + 1 + PREVIEW_PADDING,
      top - bottom + PREVIEW_PADDING,
      Math.abs(to.y - from.y) + 1 + PREVIEW_PADDING,
    );
    this.preview.position.set((from.x + to.x + 1) / 2, (top + bottom) / 2, (from.y + to.y + 1) / 2);
    this.preview.material.color.set(area.color);
  }
}
