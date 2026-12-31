import { decisionOffers, listedChoices, transferCoverage, visibleChoices } from "./decision-offers.ts";
import { objectRow, recordedCommands } from "./recorded-endpoint.ts";
import { pickupOffers } from "./pickup-offers.ts";

/** A local run may include other calls, including private reflection. Forward
 * the requests unchanged and retain only the options of structured body calls.
 * Pair by the per-person decision seed, never by response arrival order. */
export function observeChoices(port: number, model: string, transport = fetch) {
  if (!Number.isSafeInteger(port) || port < 1 || port > 65535 || !model.trim()) throw Error("Invalid local port or model.");
  const endpoint = "http://127.0.0.1:" + port + "/v1/chat/completions";
  const menus = new Map<number, ReturnType<typeof listedChoices>>();
  let other = 0, failed = 0, failure: Error | undefined;
  function invalid() {
    failure ??= Error("Expected a local chat request for the specified model.");
    return failure;
  }
  const send: typeof fetch = async (url, init) => {
    if (url !== endpoint || init?.method !== "POST" || typeof init.body !== "string") throw invalid();
    let body: unknown;
    try { body = JSON.parse(init.body); } catch { throw invalid(); }
    if (!objectRow(body) || !Array.isArray(body.messages) || body.model !== model) throw invalid();
    const format = body.response_format;
    const spec = objectRow(format) && objectRow(format.json_schema) ? format.json_schema : null;
    const isAction = spec?.name === "world_action";
    const seed = body.seed;
    const menu = isAction ? listedChoices(spec.schema) : null;
    const headers = { "content-type": "application/json", "X-Caller": "noopolis-eval" };
    let response: Response;
    try {
      response = await transport(endpoint, { method: "POST", body: init.body, signal: init.signal ?? null, headers, redirect: "error" });
    } catch (error) { failed++; throw error; }
    if (!response.ok) failed++;
    else if (!isAction) other++;
    else if (typeof seed !== "number" || !Number.isSafeInteger(seed)) failure ??= Error("Missing local request seed.");
    else if (menus.has(seed)) failure ??= Error("Duplicate successful request seed.");
    else menus.set(seed, menu);
    return response;
  };

  function report(events: Record<string, unknown>[], seed: string, step: number, ticks: number, includeChoices: boolean) {
    if (failure) throw failure;
    const choices = recordedCommands(events, seed).map(c => {
      const menu = menus.get(c.request);
      if (menu === undefined) throw Error("Missing local request for command " + (c.index + 1));
      return { ...c, menu };
    });
    return { requests: menus.size, commands: choices.length, extra: menus.size - choices.length, failed, other,
      ...(includeChoices && { offers: decisionOffers(events, step, ticks, choices), transfers: transferCoverage(choices), choices: choices.map(c => ({ command: c.index + 1, listed: visibleChoices(c.menu) })) }),
      pickups: pickupOffers(events, step, ticks, choices) };
  }
  return { send, report };
}
