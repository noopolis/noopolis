// Incremental main-thread JSON parser for large baked city map files so no single JSON.parse task
// exceeds the browser's 50 ms long-task threshold (in offline.html or static-site fetches).

const SMALL_BYTES = 160_000;
const CHUNK_BYTES = 120_000;
const SCAN_CHECK_MASK = 0x1ffff; // Check slice budget every 131,072 chars during scans.

export function yieldMapTask(): Promise<void> {
  const scheduler = (globalThis as { scheduler?: { yield(): Promise<void> } }).scheduler;
  return scheduler?.yield ? scheduler.yield() : new Promise((resolve) => setTimeout(resolve, 0));
}

const skipWs = (s: string, i: number, end: number): number => {
  while (i < end && s.charCodeAt(i) <= 32) i++;
  return i;
};

interface SliceClock {
  started: number;
  readonly budgetMs: number;
  yields: number;
}

async function maybeYield(clock: SliceClock): Promise<void> {
  if (performance.now() - clock.started >= clock.budgetMs) {
    clock.yields++;
    await yieldMapTask();
    clock.started = performance.now();
  }
}

async function findEnd(s: string, start: number, limit: number, clock: SliceClock): Promise<number> {
  const ch = s.charCodeAt(start);
  if (ch === 34) {
    let i = start + 1;
    while (i < limit) {
      const c = s.charCodeAt(i);
      if (c === 92) { i += 2; continue; }
      if (c === 34) return i + 1;
      i++;
      if ((i & SCAN_CHECK_MASK) === 0) await maybeYield(clock);
    }
    return limit;
  }
  if (ch === 123 || ch === 91) {
    // Number arrays occupy most of a page. Skip their digits and separators in native
    // scans, switching to string delimiters while inside a quoted field.
    const structure = /["{}[\]]/g, quoted = /["\\]/g;
    let depth = 1, i = start + 1, inString = false;
    while (i < limit) {
      const chunk = s.slice(i, Math.min(limit, i + SCAN_CHECK_MASK + 1));
      let offset = 0;
      while (offset < chunk.length) {
        const pattern = inString ? quoted : structure;
        pattern.lastIndex = offset;
        if (!pattern.test(chunk)) { offset = chunk.length; break; }
        offset = pattern.lastIndex;
        const c = chunk.charCodeAt(offset - 1);
        if (c === 34) inString = !inString;
        else if (inString) offset++; // Skip the escaped character, even across a chunk boundary.
        else if (c === 123 || c === 91) depth++;
        else if (--depth === 0) return i + offset;
      }
      i += offset;
      if (i < limit) await maybeYield(clock);
    }
    return limit;
  }
  let i = start;
  while (i < limit) {
    const c = s.charCodeAt(i);
    if (c === 44 || c === 125 || c === 93 || c <= 32) break;
    i++;
  }
  return i;
}

async function parsePrimitiveArray(s: string, start: number, end: number, clock: SliceClock): Promise<unknown[]> {
  const out: unknown[] = [];
  let pos = skipWs(s, start + 1, end);
  const innerEnd = end - 1;
  while (pos < innerEnd) {
    await maybeYield(clock);
    const remaining = innerEnd - pos;
    let cut = innerEnd;
    if (remaining > CHUNK_BYTES) {
      const comma = s.indexOf(",", pos + CHUNK_BYTES);
      if (comma !== -1 && comma < innerEnd) cut = comma;
    }
    const piece = JSON.parse("[" + s.slice(pos, cut) + "]") as unknown[];
    for (let i = 0; i < piece.length; i++) out.push(piece[i]);
    pos = cut < innerEnd ? skipWs(s, cut + 1, innerEnd) : innerEnd;
  }
  return out;
}

async function parseGenericArray(s: string, start: number, end: number, clock: SliceClock): Promise<unknown[]> {
  const out: unknown[] = [];
  let pos = skipWs(s, start + 1, end - 1);
  const innerEnd = end - 1;
  let batchStart = -1, batchEnd = -1;
  const flushBatch = async (): Promise<void> => {
    if (batchStart < 0) return;
    await maybeYield(clock);
    const piece = JSON.parse("[" + s.slice(batchStart, batchEnd) + "]") as unknown[];
    for (let i = 0; i < piece.length; i++) out.push(piece[i]);
    batchStart = -1;
    batchEnd = -1;
  };
  while (pos < innerEnd) {
    if (s.charCodeAt(pos) === 44) { pos = skipWs(s, pos + 1, innerEnd); continue; }
    const elemEnd = await findEnd(s, pos, innerEnd, clock);
    if (elemEnd - pos > SMALL_BYTES) {
      await flushBatch();
      out.push(await parseRange(s, pos, elemEnd, clock));
    } else {
      if (batchStart < 0) batchStart = pos;
      batchEnd = elemEnd;
      if (batchEnd - batchStart >= CHUNK_BYTES) await flushBatch();
    }
    pos = skipWs(s, elemEnd, innerEnd);
  }
  await flushBatch();
  return out;
}

async function parseRange(s: string, rawStart: number, rawEnd: number, clock: SliceClock): Promise<unknown> {
  const start = skipWs(s, rawStart, rawEnd);
  let end = rawEnd;
  while (end > start && s.charCodeAt(end - 1) <= 32) end--;
  await maybeYield(clock);
  if (end - start <= SMALL_BYTES) return JSON.parse(s.slice(start, end)) as unknown;

  const ch = s.charCodeAt(start);
  if (ch === 123) {
    const out: Record<string, unknown> = {};
    let pos = skipWs(s, start + 1, end - 1);
    const innerEnd = end - 1;
    while (pos < innerEnd) {
      if (s.charCodeAt(pos) === 44) { pos = skipWs(s, pos + 1, innerEnd); continue; }
      const keyEnd = await findEnd(s, pos, innerEnd, clock);
      const key = JSON.parse(s.slice(pos, keyEnd)) as string;
      const colon = s.indexOf(":", keyEnd);
      const valStart = skipWs(s, colon + 1, innerEnd);
      const valEnd = await findEnd(s, valStart, innerEnd, clock);
      out[key] = await parseRange(s, valStart, valEnd, clock);
      pos = skipWs(s, valEnd, innerEnd);
    }
    return out;
  }
  if (ch === 91) {
    const first = skipWs(s, start + 1, end - 1);
    if (first >= end - 1) return [];
    const fc = s.charCodeAt(first);
    if (fc !== 123 && fc !== 91 && fc !== 34) return parsePrimitiveArray(s, start, end, clock);
    return parseGenericArray(s, start, end, clock);
  }
  return JSON.parse(s.slice(start, end)) as unknown;
}

/** Parses JSON text across <= `sliceMs` macrotask slices so large city maps never block the main thread. */
export async function parseJsonSliced<T>(text: string, sliceMs = 8): Promise<T> {
  if (text.length <= SMALL_BYTES) return JSON.parse(text) as T;
  await yieldMapTask();
  const clock: SliceClock = { started: performance.now(), budgetMs: sliceMs, yields: 0 };
  return (await parseRange(text, 0, text.length, clock)) as T;
}
