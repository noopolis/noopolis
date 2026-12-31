import { expect, test } from "vitest";
import { structuredActionSeed } from "@noopolis/builder/society";
import { observeChoices } from "./observed-choices.ts";

const a = { tick: 2, kind: "verb", agent: "anne", round: 1, verb: "say", params: { text: "I'll grab a pencil." } };
const b = { ...a, agent: "ben", verb: "wait", params: {} };
const url = "http://127.0.0.1:8912/v1/chat/completions";

function request(agent: string, item: string, extra: Record<string, unknown> = {}) {
  const variant = (word: string) => ({ properties: { name: { enum: ["take"] }, arguments: { properties: { item: { enum: [word] } } } } });
  const schema = { anyOf: [variant(item), variant("cash 50")] };
  return { method: "POST", body: JSON.stringify({
    seed: structuredActionSeed("seed/" + agent, 1), model: "local", temperature: 0,
    messages: [{ role: "assistant", content: "private response" }],
    response_format: { json_schema: { name: "world_action", schema } }, ...extra,
  }) };
}

const ok = async () => Response.json({ secret: "reply" });

test("read only offered options, reverse completion order, and leave private reflection and reply bodies alone", async () => {
  const api = observeChoices(8912, "local", async (to, init) => {
    expect(to).toBe(url);
    expect(init?.redirect).toBe("error");
    expect(new Headers(init?.headers).has("authorization")).toBe(false);
    expect(init?.body).toContain("private response");
    return ok();
  });
  await api.send(url, request("ben", "book"));
  await api.send(url, request("anne", "unused", { response_format: undefined }));
  const received = await api.send(url, { ...request("anne", "pencil"), headers: { authorization: "private key" } });
  expect(await received.json()).toEqual({ secret: "reply" });
  const result = api.report([{ ...a, kind: "say", text: a.params.text, line: "a" }, a, b], "seed", 1, 32, true);
  expect(result).toMatchObject({ requests: 2, commands: 2, other: 1, extra: 0, pickups: { listed: 1 },
    choices: [{ command: 1, listed: { take: ["pencil"] } }, { command: 2, listed: { take: ["book"] } }] });
  expect(JSON.stringify(result)).not.toMatch(/cash|private|reply|secret|anne|ben|grab|unused/u);
  expect(api.report([a, b], "seed", 1, 32, false)).not.toHaveProperty("choices");
});

test("never silently assign a missing or duplicate menu and report a request without a world command", async () => {
  const api = observeChoices(8912, "local", ok);
  await api.send(url, request("anne", "pencil"));
  expect(() => api.report([a, b], "seed", 1, 32, false)).toThrow(/missing/i);
  await api.send(url, request("ben", "book"));
  expect(api.report([a], "seed", 1, 32, false)).toMatchObject({ requests: 2, commands: 1, extra: 1 });
  await api.send(url, request("ben", "different"));
  expect(() => api.report([a, b], "seed", 1, 32, true)).toThrow(/duplicate/i);
});

test("a failed transport does not replace a retry or create a second menu", async () => {
  let n = 0;
  const api = observeChoices(8912, "local", async () => ++n === 1 ? new Response("", { status: 503 }) : ok());
  await api.send(url, request("anne", "old"));
  await api.send(url, request("anne", "new"));
  expect(api.report([a], "seed", 1, 32, true)).toMatchObject({ requests: 1, failed: 1, choices: [{ listed: { take: ["new"] } }] });
});

test("only pass the designated loopback request through and do not let a bad configuration be swallowed", async () => {
  let sent = 0;
  expect(() => observeChoices(65536, "local", ok)).toThrow();
  for (const [to, body] of [[url + "?key", request("anne", "x")], [url.replace("8912", "8913"), request("anne", "x")],
    [url, request("anne", "x", { model: "other" })], [url, { method: "POST", body: "not JSON" }]] as const) {
    const api = observeChoices(8912, "local", async () => { sent++; return ok(); });
    await expect(api.send(to, body)).rejects.toThrow(/local/i);
    expect(() => api.report([a], "seed", 1, 32, false)).toThrow(/local/i);
  }
  expect(sent).toBe(0);
});

test("a listed plan in the live observer never includes names, device contents or raw speech", async () => {
  const api = observeChoices(8912, "local", ok);
  const text = "I'll make coffee, Ben, while the private letter dries.";
  await api.send(url, request("anne", "pencil"));
  const result = api.report([{ ...a, kind: "say", text, line: "x" }, { ...a, params: { text } }], "seed", 1, 6, true);
  expect(result.offers?.windows).toMatchObject([{ command: 1, activity: "make coffee", fullWindow: false, laterTicks: 0 }]);
  expect(JSON.stringify(result)).not.toMatch(/private|letter|anne|ben|purse/iu);
});
