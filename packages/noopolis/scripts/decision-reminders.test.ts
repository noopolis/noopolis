import { expect, test } from "vitest";
import { compactReminders } from "./decision-reminders.ts";

const user = (content: string) => ({ role: "user", content });
const say = (text = "I'll make coffee.", extra = {}) => ({ role: "assistant",
  content: JSON.stringify({ name: "say", arguments: { text, ...extra } }) });
const commands = (text = "I'll make coffee.") => "09:15 you said “" + text + "”";
const heading = "Recent actions and words. Check these against older plans. ";
const earlier = (details = "09:15. Kitchen.") => user("\nEarlier observation\n" + details);
const last = (entries: string, result = "Said aloud. Within earshot: Ana.", time = "09:16.") =>
  user("Result: " + result + "\n\nCurrent observation\n" + time + " Table. " + heading + entries + "\nYou are Pat.\nChoose one action now.");
const body = (...messages: ReturnType<typeof user>[]) => ({ model: "mock", seed: 8, temperature: 0.55,
  messages: [{ role: "system", content: "Rules" }, ...messages], response_format: { type: "json_schema" } });

test("subtracts only exact dated reminders, retaining the original request, system, tool output and adjacent entries", () => {
  const entries = ["09:11 filled the kettle", commands(), "09:16 Ana said “Thanks.”", "09:16 tried to take tea (failed)"];
  const baseline = body(earlier(), say(), last(entries.join(" | ")));
  const copy = structuredClone(baseline), expected = body(earlier(), say(), last(entries.filter(e => e !== commands()).join(" | ")));
  expect(compactReminders(baseline)).toEqual({ request: expected, removed: 1 });
  expect(baseline).toEqual(copy);
  expect(compactReminders(expected)).toEqual({ request: expected, removed: 0 });
});

test("keeps exact prior clock through actions and ignores clock text in a memory prefix", () => {
  const use = { role: "assistant", content: JSON.stringify({ name: "use", arguments: { thing: "kettle" } }) };
  for (const prefix of ["", "New memory: 07:41. Coffee.\n", "Memories:\n- Talk at 07:41.\n- 10:15. Leave.\n\n"]) {
    const baseline = body(earlier(prefix + "Day 1 (Wed 25 Mar), 09:15. Kitchen."), use, user("Result: Done."), say(), last(commands()));
    const expected = structuredClone(baseline);
    const final = expected.messages.at(-1);
    if (!final) throw Error("Missing observation");
    final.content = final.content.replace(heading + commands(), "");
    expect(compactReminders(baseline)).toEqual({ request: expected, removed: 1 });
  }
});

test("does not borrow proof from a later action, a failed result or another channel", () => {
  const base = [earlier(), say(), last(commands())];
  for (const original of [
    body(earlier(), say(), last(commands(), "Can't speak.")),
    body(earlier(), say(undefined, { on: "phone" }), last(commands())),
    body(earlier(), say(undefined, { on: "" }), last(commands())),
    body(earlier("09:15. " + heading + commands()), say(), last("09:16 something else")),
    body(earlier(), say(), last(commands().replace("09:15", "09:16"))),
    body(earlier(), say(), last(commands().replace("you said", "Sam said"))),
    body(earlier(), { role: "assistant", content: "prefix\n" + say().content }, last(commands())),
    body(earlier(), say(), user("Result: Said aloud.")), body(...base.slice(1)),
    body(earlier(), say(), last(commands(), "Said aloud.", "09:14.")),
    body(earlier("Day 1, 09:15. Home."), say(), last(commands(), "Said aloud.", "Day 2, 09:16.")),
    body(earlier("No timestamp."), say(), last(commands())),
  ]) expect(compactReminders(original)).toEqual({ request: original, removed: 0 });
});

test("keeps ambiguous, duplicate, truncated, mixed and embedded quotes intact", () => {
  for (const e of [commands() + " | " + commands(), commands() + " left over", commands() + " | 09:16 Paul said “What?",
    "09:11 partial | " + commands() + " | " + heading + "09:15 left", commands().replace("coffee", "coff"),
    commands() + " | 09:16 Pat said “Wait | now.”"]) {
    expect(compactReminders(body(earlier(), say(), last(e))).removed).toBe(0);
  }
  for (const line of ["x".repeat(145), "some | thing", "“Coffee”", "one\ntwo"])
    expect(compactReminders(body(earlier(), say(line), last(commands(line)))).removed).toBe(0);
  const result = user("Result: Said aloud.\n\nEarlier observation\n09:15. Kitchen. " + heading + commands());
  expect(compactReminders(body(earlier(), say(), result, say(), last(commands()))).removed).toBe(0);
  expect(compactReminders(body(earlier(), say(), result, say("more"), last(commands()))).removed).toBe(0);
  expect(compactReminders(body(earlier(), say(), result, say(), last(commands("more")))).removed).toBe(0);
});
