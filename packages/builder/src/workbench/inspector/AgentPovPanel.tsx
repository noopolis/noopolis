// Non-blocking Live POV sidebar panel: pinned compact status band + filter strip at top,
// with ONLY the cognitive timeline scrolling independently below.
import * as React from "react";
import type { Person, Society } from "@noopolis/model";
import { Card, Chip, Note, PanelBody, Row, SegmentedTabs, type ChipTone, type TabOption } from "@noopolis/ui/react";
import { FeedText, liveWhereabouts, onLiveFrame } from "../shared/index.ts";
import { getAgentPov, subscribeAgentPov, type PovEntry, type PovKind } from "./agent-pov.ts";
import { LiveHoldingSection } from "./LiveHolding.tsx";
import { RecentLines } from "./RecentLines.tsx";

type Filter = "all" | "perception" | "thought" | "action" | "tool";

const filters: readonly [Filter, string][] = [
  ["all", "All"],
  ["perception", "Senses"],
  ["thought", "Thoughts"],
  ["action", "Actions"],
  ["tool", "Tools"],
];

const matchesFilter = (entry: PovEntry, filter: Filter): boolean => {
  if (filter === "all") return true;
  if (filter === "perception") return entry.kind === "perception" || entry.kind === "feeling";
  if (filter === "thought") return entry.kind === "thought";
  if (filter === "action") return entry.kind === "speech" || entry.kind === "action";
  return entry.kind === "tool";
};

const kindTone: Record<PovKind, ChipTone> = {
  perception: "blue", feeling: "coral", thought: "brand", speech: "green", action: "strong", tool: "gold",
};
const filterTabs: readonly TabOption[] = filters.map(([value, label]) => ({ value, label }));
const isFilter = (value: string): value is Filter => filters.some(([id]) => id === value);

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
  React.useEffect(() => onLiveFrame((projectId) => { if (projectId === society.id) setVersion((n) => n + 1); }), [society.id]);
  // Where the agent is in the running city, from the last live frame, for tests and tools to read.
  const seen = liveWhereabouts(society.id, person.id);
  const where = seen?.where;
  const placeName = (id: string | undefined): string => [...society.teams, ...(society.outdoorPlaces ?? [])].find((place) => place.id === id)?.name ?? id ?? "";
  const now = !where ? "Not in the running city" : where.place ? "At " + placeName(where.place) : "Walking to " + placeName(where.to);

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

  const head = (
    <>
      <section className="pov-now" aria-label="Current state" data-mind-now data-tick={seen?.tick ?? ""} data-place={where?.place ?? ""}
        data-to={where?.to ?? ""} data-progress={where?.progress ?? ""} data-state={!where ? "away" : where.place ? "at" : "moving"} data-now={now}>
        <div className="pov-now-head">
          <span className={"pov-dot" + (pov.live ? " is-live" : "")} aria-hidden="true" />
          <strong className="t-clip" title={pov.activity}>{pov.activity}</strong>
          <Chip tone="brand">{pov.mood}</Chip>
        </div>
        {pov.desire && <p className="pov-desire-line" title={`${pov.desire} (utility ${Math.round(pov.utility.score)})`}>
          <span className="pov-desire-tag">Wants</span>
          {pov.desire}
        </p>}
        <Card>
          <div className="pov-needs-bars" aria-label="Agent needs and budget">
            {meters.map((m) => {
              const tone = needTone(m.key, m.value);
              return (
                <div key={m.key} className="pov-need" data-tone-level={tone} title={`${m.label}: ${m.value}% - ${m.hint}`}>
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
            <Row label="Budget" hint={`${Math.round(needs.earnedToday ?? 0)} earned · ${Math.round(needs.spentToday ?? 0)} spent today`}>
              <span data-tone-level={budgetTone(budgetCr)} className="pov-budget-value"
                title={`Budget: ${budgetCr} credits (earned ${Math.round(needs.earnedToday ?? 0)}, spent ${Math.round(needs.spentToday ?? 0)} today)`}>
                {budgetCr} credits
              </span>
            </Row>
          )}
        </Card>
        {(pov.nearby.length > 0 || pov.tools.length > 0) && (
          <div className="pov-attention">
            {pov.nearby.length > 0 && (
              <Chip>With {pov.nearbyParts?.length ? <FeedText parts={pov.nearbyParts} /> : pov.nearby.slice(0, 3).join(", ")}</Chip>
            )}
            {pov.tools.map((t) => <Chip key={t.name}>{t.name}</Chip>)}
          </div>
        )}
      </section>
      {!pov.live && <Note>Press Play in the world dock to stream live perceptions, delays, thoughts, and speech.</Note>}
      <SegmentedTabs value={filter} onChange={(next) => { if (isFilter(next)) setFilter(next); }} options={filterTabs} label="Filter stream" />
    </>
  );

  return (
    <PanelBody label="Live" head={head}>
      <RecentLines society={society} person={person} deeds />
      <LiveHoldingSection society={society} person={person} />
      {visible.length > 0 ? (
        <ol className="pov-timeline" aria-label="Agent cognitive stream">
          {visible.map((entry) => (
            <li key={entry.id} className="pov-entry">
              <div className="pov-entry-head">
                <Chip tone={kindTone[entry.kind]}>{entry.label}</Chip>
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
    </PanelBody>
  );
}
