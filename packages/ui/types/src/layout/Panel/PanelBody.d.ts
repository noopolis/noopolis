import * as React from "react";
export interface PanelBodyProps {
    head?: React.ReactNode;
    foot?: React.ReactNode;
    children: React.ReactNode;
    label?: string;
}
export declare function PanelBody({ head, foot, children, label }: PanelBodyProps): React.JSX.Element;
