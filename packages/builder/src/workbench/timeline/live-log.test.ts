import assert from "node:assert/strict";
import { test } from "vitest";
import type { Society } from "@noopolis/model";
import type { SessionInput } from "../../simulation/live/index.ts";
import { isMentionPart } from "../shared/index.ts";
import { frameLaws, lawLine, lawLogLine, lawParts, newLawEntries, type LawEntry } from "./LawPanel.tsx";
import { strFromU8, unzipSync } from "fflate";
import { dayCaption, eventLines, runBundle, sessionPlayback, type FrameReply } from "./live-log.ts";

const project: Society = {
  id: "press-shift",
  name: "Press shift",
  description: "Newsroom",
  teams: [
    { id: "desk", name: "Copy desk", groupType: "Organization", parentId: null, description: "", mode: "", dynamics: "", color: "blue" },
    { id: "press", name: "Print works", groupType: "Organization", parentId: null, description: "", mode: "", dynamics: "", color: "coral" },
    { id: "guild", name: "Editorial board", groupType: "Circle", parentId: null, description: "", mode: "", dynamics: "", color: "gold" },
  ],
  outdoorPlaces: [
    { id: "courtyard", name: "Press Courtyard", kind: "square", district: "guild" },
  ],
  people: [
    { id: "kit", name: "Spool-8", role: "Operator", story: "", goal: "", instructions: "", teamIds: ["desk"], tools: [] },
    { id: "mara", name: "Pica-4", role: "Editor", story: "", goal: "", instructions: "", teamIds: ["desk"], tools: [] },
  ],
  relations: [],
};

const baseInput: SessionInput = {
  settings: {
    version: 1,
    world: "Simfile",
    ticks: 30,
    startMinute: 480,
    warnings: [],
    anchors: { annex: "press/floor-1" },
    unmapped: ["offstage-dock"],
    roadLabels: { "road/canal": "Canal Road" },
  },
  world: "",
  manifests: {},
  seed: "seed",
  organizationRoot: "",
  publicVariables: [],
  places: {
    desk: { label: "Copy desk" },
    press: { label: "Print works" },
    annex: { label: "Press Annex" },
    courtyard: { label: "Press Courtyard" },
    "offstage-dock": { label: "Offstage Dock" },
  },
  cohortIds: ["commuters"],
};

function frameReply(overrides: Partial<FrameReply>): FrameReply {
  return {
    type: "frame",
    frame: { tick: 4, loop: 0, agents: [{ id: "kit", place: "press" }, { id: "visitor.3", place: "courtyard" }] },
    simTime: 240,
    localMinute: 484,
    events: [],
    messages: [],
    actResults: [],
    done: false,
    warnings: [],
    ...overrides,
  };
}

