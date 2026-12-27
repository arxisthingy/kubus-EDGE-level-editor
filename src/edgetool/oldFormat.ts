/**
 * Purpose: turn XML from EdgeTool's first versions into the form its last version writes.
 * State: none.
 * Public API: modernizePart.
 */
import type { XmlElement } from "./xmlReader.ts";

type Rename = { to: string; values?: Record<string, string> };

const STARTS_ITSELF: Record<string, string> = { null: "True" };
const LOOP_START: Record<string, string> = { false: "0", true: "1", null: "2" };

/** Names are in lower case. */
const RENAMED_ATTRIBUTES: Record<string, Record<string, Rename>> = {
  movingplatform: { looped: { to: "loopstartindex", values: LOOP_START }, autostart: { to: "autostart", values: STARTS_ITSELF } },
  bumper: { autostart: { to: "enabled", values: STARTS_ITSELF } },
  button: { movingblockid: { to: "movingplatformid" } },
  checkpoint: { respawnoffsetz: { to: "respawnz" } },
  // The first versions called the angle a field of view.
  advancedcameratrigger: { fieldofview: { to: "angle" } },
};
const RENAMED_ELEMENTS: Record<string, string> = { advancedcameratrigger: "CameraTrigger" };

export function modernizePart(element: XmlElement): XmlElement {
  const kind = element.name.toLowerCase();
  const renames = RENAMED_ATTRIBUTES[kind] ?? {};
  const attributes = new Map<string, string>();
  for (const [name, value] of element.attributes) {
    const rename = renames[name];
    if (rename) {
      attributes.set(rename.to, rename.values?.[value.trim().toLowerCase()] ?? value);
    } else {
      attributes.set(name, value);
    }
  }
  return { name: RENAMED_ELEMENTS[kind] ?? element.name, attributes, children: element.children.map(modernizePart) };
}
