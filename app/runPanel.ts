/**
 * Purpose: race the best run as a see-through cube, set the rank times from it, and show where the cube is lost most.
 * State: whether to race, and whether the losses are shown. The runs themselves are kept by RunRecords.
 * Public API: RunPanel, describeRun.
 */
import type { EditorSession } from "../src/editor/editorSession.ts";
import { TICKS_PER_SECOND } from "../src/editor/gameTiming.ts";
import { getFinalSeconds, packKeys, suggestRankTimes, unpackKeys } from "../src/simulation/runRecord.ts";
import type { Loss, RepeatedRun } from "../src/simulation/runRecord.ts";
import { getElement } from "./dom.ts";
import type { RunRecords } from "./runRecords.ts";
import type { FloorMark } from "./scene/floorMarks.ts";
import type { MapView } from "./scene/mapView.ts";
import type { SimulationPlayer } from "./simulationPlayer.ts";

/** As a share of the worst place. */
const LOSS_COLORS: readonly { upTo: number; color: string }[] = [
  { upTo: 0.34, color: "#ffd166" },
  { upTo: 0.67, color: "#ff8c42" },
  { upTo: 1, color: "#e5383b" },
];

export function describeRun(run: Pick<RepeatedRun, "ticks" | "edgeTicks">): string {
  const played = `${(run.ticks / TICKS_PER_SECOND).toFixed(1)}\u00a0s`;
  if (run.edgeTicks === 0) {
    return played;
  }
  return `${played}, or ${getFinalSeconds(run).toFixed(1)}\u00a0s without its edge time`;
}

function createLossMarks(losses: readonly Loss[]): FloorMark[] {
  const most = Math.max(...losses.map(({ count }) => count));
  return losses.map(({ cell, count }) => ({
    cell,
    text: String(count),
    color: LOSS_COLORS.find(({ upTo }) => count / most <= upTo)!.color,
    end: null,
  }));
}

function describeLosses(losses: readonly Loss[]): string {
  const total = losses.reduce((sum, { count }) => sum + count, 0);
  if (total === 0) {
    return "The cube has not been lost here yet.";
  }
  if (total === 1) {
    return "The cube was lost once.";
  }
  if (losses.length === 1) {
    return `The cube was lost ${total} times, always from the same block.`;
  }
  return `The cube was lost ${total} times, from ${losses.length} different blocks.`;
}

export class RunPanel {
  private readonly session: EditorSession;
  private readonly records: RunRecords;
  private readonly player: SimulationPlayer;
  private readonly view: MapView;
  private readonly tell: (message: string) => void;
  private readonly text = getElement("best-run", HTMLParagraphElement);
  private readonly bestActions = getElement("best-actions", HTMLDivElement);
  private readonly raceButton = getElement("best-race", HTMLButtonElement);
  private readonly watchButton = getElement("best-watch", HTMLButtonElement);
  private readonly ranksButton = getElement("best-ranks", HTMLButtonElement);
  private readonly lossText = getElement("losses", HTMLParagraphElement);
  private readonly lossActions = getElement("loss-actions", HTMLDivElement);
  private readonly showButton = getElement("losses-show", HTMLButtonElement);
  private isRacing = true;
  private showsLosses = false;
  /** A better run is raced from the next start. */
  private rival: RepeatedRun | null = null;
  private countedLosses = 0;
  private wasFinished = false;

  constructor(session: EditorSession, records: RunRecords, player: SimulationPlayer, view: MapView, tell: (message: string) => void) {
    this.session = session;
    this.records = records;
    this.player = player;
    this.view = view;
    this.tell = tell;
    this.raceButton.addEventListener("click", () => this.toggleRace());
    this.watchButton.addEventListener("click", () => this.watch());
    this.ranksButton.addEventListener("click", () => this.setRanks());
    getElement("best-forget", HTMLButtonElement).addEventListener("click", () => records.forgetBest());
    this.showButton.addEventListener("click", () => this.toggleLosses());
    getElement("losses-forget", HTMLButtonElement).addEventListener("click", () => records.forgetLosses());
    records.onChange(() => this.update());
    player.onChange(() => this.followPlayer());
    player.onTick(() => this.followRun());
    this.update();
  }