test("eventLines turns presence, message, dm, rule, road and rejection events into structured mention parts", () => {
  const reply = frameReply({
    messages: [
      { from: "mara", text: "Spool-8 should head to Print works now.", status: "delivered" },
      { from: "ghost", text: "ignored", status: "refused", reason: "denied" },
    ],
    events: [
      { kind: "presence.left", actor: "kit", target: "desk", payload: { place: "desk" } },
      { kind: "presence.arrived", actor: "kit", target: "annex", payload: { place: "annex" } },
      { kind: "presence.arrived", actor: "commuters.5", target: "courtyard", payload: { place: "courtyard" } },
      { kind: "presence.arrived", actor: "visitor.3", target: "offstage-dock", payload: { place: "offstage-dock" } },
      { kind: "world.dm", actor: "@world", target: "agent:mara", payload: { content: "Print works finished the first edition." } },
      { kind: "world.message", actor: "@world", target: "guild", payload: { value: "Meeting starts at dusk." } },
      { kind: "rule.fired", actor: "cross_to_press", target: "press", payload: {} },
      { kind: "rule.fired", actor: "press_arrival", target: "global", payload: {} },
      { kind: "navigation.closed", target: "road/canal", payload: {} },
    ],
    actResults: [{ status: "rejected", reason: "closed" }],
  });

  const lines = eventLines(reply, project, baseInput);
  assert.equal(lines.length, 12);

  // Delivered message: only m.from is a mention; names inside free text stay plain text.
  const msg = lines[0]!;
  assert.equal(msg.text, "Pica-4 · Spool-8 should head to Print works now.");
  assert.deepEqual(msg.parts, [
    { kind: "agent", id: "mara", label: "Pica-4", action: "follow-agent" },
    " · Spool-8 should head to Print works now.",
  ]);

  // Unknown message sender stays plain text (no broken target).
  const refused = lines[1]!;
  assert.equal(refused.text, "ghost · Message refused (denied)");
  assert.deepEqual(refused.parts.filter(isMentionPart), []);

  // presence.left links both agent and place.
  assert.deepEqual(lines[2]!.parts, [
    { kind: "agent", id: "kit", label: "Spool-8", action: "follow-agent" },
    " left ",
    { kind: "place", id: "desk", label: "Copy desk", action: "visit-place" },
  ]);

  // presence.arrived resolves anchored place to its scene anchor id.
  assert.deepEqual(lines[3]!.parts, [
    { kind: "agent", id: "kit", label: "Spool-8", action: "follow-agent" },
    " arrived at ",
    { kind: "place", id: "press/floor-1", label: "Press Annex", action: "visit-place" },
  ]);

  // Crowd cohort member and outdoor place both resolve as mentions.
  assert.deepEqual(lines[4]!.parts, [
    { kind: "crowd", id: "commuters.5", label: "commuters.5", action: "follow-agent" },
    " arrived at ",
    { kind: "place", id: "courtyard", label: "Press Courtyard", action: "visit-place" },
  ]);

  // Live crowd member resolves, while unmapped place stays plain text.
  assert.deepEqual(lines[5]!.parts, [
    { kind: "crowd", id: "visitor.3", label: "visitor.3", action: "follow-agent" },
    " arrived at ",
    "Offstage Dock",
  ]);

  // world.dm links agent:mara from e.target without matching "Print works" in content.
  assert.deepEqual(lines[6]!.parts, [
    "World to ",
    { kind: "agent", id: "mara", label: "Pica-4", action: "follow-agent" },
    " · Print works finished the first edition.",
  ]);

  // world.message targeting a group links the group.
  assert.deepEqual(lines[7]!.parts, [
    "World to ",
    { kind: "group", id: "guild", label: "Editorial board", action: "visit-place" },
    " · Meeting starts at dusk.",
  ]);

  // rule.fired links structured target when a target exists, and omits link for "global".
  assert.deepEqual(lines[8]!.parts, [
    "cross to press",
    " · ",
    { kind: "place", id: "press", label: "Print works", action: "visit-place" },
  ]);
  assert.deepEqual(lines[9]!.parts, ["press arrival"]);

  // Road and act rejection lines remain plain text.
  assert.deepEqual(lines[10]!.parts, ["Canal Road closed"]);
  assert.deepEqual(lines[11]!.parts, ["Action refused · closed"]);
});

test("a session's first tick sets everyone down at home without saying they arrived", () => {
  const placed = frameReply({ frame: { tick: 0, loop: 0, agents: [{ id: "kit", place: "desk" }] }, events: [
    { kind: "presence.arrived", actor: "kit", target: "desk", payload: { place: "desk", tick: 0 } },
  ] });
  assert.deepEqual(eventLines(placed, project, baseInput), []);
  const walked = frameReply({ events: [{ kind: "presence.arrived", actor: "kit", target: "desk", payload: { place: "desk", tick: 4 } }] });
  assert.equal(eventLines(walked, project, baseInput)[0]?.text, "Spool-8 arrived at Copy desk");
});

test("lawParts and lawLogLine resolve structured actor and reported subject mentions for live and replay", () => {
  const enacted: LawEntry = {
    tick: 2,
    event: {
      version: 1,
      rule: undefined,
      change: {
        kind: "enact",
        id: "night-press",
        day: 0,
        time: "00:02",
        by: "mara",
        rule: {
          id: "night-press",
          title: "Night press",
          attributes: [],
          deontic: "must",
          aim: "lock the doors",
          conditions: "after midnight",
          orElse: "a warning",
        },
      },
    },
  };
  assert.deepEqual(lawParts(project, enacted), [
    { kind: "agent", id: "mara", label: "Pica-4", action: "follow-agent" },
    " enacted Night press (v1)",
  ]);
  assert.equal(lawLine(project, enacted), "Pica-4 enacted Night press (v1)");
  assert.equal(lawLogLine(project, enacted, "08:02").actorId, "mara");

  const reported: LawEntry = {
    tick: 5,
    event: {
      version: 0,
      rule: undefined,
      change: {
        kind: "report",
        id: "rep-1",
        day: 0,
        time: "00:05",
        by: "mara",
        ruleId: "night-press",
        subject: "kit",
        note: "left the press unlocked",
      },
    },
  };
  assert.deepEqual(lawParts(project, reported), [
    { kind: "agent", id: "mara", label: "Pica-4", action: "follow-agent" },
    " reported a violation of night-press",
    " against ",
    { kind: "agent", id: "kit", label: "Spool-8", action: "follow-agent" },
  ]);
});

