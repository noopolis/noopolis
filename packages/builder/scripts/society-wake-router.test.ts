import { describe, expect, it, vi } from "vitest";
import { networkRoom, phoneRoom, placeRoom, type NetworkSpec } from "@noopolis/model";
import { loadMindModule } from "./mind-payload.ts";
import { runRooms } from "./society-networks.ts";
import { societyModule, type MoltnetTransport } from "./society-payload.ts";
import { createWakeRouter, RoomAccessDeniedError, type WakeDelivery } from "./society-wake-router.ts";

const mind = societyModule(await loadMindModule() as unknown as Record<string, unknown>);

describe("Moltnet wake router", () => {
  it("never wakes the sender from its own message under any wake policy", () => {
    const wakes: WakeDelivery[] = [];
    const router = createWakeRouter({
      rooms: [
        { id: "open", members: ["mara", "julian"], policy: "all" },
        { id: "chat", members: ["mara", "julian"], policy: "mentions" },
        { id: "threads", members: ["mara", "julian"], policy: "thread_only" },
      ],
      handles: { mara: "mara", julian: "julian" },
      onWake: (wake) => wakes.push(wake),
    });

    const a = router.route({ room: "open", agent: "mara", text: "Hello @mara and @julian", messageId: "m1" });
    expect(a.map((w) => w.recipient)).toEqual(["julian"]);

    const b = router.route({ room: "chat", agent: "mara", text: "Note to self @mara", messageId: "m2" });
    expect(b).toEqual([]);

    router.route({ room: "threads", agent: "mara", text: "Starting a thread", messageId: "root-1" });
    const c = router.route({ room: "threads", agent: "mara", text: "Replying to myself @mara", messageId: "m3", threadId: "root-1" });
    expect(c).toEqual([]);
    expect(wakes.map((w) => w.recipient)).toEqual(["julian"]);
  });

  it("enforces all four room wake policies (all, mentions, never, thread_only) and per-member overrides", () => {
    const router = createWakeRouter({
      rooms: [
        { id: "r-all", members: ["mara", "julian", "nico"], policy: "all" },
        { id: "r-mentions", members: ["mara-paz", "julian-paz", "nico"], policy: "mentions" },
        { id: "r-never", members: ["mara", "julian"], policy: "never" },
        { id: "r-thread", members: ["mara", "julian", "nico"], policy: "thread_only" },
        { id: "r-mixed", members: ["mara", "julian", "nico"], policy: "mentions", memberPolicies: { julian: "all", nico: "never" } },
      ],
      handles: { "mara-paz": "mara", "julian-paz": "julian" },
    });

    // "all": wakes everyone except sender
    expect(router.route({ room: "r-all", agent: "mara", text: "Morning everyone", messageId: "a1" }).map((w) => [w.recipient, w.reason]))
      .toEqual([["julian", "all"], ["nico", "all"]]);

    // "mentions": case-insensitive @handle and @agentId, ignoring emails and non-members
    expect(router.route({ room: "r-mentions", agent: "mara-paz", text: "Ping @JULIAN and @NICO, ignore mail@mara.com and @outsider", messageId: "m1" }).map((w) => [w.recipient, w.reason]))
      .toEqual([["julian-paz", "mention"], ["nico", "mention"]]);
    expect(router.route({ room: "r-mentions", agent: "nico", text: "Checking @MARA-PAZ directly", messageId: "m2" }).map((w) => w.recipient))
      .toEqual(["mara-paz"]);
    expect(router.route({ room: "r-mentions", agent: "nico", text: "No mentions here", messageId: "m3" })).toEqual([]);

    // "never": wakes nobody even when explicitly mentioned
    expect(router.route({ room: "r-never", agent: "mara", text: "Hey @julian urgent!", messageId: "n1" })).toEqual([]);

    // "thread_only": top-level post wakes nobody; reply wakes tracked thread participants (not uninvolved members)
    expect(router.route({ room: "r-thread", agent: "mara", text: "Top-level notice", messageId: "t-root" })).toEqual([]);
    expect(router.route({ room: "r-thread", agent: "julian", text: "Following up", messageId: "t-r1", threadId: "t-root" }).map((w) => [w.recipient, w.reason]))
      .toEqual([["mara", "thread"]]);
    expect(router.route({ room: "r-thread", agent: "nico", text: "Looping in", messageId: "t-r2", threadId: "t-root" }).map((w) => w.recipient))
      .toEqual(["mara", "julian"]);
    expect(router.route({ room: "r-thread", agent: "mara", text: "Standalone thread with explicit participant", messageId: "t-r3", threadId: "t-ext", threadParticipants: ["nico"] }).map((w) => w.recipient))
      .toEqual(["nico"]);

    // per-member overrides: julian wakes on "all", nico stays "never" even if mentioned
    expect(router.route({ room: "r-mixed", agent: "mara", text: "Hey @nico", messageId: "x1" }).map((w) => w.recipient))
      .toEqual(["julian"]);
  });

  it("honors representative mention inheritance for nested teams and team room members", () => {
    const router = createWakeRouter({
      rooms: [
        // Team "desk" is listed as a member directly; its representative "kit" is expanded as eligible.
        { id: "floor", members: ["mara", "desk", "ivy"], policy: "mentions" },
        { id: "council", members: ["mara-ego", "julian"], policy: "mentions" },
      ],
      teams: [
        { id: "desk", handle: "desk", representative: "kit" },
        { id: "press", handle: "press", parentId: "desk" },
        { id: "copy", handle: "copy-desk", parentId: "press", representative: "ivy" },
      ],
      representatives: {
        "mara-council": "mara-ego",
        "inner-sub": "mara-council",
      },
    });

    // Mentioning nested team @press (no own rep) inherits parent "desk"'s representative "kit".
    expect(router.route({ room: "floor", agent: "mara", text: "Check with @PRESS before noon.", messageId: "rep-1" }).map((w) => w.recipient))
      .toEqual(["kit"]);
    // Mentioning @desk directly also wakes "kit".
    expect(router.route({ room: "floor", agent: "mara", text: "Paging @desk now.", messageId: "rep-2" }).map((w) => w.recipient))
      .toEqual(["kit"]);
    // Mentioning child team @copy-desk with its own representative wakes "ivy" (not "kit").
    expect(router.route({ room: "floor", agent: "mara", text: "Send draft to @copy-desk.", messageId: "rep-3" }).map((w) => w.recipient))
      .toEqual(["ivy"]);
    // Chained representatives map resolves nested handle to "mara-ego".
    expect(router.route({ room: "council", agent: "julian", text: "Need @inner-sub sign-off.", messageId: "rep-4" }).map((w) => w.recipient))
      .toEqual(["mara-ego"]);
    // Sender filtering still holds when representative mentions their own team handle.
    expect(router.route({ room: "floor", agent: "kit", text: "Status update for @press.", messageId: "rep-5" })).toEqual([]);
  });

  it("deduplicates wakes by (recipientId, messageId) and fallback (room, agent, text, tick)", () => {
    const router = createWakeRouter({
      rooms: [{ id: "newsroom", members: ["mara", "julian", "nico"], policy: "all" }],
    });

    const first = router.route({ room: "newsroom", agent: "mara", text: "Draft ready", messageId: "msg-42", tick: 10 });
    expect(first.map((w) => w.recipient)).toEqual(["julian", "nico"]);
    // Replaying the same messageId never double-wakes either recipient, even on a later tick.
    expect(router.route({ room: "newsroom", agent: "mara", text: "Draft ready", messageId: "msg-42", tick: 11 })).toEqual([]);

    // Without messageId, deduplicates by stable (room, agent, text, tick).
    const noId1 = router.route({ room: "newsroom", agent: "mara", text: "Retryable line", tick: 20 });
    expect(noId1.map((w) => w.recipient)).toEqual(["julian", "nico"]);
    expect(router.route({ room: "newsroom", agent: "mara", text: "Retryable line", tick: 20 })).toEqual([]);
    // Same text on a later tick is a distinct message and wakes again.
    expect(router.route({ room: "newsroom", agent: "mara", text: "Retryable line", tick: 21 }).map((w) => w.recipient)).toEqual(["julian", "nico"]);
  });

  it("rejects unauthorized senders and readers on private rooms with RoomAccessDeniedError", async () => {
    const sendSpy = vi.fn(async () => ({ message_id: "msg-1" }));
    const readSpy = vi.fn(async () => ({ messages: [] }));
    const base: MoltnetTransport = { send: sendSpy, roomMessages: readSpy };

    const router = createWakeRouter({
      rooms: [{ id: "mara-private", members: ["mara", "mara-ego"], policy: "all", private: true }],
      tokenAgents: { "tok-mara": "mara", "tok-ego": "mara-ego", "tok-julian": "julian" },
    });
    const transport = router.wrap(base);

    // Unauthorized direct route throws before delivering any wakes
    expect(() => router.route({ room: "mara-private", agent: "julian", text: "Peeking in" })).toThrow(RoomAccessDeniedError);

    // Unauthorized transport.send rejects BEFORE reaching inner transport
    await expect(transport.send(
      { from: { type: "agent", id: "julian" }, target: { kind: "room", room_id: "mara-private" }, parts: [{ kind: "text", text: "Hi" }] },
      { token: "tok-julian" },
    )).rejects.toMatchObject({ name: "RoomAccessDeniedError", room: "mara-private", agent: "julian", operation: "write" });
    expect(sendSpy).not.toHaveBeenCalled();

    // Predictable unregistered token or caller-supplied agentId spoofing is rejected
    await expect(transport.send(
      { from: { type: "agent", id: "mara" }, target: { kind: "room", room_id: "mara-private" }, parts: [{ kind: "text", text: "Spoof" }] },
      { token: "mara-token", agentId: "mara" },
    )).rejects.toThrow(RoomAccessDeniedError);
    // Member impersonating another member is also rejected
    await expect(transport.send(
      { from: { type: "agent", id: "mara" }, target: { kind: "room", room_id: "mara-private" }, parts: [{ kind: "text", text: "Impersonate" }] },
      { token: "tok-ego" },
    )).rejects.toThrow(RoomAccessDeniedError);
    expect(sendSpy).not.toHaveBeenCalled();

    // Unauthorized roomMessages read rejects BEFORE reaching inner transport
    await expect(transport.roomMessages("mara-private", { limit: 10 }, { token: "tok-julian" }))
      .rejects.toMatchObject({ name: "RoomAccessDeniedError", room: "mara-private", agent: "julian", operation: "read" });
    expect(readSpy).not.toHaveBeenCalled();

    // Authorized member with bound token can send and read
    await transport.send(
      { from: { type: "agent", id: "mara" }, target: { kind: "room", room_id: "mara-private" }, parts: [{ kind: "text", text: "Allowed" }] },
      { token: "tok-mara" },
    );
    await transport.roomMessages("mara-private", { limit: 10 }, { token: "tok-ego" });
    expect(sendSpy).toHaveBeenCalledTimes(1);
    expect(readSpy).toHaveBeenCalledTimes(1);
  });

  it("integrates with runRooms over Moltnet memoryTransport without modifying @noopolis/moltnet", async () => {
    const wakes: WakeDelivery[] = [];
    const sent: { room: string; agent: string; text: string }[] = [];
    const networks: NetworkSpec[] = [
      { id: "internet", recipe: "internet", name: "Internet", places: ["flat"], members: null },
      { id: "household-flat", recipe: "household", name: "Flat home network", places: ["flat"], members: ["mara", "julian"] },
    ];
    const { transport } = runRooms(mind, ["mara", "julian", "nico"], [{ id: "flat", name: "Flat" }], networks, (msg) => sent.push(msg), {
      handles: { mara: "mara", julian: "julian", nico: "nico" },
      onWake: (wake) => wakes.push(wake),
      tick: () => 5,
    });

    // Phone room wakes recipient ("all"), never sender
    await transport.send({ from: { type: "agent", id: "mara" }, target: { kind: "room", room_id: phoneRoom("mara", "julian") }, parts: [{ kind: "text", text: "Grab milk?" }] }, { token: "mara-token" });
    // Place transcript room has policy "never" -> no wake
    await transport.send({ from: { type: "agent", id: "mara" }, target: { kind: "room", room_id: placeRoom("flat") }, parts: [{ kind: "text", text: "Hey @julian aloud" }] }, { token: "mara-token" });
    // Network room uses "mentions" -> wakes only @nico
    await transport.send({ from: { type: "agent", id: "mara" }, target: { kind: "room", room_id: networkRoom("internet") }, parts: [{ kind: "text", text: "Delivery at 9 @nico" }] }, { token: "mara-token" });
    // Outsider "nico" denied on private household network room
    await expect(transport.send(
      { from: { type: "agent", id: "nico" }, target: { kind: "room", room_id: networkRoom("household-flat") }, parts: [{ kind: "text", text: "Sneaking in" }] },
      { token: "nico-token" },
    )).rejects.toThrow(RoomAccessDeniedError);

    expect(sent).toHaveLength(3);
    expect(wakes.map((w) => [w.room, w.recipient, w.reason])).toEqual([
      [phoneRoom("mara", "julian"), "julian", "all"],
      [networkRoom("internet"), "nico", "mention"],
    ]);
  });
});
