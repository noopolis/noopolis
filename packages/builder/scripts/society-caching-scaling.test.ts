import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { boundedHistory, chatStream, compactWakeHistory, type ChatMessage } from "./chat-adapter.ts";
import { loadMindModule } from "./mind-payload.ts";
import type { AgentMindSpec, Whereabouts, WorldView } from "./society-bodies.ts";
import { councilSystem, deliberate, HELD_BACK, HELD_BACK_TEACHER } from "./society-council.ts";
import { COUNCIL_CADENCE, shouldConveneCouncil } from "./society-council-gate.ts";
import { lineRecords } from "./society-lines.ts";
import { modelCallFields } from "./society-model-calls.ts";
import { compactTools, endpointComplete, parseEndpointUsage, serializeTurnCalls } from "./society-models.ts";
import { societyModule } from "./society-payload.ts";
import { createTalkBridge, inFlight } from "./society-talk-bridge.ts";
import { roomTalk } from "./society-talk.ts";
import { createWorld, worldPlace } from "./society-world.ts";

const mind = societyModule(await loadMindModule() as unknown as Record<string, unknown>);
const sha = (text: string): string => createHash("sha256").update(text).digest("hex");
const settle = async (): Promise<void> => { for (let i = 0; i < 20; i += 1) await new Promise((resolve) => setTimeout(resolve, 0)); };

