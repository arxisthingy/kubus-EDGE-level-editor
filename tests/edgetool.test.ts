import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { crc32, deflateSync } from "node:zlib";
import { importMaps } from "../src/edgetool/mapImport.ts";
import { readRedImage } from "../src/edgetool/pngReader.ts";
import { readXml } from "../src/edgetool/xmlReader.ts";
import { ADVANCED_CAMERA_ZOOM, ButtonMode, ButtonVisibility, DARK_CUBE_SYNC } from "../src/level/levelTypes.ts";
import type { Level } from "../src/level/levelTypes.ts";
import { writeLevel } from "../src/level/levelWriter.ts";
import { getTarProgram } from "../src/system/computer.ts";
import { createFirstMap } from "./firstMap.ts";

const isTarMissing = spawnSync(getTarProgram(), ["--version"]).error !== undefined;

function createChunk(type: string, data: Buffer): Buffer {
  const body = Buffer.concat([Buffer.from(type, "latin1"), data]);
  const size = Buffer.alloc(4);
  size.writeUInt32BE(data.length);
  const checksum = Buffer.alloc(4);
  checksum.writeUInt32BE(crc32(body));
  return Buffer.concat([size, body, checksum]);
}

/** Uses the PNG filter based on the pixel to the left. */
function createPng(rows: number[][]): Uint8Array {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(rows[0]!.length, 0);
  header.writeUInt32BE(rows.length, 4);
  header.set([8, 2, 0, 0, 0], 8);
  const data = rows.flatMap((row) => [1, ...row.flatMap((red, x) => [(red - (row[x - 1] ?? 0)) & 0xff, 0, 0])]);
  return Buffer.concat([
    Buffer.from("89504e470d0a1a0a", "hex"),
    createChunk("IHDR", header),
    createChunk("IDAT", deflateSync(Buffer.from(data))),
    createChunk("IEND", Buffer.alloc(0)),
  ]);
}

const FLOOR = createPng(Array.from({ length: 5 }, () => [255, 255, 255, 255, 0b1110_0000, 0]));
const SIZE_ATTRIBUTES = 'Size="6x5x1" SpawnPoint="1,2,8" ExitPoint="4,2,1"';

async function importXml(content: string, attributes = ""): Promise<{ level: Level; notes: string[] }> {
  const xml = `\uFEFF<?xml version="1.0"?>\n<Level ID="7" Name="a &amp; b" ${SIZE_ATTRIBUTES} ${attributes}>${content}</Level>`;
  const { maps, problems } = await importMaps([
    { path: "level7.xml", bytes: new TextEncoder().encode(xml) },
    { path: "level7.0.png", bytes: FLOOR },
  ]);
  assert.deepEqual(problems, []);
  return maps[0]!;
}

test("XML is read with entities, comments and nesting, and refused when incomplete", () => {
  const element = readXml("<A One='&lt;&#65;&#x42;'><!-- <B/> --><C/></A>");
  assert.equal(element.attributes.get("one"), "<AB");
  assert.deepEqual(element.children.map((child) => child.name), ["C"]);
  assert.throws(() => readXml("<A><B></A>"));
  assert.throws(() => readXml("<A>"));
});

test("a damaged image is refused", () => {
  assert.deepEqual([...readRedImage(createPng([[255, 7], [0, 128]])).red], [255, 7, 0, 128]);
  assert.throws(() => readRedImage(new Uint8Array(20)));
  assert.throws(() => readRedImage(FLOOR.slice(0, 60)));
});

test("a decompiled level becomes a map with its blocks and settings", async () => {
  const { level } = await importXml("", 'Zoom="3" Music="4" TimeThresholds="1, 2, 3, 4, 9"');
  assert.equal(level.title, "a & b");
  assert.deepEqual(level.timeThresholds, [1, 2, 3, 4, 9]);
  assert.deepEqual([level.zoom, level.music, level.camera], [3, 4, null]);
  assert.equal(level.collisionLayers[0]!.get(3, 4), true);
  assert.equal(level.collisionLayers[0]!.get(4, 4), false);
  // Weaker red stands for a platform.
  assert.equal(level.movingPlatforms.length, 5);
  assert.deepEqual(level.movingPlatforms[0]!.waypoints[0]!.position, { x: 4, y: 0, z: 1 });
});

