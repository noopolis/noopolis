import * as React from "react";
export interface PanelTab<T extends string = string> {
    id: T;
    label: React.ReactNode;
}
export interface PanelTabsProps<T extends string = string> {
    tabs: readonly PanelTab<T>[];
    current: T | undefined;
    label: string;
    onPick?: ((id: T) => void) | undefined;
    action?: string | undefined;
    className?: string | undefined;
}
/**
 * The row of text tabs under a side panel's header. Tabs that do not fit the panel's width go under a More menu at
 * the end of the row; the current tab always shows. Hidden tabs stay in the row, out of sight, so the menu presses
 * the very button a visible tab would be.
 */
export declare function PanelTabs<T extends string>({ tabs, current, label, onPick, action, className }: PanelTabsProps<T>): React.JSX.Element;
