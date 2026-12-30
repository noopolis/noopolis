import { readFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { supportsQuote } from "../server/headless-eval.ts";

const object = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const text = (v: unknown): v is string => typeof v === "string" && !!v.trim();
type Pair = { A: string; B: string };
type Panel = { first: Pair; second: Pair };

function citedIn(file: string, evidence: unknown, required: boolean, label: string) {
  if (!Array.isArray(evidence) || (required && !evidence.length)) throw Error(label + " needs timestamped excerpts.");
  const lines = file.split("\n");
  const start = lines.findIndex(s => /^=== (?:Run |Speech starts · )/u.test(s));
  if (start < 0) throw Error("Expected a full activity or speech review.");
  const speech = lines[start]?.startsWith("=== Speech");
  const events = lines.slice(start + 1);
  return evidence.map((row: unknown) => {
    if (!Array.isArray(row) || row.length !== 2) throw Error("Use [clock, excerpt] citations.");
    const [clock, quote]: unknown[] = row;
    if (!text(clock) || !/^(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d$/u.test(clock) || !text(quote)
      || (quote.match(/[\p{L}\p{N}]/gu)?.length ?? 0) < 3 || !events.some(s => {
        if (!speech) return supportsQuote(s, clock, quote);
        if (!s.startsWith(clock + " [")) return false;
        return /\] .+? {2}“(.+)”$/u.exec(s)?.[1]?.includes(quote);
      })) throw Error("Unverified excerpt for " + label + " at " + String(clock));
    return { clock, quote };
  });
}

/** Two separate decisions about the same pair. The key stays outside the
 * observer directories. A match validates wording, never an interpretation. */
export function panelBallots(files: Panel, votes: unknown, key: unknown) {
  if (files.first.A !== files.second.B || files.first.B !== files.second.A)
    throw Error("The two readings must contain exactly the same files in opposite orders.");
  if (!object(votes) || Object.keys(votes).length !== 2) throw Error("Expected first and second readings.");
  const read = (order: keyof Panel) => {
    const vote = votes[order];
    if (!object(vote) || !text(vote.why)) throw Error("Missing " + order + " decision or reason.");
    const { choice, why, confidence } = vote;
    if (choice !== "A" && choice !== "B" && choice !== "tie" && choice !== "unclear")
      throw Error("Choose A, B, tie or unclear.");
    if (confidence !== undefined && !text(confidence) && !(typeof confidence === "number" && confidence >= 0 && confidence <= 1))
      throw Error("Use a description or a number from zero to one for confidence.");
    const A = citedIn(files[order].A, vote.A, choice !== "unclear", order + "/A");
    const B = citedIn(files[order].B, vote.B, choice !== "unclear", order + "/B");
    return { order, choice, confidence, why, A, B };
  };
  const first = read("first"), second = read("second");
  if (!object(key) || Object.keys(key).length !== 4) throw Error("Expected one counterbalanced pair.");
  const a = key["first/A.txt"], b = key["first/B.txt"];
  if (!text(a) || !text(b) || a === b || a !== key["second/B.txt"] || b !== key["second/A.txt"])
    throw Error("Invalid reversed mapping.");
  const keyFor = (order: string, choice: string) => (order === "first") === (choice === "A") ? a : b;
  const decode = (r: typeof first) => ({ ...r,
    source: r.choice === "A" || r.choice === "B" ? keyFor(r.order, r.choice) : null });
  const one = decode(first), two = decode(second);
  const position = one.source && two.source && one.choice === two.choice ? one.choice : null;
  return { readings: [one, two], samePosition: position, identicalFiles: files.first.A === files.first.B,
    sameSource: one.source && two.source ? one.source === two.source : null,
    ties: [one, two].filter(v => v.choice === "tie").length,
    unclear: [one, two].filter(v => v.choice === "unclear").length };
}

export async function readPanelBallots(directory: string, ballotPath: string) {
  const root = resolve(directory);
  const pair = async (order: keyof Panel) => ({
    A: await readFile(join(root, order, "A.txt"), "utf8"), B: await readFile(join(root, order, "B.txt"), "utf8"),
  });
  const votes: unknown = JSON.parse(await readFile(ballotPath, "utf8"));
  const key: unknown = JSON.parse(await readFile(root + ".key.json", "utf8"));
  return panelBallots({ first: await pair("first"), second: await pair("second") }, votes, key);
}
