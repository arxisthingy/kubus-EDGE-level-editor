/**
 * Purpose: one setting on the page, with its label, its input and sometimes a slider.
 * State: each FieldControl owns its page elements and the field they show.
 * Public API: FieldControl.
 */
import type { Field } from "../src/editor/fieldBuilders.ts";
import { toSeconds, toTicks } from "../src/editor/gameTiming.ts";

type FieldInput = HTMLInputElement | HTMLSelectElement;
/** Changes with the same stroke undo together. */
export type ApplyField = (field: Field, value: number, stroke: object | null) => void;

function createInput(field: Field): FieldInput {
  if (field.type === "choice") {
    const select = document.createElement("select");
    select.append(...field.options.map(([value, label]) => new Option(label, String(value))));
    return select;
  }
  const input = document.createElement("input");
  input.type = "number";
  if (field.isTime) {
    input.step = "any";
  }
  return input;
}

function createSlider(label: string): HTMLInputElement {
  const slider = document.createElement("input");
  slider.type = "range";
  slider.setAttribute("aria-label", `${label} slider`);
  return slider;
}

export class FieldControl {
  readonly page = document.createElement("div");
  private readonly input: FieldInput;
  private readonly slider: HTMLInputElement | null = null;
  private readonly applyField: ApplyField;
  private field: Field;
  private stroke: object | null = null;

  constructor(field: Field, applyField: ApplyField) {
    this.field = field;
    this.applyField = applyField;
    this.input = createInput(field);
    const label = document.createElement("label");
    label.className = "field";
    const name = document.createElement("span");
    name.textContent = field.label;
    if (field.type === "number" && field.isTime) {
      name.textContent += " (sec)";
    }
    label.append(name, this.input);
    this.page.append(label);
    if (field.type === "number" && field.hasSlider) {
      this.slider = createSlider(field.label);
      this.page.append(this.slider);
      this.connectSlider(this.slider);
    }
    this.connectInput();
    this.show(field);
  }

  show(field: Field): void {
    this.field = field;
    if (field.type === "number") {
      this.showLimits(field.minimum, field.maximum);
    }
    let shown = String(this.toShown(field.value));
    if (field.type === "number" && this.input instanceof HTMLInputElement) {
      this.input.required = !field.isMixed;
      this.input.placeholder = "";
      if (field.isMixed) {
        shown = "";
        this.input.placeholder = "different";
      }
    }
    this.input.value = shown;
    if (this.slider) {
      this.slider.value = shown;
    }
  }

  private showLimits(minimum: number, maximum: number): void {
    for (const input of [this.input, this.slider]) {
      if (input instanceof HTMLInputElement) {
        input.min = String(this.toShown(minimum));
        input.max = String(this.toShown(maximum));
      }
    }
  }

  private toShown(value: number): number {
    if (this.field.type === "number" && this.field.isTime) {
      return toSeconds(value);
    }
    return value;
  }

  private readValue(input: FieldInput): number {
    const value = Number(input.value);
    if (this.field.type === "number" && this.field.isTime) {
      return toTicks(value);
    }
    return value;
  }

  private connectInput(): void {
    this.input.addEventListener("change", () => {
      if (this.input.value === "" && !this.input.required) {
        return;
      }
      if (this.input.reportValidity()) {
        this.applyField(this.field, this.readValue(this.input), null);
        // Times are rounded to whole ticks.
        this.show(this.field);
      }
    });
    this.input.addEventListener("blur", () => this.restoreRefusedValue());
    this.input.addEventListener("keydown", (event) => {
      if ((event as KeyboardEvent).key === "Escape") {
        this.restoreRefusedValue();
      }
    });
  }

  private connectSlider(slider: HTMLInputElement): void {
    slider.addEventListener("input", () => {
      this.stroke ??= {};
      this.applyField(this.field, this.readValue(slider), this.stroke);
    });
    slider.addEventListener("change", () => {
      this.stroke = null;
    });
  }

  /** The map kept the old value, so show that again. */
  private restoreRefusedValue(): void {
    if (!this.input.validity.valid) {
      this.show(this.field);
    }
  }
}
