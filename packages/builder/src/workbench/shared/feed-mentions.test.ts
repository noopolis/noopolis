import assert from "node:assert/strict";
import { test } from "vitest";
import type { Society } from "@noopolis/model";
import { createMentionResolver, feedText, mentionAriaLabel } from "./feed-mentions.ts";

const society: Society = {
  id: "news-city",
  name: "News City",
  description: "Test society",
  teams: [
    { id: "desk", name: "Copy desk", groupType: "Organization", parentId: null, description: "", mode: "", dynamics: "", color: "blue" },
    { id: "press", name: "Print works", groupType: "Organization", parentId: null, description: "", mode: "", dynamics: "", color: "coral" },
    { id: "guild", name: "Printers guild", groupType: "Circle", parentId: null, description: "", mode: "", dynamics: "", color: "gold" },
  ],
  outdoorPlaces: [
    { id: "plaza", name: "Central Plaza", kind: "square", district: "guild" },
  ],
  people: [
    { id: "kit", name: "Spool-8", role: "Operator", story: "", goal: "", instructions: "", teamIds: ["desk"], tools: [] },
    { id: "mara", name: "Pica-4", role: "Editor", story: "", goal: "", instructions: "", teamIds: ["desk"], tools: [] },
  ],
  relations: [],
};

test("resolves named agents, crowd members, places, outdoor places, anchors and groups from structured ids", () => {
  const resolver = createMentionResolver(society, {
    places: {
      desk: { label: "Copy desk" },
      workshop: { label: "North Press" },
      plaza: { label: "Central Plaza" },
      distant: { label: "Far Shore" },
    },
    anchors: { workshop: "press/room-1" },
    unmapped: ["distant"],
    cohortIds: ["commuters"],
    liveAgentIds: new Set(["visitor.7"]),
  });

  const agent = resolver.resolveActor("kit");
  assert.deepEqual(agent, { kind: "agent", id: "kit", label: "Spool-8", action: "follow-agent" });
  assert.equal(mentionAriaLabel(agent), "Follow Spool-8");

  assert.deepEqual(resolver.resolveActor("agent:mara"), {
    kind: "agent",
    id: "mara",
    label: "Pica-4",
    action: "follow-agent",
  });

  assert.deepEqual(resolver.resolveActor("commuters.12"), {
    kind: "crowd",
    id: "commuters.12",
    label: "Commuters #12",
    action: "follow-agent",
  });

  assert.deepEqual(resolver.resolveActor("visitor.7"), {
    kind: "crowd",
    id: "visitor.7",
    label: "Visitor #7",
    action: "follow-agent",
  });

  assert.deepEqual(resolver.resolveActor("guild"), {
    kind: "group",
    id: "guild",
    label: "Printers guild",
    action: "visit-place",
  });

  // Unknown actor has no target and stays plain text.
  assert.equal(resolver.resolveActor("unknown-ghost"), "unknown-ghost");

  const anchoredPlace = resolver.resolvePlace("workshop");
  assert.deepEqual(anchoredPlace, { kind: "place", id: "press/room-1", label: "North Press", action: "visit-place" });
  assert.equal(mentionAriaLabel(anchoredPlace), "Go to North Press");

  assert.deepEqual(resolver.resolvePlace("plaza"), {
    kind: "place",
    id: "plaza",
    label: "Central Plaza",
    action: "visit-place",
  });

  // Unmapped and unknown places stay plain text.
  assert.equal(resolver.resolvePlace("distant"), "Far Shore");
  assert.equal(resolver.resolvePlace("offmap"), "offmap");

  // Polymorphic target lookup handles agent:, place:, groups and rejects non-targets.
  assert.deepEqual(resolver.resolveTarget("agent:mara"), {
    kind: "agent",
    id: "mara",
    label: "Pica-4",
    action: "follow-agent",
  });
  assert.deepEqual(resolver.resolveTarget("guild"), {
    kind: "group",
    id: "guild",
    label: "Printers guild",
    action: "visit-place",
  });
  assert.equal(resolver.resolveTarget("global"), undefined);

  assert.equal(feedText([agent, " arrived at ", anchoredPlace]), "Spool-8 arrived at North Press");
});