test("a run bundle zips each file from its pieces, the playback under noopolis/", async () => {
  const bundle = runBundle(["{\"tick\":0}\n", "{\"tick\":1}\n"], [
    { path: "world/ledger.jsonl", chunks: ["a\n", "b\n", "c\n"] },
    { path: "world/empty.json", chunks: [] },
  ]);
  const files = unzipSync(new Uint8Array(await bundle.arrayBuffer()));
  assert.deepEqual(Object.fromEntries(Object.entries(files).map(([path, bytes]) => [path, strFromU8(bytes)])), {
    "noopolis/session.jsonl": "{\"tick\":0}\n{\"tick\":1}\n",
    "world/ledger.jsonl": "a\nb\nc\n",
    "world/empty.json": "",
  });
});

test("a downloaded session reads back as its playback, from a run zip or bare JSONL", async () => {
  const playback = "{\"tick\":0}\n{\"tick\":1}\n";
  const bundle = runBundle([playback], [{ path: "world/ledger.jsonl", chunks: ["a\n"] }]);
  assert.equal(sessionPlayback(new Uint8Array(await bundle.arrayBuffer())), playback);
  assert.equal(sessionPlayback(new TextEncoder().encode(playback)), playback);
});

test("the day caption counts the run's days from its clock and names the weekday, past the first pass", () => {
  // Opens Monday at 07:00 with 15 s ticks; an open-ended run's passes and daylight both start the frame's minute again.
  const run = { minutesPerTick: 0.25, settings: { startMinute: 420 } } as Pick<SessionInput, "minutesPerTick" | "settings">;
  assert.equal(dayCaption(0, run), "Monday, day 1");
  assert.equal(dayCaption((1440 - 420) * 4 - 1, run), "Monday, day 1");
  assert.equal(dayCaption((1440 - 420) * 4, run), "Tuesday, day 2");
  // Friday 16:00, then Saturday 10:00 and Monday of the next week.
  assert.equal(dayCaption((4 * 1440 + 960 - 420) * 4, run), "Friday, day 5");
  assert.equal(dayCaption((5 * 1440 + 600 - 420) * 4, run), "Saturday, day 6");
  assert.equal(dayCaption((7 * 1440 - 420) * 4, run), "Monday, day 8");
});

test("a jump keeps the accepted ballot time in the law history and activity feed", () => {
  const town: Society = { ...project, civics: {
    roles: [], rulebook: { name: "Code", rules: [] },
    hearing: { proposal: "vote", members: [], evidence: [], activities: [] },
    agenda: [{ id: "vote", day: 0, time: "08:05", by: "mara", kind: "enact",
      rule: { id: "quiet", title: "Quiet", attributes: [], deontic: "must-not", aim: "sing", conditions: "", orElse: "" } }],
  } };
  const act = { act_id: "browser-agent:civic.vote", value: 1 };
  const reply = frameReply({ frame: { tick: 22, loop: 0, agents: [] }, events: [{ kind: "world.act", payload: act }] });
  const entries = frameLaws(town, reply, { ...baseInput, minutesPerTick: 1 });
  assert.deepEqual(entries.map(row => [row.tick, lawLogLine(town, row, "08:22").time]), [[5, "08:05"]]);
});

test("a worker handover reports each scheduled law change once in the current history", () => {
  const change = (id: string, tick: number): LawEntry => ({ tick, event: { version: 1, rule: undefined,
    change: { kind: "repeal", id, day: 0, time: "06:16", by: "senator", ruleId: id } } });
  const first = change("repeal-water", 2), repeated = change("repeal-water", 3), other = change("repeal-fine", 3);
  assert.deepEqual(newLawEntries([first], [repeated, other, other]), [other]);
  assert.deepEqual(newLawEntries([], [first, repeated]), [first]);
});
