// Live Agent POV modal built on Base UI Modal + SegmentedTabs: shows an agent's real-time
// perceptions, mood, desires, inner monologue, outer speech, physical actions, and tools.
import * as React from "react";
import type { Person, Society } from "@noopolis/model";
import { Icon, Modal, SegmentedTabs } from "../../ui/components.ts";
import { Portrait } from "../shared/index.ts";
import { getAgentPov, subscribeAgentPov, type PovEntry, type PovKind } from "./agent-pov.ts";

type Filter = "all" | "perception" | "thought" | "action" | "tool";

const matchesFilter = (entry: PovEntry, filter: Filter): boolean => {
  if (filter === "all") return true;
  if (filter === "perception") return entry.kind === "perception" || entry.kind === "feeling";
  if (filter === "thought") return entry.kind === "thought";
  if (filter === "action") return entry.kind === "speech" || entry.kind === "action";
  return entry.kind === "tool";
};

const kindClass = (kind: PovKind): string => "pov-chip pov-" + kind;

export interface AgentPovModalProps {
  society: Society;
  person: Person;
  onClose: () => void;
}

export function AgentPovModal({ society, person, onClose }: AgentPovModalProps): React.JSX.Element {
  const [, setVersion] = React.useState(0);
  const [filter, setFilter] = React.useState<Filter>("all");

  React.useEffect(() => subscribeAgentPov(() => setVersion((n) => n + 1)), []);

  const pov = getAgentPov(society, person);
  const visible = pov.feed.filter((entry) => matchesFilter(entry, filter));

  return (
    <Modal
      open
      onOpenChange={(open) => { if (!open) onClose(); }}
      title={`${person.name} · Live POV`}
      subtitle={person.role || "Agent inner stream"}
      className="pov-modal"
      footer={
        <button type="button" className="button outline" onClick={onClose}>Close</button>
      }
    >
      <section className="pov-status-card" aria-label="Current state">
        <div className="pov-hero">
          <span className="mini-face"><Portrait agent={person} /></span>
          <div className="pov-hero-copy">
            <div className="pov-hero-top">
              <strong>{pov.activity}</strong>
              <span className="pov-mood-pill">{pov.mood}</span>
            </div>
            <div className="pov-meta-row">
              <span><Icon name="clock" />{pov.time}</span>
              <span><Icon name="globe" />{pov.weather}</span>
              <span><Icon name="compass" />{pov.place}</span>
            </div>
          </div>
        </div>
        <div className="pov-desire">
          <span className="pov-desire-label">Desire / Goal</span>
          <p>{pov.desire}</p>
        </div>
        {(pov.nearby.length > 0 || pov.tools.length > 0 || pov.repos.length > 0) && (
          <div className="pov-attention">
            {pov.nearby.length > 0 && (
              <span className="detail-badge">Nearby: {pov.nearby.slice(0, 4).join(", ")}</span>
            )}
            {pov.tools.map((t) => (
              <span key={t.name} className="detail-badge">Tool: {t.name}</span>
            ))}
            {pov.repos.map((r) => (
              <span key={r.id} className="detail-badge">Repo: {r.name}</span>
            ))}
          </div>
        )}
      </section>

      {!pov.live && (
        <p className="pov-hint" role="status">
          Press Play in the world dock to stream live perceptions, transit waits, thoughts, and room speech.
        </p>
      )}

      <div className="pov-tabs-bar">
        <SegmentedTabs
          label="Filter stream"
          value={filter}
          onChange={(next) => setFilter(next as Filter)}
          options={[
            { value: "all", label: "All", count: pov.feed.length },
            { value: "perception", label: "Perceptions" },
            { value: "thought", label: "Thoughts" },
            { value: "action", label: "Speech & actions" },
            { value: "tool", label: "Tools" },
          ]}
        />
      </div>

      {visible.length > 0 ? (
        <ol className="pov-stream" aria-label="Agent cognitive stream">
          {visible.map((entry) => (
            <li key={entry.id} className="pov-item">
              <div className="pov-item-head">
                <span className={kindClass(entry.kind)}>{entry.label}</span>
                <time className="pov-time">{entry.time}</time>
              </div>
              <p className="pov-item-text">{entry.text}</p>
              {entry.detail && <code className="pov-item-detail">{entry.detail}</code>}
            </li>
          ))}
        </ol>
      ) : (
        <p className="pov-empty" role="status">No events in this filter yet.</p>
      )}
    </Modal>
  );
}
