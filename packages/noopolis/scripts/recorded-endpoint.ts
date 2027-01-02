// Offline response source for one structured run. Every request consumes
// exactly one recorded command. Never infer a missing round from its neighbors.
import { listedChoices } from "./decision-menu.ts";
import { PERSONAL_CHOICE_VERSION, RECORDED_RULES, structuredActionSeed } from "@noopolis/builder/society";

export const offlineEndpoint = "http://127.0.0.1:1/v1";
export const objectRow = (v: unknown): v is Record<string, unknown> =>
  v !== null && typeof v === "object" && !Array.isArray(v);

const isTick = (v: unknown): v is number => typeof v === "number" && Number.isSafeInteger(v) && v >= 0;

/** Acts chosen by the person's own rule, from the tape. The replay recomputes the rule, so only the
 * wordings a model gave are handed back. A choice the model made itself stays an ordinary command. */
function personalChoices(events: readonly Record<string, unknown>[]) {
  const acts = new Set<Record<string, unknown>>(), words = new Map<number, { reply: string; tick: number; late: boolean }>();
  const open = new Map<string, Record<string, unknown>>();
  const fail = (i: number) => Error("The tape contradicts a personal choice at event " + (i + 1));
  for (const [i, e] of events.entries()) {
    if (typeof e.agent !== "string") continue;
    const due = open.get(e.agent);
    if (due) {
      open.delete(e.agent);
      if (e.kind !== "verb" || e.tick !== due.tick || e.verb !== due.verb || JSON.stringify(e.params) !== JSON.stringify(due.params)) throw fail(i);
      acts.add(e);
    }
    if (e.kind !== "personal-choice") continue;
    if (!e.agent || typeof e.version !== "string" || typeof e.route !== "string" || !isTick(e.tick)) throw fail(i);
    for (const w of Array.isArray(e.words) ? e.words as unknown[] : []) {
      if (!objectRow(w) || typeof w.seed !== "number" || typeof w.reply !== "string") throw fail(i);
      if (words.has(w.seed)) throw Error("Ambiguous wording seed at event " + (i + 1));
      words.set(w.seed, { reply: w.reply, tick: e.tick, late: e.applied === false && e.dropped === "cutoff" });
    }
    if (e.applied !== false && e.route !== "legacy") open.set(e.agent, e);
  }
  if (open.size) throw fail(events.length);
  return { acts, words };
}

/** Only explicitly supported local rules. Earlier tapes have no transition posts.
 * Mixed versions still fail checkRule. No tape can select executable code. */
export function recordedRules(events:readonly Record<string,unknown>[]) {
  const personal=events.find(e=>e.kind==="personal-choice");
  if (personal) {
    for (const n of RECORDED_RULES) if (personal.version==="personal-v"+n) return n;
    return;
  }
  // A nonpersonal run may have heard a kettle without interrupting any task.
  if (events.some(e=>e.kind==="task-change" || (e.kind==="kettle-heard" && e.wake===false))) return;
  if (events.some(e=>e.kind==="pan-left")) return 10;
  if (events.some(e=>e.kind==="kettle-click" || e.kind==="kettle-heating")) return 9;
  return 7;
}

/** Say it plainly when a tape needs another rule, or has acts that cannot repeat exactly. The byte check alone would only report a first difference. */
export function checkRule(events: readonly Record<string, unknown>[], version: string | null = PERSONAL_CHOICE_VERSION) {
  if (events.some(e => e.kind === "personal-choice" && e.route === "legacy"))
    throw Error("Somebody was riding and acted outside the personal choice. Such a recording cannot replay exactly.");
  const other = version !== null && events.find(e => e.kind === "personal-choice" && e.version !== version);
  if (other) throw Error("These choices were made with rule " + String(other.version) + ". This checkout has " + String(version) + ".");
}

/** A run without a provider asks for nothing. Any request means that the replay left the tape. */
export function silentEndpoint(events: readonly Record<string, unknown>[]) {
  const { acts } = personalChoices(events);
  let failure: Error | undefined;
  const send: typeof fetch = () => Promise.reject(failure ??= Error("A recording without a provider sent a request."));
  function verify() {
    if (failure) throw failure;
    return { commands: 0, ...(acts.size && { local: acts.size, words: 0 }), priorLocalSpeech: 0, sameTick: 0 };
  }
  return { send, verify, candidates: () => [], choices: () => [], error: () => failure, close: () => {} };
}

export function recordedCommands(events: readonly Record<string, unknown>[], seed: string) {
  const issued = new Set<number>(), { acts } = personalChoices(events);
  return events.filter(e => e.kind === "verb" && !acts.has(e)).map((e, index) => {
    const { agent, round, tick, verb, params } = e;
    if (typeof agent !== "string" || !agent || typeof verb !== "string" || !verb || !objectRow(params)
      || typeof round !== "number" || !Number.isSafeInteger(round) || round < 1
      || !isTick(tick))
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
function priorEvents(events: readonly Record<string, unknown>[], order: Command[], acts: ReadonlySet<Record<string, unknown>>) {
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
    if (acts.has(e)) continue;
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
  temperature: number, timeoutMs = 20_000, capture?: (index: number, body: Record<string, unknown>) => void, openWords: readonly number[] = []) {
  const order = recordedCommands(events, seed), { acts, words } = personalChoices(events), asked = new Set<number>();
  const pending = new Set(openWords);
  if (pending.size !== openWords.length || openWords.some(k=>words.has(k))) throw Error("Ambiguous pending wording.");
  if (!order.length && !acts.size && !pending.size && !words.size) throw Error("No structured commands in this interval.");
  const { required, dispatched } = priorEvents(events, order, acts);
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
    if (!objectRow(body) || body.model !== model || !Array.isArray(body.messages)
      || !objectRow(body.response_format) || !objectRow(body.response_format.json_schema))
      throw cancel(Error("An unrecorded or differently configured request cannot be replayed."));
    if (body.response_format.json_schema.name === "personal_words" && typeof body.seed === "number") {
      if (pending.delete(body.seed)) return new Response(null,{status:204,headers:{"x-noopolis-open":"1"}});
      const said = words.get(body.seed);
      if (!said || asked.has(body.seed)) throw cancel(Error("Unmatched wording after " + asked.size + " delivered."));
      asked.add(body.seed);
      // The run holds the words until the tick at which they were applied. The recording can also have ended first.
      return Response.json({ choices: [{ index: 0, finish_reason: "stop", message: { role: "assistant", content: said.reply } }] },
        { headers: { "x-noopolis-applied-tick": String(said.tick), ...(said.late && { "x-noopolis-dropped": "1" }) } });
    }
    if (body.temperature !== temperature || body.response_format.json_schema.name !== "world_action" || typeof body.seed !== "number")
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
    if (pending.size || waiting.size || queued.size || asked.size !== words.size || next !== order.length) throw cancel(Error("Replay ended with missing decisions."));
    return { commands: order.length, ...(acts.size && { local: acts.size, words: words.size }), priorLocalSpeech: seen.filter(c => c.priorSpeech).length,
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
