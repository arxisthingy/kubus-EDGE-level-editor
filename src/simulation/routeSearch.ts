/**
 * Purpose: look for a way to finish a map by trying out what the player's cube can do.
 * State: RouteSearch owns the moments it has reached and still wants to go on from.
 * Public API: RouteSearch, SearchGoal, FoundRoute, Keys.
 *
 * It goes on from the most promising moment first. Finding nothing does not prove that there is no way.
 */
import { KeyDirection } from "../level/levelTypes.ts";
import type { Level, Vector } from "../level/levelTypes.ts";
import { PriorityQueue } from "./priorityQueue.ts";
import type { PlayRun } from "./playRun.ts";

const DIRECTIONS = Object.values(KeyDirection);
const WAIT_TICKS = 10;
const LONGEST_ROLL_TICKS = 90;
const SETTLE_TICKS = 60;
/** Long enough to keep the cube up while tapping. */
const LEAN_TICKS = 4;
const LEAN_STEP_TICKS = 10;
const LONGEST_LEAN_TICKS = 240;
/** Found by trial. Favoring new cells solved the most official maps. */
const TIME_WEIGHT = 0.05;
const DISTANCE_WEIGHT = 3;
const REPEAT_WEIGHT = 60;
const PLACES_PER_BLOCK = 4;

export type SearchGoal = "exit" | "prism";
/** One entry per tick. */
export type Keys = readonly (number | null)[];
export type FoundRoute = { run: PlayRun; keys: Keys };

/** Does not refer to its moment, so that can be freed. */
type Step = { keys: Keys; previous: Step | null };
type Moment = { run: PlayRun; step: Step | null };

function getDistance({ x, y, z }: Vector, goal: Vector): number {
  return Math.abs(x - goal.x) + Math.abs(y - goal.y) + Math.abs(z - goal.z);
}

function describePlace({ player }: PlayRun): string {
  const { x, y, z, size } = player.box;
  return [x, y, z, size].map((value) => Math.round(value * PLACES_PER_BLOCK)).join(",");
}

function collectKeys(last: Step | null): Keys {
  const parts: Keys[] = [];
  for (let step = last; step; step = step.previous) {
    parts.push(step.keys);
  }
  return parts.reverse().flat();
}

export class RouteSearch {
  triedCount = 0;
  found: FoundRoute | null = null;
  private readonly level: Level;
  private readonly goal: SearchGoal;
  private readonly startCount: number;
  private readonly queue = new PriorityQueue<Moment>();
  private readonly known = new Set<string>();
  private readonly visits = new Map<string, number>();

  constructor(level: Level, goal: SearchGoal, start: PlayRun) {
    this.level = level;
    this.goal = goal;
    this.startCount = start.prismCount;
    this.add(start.clone(), null);
  }

  get isExhausted(): boolean {
    return this.queue.size === 0;
  }

  get waitingCount(): number {
    return this.queue.size;
  }

  advance(): void {
    const moment = this.queue.take();
    if (!moment || this.found) {
      return;
    }
    this.triedCount++;
    if (!moment.run.player.isResting) {
      this.tryKeys(moment, null, SETTLE_TICKS);
      return;
    }
    this.tryWait(moment);
    for (const direction of DIRECTIONS) {
      this.tryKeys(moment, direction, LONGEST_ROLL_TICKS);
      this.tryLean(moment, direction);
    }
  }

  private add(run: PlayRun, step: Step | null): void {
    if (this.isGoal(run)) {
      this.found = { run, keys: collectKeys(step) };
      return;
    }
    // The exit ends the run, so prisms must come first.
    if (run.isFinished || run.player.isLost) {
      return;
    }
    const place = describePlace(run);
    // A cube that starts on the ground lands where it already was.
    const key = `${place}|${run.player.isResting}|${run.describeMoment()}`;
    if (this.known.has(key)) {
      return;
    }
    this.known.add(key);
    const visits = this.visits.get(place) ?? 0;
    this.visits.set(place, visits + 1);
    this.queue.add({ run, step }, this.estimate(run) + visits * REPEAT_WEIGHT);
  }

  private isGoal(run: PlayRun): boolean {
    if (this.goal === "exit") {
      return run.isFinished;
    }
    return run.prismCount > this.startCount;
  }

  private estimate(run: PlayRun): number {
    const { box } = run.player;
    if (this.goal === "exit") {
      return run.ticks * TIME_WEIGHT + getDistance(box, this.level.exitPoint) * DISTANCE_WEIGHT;
    }
    let nearest = Infinity;
    this.level.prisms.forEach(({ position }, index) => {
      if (!run.collected[index]) {
        nearest = Math.min(nearest, getDistance(box, position));
      }
    });
    return run.ticks * TIME_WEIGHT + nearest * DISTANCE_WEIGHT;
  }

  private tryWait({ run: start, step: previous }: Moment): void {
    const run = start.clone();
    const keys: null[] = [];
    while (keys.length < WAIT_TICKS && !run.isFinished) {
      run.tick(null);
      keys.push(null);
    }
    this.add(run, { keys, previous });
  }

  private tryKeys({ run: start, step: previous }: Moment, key: number | null, limit: number): void {
    const run = start.clone();
    const keys: (number | null)[] = [];
    do {
      run.tick(key);
      keys.push(key);
      // A roll is still on the ground in its first tick.
    } while ((keys.length === 1 || !run.player.isResting) && !run.player.isLost && !run.isFinished && keys.length < limit);
    this.add(run, { keys, previous });
  }

  private tryLean({ run: start, step: previous }: Moment, direction: number): void {
    if (!start.player.isBesidePart(direction)) {
      return;
    }
    const run = start.clone();
    const keys: (number | null)[] = [];
    const press = (key: number | null) => {
      run.tick(key);
      keys.push(key);
    };
    for (let tick = 0; tick < LEAN_TICKS; tick++) {
      press(direction);
    }
    while (run.player.roll && !run.isFinished && keys.length < LONGEST_LEAN_TICKS) {
      for (let tick = 0; tick < LEAN_STEP_TICKS; tick += 2) {
        press(null);
        press(direction);
      }
      this.letGo(run, { keys: [...keys], previous });
    }
  }

  private letGo(run: PlayRun, { keys, previous }: Step): void {
    const released = run.clone();
    const releasedKeys = [...keys];
    do {
      released.tick(null);
      releasedKeys.push(null);
    } while (!released.player.isResting && !released.player.isLost && !released.isFinished && releasedKeys.length < keys.length + SETTLE_TICKS);
    this.add(released, { keys: releasedKeys, previous });
  }
}
