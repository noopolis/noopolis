import * as React from "react";
export interface RowProps {
    label: string;
    children: React.ReactNode;
    hint?: React.ReactNode;
    htmlFor?: string;
    stack?: boolean;
}
export declare function Row({ label, children, hint, htmlFor, stack }: RowProps): React.JSX.Element;
