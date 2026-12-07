// The cover of a group card: a small team chart, or a picture of its world.
import * as React from "react";
import type { Person, Society, Team } from "@noopolis/model";
import { coverKind, libraryDesign, presetCoverId, type LibraryItem } from "../../simulation/catalog/index.ts";
import { Icon } from "../../ui/components.ts";
import { Portrait, WorldCover } from "../shared/index.ts";

const isPerson = (node: Team | Person): node is Person => "teamIds" in node;

function TeamChart({ design }: { design: Society }): React.JSX.Element {
  const root = design.teams.find((t) => t.id === design.rootGroupId) || design;
  const nodes = new Map<string, Team | Person>([...design.teams, ...design.people].map((n) => [n.id, n]));
  const ties = design.relations.filter((r) => nodes.has(r.from) && nodes.has(r.to));
  const tie = ties.find((r) => root.leadId && r.to === root.leadId) || ties[0];
  const pair = tie && [nodes.get(tie.from), nodes.get(tie.to)].filter((n): n is Team | Person => !!n);
  const members: (Team | Person)[] = pair || design.people.slice(0, 3);
  const others = design.people.filter((p) => !members.includes(p));
  const maxColleagues = 2;
  const visibleOthers = others.slice(0, maxColleagues);
  const extraCount = others.length - visibleOthers.length;
  function member(node: Team | Person): React.JSX.Element {
    return <div className="chart-member" key={node.id}>
      <span className="mini-face">{isPerson(node) ? <Portrait agent={node} /> : <Icon name="people" />}</span>
      <strong>{node.name}</strong>{isPerson(node) && node.role && <small>{node.role}</small>}
    </div>;
  }
  return <div className="team-chart" data-cover="chart">
    <div className="chart-members">
      {members.map((node, i) => <React.Fragment key={node.id}>
        {i === 1 && tie && <span className="chart-tie">{tie.type}<Icon name="arrow" /></span>}
        {member(node)}
      </React.Fragment>)}
      {!members.length && <span>{root.name}</span>}
    </div>
    {!!visibleOthers.length && <div className="chart-colleagues">
      {visibleOthers.map((p) => <span className="chart-colleague-chip" key={p.id}>
        <i className="mini-face"><Portrait agent={p} /></i>
        <span>{p.name}</span>
      </span>)}
      {extraCount > 0 && <span className="chart-colleague-more">+{extraCount}</span>}
    </div>}
  </div>;
}

export function LibraryCover({ item, tab }: { item: LibraryItem; tab: string }): React.JSX.Element {
  const project = React.useMemo(() => libraryDesign(item), [item]);
  const coverId = presetCoverId(item);
  const kind = coverKind(project, tab);
  if (coverId) {
    const coverClass = kind === "chart" ? (project?.sceneRenderer || "building") : kind;
    return <WorldCover project={project} kind={coverClass} coverId={coverId} label={item.name} />;
  }
  if (kind === "chart") return project ? <TeamChart design={project} /> :
    <div className="team-chart" data-cover="chart"><Icon name="people" /></div>;
  return <WorldCover project={project} kind={kind} />;
}
