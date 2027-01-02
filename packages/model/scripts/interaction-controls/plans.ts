// Count language only. Do not persist transcript excerpts, link a speaker
// to a simulated resident, or infer follow-through from dinner conversation.
import { parseArgs } from "node:util";
import { chime } from "./sources.ts";
import { planCoverage } from "../../src/measure/plan-starts.ts";
import { joinedContributions } from "../../src/measure/phrase-reuse.ts";

const { values } = parseArgs({ options: { reserved: { type: "boolean" } } });
const reports: { id: string; split: string; unit: string; counts: ReturnType<typeof planCoverage> }[] = [];
for (const pooled of [false, true]) {
  let index = 0;
  chime(Boolean(values.reserved), pooled, (id, lines) => {
    const split = index++ < (pooled ? 8 : 2) ? "development" : "check";
    reports.push({ id, split, unit: "segment", counts: planCoverage(lines) });
    if (pooled) return; // Can't join fragments in an unknown room.
    reports.push({ id, split, unit: "located segment", counts: planCoverage(lines) },
      { id, split, unit: "located contribution", counts: planCoverage(joinedContributions(lines)) });
  });
}
const totals = [...new Set(reports.map(r => r.split))].flatMap(split =>
  [...new Set(reports.map(r => r.unit))].map(unit => {
    const total = planCoverage([]);
    const rows = reports.filter(r => r.split === split && r.unit === unit);
    for (const row of rows) {
      for (const key of Object.keys(total) as (keyof typeof total)[]) total[key] += row.counts[key];
    }
    return { split, unit, sessions: rows.length, ...total };
  }));
process.stdout.write(JSON.stringify({ source: "CHiME-6", totals, reports }, null, 2) + "\n");
