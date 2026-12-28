/**
 * Purpose: let the editor page save, import and install maps on this computer, and read the game's art.
 * State: none here. Maps are kept by MapLibrary, runs and the user's own pieces by JsonFolder.
 * Public API: createEditorApi, EditorApi, EditorApiOptions, API_HEADER.
 */
import { checkMap } from "../editor/mapCheck.ts";
import { importMaps } from "../edgetool/mapImport.ts";
import type { OwnPiece } from "../editor/ownPiece.ts";
import type { JsonFolder } from "../files/jsonFolder.ts";
import { encodeBytes } from "../share/sharedMap.ts";
import { EMPTY_RECORD } from "../simulation/runRecord.ts";
import type { MapRecord } from "../simulation/runRecord.ts";
import type { PackedFile } from "../edgetool/packageReader.ts";
import { isGameCopy } from "../game/gameCopy.ts";
import { readInstalledMaps } from "../game/installRecord.ts";
import { loadBonusLevels } from "../game/gameLevels.ts";
import { installMap, uninstallMap } from "../game/mapInstaller.ts";
import type { InstallOptions } from "../game/mapInstaller.ts";
import { listOfficialMaps, loadOfficialMap } from "../game/officialMaps.ts";
import { readLevel } from "../level/levelReader.ts";
import { writeLevel } from "../level/levelWriter.ts";
import { listNames, readBytes } from "../system/computer.ts";
import { joinPath } from "../system/paths.ts";
import { decodeText } from "../system/text.ts";
import type { MapLibrary } from "./mapLibrary.ts";
import { createCopyFinder } from "./ownCopy.ts";

/** Other websites cannot send this header, so they cannot reach the API through the user's browser. */
export const API_HEADER = "x-edge-mod-tool";

const ASSET_EXTENSIONS: Record<string, string> = { textures: ".etx", models: ".eso" };
const MAX_MAP_BYTES = 4 * 1024 * 1024;
const MAP_ROUTE = /^\/api\/maps\/([^/]+)$/;
const RECORD_ROUTE = /^\/api\/maps\/([^/]+)\/record$/;
const PIECE_ROUTE = /^\/api\/pieces\/([^/]+)$/;
const OFFICIAL_ROUTE = /^\/api\/official\/([^/]+)$/;
const ASSET_ROUTE = /^\/api\/assets\/(font|textures|models)(?:\/([0-9A-F]{16}))?$/;
const MUSIC_ROUTE = /^\/api\/music\/(\d{1,2})$/;
const INSTALL_ROUTE = /^\/api\/maps\/([^/]+)\/install\/(copy|steam)$/;

export type EditorApiOptions = {
  library: MapLibrary;
  records: JsonFolder<MapRecord>;
  pieces: JsonFolder<OwnPiece>;
  copyFolder: string | null;
  steamFolder: string;
  isGameRunning?: InstallOptions["isGameRunning"];
};

class RequestError extends Error {
  readonly status: number;

  constructor(status: number, message: string, options?: ErrorOptions) {
    super(message, options);
    this.status = status;
  }
}

async function readBody(request: Request): Promise<Uint8Array> {
  const bytes = new Uint8Array(await request.arrayBuffer());
  if (bytes.length > MAX_MAP_BYTES) {
    throw new RequestError(413, "The files are too large");
  }
  return bytes;
}

function createJson(status: number, value: unknown): Response {
  return Response.json(value, { status, headers: { "cache-control": "no-store" } });
}

function createBytes(bytes: Uint8Array): Response {
  return new Response(new Uint8Array(bytes), { headers: { "content-type": "application/octet-stream", "cache-control": "no-store" } });
}

function getAssetPath(kind: string, hash: string | undefined): string {
  if (kind === "font") {
    return "font.bin";
  }
  if (!hash) {
    throw new RequestError(404, "Not found");
  }
  return `${kind}/${hash}${ASSET_EXTENSIONS[kind]}`;
}

/** Read from the installed game, never copied. */
async function sendGameAsset(gameFolder: string, path: string): Promise<Response> {
  let bytes: Uint8Array;
  try {
    bytes = await readBytes(joinPath(gameFolder, path));
  } catch (cause) {
    throw new RequestError(404, `Cannot read ${path} from the game in ${gameFolder}.`, { cause });
  }
  return createBytes(bytes);
}

