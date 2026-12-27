/**
 * Purpose: show when each part of the map moves, and go to any moment of it.
 * State: owns the rows that are drawn and how much time they cover.
 * Public API: TimelinePanel.
 */
import type { EditorSession } from "../src/editor/editorSession.ts";
import type { ElementRef } from "../src/editor/elements.ts";
import { TICKS_PER_SECOND } from "../src/editor/gameTiming.ts";
import { listTimeline } from "../src/simulation/timeline.ts";
import type { TimelineRow } from "../src/simulation/timeline.ts";
import { getElement } from "./dom.ts";
import type { SimulationPlayer } from "./simulationPlayer.ts";

const SHORTEST_TICKS = 30 * TICKS_PER_SECOND;
const LONGEST_TICKS = 300 * TICKS_PER_SECOND;
const EXTRA_TICKS = 10 * TICKS_PER_SECOND;
/** Drawing a path changes the map many times in a row. */
const SETTLE_MILLISECONDS = 250;
const TRACK_PIXELS = 1200;
const TRACK_HEIGHT = 1;
const MOVING_COLOR = "#ffb347";

function describeQuietRow({ part, hasButton }: TimelineRow): string {
  if (part.kind === "shadow") {
    return "Starts when the cube comes by";
  }
  if (hasButton) {
    return "Waits for its button";
  }
  if (part.kind === "platform") {
    return "No button starts it";
  }
  return "Does not move";
}

function createTrack(row: TimelineRow, length: number): HTMLElement {
  if (row.spans.length === 0) {
    const note = document.createElement("span");
    note.textContent = describeQuietRow(row);
    return note;
  }
  const canvas = document.createElement("canvas");
  canvas.width = TRACK_PIXELS;
  canvas.height = TRACK_HEIGHT;
  canvas.setAttribute("role", "img");
  canvas.setAttribute("aria-label", `Moves ${row.spans.length} times`);
  const context = canvas.getContext("2d")!;
  context.fillStyle = MOVING_COLOR;
  for (const { from, to } of row.spans) {
    context.fillRect((from / length) * TRACK_PIXELS, 0, ((to - from) / length) * TRACK_PIXELS, TRACK_HEIGHT);
  }
  return canvas;
}

export class TimelinePanel {
  private readonly session: EditorSession;
  private readonly player: SimulationPlayer;
  private readonly showPart: (part: ElementRef) => void;
  private readonly toggleButton = getElement("timeline-toggle", HTMLButtonElement);
  private readonly panel = getElement("timeline", HTMLElement);
  private readonly slider = getElement("timeline-slider", HTMLInputElement);
  private readonly time = getElement("timeline-time", HTMLOutputElement);
  private readonly rows = getElement("timeline-rows", HTMLDivElement);
  private length = SHORTEST_TICKS;
  private refreshTimer = 0;

  constructor(session: EditorSession, player: SimulationPlayer, showPart: (part: ElementRef) => void) {
    this.session = session;
    this.player = player;
    this.showPart = showPart;
    this.toggleButton.addEventListener("click", () => this.toggle());
    this.slider.addEventListener("input", () => player.seek(this.slider.valueAsNumber));
    // Gives the arrow keys back to the cube.
    this.slider.addEventListener("pointerup", () => this.slider.blur());
    player.onTick((ticks) => this.showTime(ticks));
    player.onChange(() => this.requestRefresh());
    session.onChange(() => this.requestRefresh());
  }

  private toggle(): void {
    this.panel.hidden = !this.panel.hidden;
    this.toggleButton.setAttribute("aria-pressed", String(!this.panel.hidden));
    this.refresh();
  }

  private requestRefresh(): void {
    window.clearTimeout(this.refreshTimer);
    this.refreshTimer = window.setTimeout(() => this.refresh(), SETTLE_MILLISECONDS);
  }

  private refresh(): void {
    if (this.panel.hidden) {
      return;
    }
    this.length = Math.min(LONGEST_TICKS, Math.max(SHORTEST_TICKS, this.player.recordedTicks + EXTRA_TICKS));
    this.slider.max = String(this.length);
    const rows = listTimeline(this.session.level, this.player.createForecast(), this.length);
    // Parts that wait for a button go last.
    const ordered = [...rows.filter(({ spans }) => spans.length > 0), ...rows.filter(({ spans }) => spans.length === 0)];
    this.rows.replaceChildren(...ordered.flatMap((row) => this.createRow(row)));
    if (rows.length === 0) {
      const note = document.createElement("p");
      note.textContent = "Nothing on this level moves.";
      this.rows.append(note);
    }
    this.showTime(this.player.ticks);
  }

  private createRow(row: TimelineRow): HTMLElement[] {
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = row.name;
    button.addEventListener("click", () => this.showPart(row.part));
    return [button, createTrack(row, this.length)];
  }

  private showTime(ticks: number): void {
    if (this.panel.hidden) {
      return;
    }
    const shown = Math.min(ticks, this.length);
    this.slider.value = String(shown);
    this.time.textContent = `${(ticks / TICKS_PER_SECOND).toFixed(1)} s`;
    this.panel.style.setProperty("--share", String(shown / this.length));
  }
}
