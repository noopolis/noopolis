// The details of a Library entry: a group's members and ties, an asset's tools or text, or a simulation
// package's declarations. An imported entry loads its definition first; an agent opens the agent form.
import * as React from "react";
import { isAssetKind, isProfileAsset, yamlText, type LibraryAsset, type LibraryDefinition, type Person, type Team } from "@noopolis/model";
import { assetConnections, catalog, libraryDesign, type AssetSource, type LibraryItem } from "../../simulation/catalog/index.ts";
import { Icon } from "../../ui/components.ts";
import { LibraryCover } from "./LibraryCover.tsx";
import type { LibraryStore } from "./library-store.ts";

const text = (value: unknown): string => (typeof value === "string" ? value : "");

function GroupDetails({ item, tab }: { item: LibraryItem; tab: string }): React.JSX.Element | null {
  const design = libraryDesign(item);
  if (!design) return null;
  const root = design.teams.find((t) => t.id === design.rootGroupId) || design;
  const names = new Map([design, ...design.teams, ...design.people].map((n) => [n.id, n.name]));
  const children = new Map<string, Team[]>(), members = new Map<string, Person[]>();
  for (const t of design.teams) {
    if (t === root) continue;
    const key = t.parentId || root.id;
    children.set(key, [...(children.get(key) || []), t]);
  }
  for (const p of design.people) for (const id of p.teamIds.length ? p.teamIds : [root.id]) members.set(id, [...(members.get(id) || []), p]);
  function branch(group: Team): React.JSX.Element {
    return <li key={group.id}><details>
      <summary>{group.name}</summary>
      {group.description && <p>{group.description}</p>}
      {group.dynamics && <p>{group.dynamics}</p>}
      {contents(group)}
    </details></li>;
  }
  function contents(group: { id: string; leadId?: unknown }): React.JSX.Element {
    const lead = text(group.leadId);
    return <>
      {lead && <p>Lead · {names.get(lead)}</p>}
      {(members.get(group.id) || []).map((p) => <div className="detail-member" key={p.id}><strong>{p.name}</strong>{p.role && <span>{p.role}</span>}</div>)}
      {children.has(group.id) && <ul className="detail-branches">{children.get(group.id)?.map(branch)}</ul>}
    </>;
  }
  const dynamics = text(root.dynamics), prompt = text(root.prompt);
  return <>
    <LibraryCover item={item} tab={tab} />
    <p>{text(root.description) || design.description}</p>
    {dynamics && tab !== "teams" && <section><h3>How the group works</h3><p>{dynamics}</p></section>}
    <section><h3>Groups and agents</h3>{contents(root)}</section>
    {!!design.relations.length && <details><summary>Relationships ({design.relations.length})</summary><ul className="detail-list">
      {design.relations.map((r) => <li key={r.id}><b>{names.get(r.from)}</b> {r.type.toLowerCase()} <b>{names.get(r.to)}</b>
        {r.note && <p>{r.note}</p>}</li>)}</ul></details>}
    {prompt && <details><summary>TEAM.md</summary><pre>{prompt}</pre></details>}
  </>;
}

function AssetDetails({ asset, data }: { asset: LibraryAsset; data: AssetSource }): React.JSX.Element {
  if (isProfileAsset(asset)) return <section>
    <h3>{asset.kind === "personality" ? "Agent voice · SOUL.md" : "Starting memory · MEMORY.md"}</h3><pre>{asset.text}</pre>
  </section>;
  const connections = assetConnections(data, asset);
  const names = new Map(catalog(data).map((a) => [a.id, a.name]));
  return <section>
    {asset.kind === "bundle" && !!asset.members?.length && <><h3>Included toolsets</h3>
      <ul className="detail-list">{asset.members.map((m) => <li key={m.id}>{names.get(m.id) || m.id}</li>)}</ul></>}
    <h3>{asset.kind === "server" ? "Connection and tools" : "Included tools"}</h3>
    {connections.map((c) => <div className="detail-connection" key={c.name}><strong>{c.name}</strong>
      <code>{c.url || [c.command, ...(c.args || [])].join(" ")}</code><p>{c.tools?.join(" · ") || "All tools exposed by this server"}</p>
    </div>)}{asset.notes && <pre>{asset.notes}</pre>}</section>;
}

const sections = ["variables", "generators", "rules"] as const;

export interface LibraryEntryDialogProps {
  item: LibraryItem;
  tab: string;
  data: AssetSource;
  libraries: LibraryStore;
  onClose: () => void;
  onAgent: (profile: Person, item: LibraryItem) => void;
}

export function LibraryEntryDialog({ item, tab, data, libraries, onClose, onAgent }: LibraryEntryDialogProps): React.JSX.Element {
  const dialog = React.useRef<HTMLDialogElement>(null);
  const openAgent = React.useRef(onAgent);
  openAgent.current = onAgent;
  const [definition, setDefinition] = React.useState<LibraryDefinition | undefined>(item.definition || item.cached);
  const [error, setError] = React.useState("");
  const [attempt, retry] = React.useReducer((n: number) => n + 1, 0);
  React.useEffect(() => {
    const el = dialog.current;
    el?.showModal();
    return () => el?.close();
  }, []);
  React.useEffect(() => {
    if (!item.shared || definition) return;
    const controller = new AbortController();
    setError("");
    libraries.resolve(item.id, controller.signal).then((result) => {
      if (!controller.signal.aborted) setDefinition(result);
    }, (err: unknown) => { if (!controller.signal.aborted) setError(err instanceof Error ? err.message : String(err)); });
    return () => controller.abort();
  }, [item, definition, libraries, attempt]);
  React.useEffect(() => {
    if (item.kind === "agent" && definition && "agent" in definition) {
      dialog.current?.close();
      openAgent.current(definition.agent, item);
    }
  }, [item, definition]);
  const ready = !item.shared || definition;
  const group = ["societies", "organizations", "teams", "families"].includes(tab);
  const asset: LibraryAsset | LibraryItem = definition && "asset" in definition ? definition.asset : item;
  return <dialog ref={dialog} className="entry-dialog" aria-labelledby="entry-title" onClose={onClose}>
    <div className="entry-heading"><h2 id="entry-title">{item.name}</h2>
      <button className="icon-btn" type="button" aria-label="Close details" onClick={() => dialog.current?.close()}><Icon name="x" /></button>
    </div>
    <div className="entry-body">
      {error ? <><p role="alert">{error}</p><button type="button" className="button outline" onClick={retry}>Try again</button></>
        : !ready ? <p role="status">Loading definition…</p>
        : group ? <GroupDetails item={definition ? { ...item, definition } : item} tab={tab} />
        : <>{item.description && <p>{item.description}</p>}
          {isAssetKind(asset.kind) && <AssetDetails asset={{ ...asset, kind: asset.kind }} data={data} />}
          {tab === "simulation" && sections.filter((k) => item[k]).map((k) =>
            <section key={k}><h3>{k[0]?.toUpperCase() + k.slice(1)}</h3><pre>{yamlText(item[k])}</pre></section>)}
        </>}
    </div>
  </dialog>;
}
