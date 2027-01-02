import { Ajv } from "ajv";
import { isDeepStrictEqual } from "node:util";
import { futureCues, phraseReuse, spokenWords } from "@noopolis/model";
import { objectRow, type Command } from "./recorded-endpoint.ts";

type RequestBody = Record<string, unknown>;
export const baselineCue = "Choose one action now. Take a concrete step for yourself, talk if you have something to add, or simply wait. Reply in JSON.";

export function changeCue(request: RequestBody, original: string, replacement: string) {
  if (![original, replacement].every(s => s.trim() === s && !!s && !/[\r\n]/u.test(s)))
    throw Error("Supply a nonempty single line for each cue.");
  const copy = structuredClone(request);
  const last: unknown = Array.isArray(copy.messages) ? copy.messages.at(-1) : null;
  if (!objectRow(last) || last.role !== "user" || typeof last.content !== "string" || !last.content.endsWith("\n" + original))
    throw Error("Last user line does not match the original cue.");
  last.content = last.content.slice(0, -original.length) + replacement;
  return copy;
}

// Change only the grammar for required, free speech. Preserve choices
// without a say variant as unchanged controls, including explicit waits.
export function minimumSpeech(request: RequestBody) {
  const copy = structuredClone(request);
  const format = copy.response_format, spec = objectRow(format) && format.json_schema;
  const schema = objectRow(spec) && spec.name === "world_action" && spec.schema;
  if (!objectRow(schema) || !Array.isArray(schema.anyOf) || !schema.anyOf.length) throw Error("Expected an action schema.");
  let fields = 0;
  for (const variant of schema.anyOf as unknown[]) {
    const props = objectRow(variant) && variant.properties;
    if (!objectRow(props) || !objectRow(props.name) || !Array.isArray(props.name.enum)) throw Error("Expected a named action.");
    if (!props.name.enum.includes("say")) continue;
    const args = props.arguments;
    if (props.name.enum.length !== 1 || !objectRow(args) || !Array.isArray(args.required) || !args.required.includes("text")
      || !objectRow(args.properties) || !isDeepStrictEqual(args.properties.text, { type: "string" }))
      throw Error("Expected one required free text field for speech.");
    args.properties.text = { type: "string", minLength: 1 };
    fields++;
  }
  return { request: copy, fields };
}

export type Proposal = { name: string; arguments: Record<string, string> };
export type Reply = { status: "ok"; choice: Proposal }
  | { status: "empty" | "invalid" | "unfinished" | "unavailable" };

export function decisionReader(request: RequestBody) {
  const format = request.response_format, spec = objectRow(format) && format.json_schema;
  const schema = objectRow(spec) && spec.name === "world_action" && spec.schema;
  if (!objectRow(schema) || !Array.isArray(schema.anyOf) || !schema.anyOf.length) throw Error("Expected an action schema.");
  const validate = new Ajv({ strict: true, ownProperties: true }).compile(schema);
  return (data: unknown): Reply => {
    const first: unknown = objectRow(data) && Array.isArray(data.choices) && data.choices.length === 1 && data.choices[0];
    if (!objectRow(first) || !objectRow(first.message)) return { status: "invalid" };
    if (first.finish_reason !== "stop") return { status: "unfinished" };
    const text = first.message.content;
    if (typeof text !== "string" || !text.trim()) return { status: "empty" };
    let value: unknown;
    try { value = JSON.parse(text); } catch { return { status: "invalid" }; }
    if (!objectRow(value) || typeof value.name !== "string" || !objectRow(value.arguments) || !validate(value))
      return { status: "invalid" };
    const args: Record<string, string> = {};
    for (const [key, argument] of Object.entries(value.arguments)) {
      if (typeof argument !== "string") return { status: "invalid" };
      if (!argument.trim()) return { status: "empty" };
      args[key] = argument;
    }
    if (value.name === "say" && !args.text) return { status: "empty" };
    return { status: "ok", choice: { name: value.name, arguments: args } };
  };
}

type Prior = { start: number; text: string; speaker: string; room: string };
export function decisionMeasures(command: Command, step: number, earlier: readonly Prior[], reply: Reply) {
  const answer = reply.status === "ok" ? reply.choice : null;
  const verb = answer?.name ?? null;
  const words = answer?.name === "say" && !answer.arguments.on ? answer.arguments.text ?? "" : "";
  const start = command.tick * step;
  const line = { start, text: words, speaker: command.agent, room: "" };
  const previous = earlier.filter(r => r.speaker === command.agent && r.start < start && start - r.start <= 300);
  const repeat = words ? phraseReuse([...previous, line]).rows.find(r => r.next === line) : undefined;
  const size = spokenWords(words);
  return { status: reply.status, verb, exact: isDeepStrictEqual(command.action, answer), localSpeech: !!words,
    physical: !!verb && ["go", "leave", "take", "hand", "use"].includes(verb), wait: verb === "wait",
    words: size, short: size > 0 && size <= 3, ...futureCues(words), repeat: !!repeat, identical: !!repeat?.identical };
}

export function trialOrder(order: string | undefined, slot: "H" | "T") {
  if (order?.split("").sort().join("") !== "BHT") throw Error("Incomplete counterbalancing order.");
  return order.indexOf("B") < order.indexOf(slot) ? ["baseline", "alternative"] as const : ["alternative", "baseline"] as const;
}

/** Explicitly selected local Ollama installation. Never follow a redirect
 * or pass the caller's headers, endpoint URL, credentials or API key. */
export function localDecisions(port: number, model: string, digest: string, send = fetch) {
  if (!Number.isSafeInteger(port) || port < 1 || port > 65535 || !model.trim() || !/^[a-f0-9]{64}$/u.test(digest))
    throw Error("Specify a local port, model and an exact model digest.");
  const base = "http://127.0.0.1:" + port;
  let verified = false;
  async function verify() {
    verified = false;
    const response = await send(base + "/api/tags", { redirect: "error", signal: AbortSignal.timeout(10_000) });
    const data: unknown = response.ok && await response.json();
    const models: unknown[] = objectRow(data) && Array.isArray(data.models) ? data.models : [];
    const matches = models.filter(m => objectRow(m) && m.name === model);
    if (matches.length !== 1 || !objectRow(matches[0]) || matches[0].digest !== digest)
      throw Error("Local model identity does not match the requested digest.");
    verified = true;
  }
  async function submit(body: RequestBody, read: (data: unknown) => Reply): Promise<Reply> {
    if (!verified || body.model !== model) throw Error("Verify the local model before testing a choice.");
    try {
      const r = await send(base + "/v1/chat/completions", { method: "POST", redirect: "error",
        body: JSON.stringify(body), headers: { "content-type": "application/json" }, signal: AbortSignal.timeout(120_000) });
      if (!r.ok) return { status: "unavailable" };
      const result: unknown = await r.json();
      if (!objectRow(result) || result.model !== model) return { status: "invalid" };
      return read(result);
    } catch { return { status: "unavailable" }; }
  }
  return { verify, submit };
}
