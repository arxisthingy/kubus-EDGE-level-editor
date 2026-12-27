/**
 * Purpose: find where the cube can hold on to a moving part and be carried, which earns edge time on the way.
 * State: none.
 * Public API: listEdgeRides, getTotalRideTicks, EdgeRide.
 *
 * Each ride is tried out: the cube stands beside the part, leans on it as it leaves, and has to land safely.
 */
import { PlatformPayload } from "../editor/buttonActions.ts";
import { TICKS_PER_SECOND } from "../editor/gameTiming.ts";
import { MapSupport } from "../editor/mapSupport.ts";
import { listMembers } from "../editor/platformGroup.ts";
import { listParts } from "../editor/platformTrail.ts";
import { DIRECTION_STEPS } from "../editor/shadowMoves.ts";
import { KeyDirection } from "../level/levelTypes.ts";
import type { Level, MovingPlatform, Vector } from "../level/levelTypes.ts";
import { PlatformMotion } from "./platformMotion.ts";
import { PlayRun } from "./playRun.ts";

const DIRECTIONS = Object.values(KeyDirection);
/** The cube must lean long enough to earn edge time before the part leaves. */
const LEAN_TICKS = 5;
const SETTLE_TICKS = 60;
/** The cube has to land first. */
const EARLIEST_LEAVE = LEAN_TICKS + 6;
const LATEST_LEAVE = 120 * TICKS_PER_SECOND;
const LONGEST_RIDE_TICKS = 60 * TICKS_PER_SECOND;
/** Letting go at the very end can be too late. */
const RELEASE_STEP_TICKS = 5;
const KEPT_RELEASES = 8;
const SHORTEST_RIDE_BLOCKS = 1.5;

export type EdgeRide = { platform: number; cell: Vector; direction: number; landing: Vector; edgeTicks: number };

type Leg = { stop: number; leaves: number };
type Try = { platform: number; piece: number; leg: Leg; cell: Vector; direction: number };

/** Includes later rounds of repeating platforms. */
function listLegs(platform: MovingPlatform): Leg[] {
  const legs = new Map<number, Leg>();
  const motion = new PlatformMotion(platform);
  motion.start(PlatformPayload.WholePath);
  let leftStop: number | null = null;
  for (let time = 0; time <= LATEST_LEAVE && motion.isMoving && legs.size < platform.waypoints.length; time++) {
    const stop = motion.reachedStop;
    motion.tick();
    const { x, y, z } = motion.lastMove;
    if (stop === leftStop || (x === 0 && y === 0 && z === 0)) {
      continue;
    }
    leftStop = stop;
    if (time >= EARLIEST_LEAVE && !legs.has(stop)) {
      legs.set(stop, { stop, leaves: time });
    }
  }
  return [...legs.values()];
}

/** One round at most, or a looping ride would never end. */
function getLongestRide({ waypoints }: MovingPlatform): number {
  const round = waypoints.reduce((total, { pauseTime, travelTime }) => total + pauseTime + travelTime, 0);
  return Math.min(round, LONGEST_RIDE_TICKS);
}

function listTries(level: Level): Try[] {
  const support = new MapSupport(level);
  return listParts(level, "platform").flatMap(({ index: platform }) => {
    const legs = listLegs(level.movingPlatforms[platform]!);
    return listMembers(level, platform).flatMap((piece) =>
      legs.flatMap((leg) => {
        const { x, y, z } = level.movingPlatforms[piece]!.waypoints[leg.stop]!.position;
        return DIRECTIONS.flatMap((direction) => {
          const step = DIRECTION_STEPS[direction]!;
          // The platform fills the cell below its position, and the cube stands next to it.
          const cell = { x: x - step.x, y: y - step.y, z: z - 1 };
          if (support.isBlock(cell) || !support.isSupported(cell)) {
            return [];
          }
          return [{ platform, piece, leg, cell, direction }];
        });
      }),
    );
  });
}

function land(run: PlayRun): Vector | null {
  for (let tick = 0; tick < SETTLE_TICKS && !run.player.isResting && !run.player.isLost; tick++) {
    run.tick(null);
  }
  if (run.player.isLost || !run.player.isResting) {
    return null;
  }
  const { x, y, z } = run.player.box;
  return { x: Math.round(x), y: Math.round(y), z: Math.round(z) };
}

/** Tapping keeps the cube on its edge. */
function holdOn(run: PlayRun, { piece, direction }: Try, longestRide: number): PlayRun[] {
  const releases: PlayRun[] = [];
  const { lastMove } = run.simulation.platforms[piece]!;
  let hasLeft = false;
  for (let tick = 0; tick < longestRide && run.player.roll && !run.isFinished; tick++) {
    if (tick % RELEASE_STEP_TICKS === 0) {
      releases.push(run.clone());
    }
    let key: number | null = null;
    if (tick % 2 === 1) {
      key = direction;
    }
    run.tick(key);
    const isMoving = lastMove.x !== 0 || lastMove.y !== 0 || lastMove.z !== 0;
    if (hasLeft && !isMoving) {
      releases.push(run.clone());
      break;
    }
    hasLeft ||= isMoving;
  }
  return releases.slice(-KEPT_RELEASES).reverse();
}

function tryRide(level: Level, attempt: Try): EdgeRide | null {
  const { platform, leg, cell, direction } = attempt;
  const run = new PlayRun({ ...level, spawnPoint: cell });
  if (level.movingPlatforms[platform]!.autoStart === 0) {
    run.simulation.startPart({ kind: "platform", index: platform });
  }
  for (let tick = 0; tick < leg.leaves - LEAN_TICKS; tick++) {
    run.tick(null);
  }
  const { x, y, z } = run.player.box;
  const isWaiting = !run.isFinished && run.player.isResting && Math.abs(x - cell.x) + Math.abs(y - cell.y) + Math.abs(z - cell.z) < 1;
  if (!isWaiting) {
    return null;
  }
  for (let tick = 0; tick < LEAN_TICKS; tick++) {
    run.tick(direction);
  }
  for (const released of holdOn(run, attempt, getLongestRide(level.movingPlatforms[platform]!))) {
    const landing = land(released);
    if (landing) {
      const distance = Math.abs(landing.x - cell.x) + Math.abs(landing.y - cell.y) + Math.abs(landing.z - cell.z);
      if (distance < SHORTEST_RIDE_BLOCKS) {
        return null;
      }
      return { platform, cell, direction, landing, edgeTicks: released.edgeTicks };
    }
  }
  return null;
}

/** Stops when the time is up. */
export function listEdgeRides(level: Level, milliseconds: number): { rides: EdgeRide[]; isComplete: boolean } {
  const end = performance.now() + milliseconds;
  const best = new Map<string, EdgeRide>();
  let isComplete = true;
  for (const attempt of listTries(level)) {
    if (performance.now() > end) {
      isComplete = false;
      break;
    }
    const ride = tryRide(level, attempt);
    const key = `${attempt.platform}:${attempt.leg.stop}`;
    if (ride && ride.edgeTicks > (best.get(key)?.edgeTicks ?? 0)) {
      best.set(key, ride);
    }
  }
  return { rides: [...best.values()], isComplete };
}

export function getTotalRideTicks(rides: readonly EdgeRide[]): number {
  return rides.reduce((total, ride) => total + ride.edgeTicks, 0);
}
