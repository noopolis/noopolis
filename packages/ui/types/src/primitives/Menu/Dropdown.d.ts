import * as React from "react";
import type { IconName } from "../../icons/index.ts";
export interface DropdownOption {
    value: string;
    label: string;
    icon?: IconName | undefined;
    meta?: string | undefined;
}
export interface DropdownAction {
    label: string;
    icon?: IconName | undefined;
    onSelect: () => void;
}
export interface DropdownProps {
    label: string;
    value: string;
    placeholder?: string | undefined;
    options: readonly DropdownOption[];
    onChange: (value: string) => void;
    action?: DropdownAction | undefined;
    className?: string | undefined;
}
export declare function Dropdown({ label, value, placeholder, options, onChange, action, className, }: DropdownProps): React.JSX.Element;
