import * as React from "react";
import type { IconName } from "../../icons/index.ts";
import { Icon } from "../../icons/Icon.tsx";

export interface RailTab<T extends string = string> {
  id: T;
  label: string;
  icon: IconName;
  // A count shown on the tab's corner, such as search matches; hidden when zero or absent.
  badge?: number | undefined;
  badgeLabel?: string | undefined;
}

export interface RailTabsProps<T extends string = string> {
  tabs: readonly RailTab<T>[];
  current: T | undefined;
  label: string;
  onPick: (id: T) => void;
  // The id of the panel the tabs switch.
  controls?: string;
}

/** A vertical column of icon tabs down a panel's left edge, so any number of kinds fits beside the list they switch. */
export function RailTabs<T extends string>({ tabs, current, label, onPick, controls }: RailTabsProps<T>): React.JSX.Element {
  return (
    <nav className="ds-rail" role="tablist" aria-orientation="vertical" aria-label={label}>
      {tabs.map((tab) => (
        <button key={tab.id} type="button" role="tab" data-tab={tab.id} aria-selected={tab.id === current} className={tab.id === current ? "current" : ""}
          tabIndex={tab.id === current ? 0 : -1} aria-controls={controls} onClick={() => onPick(tab.id)}>
          <Icon name={tab.icon} />
          <span>{tab.label}</span>
          {!!tab.badge && <small aria-label={tab.badgeLabel}>{tab.badge}</small>}
        </button>
      ))}
    </nav>
  );
}
