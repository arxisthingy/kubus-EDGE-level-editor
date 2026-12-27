/**
 * Purpose: look for a way through a map without holding up the page.
 * State: none. Each worker answers for the one map it is sent, and is ended by the page.
 * Public API: RouteAnswer, sent after every step of the search.
 */
import { readLevel } from "../src/level/levelReader.ts";
import { RoutePlanner } from "../src/simulation/routePlanner.ts";
import type { Keys } from "../src/simulation/routeSearch.ts";

const STEP_MILLISECONDS = 250;

export type RouteAnswer = {
  triedCount: number;
  exitRoute: Keys | null;
  fullRoute: Keys | null;
  mostPrisms: number;
  isDone: boolean;
  hasTriedAll: boolean;
};

self.addEventListener("message", ({ data }: MessageEvent<Uint8Array>) => {
  const planner = new RoutePlanner(readLevel(data));
  while (!planner.isDone) {
    planner.advance(STEP_MILLISECONDS);
    const { triedCount, exitRoute, fullRoute, mostPrisms, isDone, hasTriedAll } = planner;
    self.postMessage({ triedCount, exitRoute, fullRoute, mostPrisms, isDone, hasTriedAll } satisfies RouteAnswer);
  }
});
