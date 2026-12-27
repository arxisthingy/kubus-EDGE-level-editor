/**
 * Purpose: find the Steam version of EDGE on Windows, Linux and macOS.
 * State: none.
 * Public API: STEAM_GAME_FOLDER, findGame, listSteamFolders.
 */
import { describeComputer, exists, listNames, readBytes } from "../system/computer.ts";
import type { Computer } from "../system/computer.ts";
import { joinPath } from "../system/paths.ts";
import { decodeText } from "../system/text.ts";
import { isGameFolder } from "./gameCopy.ts";

const GAME_PATH = "steamapps/common/EDGE";
const LIBRARY_LIST_PATH = "steamapps/libraryfolders.vdf";
const LIBRARY_PATTERN = /"path"\s+"([^"]+)"/g;
const DEFAULT_WINDOWS_FOLDER = "C:/Program Files (x86)/Steam";
const MAC_FOLDER = "Library/Application Support/Steam";
/** From Steam itself, Flatpak and Snap. */
const LINUX_FOLDERS = [
  ".local/share/Steam",
  ".steam/steam",
  ".var/app/com.valvesoftware.Steam/.local/share/Steam",
  "snap/steam/common/.local/share/Steam",
];

export function listSteamFolders({ platform, home, steamFolder }: Computer): string[] {
  if (platform === "win32") {
    return steamFolder ? [steamFolder, DEFAULT_WINDOWS_FOLDER] : [DEFAULT_WINDOWS_FOLDER];
  }
  const folders = platform === "darwin" ? [MAC_FOLDER] : LINUX_FOLDERS;
  return folders.map((folder) => joinPath(home, folder));
}

/** Games can be on other drives than Steam itself. */
async function listLibraries(steamFolder: string): Promise<string[]> {
  const listPath = joinPath(steamFolder, LIBRARY_LIST_PATH);
  if (!(await exists(listPath))) {
    return [steamFolder];
  }
  const list = decodeText(await readBytes(listPath));
  const paths = [...list.matchAll(LIBRARY_PATTERN)].map(([, path]) => path!.replaceAll("\\\\", "/"));
  return [steamFolder, ...paths];
}

/** Mac games can keep their files inside an app bundle. */
async function findGameIn(folder: string): Promise<string | null> {
  const bundles = (await listNames(folder)).filter((name) => name.endsWith(".app"));
  for (const place of [folder, ...bundles.map((name) => joinPath(folder, name, "Contents/Resources"))]) {
    if (await isGameFolder(place)) {
      return place;
    }
  }
  return null;
}

/** When nothing is found, returns where the game would normally be, for the error message. */
export async function findGame(steamFolders: readonly string[], chosenFolder: string | null = null): Promise<string> {
  if (chosenFolder) {
    return (await findGameIn(chosenFolder)) ?? chosenFolder;
  }
  for (const steamFolder of steamFolders) {
    for (const library of await listLibraries(steamFolder)) {
      const folder = await findGameIn(joinPath(library, GAME_PATH));
      if (folder) {
        return folder;
      }
    }
  }
  return joinPath(steamFolders[0]!, GAME_PATH);
}

const computer = await describeComputer();

export const STEAM_GAME_FOLDER = await findGame(listSteamFolders(computer), computer.gameFolder);
