import type * as React from "react";
import { Icon } from "../../icons/Icon.tsx";
import type { IconName } from "../../icons/index.ts";

export interface PanelHeaderProps {
  title: string;
  subtitle?: string | undefined;
  // A picture of what the panel shows (an agent's portrait); without one the panel shows its icon.
  avatar?: React.ReactNode;
  icon?: IconName | undefined;
  titleId?: string | undefined;
  titleRef?: React.Ref<HTMLHeadingElement> | undefined;
  className?: string | undefined;
  // The panel's actions, at the right of the header.
  children?: React.ReactNode;
}

/** The header every side panel opens with: its picture or icon, its title and subtitle, and its actions. */
export function PanelHeader({ title, subtitle, avatar, icon, titleId, titleRef, className, children }: PanelHeaderProps): React.JSX.Element {
  return (
    <header className={className ? "ds-panel-head " + className : "ds-panel-head"}>
      <div className="ds-panel-who">
        {avatar ? <span className="ds-panel-avatar">{avatar}</span>
          : <span className="ds-panel-avatar ds-panel-glyph" aria-hidden="true"><Icon name={icon ?? "globe"} /></span>}
        <div className="ds-panel-titles">
          {/* A heading that takes focus when the panel opens names itself without a tooltip popping up. */}
          <h2 id={titleId} ref={titleRef} tabIndex={titleRef ? -1 : undefined} className="t-clip" title={titleRef ? undefined : title}>{title}</h2>
          {subtitle !== undefined && <p className="t-clip" title={subtitle}>{subtitle}</p>}
        </div>
      </div>
      <div className="ds-panel-actions">{children}</div>
    </header>
  );
}
