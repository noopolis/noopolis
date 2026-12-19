// The V33 World builder's live preview card: what the world will hold once the draft applies, each count beside
// its change from now, and the configurator card that names the open section.
import * as React from "react";
import { Icon } from "@noopolis/ui/react";
import type { IconName } from "@noopolis/ui";

export type BuilderSection = "population" | "transit" | "places" | "routines";

const SECTIONS: Record<BuilderSection, { icon: IconName; title: string; detail: string }> = {
  population: { icon: "people", title: "People and homes", detail: "Size the city and see where everyone lives" },
  transit: { icon: "bus", title: "City systems", detail: "Buses, trams and the stops they serve" },
  places: { icon: "marketplace", title: "Shops and civic places", detail: "Daily places, services and public buildings" },
  routines: { icon: "clock", title: "Routines", detail: "Daily trips and what residents do there" },
};

export interface PreviewStat { label: string; value: number; before: number }

export interface WorldBuilderPreviewProps {
  section: BuilderSection;
  stats: readonly PreviewStat[];
  pending: number;
}

function Delta({ value, before }: { value: number; before: number }): React.JSX.Element | null {
  const change = value - before;
  if (!change) return null;
  return <span className="wb-delta" data-sign={change > 0 ? "up" : "down"}>{(change > 0 ? "+" : "") + change}</span>;
}

/** Shows the drafted totals with their change, and the open section as a configurator card. */
export function WorldBuilderPreview({ section, stats, pending }: WorldBuilderPreviewProps): React.JSX.Element {
  const head = SECTIONS[section];
  return (
    <div className="wb-preview" data-pending={pending}>
      <div className="wb-preview-head">
        <span className="wb-preview-title">Live preview</span>
        <small role="status">{pending ? `${pending} ${pending === 1 ? "change" : "changes"} ready to apply` : "No changes yet"}</small>
      </div>
      <dl className="activity-summary-strip wb-summary-strip" aria-live="polite">
        {stats.map((stat) => (
          <div key={stat.label} className="stat-tile">
            <dt>{stat.label}</dt>
            <dd>{stat.value}<Delta value={stat.value} before={stat.before} /></dd>
          </div>
        ))}
      </dl>
      <div className="wb-section-card" data-section={section}>
        <i aria-hidden="true"><Icon name={head.icon} /></i>
        <span><b>{head.title}</b><small>{head.detail}</small></span>
      </div>
    </div>
  );
}
