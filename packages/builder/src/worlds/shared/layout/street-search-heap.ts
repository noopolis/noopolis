// A binary min-heap of node indices by cost (and optional first-insertion order, for exact queue-scan
// equivalence), kept in flat typed arrays so a city-wide search allocates nothing per step. Stale entries are
// skipped by the caller.
export class IndexHeap {
  private nodes: Int32Array;
  private costs: Float64Array;
  private orders: Int32Array;
  private size = 0;
  private readonly ordered: boolean;
  // The cost the last pop returned with its node.
  popped = Infinity;
  constructor(ordered: boolean, capacity: number) {
    this.ordered = ordered;
    const room = Math.max(16, capacity);
    this.nodes = new Int32Array(room);
    this.costs = new Float64Array(room);
    this.orders = new Int32Array(room);
  }
  private less(a: number, b: number): boolean {
    const ca = this.costs[a]!, cb = this.costs[b]!;
    return ca < cb || (this.ordered && ca === cb && this.orders[a]! < this.orders[b]!);
  }
  private swap(a: number, b: number): void {
    const { nodes, costs, orders } = this;
    const n = nodes[a]!, c = costs[a]!, o = orders[a]!;
    nodes[a] = nodes[b]!; costs[a] = costs[b]!; orders[a] = orders[b]!;
    nodes[b] = n; costs[b] = c; orders[b] = o;
  }
  push(node: number, cost: number, order = 0): void {
    if (this.size === this.nodes.length) this.grow();
    let i = this.size++;
    this.nodes[i] = node; this.costs[i] = cost; this.orders[i] = order;
    while (i > 0) {
      const parent = (i - 1) >> 1;
      if (!this.less(i, parent)) break;
      this.swap(i, parent);
      i = parent;
    }
  }
  // The cheapest node's index, or -1 when empty; its cost is left in `popped`.
  pop(): number {
    if (!this.size) return -1;
    const top = this.nodes[0]!;
    this.popped = this.costs[0]!;
    const last = --this.size;
    if (!last) return top;
    this.nodes[0] = this.nodes[last]!; this.costs[0] = this.costs[last]!; this.orders[0] = this.orders[last]!;
    for (let i = 0; ;) {
      const l = 2 * i + 1, r = l + 1;
      let least = i;
      if (l < last && this.less(l, least)) least = l;
      if (r < last && this.less(r, least)) least = r;
      if (least === i) break;
      this.swap(least, i);
      i = least;
    }
    return top;
  }
  private grow(): void {
    const room = this.nodes.length * 2;
    const nodes = new Int32Array(room), costs = new Float64Array(room), orders = new Int32Array(room);
    nodes.set(this.nodes); costs.set(this.costs); orders.set(this.orders);
    this.nodes = nodes; this.costs = costs; this.orders = orders;
  }
}
