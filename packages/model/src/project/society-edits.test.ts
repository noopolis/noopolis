import { test } from "vitest";
import assert from "node:assert/strict";
import { validateSociety } from "./validation.ts";
import { danglingReferences, organizationRemoval, removeOrganization, renameNode, restoreSociety } from "./society-edits.ts";
import { projectOutline } from "./project-outline.ts";
import type { Person, Society, Team, Trip } from "./schema.ts";

const team = (id: string, name: string, parentId: string | null, groupType?: string, extra: Partial<Team> = {}): Team =>
  ({ id, name, parentId, color: "green", description: "", mode: "swarm", dynamics: "", ...(groupType ? { groupType } : {}), ...extra });
const trip = (id: string, from: string, to: string): Trip => ({ id, from, to, departure: "08:00", minutes: 10, mode: "Walk", channels: [] });
const person = (id: string, teamIds: string[], trips: Trip[] = [], extra: Partial<Person> = {}): Person =>
  ({ id, name: id.toUpperCase(), role: "Resident", story: "", goal: "", instructions: "", teamIds, tools: [], trips, ...extra });

// A ward with two homes, a works with a press room inside it, a park the works keeps and a market.
function ward(): Society {
  return {
    id: "ward", name: "Ward", description: "", projectType: "society",
    teams: [
      team("lockside", "Lockside", null, "Circle"),
      team("home-a", "8 Lock Street", "lockside", "Household"),
      team("home-b", "9 Lock Street", "lockside", "Household"),
      team("works", "Lockside Works", "lockside", "Organization", { mode: "hierarchical", leadId: "boss" }),
      team("press", "Press room", "works", "Team", { cityDistrict: "works" }),
      team("market", "Market", "lockside", "Organization", { cityDistrict: "works" }),
    ],
    people: [
      person("ann", ["home-a", "works"], [trip("out", "8 Lock Street", "Lockside Works"), trip("back", "works", "home-a"),
        trip("coffee", "home-a", "market"), trip("break", "works/common", "Lockside Park")], { toolContext: "works" }),
      person("ben", ["home-b", "press"], [trip("out", "home-b", "Press room"), trip("shop", "home", "Market")],
        { story: "Ben lives at 9 Lock Street in Lockside." }),
      person("boss", ["works"]),
      person("cy", ["home-b", "market"], [trip("out", "9 Lock Street", "Market"), trip("lunch", "Market", "press")]),
    ],
    relations: [
      { id: "r1", from: "ann", to: "boss", type: "reports-to", note: "" },
      { id: "r2", from: "ann", to: "cy", type: "friend", note: "" },
      { id: "r3", from: "works", to: "market", type: "supplies", note: "" },
    ],
    outdoorPlaces: [{ id: "lockside-park", kind: "park", name: "Lockside Park", district: "works" }],
    liveSession: { anchors: { boss: "works", cy: "market" } },
    networks: [{ id: "net", rooms: [{ id: "all", members: ["ann", "boss", "cy"] }] }],
  };
}

