import * as React from "react";

export interface PanelBodyProps {
  // Pinned above the scrolling content, such as a filter or a segmented choice.
  head?: React.ReactNode;
  // Docked below the scrolling content, such as the main action.
  foot?: React.ReactNode;
  children: React.ReactNode;
  label?: string;
}

// A panel's body: an optional pinned head, one scrolling column of content and an optional docked foot.
export function PanelBody({ head, foot, children, label }: PanelBodyProps): React.JSX.Element {
  return (
    <div className="ds-panel-body" aria-label={label}>
      {head && <div className="ds-panel-pinned">{head}</div>}
      <div className="ds-panel-scroll" data-scroll="">
        <div className="ds-panel-content">{children}</div>
      </div>
      {foot && <footer className="ds-panel-foot">{foot}</footer>}
    </div>
  );
}
