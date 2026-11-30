import { test } from "vitest";
import assert from "node:assert/strict";
import { parse } from "yaml";
import { societyPresets, projectFromTemplate } from "../presets/index.js";
import { validateSociety } from "@noopolis/model";
import { projectFiles } from "../simulation/export/index.ts";
import { evianReplay, forecastBrief, setInterests, leadersIn } from "./summit-replay.js";
import { newsWeek, archiveDigests, cutoff, publicBriefs } from "./summit-archive.js";
import { evaluationFiles, overlap, summitRecord } from "./summit-evaluation.js";

const from = (key) => projectFromTemplate(societyPresets.find((p) => p.id === "society-" + key));
test("G7 and G20 are independent editable societies with the countries and union officeholders in their dated rosters", () => {
  const g7 = from("g7-world"),
    g20 = from("g20-world"),
    other = from("g7-world");
  const countries = [
    "Argentina",
    "Australia",
    "Brazil",
    "Canada",
    "China",
    "France",
    "Germany",
    "India",
    "Indonesia",
    "Italy",
    "Japan",
    "Mexico",
    "Russia",
    "Saudi Arabia",
    "South Africa",
    "South Korea",
    "Türkiye",
    "United Kingdom",
    "United States",
  ];
  assert.deepEqual(g20.teams.map((t) => t.name).sort(), [...countries, "African Union", "European Union"].sort());
  assert.deepEqual(
    g7.teams.map((t) => t.name).sort(),
    ["Canada", "France", "Germany", "Italy", "Japan", "United Kingdom", "United States", "European Union"].sort(),
  );
  assert.deepEqual([g7.people.length, g20.people.length], [9, 23]);
  assert.equal(g7.people.find((p) => p.teamIds[0] === "united-kingdom").name, "Andy Burnham");
  assert.deepEqual(
    g20.people.filter((p) => p.teamIds[0] === "african-union").map((p) => p.name),
    ["Évariste Ndayishimiye", "Mahmoud Ali Youssouf"],
  );
  assert.equal(g7.teams.find((t) => t.id === "european-union").leadId, null);
  assert.equal(g7.projectType, "society");
  g7.people[0].name = "Changed";
  assert.notEqual(g7.people[0].name, other.people[0].name);
  for (const s of [g7, g20]) {
    const files = projectFiles(s);
    assert.equal(parse(files.Spawnfile).members.length, s.teams.length);
    assert.equal(parse(files.Simfile).name, s.id);
    assert.match(files["TEAM.md"], /20 October 2026/);
  }
});
test("the archival replay wires the newsroom through each representative and commission to the historical leaders", () => {
  const s = from("evian-newsroom"),
    files = projectFiles(s);
  assert.equal(leadersIn(s).length, 9);
  assert.ok(s.people.some((p) => p.name === "Keir Starmer"));
  assert.ok(!s.people.some((p) => p.name === "Andy Burnham"));
  assert.equal(s.teams.length, 17);
  assert.equal(s.people.length, 27);
  for (const p of leadersIn(s)) {
    const id = p.teamIds[0],
      rep = "sherpa-" + id,
      analyst = "rapporteur-" + id,
      group = s.teams.find((t) => t.id === "commission-" + id);
    assert.equal(group.parentId, id);
    for (const [a, b] of [
      ["wire-editor", rep],
      [rep, analyst],
      [analyst, p.id],
    ])
      assert.ok(s.relations.some((t) => t.from === a && t.to === b));
    assert.deepEqual(Object.keys(p.surfaces.moltnet[0].rooms), ["desk-" + id]);
    assert.ok(files["teams/" + id + "/teams/" + group.id + "/Spawnfile"]);
  }
  assert.deepEqual(
    files["briefing/news.jsonl"]
      .trim()
      .split("\n")
      .map((l) => JSON.parse(l).id),
    newsWeek.map((n) => n.id),
  );
  assert.match(files["agents/archive-reporter/MEMORY.md"], /1308589046/);
  const subject = Object.values(files).join("\n");
  assert.doesNotMatch(subject, /hspmfmlist|international-summits-involving-the-eu|grands-dossiers/);
  for (const r of Object.values(summitRecord)) {
    assert.ok(!subject.includes(r.url));
    assert.ok(!subject.includes(r.text));
  }
});
test("news precedes the cutoff, interests change the forecast, and recorded inputs survive an editable round trip", () => {
  const s = evianReplay(),
    p = leadersIn(s)[0],
    initial = forecastBrief(s, p);
  assert.equal(new Set(newsWeek.map((n) => n.day)).size, 7);
  assert.equal(newsWeek.length, 8);
  assert.deepEqual(Object.keys(archiveDigests), [...new Set(newsWeek.map((n) => n.day))]);
  assert.ok(Object.values(archiveDigests).every((h) => /^[a-f0-9]{32}$/.test(h)));
  assert.ok(newsWeek.every((n) => n.day >= "2026-06-08" && n.day < cutoff));
  assert.ok(Object.values(publicBriefs).every((b) => b.date < cutoff));
  const g = s.teams.find((t) => t.id === "canada");
  g.prompt += "\n## My instructions\n\nKeep the council brief short.\n";
  const analyst = s.people.find((p) => p.id === "rapporteur-canada");
  analyst.seed += "\n## Notes\n\nKeep the trade figures.\n";
  setInterests(s, "canada", ["ai"]);
  const next = forecastBrief(s, p);
  assert.ok(next.themes.includes("ai"));
  assert.notDeepEqual(next.evidence, initial.evidence);
  assert.ok(g.prompt.includes("My instructions"));
  const files = projectFiles(s);
  for (const path of [
    "teams/canada/TEAM.md",
    "teams/canada/teams/commission-canada/TEAM.md",
    "agents/mark-carney/MEMORY.md",
    "agents/sherpa-canada/MEMORY.md",
    "agents/rapporteur-canada/MEMORY.md",
  ]) {
    assert.match(files[path], /Artificial intelligence/);
    assert.equal(files[path].split("## Simulation interests").length, 2);
    assert.doesNotMatch(files[path], /International partnerships · Supply chains/);
  }
  assert.match(files["agents/rapporteur-canada/MEMORY.md"], /Keep the trade figures/);
  s.newsReplay.forecasts[p.id] = { ...next, revealed: false };
  const restored = validateSociety(JSON.parse(JSON.stringify(s)));
  assert.deepEqual(restored.newsReplay.forecasts[p.id], s.newsReplay.forecasts[p.id]);
  const broken = structuredClone(s);
  broken.newsReplay.archive[0].day = cutoff;
  assert.throws(() => validateSociety(broken));
  const invalidLink = structuredClone(s);
  invalidLink.newsReplay.archive[0].url = "data:text/plain,wrong";
  assert.throws(() => validateSociety(invalidLink));
});
test("the evaluation groups separate earlier summits from Évian and keep the answers outside subject inputs", () => {
  const files = evaluationFiles(),
    train = parse(files["train.paideia.yaml"]),
    testSet = parse(files["test.paideia.yaml"]);
  assert.equal(train.records.length, 6);
  assert.equal(testSet.records.length, 9);
  assert.deepEqual(train.checks, testSet.checks);
  assert.deepEqual([...new Set(train.records.map((r) => r.group))].sort(), [
    "apulia-2024",
    "hiroshima-2023",
    "kananaskis-2025",
  ]);
  assert.deepEqual([...new Set(testSet.records.map((r) => r.group))], ["evian-2026"]);
  const inputs = files["test.inputs.jsonl"];
  for (const r of Object.values(summitRecord)) {
    assert.ok(!inputs.includes(r.text));
    assert.ok(!inputs.includes(r.url));
    assert.ok(r.date >= cutoff);
  }
  assert.ok(testSet.records.every((r) => r.input.prompt.includes("1308589046")));
  assert.deepEqual(overlap(["ai", "trade"], ["ai", "energy"]), { hits: 1, expected: 2, f1: 0.5 });
});
