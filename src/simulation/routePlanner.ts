/**
 * Purpose: answer whether a map can be finished, first at all and then with every prism.
 * State: owns the search under way, the time it may still take, and the routes found so far.
 * Public API: RoutePlanner.
 *
 * Prisms are looked for one after another, so a map where their order matters can stay without an answer.
 */
import type { Level } from "../level/levelTypes.ts";
import { PlayRun } from "./playRun.ts";
import { RouteSearch } from "./routeSearch.ts";
import type { Keys, SearchGoal } from "./routeSearch.ts";

const EXIT_MILLISECONDS = 20_000;
const PRISM_MILLISECONDS = 25_000;
/** Each one holds a copy of the running map. */
const MOST_WAITING = 30_000;

export class RoutePlanner {
  exitRoute: Keys | null = null;
  /** Collects every prism. */
  fullRoute: Keys | null = null;
  mostPrisms = 0;
  isDone = false;
  /** True when the first search tried everything before reaching its limits. */
  hasTriedAll = false;
  private readonly level: Level;
  private search: RouteSearch;
  private goal: SearchGoal = "exit";
  private keys: Keys = [];
  private earlierCount = 0;
  private millisecondsLeft = EXIT_MILLISECONDS;

  constructor(level: Level) {
    this.level = level;
    this.search = new RouteSearch(level, "exit", new PlayRun(level));
  }

  get triedCount(): number {
    return this.earlierCount + this.search.triedCount;
  }

  advance(milliseconds: number): void {
    const start = performance.now();
    const end = start + Math.min(milliseconds, this.millisecondsLeft);
    const { search } = this;
    while (!search.found && !search.isExhausted && search.waitingCount < MOST_WAITING && performance.now() < end) {
      search.advance();
    }
    this.millisecondsLeft -= performance.now() - start;
    if (search.found) {
      this.goOn(search.found.run, search.found.keys);
    } else if (search.isExhausted || search.waitingCount >= MOST_WAITING || this.millisecondsLeft <= 0) {
      this.hasTriedAll = search.isExhausted && this.exitRoute === null;
      this.isDone = true;
    }
  }

  private goOn(run: PlayRun, keys: Keys): void {
    if (!this.exitRoute) {
      this.exitRoute = keys;
      this.mostPrisms = run.prismCount;
      this.millisecondsLeft = PRISM_MILLISECONDS;
      if (run.prismCount === this.level.prisms.length) {
        this.fullRoute = keys;
        this.isDone = true;
        return;
      }
      this.look("prism", new PlayRun(this.level));
      return;
    }
    this.keys = [...this.keys, ...keys];
    if (this.goal === "exit") {
      this.fullRoute = this.keys;
      this.isDone = true;
      return;
    }
    this.mostPrisms = Math.max(this.mostPrisms, run.prismCount);
    if (run.prismCount === this.level.prisms.length) {
      this.look("exit", run);
    } else {
      this.look("prism", run);
    }
  }

  private look(goal: SearchGoal, start: PlayRun): void {
    this.earlierCount += this.search.triedCount;
    this.goal = goal;
    this.search = new RouteSearch(this.level, goal, start);
  }
}