/** File names start with the level's music number, such as 07_Dark.ogg. */
async function sendMusic(gameFolder: string, number: string): Promise<Response> {
  const files = await listNames(joinPath(gameFolder, "music"));
  const file = files.find((name) => name.startsWith(`${number.padStart(2, "0")}_`) && name.endsWith(".ogg"));
  if (!file) {
    throw new RequestError(404, "The game does not have this music.");
  }
  return sendGameAsset(gameFolder, joinPath("music", file));
}

async function getInstallTarget(options: EditorApiOptions, target: string): Promise<{ folder: string; installOptions: InstallOptions }> {
  const isSteam = target === "steam";
  const folder = isSteam ? options.steamFolder : options.copyFolder;
  if (!folder || (!isSteam && !(await isGameCopy(folder)))) {
    throw new RequestError(404, "There is no test copy of the game on this computer.");
  }
  const installOptions: InstallOptions = { allowOriginalGame: isSteam };
  if (options.isGameRunning) {
    installOptions.isGameRunning = options.isGameRunning;
  }
  return { folder, installOptions };
}

async function listInstalledNames(gameFolder: string): Promise<string[]> {
  return (await readInstalledMaps(gameFolder)).map(({ name }) => name);
}

/** copy is null when there is no test copy. */
async function sendInstalls({ steamFolder, copyFolder }: EditorApiOptions): Promise<Response> {
  const steam = await listInstalledNames(steamFolder);
  let copy: string[] | null = null;
  if (copyFolder && (await isGameCopy(copyFolder))) {
    copy = await listInstalledNames(copyFolder);
  }
  return createJson(200, { steam, copy });
}

async function installSavedMap(options: EditorApiOptions, name: string, target: string): Promise<void> {
  const level = await options.library.load(name);
  const blockingProblem = checkMap(level).find((problem) => problem.isBlocking);
  if (blockingProblem) {
    throw new RequestError(409, blockingProblem.message);
  }
  const { folder, installOptions } = await getInstallTarget(options, target);
  await installMap(folder, { name, level, section: "bonus" }, installOptions);
}

async function handleInstallRequest(options: EditorApiOptions, request: Request, name: string, target: string): Promise<Response> {
  if (request.method === "POST") {
    await installSavedMap(options, name, target);
  } else if (request.method === "DELETE") {
    const { folder, installOptions } = await getInstallTarget(options, target);
    await uninstallMap(folder, name, installOptions);
  } else {
    throw new RequestError(405, "Unsupported method");
  }
  return createJson(200, {});
}

async function handleMapRequest(options: EditorApiOptions, request: Request, url: URL, name: string): Promise<Response> {
  if (request.method === "GET") {
    return createBytes(writeLevel(await options.library.load(name)));
  }
  if (request.method === "PUT") {
    const overwrite = url.searchParams.get("overwrite") === "true";
    await options.library.save(name, readLevel(await readBody(request)), { overwrite });
    return createJson(200, {});
  }
  throw new RequestError(405, "Unsupported method");
}

async function readUploadedFiles(request: Request): Promise<PackedFile[]> {
  const form = await request.formData();
  const files = form.getAll("file").filter((value) => value instanceof File);
  return Promise.all(files.map(async (file) => ({ path: file.name, bytes: new Uint8Array(await file.arrayBuffer()) })));
}

async function sendImportedMaps({ library, steamFolder }: EditorApiOptions, request: Request): Promise<Response> {
  const { maps, problems } = await importMaps(await readUploadedFiles(request));
  const findCopy = createCopyFinder(await library.loadAll(), await loadBonusLevels(steamFolder));
  const found = maps.map(({ fileName, level, notes, picture, bestKeys }) => ({
    title: level.title || fileName,
    ownCopy: findCopy(level, level.title || fileName),
    notes,
    content: encodeBytes(writeLevel(level)),
    picture: picture && encodeBytes(picture),
    bestKeys,
  }));
  return createJson(200, { maps: found, problems });
}

