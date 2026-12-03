// Inter-organization flows: periodic cross-org meetings, client visits, and scheduled
// deliveries between workplaces in societies with 2 or more organizations.
import { cityLayout } from "../../worlds/contract/index.ts";
import { minuteOf, type Person, type Society, type Trip } from "@noopolis/model";
import { clock } from "./world-types.ts";

export const ORG_FLOW_KINDS = ["meeting", "client-visit", "delivery"] as const;
export type OrgFlowKind = (typeof ORG_FLOW_KINDS)[number];

export interface OrgSite {
  id: string;
  name: string;
  use: string;
  district: string;
  members: Person[];
}

export interface OrgFlow {
  id: string;
  kind: OrgFlowKind;
  agentId: string;
  fromOrgId: string;
  toOrgId: string;
  departure: string;
  returnTime: string;
  mode: string;
  party?: string | undefined;
  label: string;
}

const visitorVenueUses = new Set(["mall", "restaurant", "cafe", "cinema", "gym", "clinic", "grocery", "apartments"]);
const deliveryUses = new Set(["press", "workshop", "depot", "market", "factory", "plant", "warehouse"]);
const clientUses = new Set(["office", "market", "library", "bank", "agency", "bureau", "civic", "community"]);

const tripIdForKind: Readonly<Record<OrgFlowKind, string>> = {
  meeting: "org-meeting",
  "client-visit": "org-client-visit",
  delivery: "org-delivery",
};

const channelForKind: Readonly<Record<OrgFlowKind, string>> = {
  meeting: "Cross-org meeting",
  "client-visit": "Client visit",
  delivery: "Scheduled delivery",
};

export function findOrganizations(project: Society): OrgSite[] {
  const layout = cityLayout(project);
  const byId = new Map(project.people.map((person) => [person.id, person]));
  const orgs: OrgSite[] = [];
  for (const place of layout.places.values()) {
    if (place.kind !== "office") continue;
    if (visitorVenueUses.has(place.use)) continue;
    const members = place.members
      .map((member) => byId.get(member.id))
      .filter((person): person is Person => !!person && person.householdRole !== "child");
    if (!members.length) continue;
    orgs.push({
      id: place.id,
      name: place.name,
      use: place.use,
      district: place.district,
      members,
    });
  }
  return orgs.sort((a, b) => a.id.localeCompare(b.id));
}

function isRoutineWorker(person: Person, org: OrgSite): boolean {
  const trips = person.trips;
  if (!trips?.length) return true;
  if (trips.length < 2) return false;
  const first = trips[0];
  const last = trips.at(-1);
  if (!first || !last || first.id !== "out" || last.id !== "back") return false;
  return first.to === org.id || first.to === org.name;
}

function slotAvailable(person: Person, startMinute: number, endMinute: number): boolean {
  const trips = person.trips;
  if (!trips?.length) return true;
  const first = trips[0];
  const last = trips.at(-1);
  if (!first || !last) return false;
  const arrived = minuteOf(first.departure) + first.minutes + 10;
  const leaves = minuteOf(last.departure) - 10;
  if (startMinute < arrived || endMinute > leaves) return false;
  for (let i = 1; i < trips.length - 1; i++) {
    const trip = trips[i];
    if (!trip) continue;
    const tStart = minuteOf(trip.departure);
    const tEnd = tStart + trip.minutes + 10;
    if (startMinute < tEnd && endMinute > tStart - 10) return false;
  }
  return true;
}

function travelMode(from: OrgSite, to: OrgSite, kind: OrgFlowKind): string {
  if (from.district === to.district) return kind === "delivery" ? "Bicycle" : "Walk";
  return kind === "delivery" ? "Car" : "Walk";
}

function pickPartner(orgs: readonly OrgSite[], sourceIndex: number, offset: number): OrgSite | undefined {
  if (orgs.length < 2) return undefined;
  const targetIndex = (sourceIndex + offset) % orgs.length;
  return targetIndex === sourceIndex ? orgs[(sourceIndex + 1) % orgs.length] : orgs[targetIndex];
}

