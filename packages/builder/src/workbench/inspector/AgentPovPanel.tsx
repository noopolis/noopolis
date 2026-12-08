// Non-blocking Live POV sidebar panel: pinned compact status band + filter strip at top,
// with ONLY the cognitive timeline scrolling independently below.
import * as React from "react";
import type { Person, Society } from "@noopolis/model";
import { FeedText } from "../shared/index.ts";
import { getAgentPov, subscribeAgentPov, type PovEntry, type PovKind } from "./agent-pov.ts";

type Filter = "all" | "perception" | "thought" | "action" | "tool";

const filters: readonly [Filter, string][] = [
  ["all", "All"],
  ["perception", "Saw / Felt"],
  ["thought", "Thoughts"],
  ["action", "Said / Did"],
  ["tool", "Tools"],
];

const matchesFilter = (entry: PovEntry, filter: Filter): boolean => {
  if (filter === "all") return true;
  if (filter === "perception") return entry.kind === "perception" || entry.kind === "feeling";
  if (filter === "thought") return entry.kind === "thought";
  if (filter === "action") return entry.kind === "speech" || entry.kind === "action";
  return entry.kind === "tool";
};

const kindClass = (kind: PovKind): string => "pov-chip pov-" + kind;

type NeedTone = "positive" | "warning" | "negative" | "info";

const needTone = (key: "energy" | "hunger" | "social" | "mood", value: number): NeedTone => {
  if (key === "hunger") return value >= 72 ? "negative" : value >= 48 ? "warning" : "positive";
  if (key === "social") return value <= 25 ? "negative" : value <= 45 ? "warning" : "info";
  return value <= 30 ? "negative" : value <= 55 ? "warning" : "positive";
};

const budgetTone = (budget: number): NeedTone =>
  budget < 10 ? "negative" : budget < 25 ? "warning" : "info";

export interface AgentPovPanelProps {
  society: Society;
  person: Person;
}

export function AgentPovPanel({ society, person }: AgentPovPanelProps): React.JSX.Element {
  const [, setVersion] = React.useState(0);
  const [filter, setFilter] = React.useState<Filter>("all");

  React.useEffect(() => subscribeAgentPov(() => setVersion((n) => n + 1)), []);

  const pov = getAgentPov(society, person);
  const visible = pov.feed.filter((entry) => matchesFilter(entry, filter));
  const needs = pov.needs;
  const hasBudget = needs.budget !== undefined;
  const budgetCr = hasBudget ? Math.round(needs.budget ?? 0) : 0;
  const meters: readonly { key: "energy" | "hunger" | "social" | "mood"; label: string; value: number; hint: string }[] = [
    { key: "energy", label: "Energy", value: Math.round(needs.energy), hint: "Drains while working or commuting; recharges at home" },
    { key: "hunger", label: "Hunger", value: Math.round(needs.hunger), hint: "Rises over time; satisfied at home, cafes or restaurants" },
    { key: "social", label: "Social", value: Math.round(needs.social), hint: "Rises around colleagues and venues; drops when alone" },
    { key: "mood", label: "Mood", value: Math.round(needs.mood), hint: "Reacts to weather, fatigue, hunger and social state" },
  ];

  return (
    <div className="pov-panel">
      <div className="pov-pinned">
        <section className="pov-now" aria-label="Current state">
          <div className="pov-now-head">
            <span className={"pov-dot" + (pov.live ? " is-live" : "")} aria-hidden="true" />
            <strong className="t-clip" title={pov.activity}>{pov.activity}</strong>
            <span className="pov-mood-pill">{pov.mood}</span>
          </div>
          <p className="pov-desire-line" title={`${pov.desire} (utility ${Math.round(pov.utility.score)})`}>
            <span className="pov-desire-tag">Wants</span>
            {pov.desire}
          </p>
          <div className="pov-needs-strip" aria-label="Agent needs and budget">
            <div className="pov-needs-bars">
              {meters.map((m) => {
                const tone = needTone(m.key, m.value);
                return (
                  <div
                    key={m.key}
                    className="pov-need"
                    data-tone-level={tone}
                    title={`${m.label}: ${m.value}% - ${m.hint}`}
                  >
                    <div className="pov-need-meta">
                      <span className="pov-need-label">{m.label}</span>
                      <span className="pov-need-val">{m.value}</span>
                    </div>
                    <div className="pov-need-track" role="progressbar" aria-label={m.label} aria-valuenow={m.value} aria-valuemin={0} aria-valuemax={100}>
                      <span className="pov-need-fill" style={{ width: `${m.value}%` }} />
                    </div>
                  </div>
                );
              })}
            </div>
            {hasBudget && (
              <div className="pov-budget-row">
                <span>Budget</span>
                <small>{Math.round(needs.earnedToday ?? 0)} earned · {Math.round(needs.spentToday ?? 0)} spent today</small>
                <span
                  className="pov-budget-badge"
                  data-tone-level={budgetTone(budgetCr)}
                  title={`Budget: ${budgetCr} cr (earned +${Math.round(needs.earnedToday ?? 0)}, spent -${Math.round(needs.spentToday ?? 0)} today)`}
                >
                  {budgetCr} cr
                </span>
              </div>
            )}
          </div>
          {(pov.nearby.length > 0 || pov.tools.length > 0 || pov.repos.length > 0) && (
            <div className="pov-attention">
              {pov.nearby.length > 0 && (
                <span className="pov-ctx-chip">
                  With {pov.nearbyParts?.length ? <FeedText parts={pov.nearbyParts} /> : pov.nearby.slice(0, 3).join(", ")}
                </span>
              )}
              {pov.tools.map((t) => (
                <span key={t.name} className="pov-ctx-chip">{t.name}</span>
              ))}
              {pov.repos.map((r) => (
                <span key={r.id} className="pov-ctx-chip">{r.name}</span>
              ))}
            </div>
          )}
        </section>

        {!pov.live && (
          <p className="pov-hint" role="status">
            Press Play in the world dock to stream live perceptions, delays, thoughts, and speech.
          </p>
        )}

        <div className="pov-filters" role="tablist" aria-label="Filter stream">
          {filters.map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={filter === id}
              className={"pov-filter" + (filter === id ? " is-active" : "")}
              onClick={() => setFilter(id)}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      <div className="pov-feed-scroll">
        {visible.length > 0 ? (
          <ol className="pov-timeline" aria-label="Agent cognitive stream">
            {visible.map((entry) => (
              <li key={entry.id} className="pov-entry">
                <div className="pov-entry-head">
                  <span className={kindClass(entry.kind)}>{entry.label}</span>
                  <time className="pov-time">{entry.time}</time>
                </div>
                <p className="pov-entry-text"><FeedText parts={entry.parts ?? [entry.text]} /></p>
                {entry.detail && <code className="pov-entry-detail">{entry.detail}</code>}
              </li>
            ))}
          </ol>
        ) : (
          <p className="pov-empty" role="status">No events in this filter yet.</p>
        )}
      </div>
    </div>
  );
}
