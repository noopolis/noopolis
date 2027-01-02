export function* observationRows(source: string | Iterable<object | string>): Generator<Record<string, unknown>> {
  for (const row of typeof source === "string" ? source.split("\n") : source) {
    if (typeof row === "string" && !row.trim()) continue;
    const value: unknown = typeof row === "string" ? JSON.parse(row) : row;
    if (value && typeof value === "object" && !Array.isArray(value)) yield value as Record<string, unknown>;
  }
}
