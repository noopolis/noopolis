// One paired comparison. Read the actual saved controls, then check against the current mechanics.
import assert from "node:assert/strict";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import {
  indexRumorReplay, parseRumorConfig, parseRumorReplay, replayAt, rumorClock, rumorCurves, rumorEncounters,
  rumorEventHash, rumorHash, runRumor, RUMOR_TICK_MINUTES, RUMOR_WARNING, type RumorConfig, type RumorCurves, RumorWorld,
} from "@noopolis/model";
import { ledgerEvents } from "./rumor-batch.ts";

interface Series { label: string; curves: RumorCurves; hash: string }
const read = async (dir: string, file: string): Promise<unknown> => JSON.parse(await readFile(path.join(dir, file), "utf8"));

function contacts(world: RumorWorld): string {
  const { building, schedule, seed } = world;
  return rumorHash([building, [...schedule.place], schedule.meals, schedule.checks,
    Array.from({ length: world.ticks }, (_, tick) => rumorEncounters(building, schedule, tick, seed))]);
}

async function series(dir: string, config: RumorConfig, seed: string, label: string): Promise<Series> {
  const replay = parseRumorReplay(await read(dir, "replay.json")), index = indexRumorReplay(replay);
  assert.deepEqual(replay.condition, { k: config.k, chat: config.chat });
  assert.equal(replay.seed, seed);
  const events = await ledgerEvents(path.join(dir, "sim")), hash = rumorEventHash(events);
  assert.equal(hash, replay.eventSha256);
  assert.equal(rumorEventHash(replay.events), rumorEventHash(events.filter((e) => e.kind !== "rumor.move")));
  const curves = rumorCurves(events, index.people, replay.ticks, Math.round(config.repeatHours * 60 / RUMOR_TICK_MINUTES));
  for (let t = 0; t < replay.ticks; t++) {
    const m = replayAt(index, t);
    assert.deepEqual([m.heard, m.repeating], [curves.heard[t], curves.repeating[t]]);
  }
  return { label, curves, hash };
}

export async function compareRumor(run: string, baseline: string, out: string): Promise<void> {
  const receipt = await read(run, "receipt.json") as { config: unknown; seed: string; event_sha256: string };
  const config = parseRumorConfig(receipt.config), seed = receipt.seed;
  assert.equal(config.k, "recorded");
  assert.match(seed, /^[a-zA-Z0-9_-]+$/u);
  const model = await series(run, config, seed, "LLM"), lines = [model];
  assert.equal(model.hash, receipt.event_sha256);
  const replay = parseRumorReplay(await read(run, "replay.json"));
  const contactHash = contacts(new RumorWorld(config, seed));
  for (const k of [1, 2]) {
    const dir = path.join(baseline, `k${k}-${config.chat}`, seed);
    const control = await series(dir, { ...config, k }, seed, `k = ${k}`);
    const direct = runRumor({ ...config, k }, seed);
    assert.equal(rumorEventHash(direct.events), control.hash);
    assert.equal(contacts(direct.world), contactHash);
    assert.deepEqual(parseRumorReplay(await read(dir, "replay.json")).frames, replay.frames);
    lines.push(control);
  }
  await mkdir(out, { recursive: true });
  const result = lines.map(({ label, curves: c, hash }) => {
    const half = c.heard.findIndex((h) => h >= c.people / 2), peak = Math.max(...c.repeating);
    return { label, hash, half: half < 0 ? null : rumorClock(half), heard: c.heard.at(-1), peak,
      peakAt: rumorClock(c.repeating.indexOf(peak)), empty: c.shelvesEmpty < 0 ? null : rumorClock(c.shelvesEmpty) };
  });
  const data = { warning: RUMOR_WARNING, chat: config.chat, seed, contactHash, ticks: replay.ticks, result };
  await writeFile(path.join(out, "comparison.json"), JSON.stringify(data, null, 2) + "\n");
  const rows = ["tick,clock,llm_heard,llm_repeating,k1_heard,k1_repeating,k2_heard,k2_repeating"];
  for (let t = 0; t < replay.ticks; t++) rows.push([t, rumorClock(t), ...lines.flatMap(({ curves }) => [curves.heard[t], curves.repeating[t]])].join(","));
  await writeFile(path.join(out, "paired.csv"), rows.join("\n") + "\n");
  await writeFile(path.join(out, "curves.html"), pairedChart(lines, config.chat, seed));
  console.log(data);
}

