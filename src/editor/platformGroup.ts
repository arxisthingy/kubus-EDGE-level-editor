/**
 * Purpose: tell which platforms are pieces of one larger platform.
 * State: none. The group is kept in the level file itself.
 * Public API: NO_GROUP, listMembers, getLead, createGroupNumber, listLeads.
 *
 * The game moves platforms of one cell only. The old "clones" field is -1 in every official map and the game ignores
 * it, so pieces that belong together share a lower number there. The first piece leads, and the others copy it.
 */
import type { Level } from "../level/levelTypes.ts";

export const NO_GROUP = -1;

/** The leading piece comes first. */
export function listMembers(level: Level, index: number): number[] {
  const group = level.movingPlatforms[index]!.clones;
  if (group >= NO_GROUP) {
    return [index];
  }
  const members: number[] = [];
  level.movingPlatforms.forEach((platform, number) => {
    if (platform.clones === group) {
      members.push(number);
    }
  });
  return members;
}

export function getLead(level: Level, index: number): number {
  return listMembers(level, index)[0]!;
}

export function createGroupNumber(level: Level): number {
  return level.movingPlatforms.reduce((lowest, platform) => Math.min(lowest, platform.clones), NO_GROUP) - 1;
}

export function listLeads(level: Level, indices: readonly number[]): number[] {
  const seen = new Set<number>();
  return indices.filter((index) => {
    const group = level.movingPlatforms[index]!.clones;
    const isFirst = !seen.has(group);
    if (group < NO_GROUP) {
      seen.add(group);
    }
    return isFirst;
  });
}
