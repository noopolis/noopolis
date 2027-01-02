import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test, type TestContext } from "vitest";
import { gradeHeadlessRun, formatDialogueGrade } from "./headless-grade.ts";

async function fixture(ctx: TestContext) {
  const runDir = await mkdtemp(join(tmpdir(), "noopolis-grade-"));
  ctx.onTestFinished(() => rm(runDir, { recursive: true, force: true }));
  await writeFile(join(runDir, "manifest.json"), JSON.stringify({ runId: "test", simSecondsPerTick: 5 }));
  const dir = join(runDir, "organization/raw/noopolis");
  await mkdir(dir, { recursive: true });
  await writeFile(join(dir, "world.jsonl"), [
    { kind: "say", tick: 1, agent: "a", place: "shop", text: "Ready?" },
    { kind: "hand", tick: 2, agent: "a", place: "shop", item: "milk", to: "b" },
    { kind: "take", tick: 2, agent: "b", place: "shop", item: "milk", from: "a" },
    { kind: "bank", tick: 3, agent: "a", place: "shop", action: "transfer 45 to @b" },
    { kind: "say", tick: 3, agent: "b", place: "shop", text: "Almost." },
    { kind: "post", tick: 4, agent: "b", text: "Open today" },
  ].map((row) => JSON.stringify(row)).join("\n"));
  return runDir;
}

test("read-only deterministic grading with optional output", async (ctx) => {
  const runDir = await fixture(ctx);
  const before = await readdir(runDir, { recursive: true });
  const report = await gradeHeadlessRun({ runDir });
  expect(report.deterministic.questionReplyLagSec.median).toBe(10);
  expect(report.deterministic.utterancesTotal).toBe(2);
  expect(report.deterministic.speakerChanges).toBe(1);
  expect(formatDialogueGrade(report).join(" ")).toMatch(/Legacy dialogue heuristic.*Transcript score.*noopolis eval/u);
  expect(report.judge).toBeUndefined();
  expect(await readdir(runDir, { recursive: true })).toEqual(before);
  const outPath = join(runDir, "grade.json");
  await gradeHeadlessRun({ runDir, outPath });
  expect(JSON.parse(await readFile(outPath, "utf8"))).toEqual(report);
});

test("HTTP judge receives public windows only and fenced scores are validated", async (ctx) => {
  const runDir = await fixture(ctx);
  const dir = join(runDir, "organization/private/noopolis");
  await mkdir(dir, { recursive: true });
  await writeFile(join(dir, "councils.jsonl"), JSON.stringify({ agent: "a", note: "secret thought" }));
  const verdict = {
    embodiedBelief: 4, conversationalFlow: 5, pacingAndTiming: 4, voiceAndDepth: 3, worldCoherence: 4,
    overallScore: 80, bestMoments: ["opening"], worstLines: [{ quote: "Almost.", why: "vague" }], fixes: ["Add detail"],
  };
  let body = "", path = "", auth = "";
  const server = createServer(async (req, res) => {
    path = req.url ?? "";
    auth = req.headers.authorization ?? "";
    for await (const chunk of req) body += String(chunk);
    const content = "\x60\x60\x60json\n" + JSON.stringify(verdict) + "\n\x60\x60\x60";
    res.end(JSON.stringify({ choices: [{ message: { content } }] }));
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  ctx.onTestFinished(() => { server.close(); });
  const address = server.address();
  if (!address || typeof address === "string") throw Error("Missing test port");
  const judge = { endpoint: "http://127.0.0.1:" + address.port + "/v1/", model: "local", apiKey: "test" };
  const result = await gradeHeadlessRun({ runDir, judge });
  expect(result.judge).toEqual(verdict);
  expect(result.deterministic.councilCount).toBe(1);
  expect(path).toBe("/v1/chat/completions");
  expect(auth).toBe("Bearer test");
  expect(body).toContain("Ready?");
  expect(body).toContain("offers milk to b");
  expect(body).toContain("takes milk from a");
  expect(body).toContain("transfers money");
  expect(body).not.toContain("pays for ");
  expect(body).toContain("Open today");
  expect(body).not.toContain("secret thought");
  verdict.embodiedBelief = 6;
  await expect(gradeHeadlessRun({ runDir, judge })).rejects.toThrow("Invalid judge rating");
});

test("a monologue can retain legacy points without claiming to measure a conversation", async ctx => {
  const runDir = await fixture(ctx);
  const path = join(runDir, "organization/raw/noopolis/world.jsonl");
  const speech = (tick: number, text: string) => JSON.stringify({ tick, kind: "say", agent: "a", place: "home", text });
  await writeFile(path, [speech(0, "Where is it?"), speech(2, "There.")].join("\n"));
  const report = await gradeHeadlessRun({ runDir });
  expect(report.deterministic).toMatchObject({ score: 100, speakerChanges: 0 });
  const display = formatDialogueGrade(report).join(" ");
  expect(display).toContain("Insufficient dialogue");
  expect(display).not.toContain("/100");
});
