import * as React from "react";

export interface PanelProps extends React.HTMLAttributes<HTMLElement> {
  children: React.ReactNode;
}

/** A floating glass side panel: header, optional tabs and a body, stacked in one rounded card. Where it floats is the
    page's to decide. */
export const Panel = React.forwardRef<HTMLElement, PanelProps>(function Panel({ children, className, ...aside }, ref) {
  return <aside ref={ref} className={"ds-panel" + (className ? " " + className : "")} {...aside}>{children}</aside>;
});
