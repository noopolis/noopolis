// "Agents & models" section of the floating Live Run drawer: editable runtime + Spawnfile model intent per agent.
import * as React from "react";
import { agentRuntimeId, readAgentModel, type ExecutionModelTarget, type Person } from "@noopolis/model";
import type { LiveRunAuthProbe } from "../../simulation/export/index.ts";
import { runtimes } from "../shared/index.ts";
import { buildModelOptions, modelOptionKey, resolveAuthBadge } from "./model-options.ts";

export interface LiveRunAgentsProps {
  people: readonly Person[];
  auth: readonly LiveRunAuthProbe[];
  savingAgentId: string | null;
  ready?: boolean;
  /** Affordances each agent is granted in the session world, shown as "Can: go". */
  granted?: Readonly<Record<string, readonly string[]>> | undefined;
  onChangeAgent(personId: string, patch: { runtime?: string; model?: ExecutionModelTarget }): void;
}

const INITIAL_VISIBLE = 12;

export function LiveRunAgents({ people, auth, savingAgentId, ready = true, granted, onChangeAgent }: LiveRunAgentsProps): React.JSX.Element {
  const [query, setQuery] = React.useState("");
  const [limit, setLimit] = React.useState(INITIAL_VISIBLE);
  const trimmed = query.trim().toLowerCase();
  const matched = React.useMemo(() => {
    if (!trimmed) return people;
    return people.filter((p) =>
      p.name.toLowerCase().includes(trimmed) || p.role.toLowerCase().includes(trimmed) || p.id.toLowerCase().includes(trimmed),
    );
  }, [people, trimmed]);
  const visible = matched.slice(0, limit);
  const remaining = matched.length - visible.length;

  const baseOptions = React.useMemo(() => buildModelOptions(null, auth), [auth]);

  return (
    <section className="lr-section" aria-label="Agents and models">
      <div className="lr-sec-head">
        <span className="lr-sec-label">Agents &amp; models</span>
        <span className="lr-sec-hint">{people.length} in project</span>
      </div>
      {people.length > 8 && (
        <input
          type="search"
          className="lr-agent-filter"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setLimit(INITIAL_VISIBLE);
          }}
          placeholder="Filter agents..."
          aria-label="Filter agents in live run panel"
        />
      )}
      {visible.length === 0 ? (
        <p className="lr-note">No agents match this filter.</p>
      ) : (
        <div className="lr-agent-list">
          {visible.map((person) => {
            const currentRuntime = agentRuntimeId(person);
            const currentModel = readAgentModel(person);
            const currentKey = modelOptionKey(currentModel);
            const options = currentModel && !baseOptions.some((o) => o.key === currentKey)
              ? buildModelOptions(currentModel, auth)
              : baseOptions;
            const badge = resolveAuthBadge(currentModel, auth, currentRuntime);
            const busy = savingAgentId === person.id;
            const runtimeChoices = runtimes.some(([id]) => id === currentRuntime)
              ? runtimes
              : [...runtimes, [currentRuntime, currentRuntime] as const];

            return (
              <div key={person.id} className="lr-agent-row" data-agent-id={person.id}>
                <div className="lr-agent-top">
                  <div className="lr-agent-id">
                    <span className="lr-agent-name">{person.name}</span>
                    {person.role && <span className="lr-agent-role">{person.role}</span>}
                    {granted?.[person.id]?.length ? (
                      <span className="lr-agent-role" data-testid="lr-agent-grants">
                        Can: {granted[person.id]!.map((a) => a.replace(/^affordance:/u, "")).join(", ")}
                      </span>
                    ) : null}
                  </div>
                  {(busy || badge) && (
                    <span className={`lr-auth-pill ${badge?.tone ?? "muted"}`} title={badge?.title ?? "Saving change"}>
                      {busy ? "Saving..." : badge?.label}
                    </span>
                  )}
                </div>
                <div className="lr-agent-controls">
                  <select
                    className="lr-select"
                    value={currentRuntime}
                    disabled={!ready || busy}
                    aria-label={`Runtime for ${person.name}`}
                    onChange={(e) => onChangeAgent(person.id, { runtime: e.target.value })}
                  >
                    {runtimeChoices.map(([id, label]) => (
                      <option key={id} value={id}>{label}</option>
                    ))}
                  </select>
                  <select
                    className="lr-select lr-model-select"
                    value={currentKey}
                    disabled={!ready || busy}
                    aria-label={`Model for ${person.name}`}
                    onChange={(e) => {
                      const chosen = options.find((o) => o.key === e.target.value);
                      if (chosen) onChangeAgent(person.id, { model: chosen.target });
                    }}
                  >
                    {!currentKey && <option value="">Choose model...</option>}
                    {options.map((opt) => (
                      <option key={opt.key} value={opt.key}>{opt.label}</option>
                    ))}
                  </select>
                </div>
              </div>
            );
          })}
          {remaining > 0 && (
            <button
              type="button"
              className="lr-mini-btn"
              onClick={() => setLimit((prev) => prev + 24)}
            >
              Show more ({visible.length} of {matched.length})
            </button>
          )}
        </div>
      )}
    </section>
  );
}
