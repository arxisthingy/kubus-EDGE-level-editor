/**
 * Purpose: let the user ask whether the map can be finished, and watch the way that was found.
 * State: owns the search under way and its latest answer. Both end when the map changes.
 * Public API: FinishCheck.
 */
import type { EditorSession } from "../src/editor/editorSession.ts";
import { TICKS_PER_SECOND } from "../src/editor/gameTiming.ts";
import type { Keys } from "../src/simulation/routeSearch.ts";
import { getElement } from "./dom.ts";
import type { RouteAnswer } from "./routeWorker.ts";

function describeTime(keys: Keys): string {
  return `${Math.round(keys.length / TICKS_PER_SECOND)} seconds`;
}

function describeAnswer({ triedCount, exitRoute, fullRoute, mostPrisms, isDone, hasTriedAll }: RouteAnswer, prismCount: number): string {
  if (!isDone && !exitRoute) {
    return `Looking for a way to the exit. ${triedCount.toLocaleString("en")} moves tried.`;
  }
  if (!exitRoute) {
    if (hasTriedAll) {
      // A few official maps end up here too, although they can be finished.
      return "No way to the exit was found, and the check has nothing left to try. Probably something is missing, though a few levels need a trick it does not know.";
    }
    return "No way to the exit was found in time. That does not mean there is none: long or tricky levels can be too much for this check.";
  }
  const exitText = `Yes, the exit can be reached in ${describeTime(exitRoute)}.`;
  if (prismCount === 0) {
    return exitText;
  }
  if (fullRoute) {
    return `${exitText} With every prism it takes ${describeTime(fullRoute)}.`;
  }
  if (!isDone) {
    return `${exitText} Looking for a way past every prism, ${mostPrisms} of ${prismCount} so far.`;
  }
  return `${exitText} One route reached ${mostPrisms} of ${prismCount} prisms. The others were not found.`;
}

export class FinishCheck {
  private readonly session: EditorSession;
  private readonly watch: (keys: Keys) => void;
  private readonly startButton = getElement("finish-start", HTMLButtonElement);
  private readonly text = getElement("finish-answer", HTMLParagraphElement);
  private readonly exitButton = getElement("finish-exit", HTMLButtonElement);
  private readonly prismsButton = getElement("finish-prisms", HTMLButtonElement);
  private worker: Worker | null = null;
  private answer: RouteAnswer | null = null;

  constructor(session: EditorSession, watch: (keys: Keys) => void) {
    this.session = session;
    this.watch = watch;
    this.startButton.addEventListener("click", () => this.toggle());
    this.exitButton.addEventListener("click", () => this.show(this.answer?.exitRoute));
    this.prismsButton.addEventListener("click", () => this.show(this.answer?.fullRoute));
    session.onChange(() => this.clear());
  }

  private show(keys: Keys | null | undefined): void {
    if (keys) {
      this.watch(keys);
    }
  }

  private toggle(): void {
    if (this.worker) {
      this.endSearch();
      this.keepFoundRoutes();
      this.update();
      return;
    }
    this.answer = null;
    const worker = new Worker(new URL("./routeWorker.ts", import.meta.url), { type: "module" });
    worker.addEventListener("message", ({ data }: MessageEvent<RouteAnswer>) => {
      this.answer = data;
      if (data.isDone) {
        this.endSearch();
      }
      this.update();
    });
    worker.addEventListener("error", (event) => {
      console.error(event);
      this.clear();
      this.text.textContent = `The check stopped: ${event.message}`;
    });
    worker.postMessage(this.session.bytes);
    this.worker = worker;
    this.update();
  }

  private keepFoundRoutes(): void {
    if (this.answer?.exitRoute) {
      this.answer = { ...this.answer, isDone: true };
    } else {
      this.answer = null;
    }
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

  private update(): void {
    this.startButton.textContent = "Can it be finished?";
    if (this.worker) {
      this.startButton.textContent = "Stop looking";
    }
    this.text.textContent = "";
    if (this.answer) {
      this.text.textContent = describeAnswer(this.answer, this.session.level.prisms.length);
    }
    this.exitButton.hidden = !this.answer?.exitRoute;
    // The way to the exit may already pass every prism.
    this.prismsButton.hidden = !this.answer?.fullRoute || this.answer.fullRoute.length === this.answer.exitRoute?.length;
  }
}
