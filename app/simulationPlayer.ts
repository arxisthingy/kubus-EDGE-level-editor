/**
 * Purpose: play the map with the player's cube, and preview single parts.
 * State: owns the running map, its clock and the held direction keys. The edited map is never changed.
 * Public API: SimulationPlayer.
 */
import type { EditorSession } from "../src/editor/editorSession.ts";
import { EDGE_TICKS_PER_SECOND, TICKS_PER_SECOND } from "../src/editor/gameTiming.ts";
import type { ElementRef } from "../src/editor/elements.ts";
import type { Ray } from "../src/editor/mapPicking.ts";
import { MapSimulation } from "../src/simulation/mapSimulation.ts";
import type { PlayRun } from "../src/simulation/playRun.ts";
import { pickPressed } from "../src/simulation/pressing.ts";
import { RecordedRun } from "../src/simulation/recordedRun.ts";
import type { Keys } from "../src/simulation/routeSearch.ts";
import { getElement } from "./dom.ts";
import type { MapView } from "./scene/mapView.ts";

const MILLISECONDS_PER_TICK = 1000 / TICKS_PER_SECOND;
/** Longer gaps pause the map instead of catching up. */
const MAX_FRAME_MILLISECONDS = 100;
const PREVIEW_PAUSE_TICKS = 30;
const PLAY_HINT = "Arrow keys or WASD roll the cube. Escape stops.";
const PLAY_MORE = "Tap a key to balance on an edge and earn edge time. Clicking a part sets it off.";
const PREVIEW_HINT = "This part runs without its button, over and over. Escape stops.";

export class SimulationPlayer {
  private readonly session: EditorSession;
  private readonly view: MapView;
  private readonly playButton = getElement("play", HTMLButtonElement);
  private readonly stopButton = getElement("stop", HTMLButtonElement);
  private readonly note = getElement("play-note", HTMLParagraphElement);
  private readonly clock = getElement("clock", HTMLOutputElement);
  private readonly balance = getElement("balance", HTMLOutputElement);
  private readonly listeners = new Set<() => void>();
  private readonly tickListeners = new Set<(ticks: number) => void>();
  private simulation: MapSimulation | null = null;
  /** Null while a single part is previewed. */
  private recorded: RecordedRun | null = null;
  /** The last key pressed steers. */
  private heldDirections: number[] = [];
  /** A tap shorter than a tick still counts. */
  private tapped: number | null = null;
  private isFollowing = false;
  private previewed: ElementRef | null = null;
  private lastMovingTick = 0;
  private isPlaying = false;
  /** Steering someone else's run further does not make it the user's own. */
  private isShowing = false;
  private lastFrameTime = 0;
  private unusedMilliseconds = 0;
  private readonly onFrame = (time: number) => this.advance(time);

  constructor(session: EditorSession, view: MapView) {
    this.session = session;
    this.view = view;
    this.playButton.addEventListener("click", () => this.toggle());
    this.stopButton.addEventListener("click", () => this.stop());
    session.onChange(() => this.stop());
  }

  /** Also true while paused. */
  get isRunning(): boolean {
    return this.simulation !== null;
  }

  get isPreviewing(): boolean {
    return this.previewed !== null;
  }

  get hint(): string {
    if (this.isPreviewing) {
      return PREVIEW_HINT;
    }
    return PLAY_HINT;
  }

  get more(): string {
    if (this.isPreviewing) {
      return "";
    }
    return PLAY_MORE;
  }

  get isSteerable(): boolean {
    return this.recorded !== null;
  }

  get ticks(): number {
    return this.recorded?.ticks ?? this.simulation?.ticks ?? 0;
  }

  get recordedTicks(): number {
    return this.recorded?.recordedTicks ?? 0;
  }

  get isWatching(): boolean {
    return this.isShowing;
  }

  get isRepeating(): boolean {
    return this.ticks < this.recordedTicks;
  }

  /** Null when parts were clicked, because keys cannot repeat that. */
  get doneKeys(): Keys | null {
    if (!this.recorded || this.recorded.hasPresses) {
      return null;
    }
    return this.recorded.doneKeys;
  }

  get run(): PlayRun | null {
    return this.recorded?.run ?? null;
  }

