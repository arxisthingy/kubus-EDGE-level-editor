/**
 * Purpose: show the selected element's settings and apply changes to them.
 * State: the shown details and which steps are unfolded. Rebuilt only when the layout changes, so typing keeps its place.
 * Public API: SelectionPanel.
 */
import type { EditorSession } from "../src/editor/editorSession.ts";
import { describeElement } from "../src/editor/elementFields.ts";
import type { ElementDetails, Field, FieldGroup, ViewAction } from "../src/editor/fieldBuilders.ts";
import { isSameElement } from "../src/editor/elements.ts";
import type { ElementRef } from "../src/editor/elements.ts";
import { listParts } from "../src/editor/platformTrail.ts";
import { getElement } from "./dom.ts";
import { FieldControl } from "./fieldControl.ts";
import { setInfo } from "./infoPopup.ts";
import type { Selection } from "./selection.ts";
import { VIEW_ACTIONS } from "./viewActions.ts";

export type SelectionPanelActions = {
  removeSelected: () => void;
  turnIntoBlocks: () => void;
  togglePreview: () => void;
  isPreviewing: () => boolean;
  showElement: (element: ElementRef) => void;
  moveCheckpoint: (from: number, to: number) => void;
};

const PREVIEWED_KINDS: ReadonlySet<ElementRef["kind"]> = new Set(["platform", "falling", "button", "bumper", "shadow"]);

function getFields(details: ElementDetails): Field[] {
  return details.groups.flatMap((group) => group.rows.flat());
}

/** An equal layout only needs new values, not new controls. */
function describeLayout(details: ElementDetails): string {
  const groups = details.groups.map((group) => ({
    heading: group.heading,
    isFoldable: group.summary !== null,
    remove: group.remove?.label,
    rows: group.rows.map((row) => row.map((field) => [field.label, field.type === "choice" && field.options])),
  }));
  return JSON.stringify([details.name, details.viewActions, groups]);
}

function createButton(label: string, press: () => void): HTMLButtonElement {
  const button = document.createElement("button");
  button.type = "button";
  button.textContent = label;
  button.addEventListener("click", press);
  return button;
}

export class SelectionPanel {
  private readonly session: EditorSession;
  private readonly selection: Selection;
  private readonly page: SelectionPanelActions;
  private readonly panel = getElement("selection", HTMLElement);
  private readonly heading = getElement("selection-name", HTMLHeadingElement);
  private readonly note = getElement("selection-note", HTMLParagraphElement);
  private readonly info = getElement("selection-info", HTMLButtonElement);
  private readonly mapPanel = getElement("map-panel", HTMLDivElement);
  private readonly actions = getElement("selection-actions", HTMLDivElement);
  private readonly removeButton = getElement("selection-remove", HTMLButtonElement);
  private readonly previewButton = getElement("preview-part", HTMLButtonElement);
  private readonly blocksButton = getElement("selection-to-blocks", HTMLButtonElement);
  private readonly removeLastButton = getElement("remove-last", HTMLButtonElement);
  private readonly groups = getElement("selection-groups", HTMLDivElement);
  private readonly stepper = getElement("selection-stepper", HTMLDivElement);
  private readonly place = getElement("selection-place", HTMLSpanElement);
  private readonly checkpointOrder = getElement("checkpoint-order", HTMLDivElement);
  private readonly earlierButton = getElement("checkpoint-earlier", HTMLButtonElement);
  private readonly laterButton = getElement("checkpoint-later", HTMLButtonElement);
  private shownElement: ElementRef | null = null;
  private details: ElementDetails | null = null;
  private layout = "";
  private controls: FieldControl[] = [];
  private summaries: (HTMLElement | null)[] = [];
  private readonly openSteps = new Set<string>();
  private stops: { stop: number; page: HTMLDetailsElement }[] = [];
  private shownStop: number | null = null;

