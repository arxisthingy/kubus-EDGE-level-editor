/**
 * Purpose: show where moving parts can carry the cube on its edge, and how much edge time that earns.
 * State: owns the search under way and the rides it found. Both end when the map changes.
 * Public API: EdgePanel.
 */
import type { EditorSession } from "../src/editor/editorSession.ts";
import { EDGE_TICKS_PER_SECOND } from "../src/editor/gameTiming.ts";
import type { Vector } from "../src/level/levelTypes.ts";
import { getTotalRideTicks } from "../src/simulation/edgeRides.ts";
import type { EdgeRide } from "../src/simulation/edgeRides.ts";
import { getElement } from "./dom.ts";
import type { EdgeAnswer } from "./edgeWorker.ts";
import type { FloorMark } from "./scene/floorMarks.ts";
import type { MapView } from "./scene/mapView.ts";

const RIDE_COLOR = "#4cc9f0";
const MOST_LISTED = 8;
/** More would cover the map with numbers. */
const MOST_MARKED = 60;

function formatEdgeTime(ticks: number): string {
  return `${(ticks / EDGE_TICKS_PER_SECOND).toFixed(1)}\u00a0s`;
}

function createRideMark({ cell, landing, edgeTicks }: EdgeRide): FloorMark {
  return { cell, color: RIDE_COLOR, text: formatEdgeTime(edgeTicks), end: landing };
}

function describeAnswer({ rides, isComplete }: EdgeAnswer): string {
  let end = "";
  if (!isComplete) {
    end = " The level is too large to look everywhere, so there can be more.";
  }
  if (rides.length === 0) {
    return `No moving part was found that can carry the cube on its edge.${end}`;
  }
  const total = formatEdgeTime(getTotalRideTicks(rides));
  let rideText = `${rides.length} rides were found. Taken once each they earn ${total} of edge time, if one route can reach them all.`;
  if (rides.length === 1) {
    rideText = `1 ride was found. It earns ${total} of edge time.`;
  }
  if (rides.length > MOST_MARKED) {
    rideText += ` The ${MOST_MARKED} longest are marked.`;
  }
  return `${rideText}${end}`;
}

export class EdgePanel {
  private readonly session: EditorSession;
  private readonly view: MapView;
  private readonly startButton = getElement("edge-start", HTMLButtonElement);
  private readonly text = getElement("edge-answer", HTMLParagraphElement);
  private readonly list = getElement("edge-rides", HTMLDivElement);
  private readonly hideButton = getElement("edge-hide", HTMLButtonElement);
  private worker: Worker | null = null;
  private answer: EdgeAnswer | null = null;
  private checkedBytes: Uint8Array | null = null;

  constructor(session: EditorSession, view: MapView) {
    this.session = session;
    this.view = view;
    this.startButton.addEventListener("click", () => this.toggle());
    this.hideButton.addEventListener("click", () => this.clear());
    session.onChange(() => {
      if (session.bytes !== this.checkedBytes) {
        this.clear();
      }
    });
  }

  private toggle(): void {
    if (this.worker) {
      this.clear();
      return;
    }
    this.clear();
    this.checkedBytes = this.session.bytes;
    const worker = new Worker(new URL("./edgeWorker.ts", import.meta.url), { type: "module" });
    worker.addEventListener("message", ({ data }: MessageEvent<EdgeAnswer>) => {
      this.endSearch();
      this.answer = data;
      this.update();
    });
    worker.addEventListener("error", (event) => {
      console.error(event);
      this.clear();
      this.text.textContent = `The search stopped: ${event.message}`;
    });
    worker.postMessage(this.session.bytes);
    this.worker = worker;
    this.update();
  }

  private endSearch(): void {
    this.worker?.terminate();
    this.worker = null;
  }

  private clear(): void {
    this.endSearch();
    this.answer = null;
    this.update();
  }

  private createRideButton({ cell, edgeTicks }: EdgeRide): HTMLButtonElement {
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = `${formatEdgeTime(edgeTicks)} from ${describeCell(cell)}`;
    button.addEventListener("click", () => this.view.lookAtCell(cell));
    return button;
  }

  private update(): void {
    this.startButton.textContent = "Find edge time";
    this.text.textContent = "";
    if (this.worker) {
      this.startButton.textContent = "Stop looking";
      this.text.textContent = "Trying to ride every moving part.";
    }
    if (this.answer) {
      this.text.textContent = describeAnswer(this.answer);
    }
    const rides = (this.answer?.rides ?? []).toSorted((first, second) => second.edgeTicks - first.edgeTicks);
    this.list.replaceChildren(...rides.slice(0, MOST_LISTED).map((ride) => this.createRideButton(ride)));
    this.hideButton.hidden = rides.length === 0;
    this.view.showRides(rides.slice(0, MOST_MARKED).map(createRideMark));
  }
}

function describeCell({ x, y, z }: Vector): string {
  return `X ${x}, Y ${y}, height ${z}`;
}
