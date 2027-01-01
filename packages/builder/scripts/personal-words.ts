import { structuredActionSeed } from "./society-action-format.ts";
import type { RunModel } from "./society-payload.ts";
import type { Speech } from "./personal-choice.ts";
import { express, wordings } from "./personal-speech.ts";

export interface WordAttempt { seed: number; reply: string; accepted: boolean }
export type WordsEndpoint = Extract<RunModel, { source: "endpoint" }>;
export interface WordJob {
  run: WordsEndpoint;
  seed: string;
  next: () => number;
  replay: boolean;
  onCall: (ms: number, reply: string, prompt: string, system: string, seed: number) => void;
}

function readLine(reply: string) {
  try {
    const obj: unknown = JSON.parse(reply);
    if (obj && typeof obj === "object" && "line" in obj && typeof obj.line === "string" && Object.keys(obj).length === 1) return obj.line;
  } catch { /* Invalid output still belongs on tape. */ }
  return "";
}

export async function voiceLine(speech: Speech, choiceSeed: number, job: WordJob, signal: AbortSignal) {
  const words: WordAttempt[] = [], allowed = wordings(speech);
  const { run } = job;
  let due: number | undefined, failure: unknown, cutoff = false, open = false;
  const prefix = new AbortController();
  const result = await express(speech, choiceSeed, async (system, prompt, stop) => {
    const seed = structuredActionSeed(job.seed, job.next());
    const body = {
      model: run.model, seed, temperature: .45, max_tokens: 60, stream: false,
      messages: [{ role: "system", content: system }, { role: "user", content: prompt }],
      response_format: { type: "json_schema", json_schema: { name: "personal_words", strict: true, schema: {
        type: "object", properties: { line: { type: "string", enum: allowed } }, required: ["line"], additionalProperties: false,
      } } },
    };
    const start = performance.now();
    let reply = "";
    try {
      const response = await fetch(run.baseUrl.replace(/\/+$/, "") + "/chat/completions", {
        method: "POST", signal: AbortSignal.any([stop, AbortSignal.timeout(15000)]), headers: { ...run.headers, "content-type": "application/json", ...(run.key && { authorization: "Bearer " + run.key }) },
        body: JSON.stringify(body),
      });
      if (!response.ok) throw Error("Wording service failed: " + response.status);
      if (job.replay) {
        if (response.status === 204 && response.headers.get("x-noopolis-open") === "1") {
          open = true;
          prefix.abort();
          return "";
        }
        const tick = response.headers.get("x-noopolis-applied-tick");
        if (!tick || !/^\d+$/.test(tick) || (due !== undefined && due !== Number(tick))) throw Error("Missing or inconsistent application time");
        due = Number(tick);
        cutoff = response.headers.get("x-noopolis-dropped") === "1";
      }
      const data = await response.json() as { choices?: { message?: { content?: unknown } }[] };
      const raw = data.choices?.[0]?.message?.content;
      if (typeof raw === "string") reply = raw;
    } catch (error) {
      if (job.replay) failure = error;
    }
    const line = readLine(reply).trim();
    words.push({ seed, reply, accepted: allowed.includes(line) });
    job.onCall(performance.now() - start, reply, prompt, system, seed);
    return line;
  }, AbortSignal.any([signal,prefix.signal]));
  if (failure) throw failure;
  return { ...result, words, due, cutoff: cutoff || open, open };
}
