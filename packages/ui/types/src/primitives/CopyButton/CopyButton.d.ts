import * as React from "react";
export interface CopyButtonProps {
    text: string | (() => string);
    label?: string | undefined;
    className?: string | undefined;
    title?: string | undefined;
    disabled?: boolean | undefined;
}
export declare function CopyButton({ text, label, className, title, disabled }: CopyButtonProps): React.JSX.Element;