test("parts of a decompiled level keep their links by name", async () => {
  const { level, notes } = await importXml(`
    <Button ID="b" Position="1,1,1" AffectMovingPlatforms="lift (1), gone" AffectBumpers="kick" />
    <ButtonSequence SequenceInOrder="True" AffectMovingPlatforms="lift"><Button Position="0,0,1"/><Button MovingPlatformID="lift"/></ButtonSequence>
    <MovingPlatform ID="lift" AutoStart="False" LoopStartIndex="0"><Waypoint Position="2,2,1"/><Waypoint Position="2,4,1" TravelTime="20"/></MovingPlatform>
    <MovingPlatform RelatedTo="lift" Offset="1,0,0" />
    <Bumper ID="kick" Position="3,3,1"><West StartDelay="5" PulseRate="9"/></Bumper>
    <DarkCube PositionTrigger="1,1,1" MovingBlockSync="lift" Radius="1,0" PositionCube="2,1,1"><EastDown TimeOffset="6"/><EastUp TimeOffset="16"/></DarkCube>
    <Fan Position="1,1,1"/>`);
  assert.deepEqual(level.buttons[0]!.eventIndices.map((index) => level.blockEvents[index]), [
    { type: 0, targetIndex: 0, payload: 1 },
    { type: 1, targetIndex: 0, payload: 0 },
  ]);
  assert.deepEqual([level.buttons[1]!.siblingCount, level.buttons[2]!.parentIndex, level.buttons[2]!.sequenceInOrder], [1, 1, true]);
  assert.deepEqual(level.buttons[2]!.placement, { kind: "onPlatform", platformIndex: 0 });
  assert.equal(level.buttons[0]!.mode, ButtonMode.StayDown);
  assert.equal(level.buttons[0]!.visibility, ButtonVisibility.Solid);
  assert.deepEqual(level.movingPlatforms[1]!.waypoints.map(({ position }) => position.x), [3, 3]);
  assert.deepEqual(level.bumpers[0]!.west, { startDelay: 5, pulseRate: 9 });
  assert.equal(level.otherCubes[0]!.movingPlatformSync, DARK_CUBE_SYNC);
  assert.deepEqual(level.otherCubes[0]!.darkCube, { radiusX: 1, radiusY: 0, movingPlatformSync: 0 });
  assert.equal(notes.length, 2);
});

test("the attribute names of EdgeTool's first versions are understood", async () => {
  const { level } = await importXml(`
    <MovingPlatform ID="old" AutoStart="Null" Looped="False"><Waypoint Position="2,2,1"/></MovingPlatform>
    <Button MovingBlockID="old" />
    <Bumper AutoStart="False" Position="3,3,1" />
    <Checkpoint Position="1,1,1" RespawnOffsetZ="4" />
    <AdvancedCameraTrigger Position="1,1,1" Duration="20" FieldOfView="24" />
    <AdvancedCameraTrigger Position="1,2,1" Reset="True" />`);
  assert.deepEqual([level.movingPlatforms[0]!.autoStart, level.movingPlatforms[0]!.loopStartIndex], [2, 0]);
  assert.equal(level.buttons[0]!.placement.kind, "onPlatform");
  assert.equal(level.bumpers[0]!.enabled, false);
  assert.equal(level.checkpoints[0]!.respawnZ, 4);
  const [lens, normal] = level.cameraTriggers;
  assert.equal(lens!.zoom, ADVANCED_CAMERA_ZOOM);
  assert.deepEqual([lens!.advanced!.value, lens!.advanced!.valueIsAngle, normal!.advanced!.reset], [24, true, true]);
});

test("maps are found in 7z and zip packages, and other files are only counted", { skip: isTarMissing }, async (context) => {
  const folder = await mkdtemp(join(tmpdir(), "edgetool-test-"));
  context.after(() => rm(folder, { recursive: true }));
  await mkdir(join(folder, "levels"));
  await mkdir(join(folder, "textures"));
  const map = createFirstMap();
  await writeFile(join(folder, "levels", "level500.bin"), writeLevel(map));
  await writeFile(join(folder, "levels", "broken.bin"), "nothing");
  await writeFile(join(folder, "textures", "a.etx"), "looks");
  await writeFile(join(folder, "font.bin"), "letters");
  await writeFile(join(folder, "mod.xml"), '<Mod ID="x" />');
  for (const format of ["7zip", "zip"]) {
    const path = join(folder, `pack.${format}`);
    execFileSync(getTarProgram(), [`--format=${format}`, "-cf", path, "-C", folder, "levels", "textures", "font.bin", "mod.xml"]);
    const { maps, problems } = await importMaps([{ path: "pack.edgemod", bytes: await readFile(path) }]);
    assert.deepEqual(maps.map(({ level }) => level), [map]);
    assert.equal(problems.length, 2);
    assert.match(problems[0]!, /^broken\.bin: /);
  }
});

test("files without maps are explained", async () => {
  const describe = async (path: string, bytes: Uint8Array) => (await importMaps([{ path, bytes }])).problems;
  assert.match((await describe("a.edgemod", new Uint8Array(40)))[0]!, isTarMissing ? /needs bsdtar/ : /could not be unpacked/);
  assert.match((await describe("a.0.png", FLOOR))[0]!, /no maps/);
  const xml = new TextEncoder().encode(`<Level ID="1" ${SIZE_ATTRIBUTES} />`);
  assert.match((await describe("a.xml", xml))[0]!, /block images are missing/);
});
