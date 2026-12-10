import * as React from "react";
export interface SegmentOption<T extends string> {
    id: T;
    label: string;
}
export interface SegmentedProps<T extends string> {
    label: string;
    value: T;
    options: readonly SegmentOption<T>[];
    onChange: (next: T) => void;
    className?: string | undefined;
}
export declare function Segmented<T extends string>({ label, value, options, onChange, className }: SegmentedProps<T>): React.JSX.Element;
