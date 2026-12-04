// Society-wide economy and body vitals aggregate strip for the Session Activity People tab.
import * as React from "react";
import type { LiveEconomySummary } from "../../worlds/contract/index.ts";

export interface SessionEconomyStripProps {
  economy?: LiveEconomySummary | undefined;
}

export function SessionEconomyStrip({ economy }: SessionEconomyStripProps): React.JSX.Element | null {
  if (!economy || economy.bodyCount <= 0) return null;
  const totalCredits = economy.monetary && economy.totalCredits !== undefined
    ? Math.round(economy.totalCredits).toLocaleString()
    : null;
  const avgCredits = economy.monetary && economy.averageCredits !== undefined
    ? Math.round(economy.averageCredits)
    : null;
  const mood = Math.round(economy.averageMood);
  const energy = Math.round(economy.averageEnergy);

  return (
    <section className="activity-section" aria-label="Society economy and vitals" data-economy-summary="">
      <div className="activity-section-head">
        <h3 className="t-caption activity-section-title">{totalCredits !== null ? "Economy & vitals" : "Body vitals"}</h3>
        <span className="activity-count" title="Unique physical bodies">
          {economy.bodyCount} {economy.bodyCount === 1 ? "body" : "bodies"}
        </span>
      </div>
      <dl className="activity-summary-strip">
        {totalCredits !== null ? (
          <div className="stat-tile" title={avgCredits !== null ? `Average ${avgCredits} cr per body` : undefined}>
            <dt>Circulating</dt>
            <dd>{totalCredits} cr</dd>
          </div>
        ) : (
          <div className="stat-tile">
            <dt>Bodies</dt>
            <dd>{economy.bodyCount}</dd>
          </div>
        )}
        <div className="stat-tile">
          <dt>Avg mood</dt>
          <dd>{mood}%</dd>
        </div>
        <div className="stat-tile">
          <dt>Avg energy</dt>
          <dd>{energy}%</dd>
        </div>
      </dl>
    </section>
  );
}
