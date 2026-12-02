// The details of a Library entry built on Base UI Modal: readable headings with filename tags,
// copyable code/prompt blocks, primary footer actions, and safe scroll padding with zero clipping.
import * as React from "react";
import { isAssetKind, isProfileAsset, yamlText, type LibraryAsset, type LibraryDefinition, type Person, type Team } from "@noopolis/model";
import { assetConnections, catalog, libraryDesign, libraryKind, type AssetSource, type LibraryItem } from "../../simulation/catalog/index.ts";
import { CopyButton, Icon, Modal } from "../../ui/components.ts";
import { count } from "../../ui/index.ts";
import { Portrait } from "../shared/index.ts";
import { LibraryCover } from "./LibraryCover.tsx";
import type { LibraryStore } from "./library-store.ts";

const text = (value: unknown): string => (typeof value === "string" ? value : "");
const transportLabel: Record<string, string> = { streamable_http: "HTTP", sse: "SSE", stdio: "stdio" };

function CodeSection({ heading, tag, content }: { heading: string; tag?: string | undefined; content: string }): React.JSX.Element {
  return (
    <section className="detail-code-section">
      <div className="detail-section-head">
        <h3>{heading}{tag && <code className="detail-file-tag">{tag}</code>}</h3>
        <CopyButton text={content} />
      </div>
      <pre>{content}</pre>
    </section>
  );
}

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
      {lead && <p className="detail-lead">Lead · {names.get(lead)}</p>}
      {(members.get(group.id) || []).map((p) => <div className="detail-member" key={p.id}><strong>{p.name}</strong>{p.role && <span>{p.role}</span>}</div>)}
      {children.has(group.id) && <ul className="detail-branches">{children.get(group.id)?.map(branch)}</ul>}
    </>;
  }
  const dynamics = text(root.dynamics), prompt = text(root.prompt);
  return <>
    <LibraryCover item={item} tab={tab} />
    {(text(root.description) || design.description) && <p className="detail-summary">{text(root.description) || design.description}</p>}
    {dynamics && tab !== "teams" && <section><h3>How the group works</h3><p>{dynamics}</p></section>}
    <section><h3>Groups and agents</h3>{contents(root)}</section>
    {!!design.relations.length && <details><summary>Relationships ({design.relations.length})</summary><ul className="detail-list">
      {design.relations.map((r) => <li key={r.id}><b>{names.get(r.from)}</b> {r.type.toLowerCase()} <b>{names.get(r.to)}</b>
        {r.note && <p>{r.note}</p>}</li>)}</ul></details>}
    {prompt && <details><summary>Group charter <code className="detail-file-tag">TEAM.md</code></summary>
      <div className="detail-section-head"><span /><CopyButton text={prompt} /></div>
      <pre>{prompt}</pre></details>}
  </>;
}

function AgentDetails({ profile }: { profile: Person }): React.JSX.Element {
  const traits = profile.traits?.filter(Boolean) || [];
  const tools = profile.toolsets?.flatMap((t) => t.connections.flatMap((c) => c.tools || [c.name])) || [];
  const runtime = typeof profile.runtime === "string" ? profile.runtime : profile.runtime?.name;
  return <>
    <div className="detail-agent-hero">
      <span className="mini-face"><Portrait agent={profile} /></span>
      <div className="detail-agent-meta">
        {profile.role && <p className="detail-summary">{profile.role}</p>}
        <div className="detail-badges">
          {runtime && <span className="detail-badge">Runtime: {runtime}</span>}
          {!!profile.memory?.length && <span className="detail-badge">Private memory</span>}
          {tools.length > 0 && <span className="detail-badge">{count(tools.length, "tool")}</span>}
        </div>
      </div>
    </div>
    {traits.length > 0 && <section><h3>Traits</h3><div className="detail-badges">
      {traits.map((t) => <span key={t} className="detail-badge">{t}</span>)}
    </div></section>}
    {profile.goal && <section><h3>Current goal</h3><p>{profile.goal}</p></section>}
    {profile.story && <section><h3>Background</h3><p>{profile.story}</p></section>}
    {(profile.prompt || profile.instructions) && <CodeSection heading="Role instructions" tag="AGENTS.md" content={profile.prompt || profile.instructions} />}
    {profile.soul && <CodeSection heading="Personality and voice" tag="SOUL.md" content={profile.soul} />}
    {profile.seed && <CodeSection heading="Starting memory" tag="MEMORY.md" content={profile.seed} />}
  </>;
}

function AssetDetails({ asset, data }: { asset: LibraryAsset; data: AssetSource }): React.JSX.Element {
  if (isProfileAsset(asset)) {
    return <CodeSection
      heading={asset.kind === "personality" ? "Personality and voice" : "Starting memory"}
      tag={asset.kind === "personality" ? "SOUL.md" : "MEMORY.md"}
      content={asset.text || ""}
    />;
  }
  const connections = assetConnections(data, asset);
  const names = new Map(catalog(data).map((a) => [a.id, a.name]));
  return <section className="detail-stack">
    {asset.kind === "bundle" && !!asset.members?.length && <>
      <h3>Included toolsets</h3>
      <ul className="detail-list">{asset.members.map((m) => <li key={m.id}>{names.get(m.id) || m.id}</li>)}</ul>
    </>}
    <h3>{asset.kind === "server" ? "Connection and tools" : "Included tools"}</h3>
    <div className="detail-connections">
      {connections.map((c) => {
        const endpoint = c.url || [c.command, ...(c.args || [])].join(" ");
        return (
          <div className="detail-connection" key={c.name}>
            <div className="detail-connection-head">
              <strong>{c.name}</strong>
              {c.transport && <span className="detail-badge">{transportLabel[c.transport] || c.transport}</span>}
              {endpoint && <CopyButton text={endpoint} label="Copy endpoint" />}
            </div>
            {endpoint && <code className="detail-endpoint">{endpoint}</code>}
            <p>{c.tools?.join(" · ") || "All tools exposed by this server"}</p>
          </div>
        );
      })}
    </div>
    {asset.notes && <CodeSection heading="Usage notes" content={asset.notes} />}
  </section>;
}

