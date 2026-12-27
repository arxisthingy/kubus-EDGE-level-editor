/**
 * Purpose: the editor's service for one maps folder and the installed game.
 * State: none here.
 * Public API: createLocalService.
 */
import { readOwnPiece } from "../editor/ownPiece.ts";
import { JsonFolder } from "../files/jsonFolder.ts";
import { STEAM_GAME_FOLDER } from "../game/steamGame.ts";
import { readRecord } from "../simulation/runRecord.ts";
import { joinPath } from "../system/paths.ts";
import { createEditorApi } from "./editorApi.ts";
import type { EditorApi } from "./editorApi.ts";
import { MapLibrary } from "./mapLibrary.ts";

export function createLocalService(mapsFolder: string, copyFolder: string | null): EditorApi {
  return createEditorApi({
    library: new MapLibrary(mapsFolder),
    records: new JsonFolder(joinPath(mapsFolder, "runs"), readRecord),
    pieces: new JsonFolder(joinPath(mapsFolder, "pieces"), readOwnPiece),
    copyFolder,
    steamFolder: STEAM_GAME_FOLDER,
  });
}
