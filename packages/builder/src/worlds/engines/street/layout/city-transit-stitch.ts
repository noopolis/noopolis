// Joins a transit line's stop-to-stop courses (`[progress, x, y, z, heading]` rows) into one circuit, each course
// ending where the next begins. A rail line turns back at its ends: its trains cross over to the track they leave on
// along the last stretch before the platform, as at a terminus crossover, instead of crabbing across both tracks at
// the buffer.

const round4 = (v: number): number => Math.round(v * 1e4) / 1e4;
const round6 = (v: number): number => Math.round(v * 1e6) / 1e6;
// Below this cosine between one course's last heading and the next one's first, the line turns back.
const TURN_BACK = -0.5;
// How far (world units) before the platform a turning-back rail car starts crossing over.
const CROSSOVER = 30;

/** Stitches consecutive stop courses so every stop end pose matches the next stop start pose. */
export function stitchCircuitPaths(paths: readonly number[][][], rail = false): void {
  for (let i = 0; i < paths.length; i++) {
    const cur = paths[i]!;
    const next = paths[(i + 1) % paths.length]![0]!;
    const last = cur.at(-1)!;
    const headingDelta = Math.cos((last[4] ?? 0) - (next[4] ?? 0));
    if (rail && headingDelta < TURN_BACK) crossOver(cur, next);
    else if (headingDelta < 0.9999 && cur.length >= 2) {
      const prevProg = cur[cur.length - 2]![0]!;
      const holdProg = prevProg < 0.99 ? 0.99 : round6((prevProg + 1) / 2);
      if (holdProg > prevProg && holdProg < 1) {
        cur.splice(cur.length - 1, 0, [holdProg, last[1]!, last[2]!, last[3]!, last[4]!]);
      }
    }
  }
  // A short crossover can change its departure heading. Join only once every heading is final.
  for (const [i, cur] of paths.entries()) {
    const next = paths[(i + 1) % paths.length]![0]!;
    const end = cur.at(-1)!;
    end[1] = next[1]!;
    end[2] = next[2]!;
    end[3] = next[3]!;
    end[4] = next[4]!;
  }
}

// Eases the end of a course over to where the next one starts, along its last stretch, headings following.
function crossOver(course: number[][], to: readonly number[]): void {
  const last = course.at(-1)!;
  const shift = [0, to[1]! - last[1]!, to[2]! - last[2]!, to[3]! - last[3]!];
  // How far each row lies before the course's end.
  const left = course.map(() => 0);
  for (let i = course.length - 2; i >= 0; i--) {
    left[i] = left[i + 1]! + Math.hypot(course[i + 1]![1]! - course[i]![1]!, course[i + 1]![3]! - course[i]![3]!);
  }
  const span = Math.min(CROSSOVER, left[0]!);
  if (span <= 0) return;
  // Long straight courses have few rows: add one where the crossover starts so it eases over its own span only.
  const start = course.findLastIndex((_, i) => left[i]! >= span);
  if (start >= 0 && start < course.length - 1 && left[start]! > span + 0.5) {
    const a = course[start]!, b = course[start + 1]!, f = (left[start]! - span) / (left[start]! - left[start + 1]!);
    course.splice(start + 1, 0, [round6(a[0]! + (b[0]! - a[0]!) * f), ...[1, 2, 3].map(k => round4(a[k]! + (b[k]! - a[k]!) * f)), a[4]!]);
    left.splice(start + 1, 0, span);
  }
  course.forEach((row, i) => {
    const weight = left[i]! >= span ? 0 : (1 + Math.cos((Math.PI * left[i]!) / span)) / 2;
    for (const k of [1, 2, 3]) row[k] = round4(row[k]! + shift[k]! * weight);
  });
  course.forEach((row, i) => {
    if (left[i]! > span) return;
    const a = course[Math.max(0, i - 1)]!, b = course[Math.min(course.length - 1, i + 1)]!;
    if (a !== b) row[4] = round4(Math.atan2(b[3]! - a[3]!, b[1]! - a[1]!));
  });
}

// Check the generated service before publishing any routes, vehicles or stop metadata for it.
export function validTransitCircuit(stops: readonly { id: string; dwell_ticks: number; travel_ticks: number; path: number[][] }[]): boolean {
  if (stops.length < 2 || new Set(stops.map(stop => stop.id)).size !== stops.length) return false;
  return stops.every((stop, i) => {
    const path = stop.path, next = stops[(i + 1) % stops.length]!.path[0];
    const end = path.at(-1);
    return !!next && !!end && path.length >= 2 && path[0]![0] === 0 && end[0] === 1 &&
      [stop.travel_ticks, stop.dwell_ticks].every(ticks => Number.isSafeInteger(ticks) && ticks > 0) &&
      path.every((row, j) => row.length === 5 && row.every(Number.isFinite) && (!j || row[0]! > path[j - 1]![0]!)) &&
      end.slice(1).every((value, j) => value === next[j + 1]);
  });
}
