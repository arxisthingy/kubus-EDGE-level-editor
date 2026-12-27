/**
 * Purpose: let the rows of a list be dragged to another place in it.
 * State: the drag under way.
 * Public API: RowDragging.
 */
const DRAGGABLE = "draggable";
const DRAGGED = "dragged";
const DROP_BEFORE = "drop-before";
const DROP_AFTER = "drop-after";
/** Anything shorter is a click. */
const SHORTEST_DRAG_PIXELS = 5;

type Drop = { place: number; isAfter: boolean };
type Drag = { from: number; startY: number; isMoving: boolean; drop: Drop | null };

/** Letting go can also click the row. No click comes when the list was rebuilt. */
function ignoreNextClick(): void {
  const waiting = new AbortController();
  window.addEventListener("click", (event) => event.stopPropagation(), { capture: true, signal: waiting.signal });
  setTimeout(() => waiting.abort());
}

export class RowDragging {
  private readonly move: (from: number, to: number) => void;
  private drag: Drag | null = null;

  constructor(move: (from: number, to: number) => void) {
    this.move = move;
  }

  connect(rows: readonly HTMLElement[]): void {
    rows.forEach((row, from) => {
      row.classList.add(DRAGGABLE);
      row.addEventListener("pointerdown", (event) => {
        if (event.button === 0) {
          this.drag = { from, startY: event.clientY, isMoving: false, drop: null };
          row.setPointerCapture(event.pointerId);
        }
      });
      row.addEventListener("pointermove", (event) => this.follow(rows, event.clientY));
      row.addEventListener("pointerup", () => this.finish(rows));
      row.addEventListener("pointercancel", () => this.stop(rows));
    });
  }

  private follow(rows: readonly HTMLElement[], pointerY: number): void {
    const { drag } = this;
    if (!drag || (!drag.isMoving && Math.abs(pointerY - drag.startY) < SHORTEST_DRAG_PIXELS)) {
      return;
    }
    drag.isMoving = true;
    drag.drop = this.findDrop(rows, pointerY);
    this.showDrop(rows, drag);
    rows[drag.drop.place]!.scrollIntoView({ block: "nearest" });
  }

  private findDrop(rows: readonly HTMLElement[], pointerY: number): Drop {
    for (const [place, row] of rows.entries()) {
      const { top, bottom } = row.getBoundingClientRect();
      if (pointerY < bottom) {
        return { place, isAfter: pointerY > (top + bottom) / 2 };
      }
    }
    return { place: rows.length - 1, isAfter: true };
  }

  private showDrop(rows: readonly HTMLElement[], { from, drop }: Drag): void {
    rows.forEach((row, place) => {
      const isTarget = drop?.place === place;
      row.classList.toggle(DRAGGED, place === from);
      row.classList.toggle(DROP_BEFORE, isTarget && !drop.isAfter);
      row.classList.toggle(DROP_AFTER, isTarget && drop.isAfter);
    });
  }

  private finish(rows: readonly HTMLElement[]): void {
    const { drag } = this;
    this.stop(rows);
    if (!drag?.drop) {
      return;
    }
    ignoreNextClick();
    const to = this.getNewPlace(drag.from, drag.drop);
    if (to !== drag.from) {
      this.move(drag.from, to);
    }
  }

  private getNewPlace(from: number, { place, isAfter }: Drop): number {
    let to = place;
    if (isAfter) {
      to++;
    }
    // Taking the row out moves the later ones up.
    if (to > from) {
      to--;
    }
    return to;
  }

  private stop(rows: readonly HTMLElement[]): void {
    this.drag = null;
    rows.forEach((row) => row.classList.remove(DRAGGED, DROP_BEFORE, DROP_AFTER));
  }
}
