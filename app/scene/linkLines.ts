/**
 * Purpose: draw platform paths, the selected element's outline, and what the selected button acts on.
 * State: owns the drawn lines.
 * Public API: LinkLines.
 */
import { Group } from "three";
import type { OrthographicCamera } from "three";
import { getCellKey, listBranches } from "../../src/editor/blockGrowth.ts";
import { findButtonLinks, getActionTarget, getButtonActions } from "../../src/editor/buttonActions.ts";
import type { LinkTarget } from "../../src/editor/buttonActions.ts";
import { getMainButton, getPartners } from "../../src/editor/buttonGroups.ts";
import { getElementBox, getPlatformBox, joinBoxes, listShapeBoxes } from "../../src/editor/elementPicking.ts";
import type { Box } from "../../src/editor/elementPicking.ts";
import type { BuildSteps } from "../../src/editor/buildPlan.ts";
import type { ElementRef } from "../../src/editor/elements.ts";
import { MapSupport } from "../../src/editor/mapSupport.ts";
import { listMembers } from "../../src/editor/platformGroup.ts";
import { listWays } from "../../src/editor/platformGrowth.ts";
import { countStops } from "../../src/editor/platformPath.ts";
import { findTrail, listParts } from "../../src/editor/platformTrail.ts";
import type { PlatformTrail } from "../../src/editor/platformTrail.ts";
import { listOuterEdges } from "../../src/editor/shapeOutline.ts";
import { tracePath } from "../../src/editor/shadowMoves.ts";
import type { Level, OtherCube, Vector } from "../../src/level/levelTypes.ts";
import { addPole } from "./heightGuide.ts";
import { LineDrawing } from "./lineDrawing.ts";
import { PathDrawing } from "./pathDrawing.ts";
import { StopLabels } from "./stopLabels.ts";
import type { StopLabel } from "./stopLabels.ts";

const PATH_COLOR = "#5fa8c4";
const SELECTED_COLOR = "#ff8a00";
const TARGET_COLOR = "#8fd0f2";
const POLE_COLOR = "#ffd9a0";
/** After the outlines, before the arrows that move things. */
const SELECTED_PATH_ORDER = 5;
const SHADOW_PATH_HEIGHT = 0.1;
const TRIGGER_HEIGHT = 0.06;
const LABEL_LIFT = 0.1;

function getMiddle({ minimum, maximum }: Box): Vector {
  return { x: (minimum.x + maximum.x) / 2, y: (minimum.y + maximum.y) / 2, z: maximum.z };
}

function listPathMiddles(level: Level, index: number): Vector[] {
  const { waypoints } = level.movingPlatforms[index]!;
  const start = waypoints[0]!.position;
  const middle = getMiddle(getElementBox(level, { kind: "platform", index }));
  return waypoints.map(({ position: { x, y, z } }) => ({
    x: middle.x + x - start.x,
    y: middle.y + y - start.y,
    z: middle.z + z - start.z,
  }));
}

/** A place visited twice gets both numbers. */
function numberPlaces(places: readonly Vector[]): StopLabel[] {
  const labels = new Map<string, StopLabel>();
  places.forEach((place, stop) => {
    const key = getCellKey(place);
    const known = labels.get(key);
    if (known) {
      known.text += ` ${stop + 1}`;
    } else {
      labels.set(key, { text: String(stop + 1), place: { ...place, z: place.z + LABEL_LIFT } });
    }
  });
  return [...labels.values()];
}

function listLabels(level: Level, selection: ElementRef | null): StopLabel[] {
  if (selection?.kind === "platform" && hasEditableStops(level, selection.index)) {
    return numberPlaces(listPathMiddles(level, selection.index).slice(0, countStops(level.movingPlatforms[selection.index]!)));
  }
  if (selection?.kind === "checkpoint") {
    return numberPlaces(level.checkpoints.map(({ position }) => ({ x: position.x + 0.5, y: position.y + 0.5, z: position.z })));
  }
  return [];
}

