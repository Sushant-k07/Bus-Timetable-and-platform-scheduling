// min-heap.js (E1): binary min-heap used to rank replacement buses by
// disruption cost (handbook 4.18: "min-heap priority queue ... ranks the rest
// by minimum disruption in O(log n)").

// MinHeap: the smallest item (by `less`) is always on top.
export class MinHeap {
  #items = [];

  // less(a, b) returns true when a should come out before b.
  constructor(less) {
    this.less = less;
  }

  get size() {
    return this.#items.length;
  }

  // push: add an item, then swap it up while it is smaller than its parent.
  // O(log n).
  push(item) {
    const a = this.#items;
    a.push(item);
    let i = a.length - 1;
    while (i > 0) {
      const parent = (i - 1) >> 1;
      if (!this.less(a[i], a[parent])) break;
      [a[i], a[parent]] = [a[parent], a[i]];
      i = parent;
    }
  }

  // pop: remove and return the smallest item (undefined when empty).
  // The last item is moved to the top and swapped down. O(log n).
  pop() {
    const a = this.#items;
    if (a.length === 0) return undefined;
    const top = a[0];
    const last = a.pop();
    if (a.length > 0) {
      a[0] = last;
      let i = 0;
      for (;;) {
        const l = 2 * i + 1;
        const r = l + 1;
        let min = i;
        if (l < a.length && this.less(a[l], a[min])) min = l;
        if (r < a.length && this.less(a[r], a[min])) min = r;
        if (min === i) break;
        [a[i], a[min]] = [a[min], a[i]];
        i = min;
      }
    }
    return top;
  }
}
