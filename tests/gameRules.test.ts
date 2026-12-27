import assert from "node:assert/strict";
import { test } from "node:test";
import { getLook } from "../src/editor/cameraZones.ts";
import { EditorSession } from "../src/editor/editorSession.ts";
import { describeElement } from "../src/editor/elementFields.ts";
import { placeElement } from "../src/editor/elements.ts";
import type { ElementRef } from "../src/editor/elements.ts";
import { summarizeElement } from "../src/editor/elementSummary.ts";
import { addButtonAction } from "../src/editor/buttonActions.ts";
import { getStartLens, getStartView, getZoneView, setStartCamera } from "../src/editor/gameCamera.ts";
import { checkMap } from "../src/editor/mapCheck.ts";
import { createNewMap, placeSpawn } from "../src/editor/mapEditing.ts";
import { addStop, repeatsFirstWait, returnsToStart } from "../src/editor/platformPath.ts";
import { removePart } from "../src/editor/platformShape.ts";
import { listParts } from "../src/editor/platformTrail.ts";
import { ADVANCED_CAMERA_ZOOM, ButtonMode, KeyDirection } from "../src/level/levelTypes.ts";
import type { Level, MovingPlatform, Waypoint } from "../src/level/levelTypes.ts";
import { MapSimulation } from "../src/simulation/mapSimulation.ts";
import { PlatformMotion } from "../src/simulation/platformMotion.ts";
import { PlayRun } from "../src/simulation/playRun.ts";

const SIZE = { width: 14, length: 8, height: 4 };

function createSession(): EditorSession {
  return new EditorSession("test", createNewMap(9002, "test", SIZE), false);
}

function createPath(stops: readonly [x: number, travelTime: number, pauseTime: number][], loopStartIndex: number): MovingPlatform {
  const waypoints: Waypoint[] = stops.map(([x, travelTime, pauseTime]) => ({ position: { x, y: 0, z: 1 }, travelTime, pauseTime }));
  return { autoStart: 2, loopStartIndex, clones: -1, fullBlock: true, waypoints };
}

function listPlaces(motion: PlatformMotion, ticks: number): number[] {
  return Array.from({ length: ticks }, () => {
    motion.tick();
    return motion.position.x;
  });
}

function listDepartures(platform: MovingPlatform, ticks: number): number[] {
  const places = [platform.waypoints[0]!.position.x, ...listPlaces(new PlatformMotion(platform), ticks)];
  return places.flatMap((place, tick) => {
    if (place === 0 && places[tick + 1]! > 0) {
      return [tick];
    }
    return [];
  });
}

function setField(session: EditorSession, ref: ElementRef, label: string, value: number): void {
  const fields = describeElement(session.level, ref).groups.flatMap((group) => group.rows.flat());
  session.edit((level) => fields.find((field) => field.label === label)!.apply(level, value));
}

test("a platform that starts over from stop 1 waits there twice in every round", () => {
  for (const [wait, round] of [[21, 88], [15, 82], [9, 76], [3, 70]] as const) {
    const stops = [[0, 0, wait], [3, 18, 15], [0, 18, 15]] as const;
    const fromFirst = listDepartures(createPath(stops.map((stop) => [...stop]), 1), 300);
    assert.deepEqual(fromFirst.slice(0, 3), [wait, wait + round, wait + 2 * round]);
    const fromSecond = listDepartures(createPath(stops.map((stop) => [...stop]), 2), 300);
    assert.deepEqual(fromSecond.slice(0, 3), [wait, wait + 66, wait + 132]);
  }
});

test("a stop without a travel time is never reached, and is reported", () => {
  assert.deepEqual(listPlaces(new PlatformMotion(createPath([[0, 0, 0], [2, 2, 0], [5, 0, 0], [6, 1, 0]], 0)), 5), [1, 2, 2, 2, 2]);
  const session = createSession();
  session.edit((level) => {
    placeElement(level, "platform", { x: 4, y: 3, z: 2 });
    addStop(level.movingPlatforms[0]!, { x: 6, y: 3, z: 2 });
  });
  const isReported = () => checkMap(session.level).some(({ message }) => message.startsWith("Platform 1 never gets"));
  assert.ok(!isReported());
  session.edit((level) => (level.movingPlatforms[0]!.waypoints[1]!.travelTime = 0));
  assert.ok(isReported());
});

test("two stops in the same place count as one after a wait", () => {
  assert.deepEqual(listPlaces(new PlatformMotion(createPath([[0, 0, 2], [0, 5, 9], [2, 2, 0]], 0)), 5), [0, 0, 1, 2, 2]);
});

test("the wait at stop 1 can come back in every round", () => {
  const session = createSession();
  session.edit((level) => {
    placeElement(level, "platform", { x: 4, y: 3, z: 2 });
    addStop(level.movingPlatforms[0]!, { x: 6, y: 3, z: 2 });
  });
  const platform = { kind: "platform", index: 0 } as const;
  assert.ok(!repeatsFirstWait(session.level.movingPlatforms[0]!));
  setField(session, platform, "Width", 2);
  setField(session, platform, "Wait at stop 1", 1);
  assert.deepEqual(session.level.movingPlatforms.map(repeatsFirstWait), [true, true]);
  assert.ok(returnsToStart(session.level.movingPlatforms[0]!));
  session.edit((level) => addStop(level.movingPlatforms[0]!, { x: 6, y: 5, z: 2 }));
  assert.ok(repeatsFirstWait(session.level.movingPlatforms[0]!));
});

