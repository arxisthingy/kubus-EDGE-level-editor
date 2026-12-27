/**
 * Purpose: look for edge rides without holding up the page.
 * State: none. Each worker answers once, for the map it is sent.
 * Public API: EdgeAnswer.
 */
import { readLevel } from "../src/level/levelReader.ts";
import { listEdgeRides } from "../src/simulation/edgeRides.ts";

const LONGEST_SEARCH_MILLISECONDS = 20_000;

export type EdgeAnswer = ReturnType<typeof listEdgeRides>;

self.addEventListener("message", ({ data }: MessageEvent<Uint8Array>) => {
  self.postMessage(listEdgeRides(readLevel(data), LONGEST_SEARCH_MILLISECONDS) satisfies EdgeAnswer);
});
