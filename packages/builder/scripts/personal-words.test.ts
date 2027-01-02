import { expect, test, vi } from "vitest";
import { voiceLine, type WordsEndpoint } from "./personal-words.ts";

test("a timeout consumes a recorded attempt and a second reply replays", async () => {
  const run: WordsEndpoint = { source: "endpoint", ref: "test", baseUrl: "http://127.0.0.1:1", provider: "endpoint", key: "", model: "test" };
  const one = (replay: boolean) => {
    let count = 0;
    return voiceLine({ act: "greet", topic: "hello", listener: "a" }, 45,
      { run, seed: "test/speaker/words", next: () => ++count, replay, onCall() {} }, new AbortController().signal);
  };
  const response = (content: string) => Response.json({ choices: [{ message: { content } }] }, { headers: { "x-noopolis-applied-tick": "7" } });
  try {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValueOnce(new DOMException("timeout", "TimeoutError")).mockResolvedValueOnce(response('{"line":"Hi."}')));
    const live = await one(false);
    expect(live.words).toMatchObject([{ accepted: false, reply: "" }, { accepted: true }]);
    const tape = [...live.words];
    vi.stubGlobal("fetch", () => response(tape.shift()!.reply));
    expect(await one(true)).toEqual({ ...live, due: 7 });
    expect(tape).toHaveLength(0);
  } finally { vi.unstubAllGlobals(); }
});
