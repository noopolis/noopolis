import * as React from "react";
import { coverKind, libraryDesign, sceneThumbnail } from "../scene-thumbnail.js";
import { Icon } from "./Controls.jsx";
import { Portrait } from "./Portrait.jsx";

const scenes = { city: "Neighborhood", house: "Household", building: "Office building", summit: "Summit hall" };

function TeamChart({ design }) {
  const root = design.teams.find(t => t.id === design.rootGroupId) || design;
  const nodes = new Map([...design.teams, ...design.people].map(n => [n.id, n]));
  const ties = design.relations.filter(r => nodes.has(r.from) && nodes.has(r.to));
  const tie = ties.find(r => root.leadId && r.to === root.leadId) || ties[0];
  const members = tie ? [nodes.get(tie.from), nodes.get(tie.to)] : design.people.slice(0, 3);
  const others = design.people.filter(p => !members.includes(p));
  function member(node) {
    return <div className="chart-member" key={node.id}>
      <span className="mini-face">{node.teamIds ? <Portrait agent={node} /> : <Icon name="people" />}</span>
      <strong>{node.name}</strong>{node.role && <small>{node.role}</small>}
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
    {!!others.length && <div className="chart-colleagues">
      {others.slice(0, 3).map(p => <span key={p.id}><i className="mini-face"><Portrait agent={p} /></i>
        <span><strong>{p.name}</strong>{p.role && <small>{p.role}</small>}</span></span>)}
      {others.length > 3 && <small>+{others.length - 3} more</small>}
    </div>}
    {root.dynamics && <p>{root.dynamics}</p>}
  </div>;
}

function WorldCover({ project, kind }) {
  const host = React.useRef(null);
  const [url, setUrl] = React.useState("");
  React.useEffect(() => {
    if (!project) return;
    const target = host.current;
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      observer.disconnect();
      setUrl(sceneThumbnail(project, kind));
    }, { rootMargin: "120px" });
    observer.observe(target);
    return () => observer.disconnect();
  }, [project, kind]);
  return <div ref={host} className={"world-cover " + kind} data-cover={kind}>
    {url ? <img src={url} alt={scenes[kind] + " view of " + project.name} />
      : <span className="cover-placeholder" aria-hidden="true" />}
  </div>;
}

export function LibraryCover({ item, tab }) {
  const project = React.useMemo(() => libraryDesign(item), [item]);
  const kind = coverKind(project, tab);
  if (kind === "chart") return project ? <TeamChart design={project} /> :
    <div className="team-chart" data-cover="chart"><Icon name="people" /></div>;
  return <WorldCover project={project} kind={kind} />;
}
