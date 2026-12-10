import * as React from "react";
export interface PanelProps extends React.HTMLAttributes<HTMLElement> {
    children: React.ReactNode;
}
/** A floating glass side panel: header, optional tabs and a body, stacked in one rounded card. Where it floats is the
    page's to decide. */
export declare const Panel: React.ForwardRefExoticComponent<PanelProps & React.RefAttributes<HTMLElement>>;
