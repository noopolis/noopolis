import * as React from "react";
export interface InlineTextProps {
    label: string;
    value: string;
    onCommit: (next: string) => void;
    placeholder?: string;
    required?: boolean;
    id?: string;
    multiline?: boolean;
}
export declare const inlineControl = "ds-inline";
export declare function InlineText({ label, value, onCommit, placeholder, required, id, multiline }: InlineTextProps): React.JSX.Element;