  private toggleRace(): void {
    this.isRacing = !this.isRacing;
    this.rival = null;
    if (this.isRacing) {
      this.rival = this.records.usableRun;
    }
    this.showRival();
    this.update();
  }

  private toggleLosses(): void {
    this.showsLosses = !this.showsLosses;
    this.update();
  }

  private watch(): void {
    const { best } = this.records;
    if (best) {
      this.player.watch(unpackKeys(best.keys));
    }
  }

  private setRanks(): void {
    const run = this.records.usableRun;
    if (!run) {
      return;
    }
    const times = suggestRankTimes(getFinalSeconds(run));
    this.session.edit((level) => (level.timeThresholds = times));
    this.tell(`Rank times set to ${times.join(", ")} seconds.`);
  }

  private followPlayer(): void {
    const { run } = this.player;
    if (!run) {
      this.rival = null;
      this.view.showRival(null);
      return;
    }
    if (run.ticks === 0) {
      this.startRun();
    }
    this.showRival();
  }

  private startRun(): void {
    this.countedLosses = 0;
    this.wasFinished = false;
    this.rival = null;
    if (this.isRacing && !this.player.isWatching) {
      this.rival = this.records.usableRun;
    }
  }

  private followRun(): void {
    const { run, isWatching, isRepeating } = this.player;
    if (!run) {
      return;
    }
    this.showRival();
    const losses = run.lostCubes + Number(run.player.isLost);
    if (losses > this.countedLosses && !isWatching && !isRepeating) {
      this.records.addLoss(run.stoodIn);
    }
    this.countedLosses = losses;
    if (run.isFinished && !this.wasFinished && !isWatching) {
      this.finish();
    }
    this.wasFinished = run.isFinished;
  }

  private finish(): void {
    const { doneKeys } = this.player;
    if (!doneKeys) {
      this.tell("Finished, but you clicked a part on the way, so this run is not kept.");
      return;
    }
    const gain = this.records.offerRun(packKeys(doneKeys));
    if (gain === null) {
      this.tell("Finished. This is now your best run.");
    } else if (gain > 0) {
      this.tell(`New best run, ${gain.toFixed(2)} s faster.`);
    } else if (gain === 0) {
      this.tell("Finished, exactly as fast as the best run.");
    } else {
      this.tell(`Finished, ${(-gain).toFixed(2)} s behind the best run.`);
    }
  }

  private showRival(): void {
    if (!this.rival) {
      this.view.showRival(null);
      return;
    }
    const { poses } = this.rival;
    this.view.showRival(poses[Math.min(this.player.ticks, poses.length - 1)]!);
  }

  private update(): void {
    const { best, losses, usableRun } = this.records;
    this.text.textContent = this.describeBest();
    this.bestActions.hidden = best === null;
    this.raceButton.setAttribute("aria-pressed", String(this.isRacing));
    for (const button of [this.raceButton, this.watchButton, this.ranksButton]) {
      button.disabled = usableRun === null;
    }
    this.lossText.textContent = describeLosses(losses);
    this.lossActions.hidden = losses.length === 0;
    this.showButton.setAttribute("aria-pressed", String(this.showsLosses));
    if (this.showsLosses && losses.length > 0) {
      this.view.showLosses(createLossMarks(losses));
    } else {
      this.view.showLosses([]);
    }
  }

  private describeBest(): string {
    const { best, usableRun } = this.records;
    if (!best) {
      return "No finished run yet. Press Play and reach the exit.";
    }
    if (!usableRun) {
      return "The level has changed, and the best run no longer reaches the exit.";
    }
    if (best.isShared) {
      return `The run that came with this level: ${describeRun(usableRun)}.`;
    }
    return `Your best run: ${describeRun(usableRun)}.`;
  }
}
