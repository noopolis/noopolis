// Segmented tab control built on Base UI Tabs, styled with central design tokens.
import * as React from "react";
import { Tabs } from "@base-ui/react/tabs";

export interface TabOption {
  value: string;
  label: string;
  count?: number | undefined;
}

export interface SegmentedTabsProps {
  value: string;
  onChange: (value: string) => void;
  options: readonly TabOption[];
  label: string;
  className?: string | undefined;
}

export function SegmentedTabs({ value, onChange, options, label, className = "" }: SegmentedTabsProps): React.JSX.Element {
  return (
    <Tabs.Root value={value} onValueChange={(next) => onChange(String(next))} className={"ui-tabs " + className}>
      <Tabs.List className="ui-tabs-list" aria-label={label}>
        {options.map((opt) => (
          <Tabs.Tab key={opt.value} value={opt.value} className="ui-tab">
            <span>{opt.label}</span>
            {opt.count !== undefined && <small>{opt.count}</small>}
          </Tabs.Tab>
        ))}
      </Tabs.List>
    </Tabs.Root>
  );
}
