// The V33 home's shared pieces: picture cards, the three-step progress line, the Back button and the setup routes.
// Shell code: no catalog, cities or engines, so the Projects page stays within its script budget.
import * as React from "react";
import { Icon } from "@noopolis/ui/react";

export type SetupKind = "team" | "organization" | "society";
export type SetupStep = "configure" | "review";

/** The three kinds a new simulation starts as, with the art and line the design gives each. */
export const setupKinds: readonly { id: SetupKind; name: string; line: string }[] = [
  { id: "team", name: "Team", line: "One team, shared goals" },
  { id: "organization", name: "Organization", line: "Teams, roles and reporting" },
  { id: "society", name: "Society", line: "People, places and services" },
];

const REVIEW = "-review";
const isSetupKind = (id: string | undefined): id is SetupKind => setupKinds.some((kind) => kind.id === id);

/** The setup a Projects page start id opens: `team` configures a team, `team-review` reviews it. */
export function setupOf(start: string | undefined): { kind: SetupKind; step: SetupStep } | null {
  if (isSetupKind(start)) return { kind: start, step: "configure" };
  const kind = start?.endsWith(REVIEW) ? start.slice(0, -REVIEW.length) : undefined;
  return isSetupKind(kind) ? { kind, step: "review" } : null;
}

export const reviewId = (kind: SetupKind): string => kind + REVIEW;

/** A picture card: art on top, a title and line under it, a chevron at the end. Extra props reach the button. */
export function HomeCard({ art, title, line, extra, ...button }: {
  art: React.ReactNode; title: string; line: string; extra?: React.ReactNode;
} & React.ButtonHTMLAttributes<HTMLButtonElement> & Record<`data-${string}`, string>): React.JSX.Element {
  return (
    <button type="button" className="v33h-card" {...button}>
      {art}
      <span className="v33h-card-text"><b>{title}</b><small>{line}</small></span>
      <Icon name="right" />
      {extra}
    </button>
  );
}

/** Art by kind, painted from the home stylesheet, for a card with no picture of its own. */
export const KindArt = ({ kind }: { kind: string }): React.JSX.Element => <span className="v33h-art" data-art={kind} aria-hidden="true" />;

export const CoverArt = ({ src }: { src: string }): React.JSX.Element =>
  <span className="v33h-art"><img src={src} alt="" decoding="async" draggable={false} /></span>;

const stepNames = ["Choose a world", "Configure", "Review"];

/** Where the new simulation is: 0 choosing, 1 configuring, 2 reviewing. */
export function Steps({ at }: { at: 0 | 1 | 2 }): React.JSX.Element {
  return (
    <ol className="v33h-steps" aria-label="New simulation steps">
      {stepNames.map((name, i) => (
        <li key={name} className={i <= at ? "lit" : undefined} aria-current={i === at ? "step" : undefined}>{i + 1} · {name}</li>
      ))}
    </ol>
  );
}

/** The Back button above a step: it opens the Projects page start `to`. */
export const Back = ({ to, label = "Back" }: { to: string; label?: string }): React.JSX.Element => (
  <button type="button" className="v33h-back" data-action="starter" data-id={to}>‹ {label}</button>
);
