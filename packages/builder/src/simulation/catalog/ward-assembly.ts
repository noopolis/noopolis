import { canalWard } from "./canal-ward.ts";
import { teamFields, commonArea } from "@noopolis/model";
import type { Person, Society, Team } from "@noopolis/model";

const requests: Record<string, string> = {
  Walk: "Post a map of the walking detour at both approaches.",
  Bicycle: "Mark the cycle detour before the towpath turns.",
  Bus: "Put the temporary stop on the bus shelter timetable.",
  Train: "Show the new connection on the station display.",
};

export function wardAssembly(households = 50): Society {
  const ward = canalWard(households);
  const root: Team = { ...teamFields("ward-assembly", "Canal Ward Assembly", null, "gold"), groupType: "Organization",
    description: ward.people.length + " scripted residents rehearse a public hearing on the East Footbridge closure.",
    dynamics: "District panels give testimony in the first round and propose a change in the second." };
  const groups = new Map(ward.teams.map((t) => [t.id, t]));
  const teams: Team[] = [root, ...ward.teams.filter((t) => !t.parentId && t.id !== "civic-life").map((district) => ({
    ...teamFields(district.id, district.name + " panel", root.id, district.color), groupType: "Team",
    description: "Residents speaking for " + district.name + " at the bridge hearing.",
  }))];
  const people = ward.people.map((resident): Person => {
    const home = groups.get(resident.teamIds[0] ?? ""), trip = resident.trips?.[0];
    if (!home?.parentId || !trip) throw Error(resident.id + " has no household journey.");
    return {
      ...resident, teamIds: [home.parentId],
      instructions: "Read your testimony and your proposal in the two rounds of the bridge hearing.",
      runtime: { name: "scripted-voice", options: { lines: [
        "I leave " + trip.from + " at " + trip.departure + " for " + trip.to + ". My usual trip takes " + trip.minutes + " minutes.",
        requests[trip.mode] + " We need it at " + trip.from + " before " + trip.departure + ".",
      ] } },
    };
  });
  // One resident presents each panel's testimony while its other members
  // remain seated. The original home journeys are the evidence for the hearing.
  for (const panel of teams.slice(1)) {
    const speaker = people.find(p => p.teamIds.includes(panel.id));
    if (!speaker) continue;
    const lectern = commonArea(panel.id);
    speaker.trips?.push(
      { id: "hear-testimony", from: panel.id, to: lectern, departure: "10:00", minutes: 10, mode: "Walk", channels: [] },
      { id: "return-from-hearing", from: lectern, to: panel.id, departure: "10:40", minutes: 10, mode: "Walk", channels: [] },
    );
  }
  return { id: "ward-hearing", name: root.name, description: root.description, projectType: "organization",
    rootGroupId: root.id, teams, people, relations: ward.relations };
}
