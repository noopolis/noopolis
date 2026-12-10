import type * as React from "react";

export interface PanelTab<T extends string = string> { id: T; label: React.ReactNode }

export interface PanelTabsProps<T extends string = string> {
  tabs: readonly PanelTab<T>[];
  current: T | undefined;
  label: string;
  // Called with the picked tab; a panel driven by the action dispatcher names its action instead.
  onPick?: ((id: T) => void) | undefined;
  action?: string | undefined;
  className?: string | undefined;
}

/** The row of text tabs under a side panel's header. */
export function PanelTabs<T extends string>({ tabs, current, label, onPick, action, className }: PanelTabsProps<T>): React.JSX.Element {
  return (
    <nav className={className ? "ds-tabs " + className : "ds-tabs"} role="tablist" aria-label={label}>
      {tabs.map(({ id, label: name }) => (
        <button key={id} type="button" role="tab" aria-selected={current === id} className={current === id ? "current" : ""}
          data-action={action} data-id={action ? id : undefined} onClick={onPick && (() => onPick(id))}>
          {name}
        </button>
      ))}
    </nav>
  );
}
