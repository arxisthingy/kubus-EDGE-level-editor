/**
 * Purpose: work with file paths where Node is not available. Every system accepts the / used here.
 * State: none.
 * Public API: joinPath, getFileName, getExtension, removeExtension.
 */
export function joinPath(...parts: string[]): string {
  return parts.join("/");
}

export function getFileName(path: string): string {
  return path.split(/[\\/]/).at(-1)!;
}

/** In lower case, with its dot. */
export function getExtension(path: string): string {
  const name = getFileName(path);
  const dot = name.lastIndexOf(".");
  if (dot <= 0) {
    return "";
  }
  return name.slice(dot).toLowerCase();
}

export function removeExtension(path: string): string {
  return path.slice(0, path.length - getExtension(path).length);
}
