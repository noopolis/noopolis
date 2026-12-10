// Joins a transit line's stop-to-stop courses (`[progress, x, y, z, heading]` rows) into one circuit, each course
// ending where the next begins. A rail line turns back at its ends on the track it came in on and crosses to its
// other track once it pulls out, as trains do, instead of crabbing across both tracks at the buffer.

const round4 = (v: number): number => Math.round(v * 1e4) / 1e4;
const round6 = (v: number): number => Math.round(v * 1e6) / 1e6;
// Below this cosine between one course's last heading and the next one's first, the line turns back.
const TURN_BACK = -0.5;
// How far (world units) a turned-back rail car runs before it is on its own track again.
const CROSSOVER = 30;

/** Stitches consecutive stop courses so every stop end pose matches the next stop start pose. */
export function stitchCircuitPaths(paths: readonly number[][][], rail = false): void {
  for (let i = 0; i < paths.length; i++) {
    const cur = paths[i]!, following = paths[(i + 1) % paths.length]!;
    const next = following[0]!, last = cur.at(-1)!;
    const headingDelta = Math.cos((last[4] ?? 0) - (next[4] ?? 0));
    if (rail && headingDelta < TURN_BACK) {
      crossOver(following, last);
      last[4] = following[0]![4]!;
      continue;
    }
    if (headingDelta < 0.9999 && cur.length >= 2) {
      const prevProg = cur[cur.length - 2]![0]!;
      const holdProg = prevProg < 0.99 ? 0.99 : round6((prevProg + 1) / 2);
      if (holdProg > prevProg && holdProg < 1) {
        cur.splice(cur.length - 1, 0, [holdProg, last[1]!, last[2]!, last[3]!, last[4]!]);
      }
    }
    last[1] = next[1]!;
    last[2] = next[2]!;
    last[3] = next[3]!;
    last[4] = next[4]!;
  }
}

// The course leaving a line's end starts where the car stands and eases over to its own track along its first
// stretch, its headings following the eased line.
function crossOver(course: number[][], stand: readonly number[]): void {
  const first = course[0]!;
  const shift = [0, stand[1]! - first[1]!, stand[2]! - first[2]!, stand[3]! - first[3]!];
  const run = [0];
  for (let i = 1; i < course.length; i++) {
    run.push(run[i - 1]! + Math.hypot(course[i]![1]! - course[i - 1]![1]!, course[i]![3]! - course[i - 1]![3]!));
  }
  const total = run.at(-1)!, span = Math.min(CROSSOVER, total);
  if (span <= 0) return;
  // Long straight courses have few rows: add one where the crossover ends so it eases over its own span only.
  const end = course.findIndex((_, i) => run[i]! >= span);
  if (end > 0 && run[end]! > span + 0.5) {
    const a = course[end - 1]!, b = course[end]!, f = (span - run[end - 1]!) / (run[end]! - run[end - 1]!);
    course.splice(end, 0, [round6(a[0]! + (b[0]! - a[0]!) * f), ...[1, 2, 3].map(k => round4(a[k]! + (b[k]! - a[k]!) * f)), b[4]!]);
    run.splice(end, 0, span);
  }
  course.forEach((row, i) => {
    const weight = run[i]! >= span ? 0 : (1 + Math.cos((Math.PI * run[i]!) / span)) / 2;
    for (const k of [1, 2, 3]) row[k] = round4(row[k]! + shift[k]! * weight);
  });
  course.forEach((row, i) => {
    if (run[i]! > span) return;
    const a = course[Math.max(0, i - 1)]!, b = course[Math.min(course.length - 1, i + 1)]!;
    if (a !== b) row[4] = round4(Math.atan2(b[3]! - a[3]!, b[1]! - a[1]!));
  });
}
