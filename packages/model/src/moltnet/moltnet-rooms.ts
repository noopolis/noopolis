// The rooms on one person's Moltnet: their home's group, their building, their family with the relatives who live
// outside the society, each workplace's room, a direct conversation with each person they are tied to and the public
// room posts go to. Ids are shared: the people in a room see the same room, and a run's in-browser Moltnet already
// uses the household, intranet, direct and public ids, so its messages land in the same rooms.
import { seededDraw } from "../project/clothing.ts";
import { networkRoom, phoneRoom } from "../project/chat-rooms.ts";
import { placeMembers } from "../project/networks.ts";
import type { Person, Society, Team } from "../project/schema.ts";
import { PUBLIC_ROOM, type MoltnetContact, type MoltnetRoom, type RoomTopic } from "./moltnet-types.ts";

// Names for relatives, friends and neighbours outside the society, short enough for any city the world shows.
const NAMES = ["Nico", "Sofi", "Lucas", "Ana", "Tom", "Eva", "Leo", "Mia", "Sam", "Ines", "Max", "Lena", "Dani", "Paula", "Jonas", "Clara",
  "Rosa", "Marco", "Irene", "Hugo"];
// The most direct conversations one phone lists, and the most society neighbours a building room holds.
const MOST_DIRECT = 9, MOST_NEIGHBOURS = 8;

/** What the public room is called on a phone. */
export const MOLTNET_PUBLIC_NAME = "Everyone";
/** A home's building room: the stable id another source writes into to add its own talk (a rumor, a notice). */
export const buildingRoom = (home: string): string => "building-" + home;
/** A person's family room, with the relatives who live outside the society. */
export const familyRoom = (person: string): string => "family-" + person;

const pick = (seed: string, key: string): string => NAMES[Math.floor(seededDraw(seed, key) * NAMES.length)] ?? "Sam";
const nameOf = (s: Society, id: string): string => s.people.find((p) => p.id === id)?.name ?? id;
export const householdOf = (s: Society, person: Person): Team | undefined =>
  s.teams.find((team) => team.groupType === "Household" && person.teamIds.includes(team.id));

/** The relatives and the friend a person keeps on their phone who are not in the society. */
export function outsideContacts(s: Society, person: Person): MoltnetContact[] {
  const seed = s.id + "/" + person.id, sibling = pick(seed, "sibling");
  const friend = [pick(seed, "friend"), pick(seed, "friend-2"), "Sam"].find((name) => name !== sibling) ?? "Sam";
  return [
    { id: `contact:${person.id}:mum`, name: "Mum", outside: true },
    { id: `contact:${person.id}:sibling`, name: sibling, outside: true },
    { id: `contact:${person.id}:friend`, name: friend, outside: true },
  ];
}

/** Two neighbours in a home's building who are not in the society, shared by everyone who lives there. */
export function buildingNeighbours(s: Society, home: string): MoltnetContact[] {
  const seed = s.id + "/" + home, first = pick(seed, "n1"), second = [pick(seed, "n2"), pick(seed, "n3"), "Hugo"].find((n) => n !== first) ?? "Hugo";
  const flat = (key: string): string => String(1 + Math.floor(seededDraw(seed, key) * 5)) + "ABCD"[Math.floor(seededDraw(seed, key + "l") * 4)];
  return [
    { id: `contact:${home}:n1`, name: `${first} (${flat("f1")})`, outside: true },
    { id: `contact:${home}:n2`, name: `${second} (${flat("f2")})`, outside: true },
  ];
}

const tieTopic = (type: string): RoomTopic =>
  /partner|married|spouse|wife|husband/iu.test(type) ? "partner" : /family|parent|child|sibling|brother|sister/iu.test(type) ? "family" : "friend";

const room = (id: string, kind: MoltnetRoom["kind"], name: string, topic: RoomTopic, members: string[]): MoltnetRoom =>
  ({ id, kind, name, topic, members, visibility: topic === "public" ? "public" : "private" });

/** Every room on a person's Moltnet, groups first, then direct conversations, then the public room, with the contacts
 * from outside the society those rooms hold. */
export function moltnetRooms(s: Society, person: Person): { rooms: MoltnetRoom[]; contacts: MoltnetContact[] } {
  const home = householdOf(s, person), outside = outsideContacts(s, person);
  const homeMembers = home ? placeMembers(s, home) : [person.id];
  const rooms: MoltnetRoom[] = [], contacts = [...outside];
  if (home && homeMembers.length > 1) rooms.push(room(networkRoom("household-" + home.id), "room", home.name, "household", homeMembers));
  rooms.push(room(familyRoom(person.id), "room", "Family", "family", [person.id, outside[0]!.id, outside[1]!.id]));
  if (home) {
    const district = home.parentId ?? undefined;
    const homes = new Set(s.teams.filter((t) => t.groupType === "Household" && t.parentId === district && t.id !== home.id).map((t) => t.id));
    const near = s.people.filter((p) => p.teamIds.some((id) => homes.has(id))).slice(0, MOST_NEIGHBOURS).map((p) => p.id);
    const strangers = buildingNeighbours(s, home.id);
    contacts.push(...strangers);
    rooms.push(room(buildingRoom(home.id), "room", "Building", "neighbours", [...homeMembers, ...near, ...strangers.map((c) => c.id)]));
  }
  for (const team of s.teams) {
    if (!person.teamIds.includes(team.id) || team.groupType === "Household" || team.groupType === "Circle" || team.id === s.rootGroupId) continue;
    rooms.push(room(networkRoom("intranet-" + team.id), "room", team.name, "work", placeMembers(s, team)));
  }
  const direct = new Map<string, RoomTopic>();
  for (const tie of s.relations) {
    const other = tie.from === person.id ? tie.to : tie.to === person.id ? tie.from : undefined;
    if (other && s.people.some((p) => p.id === other) && !direct.has(other)) direct.set(other, tieTopic(tie.type));
  }
  for (const id of homeMembers) if (id !== person.id && !direct.has(id)) direct.set(id, "household");
  const dms = [...direct].slice(0, MOST_DIRECT - outside.length)
    .map(([id, topic]) => room(phoneRoom(person.id, id), "dm", nameOf(s, id), topic, [person.id, id]));
  dms.push(...outside.map((c) => room(phoneRoom(person.id, c.id), "dm", c.name, c.id.endsWith(":friend") ? "friend" : "family", [person.id, c.id])));
  rooms.push(...dms, room(PUBLIC_ROOM, "room", MOLTNET_PUBLIC_NAME, "public", []));
  return { rooms, contacts };
}

/** The people whose posts a person's feed shows: everyone in the society they share a room with. */
export function followed(s: Society, rooms: readonly MoltnetRoom[], self: string): string[] {
  const out = new Set<string>();
  for (const r of rooms) if (r.topic !== "public") for (const id of r.members) if (id !== self && s.people.some((p) => p.id === id)) out.add(id);
  return [...out];
}
