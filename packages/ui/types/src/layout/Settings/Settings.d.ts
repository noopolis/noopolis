import * as React from "react";
export interface SettingsSectionProps {
    title: string;
    description?: React.ReactNode;
    /** Controls beside the title, such as a status or an add button. */
    actions?: React.ReactNode;
    /** Take the remaining height of the column, for a table that scrolls by itself. */
    fill?: boolean | undefined;
    className?: string | undefined;
    attributes?: Record<`data-${string}`, string | number | boolean | undefined>;
    children: React.ReactNode;
}
export declare function SettingsSection({ title, description, actions, fill, className, attributes, children }: SettingsSectionProps): React.JSX.Element;
export interface SettingsRowProps {
    label: React.ReactNode;
    description?: React.ReactNode;
    /** The id of the control the label names. */
    htmlFor?: string | undefined;
    /** The control, aligned to the end of the row. */
    control?: React.ReactNode;
    /** Detail under the row: progress, an error, an opened editor. */
    children?: React.ReactNode;
    className?: string | undefined;
    attributes?: Record<`data-${string}`, string | number | boolean | undefined>;
}
export declare function SettingsRow({ label, description, htmlFor, control, children, className, attributes }: SettingsRowProps): React.JSX.Element;
