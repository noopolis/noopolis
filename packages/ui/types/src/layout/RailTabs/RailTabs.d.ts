import * as React from "react";
import type { IconName } from "../../icons/index.ts";
export interface RailTab<T extends string = string> {
    id: T;
    label: string;
    icon: IconName;
    badge?: number | undefined;
    badgeLabel?: string | undefined;
}
export interface RailTabsProps<T extends string = string> {
    tabs: readonly RailTab<T>[];
    current: T | undefined;
    label: string;
    onPick: (id: T) => void;
    controls?: string;
}
/** A vertical column of icon tabs down a panel's left edge, so any number of kinds fits beside the list they switch. */
export declare function RailTabs<T extends string>({ tabs, current, label, onPick, controls }: RailTabsProps<T>): React.JSX.Element;
