/**
 * Purpose: read the simple XML that EdgeTool and the game write.
 * State: none.
 * Public API: XmlElement, readXml, getAttribute, findChildren.
 *
 * Text between tags is left out, because neither of them uses it.
 */
export type XmlElement = { name: string; attributes: Map<string, string>; children: XmlElement[] };

const IGNORED_PATTERN = /<!--[\s\S]*?-->|<\?[\s\S]*?\?>|<!\[CDATA\[[\s\S]*?\]\]>|<!DOCTYPE[^>]*>/gi;
const TAG_PATTERN = /<(\/?)([^\s\/<>="']+)((?:\s+[^\s\/<>=]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)>/g;
const ATTRIBUTE_PATTERN = /([^\s\/<>=]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
const ENTITY_PATTERN = /&(#x[0-9a-f]+|#[0-9]+|lt|gt|amp|quot|apos);/gi;
const NAMED_ENTITIES: Record<string, string> = { lt: "<", gt: ">", amp: "&", quot: '"', apos: "'" };
const LARGEST_CODE_POINT = 0x10ffff;

function decodeEntity(entity: string, name: string): string {
  const key = name.toLowerCase();
  if (!key.startsWith("#")) {
    return NAMED_ENTITIES[key]!;
  }
  let codePoint = Number(key.slice(1));
  if (key.startsWith("#x")) {
    codePoint = Number.parseInt(key.slice(2), 16);
  }
  if (codePoint > LARGEST_CODE_POINT) {
    return entity;
  }
  return String.fromCodePoint(codePoint);
}

/** EdgeTool does not mind whether attributes start with a capital. */
function readAttributes(text: string): Map<string, string> {
  const attributes = new Map<string, string>();
  for (const [, name, double, single] of text.matchAll(ATTRIBUTE_PATTERN)) {
    attributes.set(name!.toLowerCase(), (double ?? single ?? "").replace(ENTITY_PATTERN, decodeEntity));
  }
  return attributes;
}

export function readXml(text: string): XmlElement {
  const root: XmlElement = { name: "", attributes: new Map(), children: [] };
  const open = [root];
  for (const [, closing, name, attributes, selfClosing] of text.replace(IGNORED_PATTERN, "").matchAll(TAG_PATTERN)) {
    if (closing) {
      const closed = open.pop()!;
      if (closed.name !== name || open.length === 0) {
        throw new Error(`The XML closes ${name} where it is not open`);
      }
      continue;
    }
    const element = { name: name!, attributes: readAttributes(attributes!), children: [] };
    open.at(-1)!.children.push(element);
    if (!selfClosing) {
      open.push(element);
    }
  }
  const [first] = root.children;
  if (open.length > 1 || !first) {
    throw new Error("The XML is not complete");
  }
  return first;
}

export function getAttribute(element: XmlElement, name: string): string | null {
  return element.attributes.get(name.toLowerCase()) ?? null;
}

export function findChildren(element: XmlElement, name: string): XmlElement[] {
  return element.children.filter((child) => child.name.toLowerCase() === name.toLowerCase());
}
