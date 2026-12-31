// Offline response source for one structured run. Every request consumes
// exactly one recorded command. Never infer a missing round from its neighbors.
import { listedChoices } from "./decision-menu.ts";
import { structuredActionSeed } from "@noopolis/builder/society";

export const offlineEndpoint = "http://127.0.0.1:1/v1";
export const objectRow = (v: unknown): v is Record<string, unknown> =>
  v !== null && typeof v === "object" && !Array.isArray(v);

export function recordedCommands(events: readonly Record<string, unknown>[], seed: string) {
  const issued = new Set<number>();
  return events.filter(e => e.kind === "verb").map((e, index) => {
    const { agent, round, tick, verb, params } = e;
    if (typeof agent !== "string" || !agent || typeof verb !== "string" || !verb || !objectRow(params)
      || typeof round !== "number" || !Number.isSafeInteger(round) || round < 1
      || typeof tick !== "number" || !Number.isSafeInteger(tick) || tick < 0)
      throw Error("No explicit structured choice for command " + (index + 1));
    const request = structuredActionSeed(seed + "/" + agent, round);
    if (issued.has(request)) throw Error("Ambiguous decision seed at command " + (index + 1));
    issued.add(request);
    return { request, index, tick, agent, round, action: { name: verb, arguments: params } };
  });
}

export type Command = ReturnType<typeof recordedCommands>[number];

function priorSpeech(message: unknown) {
  if (!objectRow(message) || message.role !== "assistant" || typeof message.content !== "string") return false;
  try {
    const v: unknown = JSON.parse(message.content);
    return objectRow(v) && v.name === "say" && objectRow(v.arguments) && !v.arguments.on && typeof v.arguments.text === "string";
  } catch { return false; }
}

// An earlier turn can resume on the tick another person first observes
// the room. A local response must not overtake a wake that was already
// logged before its effect. Wait only for the first recorded request in
// that wake, only within the same tick. Never generate a missing request.
function priorEvents(events: readonly Record<string, unknown>[], order: Command[]) {
  const open = new Map<string, { tick: number; next: number }>();
  const required = new Map<number, number[]>();
  const dispatched = new Set<number>();
  let index = 0;
  for (const e of events) {
    if (e.kind === "session") open.clear();
    if (typeof e.agent !== "string") continue;
    // A text drafted on an earlier tick may reach the mailbox before
    // the first command returns. Same-tick successors already yield.
    if (e.kind === "phone" && e.composed === true && e.tick === order[index]?.tick && e.tick !== order[index - 1]?.tick)
      dispatched.add(index);
    if (e.kind === "wake" && typeof e.tick === "number") open.set(e.agent, { tick: e.tick, next: index });
    if (e.kind === "decided") open.delete(e.agent);
    if (e.kind !== "verb") continue;
    const wake = open.get(e.agent);
    open.delete(e.agent);
    if (wake && wake.next < index && wake.tick === e.tick && order[wake.next]?.tick === e.tick) {
      const group = required.get(wake.next) ?? [];
      group.push(index);
      required.set(wake.next, group);
    }
    index++;
  }
  return { required, dispatched };
}

export function recordedEndpoint(events: readonly Record<string, unknown>[], seed: string, model: string,
  temperature: number, timeoutMs = 20_000, capture?: (index: number, body: Record<string, unknown>) => void) {
  const order = recordedCommands(events, seed);
  if (!order.length) throw Error("No structured commands in this interval.");
  const { required, dispatched } = priorEvents(events, order);
  const waiting = new Map(order.map(c => [c.request, c]));
  const queued = new Map<number, { release: () => void; reject: (error: Error) => void }>();
  const menus = new Map<number, ReturnType<typeof listedChoices>>();
  const seen: { index: number; priorSpeech: boolean }[] = [];
  let next = 0, failure: Error | undefined, timer: ReturnType<typeof setTimeout> | undefined;

  function cancel(error: Error) {
    failure ??= error;
    clearTimeout(timer);
    for (const ready of queued.values()) ready.reject(failure);
    queued.clear();
    return failure;
  }

  // A room may finish before an earlier command from a different room.
  // Allow a same-tick response to settle before releasing its successor.
  // This scheduling heuristic alone never certifies a replay.
  function settle() {
    timer = setTimeout(() => { timer = undefined; advance(); }, 125);
  }

  function advance() {
    if (timer || failure) return;
    const head = queued.get(next);
    if (!head || required.get(next)?.some(i => !queued.has(i))) return;
    if (dispatched.delete(next)) return settle();
    const current = order[next];
    queued.delete(next++);
    head.release();
    if (next < order.length && order[next]?.tick === current?.tick) settle();
    else if (queued.size) setImmediate(advance);
  }

  function response(c: Command) {
    return new Promise<Response>((resolve, reject) => {
      const deadline = setTimeout(() => {
        const missing = queued.has(next) ? required.get(next)?.find(i => !queued.has(i)) : undefined;
        cancel(Error("No matching request for command " + ((missing ?? next) + 1)));
      }, timeoutMs);
      queued.set(c.index, {
        reject: cause => { clearTimeout(deadline); reject(cause); },
        release() {
          clearTimeout(deadline);
          resolve(Response.json({ choices: [{ index: 0, finish_reason: "stop",
            message: { role: "assistant", content: JSON.stringify(c.action) } }] }));
        },
      });
      // A real request returns on a later event-loop turn. Let local
      // completions (including another body's last tool) run first.
      setImmediate(advance);
    });
  }

  const send: typeof fetch = async (input, init) => {
    if (failure) throw failure;
    const url = typeof input === "string" ? input : "url" in input ? input.url : input.href;
    if (url !== offlineEndpoint + "/chat/completions" || init?.method !== "POST" || typeof init.body !== "string")
      throw cancel(Error("The replay accepts only offline structured decisions."));
    let body: unknown;
    try { body = JSON.parse(init.body); }
    catch { throw cancel(Error("Invalid replay request.")); }
    if (!objectRow(body) || body.model !== model || body.temperature !== temperature || !Array.isArray(body.messages)
      || !objectRow(body.response_format) || !objectRow(body.response_format.json_schema)
      || body.response_format.json_schema.name !== "world_action" || typeof body.seed !== "number")
      throw cancel(Error("An unrecorded or differently configured request cannot be replayed."));
    const command = waiting.get(body.seed);
    if (!command) throw cancel(Error("Unmatched decision after " + next + " delivered commands. No missing response was supplied."));
    waiting.delete(body.seed);
    menus.set(command.index, listedChoices(body.response_format.json_schema.schema));
    seen.push({ index: command.index, priorSpeech: body.messages.some(priorSpeech) });
    capture?.(command.index, body);
    return response(command);
  };

  function verify() {
    if (failure) throw failure;
    if (waiting.size || queued.size || next !== order.length) throw cancel(Error("Replay ended with missing decisions."));
    return { commands: order.length, priorLocalSpeech: seen.filter(c => c.priorSpeech).length,
      sameTick: order.filter((c, i) => order[i - 1]?.tick === c.tick).length };
  }
  function candidates() {
    verify();
    const prior = new Set(seen.filter(c => c.priorSpeech).map(c => c.index));
    return order.filter(c => prior.has(c.index) && !(c.action.name === "say" && c.action.arguments.on))
      .map(({ index, agent, tick, request, action }) => ({ index, agent, tick, request, verb: action.name }));
  }
  function choices() {
    verify();
    return order.map(c => ({ ...c, menu: menus.get(c.index) ?? null }));
  }
  return { send, verify, candidates, choices, error: () => failure, close: () => { cancel(Error("Replay closed.")); } };
}