async function readJson(request: Request): Promise<unknown> {
  return JSON.parse(decodeText(await readBody(request)));
}

async function handleRecordRequest({ records }: EditorApiOptions, request: Request, name: string): Promise<Response> {
  if (request.method === "GET") {
    return createJson(200, (await records.load(name)) ?? EMPTY_RECORD);
  }
  if (request.method === "PUT") {
    await records.save(name, await readJson(request));
    return createJson(200, {});
  }
  throw new RequestError(405, "Unsupported method");
}

/** One damaged piece should not hide the others. */
async function sendPieces({ pieces }: EditorApiOptions): Promise<Response> {
  const found: (OwnPiece & { id: string })[] = [];
  const problems: string[] = [];
  for (const id of await pieces.listNames()) {
    try {
      const piece = await pieces.load(id);
      if (piece) {
        found.push({ id, ...piece });
      }
    } catch (error) {
      problems.push(`${id}: ${(error as Error).message}`);
    }
  }
  return createJson(200, { pieces: found, problems });
}

async function handlePieceRequest({ pieces }: EditorApiOptions, request: Request, id: string): Promise<Response> {
  if (request.method === "PUT") {
    await pieces.save(id, await readJson(request));
  } else if (request.method === "DELETE") {
    await pieces.remove(id);
  } else {
    throw new RequestError(405, "Unsupported method");
  }
  return createJson(200, {});
}

async function handleRequest(options: EditorApiOptions, request: Request): Promise<Response> {
  if (request.headers.get(API_HEADER) !== "1") {
    throw new RequestError(403, "Only the editor page can use this service");
  }
  const url = new URL(request.url);
  if (url.pathname === "/api/maps" && request.method === "GET") {
    const [maps, freeLevelId] = await Promise.all([options.library.list(), options.library.findFreeLevelId()]);
    return createJson(200, { maps, freeLevelId });
  }
  if (url.pathname === "/api/import" && request.method === "POST") {
    return sendImportedMaps(options, request);
  }
  if (url.pathname === "/api/official" && request.method === "GET") {
    return createJson(200, { maps: await listOfficialMaps(options.steamFolder) });
  }
  const officialMatch = OFFICIAL_ROUTE.exec(url.pathname);
  if (officialMatch && request.method === "GET") {
    return createBytes(writeLevel(await loadOfficialMap(options.steamFolder, officialMatch[1]!)));
  }
  const assetMatch = ASSET_ROUTE.exec(url.pathname);
  if (assetMatch && request.method === "GET") {
    return sendGameAsset(options.steamFolder, getAssetPath(assetMatch[1]!, assetMatch[2]));
  }
  const musicMatch = MUSIC_ROUTE.exec(url.pathname);
  if (musicMatch && request.method === "GET") {
    return sendMusic(options.steamFolder, musicMatch[1]!);
  }
  const recordMatch = RECORD_ROUTE.exec(url.pathname);
  if (recordMatch) {
    return handleRecordRequest(options, request, recordMatch[1]!);
  }
  if (url.pathname === "/api/pieces" && request.method === "GET") {
    return sendPieces(options);
  }
  const pieceMatch = PIECE_ROUTE.exec(url.pathname);
  if (pieceMatch) {
    return handlePieceRequest(options, request, pieceMatch[1]!);
  }
  const mapMatch = MAP_ROUTE.exec(url.pathname);
  if (mapMatch) {
    return handleMapRequest(options, request, url, mapMatch[1]!);
  }
  const installMatch = INSTALL_ROUTE.exec(url.pathname);
  if (installMatch) {
    return handleInstallRequest(options, request, installMatch[1]!, installMatch[2]!);
  }
  if (url.pathname === "/api/installs" && request.method === "GET") {
    return sendInstalls(options);
  }
  throw new RequestError(404, "Not found");
}

export type EditorApi = (request: Request) => Promise<Response>;

export function createEditorApi(options: EditorApiOptions): EditorApi {
  return async (request) => {
    try {
      return await handleRequest(options, request);
    } catch (error) {
      const { message } = error as Error;
      console.error(`${request.method} ${request.url}: ${message}`);
      return createJson(error instanceof RequestError ? error.status : 400, { message });
    }
  };
}
