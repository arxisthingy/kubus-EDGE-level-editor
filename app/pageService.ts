/**
 * Purpose: what the editor needs from around the page, in a browser. The desktop app uses app/desktop/pageService.ts in its place.
 * State: none.
 * Public API: callService, saveFile, chooseGame, reportUnsaved, GAME_ADVICE.
 */
const DOWNLOAD_MILLISECONDS = 10_000;

export const GAME_ADVICE = "Set EDGE_GAME_DIR if the game is elsewhere.";

/** Null where the page cannot ask for a folder. Otherwise true once one was chosen. */
export const chooseGame: (() => Promise<boolean>) | null = null;

export async function callService(path: string, options: RequestInit): Promise<Response> {
  try {
    return await fetch(path, options);
  } catch (cause) {
    throw new Error("The editor service is not running. Start it again with npm run editor.", { cause });
  }
}

/** Returns false when the user canceled. */
export async function saveFile(name: string, text: string): Promise<boolean> {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(new Blob([text], { type: "application/json" }));
  link.download = name;
  link.click();
  // The browser needs the address until after the click.
  setTimeout(() => URL.revokeObjectURL(link.href), DOWNLOAD_MILLISECONDS);
  return true;
}

/** Browsers ask before leaving by themselves. */
export function reportUnsaved(_hasUnsavedChanges: boolean): void {}
