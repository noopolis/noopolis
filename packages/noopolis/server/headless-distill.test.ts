import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { test, vi, type TestContext } from "vitest";
import { main, parseExtractArgs } from "../bin/noopolis.ts";
import {
  assignLineageSplit, evaluateStudentFidelity, extractDistillationDataset, projectStudentPrompt,
  STUDENT_MAX_HEARD, STUDENT_MAX_SYSTEM_CHARS, STUDENT_MAX_USER_CHARS,
  type DistillManifest, type DpoRecord, type SftRecord,
} from "./headless-distill.ts";
import { runHeadlessSociety } from "./headless-run.ts";

async function scratch(t: TestContext): Promise<string> {
  const dir = await mkdtemp(path.join(tmpdir(), "noopolis-distill-"));
  t.onTestFinished(() => rm(dir, { recursive: true, force: true }));
  return dir;
}

async function readJsonl<T>(file: string): Promise<T[]> {
  const text = await readFile(file, "utf8");
  return text.trim() ? text.trim().split("\n").map((line) => JSON.parse(line) as T) : [];
}

async function verifyManifest(outDir: string, manifest: DistillManifest): Promise<void> {
  assert.deepEqual(JSON.parse(await readFile(path.join(outDir, "distill-manifest.json"), "utf8")), manifest);
  assert.equal(manifest.schema, "noopolis.distill-dataset.v1");
  assert.equal(manifest.files.length, 6);
  for (const file of manifest.files) {
    const bytes = await readFile(path.join(outDir, file.path));
    assert.equal(file.bytes, bytes.length, file.path);
    assert.equal(file.sha256, createHash("sha256").update(bytes).digest("hex"), file.path);
    assert.equal(file.rows, bytes.toString("utf8").trim() ? bytes.toString("utf8").trim().split("\n").length : 0, file.path);
  }
}

async function seedRun(root: string, name: string, manifest: Record<string, unknown>,
  opts: { calls?: object[]; councils?: object[]; rawFiles?: Record<string, object>; privateName?: string; privateRunId?: string } = {}) {
  const runDir = path.join(root, name), privDir = path.join(root, opts.privateName ?? name + ".private");
  await mkdir(runDir, { recursive: true });
  await writeFile(path.join(runDir, "manifest.json"), JSON.stringify(manifest, null, 2));
  await mkdir(path.join(privDir, "organization/private/noopolis"), { recursive: true });
  const digests: { path: string; bytes: number; sha256: string }[] = [];
  const writePriv = async (rel: string, text: string): Promise<void> => {
    const full = path.join(privDir, rel);
    await mkdir(path.dirname(full), { recursive: true });
    await writeFile(full, text);
    digests.push({ path: rel, bytes: Buffer.byteLength(text), sha256: createHash("sha256").update(text).digest("hex") });
  };
  if (opts.calls) await writePriv("organization/private/noopolis/calls.jsonl", opts.calls.map((r) => JSON.stringify(r)).join("\n") + "\n");
  if (opts.councils) await writePriv("organization/private/noopolis/councils.jsonl", opts.councils.map((r) => JSON.stringify(r)).join("\n") + "\n");
  for (const [rel, body] of Object.entries(opts.rawFiles ?? {})) await writePriv(rel, JSON.stringify(body, null, 2));
  const runId = opts.privateRunId ?? (typeof manifest.runId === "string" ? manifest.runId : path.basename(runDir));
  await writeFile(path.join(privDir, "private-manifest.json"), JSON.stringify({ schema: "noopolis.headless-private.v1", runId, files: digests }, null, 2));
  return { runDir, privDir };
}

