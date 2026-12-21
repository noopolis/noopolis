// The six saved projects the V33 home and library designs show, made from registry projects: Amsterdam, the Canal
// Studio team, the Winter study and Morning events runs on a calendar day, the Bank counters organization and the
// Canal Hardware team. Screenshot pairs and home tests seed them, so every card line and picture comes from the same
// project data the app reads. Test data only: none of it ships.
import { emptyWorkspace, validateSociety, type Society, type Workspace } from "@noopolis/model";
import { registryDocument } from "../../simulation/catalog/index.ts";

const amsterdam = (): Society => validateSociety(registryDocument("society/amsterdam"));

/** The product studio's six people as one team, Canal Studio: no trips or ties left to the studio's old teams. */
export function canalStudio(): Society {
  const studio = validateSociety(registryDocument("organization/product-studio"));
  const team = { ...studio.teams[0]!, id: "canal-studio", name: "Canal Studio", parentId: null, leadId: null, mode: "swarm", groupType: "Team" };
  return validateSociety({
    ...studio, id: "team-canal-studio", name: "Canal Studio", projectType: "team", rootGroupId: team.id, teams: [team],
    people: studio.people.map((person) => ({ ...person, teamIds: [team.id], trips: [] })),
    relations: studio.relations.filter((tie) => !studio.teams.some((old) => old.id === tie.from || old.id === tie.to)),
  });
}

/** A registry project saved under another name: its own id wherever the project names itself. */
function renamed(key: string, id: string, name: string): Society {
  const source = validateSociety(registryDocument(key));
  return { ...JSON.parse(JSON.stringify(source).replaceAll(JSON.stringify(source.id), JSON.stringify(id))) as Society, name };
}

/** Amsterdam again, run from a calendar day. */
function amsterdamRun(id: string, name: string, date: string): Society {
  const copy = renamed("society/amsterdam", id, name);
  return validateSociety({ ...copy, liveSession: { ...copy.liveSession, date } });
}

export const winterStudy = (): Society => amsterdamRun("winter-study", "Winter study", "2026-01-18");

/** The design's saved projects, Amsterdam open: the home lists Amsterdam, Canal Studio, Winter study; the library
 * adds Morning events, Bank counters and Canal Hardware. */
export function designWorkspace(): Workspace {
  const city = amsterdam();
  return { ...emptyWorkspace(), active: city.id, societies: [
    validateSociety(renamed("team/development", "team-canal-hardware", "Canal Hardware")),
    validateSociety(renamed("organization/amsterdam-assembly", "organization-bank-counters", "Bank counters")),
    amsterdamRun("morning-events", "Morning events", "2026-05-04"), winterStudy(), canalStudio(), city,
  ] };
}
