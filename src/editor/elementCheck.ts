/**
 * Purpose: find moving and reacting parts that would do nothing or sit in the wrong place.
 * State: none.
 * Public API: checkElements.
 */
import type { Bumper, Level, MovingPlatform } from "../level/levelTypes.ts";
import { ButtonVisibility } from "../level/levelTypes.ts";
import { findLinkedIndices } from "./buttonActions.ts";
import { getLook } from "./cameraZones.ts";
import { BUMPER_SIDE_OFF, ELEMENT_KINDS, getElementPosition, getPlatformStart } from "./elements.ts";
import type { ElementKind } from "./elements.ts";
import { isBesideMap, isBlockAt, isSameCell } from "./mapCells.ts";
import type { MapSupport } from "./mapSupport.ts";
import { listMembers } from "./platformGroup.ts";
import { listParts } from "./platformTrail.ts";

const MAX_LISTED = 3;

/** "#" stands for the numbers. */
type Rule = {
  kind: ElementKind;
  one: string;
  several: string;
  isBroken: (index: number) => boolean;
};

function hasPushingSide({ north, east, south, west }: Bumper): boolean {
  return [north, east, south, west].some((side) => side.startDelay !== BUMPER_SIDE_OFF);
}

function listNumbers(places: number[]): string {
  const numbers = places.slice(0, MAX_LISTED).map((place) => String(place + 1));
  const hidden = places.length - numbers.length;
  if (hidden > 0) {
    return `${numbers.join(", ")} and ${hidden} more`;
  }
  if (numbers.length === 1) {
    return numbers[0]!;
  }
  return `${numbers.slice(0, -1).join(", ")} and ${numbers.at(-1)}`;
}

function createRules(level: Level, support: MapSupport): Rule[] {
  const linkedPlatforms = findLinkedIndices(level, "platform");
  const linkedBumpers = findLinkedIndices(level, "bumper");
  const isInsideBlock = (kind: ElementKind) => (index: number) => isBlockAt(level, getElementPosition(level, { kind, index }));
  return [
    {
      kind: "platform",
      one: "Platform # waits for a button, but no button is linked to it.",
      several: "Platforms # wait for a button, but no button is linked to them.",
      isBroken: (index) => {
        const platform = level.movingPlatforms[index]!;
        return platform.autoStart === 0 && platform.waypoints.length > 1 && !linkedPlatforms.has(index);
      },
    },
    {
      kind: "platform",
      one: "Platform # starts inside a block.",
      several: "Platforms # start inside a block.",
      isBroken: (index) => listMembers(level, index).some((piece) => support.hasBlockBelow(getPlatformStart(level, piece))),
    },
    {
      kind: "platform",
      one: "Platform # never gets to a stop with a travel time of 0 s. Raise its Travel time.",
      several: "Platforms # never get to a stop with a travel time of 0 s. Raise their Travel time.",
      isBroken: (index) => hasStopOutOfReach(level.movingPlatforms[index]!),
    },
    {
      kind: "button",
      one: "Button # does nothing yet.",
      several: "Buttons # do nothing yet.",
      isBroken: (index) => level.buttons[index]!.parentIndex < 0 && level.buttons[index]!.eventIndices.length === 0,
    },
    {
      kind: "button",
      one: "Button # is inside a block.",
      several: "Buttons # are inside a block.",
      isBroken: isInsideBlock("button"),
    },
    {
      kind: "button",
      one: "Button # has nothing under it.",
      several: "Buttons # have nothing under them.",
      isBroken: (index) => {
        const { visibility, placement } = level.buttons[index]!;
        return visibility !== ButtonVisibility.Invisible && placement.kind === "fixed" && !support.isSupported(placement.position);
      },
    },
    {
      kind: "bumper",
      one: "Bumper # waits for a button, but no button is linked to it.",
      several: "Bumpers # wait for a button, but no button is linked to them.",
      isBroken: (index) => !level.bumpers[index]!.enabled && !linkedBumpers.has(index),
    },
    {
      kind: "bumper",
      one: "Bumper # pushes in no direction.",
      several: "Bumpers # push in no direction.",
      isBroken: (index) => !hasPushingSide(level.bumpers[index]!),
    },
    { kind: "bumper", one: "Bumper # is inside a block.", several: "Bumpers # are inside a block.", isBroken: isInsideBlock("bumper") },
    { kind: "resizer", one: "Resizer # is inside a block.", several: "Resizers # are inside a block.", isBroken: isInsideBlock("resizer") },
    {
      kind: "camera",
      one: "Camera zone # changes the lens in 0 s, which the game ignores. Raise its Takes time.",
      several: "Camera zones # change the lens in 0 s, which the game ignores. Raise their Takes time.",
      isBroken: (index) => {
        const { advanced } = getLook(level, index);
        return advanced !== null && !advanced.reset && advanced.duration === 0;
      },
    },
  ];
}

/** Skips platforms and their buttons, which official maps often bring in from outside. */
function createOutsideRules(level: Level): Rule[] {
  const names = [
    ["falling", "Falling platform", "Falling platforms"],
    ["bumper", "Bumper", "Bumpers"],
    ["checkpoint", "Checkpoint", "Checkpoints"],
    ["resizer", "Resizer", "Resizers"],
    ["camera", "Camera zone", "Camera zones"],
  ] as const;
  return names.map(([kind, one, several]) => ({
    kind,
    one: `${one} # is outside the level.`,
    several: `${several} # are outside the level.`,
    isBroken: (index) => isBesideMap(level.size, getElementPosition(level, { kind, index })),
  }));
}

function hasStopOutOfReach({ waypoints }: MovingPlatform): boolean {
  return waypoints.some(({ position, travelTime }, index) => {
    return index > 0 && travelTime === 0 && !isSameCell(position, waypoints[index - 1]!.position);
  });
}

export function checkElements(level: Level, support: MapSupport): string[] {
  const messages: string[] = [];
  const parts = new Map(ELEMENT_KINDS.map((kind) => [kind, listParts(level, kind).map(({ index }) => index)]));
  for (const rule of [...createRules(level, support), ...createOutsideRules(level)]) {
    // Numbered as in the parts list, where a large platform is one part.
    const places = parts.get(rule.kind)!.flatMap((index, place) => {
      if (rule.isBroken(index)) {
        return [place];
      }
      return [];
    });
    if (places.length === 1) {
      messages.push(rule.one.replace("#", listNumbers(places)));
    } else if (places.length > 1) {
      messages.push(rule.several.replace("#", listNumbers(places)));
    }
  }
  return messages;
}
