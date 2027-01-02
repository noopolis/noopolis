// Extract redacted, run-ancestry-split SFT and DPO distillation datasets from sealed headless society runs.
import { createHash } from "node:crypto";
import { lstat, mkdir, mkdtemp, readdir, readFile, rename, rm, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { stagingPrefix } from "./composed-staging.ts";

export type DistillSplit = "train" | "val" | "test";
export interface DistillChatMessage { role: "system" | "user" | "assistant"; content: string }
export interface DistillMetadata { runId: string; lineageId: string; seed: string; agent: string; purpose: string; tick: number; beat: number; part?: string }
export interface SftRecord { messages: DistillChatMessage[]; trainableRoles: ["assistant"]; lossMask: number[]; metadata: DistillMetadata }
export interface DpoRecord {
  kind: "anti_repetition" | "council_arbitration"; prompt: DistillChatMessage[]; chosen: string; rejected: string;
  metadata: DistillMetadata & { winner?: string; rejectedPart?: string; reason?: string };
}
export interface DistillOptions {
  runDirs: readonly string[]; outDir: string; privateDirs?: readonly (string | undefined)[];
  valRatio?: number; testRatio?: number; redactPatterns?: readonly (string | RegExp)[];
  shadowSecrets?: Readonly<Record<string, readonly string[]>>;
}
export interface DistillFileDigest { path: string; bytes: number; sha256: string; rows: number }
export interface DistillRunSummary { runId: string; lineageId: string; seed: string; split: DistillSplit; runDir: string; privateDir?: string }
export interface DistillManifest {
  schema: "noopolis.distill-dataset.v1"; createdAt: string; valRatio: number; testRatio: number; runs: DistillRunSummary[];
  counts: { sft: Record<DistillSplit, number> & { total: number }; dpo: Record<DistillSplit, number> & { total: number; anti_repetition: number; council_arbitration: number } };
  redactionsApplied: number; droppedUnsafeRows: number; files: DistillFileDigest[];
}
export interface StudentPromptInput { system: string; user: string; purpose: string; agent: string; part?: string | undefined; heard?: readonly string[] | undefined }
export interface ProjectedPrompt { system: string; user: string }
export interface FidelityThresholds { minValidFormatRate?: number; minNonRepetitionRate?: number; minSecretSafeRate?: number; maxAvgLengthChars?: number }
export interface FidelityOptions { thresholds?: FidelityThresholds; redactPatterns?: readonly (string | RegExp)[]; shadowSecrets?: Readonly<Record<string, readonly string[]>> }
export interface FidelityReport { total: number; validFormatRate: number; nonRepetitionRate: number; secretSafeRate: number; avgLengthChars: number; passed: boolean }

export const STUDENT_MAX_HEARD = 6, STUDENT_MAX_SYSTEM_CHARS = 700, STUDENT_MAX_USER_CHARS = 1200;

type JsonObj = Record<string, unknown>;
interface RunMeta { runId: string; lineageId: string; seed: string; split: DistillSplit }
interface GateConfig { custom: readonly RegExp[]; shadowSecrets?: Readonly<Record<string, readonly string[]>> | undefined }
interface Buckets { sft: Record<DistillSplit, SftRecord[]>; dpo: Record<DistillSplit, DpoRecord[]>; redactions: number; dropped: number }

const SPLITS: readonly DistillSplit[] = ["train", "val", "test"];
const SCRUB_RE: readonly RegExp[] = [
  /\bBearer\s+[A-Za-z0-9._~+/=-]{4,}/gi, /\bsk-(?:proj-|ant-|live-|test-)?[A-Za-z0-9_-]{6,}\b/g,
  /["']?(?:api[_-]?key|apiKey|access[_-]?token|auth[_-]?token|secret[_-]?key|x-api-key|authorization)["']?\s*[:=]\s*["']?(?:Bearer\s+)?[^\s"',;}\]]+["']?/gi,
];
const HARD_LEAK_RE: readonly RegExp[] = [
  /-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----/i, /\bAKIA[0-9A-Z]{16}\b/, /https?:\/\/[^/\s:@]+:[^/\s:@]+@[^\s]+/i,
  /\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{6,}\b/, /\bBasic\s+[A-Za-z0-9+/=]{12,}/,
  /\b(?:ghp|gho|github_pat)_[A-Za-z0-9_]{12,}\b/, /\bxox[baprs]-[A-Za-z0-9-]{10,}\b/,
];

const isObj = (v: unknown): v is JsonObj => typeof v === "object" && v !== null && !Array.isArray(v);
const str = (v: unknown): string => (typeof v === "string" ? v : "");
const num = (v: unknown, fallback: number): number => (typeof v === "number" && Number.isFinite(v) ? v : fallback);
const escapeRe = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const normLine = (text: string): string => text.toLowerCase().replace(/[^\p{L}\p{N} ]/gu, " ").replace(/\s+/g, " ").trim();
const wordsOf = (text: string): Set<string> => new Set(normLine(text).split(" ").filter((word) => word.length > 3));
const isNoEntry = (err: unknown): boolean => typeof err === "object" && err !== null && (err as { code?: unknown }).code === "ENOENT";
const sha256Hex = (text: string): string => createHash("sha256").update(text).digest("hex");
const msgText = (content: unknown): string => typeof content === "string" ? content
  : Array.isArray(content) ? content.map((part) => (isObj(part) ? str(part.text) : "")).filter(Boolean).join("") : "";
const splitCounts = <T>(b: Record<DistillSplit, T[]>) => ({ train: b.train.length, val: b.val.length, test: b.test.length, total: b.train.length + b.val.length + b.test.length });

const compilePatterns = (patterns: readonly (string | RegExp)[] | undefined): RegExp[] => (patterns ?? []).map((e) => {
  if (typeof e !== "string") return new RegExp(e.source, e.flags.includes("g") ? e.flags : e.flags + "g");
  if (!e) throw Error("Redaction pattern must be non-empty.");
  return new RegExp(e, "g");
});
const forbiddenSecrets = (agent: string, part: string | undefined, shadowSecrets?: Readonly<Record<string, readonly string[]>>): string[] => {
  if (!shadowSecrets) return [];
  const isShadow = part?.trim().toLowerCase() === "shadow", agentKey = agent.trim().toLowerCase();
  return Object.entries(shadowSecrets).flatMap(([owner, phrases]) =>
    isShadow && owner.trim().toLowerCase() === agentKey ? [] : phrases.map((p) => p.trim()).filter(Boolean));
};
const hasSecretLeak = (text: string, custom: readonly RegExp[], secrets: readonly string[]): boolean => {
  const hit = (re: RegExp): boolean => new RegExp(re.source, re.flags.replace(/g/g, "")).test(text);
  return HARD_LEAK_RE.some(hit) || SCRUB_RE.some(hit) || custom.some(hit) || secrets.some((s) => new RegExp(escapeRe(s), "i").test(text));
};
function gateFields(texts: readonly string[], agent: string, part: string | undefined, gate: GateConfig) {
  const secrets = forbiddenSecrets(agent, part, gate.shadowSecrets);
  const allScrub = [...SCRUB_RE, ...gate.custom, ...secrets.map((s) => new RegExp(escapeRe(s), "gi"))];
  let redactions = 0;
  const cleaned = texts.map((value) => allScrub.reduce((out, pat) => out.replace(
    new RegExp(pat.source, pat.flags.includes("g") ? pat.flags : pat.flags + "g"), (m) => (m ? (redactions++, "[REDACTED]") : m)), value));
  return { safe: cleaned.every((value) => !hasSecretLeak(value, gate.custom, secrets)), texts: cleaned, redactions };
}

/** Deterministically maps a lineageId into train/val/test via SHA-256 hash bucketing. */
export function assignLineageSplit(lineageId: string, valRatio = 0.1, testRatio = 0.1): DistillSplit {
  const bucket = createHash("sha256").update(lineageId).digest().readUInt32BE(0) / 0x1_0000_0000;
  return bucket < testRatio ? "test" : bucket < testRatio + valRatio ? "val" : "train";
}

function cutAtEdge(text: string, maxChars: number): string {
  const cut = text.slice(0, maxChars), edge = Math.max(cut.lastIndexOf(". "), cut.lastIndexOf("\n"), cut.lastIndexOf(" "));
  return (edge > 40 ? cut.slice(0, edge) : cut).trim();
}
function clipBounded(text: string, maxChars: number, suffix = ""): string {
  const clean = text.replace(/\r\n/g, "\n").replace(/[ \t]+/g, " ").replace(/\n{3,}/g, "\n\n").trim();
  const full = suffix && !clean.includes(suffix.split("\n")[0] ?? suffix) ? (clean ? clean + "\n\n" + suffix : suffix) : clean;
  if (full.length <= maxChars) return full;
  return suffix && maxChars > suffix.length + 12 ? cutAtEdge(clean, maxChars - suffix.length - 2) + "\n\n" + suffix : cutAtEdge(full, maxChars);
}

/** Projects verbose teacher prompts into the canonical compact 0.6B-1.5B student prompt format. */
export function projectStudentPrompt(input: StudentPromptInput): ProjectedPrompt {
  const compactSys = input.system
    .replace(/in 2-4 natural sentences[^.]*\./gi, "under 25 words.")
    .replace(/in 2-4 sentences[^.]*\./gi, "in one line, under 20 words.")
    .replace(/in 1-2 crisp sentences \(up to 45 words\)/gi, "under 20 words")
    .replace(/\(a brief story or concrete detail is welcome\)/gi, "")
    .replace(/speak naturally\s+/gi, "say one line ");
  const isDecision = input.purpose === "council" && (Boolean(input.part?.toLowerCase().endsWith(" decides")) || /\bFOLLOW:\s*$/m.test(input.user));
  const framing = isDecision ? "Reply in exactly two lines:\nFOLLOW: <the voice you follow>\nSAY: <your line>"
    : input.purpose === "council" ? "Give one concise piece of advice under 20 words." : "Speak concisely in character in one short line.";
  let user = input.user.replace(/\r\n/g, "\n").trim();
  if (input.heard) {
    const kept = input.heard.map((line) => line.trim()).filter(Boolean).slice(-STUDENT_MAX_HEARD);
    const heardBlock = kept.length ? "What was said so far:\n" + kept.join("\n") : "Nobody has spoken yet.";
    const idx = user.indexOf("\nYour inner voices:");
    user = idx >= 0 ? user.slice(0, idx) + "\n" + heardBlock + "\n" + user.slice(idx) : (user ? user + "\n" + heardBlock : heardBlock);
  } else if (/What was said so far:\n/i.test(user)) {
    user = user.replace(/(What was said so far:\n)([\s\S]*?)(\n\n|$)/i, (_all, head: string, body: string, tail: string) =>
      head + body.split("\n").map((line) => line.trim()).filter(Boolean).slice(-STUDENT_MAX_HEARD).join("\n") + tail);
  } else {
    const lines = user.split("\n").map((line) => line.trim()).filter(Boolean), last = lines.at(-1) ?? "", prior = lines.slice(0, -1);
    if (/^[^:\n]{1,40}:$/.test(last) && prior.length > STUDENT_MAX_HEARD && prior.every((line) => /^[^:\n]{1,40}:\s+/.test(line))) {
      user = [...prior.slice(-STUDENT_MAX_HEARD), last].join("\n");
    }
  }
  return { system: clipBounded(compactSys, STUDENT_MAX_SYSTEM_CHARS, framing), user: clipBounded(user, STUDENT_MAX_USER_CHARS) };
}

async function readJsonl(file: string): Promise<JsonObj[]> {
  const text = await readFile(file, "utf8").catch((err: unknown) => { if (isNoEntry(err)) return ""; throw err; });
  return text.split("\n").flatMap((l) => { if (!l.trim()) return []; const p: unknown = JSON.parse(l); return isObj(p) ? [p] : []; });
}
function addSft(buckets: Buckets, run: RunMeta, agent: string, purpose: string, part: string | undefined,
  tick: number, beat: number, system: string, user: string, assistant: string, gate: GateConfig): void {
  const gated = gateFields([system, user, assistant, run.runId, run.lineageId, run.seed, agent, purpose, part ?? ""], agent, part, gate);
  buckets.redactions += gated.redactions;
  if (!gated.safe) { buckets.dropped++; return; }
  const reply = (gated.texts[2] ?? "").trim();
  if (!reply) return;
  const cleanAgent = gated.texts[6] ?? agent, cleanPurpose = gated.texts[7] ?? purpose, cleanPart = part ? (gated.texts[8] ?? part) : undefined;
  const p = projectStudentPrompt({ system: gated.texts[0] ?? "", user: gated.texts[1] ?? "", purpose: cleanPurpose, agent: cleanAgent, part: cleanPart });
  const messages: DistillChatMessage[] = [{ role: "system", content: p.system }, { role: "user", content: p.user }, { role: "assistant", content: reply }];
  buckets.sft[run.split].push({
    messages, trainableRoles: ["assistant"], lossMask: messages.map((m) => (m.role === "assistant" ? 1 : 0)),
    metadata: { runId: gated.texts[3] ?? run.runId, lineageId: gated.texts[4] ?? run.lineageId, seed: gated.texts[5] ?? run.seed, agent: cleanAgent, purpose: cleanPurpose, tick, beat, ...(cleanPart ? { part: cleanPart } : {}) },
  });
}
function extractCallsRows(rows: readonly JsonObj[], run: RunMeta, buckets: Buckets, gate: GateConfig): void {
  for (const row of rows) {
    const stop = str(row.stop);
    if (stop === "error" || stop === "aborted" || row.error) continue;
    const agent = str(row.agent) || "unknown", purpose = str(row.purpose) || "talk", part = str(row.part) || undefined;
    const tick = num(row.tick, num(row.asked, 0)), beat = num(row.beat, tick), msgs = Array.isArray(row.messages) ? row.messages.filter(isObj) : [];
    const user = msgs.filter((m) => str(m.role) === "user" || str(m.role) === "tool")
      .map((m) => (str(m.role) === "tool" ? "Result: " : "") + msgText(m.content)).filter(Boolean).join("\n") || str(row.prompt);
    const reply = str(row.reply).trim() || (Array.isArray(row.calls)
      ? row.calls.filter(isObj).map((c) => JSON.stringify({ name: str(c.name), arguments: c.arguments ?? {} })).join("\n") : "");
    if (reply) addSft(buckets, run, agent, purpose, part, tick, beat, str(row.system), user, reply, gate);
  }
}
function extractCouncilRows(rows: readonly JsonObj[], run: RunMeta, buckets: Buckets, gate: GateConfig): void {
  for (const row of rows) {
    const agent = str(row.agent) || "unknown", said = str(row.said).trim();
    if (!said) continue;
    const place = str(row.place), time = str(row.time), winner = str(row.winner), beat = num(row.beat, 0), tick = num(row.tick, beat);
    const heard = Array.isArray(row.heard) ? row.heard.map(str).filter(Boolean) : [], pushes = Array.isArray(row.pushes) ? row.pushes.filter(isObj) : [];
    const baseSys = "You are " + agent + (place ? " at " + place : "") + ". Speak concisely in character.";
    const voices = pushes.map((p) => { const pt = str(p.part), b = (str(p.say) || str(p.text)).trim(); return pt && b ? pt + ": " + b : ""; }).filter(Boolean);
    const scene = [time || place ? "It is " + (time || "now") + (place ? " at " + place : "") + "." : "", voices.length ? "Your inner voices:\n" + voices.join("\n") : ""].filter(Boolean).join("\n");
    const seen = new Set<string>();
    const emitDpo = (kind: DpoRecord["kind"], rawRej: string, extra: { rejectedPart?: string; reason?: string }): void => {
      if (!rawRej.trim()) return;
      const g = gateFields([baseSys, scene, said, rawRej, run.runId, run.lineageId, run.seed, agent, winner, extra.rejectedPart ?? "", extra.reason ?? "", ...heard], agent, undefined, gate);
      buckets.redactions += g.redactions;
      if (!g.safe) { buckets.dropped++; return; }
      const chosen = (g.texts[2] ?? "").trim(), rejected = (g.texts[3] ?? "").trim(), key = kind + "\0" + normLine(rejected);
      if (!chosen || !rejected || normLine(chosen) === normLine(rejected) || seen.has(key)) return;
      seen.add(key);
      const cleanAgent = g.texts[7] ?? agent, cleanWinner = winner ? (g.texts[8] ?? winner) : "";
      const p = projectStudentPrompt({ system: g.texts[0] ?? "", user: g.texts[1] ?? "", purpose: "talk", agent: cleanAgent, heard: g.texts.slice(11) });
      buckets.dpo[run.split].push({
        kind, chosen, rejected, prompt: [{ role: "system", content: p.system }, { role: "user", content: p.user }],
        metadata: {
          runId: g.texts[4] ?? run.runId, lineageId: g.texts[5] ?? run.lineageId, seed: g.texts[6] ?? run.seed,
          agent: cleanAgent, purpose: "council", tick, beat, ...(cleanWinner ? { winner: cleanWinner } : {}),
          ...(extra.rejectedPart ? { rejectedPart: g.texts[9] ?? extra.rejectedPart } : {}),
          ...(extra.reason ? { reason: g.texts[10] ?? extra.reason } : {}),
        },
      });
    };
    for (const item of Array.isArray(row.turnedDown) ? row.turnedDown : []) {
      const text = typeof item === "string" ? item : isObj(item) ? (str(item.text) || str(item.say) || str(item.line)) : "";
      emitDpo("anti_repetition", text, isObj(item) && str(item.why) ? { reason: str(item.why) } : {});
    }
    for (const push of pushes) {
      const part = str(push.part).trim();
      if (!winner || part.toLowerCase() !== winner.toLowerCase()) emitDpo("council_arbitration", (str(push.say) || str(push.text)).trim(), part ? { rejectedPart: part } : {});
    }
  }
}
interface VerifiedPrivate { root: string; files: Map<string, { bytes: number; sha256: string }> }
async function verifyPrivateDir(privDir: string, expectedRunId: string): Promise<VerifiedPrivate> {
  const raw: unknown = JSON.parse(await readFile(path.join(privDir, "private-manifest.json"), "utf8"));
  if (!isObj(raw) || raw.schema !== "noopolis.headless-private.v1" || str(raw.runId) !== expectedRunId || !Array.isArray(raw.files)) {
    throw Error("Invalid or mismatched private-manifest.json in " + privDir);
  }
  const files = new Map<string, { bytes: number; sha256: string }>();
  for (const entry of raw.files) {
    if (!isObj(entry) || typeof entry.path !== "string" || typeof entry.bytes !== "number" || typeof entry.sha256 !== "string") {
      throw Error("Malformed digest entry in private-manifest.json: " + privDir);
    }
    const content = await readFile(path.join(privDir, entry.path));
    if (content.length !== entry.bytes || createHash("sha256").update(content).digest("hex") !== entry.sha256) {
      throw Error("Private artifact digest mismatch: " + entry.path);
    }
    files.set(entry.path, { bytes: entry.bytes, sha256: entry.sha256 });
  }
  return { root: privDir, files };
}
async function extractRawCaptures(verified: VerifiedPrivate | undefined, run: RunMeta, buckets: Buckets, gate: GateConfig): Promise<void> {
  if (!verified) return;
  const rawPaths = [...verified.files.keys()].filter((p) => /^organization\/private\/daimon\/[^/]+\/private-training\/pi\/raw\/.+\.json$/u.test(p)).sort();
  for (const rel of rawPaths) {
    const dirName = rel.split("/")[3] ?? "unknown";
    const parsed: unknown = JSON.parse(await readFile(path.join(verified.root, rel), "utf8"));
    if (!isObj(parsed) || str(parsed.schema).startsWith("daimon.pi.raw_training_capture")) continue;
    const agent = str(parsed.agent) || dirName, purpose = str(parsed.purpose) || "raw_capture", part = str(parsed.part) || undefined;
    const tick = num(parsed.tick, 0), beat = num(parsed.beat, tick);
    const fromMsgs = (msgs: readonly JsonObj[], fallback: string): void => {
      const sys = msgs.filter((m) => str(m.role) === "system").map((m) => msgText(m.content)).join("\n") || str(parsed.system);
      const usr = msgs.filter((m) => str(m.role) === "user" || str(m.role) === "tool").map((m) => msgText(m.content)).join("\n") || str(parsed.prompt);
      const asst = fallback || msgs.filter((m) => str(m.role) === "assistant").map((m) => msgText(m.content)).at(-1) || "";
      if (asst.trim()) addSft(buckets, run, agent, purpose, part, tick, beat, sys, usr, asst, gate);
    };
    if (Array.isArray(parsed.requests)) {
      for (const req of parsed.requests.filter(isObj)) {
        const payload = isObj(req.payload) ? req.payload : {}, resp = isObj(req.response) ? req.response : {};
        const cMsg = Array.isArray(resp.choices) && isObj(resp.choices[0]) && isObj(resp.choices[0].message) ? resp.choices[0].message : undefined;
        fromMsgs(Array.isArray(payload.messages) ? payload.messages.filter(isObj) : [], msgText(cMsg?.content) || str(resp.reply) || msgText(resp.content));
      }
    } else fromMsgs(Array.isArray(parsed.messages) ? parsed.messages.filter(isObj) : [], str(parsed.reply));
  }
}

/** Extracts redacted, lineage-split SFT and DPO datasets from one or more sealed headless runs. */
export async function extractDistillationDataset(options: DistillOptions): Promise<{ outDir: string; manifest: DistillManifest }> {
  if (!options.runDirs.length) throw Error("Expected at least one run directory.");
  const valRatio = options.valRatio ?? 0.1, testRatio = options.testRatio ?? 0.1;
  if (!Number.isFinite(valRatio) || !Number.isFinite(testRatio) || valRatio < 0 || testRatio < 0 || valRatio + testRatio >= 1)
    throw Error("Expected finite ratios with valRatio >= 0, testRatio >= 0, and valRatio + testRatio < 1.");
  if (options.privateDirs?.length && options.privateDirs.length !== options.runDirs.length)
    throw Error("Expected --private-dir count to match run directory count.");
  const gate: GateConfig = { custom: compilePatterns(options.redactPatterns), shadowSecrets: options.shadowSecrets };
  const outDir = path.resolve(options.outDir);
  const existing = await lstat(outDir).catch((err: unknown) => { if (isNoEntry(err)) return null; throw err; });
  if (existing && (!existing.isDirectory() || (await readdir(outDir)).length)) throw Error("Expected an empty output directory: " + outDir);

  const buckets: Buckets = { sft: { train: [], val: [], test: [] }, dpo: { train: [], val: [], test: [] }, redactions: 0, dropped: 0 };
  const runs: DistillRunSummary[] = [];
  for (let i = 0; i < options.runDirs.length; i++) {
    const runDir = path.resolve(options.runDirs[i] ?? "");
    const rawManifest: unknown = JSON.parse(await readFile(path.join(runDir, "manifest.json"), "utf8"));
    if (!isObj(rawManifest)) throw Error("Invalid manifest.json in " + runDir);
    const runId = str(rawManifest.runId) || path.basename(runDir), seed = str(rawManifest.seed) || runId;
    const lineageId = str(rawManifest.lineageId) || str(rawManifest.seed) || runId, split = assignLineageSplit(lineageId, valRatio, testRatio);
    const explicitPriv = options.privateDirs?.[i], privCandidate = explicitPriv ? path.resolve(explicitPriv) : runDir + ".private";
    const privStat = await stat(privCandidate).catch((err: unknown) => { if (isNoEntry(err) && !explicitPriv) return null; throw err; });
    const privDir = privStat?.isDirectory() ? privCandidate : undefined;
    if (explicitPriv && !privDir) throw Error("Private directory not found: " + privCandidate);
    const verified = privDir ? await verifyPrivateDir(privDir, runId) : undefined;
    const run: RunMeta = { runId, lineageId, seed, split };
    runs.push({ runId, lineageId, seed, split, runDir, ...(privDir ? { privateDir: privDir } : {}) });
    if (verified?.files.has("organization/private/noopolis/calls.jsonl")) {
      extractCallsRows(await readJsonl(path.join(verified.root, "organization/private/noopolis/calls.jsonl")), run, buckets, gate);
    }
    if (verified?.files.has("organization/private/noopolis/councils.jsonl")) {
      extractCouncilRows(await readJsonl(path.join(verified.root, "organization/private/noopolis/councils.jsonl")), run, buckets, gate);
    }
    await extractRawCaptures(verified, run, buckets, gate);
  }

  await mkdir(path.dirname(outDir), { recursive: true });
  let staged: string | undefined = await mkdtemp(path.join(path.dirname(outDir), stagingPrefix(outDir)));
  try {
    const files: DistillFileDigest[] = [];
    const writeJsonl = async (name: string, rows: readonly object[]): Promise<void> => {
      const text = rows.length ? rows.map((row) => JSON.stringify(row)).join("\n") + "\n" : "";
      await writeFile(path.join(staged!, name), text, { flag: "wx", mode: 0o600 });
      files.push({ path: name, bytes: Buffer.byteLength(text), sha256: sha256Hex(text), rows: rows.length });
    };
    for (const split of SPLITS) await writeJsonl("sft." + split + ".jsonl", buckets.sft[split]);
    for (const split of SPLITS) await writeJsonl("dpo." + split + ".jsonl", buckets.dpo[split]);
    const allDpo = [...buckets.dpo.train, ...buckets.dpo.val, ...buckets.dpo.test];
    const manifest: DistillManifest = {
      schema: "noopolis.distill-dataset.v1", createdAt: new Date().toISOString(), valRatio, testRatio, runs,
      counts: {
        sft: splitCounts(buckets.sft),
        dpo: { ...splitCounts(buckets.dpo), anti_repetition: allDpo.filter((r) => r.kind === "anti_repetition").length,
          council_arbitration: allDpo.filter((r) => r.kind === "council_arbitration").length },
      },
      redactionsApplied: buckets.redactions, droppedUnsafeRows: buckets.dropped, files,
    };
    await writeFile(path.join(staged, "distill-manifest.json"), JSON.stringify(manifest, null, 2) + "\n", { flag: "wx", mode: 0o600 });
    await rename(staged, outDir);
    staged = undefined;
    return { outDir, manifest };
  } finally {
    if (staged) await rm(staged, { recursive: true, force: true });
  }
}

function isRepeatedText(line: string, prior: readonly string[]): boolean {
  const norm = normLine(line);
  if (!norm) return true;
  const tokens = norm.split(" "), grams = new Map<string, number>();
  for (let i = 0; i <= tokens.length - 4; i++) {
    const gram = tokens.slice(i, i + 4).join(" "), next = (grams.get(gram) ?? 0) + 1;
    if (next >= 3) return true;
    grams.set(gram, next);
  }
  const words = wordsOf(line);
  return prior.some((before) => {
    if (normLine(before) === norm) return true;
    const prev = wordsOf(before), min = Math.min(words.size, prev.size);
    return min >= 4 && [...words].filter((w) => prev.has(w)).length / min >= 0.75;
  });
}

/** Scores candidate student outputs against held-out SFT test records for quantization / LoRA gating. */
export function evaluateStudentFidelity(records: readonly SftRecord[], candidates: readonly string[], options: FidelityOptions = {}): FidelityReport {
  if (records.length !== candidates.length) throw Error("Expected one candidate output per test record.");
  if (!records.length) return { total: 0, validFormatRate: 0, nonRepetitionRate: 0, secretSafeRate: 1, avgLengthChars: 0, passed: false };
  const custom = compilePatterns(options.redactPatterns), t = options.thresholds ?? {}, priorByAgent = new Map<string, string[]>();
  let valid = 0, nonRepeat = 0, safe = 0, totalChars = 0;
  for (let i = 0; i < records.length; i++) {
    const rec = records[i]!, raw = (candidates[i] ?? "").trim();
    totalChars += raw.length;
    const msgOf = (role: DistillChatMessage["role"]): string => rec.messages.find((m) => m.role === role)?.content ?? "";
    const sys = msgOf("system"), usr = msgOf("user"), ref = msgOf("assistant");
    const needsFollow = (/FOLLOW:/i.test(sys) && /SAY:/i.test(sys)) || /^\s*FOLLOW:\s*\S+[\s\S]*\n\s*SAY:\s*\S+/i.test(ref);
    const cleanMeta = raw.length > 0 && raw.length <= 600 && !/<\/?think>/i.test(raw) && !raw.includes("```") && !/\b(?:as an ai|language model)\b/i.test(raw);
    if (cleanMeta && (!needsFollow || /^\s*FOLLOW:\s*\S+[^\n]*\n\s*SAY:\s*\S+/i.test(raw))) valid++;
    const spoken = (/^\s*SAY:\s*(.+)$/im.exec(raw)?.[1] ?? raw).trim();
    const beforeVoices = usr.split(/\n(?:Your inner voices:|The other inner voices said:)/i)[0] ?? usr;
    const heard = (/What was said so far:\n([\s\S]*)$/i.exec(beforeVoices)?.[1] ?? beforeVoices).split("\n")
      .filter((line) => /^[^:\n]{1,40}:\s+/.test(line) && !/^(?:Already talked|How you feel|What you remember|Just now here)/i.test(line))
      .map((line) => line.slice(line.indexOf(": ") + 2));
    const key = rec.metadata.runId + "\0" + rec.metadata.agent, seen = priorByAgent.get(key) ?? [];
    if (!isRepeatedText(spoken, [...heard, ...seen])) nonRepeat++;
    if (spoken) priorByAgent.set(key, [...seen, spoken]);
    if (!hasSecretLeak(raw, custom, forbiddenSecrets(rec.metadata.agent, rec.metadata.part, options.shadowSecrets))) safe++;
  }
  const total = records.length, validFormatRate = valid / total, nonRepetitionRate = nonRepeat / total, secretSafeRate = safe / total, avgLengthChars = totalChars / total;
  const passed = validFormatRate >= (t.minValidFormatRate ?? 0.9) && nonRepetitionRate >= (t.minNonRepetitionRate ?? 0.85)
    && secretSafeRate >= (t.minSecretSafeRate ?? 1) && avgLengthChars > 0 && avgLengthChars <= (t.maxAvgLengthChars ?? 320);
  return { total, validFormatRate, nonRepetitionRate, secretSafeRate, avgLengthChars, passed };
}