export function planOrgFlows(project: Society): OrgFlow[] {
  const orgs = findOrganizations(project);
  if (orgs.length < 2) return [];

  const flows: OrgFlow[] = [];
  const usedAgents = new Set<string>();

  for (const [index, org] of orgs.entries()) {
    const eligible = org.members.filter((person) => isRoutineWorker(person, org));
    if (!eligible.length) continue;

    // 1. Cross-org meeting in the late morning (up to 2 representatives travel together).
    const meetingPartner = pickPartner(orgs, index, 1);
    if (meetingPartner) {
      const start = 615 + (index % 4) * 10;
      const end = start + 45;
      const attendees = eligible
        .filter((person) => !usedAgents.has(person.id) && slotAvailable(person, start, end))
        .slice(0, eligible.length >= 4 ? 2 : 1);
      const party = attendees.length > 1 ? `${org.id}-to-${meetingPartner.id}-meeting` : undefined;
      const mode = travelMode(org, meetingPartner, "meeting");
      for (const person of attendees) {
        usedAgents.add(person.id);
        flows.push({
          id: `${org.id}-${meetingPartner.id}-meeting-${person.id}`,
          kind: "meeting",
          agentId: person.id,
          fromOrgId: org.id,
          toOrgId: meetingPartner.id,
          departure: clock(start),
          returnTime: clock(end),
          mode,
          ...(party ? { party } : {}),
          label: `${org.name} -> ${meetingPartner.name} meeting`,
        });
      }
    }

    // 2. Client visit in the early afternoon for client-facing orgs (or multi-staff orgs).
    const clientPartner = pickPartner(orgs, index, orgs.length > 2 ? 2 : 1);
    if (clientPartner && (clientUses.has(org.use) || eligible.length >= 2)) {
      const start = 840 + (index % 4) * 10;
      const end = start + 40;
      const visitor = eligible.find((person) => !usedAgents.has(person.id) && slotAvailable(person, start, end));
      if (visitor) {
        usedAgents.add(visitor.id);
        flows.push({
          id: `${org.id}-${clientPartner.id}-client-${visitor.id}`,
          kind: "client-visit",
          agentId: visitor.id,
          fromOrgId: org.id,
          toOrgId: clientPartner.id,
          departure: clock(start),
          returnTime: clock(end),
          mode: travelMode(org, clientPartner, "client-visit"),
          label: `${org.name} -> ${clientPartner.name} client visit`,
        });
      }
    }

    // 3. Scheduled delivery between production/supply orgs (or any org with spare staff).
    const deliveryPartner = pickPartner(orgs, index, orgs.length > 3 ? 3 : 1);
    if (deliveryPartner && (deliveryUses.has(org.use) || eligible.length >= 3)) {
      const start = 915 + (index % 4) * 10;
      const end = start + 25;
      const courier = eligible.find((person) => !usedAgents.has(person.id) && slotAvailable(person, start, end));
      if (courier) {
        usedAgents.add(courier.id);
        flows.push({
          id: `${org.id}-${deliveryPartner.id}-delivery-${courier.id}`,
          kind: "delivery",
          agentId: courier.id,
          fromOrgId: org.id,
          toOrgId: deliveryPartner.id,
          departure: clock(start),
          returnTime: clock(end),
          mode: travelMode(org, deliveryPartner, "delivery"),
          label: `${org.name} -> ${deliveryPartner.name} delivery`,
        });
      }
    }
  }

  return flows;
}

function buildOrgTrips(flow: OrgFlow): [Trip, Trip] {
  const minutes = flow.mode === "Car" ? 12 : flow.mode === "Bicycle" ? 10 : 15;
  const channel = channelForKind[flow.kind];
  const outbound: Trip = {
    id: tripIdForKind[flow.kind],
    from: flow.fromOrgId,
    to: flow.toOrgId,
    departure: flow.departure,
    minutes,
    mode: flow.mode,
    channels: [channel],
    ...(flow.party ? { party: flow.party } : {}),
  };
  const inbound: Trip = {
    id: "return-to-org",
    from: flow.toOrgId,
    to: flow.fromOrgId,
    departure: flow.returnTime,
    minutes,
    mode: flow.mode,
    channels: [channel],
    ...(flow.party ? { party: flow.party } : {}),
  };
  return [outbound, inbound];
}

export function applyOrgFlows(project: Society): OrgFlow[] {
  const flows = planOrgFlows(project);
  if (!flows.length) return [];
  const people = new Map(project.people.map((person) => [person.id, person]));
  const applied: OrgFlow[] = [];
  for (const flow of flows) {
    const person = people.get(flow.agentId);
    if (!person) continue;
    const [outbound, inbound] = buildOrgTrips(flow);
    if (!person.trips?.length) {
      person.trips = [outbound, inbound];
      applied.push(flow);
      continue;
    }
    const insertAt = person.trips.findIndex(
      (trip, idx) => idx > 0 && minuteOf(trip.departure) > minuteOf(outbound.departure),
    );
    const index = insertAt === -1 ? person.trips.length - 1 : insertAt;
    person.trips.splice(index, 0, outbound, inbound);
    applied.push(flow);
  }
  return applied;
}
