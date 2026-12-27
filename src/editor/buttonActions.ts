/**
 * Purpose: decide what each button does, and keep those links right when things are removed.
 * State: none. Each function changes the level it is given.
 * Public API: LinkKind, getButtonActions, addButtonAction, setActionPayload, removeButtonAction, getActionTarget,
 * rewriteActions, describePlatformLinks, copyPlatformLinks, findLinkedIndices, findButtonLinks, forgetPlatform, forgetBumper, forgetButton.
 *
 * The level keeps all actions in one list, and each button points into it.
 */
import { BlockEventType } from "../level/levelTypes.ts";
import type { BlockEvent, Level } from "../level/levelTypes.ts";
import { setRepeats } from "./platformPath.ts";

export const PlatformPayload = { WholePath: 0, NextStop: 1 } as const;
export const BumperPayload = { Stop: 0, Start: 1 } as const;
export const ButtonPayload = { PopUp: 0, PressDown: 1 } as const;

const EVENT_TYPES = {
  platform: BlockEventType.MovingPlatform,
  bumper: BlockEventType.Bumper,
  button: BlockEventType.Button,
} as const;

const FIRST_PAYLOADS: Record<LinkKind, number> = {
  platform: PlatformPayload.WholePath,
  bumper: BumperPayload.Start,
  button: ButtonPayload.PopUp,
};

export type LinkKind = keyof typeof EVENT_TYPES;
export type LinkTarget = { kind: LinkKind; index: number };

export function getButtonActions(level: Level, buttonIndex: number): BlockEvent[] {
  return level.buttons[buttonIndex]!.eventIndices.map((eventIndex) => level.blockEvents[eventIndex]!);
}

/** Null for achievements, which act on nothing in the level. */
export function getActionTarget(action: BlockEvent): LinkTarget | null {
  for (const kind of Object.keys(EVENT_TYPES) as LinkKind[]) {
    if (EVENT_TYPES[kind] === action.type) {
      return { kind, index: action.targetIndex };
    }
  }
  return null;
}

export function findLinkedIndices(level: Level, kind: LinkKind): Set<number> {
  const linked = level.blockEvents.filter((event) => event.type === EVENT_TYPES[kind]);
  return new Set(linked.map((event) => event.targetIndex));
}

export type ButtonLink = { buttonIndex: number; actionIndex: number };

export function findButtonLinks(level: Level, target: LinkTarget): ButtonLink[] {
  return level.buttons.flatMap((_, buttonIndex) =>
    getButtonActions(level, buttonIndex).flatMap((action, actionIndex) => {
      if (action.type !== EVENT_TYPES[target.kind] || action.targetIndex !== target.index) {
        return [];
      }
      return [{ buttonIndex, actionIndex }];
    }),
  );
}

/** Official maps keep each button's actions together, so write them that way. */
export function rewriteActions(level: Level, change: (actions: BlockEvent[], buttonIndex: number) => BlockEvent[]): void {
  const changed = level.buttons.map((_, index) => change(getButtonActions(level, index), index));
  level.blockEvents = [];
  level.buttons.forEach((button, index) => {
    button.eventIndices = changed[index]!.map((action) => level.blockEvents.push({ ...action }) - 1);
  });
}

export function describePlatformLinks(level: Level): Map<number, string> {
  const links = new Map<number, string>();
  level.buttons.forEach((_, button) => {
    for (const { type, targetIndex, payload } of getButtonActions(level, button)) {
      if (type === EVENT_TYPES.platform) {
        links.set(targetIndex, `${links.get(targetIndex) ?? ""}${button}:${payload},`);
      }
    }
  });
  return links;
}

export function copyPlatformLinks(level: Level, source: number, copies: ReadonlySet<number>): void {
  rewriteActions(level, (actions) =>
    actions.flatMap((action) => {
      if (action.type !== EVENT_TYPES.platform) {
        return [action];
      }
      if (action.targetIndex === source) {
        return [action, ...[...copies].map((targetIndex) => ({ ...action, targetIndex }))];
      }
      if (copies.has(action.targetIndex)) {
        return [];
      }
      return [action];
    }),
  );
}

function rewriteOne(level: Level, buttonIndex: number, change: (actions: BlockEvent[]) => BlockEvent[]): void {
  rewriteActions(level, (actions, index) => {
    if (index !== buttonIndex) {
      return actions;
    }
    return change(actions);
  });
}

/** A part started by a button must not start by itself. */
function waitForButton(level: Level, { kind, index }: LinkTarget): void {
  if (kind === "bumper") {
    level.bumpers[index]!.enabled = false;
  }
  if (kind !== "platform") {
    return;
  }
  const platform = level.movingPlatforms[index]!;
  if (platform.autoStart !== 0) {
    platform.autoStart = 0;
    setRepeats(platform, false);
  }
}

export function addButtonAction(level: Level, buttonIndex: number, target: LinkTarget): void {
  const type = EVENT_TYPES[target.kind];
  const isLinked = getButtonActions(level, buttonIndex).some((action) => action.type === type && action.targetIndex === target.index);
  if (isLinked) {
    return;
  }
  waitForButton(level, target);
  const action = { type, targetIndex: target.index, payload: FIRST_PAYLOADS[target.kind] };
  rewriteOne(level, buttonIndex, (actions) => [...actions, action]);
}

export function setActionPayload(level: Level, buttonIndex: number, actionIndex: number, payload: number): void {
  rewriteOne(level, buttonIndex, (actions) => actions.map((action, index) => {
    if (index !== actionIndex) {
      return action;
    }
    return { ...action, payload };
  }));
}

export function removeButtonAction(level: Level, buttonIndex: number, actionIndex: number): void {
  rewriteOne(level, buttonIndex, (actions) => actions.filter((_, index) => index !== actionIndex));
}

function forgetTarget(level: Level, { kind, index }: LinkTarget): void {
  const type = EVENT_TYPES[kind];
  rewriteActions(level, (actions) =>
    actions
      .filter((action) => action.type !== type || action.targetIndex !== index)
      .map((action) => {
        if (action.type !== type || action.targetIndex < index) {
          return action;
        }
        return { ...action, targetIndex: action.targetIndex - 1 };
      }),
  );
}

export function forgetPlatform(level: Level, index: number): void {
  forgetTarget(level, { kind: "platform", index });
  for (const { placement } of level.buttons) {
    if (placement.kind === "onPlatform" && placement.platformIndex > index) {
      placement.platformIndex--;
    }
  }
}

export function forgetBumper(level: Level, index: number): void {
  forgetTarget(level, { kind: "bumper", index });
}

export function forgetButton(level: Level, index: number): void {
  rewriteOne(level, index, () => []);
  forgetTarget(level, { kind: "button", index });
  const parent = level.buttons[level.buttons[index]!.parentIndex];
  if (parent) {
    parent.siblingCount = Math.max(parent.siblingCount - 1, 0);
  }
  for (const button of level.buttons) {
    if (button.parentIndex === index) {
      button.parentIndex = -1;
    } else if (button.parentIndex > index) {
      button.parentIndex--;
    }
  }
}
