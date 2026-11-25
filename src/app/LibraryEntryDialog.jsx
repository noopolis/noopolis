import * as React from "react";
import { assetConnections, assetKinds, catalog, isProfileAsset } from "../catalog.js";
import { libraryGroups } from "../library-items.js";
import { yamlText } from "../project-config.js";
import { coverKind, libraryDesign } from "../scene-thumbnail.js";
import { LibraryCover } from "./LibraryCover.jsx";
import { Icon } from "./Controls.jsx";

function GroupDetails({ item, tab }) {
  const design = libraryDesign(item);
  const root = design.teams.find(t => t.id === design.rootGroupId) || design;
  const names = new Map([design, ...design.teams, ...design.people].map(n => [n.id, n.name]));
  const children = new Map(), members = new Map();
  for (const t of design.teams) {
    if (t === root) continue;
    const key = t.parentId || root.id;
    if (!children.has(key)) children.set(key, []);
    children.get(key).push(t);
  }
  for (const p of design.people) for (const id of p.teamIds.length ? p.teamIds : [root.id]) {
    if (!members.has(id)) members.set(id, []);
    members.get(id).push(p);
  }
  function branch(group) {
    return <li key={group.id}><details>
      <summary>{group.name}</summary>
      {group.description && <p>{group.description}</p>}
      {group.dynamics && <p>{group.dynamics}</p>}
      {contents(group)}
    </details></li>;
  }
  function contents(group) {
    return <>
      {group.leadId && <p>Lead · {names.get(group.leadId)}</p>}
      {(members.get(group.id) || []).map(p => <div className="detail-member" key={p.id}><strong>{p.name}</strong>{p.role && <span>{p.role}</span>}</div>)}
      {children.has(group.id) && <ul className="detail-branches">{children.get(group.id).map(branch)}</ul>}
    </>;
  }
  return <>
    <LibraryCover item={item} tab={tab} />
    <p>{root.description || design.description}</p>
    {root.dynamics && tab !== "teams" && <section><h3>How the group works</h3><p>{root.dynamics}</p></section>}
    <section><h3>Groups and agents</h3>{contents(root)}</section>
    {!!design.relations.length && <details><summary>Relationships ({design.relations.length})</summary><ul className="detail-list">
      {design.relations.map(r => <li key={r.id}><b>{names.get(r.from)}</b> {r.type.toLowerCase()} <b>{names.get(r.to)}</b>
        {r.note && <p>{r.note}</p>}</li>)}</ul></details>}
    {root.prompt && <details><summary>TEAM.md</summary><pre>{root.prompt}</pre></details>}
  </>;
}

function AssetDetails({ asset, data }) {
  if (isProfileAsset(asset)) return <section>
    <h3>{asset.kind === "personality" ? "Agent voice · SOUL.md" : "Starting memory · MEMORY.md"}</h3><pre>{asset.text}</pre>
  </section>;
  const connections = assetConnections(data, asset);
  const names = new Map(catalog(data).map(a => [a.id, a.name]));
  return <section>
    {asset.kind === "bundle" && asset.members?.length > 0 && <><h3>Included toolsets</h3>
      <ul className="detail-list">{asset.members.map(m => <li key={m.id}>{names.get(m.id) || m.id}</li>)}</ul></>}
    <h3>{asset.kind === "server" ? "Connection and tools" : "Included tools"}</h3>
    {connections.map(c => <div className="detail-connection" key={c.name}><strong>{c.name}</strong>
      <code>{c.url || [c.command, ...(c.args || [])].join(" ")}</code><p>{c.tools?.join(" · ") || "All tools exposed by this server"}</p>
    </div>)}{asset.notes && <pre>{asset.notes}</pre>}</section>;
}

function SkinDetails({ skin }) {
  const tab = skin.id === "building" ? "organizations" : "societies";
  const sample = libraryGroups({}, "official")[tab].find(item => coverKind(libraryDesign(item), tab) === skin.id);
  return <section><h3>{skin.tab} view</h3>
    {sample && <figure className="skin-sample"><LibraryCover tab={tab} item={sample} /><figcaption>{sample.name}</figcaption></figure>}
    <p>{skin.description}</p></section>;
}

export function LibraryEntryDialog({ item, tab, data, libraries, onClose, onAgent }) {
  const dialog = React.useRef(null);
  const openAgent = React.useRef(onAgent);
  openAgent.current = onAgent;
  const [definition, setDefinition] = React.useState(item.definition || item.cached);
  const [error, setError] = React.useState("");
  const [attempt, retry] = React.useReducer(n => n + 1, 0);
  React.useEffect(() => {
    const el = dialog.current;
    el.showModal();
    return () => el.close();
  }, []);
  React.useEffect(() => {
    if (!item.shared || definition) return;
    const controller = new AbortController();
    setError("");
    libraries.resolve(item.id, controller.signal).then(result => {
      if (!controller.signal.aborted) setDefinition(result);
    }, err => { if (!controller.signal.aborted) setError(err.message); });
    return () => controller.abort();
  }, [item, definition, libraries, attempt]);
  React.useEffect(() => {
    if (item.kind === "agent" && definition?.agent) {
      dialog.current.close();
      openAgent.current(definition.agent, item);
    }
  }, [item, definition]);
  const ready = !item.shared || definition;
  const group = ["societies", "organizations", "teams", "families"].includes(tab);
  const asset = definition?.asset || item;
  return <dialog ref={dialog} className="entry-dialog" aria-labelledby="entry-title" onClose={onClose}>
    <div className="entry-heading"><h2 id="entry-title">{item.name}</h2>
      <button className="icon-btn" type="button" aria-label="Close details" onClick={() => dialog.current.close()}><Icon name="x" /></button>
    </div>
    <div className="entry-body">
      {error ? <><p role="alert">{error}</p><button type="button" className="button outline" onClick={retry}>Try again</button></>
        : !ready ? <p role="status">Loading definition…</p>
        : group ? <GroupDetails item={definition ? { ...item, definition } : item} tab={tab} />
        : tab === "skins" ? <SkinDetails skin={item} />
        : <>{item.description && <p>{item.description}</p>}
          {Object.hasOwn(assetKinds, asset.kind) && <AssetDetails asset={asset} data={data} />}
          {tab === "simulation" && ["variables", "generators", "rules"].filter(k => item[k]).map(k =>
            <section key={k}><h3>{k[0].toUpperCase() + k.slice(1)}</h3><pre>{yamlText(item[k])}</pre></section>)}
        </>}
    </div>
  </dialog>;
}