/** Half blocks do not touch the ones above, so each gets its own outline. */
function addShape(drawing: LineDrawing, boxes: readonly Box[], isFullBlock: boolean): void {
  if (isFullBlock) {
    listOuterEdges(boxes.map((box) => box.minimum)).forEach(({ from, to }) => drawing.add(from, to));
  } else {
    boxes.forEach((box) => drawing.addBox(box));
  }
}

function hasEditableStops(level: Level, index: number): boolean {
  return level.movingPlatforms[index]!.waypoints.length > 1 && !findTrail(level, index)?.isBranched;
}

export class LinkLines {
  readonly group = new Group();
  private readonly paths = new PathDrawing({ color: PATH_COLOR, isAlwaysVisible: false, drawOrder: 0 });
  private readonly selectedPaths = new PathDrawing({ color: SELECTED_COLOR, isAlwaysVisible: true, drawOrder: SELECTED_PATH_ORDER });
  private readonly selected = new LineDrawing({ color: SELECTED_COLOR, pixels: 3, isAlwaysVisible: true });
  private readonly targets = new LineDrawing({ color: TARGET_COLOR, pixels: 2, isAlwaysVisible: true });
  private readonly poles = new LineDrawing({ color: POLE_COLOR, pixels: 1.5, isAlwaysVisible: true });
  private readonly labels = new StopLabels();

  constructor() {
    this.group.add(this.paths.group, this.selectedPaths.group, this.poles.lines, this.targets.lines, this.selected.lines, this.labels.group);
  }

  fitScreen(camera: OrthographicCamera): void {
    this.labels.fitScreen(camera);
  }

  update(level: Level, selection: ElementRef | null, targets: readonly ElementRef[], plan: BuildSteps | null): void {
    targets.forEach((target) => this.targets.addBox(getElementBox(level, target)));
    listParts(level, "platform").forEach(({ index }) => this.paths.add(listPathMiddles(level, index)));
    this.addShadowPaths(level, selection);
    this.paths.finish();
    if (selection) {
      this.addSelection(level, selection);
    }
    if (plan) {
      this.addPlan(plan);
    }
    this.labels.show(listLabels(level, selection));
    this.poles.finish();
    this.targets.finish();
    this.selected.finish();
    this.selectedPaths.finish();
  }

  /** Blocks that are already there get no outline. */
  private addPlan({ start, arriving, ways }: BuildSteps): void {
    const getBox = (cell: Vector) => getPlatformBox({ ...cell, z: cell.z + 1 }, true);
    addShape(this.selected, start.map(getBox), true);
    addShape(this.targets, arriving.map(getBox), true);
    ways.forEach((way) => this.selectedPaths.add(way.map((cell) => getMiddle(getBox(cell)))));
  }

  private addShadowPaths(level: Level, selection: ElementRef | null): void {
    if (level.otherCubes.length === 0) {
      return;
    }
    const support = new MapSupport(level);
    level.otherCubes.forEach((cube, index) => {
      let drawing = this.paths;
      if (selection?.kind === "shadow" && selection.index === index) {
        drawing = this.selectedPaths;
      }
      const middles = tracePath(support, cube).map(({ x, y, z }) => ({ x: x + 0.5, y: y + 0.5, z: z + SHADOW_PATH_HEIGHT }));
      drawing.add(middles);
    });
  }

  private addSelection(level: Level, selection: ElementRef): void {
    const box = getElementBox(level, selection);
    if (selection.kind !== "platform") {
      this.selected.addBox(box);
    }
    if (selection.kind === "platform") {
      this.addStops(level, selection.index);
    }
    if (selection.kind === "shadow") {
      this.addTrigger(level.otherCubes[selection.index]!, box);
    }
    if (selection.kind === "platform" || selection.kind === "bumper") {
      this.addStarters(level, { kind: selection.kind, index: selection.index }, box);
    }
    if (selection.kind === "button") {
      this.addButtonLinks(level, selection, box);
    }
  }

