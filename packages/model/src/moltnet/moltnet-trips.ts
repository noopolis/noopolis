// Coordinated errand chat between real flat residents: when neighbours share trips to a local shop or market
// (via a shared trip party or overlapping departures), they arrange the trip before leaving and check in after
// returning. Pure and data-driven from the society's people, teams, trips and relations.
import type { Person, Society, Trip } from "../project/schema.ts";
import { writesOwnMessages } from "./moltnet-seeded.ts";
import type { MoltnetMessage, MoltnetRoom } from "./moltnet-types.ts";

interface Errand {
  person: Person;
  out: Trip;
  back?: Trip | undefined;
  depart: number;
  returnAt: number;
}

const minuteOf = (clock: string): number => {
  const [h = 0, m = 0] = clock.split(":").map(Number);
  return h * 60 + m;
};

const firstName = (person: Person): string => person.name.split(/\s+/u)[0] || person.name;
const homeOf = (s: Society, person: Person): string | undefined =>
  s.teams.find((t) => t.groupType === "Household" && person.teamIds.includes(t.id))?.id;

function isMarketTrip(s: Society, person: Person, trip: Trip): boolean {
  const home = homeOf(s, person);
  const dest = s.teams.find((t) => t.id === trip.to);
  if (!home || !dest || trip.from !== home) return false;
  if (person.teamIds.includes(dest.id)) return false;
  return dest.buildingUse === "market" || dest.buildingUse === "shop" || /market|supermarket|shop/iu.test(dest.name);
}

function errandsByPlace(s: Society): Map<string, Errand[]> {
  const groups = new Map<string, Errand[]>();
  for (const person of s.people) {
    if (writesOwnMessages(s, person)) continue;
    const trips = person.trips ?? [];
    for (const out of trips) {
      if (!isMarketTrip(s, person, out)) continue;
      const back = trips.find((t) => t.from === out.to && t.to === out.from);
      const depart = minuteOf(out.departure);
      const returnAt = back ? minuteOf(back.departure) + back.minutes : depart + out.minutes * 2 + 25;
      const list = groups.get(out.to) ?? [];
      list.push({ person, out, back, depart, returnAt });
      groups.set(out.to, list);
    }
  }
  for (const list of groups.values()) list.sort((a, b) => a.depart - b.depart || a.person.id.localeCompare(b.person.id));
  return groups;
}

const msg = (
  id: string,
  room: MoltnetRoom,
  fromId: string,
  minute: number,
  text: string,
): MoltnetMessage => ({
  id,
  target: { kind: room.kind, id: room.id },
  from: { type: "person", id: fromId },
  parts: [{ kind: "text", text }],
  minute: Math.max(0, Math.min(1439, minute)),
  source: "trip",
});

function relyingNeighbour(s: Society, shopperId: string, inRoom: ReadonlySet<string>): Person | undefined {
  for (const rel of s.relations) {
    if (!/rely|relies/iu.test(rel.type)) continue;
    const otherId = rel.to === shopperId ? rel.from : rel.from === shopperId ? rel.to : undefined;
    if (!otherId || !inRoom.has(otherId)) continue;
    const other = s.people.find((p) => p.id === otherId);
    if (other && !writesOwnMessages(s, other) && !(other.trips?.length)) return other;
  }
  return undefined;
}