test("extracts SFT and DPO end-to-end from a real runHeadlessSociety run and guards non-empty outDir", async (t) => {
  const root = await scratch(t);
  const run = await runHeadlessSociety({
    target: "society/scene-covid-couple", model: { kind: "test" },
    startMinute: 560, ticks: 15, simSecondsPerTick: 60, beatTicks: 3, seed: "distill-e2e-seed", outDir: path.join(root, "runs/live"), includePrivate: true,
  });
  assert.ok(run.privateDir);
  const datasetDir = path.join(root, "dataset");
  const { manifest } = await extractDistillationDataset({ runDirs: [run.outDir], outDir: datasetDir, valRatio: 0, testRatio: 0 });
  await verifyManifest(datasetDir, manifest);
  assert.ok(manifest.counts.sft.train > 0 && manifest.counts.dpo.council_arbitration > 0);
  const sft = await readJsonl<SftRecord>(path.join(datasetDir, "sft.train.jsonl"));
  for (const row of sft) {
    assert.deepEqual(row.trainableRoles, ["assistant"]);
    assert.deepEqual(row.lossMask, [0, 0, 1]);
    assert.equal(row.metadata.runId, "live");
    assert.equal(row.metadata.lineageId, "distill-e2e-seed");
    assert.ok((row.messages[0]?.content.length ?? 0) <= STUDENT_MAX_SYSTEM_CHARS);
    assert.ok((row.messages[1]?.content.length ?? 0) <= STUDENT_MAX_USER_CHARS);
  }
  await assert.rejects(extractDistillationDataset({ runDirs: [run.outDir], outDir: datasetDir }), /empty output directory/);
  const preCreated = path.join(root, "precreated-empty");
  await mkdir(preCreated);
  const second = await extractDistillationDataset({ runDirs: [run.outDir], outDir: preCreated, valRatio: 0, testRatio: 0 });
  assert.equal(second.manifest.counts.sft.total, manifest.counts.sft.total);
}, 60000);

test("projectStudentPrompt compacts verbose teacher prompts to 6 heard turns and bounded student framing", () => {
  const heard = Array.from({ length: 14 }, (_, i) => `Maya: Turn ${i + 1} about groceries and work.`);
  const system = "You are Nico, musician. " + "Extra backstory detail. ".repeat(40)
    + " Speak naturally out loud to Maya in 2-4 natural sentences, weaving in recalled memories (a brief story or concrete detail is welcome).";
  const user = "It is 09:00 at Home, with Maya.\nWhat was said so far:\n" + heard.join("\n") + "\n\nYour inner voices:\nPersona: Be warm.\n\nFOLLOW:";
  const projected = projectStudentPrompt({ system, user, purpose: "council", agent: "nico", part: "Nico decides" });
  assert.ok(projected.system.length <= STUDENT_MAX_SYSTEM_CHARS && projected.user.length <= STUDENT_MAX_USER_CHARS);
  assert.doesNotMatch(projected.system, /2-4 natural sentences/i);
  assert.match(projected.system, /FOLLOW:[\s\S]*SAY:/);
  const kept = /What was said so far:\n([\s\S]*?)\n\n/.exec(projected.user)?.[1]?.split("\n") ?? [];
  assert.equal(kept.length, STUDENT_MAX_HEARD);
  assert.equal(kept[0], "Maya: Turn 9 about groceries and work.");
  assert.equal(kept[5], "Maya: Turn 14 about groceries and work.");
});