describe("prompt prefix caching, cache telemetry, selective councils, and 24h scaling", () => {
  it("keeps systemPrompt byte-identical across all council calls and extends prompt prefix monotonically", async () => {
    const parts = [
      { name: "Persona", voice: "Warm and calm." },
      { name: "Ego", voice: "Practical planner." },
      { name: "Shadow", voice: "Hides the rent debt." },
      { name: "Self", voice: "Seeks honesty." },
    ];
    const speaker = { name: "Julián", role: "Sound engineer", story: "Freelance sound engineer in Almagro.", duties: "Mix podcasts at home.", soul: "Dry humor.", parts };
    const seen: { system: string; prompt: string; part: string }[] = [];

    for (const [time, where, others, heard] of [
      ["08:15", "Flat 3B", "Mara (Teacher)", ["Mara: Morning, the kettle is boiling."]],
      ["19:40", "Día supermarket", "Nico (Cashier)", ["Nico: We are low on flour today."]],
    ] as const) {
      await deliberate({
        speaker, others, where, time, heard: [...heard], localModel: false,
        memories: ["Borrowed rent from Nico on Tuesday.", "Podcast client delayed invoice."],
        ask: async (system, prompt, part) => {
          seen.push({ system, prompt, part: part ?? "" });
          if (part === "Julián decides") return "FOLLOW: Persona\nSAY: Good point, let's sort out dinner first.";
          return "Push angle for " + (part ?? "voice") + " right now.";
        },
      });
    }

    // All 10 calls across 2 completely different times, rooms, companions, and parts share ONE byte-identical systemPrompt.
    expect(seen).toHaveLength(10);
    expect(new Set(seen.map((call) => sha(call.system))).size).toBe(1);
    expect(seen[0]?.system).toBe(councilSystem(speaker, true));

    // Within a single council (calls 0..4), each call starts with the exact [baseScene + prior voices] prefix of the prior call!
    const firstCouncil = seen.slice(0, 5);
    const baseScene = firstCouncil[0]!.prompt.split("\n\nNow advise ")[0]!;
    for (const call of firstCouncil) expect(call.prompt.startsWith(baseScene)).toBe(true);
    const voicesAtCall3 = firstCouncil[3]!.prompt.split("\n\nNow advise ")[0]!;
    expect(firstCouncil[4]!.prompt.startsWith(voicesAtCall3)).toBe(true);
  });

  it("parses cached tokens across OpenAI, Anthropic, and Gemini shapes, forwards X-Caller, and logs cacheRead/cacheWrite", async () => {
    expect(parseEndpointUsage({ prompt_tokens: 1500, completion_tokens: 80, prompt_tokens_details: { cached_tokens: 1200 } }))
      .toEqual({ input: 1500, output: 80, cacheRead: 1200 });
    expect(parseEndpointUsage({ input_tokens: 300, output_tokens: 90, cache_read_input_tokens: 1100, cache_creation_input_tokens: 200 }))
      .toEqual({ input: 1600, output: 90, cacheRead: 1100, cacheWrite: 200 });
    expect(parseEndpointUsage({ prompt_tokens: 2000, completion_tokens: 45, cached_content_token_count: 1600 }))
      .toEqual({ input: 2000, output: 45, cacheRead: 1600 });

    const seenHeaders: Headers[] = [];
    const seenBodies: Record<string, unknown>[] = [];
    const send = (async (_url: string | URL | Request, init?: RequestInit) => {
      seenHeaders.push(new Headers(init?.headers));
      seenBodies.push(JSON.parse(String(init?.body)) as Record<string, unknown>);
      return Response.json({
        usage: { prompt_tokens: 1400, completion_tokens: 60, prompt_tokens_details: { cached_tokens: 1050 } },
        choices: [{ message: { content: "Mate is ready." } }],
      });
    }) as typeof fetch;

    const complete = endpointComplete("https://subproxy.local:8317/v1", "k", "gemini-neon", send, { headers: { "X-Caller": "noopolis-test" } });
    const stream = chatStream(mind, { api: "openai-completions", provider: "endpoint", model: "gemini-neon" }, complete);
    const done = await stream({}, { systemPrompt: "You are Mara.", messages: [{ role: "user", content: "Morning." }] }).result?.();
    expect(seenHeaders[0]?.get("x-caller")).toBe("noopolis-test");
    expect(seenBodies[0]).not.toHaveProperty("prompt_cache_key");

    const gptComplete = endpointComplete("https://subproxy.local:8317/v1", "k", "gpt-6.1-terra", send);
    await gptComplete({ messages: [{ role: "system", content: "You are Mara." }, { role: "user", content: "Turn 1." }], tools: [] });
    await gptComplete({ messages: [{ role: "system", content: "You are Mara." }, { role: "user", content: "Turn 2." }], tools: [] });
    expect(typeof seenBodies[1]?.["prompt_cache_key"]).toBe("string");
    expect(seenBodies[1]?.["prompt_cache_key"]).toBe(seenBodies[2]?.["prompt_cache_key"]);

    const fields = modelCallFields(
      { purpose: "talk", agent: "mara" },
      { source: "endpoint", ref: "e", provider: "endpoint", model: "gemini-neon", baseUrl: "https://subproxy.local:8317/v1", key: "k" },
      { systemPrompt: "You are Mara.", messages: [{ role: "user", content: "Morning." }] },
      done, "model-1", 10, 42,
    );
    expect(fields.tokens).toEqual({ input: 1400, output: 60, total: 1460, cacheRead: 1050 });
  });

  it("retries transient 502/429 and network failures with backoff when retries > 0", async () => {
    let calls = 0;
    const flaky = (async () => {
      calls += 1;
      if (calls === 1) throw TypeError("fetch failed");
      if (calls === 2) return new Response("bad gateway", { status: 502 });
      return new Response(JSON.stringify({ choices: [{ message: { content: "Recovered." } }], usage: { prompt_tokens: 10, completion_tokens: 2 } }), { status: 200 });
    }) as unknown as typeof fetch;
    const complete = endpointComplete("https://subproxy.local:8317/v1", "k", "gpt-6.1-terra", flaky, { retries: 3 });
    const reply = await complete({ messages: [{ role: "user", content: "Hi" }], tools: [] });
    expect(calls).toBe(3);
    expect(reply.text).toBe("Recovered.");
  });

  it("skips closing HTTP turns after terminal verbs in fastClose mode while continuing after non-terminal verbs or errors", async () => {
    let calls = 0;
    const send = (async () => {
      calls += 1;
      return new Response(JSON.stringify({ choices: [{ message: { content: "Follow-up." } }], usage: { prompt_tokens: 10, completion_tokens: 2 } }), { status: 200 });
    }) as unknown as typeof fetch;
    const complete = endpointComplete("https://subproxy.local:8317/v1", "k", "claude-sonnet-5-5-low", send, { fastClose: true });
    // After a clean `say`, fastClose ends locally with 0 HTTP calls.
    const afterSay = await complete({
      messages: [
        { role: "user", content: "08:00." },
        { role: "assistant", content: "", tool_calls: [{ id: "c1", type: "function", function: { name: "say", arguments: "{\"text\":\"Hi\"}" } }] },
        { role: "tool", content: "Said aloud. Within earshot: Mara.", tool_call_id: "c1" },
      ],
      tools: [],
    });
    expect(afterSay).toEqual({ text: "Done.", calls: [], skipped: true });
    expect(calls).toBe(0);

    // After a non-terminal `take`, fastClose still allows the agent to speak next.
    const afterTake = await complete({
      messages: [
        { role: "user", content: "08:00." },
        { role: "assistant", content: "", tool_calls: [{ id: "c2", type: "function", function: { name: "take", arguments: "{\"item\":\"masks\"}" } }] },
        { role: "tool", content: "You take surgical masks from Elena.", tool_call_id: "c2" },
      ],
      tools: [],
    });
    expect(afterTake.text).toBe("Follow-up.");
    expect(calls).toBe(1);
  });

  it("deduplicates Daimon Memory context and Wake envelopes forward-only without busting prefix caches, and compacts tool schemas", () => {
    const sys: ChatMessage = { role: "system", content: "You are Lucía." };
    const mem = (extra?: string) =>
      "## Memory context\n\nAgent: lucia\n\nActive scope: global\n\nActive room: global\n\n- agent:lucia/scope:global: memory.registered\nTranslates crime novels.\n\n- agent:lucia/scope:global: memory.registered\nMarried Diego in 2008."
      + (extra ? "\n\n- agent:lucia/scope:global: memory.registered\n" + extra : "");
    const env = (id: string, body: string) => mem(id === "w3" ? "Bought flour at Día." : undefined)
      + "\n\nWake event:\n\n## Wake\nid: " + id + "\nkind: schedule\nfrom: operator\nnetwork: global\nroom: global\n\n" + body;
    const w1: ChatMessage[] = [{ role: "user", content: env("w1", "Day 1, 07:55. In Vega family.") }, { role: "assistant", content: "Done." }];
    const w2: ChatMessage[] = [{ role: "user", content: env("w2", "07:56.\nDiego said: Hi.") }, { role: "assistant", content: "Done." }];
    const w3: ChatMessage[] = [{ role: "user", content: env("w3", "09:30.\nArrived at Día.") }];

    const c1 = compactWakeHistory([sys, ...w1]);
    const c2 = compactWakeHistory([sys, ...w1, ...w2]);
    const c3 = compactWakeHistory([sys, ...w1, ...w2, ...w3]);
    // Prefix stays byte-identical across turns 1 -> 2 -> 3.
    expect(c2.slice(0, c1.length)).toEqual(c1);
    expect(c3.slice(0, c2.length)).toEqual(c2);
    // Wake 1 keeps unique memories once cleanly; Wake 2 strips all duplicates & ## Wake envelope; Wake 3 emits ONLY new memory.
    expect(c1[1]?.content).toBe("Memories:\n- Translates crime novels.\n- Married Diego in 2008.\n\nDay 1, 07:55. In Vega family.");
    expect(c2[3]?.content).toBe("07:56.\nDiego said: Hi.");
    expect(c3[5]?.content).toBe("New memory: Bought flour at Día.\n09:30.\nArrived at Día.");

    // compactTools shrinks verbose parameter schemas while preserving required fields and enums.
    const compacted = compactTools([{
      type: "function",
      function: {
        name: "say",
        description: "Long verbose original description that wastes tokens every call.",
        parameters: {
          type: "object", required: ["text"], additionalProperties: false,
          properties: {
            text: { type: "string", minLength: 1, maxLength: 4096, description: "What you say aloud or on a network." },
            volume: { type: "string", enum: ["whisper", "normal", "shout"], description: "whisper, normal or shout." },
          },
        },
      },
    }]);
    const fn = compacted[0]!.function;
    expect(fn.description).toContain("Speak aloud");
    expect(fn.parameters).toEqual({
      type: "object", required: ["text"],
      properties: {
        text: { type: "string", description: "line to say" },
        volume: { type: "string", enum: ["whisper", "normal", "shout"], description: "whisper, normal, or shout" },
      },
    });
  });

  it("compacts multi-wake history in deterministic cache-preserving chunks over 200+ wakes", () => {
    const sys: ChatMessage = { role: "system", content: "Immutable system prompt." };
    const mkWake = (i: number): ChatMessage[] => [
      { role: "user", content: "Wake " + i },
      { role: "assistant", content: "Reply " + i },
    ];
    const snaps: ChatMessage[][] = [];
    let all: ChatMessage[] = [sys];
    for (let i = 0; i < 12; i += 1) {
      all = [...all, ...mkWake(i)];
      snaps.push(boundedHistory(all, 6, 3));
    }
    // Wakes 0..5 grow monotonically (100% prefix hit on every step).
    for (let i = 1; i <= 5; i += 1) expect(snaps[i]!.slice(0, snaps[i - 1]!.length)).toEqual(snaps[i - 1]);
    // Wake 6 compacts cleanly at wake boundary down to wakes [4, 5, 6] (system + 6 messages).
    expect(snaps[6]!.map((m) => m.content)).toEqual(["Immutable system prompt.", "Wake 4", "Reply 4", "Wake 5", "Reply 5", "Wake 6", "Reply 6"]);
    // Wakes 7..9 grow monotonically again from wake 6's compacted prefix!
    for (let i = 7; i <= 9; i += 1) expect(snaps[i]!.slice(0, snaps[i - 1]!.length)).toEqual(snaps[i - 1]);

    // Over 200 wakes, size remains strictly bounded to system + at most 6 wakes (13 messages).
    const huge = [sys, ...Array.from({ length: 200 }, (_, i) => mkWake(i)).flat()];
    const bounded = boundedHistory(huge, 6, 3);
    expect(bounded.length).toBeLessThanOrEqual(1 + 6 * 2);
    expect(bounded[0]).toEqual(sys);
    expect(bounded.at(-1)?.content).toBe("Reply 199");
  });

  it("uses selective Jungian councils to cut mundane banter calls while preserving salient and breakthrough councils", async () => {
    const parts = ["Persona", "Ego", "Shadow", "Animus", "Self"];
    expect(COUNCIL_CADENCE).toBe(4);
    // Scene open, changed or acute clinical health, salient talk (past speaker prefix), breakthrough proximity, and cadence trigger council.
    expect(shouldConveneCouncil({ mode: "selective", parts, won: [], speakerTurns: 1, saidCount: 0, heard: [], news: [], health: "", avoidCount: 0 })).toBe(true);
    expect(shouldConveneCouncil({ mode: "selective", parts, won: [], speakerTurns: 1, saidCount: 2, heard: ["Mara: Pass the toast."], news: [], health: "", avoidCount: 0 })).toBe(false);
    expect(shouldConveneCouncil({ mode: "selective", parts, won: [], speakerTurns: 2, saidCount: 3, heard: ["Rosa Paz: Kettle is on."], news: [], health: "", avoidCount: 0 })).toBe(false);
    expect(shouldConveneCouncil({ mode: "selective", parts, won: [], speakerTurns: 2, saidCount: 3, heard: ["Mara: Sorry, the drawer is stuck and my mother Beatriz called Nico to lie down."], news: [], health: "", avoidCount: 0 })).toBe(false);
    expect(shouldConveneCouncil({ mode: "selective", parts, won: [], speakerTurns: 2, saidCount: 3, heard: ["Mara: What's wrong? You're not telling me why you were on the phone."], news: [], health: "", avoidCount: 0 })).toBe(true);
    expect(shouldConveneCouncil({ mode: "selective", parts, won: [], speakerTurns: 2, saidCount: 3, heard: ["Mara: Do we still owe them for the masks?"], news: [], health: "", avoidCount: 0 })).toBe(true);
    expect(shouldConveneCouncil({ mode: "selective", parts, won: [], speakerTurns: 2, saidCount: 3, heard: ["Mara: Pass the toast."], news: [], health: "You are on SAME 107 respiratory standby for Almagro.", healthChanged: false, avoidCount: 0 })).toBe(false);
    expect(shouldConveneCouncil({ mode: "selective", parts, won: [], speakerTurns: 2, saidCount: 3, heard: ["Mara: Pass the toast."], news: [], health: "You have a 38.2°C fever.", healthChanged: true, avoidCount: 0 })).toBe(true);
    expect(shouldConveneCouncil({ mode: "selective", parts, won: [], speakerTurns: 2, saidCount: 3, heard: ["Mara: Pass the toast."], news: [], health: "You have a high fever (39.1°C) and urgently need help.", healthChanged: false, avoidCount: 0 })).toBe(true);
    expect(shouldConveneCouncil({ mode: "selective", parts, won: [], speakerTurns: 2, saidCount: 3, heard: ["Mara: Did you borrow the rent from Nico?"], news: [], health: "", avoidCount: 0 })).toBe(true);
    expect(shouldConveneCouncil({ mode: "selective", parts, won: [], speakerTurns: 2, saidCount: 3, heard: ["Mara: Pass the toast."], news: [], health: "", avoidCount: 1 })).toBe(false);
    expect(shouldConveneCouncil({ mode: "selective", parts, won: Array(HELD_BACK - 1).fill("Persona"), speakerTurns: 2, saidCount: 3, heard: ["Mara: Pass the toast."], news: [], health: "", avoidCount: 0 })).toBe(true);
    expect(shouldConveneCouncil({ mode: "selective", parts, won: Array(HELD_BACK - 1).fill("Persona"), speakerTurns: 2, saidCount: 3, heard: ["Mara: Pass the toast."], news: [], health: "", avoidCount: 0, localModel: false })).toBe(false);
    expect(shouldConveneCouncil({ mode: "selective", parts, won: Array(HELD_BACK_TEACHER - 1).fill("Persona"), speakerTurns: 2, saidCount: 3, heard: ["Mara: Pass the toast."], news: [], health: "", avoidCount: 0, localModel: false })).toBe(true);
    expect(shouldConveneCouncil({ mode: "selective", parts, won: [], speakerTurns: COUNCIL_CADENCE, saidCount: 5, heard: ["Mara: Pass the toast."], news: [], health: "", avoidCount: 0 })).toBe(true);

    // End-to-end roomTalk comparison: selective mode uses fewer than half the calls of always mode on calm morning banter.
    const runMode = async (councilMode: "always" | "selective") => {
      const jung = parts.map((name) => ({ name, voice: name + " voice." }));
      const agents: AgentMindSpec[] = [
        { id: "mara", name: "Mara", body: "mechanical", rules: "deterministic", voice: false, home: "flat", parts: jung },
        { id: "julian", name: "Julián", body: "mechanical", rules: "deterministic", voice: false, home: "flat", parts: jung },
      ];
      const where: Record<string, Whereabouts> = { mara: { place: "flat", moving: false }, julian: { place: "flat", moving: false } };
      const lines = [
        "The kettle just clicked off for breakfast.", "Toasting sourdough bread right now.", "Watering the basil on the balcony shelf.",
        "Sorting the fresh pencils on the desk.", "Listening to vinyl records softly.", "Folding laundry from the rack today.",
        "Checking the clouds over the courtyard.", "Wiping the ceramic cups after tea.",
      ];
      const room: { who: string; text: string }[] = [];
      let calls = 0, councils = 0, idx = 0;
      const talk = roomTalk({
        agents, councilMode, localModel: false, cast: () => "",
        view: { time: "08:30", minute: 510, places: [{ id: "flat", name: "Flat 3B", kind: "home" }], where: (id) => where[id] ?? { moving: false } },
        heard: () => room.slice(-16).map((l) => (l.who === "mara" ? "Mara" : "Julián") + ": " + l.text),
        say: (who, text) => { room.push({ who, text }); },
        speak: () => async (_system, prompt) => {
          calls += 1;
          if (prompt.includes("FOLLOW:")) return "FOLLOW: Persona\nSAY: " + (lines[idx++] ?? "Quiet afternoon here " + idx + ".");
          if (prompt.includes("Now advise ")) return "Keep breakfast light.";
          return lines[idx++] ?? "Calm afternoon here " + idx + ".";
        },
        said: () => undefined,
        deliberated: () => { councils += 1; },
        failed: (error) => { throw error; },
      });
      for (let beat = 0; beat < 16; beat += 1) { talk(beat); await settle(); }
      return { spoken: room.length, calls, councils };
    };

    const always = await runMode("always");
    const selective = await runMode("selective");
    expect(always.spoken).toBeGreaterThanOrEqual(6);
    expect(selective.spoken).toBe(always.spoken);
    expect(selective.councils).toBeGreaterThanOrEqual(1);
    expect(selective.councils).toBeLessThan(always.councils);
    expect(selective.calls).toBeLessThan(always.calls * 0.5);
  });

  it("keeps nightly dream consolidation working on Day 2+ even after >120 spoken lines saturate the ring buffer", async () => {
    const clock = { day: 0, minute: 1380, time: "23:00" };
    const at: Whereabouts = { place: "flat", moving: false };
    const flat = worldPlace({ id: "flat", name: "Flat 3B", kind: "home" });
    const view: WorldView = { get time() { return clock.time; }, get minute() { return clock.minute; }, get day() { return clock.day; }, places: [flat], where: () => at };
    const agents: AgentMindSpec[] = [
      { id: "roll-mara", name: "Mara", role: "Teacher", body: "mechanical", rules: "deterministic", voice: true, home: "flat" },
      { id: "roll-julian", name: "Julián", role: "Sound engineer", body: "mechanical", rules: "deterministic", voice: true, home: "flat" },
    ];
    const world = createWorld({ seed: "rollover", agents, places: [flat], view, wake: () => undefined });
    const flight = inFlight();
    const dreamSystems: string[] = [], dreamPrompts: string[] = [];
    const bridge = createTalkBridge({
      mind, seed: "rollover", agents, world, view, records: lineRecords(), startDate: "2020-03-25", localModel: false, track: flight.track,
      cast: () => "", transcript: () => undefined,
      speak: () => async (system, prompt, part) => {
        if (part === "dream") { dreamSystems.push(system); dreamPrompts.push(prompt); return "Remembered the long day clearly."; }
        return "Quiet evening.";
      },
      onSay: () => undefined, onCouncil: () => undefined, onInner: () => undefined, onAct: () => undefined,
      onFailed: (error) => { throw error; },
    });

    // Day 1: saturate both agents' 120-line ring buffers.
    for (let i = 0; i < 130; i += 1) world.speak(i % 2 === 0 ? "roll-mara" : "roll-julian", "Day one chatter number " + i, "normal");
    clock.day = 1; clock.minute = 5; clock.time = "00:05";
    bridge.step(1);
    await flight.idle();
    expect(dreamPrompts).toHaveLength(2);

    // Day 2: add new lines after the ring buffer is already full at 120 entries.
    world.speak("roll-mara", "Day two fresh promise about calling Beatriz.", "normal");
    clock.day = 2; clock.minute = 5; clock.time = "00:05";
    bridge.step(2);
    await flight.idle();
    expect(dreamPrompts).toHaveLength(4);
    expect(dreamPrompts.slice(2).every((p) => p.includes("Day two fresh promise about calling Beatriz."))).toBe(true);
    // Dream system prompts stay byte-identical across Day 1 and Day 2 for each agent!
    expect(dreamSystems[0]).toBe(dreamSystems[2]);
    expect(dreamSystems[1]).toBe(dreamSystems[3]);
  });
});

it("never promotes unstructured quotes to speech and sends only one line per model turn", async () => {
  const content = 'I could tell her "I dislike this" but I decide to say nothing.';
  const send = async () => new Response(JSON.stringify({ choices: [{ message: { content } }] }));
  const complete = endpointComplete("https://example.invalid", "", "fixture", send, { fastClose: true });
  const response = await complete({
    messages: [{ role: "user", content: "People: a neighbor." }],
    tools: [{ type: "function", function: { name: "say", description: "Speak", parameters: {} } }],
  });
  expect(response.calls).toEqual([]);
  const spoken = { name: "say", arguments: { text: "Hello." } };
  const move = { name: "go", arguments: { to: "kitchen" } };
  expect(serializeTurnCalls([spoken, { name: "say", arguments: { text: "Bye." } }, move])).toEqual([spoken, move]);
});