export function pairedChart(lines: Series[], chat: RumorConfig["chat"], seed: string): string {
  const { heard, people } = lines[0]?.curves ?? { heard: [], people: 0 };
  const count = heard.length, hours = count * RUMOR_TICK_MINUTES / 60;
  const paired = lines.filter(({ curves }, i) => i && (["heard", "repeating"] as const).every((field) => {
    return curves[field].every((v, t) => v === lines[0]?.curves[field][t]);
  }));
  const note = paired.map(({ label }) => `LLM and ${label} overlap at all ${count} ticks on both charts.`).join(" ");
  const panel = (key: "heard" | "repeating", title: string): string => {
    const y = (v: number): number => 166 - 154 * v / people;
    const series = lines.map(({ curves }, i) => {
      let d = `M0,${y(curves[key][0] ?? 0)}`;
      curves[key].forEach((value, t, a) => {
        if (t && value !== a[t - 1]) d += `H${(t * 640 / count).toFixed(2)}V${y(value).toFixed(2)}`;
      });
      return `<path class="s${i}" d="${d}H640" fill="none" stroke="currentColor" stroke-width="${i ? 2 : 4}" vector-effect="non-scaling-stroke"/>`;
    });
    return `<h3>${title}</h3><div class="plot">
      ${[people, people / 2, 0].map((n) => `<div class="rule" style="top:${y(n)}px"><span>${n}</span></div>`).join("")}
      ${[0, 1, 2, 3, 4].map((n) => `<span class="time" style="left:${25 * n}%">${hours * n / 4}h</span>`).join("")}
      <svg viewBox="0 0 640 178" preserveAspectRatio="none" role="img" aria-label="${title} per five minutes">${series.join("")}</svg>
      <div class="marker"></div></div>`;
  };
  assert.match(seed, /^[a-zA-Z0-9_-]+$/u);
  return `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Palacio Raggio | ${chat} | ${seed}</title><style>
body{margin:0;color:var(--foreground,#20282c);font:14px/1.45 var(--font-sans,system-ui)}
main{max-width:920px;margin:auto}header,.legend,footer{display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:6px}
header{font-weight:600}small,footer,.time,.rule span{color:var(--muted-foreground,#78858f);font-size:12px}
h3{font-size:14px;margin:12px 0 0}.plot{height:194px;position:relative;margin:0 18px 0 28px}
.rule{position:absolute;width:100%;border-top:1px solid var(--border,#d6dbdf)}.rule span{position:absolute;right:calc(100% + 8px);top:-10px}
.time{position:absolute;top:172px;transform:translateX(-50%)}svg{position:relative;width:100%;height:178px;display:block}
.s0{color:var(--chart-1,#0e8986)}.s1{color:var(--chart-2,#bd6412)}.s2{color:var(--chart-3,#7357b5)}
path.s1{stroke-dasharray:8 3}path.s2{stroke-dasharray:3 3}.legend{justify-content:flex-start;gap:20px;margin-top:8px;font-weight:600}
.legend span:before{content:"";display:inline-block;width:22px;border-top:3px solid;margin:0 6px 4px 0}
.legend .s1:before{border-top-style:dashed}.legend .s2:before{border-top-style:dotted}
.marker{position:absolute;top:12px;bottom:28px;border-left:1px solid var(--foreground,#40484b);opacity:.48;pointer-events:none}
input{display:block;width:calc(100% - 34px);margin:7px 0 8px 20px;accent-color:var(--chart-1,#0e8986)}
table{font:inherit;width:100%;border-collapse:collapse;font-variant-numeric:tabular-nums}th,td{text-align:right;padding:4px 0;border-bottom:1px solid var(--border,#d6dbdf)}
th:first-child{text-align:left}footer{margin-top:9px}
</style><main><header>Palacio Raggio · ${chat} · ${seed}<small>${people} residents · Wed 07:00 start</small></header>
<div class="legend">${lines.map(({ label }, i) => `<span class="s${i}">${label}</span>`).join("")}</div>
${note ? `<small>${note}</small>` : ""}
${panel("heard", "Heard the rumor")}${panel("repeating", "Currently repeating")}
<input aria-label="Five-minute tick" type="range" min="0" max="${count - 1}" value="${Math.min(72, count - 1)}">
<table><thead><tr><th id="when"></th>${lines.map(({ label }) => `<th>${label}</th>`).join("")}</tr></thead>
<tbody><tr><th>Heard</th><td></td><td></td><td></td></tr><tr><th>Repeating</th><td></td><td></td><td></td></tr></tbody></table>
<footer>${RUMOR_WARNING}</footer></main>
<script>
const data=${JSON.stringify(lines.map((l) => [l.curves.heard, l.curves.repeating]))};
const times=${JSON.stringify(heard.map((_, t) => rumorClock(t)))}, range=document.querySelector("input");
function update(){
 const t=+range.value;
 document.querySelector("#when").textContent=times[t];
 document.querySelectorAll(".marker").forEach(m=>m.style.left=(100*t/times.length)+"%");
 document.querySelectorAll("td").forEach((td,i)=>td.textContent=data[i%3][Math.floor(i/3)][t]);
}
range.oninput=update;
document.querySelectorAll(".plot").forEach(p=>p.onpointermove=e=>{
 const r=p.getBoundingClientRect();range.value=Math.floor((e.clientX-r.left)*times.length/r.width);update();
});
update();
</script></html>`;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { values } = parseArgs({ options: { run: { type: "string" }, baseline: { type: "string" }, out: { type: "string" } } });
  if (!values.run || !values.baseline || !values.out) throw new Error("Supply --run, --baseline and --out.");
  await compareRumor(values.run, values.baseline, values.out);
}
