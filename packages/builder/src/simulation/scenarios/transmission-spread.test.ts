// The real Berlin newsroom engine: Foreman reads a Building chat message and posts it twice, once to the newsroom room
// the network accepts and once to a room it denies. Each post is recorded once with its own message id, outcome and the
// receipt it rests on; only the accepted one spreads the message. A second session of the same input (a replay) writes
// the same events.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "vitest";
import { validateSociety, type Society } from "@noopolis/model";
import { registryDocument } from "../catalog/index.ts";
import { engineModule, prepareSession, transmissionLedger, type LiveSession, type SessionInput, type SimEvent } from "../live/index.ts";

const text = "Review test: chalk triangle.";
function newsroom(): Society {
  const town = registryDocument("society/scene-clank-and-slop");
  // The press shift design's daily network, with its newsroom room open to the newsroom's own team.
  const press = (JSON.parse(readFileSync(new URL("../catalog/press-shift.design.json", import.meta.url), "utf8")) as { society: Society }).society;
  town.liveSession = { ...town.liveSession, transmissions: [{ id: "review-chat", channel: "chat", at: "09:15", text, sender: "Building board", building: "home-foreman" }] } as Society["liveSession"];
  const [daily, ...others] = structuredClone(press.networks ?? []);
  const [room, ...rooms] = daily?.rooms ?? [];
  if (!daily || !room) throw Error("The press shift design has no daily newsroom room.");
  town.networks = [{ ...daily, rooms: [{ ...room, members: ["friedrichstadt"] }, ...rooms] }, ...others];
  town.liveDecisions = ["newsroom", "unavailable"].map((room, index) => ({ id: "repost-" + room, agent: "foreman", tick: 4 + index,
    choices: [{ weight: 1, action: { type: "say", text, room, network: "daily" } }] })) as Society["liveDecisions"];
  return validateSociety(town);
}

test("each post of a bulletin names its message and outcome, only the accepted one spreads it, and a replay writes the same events", async () => {
  const input = prepareSession(newsroom()).input;
  assert.ok(input);
  const engine: { createSession(input: SessionInput): LiveSession } = await import("data:text/javascript;base64," + Buffer.from(engineModule()).toString("base64"));
  const run = (): { events: SimEvent[]; messages: { id: string; status: string }[] } => {
    const session = engine.createSession(input);
    const steps = Array.from({ length: 8 }, () => session.step(0));
    return { events: steps.at(-1)!.frame.transmissions ?? [], messages: steps.flatMap((s) => s.messages as { id: string; status: string }[]) };
  };
  const live = run();
  assert.deepEqual(live.messages.map((m) => [m.id, m.status]), [["browser-agent:repost-newsroom", "delivered"], ["browser-agent:repost-unavailable", "denied"]]);
  const shared = live.events.filter((e) => e.kind === "transmission.shared");
  // Each post names its own message and the network's outcome; both rest on Foreman's receipt.
  assert.deepEqual(shared.map((e) => [e.event_id, (e.payload.value as { status: string }).status, e.cause_event_ids]), [
    ["transmission:review-chat:shared:foreman:browser-agent:repost-newsroom", "delivered", ["transmission:review-chat:received:foreman"]],
    ["transmission:review-chat:shared:foreman:browser-agent:repost-unavailable", "denied", ["transmission:review-chat:received:foreman"]]]);
  assert.deepEqual(transmissionLedger(live.events)[0]!.shared.map((s) => s.messageId), ["browser-agent:repost-newsroom"], "only the accepted post spreads it");
  const value = shared[0]!.payload.value as { messageId: string; room: string; chain: string[]; minute: number };
  assert.deepEqual([value.messageId, value.room, value.chain], ["browser-agent:repost-newsroom", "newsroom",
    ["transmission:review-chat:origin", "transmission:review-chat:delivered:foreman", "transmission:review-chat:received:foreman"]]);
  assert.equal(value.minute, Math.round(value.minute * 1e6) / 1e6, "a clean run minute");
  assert.equal(new Set(live.events.map((e) => e.event_id)).size, live.events.length, "each event once");
  assert.deepEqual(run().events, live.events, "a replay of the same input writes the same events");
}, 300_000);