  constructor(session: EditorSession, selection: Selection, page: SelectionPanelActions) {
    this.session = session;
    this.selection = selection;
    this.page = page;
    this.removeButton.addEventListener("click", page.removeSelected);
    this.previewButton.addEventListener("click", page.togglePreview);
    this.blocksButton.addEventListener("click", page.turnIntoBlocks);
    this.removeLastButton.addEventListener("click", () => this.removeLast());
    getElement("selection-close", HTMLButtonElement).addEventListener("click", () => selection.select(null));
    getElement("previous-part", HTMLButtonElement).addEventListener("click", () => this.showNeighbor(-1));
    getElement("next-part", HTMLButtonElement).addEventListener("click", () => this.showNeighbor(1));
    this.earlierButton.addEventListener("click", () => this.moveInOrder(-1));
    this.laterButton.addEventListener("click", () => this.moveInOrder(1));
    selection.onChange(() => this.update());
  }

  update(): void {
    const { element } = this.selection;
    this.panel.hidden = element === null;
    this.mapPanel.hidden = element !== null;
    if (!element) {
      this.details = null;
      this.layout = "";
      this.shownElement = null;
      return;
    }
    if (!this.shownElement || !isSameElement(this.shownElement, element)) {
      this.openSteps.clear();
      this.panel.parentElement!.scrollTop = 0;
    }
    this.shownElement = element;
    const details = describeElement(this.session.level, element);
    this.details = details;
    const layout = describeLayout(details);
    if (layout !== this.layout) {
      this.layout = layout;
      this.build(details);
    }
    this.showValues(element, details);
    this.showStop();
  }

  /** Returns false when no path is being added. */
  removeLast(): boolean {
    const { element, viewAction } = this.selection;
    const removeLast = viewAction && VIEW_ACTIONS[viewAction].removeLast;
    if (!element || !removeLast) {
      return false;
    }
    this.session.edit((level) => removeLast.apply(level, element));
    return true;
  }

  private showStop(): void {
    const { stop: held } = this.selection;
    for (const { stop, page } of this.stops) {
      page.open = stop === held;
      if (page.open && held !== this.shownStop) {
        page.scrollIntoView({ block: "nearest" });
      }
    }
    this.shownStop = held;
  }

  private showValues(element: ElementRef, details: ElementDetails): void {
    const parts = listParts(this.session.level, element.kind);
    this.heading.textContent = details.name;
    this.stepper.hidden = parts.length < 2;
    this.place.textContent = `${parts.findIndex((part) => isSameElement(part, element)) + 1} of ${parts.length}`;
    this.removeButton.textContent = `Remove ${details.name}`;
    this.note.textContent = details.note ?? "";
    setInfo(this.info, details.info ?? "");
    details.viewActions.forEach((action, index) => this.showAction(this.actions.children[index]!, action));
    this.showRemoveLast();
    this.showOrder(element, parts.length);
    this.showPreviewButton(element);
    this.blocksButton.hidden = element.kind !== "platform";
    getFields(details).forEach((field, index) => this.controls[index]!.show(field));
    details.groups.forEach((group, index) => {
      const summary = this.summaries[index];
      if (summary) {
        summary.textContent = group.summary;
      }
    });
  }

  private showOrder({ kind, index }: ElementRef, count: number): void {
    this.checkpointOrder.hidden = kind !== "checkpoint" || count < 2;
    this.earlierButton.disabled = index === 0;
    this.laterButton.disabled = index === count - 1;
  }

  private moveInOrder(step: number): void {
    const { element } = this.selection;
    if (element) {
      this.page.moveCheckpoint(element.index, element.index + step);
    }
  }

  private showPreviewButton(element: ElementRef): void {
    const isPreviewing = this.page.isPreviewing();
    const isStill = element.kind === "platform" && this.session.level.movingPlatforms[element.index]!.waypoints.length < 2;
    this.previewButton.hidden = isStill || !PREVIEWED_KINDS.has(element.kind);
    this.previewButton.classList.toggle("primary", isPreviewing);
    this.previewButton.textContent = "Preview it";
    if (isPreviewing) {
      this.previewButton.textContent = "Stop the preview";
    }
  }