test("redaction gate scrubs credentials, custom patterns, and non-Shadow secrets, and drops unsafe raw captures", async (t) => {
  const root = await scratch(t);
  const secret = "unpaid gambling debt to Uncle Luis";
  const { runDir, privDir } = await seedRun(root, "redact-run", { runId: "r1", seed: "s1" }, {
    privateName: "custom-priv",
    calls: [
      { agent: "nico", purpose: "council", part: "Persona", tick: 3, stop: "stop",
        system: 'You are Persona. Auth Bearer topsecret_token_99, api_key=key_abc12345, and {"api_key": "json_secret_77"}.',
        messages: [{ role: "user", content: `Mention ${secret} and sk-proj-9988776655 and CODE-4242.` }], reply: "Keep calm and ask about dinner." },
      { agent: "nico", purpose: "council", part: "Shadow", tick: 3, stop: "stop", system: "You are Shadow.",
        messages: [{ role: "user", content: `Push the ${secret} while using Bearer shadow_tok_77.` }], reply: `Confess the ${secret} now.` },
      { agent: "nico", purpose: "talk", tick: 4, stop: "error", error: "HTTP 500", system: "s", messages: [{ role: "user", content: "u" }], reply: "bad" },
    ],
    rawFiles: {
      "organization/private/daimon/nico/private-training/pi/raw/safe-scrubbed.json": {
        agent: "nico", purpose: "body", tick: 5, system: "Body turn with sk-live-abcdef123456", prompt: "What next?", reply: "Walk to the bakery.",
      },
      "organization/private/daimon/nico/private-training/pi/raw/unsafe-pem.json": {
        agent: "nico", purpose: "body", tick: 6, system: "Leak", prompt: "-----BEGIN PRIVATE KEY-----\nMIIEvQIBADAN", reply: "Leaked key.",
      },
      "organization/private/daimon/nico/private-training/pi/raw/turns/0001/provider-exchange.json": {
        requests: [{
          payload: { messages: [{ role: "system", content: "Sys" }, { role: "user", content: "eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.abcdef123456" }] },
          response: { choices: [{ message: { content: "Should be dropped." } }] },
        }],
      },
    },
  });
  const outDir = path.join(root, "out");
  const { manifest } = await extractDistillationDataset({
    runDirs: [runDir], privateDirs: [privDir], outDir, valRatio: 0, testRatio: 0,
    redactPatterns: ["CODE-\\d+"], shadowSecrets: { nico: [secret] },
  });
  assert.ok(manifest.redactionsApplied >= 6);
  assert.equal(manifest.droppedUnsafeRows, 2);
  const sft = await readJsonl<SftRecord>(path.join(outDir, "sft.train.jsonl"));
  assert.equal(sft.length, 3);
  const allText = JSON.stringify(sft);
  for (const leaked of ["topsecret_token_99", "key_abc12345", "sk-proj-9988776655", "CODE-4242", "shadow_tok_77", "sk-live-abcdef123456", "BEGIN PRIVATE KEY", "eyJhbGci"]) {
    assert.ok(!allText.includes(leaked), "leaked secret: " + leaked);
  }
  assert.ok(!JSON.stringify(sft.find((row) => row.metadata.part === "Persona")).includes(secret));
  assert.ok(sft.find((row) => row.metadata.part === "Shadow")?.messages[2]?.content.includes(secret));
});

test("emits both anti_repetition and council_arbitration DPO pairs from councils.jsonl", async (t) => {
  const root = await scratch(t);
  const { runDir } = await seedRun(root, "dpo-run", { runId: "dpo1", seed: "dpo-seed" }, {
    councils: [{
      agent: "maya", place: "kitchen", time: "09:15", beat: 6, heard: ["Nico: Morning, coffee is ready."], winner: "Persona",
      said: "Thanks, I have a class at nine so I will grab a cup now.",
      turnedDown: [{ text: "Morning, coffee is ready.", why: "it says again what was already said today" }, "Did you check the kettle again?"],
      pushes: [
        { part: "Persona", say: "Thank him warmly and mention your nine o'clock class." },
        { part: "Shadow", say: "Snap at him about the noisy speakers last night." },
        { part: "Ego", text: "Ask whether we have enough milk for the week." },
        { part: "Self", say: "Thanks, I have a class at nine so I will grab a cup now." },
      ],
    }],
  });
  const outDir = path.join(root, "dpo-out");
  const { manifest } = await extractDistillationDataset({ runDirs: [runDir], outDir, valRatio: 0, testRatio: 0 });
  assert.equal(manifest.counts.dpo.anti_repetition, 2);
  assert.equal(manifest.counts.dpo.council_arbitration, 2);
  const dpo = await readJsonl<DpoRecord>(path.join(outDir, "dpo.train.jsonl"));
  const anti = dpo.filter((row) => row.kind === "anti_repetition");
  const arb = dpo.filter((row) => row.kind === "council_arbitration");
  assert.equal(anti[0]?.chosen, "Thanks, I have a class at nine so I will grab a cup now.");
  assert.equal(anti[0]?.rejected, "Morning, coffee is ready.");
  assert.equal(anti[0]?.metadata.reason, "it says again what was already said today");
  assert.deepEqual(arb.map((row) => row.metadata.rejectedPart), ["Shadow", "Ego"]);
  assert.equal(arb[0]?.rejected, "Snap at him about the noisy speakers last night.");
  assert.equal(arb[1]?.rejected, "Ask whether we have enough milk for the week.");
});

