// Optional local research control. Only aggregate results leave this script.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { parseArgs } from "node:util";
import { handlingTimes, type Placement } from "../../src/measure/handling-time.ts";
import { load } from "./sources.ts";

// EPIC-KITCHENS-100 annotations by Damen et al., CC BY-NC 4.0. See docs/interaction-calibration.md.
// Use the standard CSV parser to handle quoted commas and embedded line breaks in other columns.
const root = "https://raw.githubusercontent.com/epic-kitchens/epic-kitchens-100-annotations/ea8b40457a400c3fffa1c7f406ef3dc169cc2522/";
const columns = `import csv,io,sys
reader=csv.DictReader(io.TextIOWrapper(sys.stdin.buffer, encoding='utf-8-sig', newline=''),strict=True)
for r in reader:
    assert None not in r and r["all_noun_classes"] is not None
    if r["verb_class"] in ("0","1","60"):
        print(*[r[k] for k in ["participant_id","video_id","start_timestamp","stop_timestamp","verb_class","noun_class"]],int(r["noun"]=="water"),int(r["noun"] in ("coffee","tea","mate")),sep="\\t")
`;

function millis(value: string) {
  assert(/^\d+:\d{2}:\d{2}\.\d+$/.test(value));
  const [h, m, s] = value.split(":").map(Number);
  assert(h !== undefined && m !== undefined && s !== undefined && m < 60 && s < 60);
  return Math.round(1000 * (3600 * h + 60 * m + s));
}

function read(split: "train" | "validation") {
  const source = load(root + "EPIC_100_" + split + ".csv", 20_000_000);
  const output = execFileSync("python3", ["-c", columns], { input: source, encoding: "utf8", maxBuffer: 8_000_000 });
  return output.trim().split("\n").map(row => {
    const [person, agent, begin, finish, verb, item, water, named] = row.split("\t");
    assert(person && /^P\d+$/.test(person) && agent && agent.startsWith(person + "_") && begin && finish);
    assert((verb === "0" || verb === "1" || verb === "60") && item && /^\d+$/.test(item));
    const start = millis(begin), end = millis(finish);
    const base = { person, agent, start, end, item };
    if (verb === "60") return { ...base, kind: "drink" as const, water: water === "1", named: named === "1" };
    return { ...base, kind: verb === "0" ? "take" as const : "put" as const };
  });
}
type Move = ReturnType<typeof read>[number];

// Class 60 spans a labelled action. It need not cover an entire serving.
function drinking(input: readonly Move[]) {
  const episodes = input.filter(x => x.kind === "drink").filter(x => x.end > x.start);
  const ms = episodes.map(e => e.end - e.start).sort((a, b) => a - b);
  const bins = [1, 2, 5, 10].map(seconds => ms.filter(x => x <= seconds * 1000).length);
  return { n: episodes.length, people: new Set(episodes.map(x => x.person)).size, videos: new Set(episodes.map(x => x.agent)).size,
    water: episodes.filter(x => x.water).length, teaCoffeeMate: episodes.filter(x => x.named).length,
    atMost1_2_5_10Seconds: bins, percentilesMs: [10, 50, 90].map(p => ms[Math.floor(p * ms.length / 100)] ?? null) };
}

function stats(entries: readonly Move[]) {
  const input = entries.filter(e => e.kind !== "drink");
  const lines = input.filter(x => x.end > x.start);
  assert(lines.length > 1000);
  function at(which: "start" | "end", offsetMs: number) {
    const { events, bins, histogram, groups } = handlingTimes(lines.map((e): Placement => ({
      agent: e.agent, item: e.item, kind: e.kind, t: (e[which] + offsetMs) / 1000,
    })));
    assert.equal(events, Object.entries(histogram).reduce((sum, [n, count]) => sum + Number(n) * count, 0));
    const high = groups.filter(x => x.bucket.length >= 3);
    return { which, offsetMs, bins, histogram, mixed: groups.filter(x => x.mixed).length,
      sameNounClass: groups.filter(x => x.sameLabel).length,
      highMixed: high.filter(x => x.mixed).length, highSameNounClass: high.filter(x => x.sameLabel).length };
  }
  const durations = (kind: "take" | "put") => {
    const ms = lines.filter(x => x.kind === kind).map(x => x.end - x.start).sort((a, b) => a - b);
    return { n: ms.length, percentilesMs: [10, 50, 90].map(p => ms[Math.floor(p * ms.length / 100)]) };
  };
  return { drink: drinking(entries), people: new Set(lines.map(x => x.person)).size, videos: new Set(lines.map(x => x.agent)).size,
    excluded: input.length - lines.length, moves: lines.length, take: durations("take"), put: durations("put"),
    boundaries: [at("start", 0), at("end", 0), at("start", 500), at("end", 500)] };
}

const { values } = parseArgs({ options: { reserved: { type: "boolean" } } });
// Many people appear in both official video splits. Group all their clips together.
const training = read("train"), validation = read("validation");
const trainingIds = new Set(training.map(x => x.person)), validationIds = new Set(validation.map(x => x.person));
const check = (x: Move) => Number(x.person.slice(1)) % 2 === 0;
const all = [...training, ...validation], development = all.filter(x => !check(x)), even = all.filter(check);
const oddIds = new Set(development.map(x => x.person));
assert(even.every(x => !oddIds.has(x.person)));
console.log(JSON.stringify({ source: "EPIC-KITCHENS-100", officialOverlap: [...trainingIds].filter(x => validationIds.has(x)).length,
  odd: stats(development), ...(values.reserved && { even: stats(even) }) }, null, 2));
