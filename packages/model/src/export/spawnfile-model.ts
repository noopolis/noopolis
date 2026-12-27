// The normalized design a Spawnfile export walks: teams with their members, children and relations.
import type { GroupMeeting } from "../project/group-meeting-schema.ts";
import type { Connection, GitResource, MemoryBinding, Network, Person, Relation, Trip } from "../project/schema.ts";

export interface ExportRelation { id: string; from: string; to: string; type: string; note: string; strength?: number | undefined }
export interface ExportTeam {
  id: string;
  parentId: string | null;
  mode: string;
  leadId: string | null;
  external?: string[] | undefined;
  linkedTeams?: string[] | undefined;
  name: string;
  description: string;
  summary: string;
  dynamics: string;
  meets?: GroupMeeting | undefined;
  prompt?: string | undefined;
  networks?: Network[] | undefined;
  memory?: MemoryBinding[] | undefined;
  resources?: GitResource[] | undefined;
  people: string[];
  children: string[];
  relations: ExportRelation[];
}
export type ExportPerson = Person & {
  summary: string;
  traits: string[];
  trips: Trip[];
  tools: Connection[];
  toolNotes: string;
  relations: ExportRelation[];
};
export type ExportRoot = Omit<ExportTeam, "parentId" | "mode" | "leadId" | "summary" | "dynamics" | "meets">;
export interface ExportModel {
  root: ExportRoot;
  teams: Map<string, ExportTeam>;
  people: Map<string, ExportPerson>;
  relations: Relation[];
  // The civic order for the top team's TEAM.md (home) and each holder's civic role, as Markdown bodies.
  civic: { home: string; order: string; roles: Map<string, string> };
}
