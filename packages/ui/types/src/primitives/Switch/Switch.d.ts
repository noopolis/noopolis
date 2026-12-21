import * as React from "react";
export interface ToggleSwitchProps {
    label: string;
    description?: string | undefined;
    name?: string | undefined;
    checked: boolean;
    disabled?: boolean | undefined;
    onCheckedChange: (checked: boolean) => void;
    /** Only the switch, for a row that shows the label itself (SettingsRow); `id` ties that label to it. */
    bare?: boolean | undefined;
    id?: string | undefined;
}
export declare function ToggleSwitch({ label, description, name, checked, disabled, onCheckedChange, bare, id: given, }: ToggleSwitchProps): React.JSX.Element;
