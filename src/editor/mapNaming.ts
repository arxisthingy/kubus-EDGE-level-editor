/**
 * Purpose: turn map titles into file names.
 * State: none.
 * Public API: createMapName.
 */
const NAME_PREFIX = "custom_";
const MAX_SLUG_LENGTH = 40;
const FALLBACK_SLUG = "map";

export function createMapName(title: string, takenNames: string[]): string {
  const slug = title
    .normalize("NFKD")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .slice(0, MAX_SLUG_LENGTH)
    .replace(/^_+|_+$/g, "");
  const baseName = NAME_PREFIX + (slug || FALLBACK_SLUG);
  const taken = new Set(takenNames.map((name) => name.toLowerCase()));
  let name = baseName;
  for (let number = 2; taken.has(name); number++) {
    name = `${baseName}_${number}`;
  }
  return name;
}