/** Coordinated shopping-trip messages for a person's rooms, using only real society residents in each room. */
export function tripCoordinationMessages(s: Society, rooms: readonly MoltnetRoom[]): MoltnetMessage[] {
  const byPlace = errandsByPlace(s);
  if (!byPlace.size) return [];
  const out: MoltnetMessage[] = [];
  for (const [placeId, shoppers] of byPlace) {
    if (shoppers.length < 2) continue;
    const placeName = s.teams.find((t) => t.id === placeId)?.name ?? placeId;
    const staff = s.people.find((p) => p.teamIds.includes(placeId) && !writesOwnMessages(s, p));
    const partyLead = shoppers.find((e) => e.out.party && shoppers.some((o) => o !== e && o.out.party === e.out.party)) ?? shoppers[0]!;
    const partyPartner = partyLead.out.party
      ? shoppers.find((e) => e !== partyLead && e.out.party === partyLead.out.party)
      : shoppers.find((e) => e !== partyLead);
    const otherShopper = shoppers.find((e) => e !== partyLead && e !== partyPartner);
    const start = partyLead.depart;
    const returned = Math.max(...shoppers.map((e) => e.returnAt));
    for (const room of rooms) {
      const members = new Set(room.members);
      if (room.topic === "neighbours" && members.has(partyLead.person.id)) {
        const helper = relyingNeighbour(s, partyLead.person.id, members);
        if (helper) {
          out.push(msg(`trip:${placeId}:${room.id}:0`, room, helper.id, start - 38,
            `Morning ${firstName(partyLead.person)}, if you head to ${placeName} today could you pick up milk for me?`));
        }
        out.push(msg(`trip:${placeId}:${room.id}:1`, room, partyLead.person.id, start - 35,
          `I am walking to ${placeName} at ${partyLead.out.departure}. Anyone want to go together or need anything?`));
        if (partyPartner && members.has(partyPartner.person.id)) {
          out.push(msg(`trip:${placeId}:${room.id}:2`, room, partyPartner.person.id, start - 33,
            `I am going to ${placeName} at ${partyPartner.out.departure} too. Let us walk down together, I need bread.`));
        }
        if (otherShopper && members.has(otherShopper.person.id)) {
          out.push(msg(`trip:${placeId}:${room.id}:3`, room, otherShopper.person.id, start - 31,
            `Leaving at ${otherShopper.out.departure} from around the corner, I will meet you outside ${placeName}.`));
        }
        if (staff && members.has(staff.id)) {
          out.push(msg(`trip:${placeId}:${room.id}:4`, room, staff.id, start - 28,
            `Already on the till at ${placeName}. Short queue right now, and we have milk, flour and fresh bread.`));
        }
        out.push(msg(`trip:${placeId}:${room.id}:5`, room, partyLead.person.id, returned + 4,
          helper
            ? `Back from ${placeName}. ${firstName(helper)}, I left your milk by your door.`
            : `Back from ${placeName}, shelves are stocked today.`));
        if (helper) {
          out.push(msg(`trip:${placeId}:${room.id}:6`, room, helper.id, returned + 6,
            `Thank you so much ${firstName(partyLead.person)}, you saved my morning!`));
        } else if (partyPartner && members.has(partyPartner.person.id)) {
          out.push(msg(`trip:${placeId}:${room.id}:6`, room, partyPartner.person.id, returned + 6,
            `Good walk back, glad we caught ${staff ? firstName(staff) : "the till"} before the queue grew.`));
        }
      } else if (room.kind === "dm") {
        const helper = relyingNeighbour(s, partyLead.person.id, members);
        if (helper && members.has(partyLead.person.id)) {
          out.push(msg(`trip:${placeId}:${room.id}:dm0`, room, partyLead.person.id, start - 24,
            `On my list ${firstName(helper)}, heading to ${placeName} at ${partyLead.out.departure} with ${partyPartner ? firstName(partyPartner.person) : "neighbours"}.`));
          out.push(msg(`trip:${placeId}:${room.id}:dm1`, room, partyLead.person.id, returned + 3,
            `Just dropped the bag outside your door ${firstName(helper)}.`));
        } else if (otherShopper && members.has(partyLead.person.id) && members.has(otherShopper.person.id)) {
          out.push(msg(`trip:${placeId}:${room.id}:dm2`, room, otherShopper.person.id, start - 22,
            `See you at ${placeName} in a few minutes, ${firstName(partyLead.person)}.`));
        }
      }
    }
  }
  return out;
}
