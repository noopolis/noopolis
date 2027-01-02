const PACE = 800;

// Maps each item, pausing every `pace` items.
export function* paced<T, U>(items: Iterable<T>, map: (item: T, index: number) => U, pace = PACE): Generator<void, U[], void> {
  const out: U[] = [];
  for (const item of items) {
    out.push(map(item, out.length));
    if (out.length % pace === 0) yield;
  }
  return out;
}

