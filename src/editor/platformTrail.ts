/**
 * Purpose: let a platform leave a block behind in every cell it passes.
 * State: none. Trails are recognized from the platforms, because a level file cannot mark them.
 * Public API: findTrails, findTrail, setLeavesTrail, keepTrails, listParts, getPartName, listPieces, removePlatforms,
 * PlatformTrail.
 *
 * The game has no trails of its own. Its maps stack one platform for each cell on the first stop and start them all
 * together. Each follows the same path up to its own cell and stays there.
 */
import type { Level, MovingPlatform, Waypoint } from "../level/levelTypes.ts";
import { copyPlatformLinks, describePlatformLinks } from "./buttonActions.ts";
import { isLensPartner } from "./cameraZones.ts";
import { getElementName, listElements, removeElement } from "./elements.ts";
import type { ElementKind, ElementRef } from "./elements.ts";
import { isSameCell } from "./mapCells.ts";
import { addStep, getStep } from "./placingParts.ts";
import { listLeads, listMembers, NO_GROUP } from "./platformGroup.ts";
import { describePath, FEWEST_WITH_GAPS, getTotalTravel, listLegCells, matchGrowth } from "./platformGrowth.ts";
import { doesRepeat, setRepeats } from "./platformPath.ts";

/** The leader goes furthest, and each follower stays in one cell. */
export type PlatformTrail = { leader: number; followers: number[]; isBranched: boolean };

function getStackKey({ autoStart, fullBlock, waypoints }: MovingPlatform): string {
  const { x, y, z } = waypoints[0]!.position;
  return `${x},${y},${z},${autoStart},${fullBlock}`;
}

/** The last cell is left to the leader. */
function createFollowerPaths(leader: MovingPlatform): Waypoint[][] {
  const { waypoints } = leader;
  if (waypoints.length < 2 || doesRepeat(leader)) {
    return [];
  }
  const paths = [waypoints.slice(0, 1)];
  for (let stop = 1; stop < waypoints.length; stop++) {
    const passed = waypoints.slice(0, stop);
    paths.push(...listLegCells(waypoints[stop - 1]!, waypoints[stop]!).map((cell) => [...passed, cell]));
  }
  paths.pop();
  const covered = new Set<string>();
  return paths.filter((path) => {
    const { x, y, z } = path.at(-1)!.position;
    const cell = `${x},${y},${z}`;
    const isNew = !covered.has(cell);
    covered.add(cell);
    return isNew;
  });
}

function matchTrail(level: Level, stack: readonly number[], allLinks: ReadonlyMap<number, string>): PlatformTrail | null {
  const { movingPlatforms } = level;
  const travels = new Map(stack.map((index) => [index, getTotalTravel(movingPlatforms[index]!)]));
  const longestFirst = [...stack].sort((first, second) => travels.get(second)! - travels.get(first)!);
  const trail = matchSingleWay(level, longestFirst, allLinks);
  if (trail && trail.followers.length === stack.length - 1) {
    return trail;
  }
  const [leader, ...followers] = longestFirst;
  const isTogether = followers.every((index) => allLinks.get(index) === allLinks.get(leader!));
  if (isTogether && matchGrowth(stack.map((index) => movingPlatforms[index]!))) {
    return { leader: leader!, followers, isBranched: true };
  }
  return trail;
}

function matchSingleWay(level: Level, longestFirst: readonly number[], allLinks: ReadonlyMap<number, string>): PlatformTrail | null {
  const { movingPlatforms } = level;
  const [leader, ...others] = longestFirst;
  const paths = createFollowerPaths(movingPlatforms[leader!]!);
  if (paths.length === 0 || paths.length > others.length) {
    return null;
  }
  const byPath = new Map(others.map((index) => [describePath(movingPlatforms[index]!.waypoints), index]));
  const followers = paths.flatMap((path) => byPath.get(describePath(path)) ?? []);
  if (followers.length !== paths.length) {
    return null;
  }
  const links = allLinks.get(leader!);
  const isTogether = followers.every((index) => !doesRepeat(movingPlatforms[index]!) && allLinks.get(index) === links);
  if (!isTogether) {
    return null;
  }
  return { leader: leader!, followers, isBranched: false };
}

export function findTrails(level: Level): PlatformTrail[] {
  const stacks = new Map<string, number[]>();
  const withOneStop = new Set<string>();
  level.movingPlatforms.forEach((platform, index) => {
    const key = getStackKey(platform);
    const stack = stacks.get(key) ?? [];
    stack.push(index);
    stacks.set(key, stack);
    if (platform.waypoints.length === 1) {
      withOneStop.add(key);
    }
  });
  // A short trail always has a block that never leaves, so short stacks without one are skipped.
  const likely = [...stacks].filter(([key, stack]) => stack.length >= FEWEST_WITH_GAPS || (stack.length > 1 && withOneStop.has(key)));
  if (likely.length === 0) {
    return [];
  }
  const links = describePlatformLinks(level);
  return likely.flatMap(([, stack]) => matchTrail(level, stack, links) ?? []);
}

