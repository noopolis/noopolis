// The saved projects the V33 home design shows, made from registry projects: Amsterdam, the Canal Studio team and
// the Winter study run on a calendar day. Screenshot pairs and home tests seed them, so every card line and picture
// comes from the same project data the app reads.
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

/** Amsterdam again, run from 18 January: its own id wherever the city names itself. */
export function winterStudy(): Society {
  const city = amsterdam();
  const copy = JSON.parse(JSON.stringify(city).replaceAll(JSON.stringify(city.id), JSON.stringify("winter-study"))) as Society;
  return validateSociety({ ...copy, name: "Winter study", liveSession: { ...copy.liveSession, date: "2026-01-18" } });
}

/** The design's saved projects, Amsterdam open: the home lists Amsterdam, Canal Studio, Winter study. */
export function designWorkspace(): Workspace {
  const city = amsterdam();
  return { ...emptyWorkspace(), active: city.id, societies: [winterStudy(), canalStudio(), city] };
}