test("assigns entire run ancestry deterministically with zero lineageId or runId leakage across splits", async (t) => {
  const root = await scratch(t);
  const runDirs: string[] = [];
  for (let i = 0; i < 24; i++) {
    for (const branch of ["base", "branch"]) {
      const name = `run-${i}-${branch}`;
      const { runDir } = await seedRun(root, name, { runId: name, seed: `seed-${i}`, lineageId: `lineage-${i}` }, {
        calls: [{ agent: "nico", purpose: "talk", tick: 1, stop: "stop", system: "Nico.", messages: [{ role: "user", content: "Hi" }], reply: `Line ${name}` }],
        councils: [{ agent: "nico", place: "flat", time: "08:00", beat: 1, heard: [], winner: "Persona", said: `Spoken ${name}`, pushes: [{ part: "Shadow", text: `Compete ${name}` }] }],
      });
      runDirs.push(runDir);
    }
  }
  const out1 = path.join(root, "split-1"), out2 = path.join(root, "split-2");
  const res1 = await extractDistillationDataset({ runDirs, outDir: out1, valRatio: 0.2, testRatio: 0.2 });
  const res2 = await extractDistillationDataset({ runDirs, outDir: out2, valRatio: 0.2, testRatio: 0.2 });
  assert.deepEqual(res1.manifest.counts, res2.manifest.counts);
  assert.ok(res1.manifest.counts.sft.train > 0 && res1.manifest.counts.sft.val > 0 && res1.manifest.counts.sft.test > 0);
  const lineages = new Map<string, string>(), runIds = new Map<string, string>();
  for (const split of ["train", "val", "test"] as const) {
    const rows = [...await readJsonl<SftRecord>(path.join(out1, `sft.${split}.jsonl`)), ...await readJsonl<DpoRecord>(path.join(out1, `dpo.${split}.jsonl`))];
    for (const row of rows) {
      assert.equal(assignLineageSplit(row.metadata.lineageId, 0.2, 0.2), split);
      assert.ok(!lineages.has(row.metadata.lineageId) || lineages.get(row.metadata.lineageId) === split);
      assert.ok(!runIds.has(row.metadata.runId) || runIds.get(row.metadata.runId) === split);
      lineages.set(row.metadata.lineageId, split);
      runIds.set(row.metadata.runId, split);
    }
  }
  assert.equal(lineages.size, 24);
  assert.equal(runIds.size, 48);
});

test("evaluateStudentFidelity gates format, repetition, secret safety, and length", () => {
  const makeRec = (tick: number, follow: boolean): SftRecord => ({
    messages: [
      { role: "system", content: follow ? "Reply in exactly two lines:\nFOLLOW: <voice>\nSAY: <line>" : "Speak concisely." },
      { role: "user", content: "It is 09:00 at Home.\nWhat was said so far:\nMaya: Did you buy the bread today?\n\nYour inner voices:\nPersona: Answer gently." },
      { role: "assistant", content: follow ? "FOLLOW: Persona\nSAY: Yes, I picked up a fresh loaf." : "Yes, fresh loaf on the counter." },
    ],
    trainableRoles: ["assistant"], lossMask: [0, 0, 1],
    metadata: { runId: "r1", lineageId: "l1", seed: "s1", agent: "nico", purpose: follow ? "council" : "talk", tick, beat: tick },
  });
  const records = [makeRec(1, true), makeRec(2, false)];
  const pass = evaluateStudentFidelity(records, [
    "FOLLOW: Persona\nSAY: Yes, I left a warm loaf on the wooden board.",
    "I can heat soup for lunch once your lesson finishes.",
  ], { shadowSecrets: { nico: ["hidden casino debt"] } });
  assert.deepEqual({ total: pass.total, valid: pass.validFormatRate, nonRep: pass.nonRepetitionRate, safe: pass.secretSafeRate, passed: pass.passed },
    { total: 2, valid: 1, nonRep: 1, safe: 1, passed: true });
  assert.equal(evaluateStudentFidelity(records, ["<think>hmm</think> Just text", "Fine."]).passed, false);
  assert.equal(evaluateStudentFidelity(records, ["FOLLOW: Persona\nSAY: Did you buy the bread today?", "Did you buy the bread today?"]).nonRepetitionRate, 0);
  const leaked = evaluateStudentFidelity(records, ["FOLLOW: Persona\nSAY: My key is sk-test-12345678.", "Sorry about the hidden casino debt."],
    { shadowSecrets: { nico: ["hidden casino debt"] } });
  assert.equal(leaked.secretSafeRate, 0);
  assert.equal(leaked.passed, false);
  assert.equal(evaluateStudentFidelity(records, ["FOLLOW: Persona\nSAY: " + "word ".repeat(80), "another ".repeat(60)], { thresholds: { maxAvgLengthChars: 100 } }).passed, false);
  assert.throws(() => evaluateStudentFidelity(records, ["only one"]));
  assert.equal(evaluateStudentFidelity([], []).passed, false);
});