test("removing an organization says what happens, then removes it and leaves nothing dangling", () => {
  const s = validateSociety(ward());
  assert.deepEqual(danglingReferences(s), []);
  const plan = organizationRemoval(s, "works");
  assert.deepEqual(plan.teams.sort(), ["press", "works"]);
  assert.deepEqual(plan.removedPeople, ["boss"]);
  assert.deepEqual(plan.keptPeople, ["ann", "ben"]);
  assert.equal(plan.droppedTrips, 5,
    "Ann's commute both ways and her break at the works' common room, Ben's trip to the press room and Cy's visit to it");
  assert.equal(plan.summary, "Removes Lockside Works and the team inside it from the simulation. 1 agent who belongs only to it leaves with it. " +
    "2 residents who work there keep their homes and lose this workplace. 5 trips to or from it are dropped from routines. " +
    "1 outdoor place it held moves to its parent.");
  assert.equal(JSON.stringify(s), JSON.stringify(validateSociety(ward())), "planning changes nothing");

  removeOrganization(s, "works");
  assert.deepEqual(danglingReferences(s), []);
  assert.deepEqual(s.teams.map((t) => t.id), ["lockside", "home-a", "home-b", "market"]);
  assert.deepEqual(s.people.map((p) => p.id), ["ann", "ben", "cy"]);
  const [ann, ben] = s.people;
  assert.deepEqual(ann?.teamIds, ["home-a"]);
  assert.deepEqual(ann?.trips?.map((t) => t.id), ["coffee"]);
  assert.equal(ann?.toolContext, "@none");
  assert.deepEqual(ben?.teamIds, ["home-b"]);
  assert.deepEqual(ben?.trips?.map((t) => t.id), ["shop"], "a trip home by its story still resolves");
  assert.deepEqual(s.people[2]?.trips?.map((t) => t.id), ["out"], "a visitor who is no member loses the visit too");
  assert.deepEqual(s.relations.map((r) => r.id), ["r2"]);
  assert.equal(s.teams.find((t) => t.id === "market")?.cityDistrict, undefined);
  assert.equal(s.outdoorPlaces?.[0]?.district, "lockside");
  assert.deepEqual(s.liveSession?.anchors, { cy: "market" });
  assert.deepEqual(s.networks?.[0]?.rooms?.[0]?.members, ["ann", "cy"]);
  validateSociety(s);
});

test("only an organization that is not the root, in a world without its own Simfile, can be removed", () => {
  const s = validateSociety(ward());
  assert.throws(() => organizationRemoval(s, "home-a"), /Choose an organization/);
  assert.throws(() => organizationRemoval({ ...s, rootGroupId: "works" }, "works"), /project root/);
  assert.throws(() => organizationRemoval({ ...s, worldFiles: { Simfile: "name: ward" } }, "works"), /its own Simfile/);
});

test("undo puts the same society object back as it was", () => {
  const s = validateSociety(ward()), before = structuredClone(s), held = s;
  removeOrganization(s, "works");
  restoreSociety(s, before);
  assert.equal(held, s);
  assert.deepEqual(s, before);
});

test("renaming a group carries the trips that name it, and refuses a name another place has", () => {
  const s = validateSociety(ward());
  renameNode(s, "works", "  Lock   Works ");
  assert.equal(s.teams.find((t) => t.id === "works")?.name, "Lock Works");
  assert.equal(s.people[0]?.trips?.[0]?.to, "Lock Works");
  assert.deepEqual(danglingReferences(s), []);
  assert.throws(() => renameNode(s, "works", "market"), /Another place is already called market/);
  assert.throws(() => renameNode(s, "works", " "), /Give it a name/);
  renameNode(s, "ann", "Ann Reed");
  renameNode(s, "ward", "Jordaan");
  assert.equal(s.people[0]?.name, "Ann Reed");
  assert.equal(s.name, "Jordaan");
});

test("the outline groups organizations with their teams and members, and counts everything else", () => {
  const sections = projectOutline(validateSociety(ward()));
  const counts = Object.fromEntries(sections.map((section) => [section.kind, section.items.length]));
  assert.deepEqual(counts, { organization: 2, team: 1, household: 2, agent: 4, place: 1, transport: 1 });
  assert.equal(sections.at(-1)?.items[0]?.name, "Bus service", "a modern street city runs its default buses");
  const works = sections[0]?.items[0];
  assert.deepEqual(works?.children.map((child) => child.id), ["press", "ann", "boss"]);
  assert.deepEqual(works?.children[0]?.children.map((child) => child.id), ["ben"]);
  assert.equal(works?.detail, "3 agents", "an organization counts the agents in its own groups too");
  assert.equal(sections.find((section) => section.kind === "place")?.items[0]?.detail, "park in Lockside Works");
});