const sections = ["variables", "generators", "rules"] as const;

function SimulationDetails({ item }: { item: LibraryItem }): React.JSX.Element {
  const counts = sections
    .map((key) => {
      const value = item[key];
      const n = Array.isArray(value) ? value.length : value && typeof value === "object" ? Object.keys(value).length : 0;
      return n ? `${n} ${key}` : "";
    })
    .filter(Boolean);
  return (
    <section className="detail-stack">
      {counts.length > 0 && (
        <div className="detail-badges">
          {counts.map((entry) => <span key={entry} className="detail-badge">{entry}</span>)}
        </div>
      )}
      <details className="detail-tech" open>
        <summary>Technical details <code className="detail-file-tag">Simfile YAML</code></summary>
        <div className="detail-stack">
          {sections.filter((k) => item[k]).map((k) => (
            <CodeSection key={k} heading={k[0]?.toUpperCase() + k.slice(1)} content={yamlText(item[k])} />
          ))}
        </div>
      </details>
    </section>
  );
}

export interface LibraryEntryDialogProps {
  item: LibraryItem;
  tab: string;
  data: AssetSource;
  personal: boolean;
  libraries: LibraryStore;
  onClose: () => void;
  onAgent: (profile: Person, item: LibraryItem) => void;
  onAction: (name: string, id?: string) => unknown;
}

export function LibraryEntryDialog({
  item, tab, data, personal, libraries, onClose, onAgent, onAction,
}: LibraryEntryDialogProps): React.JSX.Element {
  const [definition, setDefinition] = React.useState<LibraryDefinition | undefined>(item.definition || item.cached);
  const [error, setError] = React.useState("");
  const [attempt, retry] = React.useReducer((n: number) => n + 1, 0);

  React.useEffect(() => {
    if (!item.shared || definition) return;
    const controller = new AbortController();
    setError("");
    libraries.resolve(item.id, controller.signal).then((result) => {
      if (!controller.signal.aborted) setDefinition(result);
    }, (err: unknown) => { if (!controller.signal.aborted) setError(err instanceof Error ? err.message : String(err)); });
    return () => controller.abort();
  }, [item, definition, libraries, attempt]);

  const ready = !item.shared || definition;
  const group = ["societies", "organizations", "teams", "families"].includes(tab);
  const asset: LibraryAsset | LibraryItem = definition && "asset" in definition ? definition.asset : item;
  const profile = definition && "agent" in definition ? definition.agent : undefined;
  const kind = item.kind || (group ? libraryKind(item) : tab);
  const ref = isAssetKind(item.kind) && !personal && !item.shared ? "builtin:" + item.id : item.id;
  const noun = kind === "family" ? "family team" : kind;

  const footer = (
    <>
      <button type="button" className="button outline" onClick={onClose}>Close</button>
      {isAssetKind(asset.kind) && !item.shared && (
        <button type="button" className="button ink" onClick={() => { onClose(); onAction("configure-asset", ref); }}>
          <Icon name="settings" />{personal ? "Edit item" : "Customize in My library"}
        </button>
      )}
      {profile && (
        <>
          <button type="button" className="button outline" onClick={() => { onClose(); onAgent(profile, item); }}>
            <Icon name="edit" />{personal ? "Edit agent" : "Customize in My library"}
          </button>
          <button type="button" className="button ink" onClick={() => { onClose(); onAction("start-template", ref); }}>
            <Icon name="plus" />Create team with agent
          </button>
        </>
      )}
      {group && (
        <button type="button" className="button ink" onClick={() => { onClose(); onAction("start-template", ref); }}>
          <Icon name="plus" />{"Create " + noun}
        </button>
      )}
    </>
  );

  return (
    <Modal open onOpenChange={(next) => { if (!next) onClose(); }} title={item.name} className="entry-dialog" footer={footer}>
      {error ? (
        <div className="detail-stack">
          <p role="alert">{error}</p>
          <button type="button" className="button outline" onClick={retry}>Try again</button>
        </div>
      ) : !ready ? (
        <p role="status">Loading definition…</p>
      ) : group ? (
        <GroupDetails item={definition ? { ...item, definition } : item} tab={tab} />
      ) : profile ? (
        <AgentDetails profile={profile} />
      ) : (
        <>
          {item.description && <p className="detail-summary">{item.description}</p>}
          {isAssetKind(asset.kind) && <AssetDetails asset={{ ...asset, kind: asset.kind }} data={data} />}
          {tab === "simulation" && <SimulationDetails item={item} />}
        </>
      )}
    </Modal>
  );
}