  hold(direction: number): void {
    if (!this.run || this.heldDirections.includes(direction)) {
      return;
    }
    this.heldDirections.push(direction);
    this.tapped = direction;
    this.isFollowing = true;
  }

  letGo(direction: number): void {
    this.heldDirections = this.heldDirections.filter((held) => held !== direction);
  }

  /** Without focus the page never hears of released keys. */
  letGoOfAll(): void {
    this.heldDirections = [];
    this.tapped = null;
  }

  onChange(listener: () => void): void {
    this.listeners.add(listener);
  }

  onTick(listener: (ticks: number) => void): void {
    this.tickListeners.add(listener);
  }

  createForecast(): { tick: () => void; getSimulation: () => MapSimulation } {
    if (this.previewed) {
      const simulation = this.createPreview(this.previewed);
      return { tick: () => simulation.tick(), getSimulation: () => simulation };
    }
    const repeated = this.recorded?.repeat() ?? new RecordedRun(this.session.level);
    const tick = () => {
      // Parts keep moving after the cube reaches the exit.
      if (repeated.run.isFinished) {
        repeated.run.simulation.tick();
      } else {
        repeated.tick(null);
      }
    };
    return { tick, getSimulation: () => repeated.run.simulation };
  }

  /** Playing on repeats the recording until the user does something else. */
  seek(ticks: number): void {
    this.isPlaying = false;
    if (!this.simulation || (!this.recorded && ticks < this.simulation.ticks)) {
      this.restart();
    }
    this.recorded?.seek(ticks);
    while (!this.recorded && this.simulation!.ticks < ticks) {
      this.simulation!.tick();
    }
    this.showMoment();
    this.showState();
  }

  watch(keys: Keys): void {
    this.stop();
    this.isShowing = true;
    this.begin(new RecordedRun(this.session.level, keys));
    this.isFollowing = true;
    this.play();
  }

  toggle(): void {
    if (this.isPlaying) {
      this.isPlaying = false;
      this.showState();
      return;
    }
    if (!this.simulation || this.run?.isFinished) {
      this.restart();
    }
    this.play();
  }

  preview(part: ElementRef): void {
    this.stop();
    this.previewed = part;
    this.restart();
    this.play();
  }

  private restart(): void {
    this.lastMovingTick = 0;
    this.isShowing = false;
    this.recorded = null;
    if (this.previewed) {
      this.showSimulation(this.createPreview(this.previewed));
      return;
    }
    this.begin(new RecordedRun(this.session.level));
  }

  private createPreview(part: ElementRef): MapSimulation {
    const simulation = new MapSimulation(this.session.level);
    simulation.startPart(part);
    return simulation;
  }

  private begin(recorded: RecordedRun): void {
    this.recorded = recorded;
    this.view.endMotion(this.session.level);
    this.showSimulation(recorded.run.simulation);
    this.view.showPlayer(recorded.run);
  }

  private showSimulation(simulation: MapSimulation): void {
    this.simulation = simulation;
    this.view.startMotion(this.session.level, simulation);
  }

  private play(): void {
    this.isPlaying = true;
    this.lastFrameTime = performance.now();
    this.unusedMilliseconds = 0;
    this.showState();
    requestAnimationFrame(this.onFrame);
  }

  stop(): void {
    if (!this.simulation) {
      return;
    }
    this.simulation = null;
    this.recorded = null;
    this.previewed = null;
    this.isFollowing = false;
    this.isShowing = false;
    this.letGoOfAll();
    this.isPlaying = false;
    this.view.endMotion(this.session.level);
    this.showState();
  }

  press(ray: Ray): void {
    if (!this.simulation) {
      return;
    }
    const pressed = pickPressed(this.session.level, this.simulation, ray);
    if (pressed) {
      this.setOff(pressed);
      this.view.showMotion();
    }
  }

  private setOff(part: ElementRef): void {
    const isStart = part.kind === "platform" || part.kind === "bumper";
    if (this.recorded) {
      this.recorded.press(part, isStart);
    } else if (isStart) {
      this.simulation!.startPart(part);
    } else {
      this.simulation!.press(part);
    }
  }

