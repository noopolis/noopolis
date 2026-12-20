// Saved projects and our picks as V33 picture cards, shared by the home page and the project library.
import * as React from "react";
import type { Society } from "@noopolis/model";
import { homePicks, kindOfProject, projectKindOf, type LibraryWorkspace } from "../../simulation/catalog/index.ts";
import { count } from "@noopolis/ui";
import { coverUrl } from "../shared/index.ts";
import { CoverArt, HomeCard, KindArt } from "./home-parts.tsx";

/** Saved projects, the open one first, then the newest. */
export function galleryOrder(data: Pick<LibraryWorkspace, "societies" | "active">): Society[] {
  return [...data.societies].reverse().sort((a, b) => Number(b.id === data.active) - Number(a.id === data.active));
}

// The city a project's map is, named from its layout id: "new-york" reads New York.
const cityName = (layout: string): string => layout.split("-").map((word) => word.charAt(0).toUpperCase() + word.slice(1)).join(" ");

// A run's first day, as the board writes it: Jan 18.
const dayName = (date: string): string =>
  new Date(date + "T12:00:00Z").toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });

/**
 * A saved project's card line. A run on a calendar day names its city and that day; otherwise the kind and its count:
 * a society's people, a team's desks (one a member) and an organization's teams.
 */
export function projectLine(project: Society): string {
  const date = project.liveSession?.date;
  if (date && project.worldLayout) return cityName(project.worldLayout) + " · " + dayName(date);
  const kind = kindOfProject(project), name = projectKindOf(project).name;
  if (kind === "team") return name + " · " + count(project.people.length, "desk");
  if (kind === "organization")
    return name + " · " + count(project.teams.filter((team) => team.id !== project.rootGroupId).length, "team");
  return name + " · " + count(project.people.length, "person", "people");
}

/** Which board picture a saved project shows: a dated run, Amsterdam's map, a team or an organization; else none. */
function boardArt(project: Society): string | undefined {
  const kind = kindOfProject(project);
  if (project.liveSession?.date) return "study";
  if (kind === "team" || kind === "organization") return kind;
  return project.worldLayout === "amsterdam" ? "society" : undefined;
}

export const usePickIds = (): ReadonlySet<string> => React.useMemo(() => new Set(homePicks().map((pick) => pick.id)), []);

/** A saved project's art: the board's picture for it, else its pick's cover, else the picture of its kind. */
export function ProjectArt({ project, picks }: { project: Society; picks: ReadonlySet<string> }): React.JSX.Element {
  const art = boardArt(project);
  const cover = art ? undefined : [project.id, "society-" + project.id].find((id) => picks.has(id));
  return cover ? <CoverArt src={coverUrl(cover)} /> : <KindArt kind={art ?? projectKindOf(project).name.toLowerCase()} />;
}

/** A saved project's card, which opens it. A large world takes a while to open, so the card says so once pressed. */
export function SavedCard({ project, active, picks }: { project: Society; active: boolean; picks: ReadonlySet<string> }): React.JSX.Element {
  const [opening, setOpening] = React.useState(false);
  return (
    <HomeCard data-action="open-society" data-id={project.id} aria-label={"Open " + project.name} aria-current={active ? "true" : undefined}
      aria-busy={opening || undefined} onClick={() => setOpening(true)}
      art={<ProjectArt project={project} picks={picks} />} title={project.name} line={opening ? "Opening project…" : projectLine(project)} />
  );
}

/** Our picks as cards that start a copy in one click. */
export const pickCards = (limit?: number): React.JSX.Element[] => homePicks().slice(0, limit).map((pick) => (
  <HomeCard key={pick.id} className="v33h-card pick-card" data-action="start-template" data-id={pick.id}
    art={<CoverArt src={coverUrl(pick.id)} />} title={pick.name} line="Our pick · Ready to run" aria-label={"Start " + pick.name} />
));
