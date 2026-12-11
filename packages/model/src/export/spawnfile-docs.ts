// The TEAM.md and AGENTS.md documents a Spawnfile export writes when a design has no custom prompt.
import { weekdayName } from "../civics/civics-effects.ts";
import { meetingWhen } from "../project/group-meetings.ts";
import type { ExportModel, ExportPerson, ExportRelation, ExportRoot, ExportTeam } from "./spawnfile-model.ts";

const label = (model: ExportModel, id: string | null) => {
  const entry = id === null ? undefined : model.people.get(id) ?? model.teams.get(id);
  return entry ? `\`${id}\` (${entry.name})` : `\`${id}\``;
};

const section = (title: string, body: string) => (body ? [`## ${title}`, "", body, ""] : []);

// A section after an authored document (a custom prompt); the document unchanged when the body is empty.
export const withSection = (text: string, title: string, body: string): string =>
  body ? text.trimEnd() + "\n\n## " + title + "\n\n" + body + "\n" : text;

const relationLines = (model: ExportModel, relations: ExportRelation[]) =>
  relations
    .map(
      (r) =>
        `- ${label(model, r.from)} -> ${label(model, r.to)}: ${r.type}${r.strength ? ` (strength ${r.strength} of 5)` : ""}${r.note ? `. ${r.note.replace(/\n+/g, " ")}` : ""} [relation \`${r.id}\`]`,
    )
    .join("\n");

export const teamDoc = (model: ExportModel, team: ExportTeam | ExportRoot, isRoot: boolean): string => {
  const { people, teams } = model;
  const shape =
    "mode" in team && team.mode === "hierarchical"
      ? `Hierarchical: ${label(model, team.leadId)} leads, delegates and speaks for the team.`
      : "Swarm: all members are peers and coordinate directly.";
  const members = [
    ...team.people.map((id) => {
      const role = people.get(id)?.role;
      return `- ${label(model, id)}${role ? `: ${role.replace(/\n+/g, " ")}` : ""}`;
    }),
    ...team.children.map((id) => {
      const summary = teams.get(id)?.summary;
      return `- ${label(model, id)}: sub-team${summary ? `, ${summary}` : ""}`;
    }),
  ].join("\n");
  return (
    [
      `# ${team.name.replace(/\n+/g, " ")}`,
      "",
      `${isRoot ? "Society" : "Team"} id: \`${team.id}\`. ${shape}`,
      "",
      ...section("Purpose", team.description),
      ...section("Members", members),
      ...section("Dynamics", "dynamics" in team ? team.dynamics : ""),
      ...section("Meetings", "meets" in team && team.meets ? "Members meet at " + (model.teams.get(team.meets.place)?.name ?? team.meets.place) + " "
        + meetingWhen(team.meets, weekdayName) + "." : ""),
      ...section("Relations", relationLines(model, team.relations)),
      ...section("Civic order", team.id === model.civic.home ? model.civic.order : ""),
    ]
      .join("\n")
      .trimEnd() + "\n"
  );
};

export const agentDoc = (model: ExportModel, person: ExportPerson): string => {
  const memberships = person.teamIds.length
    ? person.teamIds
        .map((id) => `- ${label(model, id)}${model.teams.get(id)?.leadId === person.id ? ", as lead" : ""}`)
        .join("\n")
    : `- Direct member of the society \`${model.root.id}\` (${model.root.name.replace(/\n+/g, " ")})`;
  const tools = person.tools.map((tool) => `- \`${tool.name}\`: ${tool.url || tool.command}`).join("\n");
  const journeys = person.trips.map((t) =>
    `- ${t.departure} from ${t.from} to ${t.to} by ${t.mode} (${t.minutes} min).` +
    (t.channels.length ? ` Along the way: ${t.channels.join(", ")}.` : ""),
  ).join("\n");
  return (
    [
      `# ${person.name.replace(/\n+/g, " ")}`,
      "",
      `Agent id: \`${person.id}\`.`,
      "",
      ...section("Role", person.role),
      ...section("Personality", person.traits.join(", ")),
      ...section("Story", person.story),
      ...section("Goal", person.goal),
      ...section("Daily journeys", journeys),
      ...section("Instructions", person.instructions),
      ...section("Teams", memberships),
      ...section("Relations", relationLines(model, person.relations)),
      ...section("Civic role", model.civic.roles.get(person.id) ?? ""),
      ...section("Tools", tools),
    ]
      .join("\n")
      .trimEnd() + "\n"
  );
};