/** Only looks at platforms on the same first stop, to stay fast. */
export function findTrail(level: Level, leader: number): PlatformTrail | null {
  const key = getStackKey(level.movingPlatforms[leader]!);
  const start = level.movingPlatforms[leader]!.waypoints[0]!.position;
  const stack: number[] = [];
  level.movingPlatforms.forEach((platform, index) => {
    if (isSameCell(platform.waypoints[0]!.position, start) && getStackKey(platform) === key) {
      stack.push(index);
    }
  });
  if (stack.length < 2) {
    return null;
  }
  const trail = matchTrail(level, stack, describePlatformLinks(level));
  if (trail?.leader !== leader) {
    return null;
  }
  return trail;
}

/** Skips trail blocks and the lens half of camera zones. */
export function listPieces(level: Level, kind: ElementKind): ElementRef[] {
  const parts = listElements(level, kind);
  if (kind === "camera") {
    return parts.filter(({ index }) => !isLensPartner(level, index));
  }
  if (kind !== "platform") {
    return parts;
  }
  const followers = new Set(findTrails(level).flatMap((trail) => trail.followers));
  return parts.filter(({ index }) => !followers.has(index));
}

export function listParts(level: Level, kind: ElementKind): ElementRef[] {
  const pieces = listPieces(level, kind);
  if (kind !== "platform") {
    return pieces;
  }
  return listLeads(level, pieces.map(({ index }) => index)).map((index) => ({ kind, index }));
}

/** Numbered as in the parts list. */
export function getPartName(level: Level, ref: ElementRef): string {
  if (ref.kind !== "platform" && ref.kind !== "camera") {
    return getElementName(ref);
  }
  const place = listParts(level, ref.kind).findIndex((part) => part.index === ref.index);
  return getElementName({ kind: ref.kind, index: place });
}

export function removePlatforms(level: Level, platforms: readonly MovingPlatform[]): void {
  for (const platform of platforms) {
    removeElement(level, { kind: "platform", index: level.movingPlatforms.indexOf(platform) });
  }
}

function isComplete(level: Level, leader: MovingPlatform, followers: readonly MovingPlatform[]): boolean {
  const trail = findTrail(level, level.movingPlatforms.indexOf(leader));
  return trail !== null && trail.followers.length === followers.length && trail.followers.every((index) => followers.includes(level.movingPlatforms[index]!));
}

/** Changes followers in place, so other platforms keep their index. */
function writeTrail(level: Level, leader: MovingPlatform, existing: readonly MovingPlatform[]): void {
  const { movingPlatforms } = level;
  const paths = createFollowerPaths(leader);
  removePlatforms(level, existing.slice(paths.length));
  const followers = paths.map((path, index) => {
    const follower = existing[index] ?? { ...leader };
    Object.assign(follower, { ...leader, clones: NO_GROUP, waypoints: structuredClone(path) });
    if (index >= existing.length) {
      movingPlatforms.push(follower);
    }
    return movingPlatforms.indexOf(follower);
  });
  copyPlatformLinks(level, movingPlatforms.indexOf(leader), new Set(followers));
}

/** A looping platform would run into its own blocks, so it stays at its last stop. */
export function setLeavesTrail(level: Level, index: number, leavesTrail: boolean): void {
  const leaders = listMembers(level, index).map((member) => level.movingPlatforms[member]!);
  for (const leader of leaders) {
    const trail = findTrail(level, level.movingPlatforms.indexOf(leader));
    const existing = trail?.followers.map((follower) => level.movingPlatforms[follower]!) ?? [];
    if (leavesTrail) {
      setRepeats(leader, false);
      writeTrail(level, leader, existing);
    } else {
      removePlatforms(level, existing);
    }
  }
}

type KeptTrail = { leader: MovingPlatform; followers: MovingPlatform[]; isBranched: boolean; path: Waypoint[] };

/** Only the start, look and trigger of a branched trail can change. */
function followBranched(level: Level, { leader, followers, path }: KeptTrail): void {
  const step = getStep(path[0]!.position, leader.waypoints[0]!.position);
  const movePath = (waypoints: readonly Waypoint[]) => waypoints.map((stop) => ({ ...stop, position: addStep(stop.position, step) }));
  Object.assign(leader, { loopStartIndex: 0, waypoints: movePath(path) });
  const { autoStart, fullBlock } = leader;
  followers.forEach((follower) => Object.assign(follower, { autoStart, fullBlock, waypoints: movePath(follower.waypoints) }));
  copyPlatformLinks(level, level.movingPlatforms.indexOf(leader), new Set(followers.map((follower) => level.movingPlatforms.indexOf(follower))));
}

export function keepTrails(level: Level, change: (level: Level) => void): void {
  const trails: KeptTrail[] = findTrails(level).map(({ leader, followers, isBranched }) => ({
    leader: level.movingPlatforms[leader]!,
    followers: followers.map((index) => level.movingPlatforms[index]!),
    isBranched,
    path: structuredClone(level.movingPlatforms[leader]!.waypoints),
  }));
  change(level);
  for (const trail of trails) {
    const { leader, followers } = trail;
    const remaining = followers.filter((follower) => level.movingPlatforms.includes(follower));
    if (remaining.length === 0) {
      continue;
    }
    if (!level.movingPlatforms.includes(leader)) {
      removePlatforms(level, remaining);
    } else if (isComplete(level, leader, remaining)) {
      continue;
    } else if (trail.isBranched) {
      followBranched(level, { ...trail, followers: remaining });
    } else {
      writeTrail(level, leader, remaining);
    }
  }
}