  /** Skips places where a stop is drawn. */
  private addStops(level: Level, platformIndex: number): void {
    const { waypoints, fullBlock } = level.movingPlatforms[platformIndex]!;
    const trail = findTrail(level, platformIndex);
    if (trail?.isBranched) {
      this.addBranches(level, trail);
      return;
    }
    this.selectedPaths.add(listPathMiddles(level, platformIndex));
    const stopCount = countStops(level.movingPlatforms[platformIndex]!);
    for (let stop = 0; stop < stopCount; stop++) {
      const boxes = listShapeBoxes(level, platformIndex, stop);
      addShape(this.selected, boxes, fullBlock);
      addPole(this.poles, level, joinBoxes(boxes));
    }
    if (waypoints.length < 2) {
      return;
    }
    const members = listMembers(level, platformIndex);
    const drawn = new Set(members.flatMap((member) => level.movingPlatforms[member]!.waypoints.map((stop) => getCellKey(stop.position))));
    const left: Box[] = [];
    for (const follower of members.flatMap((member) => findTrail(level, member)?.followers ?? [])) {
      const { position } = level.movingPlatforms[follower]!.waypoints.at(-1)!;
      if (!drawn.has(getCellKey(position))) {
        drawn.add(getCellKey(position));
        left.push(getPlatformBox(position, fullBlock));
      }
    }
    addShape(this.targets, left, fullBlock);
  }

  private addBranches(level: Level, { leader, followers }: PlatformTrail): void {
    const platforms = [leader, ...followers].map((index) => level.movingPlatforms[index]!);
    const { fullBlock, waypoints } = platforms[0]!;
    const getBox = (position: Vector) => getPlatformBox(position, fullBlock);
    addShape(this.selected, [getBox(waypoints[0]!.position)], fullBlock);
    const arriving = platforms.filter((platform) => platform.waypoints.length > 1);
    addShape(this.targets, arriving.map((platform) => getBox(platform.waypoints.at(-1)!.position)), fullBlock);
    listBranches(listWays(platforms)).forEach((way) => this.selectedPaths.add(way.map((position) => getMiddle(getBox(position)))));
  }

  private addConnection(level: Level, box: Box, other: ElementRef): void {
    const otherBox = getElementBox(level, other);
    this.selected.add(getMiddle(box), getMiddle(otherBox));
    this.selected.addBox(otherBox);
  }

  private addStarters(level: Level, target: LinkTarget, box: Box): void {
    findButtonLinks(level, target).forEach(({ buttonIndex }) => this.addConnection(level, box, { kind: "button", index: buttonIndex }));
  }

  private addButtonLinks(level: Level, selection: ElementRef, box: Box): void {
    const main = getMainButton(level, selection.index);
    for (const index of [main, ...getPartners(level, main)]) {
      this.addConnection(level, box, { kind: "button", index });
    }
    const platforms = new Set(listParts(level, "platform").map((part) => part.index));
    for (const action of getButtonActions(level, main)) {
      const target = getActionTarget(action);
      if (target && (target.kind !== "platform" || platforms.has(target.index))) {
        this.addConnection(level, box, target);
      }
    }
  }

  private addTrigger({ triggerPosition, darkCube }: OtherCube, cubeBox: Box): void {
    const { x, y, z } = triggerPosition;
    const radiusX = darkCube?.radiusX ?? 0;
    const radiusY = darkCube?.radiusY ?? 0;
    const box = {
      minimum: { x: x - radiusX, y: y - radiusY, z },
      maximum: { x: x + 1 + radiusX, y: y + 1 + radiusY, z: z + TRIGGER_HEIGHT },
    };
    this.selected.addBox(box);
    this.selected.add(getMiddle(box), getMiddle(cubeBox));
  }
}