  private advance(time: number): void {
    if (!this.simulation || !this.isPlaying) {
      return;
    }
    this.unusedMilliseconds += Math.min(Math.max(time - this.lastFrameTime, 0), MAX_FRAME_MILLISECONDS);
    this.lastFrameTime = time;
    if (this.unusedMilliseconds >= MILLISECONDS_PER_TICK) {
      while (this.unusedMilliseconds >= MILLISECONDS_PER_TICK) {
        this.tick();
        this.unusedMilliseconds -= MILLISECONDS_PER_TICK;
      }
      this.repeatPreview();
      this.showMoment();
    }
    requestAnimationFrame(this.onFrame);
  }

  private tick(): void {
    if (!this.recorded) {
      this.simulation!.tick();
      return;
    }
    this.recorded.tick(this.heldDirections.at(-1) ?? this.tapped);
    this.tapped = null;
  }

  private showMoment(): void {
    this.view.showMotion();
    this.showRun();
    this.showClock();
    this.tickListeners.forEach((listener) => listener(this.ticks));
  }

  private showRun(): void {
    const { run } = this;
    if (!run) {
      return;
    }
    // Losing the cube or going back in time makes a new simulation.
    if (run.simulation !== this.simulation) {
      this.view.endMotion(this.session.level);
      this.showSimulation(run.simulation);
    }
    this.view.showPlayer(run);
    if (this.isFollowing && !run.player.isLost) {
      const { x, y, z, size } = run.player.box;
      this.view.follow({ x: x + size / 2, y: y + size / 2, z: z + size / 2 });
    }
    this.showBalance(run);
    if (run.isFinished && this.isPlaying) {
      this.isPlaying = false;
      this.showState();
    }
  }

  /** As in the game. */
  private showBalance({ player }: PlayRun): void {
    this.balance.hidden = player.balanceTicks === 0;
    if (player.balanceTicks > 0) {
      const { x, y, z, size } = player.box;
      const { left, top } = this.view.getPagePlace({ x: x + size / 2, y: y + size / 2, z: z + size * 2 });
      this.balance.style.translate = `calc(${left}px - 50%) calc(${top}px - 100%)`;
      this.balance.textContent = (player.balanceTicks / EDGE_TICKS_PER_SECOND).toFixed(2);
    }
  }

  /** Only platforms come to an end. */
  private repeatPreview(): void {
    const { previewed, simulation } = this;
    if (!simulation || !previewed || (previewed.kind !== "platform" && previewed.kind !== "button")) {
      return;
    }
    if (simulation.isOnItsWay(previewed)) {
      this.lastMovingTick = simulation.ticks;
    } else if (this.lastMovingTick > 0 && simulation.ticks - this.lastMovingTick >= PREVIEW_PAUSE_TICKS) {
      this.restart();
    }
  }

  private showClock(): void {
    let text = `${Math.floor((this.simulation?.ticks ?? 0) / TICKS_PER_SECOND)} s`;
    if (this.run) {
      text = this.describeRun(this.run);
    }
    if (this.clock.textContent !== text) {
      this.clock.textContent = text;
    }
  }

  private describeRun({ ticks, edgeTicks, prismCount, collected, lostCubes, isFinished }: PlayRun): string {
    const parts = [`${(ticks / TICKS_PER_SECOND).toFixed(1)} s`, `edge ${(edgeTicks / EDGE_TICKS_PER_SECOND).toFixed(2)}`];
    if (collected.length > 0) {
      parts.push(`prisms ${prismCount}/${collected.length}`);
    }
    if (lostCubes > 0) {
      parts.push(`lost ${lostCubes}`);
    }
    if (isFinished) {
      parts.unshift("Finished");
    }
    return parts.join("  ");
  }

  private showState(): void {
    this.playButton.textContent = "Play";
    if (this.isPlaying) {
      this.playButton.textContent = "Pause";
    }
    this.stopButton.disabled = !this.isRunning;
    this.clock.hidden = !this.isRunning;
    this.note.hidden = !this.isRunning;
    if (!this.recorded) {
      this.balance.hidden = true;
    }
    this.showClock();
    this.listeners.forEach((listener) => listener());
  }
}
