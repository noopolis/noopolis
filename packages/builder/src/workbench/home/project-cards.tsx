// Saved projects and our picks as V33 picture cards, shared by the home page and the project library.
import * as React from "react";
import type { Society } from "@noopolis/model";
import { homePicks, projectKindOf, type LibraryWorkspace } from "../../simulation/catalog/index.ts";
import { count } from "@noopolis/ui";
import { coverUrl } from "../shared/index.ts";
import { CoverArt, HomeCard, KindArt } from "./home-parts.tsx";

/** Saved projects, the open one first, then the newest. */
export function galleryOrder(data: Pick<LibraryWorkspace, "societies" | "active">): Society[] {
  return [...data.societies].reverse().sort((a, b) => Number(b.id === data.active) - Number(a.id === data.active));
}

/** A saved project's card line: its kind and how many people it has. */
export const projectLine = (project: Society): string =>
  projectKindOf(project).name + " · " + count(project.people.length, "person", "people");

export const usePickIds = (): ReadonlySet<string> => React.useMemo(() => new Set(homePicks().map((pick) => pick.id)), []);

/** A saved project's art: its pick's cover when it is one of our picks, else the picture of its kind. */
export function ProjectArt({ project, picks }: { project: Society; picks: ReadonlySet<string> }): React.JSX.Element {
  const cover = [project.id, "society-" + project.id].find((id) => picks.has(id));
  return cover ? <CoverArt src={coverUrl(cover)} /> : <KindArt kind={projectKindOf(project).name.toLowerCase()} />;
}

/** A saved project's card, which opens it. */
export const SavedCard = ({ project, active, picks }: { project: Society; active: boolean; picks: ReadonlySet<string> }): React.JSX.Element => (
  <HomeCard data-action="open-society" data-id={project.id} aria-label={"Open " + project.name} aria-current={active ? "true" : undefined}
    art={<ProjectArt project={project} picks={picks} />} title={project.name} line={projectLine(project)} />
);

/** Our picks as cards that start a copy in one click. */
export const pickCards = (limit?: number): React.JSX.Element[] => homePicks().slice(0, limit).map((pick) => (
  <HomeCard key={pick.id} className="v33h-card pick-card" data-action="start-template" data-id={pick.id}
    art={<CoverArt src={coverUrl(pick.id)} />} title={pick.name} line="Our pick · Ready to run" aria-label={"Start " + pick.name} />
));
