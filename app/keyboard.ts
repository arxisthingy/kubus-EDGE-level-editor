/**
 * Purpose: the differences between Mac and other keyboards.
 * State: none.
 * Public API: IS_MAC, isShortcut, isRemoveKey, nameKeys, nameKeysOnPage.
 */
type Keys = Pick<KeyboardEvent, "key" | "ctrlKey" | "metaKey">;

export const IS_MAC = navigator.platform.startsWith("Mac");

const MAC_NAMES = [
  ["Ctrl+Y", "Cmd+Shift+Z"],
  ["Ctrl+", "Cmd+"],
  ["Backspace", "Delete"],
] as const;

export function isShortcut(event: Keys, isMac = IS_MAC): boolean {
  return isMac ? event.metaKey : event.ctrlKey;
}

/** The key named delete on a Mac is Backspace to the browser. */
export function isRemoveKey({ key }: Keys, isMac = IS_MAC): boolean {
  return key === "Delete" || (isMac && key === "Backspace");
}

export function nameKeys(text: string, isMac = IS_MAC): string {
  if (!isMac) {
    return text;
  }
  return MAC_NAMES.reduce((named, [other, mac]) => named.replaceAll(other, mac), text);
}

export function nameKeysOnPage(): void {
  for (const element of document.querySelectorAll<HTMLElement>("[title]")) {
    element.title = nameKeys(element.title);
  }
  for (const element of document.querySelectorAll("#help-dialog dt")) {
    element.textContent = nameKeys(element.textContent);
  }
}
