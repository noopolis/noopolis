import * as React from "react";
export interface RowProps {
    label: string;
    children: React.ReactNode;
    hint?: React.ReactNode;
    htmlFor?: string;
}
export declare function Row({ label, children, hint, htmlFor }: RowProps): React.JSX.Element;
