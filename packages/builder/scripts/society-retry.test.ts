import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { endpointComplete } from "./society-models.ts";
import { retryAfterMs, type ProviderWait } from "./society-retry.ts";

const quota = (seconds: string, status = 429) => new Response("private diagnostic", { status, headers: { "Retry-After": seconds } });
const ok = () => Response.json({ choices: [{ message: { content: "All set" } }] });
const request = { messages: [{ role: "user" as const, content: "Hello" }], tools: [] };
const answer = (send: typeof fetch, providerWait?: ProviderWait) =>
  endpointComplete("https://example.invalid/v1", "", "model", send, { retries: 3, providerWait });
const budget = (seconds: number): ProviderWait => ({ reservedMs: 0, limitMs: seconds * 1000, untilMs: 0 });

describe("respecting Retry-After without multiplying a shared pause by the number of minds", () => {
  beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(new Date("2026-03-15T12:00:00Z")); });
  afterEach(() => { vi.useRealTimers(); });

  it("recognizes seconds and HTTP dates on retryable responses only", () => {
    expect(retryAfterMs(quota("6068"))).toBe(6068000);
    expect(retryAfterMs(quota("Sun, 15 Mar 2026 12:01:30 GMT", 503))).toBe(90000);
    for (const raw of ["0", "1.5", "-20", "bad", "Fri, 13 Mar 2026 12:00:00 GMT"]) {
      expect(retryAfterMs(quota(raw))).toBe(0);
    }
    expect(retryAfterMs(quota("60", 401))).toBe(0);
  });
  it("keeps the payload unchanged, holds new callers and retries only after the requested time", async () => {
    const state = budget(6068), send = vi.fn<typeof fetch>().mockResolvedValueOnce(quota("6068")).mockImplementation(async () => ok());
    const first = answer(send, state)(request);
    await vi.advanceTimersByTimeAsync(30000);
    const second = answer(send, state)(request);
    await vi.advanceTimersByTimeAsync(6037999);
    expect(send).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);
    expect((await Promise.all([first, second])).map(x => x.text)).toEqual(["All set", "All set"]);
    expect(send).toHaveBeenCalledTimes(3);
    expect(new Set(send.mock.calls.map(([, init]) => init?.body)).size).toBe(1);
    expect(state.reservedMs).toBe(6068000);
  });

  it("counts only the union of overlapping holds and refuses a later budget overrun", async () => {
    const state = budget(15);
    const send = vi.fn<typeof fetch>().mockResolvedValueOnce(quota("10")).mockResolvedValueOnce(quota("15"))
      .mockImplementation(async () => ok());
    const both = Promise.all([answer(send, state)(request), answer(send, state)(request)]);
    await vi.advanceTimersByTimeAsync(14999);
    expect(send).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(1);
    await both;
    expect(state.reservedMs).toBe(15000);
    send.mockResolvedValueOnce(quota("20"));
    await expect(answer(send, state)(request)).rejects.toThrow("retry after 20s");
    expect(send).toHaveBeenCalledTimes(5);
  });

  it("does not retry early or disclose provider text when long holds are disabled", async () => {
    const send = vi.fn<typeof fetch>().mockResolvedValueOnce(quota("6000"));
    await expect(answer(send)(request)).rejects.toThrow(/^The endpoint answered 429 \(retry after 6000s\)$/u);
    expect(send).toHaveBeenCalledTimes(1);
  });

  it("is abortable while waiting without dispatching another call", async () => {
    const controller = new AbortController();
    const send = vi.fn<typeof fetch>().mockResolvedValueOnce(quota("300"));
    const pending = answer(send, budget(400))(request, controller.signal);
    await vi.advanceTimersByTimeAsync(50);
    controller.abort(Error("cancelled"));
    await expect(pending).rejects.toThrow("cancelled");
    expect(send).toHaveBeenCalledTimes(1);
    expect(vi.getTimerCount()).toBe(0);
  });
});