  private showRemoveLast(): void {
    const { viewAction } = this.selection;
    const removeLast = viewAction && VIEW_ACTIONS[viewAction].removeLast;
    this.removeLastButton.hidden = !removeLast;
    this.removeLastButton.textContent = removeLast?.label ?? "";
  }

  private showAction(button: Element, action: ViewAction): void {
    const isActive = this.selection.viewAction === action;
    button.classList.toggle("primary", isActive);
    button.textContent = VIEW_ACTIONS[action].start;
    if (isActive) {
      button.textContent = "Done";
    }
  }

  private build(details: ElementDetails): void {
    this.controls = [];
    this.summaries = [];
    this.stops = [];
    this.actions.replaceChildren(...details.viewActions.map((action) => createButton("", () => this.toggleViewAction(action))));
    this.groups.replaceChildren(...details.groups.map((group, index) => this.buildGroup(group, index)));
  }

  private buildGroup(group: FieldGroup, groupIndex: number): HTMLElement {
    const rows = group.rows.map((row) => this.buildRow(row));
    if (group.remove) {
      rows.push(createButton(group.remove.label, () => this.removePart(groupIndex)));
    }
    if (group.summary !== null && group.heading) {
      return this.buildStep(group.heading, group.stop, rows);
    }
    this.summaries.push(null);
    const section = document.createElement("section");
    if (group.target) {
      // Read on click, because the index can change.
      const open = createButton(`Go to ${group.heading}`, () => this.page.showElement(this.details!.groups[groupIndex]!.target!));
      open.className = "link";
      section.append(open);
    } else if (group.heading) {
      const heading = document.createElement("h3");
      heading.textContent = group.heading;
      section.append(heading);
    }
    section.append(...rows);
    return section;
  }

  private buildStep(heading: string, stop: number | null, rows: HTMLElement[]): HTMLDetailsElement {
    const step = document.createElement("details");
    const summary = document.createElement("summary");
    if (stop === null) {
      this.rememberFolding(step, heading);
    } else {
      this.stops.push({ stop, page: step });
      this.connectStop(summary, stop);
    }
    const text = document.createElement("small");
    this.summaries.push(text);
    summary.append(heading, text);
    step.append(summary, ...rows);
    return step;
  }

  private rememberFolding(step: HTMLDetailsElement, heading: string): void {
    step.open = this.openSteps.has(heading);
    step.addEventListener("toggle", () => {
      if (step.open) {
        this.openSteps.add(heading);
      } else {
        this.openSteps.delete(heading);
      }
    });
  }

  /** Only one stop can be held, so unfolding one holds it. */
  private connectStop(summary: HTMLElement, stop: number): void {
    summary.addEventListener("click", (event) => {
      event.preventDefault();
      if (this.selection.stop === stop) {
        this.selection.selectStop(null);
      } else {
        this.selection.selectStop(stop);
      }
    });
  }

  private buildRow(row: Field[]): HTMLElement {
    const line = document.createElement("div");
    line.className = "selection-row";
    for (const field of row) {
      const control = new FieldControl(field, (shown, value, stroke) => this.session.edit((level) => shown.apply(level, value), stroke));
      this.controls.push(control);
      line.append(control.page);
    }
    return line;
  }

  private showNeighbor(step: number): void {
    const { element } = this.selection;
    if (!element) {
      return;
    }
    const parts = listParts(this.session.level, element.kind);
    const place = parts.findIndex((part) => isSameElement(part, element));
    this.page.showElement(parts[(place + step + parts.length) % parts.length]!);
  }

  private removePart(groupIndex: number): void {
    const remove = this.details?.groups[groupIndex]?.remove;
    if (!remove) {
      return;
    }
    let renumbered: ElementRef | null = null;
    this.session.edit((level) => {
      renumbered = remove.apply(level) ?? null;
    });
    if (renumbered) {
      this.selection.select(renumbered);
    }
  }

  private toggleViewAction(action: ViewAction): void {
    if (this.selection.viewAction === action) {
      this.selection.stopViewAction();
    } else {
      this.selection.startViewAction(action);
    }
  }
}
