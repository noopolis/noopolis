import * as React from "react";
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
export declare function SegmentedTabs({ value, onChange, options, label, className }: SegmentedTabsProps): React.JSX.Element;
