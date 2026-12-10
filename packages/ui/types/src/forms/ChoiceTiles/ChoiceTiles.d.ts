import * as React from "react";
import type { IconName } from "../../icons/icons.ts";
export interface ChoiceTile<T extends string> {
    id: T;
    label: string;
    detail?: string | undefined;
    icon?: IconName | undefined;
}
export interface ChoiceTilesProps<T extends string> {
    label: string;
    value: T;
    options: readonly ChoiceTile<T>[];
    onChange: (next: T) => void;
    name?: string | undefined;
    className?: string | undefined;
}
export declare function ChoiceTiles<T extends string>({ label, value, options, onChange, name, className }: ChoiceTilesProps<T>): React.JSX.Element;
