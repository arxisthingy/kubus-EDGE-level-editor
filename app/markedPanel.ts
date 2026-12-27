/**
 * Purpose: turn the marked blocks into platforms or trails.
 * State: the marked blocks and the chosen build settings.
 * Public API: MarkedPanel.
 */
import { listBlocks, makePlatform } from "../src/editor/blockPlatform.ts";
import { countMostThere, createBuildPlan, listBuildSteps, makeBuild } from "../src/editor/buildPlan.ts";
import type { BuildOrder, BuildPlan, BuildSteps } from "../src/editor/buildPlan.ts";
import type { EditorSession } from "../src/editor/editorSession.ts";
import type { ElementRef } from "../src/editor/elements.ts";
import { turnArea } from "../src/editor/markedArea.ts";
import type { Turn } from "../src/editor/placingParts.ts";
import { toSeconds, toTicks } from "../src/editor/gameTiming.ts";
import { getDistance } from "../src/editor/mapCells.ts";
import type { CellArea } from "../src/editor/mapEditing.ts";
import type { Level, Vector } from "../src/level/levelTypes.ts";
import { getElement } from "./dom.ts";

const NO_PLAN_TEXT = "To let blocks build themselves, mark two or more that touch each other.";
const PLAN_TEXT = "Every block comes out of the one in the orange frame, and moves along the arrows to its place.";
const CHOOSING_TEXT = "Click the block that the others come out of.";
/** The usual pace in the game's own maps. */
const DEFAULT_TICKS_PER_BLOCK = 6;
const MOST_TICKS_PER_BLOCK = 300;

export type MarkedPanelActions = {
  finish: (platform: ElementRef) => void;
  close: () => void;
  copy: () => void;
  cut: () => void;
  mark: (area: CellArea) => void;
  /** The next click picks one of these blocks. Null stops asking. */
  askForBlock: (blocks: readonly Vector[] | null, choose: (block: Vector | null) => void) => void;
  showPlan: () => void;
  showFailure: (message: string) => void;
};

export class MarkedPanel {
  private readonly session: EditorSession;
  private readonly page: MarkedPanelActions;
  private readonly panel = getElement("marked", HTMLElement);
  private readonly heading = getElement("marked-name", HTMLHeadingElement);
  private readonly note = getElement("marked-note", HTMLParagraphElement);
  private readonly build = getElement("marked-build", HTMLFieldSetElement);
  private readonly startButton = getElement("marked-start", HTMLButtonElement);
  private readonly orderInput = getElement("marked-order", HTMLSelectElement);
  private readonly paceInput = getElement("marked-pace", HTMLInputElement);
  private readonly thereInput = getElement("marked-there", HTMLInputElement);
  private readonly thereLimit = getElement("marked-there-limit", HTMLSpanElement);
  private blocks: Vector[] = [];
  private start: Vector | null = null;
  private buildPlan: BuildPlan | null = null;
  private steps: BuildSteps | null = null;
  private thereCount = 1;
  private ticksPerBlock = DEFAULT_TICKS_PER_BLOCK;
  private isChoosing = false;
  private area: CellArea | null = null;
  private shownArea = "";

  constructor(session: EditorSession, page: MarkedPanelActions) {
    this.session = session;
    this.page = page;
    getElement("marked-close", HTMLButtonElement).addEventListener("click", page.close);
    getElement("marked-copy", HTMLButtonElement).addEventListener("click", page.copy);
    getElement("marked-cut", HTMLButtonElement).addEventListener("click", page.cut);
    getElement("marked-turn", HTMLButtonElement).addEventListener("click", () => this.turn("clockwise"));
    getElement("marked-mirror", HTMLButtonElement).addEventListener("click", () => this.turn("mirrored"));
    getElement("marked-platform", HTMLButtonElement).addEventListener("click", () => this.make((level) => makePlatform(level, this.blocks)));
    getElement("marked-make-build", HTMLButtonElement).addEventListener("click", () => this.makeBuild());
    this.startButton.addEventListener("click", () => this.setChoosing(!this.isChoosing));
    this.orderInput.addEventListener("change", () => this.changePlan());
    this.paceInput.addEventListener("input", () => this.readPace());
    this.paceInput.addEventListener("change", () => this.showNumbers());
    this.thereInput.addEventListener("input", () => this.readThere());
    this.thereInput.addEventListener("change", () => this.showNumbers());
  }

  get isShown(): boolean {
    return this.blocks.length > 0;
  }

