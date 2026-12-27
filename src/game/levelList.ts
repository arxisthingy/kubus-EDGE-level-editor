/**
 * Purpose: add custom levels to the game's level list (mapping.xml) and remove them.
 * State: none.
 * Public API: addLevelToList, removeLevelFromList, isLevelListed, requireLevelName, LevelSection.
 */
export type LevelSection = "standard" | "bonus" | "extended";

const LEVEL_NAME_PATTERN = /^[a-z0-9_]+$/i;

export function requireLevelName(levelName: string): void {
  if (!LEVEL_NAME_PATTERN.test(levelName)) {
    throw new RangeError(`"${levelName}" can only contain letters, digits and underscores`);
  }
}

function createEntryPattern(levelName: string): RegExp {
  requireLevelName(levelName);
  return new RegExp(`<level\\s[^>]*filename="${levelName}"[^>]*/>`, "gi");
}

export function isLevelListed(listXml: string, levelName: string): boolean {
  return createEntryPattern(levelName).test(listXml);
}

/** Adds to the end of the section, because the game remembers the last played level by its place in the list. */
export function addLevelToList(listXml: string, levelName: string, section: LevelSection): string {
  if (isLevelListed(listXml, levelName)) {
    return listXml;
  }
  const sectionEnd = `</${section}>`;
  const insertAt = listXml.indexOf(sectionEnd);
  if (insertAt === -1) {
    throw new Error(`The level list has no ${section} section`);
  }
  return `${listXml.slice(0, insertAt)}<level filename="${levelName}"/>${listXml.slice(insertAt)}`;
}

export function removeLevelFromList(listXml: string, levelName: string): string {
  return listXml.replace(createEntryPattern(levelName), "");
}
