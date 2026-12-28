/**
 * Purpose: find out whether a level that is about to be imported is already here, in the user's levels or in EDGE.
 * State: none.
 * Public API: createCopyFinder, OwnCopy.
 */
import type { NamedLevel } from "../game/gameLevels.ts";
import type { Level } from "../level/levelTypes.ts";
import { writeLevel } from "../level/levelWriter.ts";

/** Not the same when only the title matches, such as after one of them was changed. */
export type OwnCopy = { title: string; isSame: boolean; isOwn: boolean; isInGame: boolean };
type KnownLevel = { title: string; content: Uint8Array };

/** Importing gives a level a new ID and sometimes a new title, so those do not count. */
function writeContent(level: Level): Uint8Array {
  return writeLevel({ ...level, id: 0, title: "" });
}

function hasSameBytes(first: Uint8Array, second: Uint8Array): boolean {
  return first.length === second.length && first.every((byte, index) => byte === second[index]);
}

function normalizeTitle(title: string): string {
  return title.trim().toLowerCase();
}

function describeLevels(levels: readonly NamedLevel[]): KnownLevel[] {
  return levels.map(({ name, level }) => ({ title: level.title || name, content: writeContent(level) }));
}

export function createCopyFinder(ownLevels: readonly NamedLevel[], gameLevels: readonly NamedLevel[]): (level: Level, title: string) => OwnCopy | null {
  const own = describeLevels(ownLevels);
  const inGame = describeLevels(gameLevels);
  const findBoth = (isMatch: (known: KnownLevel) => boolean, isSame: boolean): OwnCopy | null => {
    const ownMatch = own.find(isMatch);
    const gameMatch = inGame.find(isMatch);
    const match = ownMatch ?? gameMatch;
    if (!match) {
      return null;
    }
    return { title: match.title, isSame, isOwn: ownMatch !== undefined, isInGame: gameMatch !== undefined };
  };
  return (level, title) => {
    const content = writeContent(level);
    const wanted = normalizeTitle(title);
    return findBoth((known) => hasSameBytes(known.content, content), true) ?? findBoth((known) => normalizeTitle(known.title) === wanted, false);
  };
}
