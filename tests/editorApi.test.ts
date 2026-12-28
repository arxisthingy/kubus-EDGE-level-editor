import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { mkdir, mkdtemp, readdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { eraseBlocks } from "../src/editor/mapEditing.ts";
import { createGameCopy } from "../src/game/gameCopy.ts";
import type { Level } from "../src/level/levelTypes.ts";
import { writeLevel } from "../src/level/levelWriter.ts";
import { readOwnPiece } from "../src/editor/ownPiece.ts";
import { READY_PIECES } from "../src/editor/readyPieces.ts";
import { JsonFolder } from "../src/files/jsonFolder.ts";
import { readRecord } from "../src/simulation/runRecord.ts";
import { API_HEADER, createEditorApi } from "../src/service/editorApi.ts";
import { createNodeHandler } from "../src/service/nodeServer.ts";
import { MapLibrary } from "../src/service/mapLibrary.ts";
import type { OwnCopy } from "../src/service/ownCopy.ts";
import { createFirstMap, FIRST_MAP_NAME } from "./firstMap.ts";

const LEVEL_LIST = "<levels><bonus></bonus></levels>";
const headers = { [API_HEADER]: "1" };
let folder = "";
let steamFolder = "";
let copyFolder = "";
let address = "";
let isRunning = false;
let server: Server;

function send(method: string, path: string, body?: Uint8Array): Promise<Response> {
  return fetch(address + path, { method, headers, ...(body && { body: Buffer.from(body) }) });
}

before(async () => {
  folder = await mkdtemp(join(tmpdir(), "edge-mod-tool-"));
  steamFolder = join(folder, "steam");
  copyFolder = join(folder, "copy");
  await mkdir(join(steamFolder, "levels"), { recursive: true });
  await mkdir(join(steamFolder, "models"));
  await mkdir(join(steamFolder, "music"));
  await writeFile(join(steamFolder, "music", "07_Dark.ogg"), "sound");
  await writeFile(join(steamFolder, "levels", "mapping.xml"), LEVEL_LIST);
  await createGameCopy(steamFolder, copyFolder);
  const library = new MapLibrary(join(folder, "maps"));
  const records = new JsonFolder(join(folder, "maps", "runs"), readRecord);
  const pieces = new JsonFolder(join(folder, "maps", "pieces"), readOwnPiece);
  const handle = createNodeHandler(createEditorApi({ library, records, pieces, copyFolder, steamFolder, isGameRunning: async () => isRunning }));
  server = createServer((request, response) => void handle(request, response, () => response.end("page")));
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  address = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

after(async () => {
  server.close();
  await rm(folder, { recursive: true });
});

test("requests from other websites are refused", async () => {
  const response = await fetch(`${address}/api/maps`);
  assert.equal(response.status, 403);
  assert.equal(await (await fetch(address)).text(), "page");
});

test("a level can be saved, listed, opened and installed", async () => {
  const bytes = writeLevel(createFirstMap());
  assert.equal((await send("PUT", `/api/maps/${FIRST_MAP_NAME}`, bytes)).status, 200);
  assert.equal((await send("PUT", `/api/maps/${FIRST_MAP_NAME}`, bytes)).status, 400);
  assert.equal((await send("PUT", `/api/maps/${FIRST_MAP_NAME}?overwrite=true`, bytes)).status, 200);
  assert.deepEqual(await readdir(join(folder, "maps")), [`${FIRST_MAP_NAME}.bin`]);

  const { maps, freeLevelId } = (await (await send("GET", "/api/maps")).json()) as { maps: unknown[]; freeLevelId: number };
  assert.deepEqual(maps, [{ name: FIRST_MAP_NAME, title: "my first level", levelId: 9001 }]);
  assert.equal(freeLevelId, 9002);
  const loaded = new Uint8Array(await (await send("GET", `/api/maps/${FIRST_MAP_NAME}`)).arrayBuffer());
  assert.deepEqual(loaded, bytes);

  assert.equal((await send("POST", `/api/maps/${FIRST_MAP_NAME}/install/copy`)).status, 200);
  assert.match(await readFile(join(copyFolder, "levels", "mapping.xml"), "latin1"), new RegExp(FIRST_MAP_NAME));
  assert.equal(await readFile(join(steamFolder, "levels", "mapping.xml"), "latin1"), LEVEL_LIST);

  isRunning = true;
  assert.equal((await send("POST", `/api/maps/${FIRST_MAP_NAME}/install/steam`)).status, 400);
  isRunning = false;
  assert.equal((await send("POST", `/api/maps/${FIRST_MAP_NAME}/install/steam`)).status, 200);
  assert.ok(existsSync(join(steamFolder, "levels", `${FIRST_MAP_NAME}.bin`)));
});

test("only the games on this computer are offered, and a level can be taken out again", async () => {
  const readInstalls = async () => (await send("GET", "/api/installs")).json();
  const copyPath = `/api/maps/${FIRST_MAP_NAME}/install/copy`;
  const steamPath = `/api/maps/${FIRST_MAP_NAME}/install/steam`;
  await rename(copyFolder, `${copyFolder}-away`);
  assert.deepEqual(await readInstalls(), { steam: [FIRST_MAP_NAME], copy: null });
  assert.equal((await send("POST", copyPath)).status, 404);
  assert.equal(existsSync(copyFolder), false);
  isRunning = true;
  assert.equal((await send("DELETE", steamPath)).status, 400);
  isRunning = false;
  assert.equal((await send("DELETE", steamPath)).status, 200);
  assert.equal((await send("DELETE", steamPath)).status, 400);
  assert.equal(await readFile(join(steamFolder, "levels", "mapping.xml"), "latin1"), LEVEL_LIST);
  assert.ok(existsSync(join(folder, "maps", `${FIRST_MAP_NAME}.bin`)));
  await rename(`${copyFolder}-away`, copyFolder);
  assert.deepEqual(await readInstalls(), { steam: [], copy: [FIRST_MAP_NAME] });
});

test("unplayable levels, shared IDs, bad names and damaged data are refused", async () => {
  const level = createFirstMap();
  assert.equal((await send("PUT", "/api/maps/custom_same_id", writeLevel(level))).status, 400);
  level.id = 9005;
  eraseBlocks(level, { from: { x: 0, y: 0, z: 0 }, to: { x: 15, y: 9, z: 0 } });
  assert.equal((await send("PUT", "/api/maps/custom_empty", writeLevel(level))).status, 200);
  assert.equal((await send("POST", "/api/maps/custom_empty/install/copy")).status, 409);
  assert.equal((await send("PUT", "/api/maps/..%2Fescape", writeLevel(level))).status, 400);
  assert.equal((await send("PUT", "/api/maps/level201", writeLevel({ ...level, id: 9006 }))).status, 400);
  assert.equal((await send("PUT", "/api/maps/custom_bad", new Uint8Array([1, 2, 3]))).status, 400);
  assert.deepEqual((await readdir(join(folder, "maps"))).sort(), ["custom_empty.bin", `${FIRST_MAP_NAME}.bin`]);
});

test("game art is read only from the asset folders", async () => {
  const picture = new Uint8Array([1, 2, 3]);
  await mkdir(join(steamFolder, "textures"));
  await writeFile(join(steamFolder, "textures", "0123456789ABCDEF.etx"), picture);
  const response = await send("GET", "/api/assets/textures/0123456789ABCDEF");
  assert.deepEqual(new Uint8Array(await response.arrayBuffer()), picture);
  assert.equal((await send("GET", "/api/assets/textures/0000000000000000")).status, 404);
  assert.equal((await send("GET", "/api/assets/textures")).status, 404);
  assert.equal((await send("GET", "/api/assets/textures/..%2F..%2Fedge.exe")).status, 404);
  assert.equal((await fetch(`${address}/api/assets/textures/0123456789ABCDEF`)).status, 403);
});

test("the game's own levels can be read but never written", async () => {
  const bytes = writeLevel(createFirstMap());
  const list = '<levels><standard><level filename="level201" /></standard><bonus><level filename="ending_bonus"/><level filename="custom_x"/></bonus></levels>';
  const originalList = await readFile(join(steamFolder, "levels", "mapping.xml"));
  await writeFile(join(steamFolder, "levels", "mapping.xml"), list);
  await writeFile(join(steamFolder, "levels", "level201.bin"), bytes);
  const { maps } = (await (await send("GET", "/api/official")).json()) as { maps: unknown[] };
  assert.deepEqual(maps, [{ name: "level201", title: "my first level", section: "standard" }]);
  assert.deepEqual(new Uint8Array(await (await send("GET", "/api/official/level201")).arrayBuffer()), bytes);
  assert.equal((await send("GET", "/api/official/custom_x")).status, 400);
  assert.equal((await send("PUT", "/api/official/level201", bytes)).status, 404);
  assert.equal((await send("PUT", "/api/maps/level201?overwrite=true", bytes)).status, 400);
  assert.deepEqual(new Uint8Array(await readFile(join(steamFolder, "levels", "level201.bin"))), bytes);
  await writeFile(join(steamFolder, "levels", "mapping.xml"), originalList);
});

test("uploaded files are read without saving anything", async () => {
  const before = await readdir(join(folder, "maps"));
  const form = new FormData();
  form.append("file", new File([Buffer.from(writeLevel(createFirstMap()))], "level500.bin"));
  const response = await fetch(`${address}/api/import`, { method: "POST", headers, body: form });
  const { maps, problems } = (await response.json()) as { maps: { title: string }[]; problems: string[] };
  assert.deepEqual([maps.map((map) => map.title), problems], [["my first level"], []]);
  assert.deepEqual(await readdir(join(folder, "maps")), before);
});

test("a level that was imported before is recognised", async () => {
  const read = async (level: Level) => {
    const form = new FormData();
    form.append("file", new File([Buffer.from(writeLevel(level))], "level500.bin"));
    const response = await fetch(`${address}/api/import`, { method: "POST", headers, body: form });
    return ((await response.json()) as { maps: { ownCopy: OwnCopy | null }[] }).maps[0]!.ownCopy;
  };
  const first = createFirstMap();
  const level = { ...first, id: 500, title: "Shared before", exitPoint: { ...first.exitPoint, y: first.exitPoint.y - 1 } };
  assert.equal(await read(level), null);
  assert.equal((await send("PUT", "/api/maps/custom_shared_before", writeLevel({ ...level, id: 9050 }))).status, 200);
  assert.deepEqual(await read(level), { title: "Shared before", isSame: true, isOwn: true, isInGame: false });
  assert.deepEqual(await read({ ...level, title: "Renamed" }), { title: "Shared before", isSame: true, isOwn: true, isInGame: false });
  const changed = { ...level, title: "shared BEFORE", exitPoint: { ...level.exitPoint, x: level.exitPoint.x - 1 } };
  assert.deepEqual(await read(changed), { title: "Shared before", isSame: false, isOwn: true, isInGame: false });

  assert.equal((await send("POST", "/api/maps/custom_shared_before/install/steam")).status, 200);
  await rm(join(folder, "maps", "custom_shared_before.bin"));
  assert.deepEqual(await read(level), { title: "Shared before", isSame: true, isOwn: false, isInGame: true });
  await writeFile(join(steamFolder, "levels", "custom_shared_before.bin"), "damaged");
  assert.equal(await read(level), null);
});

test("music is found by its number", async () => {
  const response = await send("GET", "/api/music/7");
  assert.equal(await response.text(), "sound");
  assert.equal((await send("GET", "/api/music/8")).status, 404);
  assert.equal((await send("GET", "/api/music/..%2F7")).status, 404);
});

function sendValue(method: string, path: string, value: unknown): Promise<Response> {
  return send(method, path, new TextEncoder().encode(JSON.stringify(value)));
}

test("runs are kept per level, and damaged ones are refused", async () => {
  const path = "/api/maps/custom_first_map/record";
  assert.deepEqual(await (await send("GET", path)).json(), { best: null, losses: [] });
  const record = { best: { keys: "12e3x", isShared: false }, losses: [{ cell: { x: 1, y: 2, z: 1 }, count: 2 }] };
  assert.equal((await sendValue("PUT", path, record)).status, 200);
  assert.deepEqual(await (await send("GET", path)).json(), record);
  assert.equal((await sendValue("PUT", path, { best: { keys: "12q" } })).status, 400);
  assert.deepEqual(await (await send("GET", path)).json(), record);
});

test("own pieces are kept, listed and removed", async () => {
  for (const { name, create } of READY_PIECES) {
    const id = name.toLowerCase().replaceAll(" ", "_");
    assert.equal((await sendValue("PUT", `/api/pieces/${id}`, { name, clip: create() })).status, 200, name);
  }
  assert.equal((await sendValue("PUT", "/api/pieces/broken", { name: "Broken", clip: { size: { x: 1 } } })).status, 400);
  assert.equal((await sendValue("PUT", "/api/pieces/..%2Fout", { name: "Out", clip: READY_PIECES[0]!.create() })).status, 400);
  const { pieces } = (await (await send("GET", "/api/pieces")).json()) as { pieces: { id: string; clip: unknown }[] };
  assert.equal(pieces.length, READY_PIECES.length);
  assert.deepEqual(pieces.find(({ id }) => id === "lift")!.clip, JSON.parse(JSON.stringify(READY_PIECES.find(({ name }) => name === "Lift")!.create())));
  await send("DELETE", "/api/pieces/lift");
  const left = (await (await send("GET", "/api/pieces")).json()) as { pieces: unknown[] };
  assert.equal(left.pieces.length, READY_PIECES.length - 1);
});
