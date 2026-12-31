// Noopolis local diagnostic. Retain timing and anonymized speaker labels in memory only.
// See docs/interaction-calibration.md for the sources, attributions, exclusions, and intended scope.
import type { ContextLine } from "../../src/measure/reply-pairs.ts";
import { spokenWords } from "../../src/measure/conversation-timing.ts";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";

export type Interval = { speaker: string; room: string; start: number; end: number; words?: number };
export type Session = { id: string; source: "Ameresco" | "CHiME-6"; intervals: Interval[]; excluded: number };
const selectedBA = [
  "001_03_19",
  "002_03_20",
  "003_04_20",
  "004_03_21",
  "010_04_20",
  "013_05_20",
  "020_03_21",
  "021_05_21",
  "023_04_21",
  "24_05_21",
];
const reservedBA = ["025_04_21", "070_04_21", "071_04_21", "072_04_21", "073_04_22"];

function ameresco(code: string): Session {
  const id = "BUE_" + code;
  const page = load("https://corpusameresco.org/conversacion/" + id).toString("utf8");
  const intervals: Interval[] = [];
  // Published interventions, NOT individual fragments from an ELAN speaker tier.
  // Keep all speaker-labelled interventions, including brief nonlexical vocalizations.
  for (const m of page.matchAll(/<li id="i(\d+)" data-h="([^"]+)" data-ini="(\d+)" data-fin="(\d+)"/g)) {
    assert.equal(Number(m[1]), intervals.length + 1, id);
    const speaker = m[2];
    assert(speaker && /^[A-Za-z]+$/.test(speaker), id);
    intervals.push({ speaker, start: Number(m[3]), end: Number(m[4]), room: "channel" });
  }
  assert(intervals.length > 10, id);
  assert.equal(intervals.length, page.split('data-ini="').length - 1, id);
  return { id, source: "Ameresco", intervals, excluded: 0 };
}
function millis(s: unknown): number {
  assert(typeof s === "string" && /^\d+:\d+:\d+\.\d+$/.test(s));
  const [h, m, sec] = s.split(":");
  return Math.round((Number(h) * 3600 + Number(m) * 60 + Number(sec)) * 1000);
}
const extraDev = ["S03", "S05", "S07", "S12", "S16", "S18", "S20", "S23"];
const extraCheck = ["S04", "S06", "S08", "S13", "S17", "S19", "S22", "S24"];

/** Keep the order of actual word onsets when reducing the clock to the
 * simulation grid. Preserve annotation order for exact ties. The alternate
 * ordering reproduces older controls that sorted only after rounding. */
export function secondGrid(milliseconds: readonly ContextLine[], annotationTies = false) {
  const key = (start: number) => annotationTies ? Math.floor(start / 1000) : start;
  return milliseconds.toSorted((a, b) => key(a.start) - key(b.start)).map(r => ({ ...r, start: Math.floor(r.start / 1000) }));
}

export function chime(reserved: boolean, lengthOnly = false, compare?: (id: string, lines: readonly ContextLine[]) => void,
  annotationTies = false): Session[] {
  const archive = load(
    "https://huggingface.co/datasets/chimechallenge/chime6/resolve/main/data/CHiME6_transcriptions.tar.gz",
  );
  const selected = lengthOnly ? [...extraDev, ...(reserved ? extraCheck : [])] : ["S02", "S09", ...(reserved ? ["S01", "S21"] : [])];
  return selected.map((id) => {
    const split = lengthOnly ? "train" : id === "S02" || id === "S09" ? "dev" : "eval";
    const name = "CHiME6_transcriptions/transcriptions/transcriptions/" + split + "/" + id + ".json";
    const data: unknown = JSON.parse(
      execFileSync("tar", ["-xOzf", "-", name], { input: archive, maxBuffer: 8_000_000, encoding: "utf8" }),
    );
    assert(Array.isArray(data), id);
    const intervals: Interval[] = [], lines: ContextLine[] = [];
    for (const item of data as unknown[]) {
      assert(item && typeof item === "object");
      const r = item as Record<string, unknown>;
      assert(
        r.session_id === id &&
          (lengthOnly || typeof r.location === "string") &&
          typeof r.words === "string" &&
          typeof r.speaker === "string",
      );
      const text = r.words.replace(/\[[^\]]*\]/g, "");
      const words = spokenWords(text);
      if (!words) continue;
      const point = { speaker: r.speaker, room: lengthOnly ? "unknown" : String(r.location), start: millis(r.start_time) };
      if (compare) lines.push({ ...point, text });
      intervals.push({ ...point, end: millis(r.end_time), words });
    }
    compare?.(id, secondGrid(lines, annotationTies));
    return { id, source: "CHiME-6", intervals, excluded: data.length - intervals.length };
  });
}
export function sessions(reserved: boolean) {
  const [a, b, ...test] = chime(reserved);
  assert(a && b);
  return {
    development: [...selectedBA.map(ameresco), a, b],
    holdout: reserved ? [...reservedBA.map(ameresco), ...test] : [],
  };
}

// Each retry has an independent buffer to avoid combining a partial response with a full one.
export function load(url: string, max = 10_000_000) {
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      return execFileSync(
        "curl",
        [
          "--proto",
          "=https",
          "--proto-redir",
          "=https",
          "--max-time",
          max >= 30_000_000 ? "230" : "60",
          "--connect-timeout",
          "15",
          "--max-filesize",
          String(max),
          "-fsSL",
          url,
        ],
        { maxBuffer: max + 1_000_000 },
      );
    } catch {
      console.error("Download failed on attempt", attempt, "for", url);
    }
  }
  throw Error("Could not read " + url);
}
