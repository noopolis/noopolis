import type * as React from "react";
import type { IconName } from "../../icons/index.ts";
export interface PanelHeaderProps {
    title: string;
    subtitle?: string | undefined;
    avatar?: React.ReactNode;
    icon?: IconName | undefined;
    titleId?: string | undefined;
    titleRef?: React.Ref<HTMLHeadingElement> | undefined;
    className?: string | undefined;
    children?: React.ReactNode;
}
/** The header every side panel opens with: its picture or icon, its title and subtitle, and its actions. */
export declare function PanelHeader({ title, subtitle, avatar, icon, titleId, titleRef, className, children }: PanelHeaderProps): React.JSX.Element;