test("CLI main extract returns 0 on valid run, 2 on bad args, and 1 on missing runDir", async (t) => {
  const root = await scratch(t);
  const stdout = vi.spyOn(process.stdout, "write").mockReturnValue(true);
  const stderr = vi.spyOn(process.stderr, "write").mockReturnValue(true);
  t.onTestFinished(() => { stdout.mockRestore(); stderr.mockRestore(); });
  const { runDir, privDir } = await seedRun(root, "cli-run", { runId: "cli1", seed: "cli-seed" }, {
    calls: [{ agent: "nico", purpose: "talk", tick: 1, stop: "stop", system: "Nico.", messages: [{ role: "user", content: "Hi" }], reply: "Hello there." }],
  });
  const outDir = path.join(root, "cli-out");
  assert.deepEqual(parseExtractArgs([runDir, "--out", outDir, "--private-dir", privDir, "--val-ratio", "0.15", "--test-ratio=0.05", "--redact-pattern", "SECRET-\\d+"]), {
    runDirs: [runDir], outDir, privateDirs: [privDir], valRatio: 0.15, testRatio: 0.05, redactPatterns: ["SECRET-\\d+"],
  });
  assert.equal(await main(["extract", "--help"]), 0);
  assert.ok(stdout.mock.calls.some(([text]) => String(text).includes("noopolis extract")));
  assert.equal(await main(["extract", runDir, "--out", outDir, "--val-ratio", "0", "--test-ratio", "0"]), 0);
  assert.ok(stdout.mock.calls.some(([text]) => String(text).includes("SFT: 1")));
  for (const bad of [
    [], [runDir], ["--out", outDir], [runDir, "--out", outDir, "--val-ratio", "1"],
    [runDir, "--out", outDir, "--val-ratio", "0.6", "--test-ratio", "0.4"], [runDir, "--out", outDir, "--test-ratio", "abc"],
    [runDir, "--out", outDir, "--redact-pattern", "["], [runDir, runDir, "--out", outDir, "--private-dir", privDir], [runDir, "--out", outDir, "--unknown"],
  ]) {
    assert.throws(() => parseExtractArgs(bad));
    assert.equal(await main(["extract", ...bad]), 2);
  }
  assert.equal(await main(["extract", path.join(root, "does-not-exist"), "--out", path.join(root, "unused")]), 1);
  assert.equal(await main(["extract", runDir, "--out", outDir]), 1);

  const badPriv = await seedRun(root, "mismatch-run", { runId: "expected-id", seed: "s" }, {
    privateRunId: "other-id",
    calls: [{ agent: "nico", purpose: "talk", tick: 1, stop: "stop", system: "s", messages: [{ role: "user", content: "u" }], reply: "r" }],
  });
  await assert.rejects(extractDistillationDataset({ runDirs: [badPriv.runDir], outDir: path.join(root, "bad-out-1") }), /private-manifest/);

  const tampered = await seedRun(root, "tampered-run", { runId: "t1", seed: "sk-live-secretseed123" }, {
    calls: [{ agent: "nico", purpose: "talk", tick: 1, stop: "stop", system: '{"api_key": "json_secret_99"}', messages: [{ role: "user", content: "u" }], reply: "r" }],
  });
  const metaOut = path.join(root, "meta-redacted-out");
  await extractDistillationDataset({ runDirs: [tampered.runDir], outDir: metaOut, valRatio: 0, testRatio: 0 });
  const metaRows = await readJsonl<SftRecord>(path.join(metaOut, "sft.train.jsonl"));
  assert.doesNotMatch(JSON.stringify(metaRows), /sk-live-secretseed123|json_secret_99/);
  await writeFile(path.join(tampered.privDir, "organization/private/noopolis/calls.jsonl"), '{"tampered":true}\n');
  await assert.rejects(extractDistillationDataset({ runDirs: [tampered.runDir], outDir: path.join(root, "bad-out-2") }), /digest mismatch/);
});
