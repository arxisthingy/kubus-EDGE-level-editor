/**
 * Purpose: say in a few words what one part does, for lists of parts.
 * State: none.
 * Public API: summarizeElement.
 */
import { ADVANCED_CAMERA_ZOOM, ResizerDirection } from "../level/levelTypes.ts";
import type { Level } from "../level/levelTypes.ts";
import { findButtonLinks, getActionTarget, getButtonActions } from "./buttonActions.ts";
import type { LinkTarget } from "./buttonActions.ts";
import { getMainButton } from "./buttonGroups.ts";
import { getLook } from "./cameraZones.ts";
import { getElementName, getElementPosition } from "./elements.ts";
import type { ElementKind, ElementRef } from "./elements.ts";
import { listMembers } from "./platformGroup.ts";
import { countStops } from "./platformPath.ts";
import { findTrail, listParts } from "./platformTrail.ts";
import { MapSupport } from "./mapSupport.ts";
import { readMoves, tracePath } from "./shadowMoves.ts";

function countWords(count: number, word: string): string {
  if (count === 1) {
    return `1 ${word}`;
  }
  return `${count} ${word}s`;
}

function summarizeStarter(level: Level, target: LinkTarget, isWaiting: boolean): string {
  const [link] = findButtonLinks(level, target);
  if (link) {
    return `started by ${getElementName({ kind: "button", index: link.buttonIndex }).toLowerCase()}`;
  }
  if (isWaiting) {
    return "no button yet";
  }
  return "runs by itself";
}

function summarizePlatform(level: Level, index: number): string {
  const platform = level.movingPlatforms[index]!;
  const stops = countStops(platform);
  let shape = "";
  const pieces = listMembers(level, index).length;
  if (pieces > 1) {
    shape = `${countWords(pieces, "block")}, `;
  }
  const trail = findTrail(level, index);
  const starter = summarizeStarter(level, { kind: "platform", index }, platform.autoStart === 0);
  if (trail?.isBranched) {
    return `${countWords(trail.followers.length + 1, "block")} build themselves, ${starter}`;
  }
  if (stops < 2) {
    return `${shape}stays in place`;
  }
  let blocks = "";
  if (trail) {
    blocks = "leaves blocks, ";
  }
  return `${shape}${countWords(stops, "stop")}, ${blocks}${starter}`;
}

function summarizeButton(level: Level, index: number): string {
  const main = getMainButton(level, index);
  if (main !== index) {
    return `together with ${getElementName({ kind: "button", index: main }).toLowerCase()}`;
  }
  const places = new Map(listParts(level, "platform").map((part, place) => [part.index, place]));
  const targets = getButtonActions(level, index)
    .flatMap((action) => getActionTarget(action) ?? [])
    .flatMap((target) => {
      if (target.kind !== "platform") {
        return [target];
      }
      const place = places.get(target.index);
      if (place === undefined) {
        return [];
      }
      return [{ ...target, index: place }];
    });
  if (targets.length === 0) {
    return "controls nothing";
  }
  return `controls ${targets.map((target) => getElementName(target).toLowerCase()).join(", ")}`;
}

function summarizeCamera(level: Level, index: number): string {
  const { zoom, advanced } = getLook(level, index);
  const changes: string[] = [];
  if (zoom !== ADVANCED_CAMERA_ZOOM) {
    changes.push(`zoom ${zoom}`);
  }
  if (advanced?.reset) {
    changes.push("normal lens");
  } else if (advanced) {
    changes.push(`lens ${advanced.value}`);
  }
  return changes.join(", ");
}

function summarizeShadow(level: Level, index: number): string {
  const cube = level.otherCubes[index]!;
  if (!readMoves(cube)) {
    return "recorded path";
  }
  const blocks = tracePath(new MapSupport(level), cube).length - 1;
  if (blocks === 0) {
    return "no path yet";
  }
  return `rolls ${countWords(blocks, "block")}`;
}

function summarizeResizer(level: Level, index: number): string {
  if (level.resizers[index]!.direction === ResizerDirection.Shrink) {
    return "makes small";
  }
  return "makes normal";
}

function summarizePlace(level: Level, ref: ElementRef): string {
  const { x, y, z } = getElementPosition(level, ref);
  return `at ${x}, ${y}, ${z}`;
}

const SUMMARIES: Partial<Record<ElementKind, (level: Level, index: number) => string>> = {
  platform: summarizePlatform,
  button: summarizeButton,
  bumper: (level, index) => summarizeStarter(level, { kind: "bumper", index }, !level.bumpers[index]!.enabled),
  camera: summarizeCamera,
  shadow: summarizeShadow,
  resizer: summarizeResizer,
};

export function summarizeElement(level: Level, ref: ElementRef): string {
  return SUMMARIES[ref.kind]?.(level, ref.index) ?? summarizePlace(level, ref);
}