  get plan(): BuildSteps | null {
    return this.steps;
  }

  show(area: CellArea | null): void {
    this.area = area;
    this.blocks = [];
    if (area) {
      this.blocks = listBlocks(this.session.level, area);
    }
    this.panel.hidden = !this.isShown;
    const shownArea = JSON.stringify([area, this.blocks]);
    if (shownArea === this.shownArea) {
      return;
    }
    this.shownArea = shownArea;
    this.setChoosing(false);
    this.start = area && this.findNearest(area.from);
    this.showContent();
    this.changePlan();
  }

  private findNearest(cell: Vector): Vector | null {
    const nearestFirst = [...this.blocks].sort((first, second) => getDistance(first, cell) - getDistance(second, cell));
    return nearestFirst[0] ?? null;
  }

  private showContent(): void {
    this.heading.textContent = `${this.blocks.length} blocks marked`;
    if (this.blocks.length === 1) {
      this.heading.textContent = "1 block marked";
    }
    const rowOption = this.orderInput.namedItem("marked-order-row")!;
    rowOption.disabled = !this.start || !createBuildPlan(this.blocks, this.start, "row");
    if (rowOption.disabled && this.orderInput.value === "row") {
      this.orderInput.value = "spread";
    }
  }

  private changePlan(): void {
    this.buildPlan = this.start && createBuildPlan(this.blocks, this.start, this.orderInput.value as BuildOrder);
    this.build.disabled = this.buildPlan === null;
    if (this.buildPlan) {
      const most = countMostThere(this.buildPlan);
      this.thereCount = Math.min(this.thereCount, most);
      this.thereInput.max = String(most);
      this.thereLimit.textContent = String(most);
    }
    this.showNumbers();
    this.showNote();
    this.showSteps();
  }

  private showNote(): void {
    this.note.textContent = NO_PLAN_TEXT;
    if (this.isChoosing) {
      this.note.textContent = CHOOSING_TEXT;
    } else if (this.buildPlan) {
      this.note.textContent = PLAN_TEXT;
    }
  }

  private showNumbers(): void {
    this.thereInput.value = String(this.thereCount);
    this.paceInput.value = String(toSeconds(this.ticksPerBlock));
  }

  private readThere(): void {
    const count = this.thereInput.valueAsNumber;
    if (!this.buildPlan || !Number.isInteger(count)) {
      return;
    }
    this.thereCount = Math.min(countMostThere(this.buildPlan), Math.max(1, count));
    this.showSteps();
  }

  private showSteps(): void {
    this.steps = this.buildPlan && listBuildSteps(this.buildPlan, this.thereCount);
    this.page.showPlan();
  }

  private readPace(): void {
    const seconds = this.paceInput.valueAsNumber;
    if (Number.isFinite(seconds)) {
      this.ticksPerBlock = Math.min(MOST_TICKS_PER_BLOCK, Math.max(1, toTicks(seconds)));
    }
  }

  private setChoosing(isChoosing: boolean): void {
    if (isChoosing === this.isChoosing) {
      return;
    }
    this.isChoosing = isChoosing;
    this.startButton.setAttribute("aria-pressed", String(isChoosing));
    this.showNote();
    let blocks: Vector[] | null = null;
    if (isChoosing) {
      ({ blocks } = this);
    }
    this.page.askForBlock(blocks, (block) => this.chooseStart(block));
  }

  /** Null when canceled. */
  private chooseStart(block: Vector | null): void {
    this.setChoosing(false);
    if (block) {
      this.start = block;
      this.changePlan();
    }
  }

  private makeBuild(): void {
    const { buildPlan, thereCount, ticksPerBlock } = this;
    if (buildPlan) {
      this.make((level) => makeBuild(level, buildPlan, thereCount, ticksPerBlock));
    }
  }

  private turn(turn: Turn): void {
    const { area } = this;
    const turned = area && this.edit((level) => turnArea(level, area, turn));
    if (turned) {
      this.page.mark(turned);
    }
  }

  private make(change: (level: Level) => ElementRef): void {
    const made = this.edit(change);
    if (made) {
      this.page.finish(made);
    }
  }

  /** Null when refused. */
  private edit<Result>(change: (level: Level) => Result): Result | null {
    let result: Result | null = null;
    try {
      this.session.edit((level) => {
        result = change(level);
      });
    } catch (error) {
      if (!(error instanceof RangeError)) {
        throw error;
      }
      this.page.showFailure(error.message);
      return null;
    }
    return result;
  }
}
