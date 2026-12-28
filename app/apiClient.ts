/**
 * Purpose: talk to the local service that saves, imports and installs maps and reads the game's art.
 * State: none.
 * Public API: fetchMaps, fetchMap, fetchOfficialMaps, fetchOfficialMap, readImport, saveMap, fetchRecord, saveRecord,
 * fetchPieces, savePiece, removePiece, fetchInstalls, installSavedMap, uninstallMap, fetchGameAsset, fetchMusic,
 * GameMissingError.
 */
import type { OwnPiece } from "../src/editor/ownPiece.ts";
import { readLevel } from "../src/level/levelReader.ts";
import type { Level } from "../src/level/levelTypes.ts";
import { decodeBytes } from "../src/share/sharedMap.ts";
import { readRecord } from "../src/simulation/runRecord.ts";
import type { MapRecord } from "../src/simulation/runRecord.ts";
import type { OwnCopy } from "../src/service/ownCopy.ts";
import { callService } from "./pageService.ts";

const HEADERS = { "x-edge-mod-tool": "1" };

export type MapSummary = { name: string; title: string; levelId: number };
export type OfficialMap = { name: string; title: string; section: string };
/** Not saved yet. */
export type FoundMap = { title: string; ownCopy: OwnCopy | null; level: Level; notes: string[]; picture: Uint8Array | null; bestKeys: string | null };
export type KeptPiece = OwnPiece & { id: string };
export type MapListing = { maps: MapSummary[]; freeLevelId: number };
export class GameMissingError extends Error {
  override name = "GameMissingError";
}

export type InstallTarget = "copy" | "steam";
/** copy is null when there is no test copy. */
export type Installs = { steam: string[]; copy: string[] | null };

async function send(method: string, path: string, body?: Uint8Array | FormData): Promise<Response> {
  const options: RequestInit = { method, headers: HEADERS };
  if (body instanceof FormData) {
    options.body = body;
  } else if (body) {
    options.body = new Uint8Array(body);
  }
  const response = await callService(path, options);
  if (!response.ok) {
    const { message } = (await response.json()) as { message: string };
    throw new Error(message);
  }
  return response;
}

export async function fetchMaps(): Promise<MapListing> {
  return (await send("GET", "/api/maps")).json() as Promise<MapListing>;
}

export async function fetchMap(name: string): Promise<Level> {
  const response = await send("GET", `/api/maps/${name}`);
  return readLevel(new Uint8Array(await response.arrayBuffer()));
}

export async function fetchOfficialMaps(): Promise<OfficialMap[]> {
  const { maps } = (await (await send("GET", "/api/official")).json()) as { maps: OfficialMap[] };
  return maps;
}

export async function fetchOfficialMap(name: string): Promise<Level> {
  const response = await send("GET", `/api/official/${name}`);
  return readLevel(new Uint8Array(await response.arrayBuffer()));
}

export async function readImport(files: File[]): Promise<{ maps: FoundMap[]; problems: string[] }> {
  const form = new FormData();
  files.forEach((file) => form.append("file", file));
  const answer = (await (await send("POST", "/api/import", form)).json()) as {
    maps: { title: string; ownCopy: OwnCopy | null; notes: string[]; content: string; picture: string | null; bestKeys: string | null }[];
    problems: string[];
  };
  const readPicture = (text: string | null) => {
    if (text === null) {
      return null;
    }
    return decodeBytes(text);
  };
  const maps = answer.maps.map(({ title, ownCopy, notes, content, picture, bestKeys }) => ({
    title,
    ownCopy,
    notes,
    level: readLevel(decodeBytes(content)),
    picture: readPicture(picture),
    bestKeys,
  }));
  return { maps, problems: answer.problems };
}

export async function saveMap(name: string, bytes: Uint8Array, overwrite: boolean): Promise<void> {
  await send("PUT", `/api/maps/${name}?overwrite=${overwrite}`, bytes);
}

function encodeJson(value: unknown): Uint8Array {
  return new TextEncoder().encode(JSON.stringify(value));
}

export async function fetchRecord(name: string): Promise<MapRecord> {
  return readRecord(await (await send("GET", `/api/maps/${name}/record`)).json());
}

export async function saveRecord(name: string, record: MapRecord): Promise<void> {
  await send("PUT", `/api/maps/${name}/record`, encodeJson(record));
}

export async function fetchPieces(): Promise<{ pieces: KeptPiece[]; problems: string[] }> {
  return (await send("GET", "/api/pieces")).json() as Promise<{ pieces: KeptPiece[]; problems: string[] }>;
}

export async function savePiece(id: string, piece: OwnPiece): Promise<void> {
  await send("PUT", `/api/pieces/${id}`, encodeJson(piece));
}

export async function removePiece(id: string): Promise<void> {
  await send("DELETE", `/api/pieces/${id}`);
}

export async function installSavedMap(name: string, target: InstallTarget): Promise<void> {
  await send("POST", `/api/maps/${name}/install/${target}`);
}

export async function uninstallMap(name: string, target: InstallTarget): Promise<void> {
  await send("DELETE", `/api/maps/${name}/install/${target}`);
}

export async function fetchInstalls(): Promise<Installs> {
  return (await send("GET", "/api/installs")).json() as Promise<Installs>;
}

export async function fetchMusic(number: number): Promise<Blob> {
  return (await send("GET", `/api/music/${number}`)).blob();
}

export async function fetchGameAsset(path: string): Promise<Uint8Array> {
  const response = await callService(`/api/assets/${path}`, { headers: HEADERS });
  if (!response.ok) {
    throw new GameMissingError(((await response.json()) as { message: string }).message);
  }
  return new Uint8Array(await response.arrayBuffer());
}