test("a button that undoes its press sends the platform back when the cube rolls off", () => {
  const session = createSession();
  session.edit((level) => {
    placeSpawn(level, { x: 2, y: 2, z: 1 });
    placeElement(level, "button", { x: 3, y: 2, z: 1 });
    placeElement(level, "platform", { x: 6, y: 5, z: 2 });
    addStop(level.movingPlatforms[0]!, { x: 9, y: 5, z: 2 });
    addButtonAction(level, 0, { kind: "platform", index: 0 });
    level.buttons[0]!.mode = ButtonMode.RevertOnRelease;
  });
  const run = new PlayRun(session.level);
  const hold = (direction: number | null, ticks: number) => {
    for (let tick = 0; tick < ticks; tick++) {
      run.tick(direction);
    }
  };
  const wait = () => hold(null, 60);
  const getPlace = () => run.simulation.platforms[0]!.position.x;
  const roll = (direction: number) => {
    hold(direction, 8);
    // The platform first waits at its last stop.
    hold(null, 20);
  };
  wait();
  roll(KeyDirection.East);
  wait();
  assert.equal(getPlace(), 9);
  roll(KeyDirection.East);
  assert.ok(getPlace() < 9);
  wait();
  assert.equal(getPlace(), 6);
  roll(KeyDirection.West);
  wait();
  assert.equal(getPlace(), 9);
});

test("a falling platform waits, then falls faster and faster without the cube", () => {
  const level = createNewMap(9002, "test", SIZE, "empty");
  placeElement(level, "falling", { x: 5, y: 5, z: 3 });
  level.fallingPlatforms[0]!.floatTime = 4;
  const simulation = new MapSimulation(level);
  simulation.press({ kind: "falling", index: 0 });
  const cube = { x: 5, y: 5, z: 3, size: 1 };
  const drops = Array.from({ length: 7 }, () => {
    simulation.tick();
    return Number(simulation.falling[0]!.drop.toFixed(3));
  });
  assert.deepEqual(drops, [0, 0, 0, 0, 0.1, 0.3, 0.6]);
  assert.equal(simulation.world.findGround(cube, 1), null);
});

test("one camera zone can change the zoom and the lens", () => {
  const session = createSession();
  session.edit((level) => {
    placeElement(level, "camera", { x: 4, y: 4, z: 1 });
    placeElement(level, "camera", { x: 9, y: 4, z: 1 });
  });
  const camera = { kind: "camera", index: 0 } as const;
  const single = session.bytes;
  setField(session, camera, "Zoom", 3);
  setField(session, camera, "Effect", 4);
  setField(session, camera, "Lens angle", 60);
  assert.equal(session.level.cameraTriggers.length, 3);
  assert.deepEqual(session.level.cameraTriggers.map(({ zoom }) => zoom), [3, ADVANCED_CAMERA_ZOOM, 2]);
  assert.deepEqual(listParts(session.level, "camera").map(({ index }) => index), [0, 2]);
  assert.equal(describeElement(session.level, { kind: "camera", index: 2 }).name, "Camera zone 2");
  assert.equal(summarizeElement(session.level, camera), "zoom 3, lens 60");
  const view = getZoneView(session.level, getLook(session.level, 0));
  assert.deepEqual([view.blocksInView, view.lens > 30], [21.1, true]);
  setField(session, camera, "Reach X", 4);
  setField(session, camera, "Y", 2);
  const [zoom, lens] = session.level.cameraTriggers;
  assert.deepEqual([lens!.position, lens!.radiusX], [{ x: 4, y: 2, z: 1 }, 4]);
  assert.deepEqual([zoom!.position, zoom!.radiusX], [{ x: 4, y: 2, z: 1 }, 4]);
  setField(session, camera, "Effect", 1);
  assert.deepEqual([session.level.cameraTriggers.length, session.level.cameraTriggers[0]!.advanced!.value], [2, 60]);
  session.undo();
  session.edit((level) => removePart(level, camera));
  assert.equal(session.level.cameraTriggers.length, 1);
  session.undo();
  while (session.level.cameraTriggers.length > 2) {
    session.undo();
  }
  session.undo();
  assert.deepEqual(session.bytes, single);
});

test("a level can start with a zoom and a lens together", () => {
  const level: Level = createNewMap(9002, "test", SIZE);
  setStartCamera(level, 3, 60);
  assert.deepEqual([level.zoom, level.camera], [-3, { value: 60, valueIsAngle: true }]);
  assert.equal(getStartLens(level), 60);
  assert.equal(getStartView(level).blocksInView, 21.1);
  const start = getStartView(level);
  assert.equal(getZoneView(level, { zoom: 1, advanced: null }).lens, start.lens);
  setStartCamera(level, 3, 22);
  assert.deepEqual([level.zoom, level.camera], [3, null]);
});
