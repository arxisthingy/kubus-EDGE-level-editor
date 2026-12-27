/**
 * Purpose: hand out the waiting item with the lowest cost.
 * State: owns the items that wait, as a binary heap.
 * Public API: PriorityQueue.
 */
type Entry<Item> = { item: Item; cost: number };

export class PriorityQueue<Item> {
  private readonly entries: Entry<Item>[] = [];

  get size(): number {
    return this.entries.length;
  }

  add(item: Item, cost: number): void {
    const { entries } = this;
    let place = entries.length;
    entries.push({ item, cost });
    while (place > 0) {
      const parent = (place - 1) >> 1;
      if (entries[parent]!.cost <= cost) {
        break;
      }
      this.swap(place, parent);
      place = parent;
    }
  }

  take(): Item | null {
    const { entries } = this;
    const first = entries[0];
    const last = entries.pop();
    if (!first || !last) {
      return null;
    }
    if (entries.length > 0) {
      entries[0] = last;
      this.sink();
    }
    return first.item;
  }

  private sink(): void {
    let place = 0;
    while (true) {
      const child = this.findCheapestChild(place);
      if (child === null || this.entries[child]!.cost >= this.entries[place]!.cost) {
        return;
      }
      this.swap(place, child);
      place = child;
    }
  }

  private findCheapestChild(place: number): number | null {
    const left = place * 2 + 1;
    const right = left + 1;
    const { entries } = this;
    if (left >= entries.length) {
      return null;
    }
    if (right < entries.length && entries[right]!.cost < entries[left]!.cost) {
      return right;
    }
    return left;
  }

  private swap(first: number, second: number): void {
    const { entries } = this;
    [entries[first], entries[second]] = [entries[second]!, entries[first]!];
  }
}
