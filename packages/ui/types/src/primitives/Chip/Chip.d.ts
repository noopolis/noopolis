import * as React from "react";
export type ChipTone = "neutral" | "brand" | "blue" | "coral" | "green" | "gold" | "strong";
interface ChipLook {
    tone?: ChipTone | undefined;
    mono?: boolean | undefined;
    className?: string | undefined;
}
export interface ChipProps extends ChipLook, Omit<React.HTMLAttributes<HTMLSpanElement>, "className"> {
}
/** A small rounded label: a status, a tag, a figure. Not clickable; see ChipButton. */
export declare function Chip({ tone, mono, className, ...span }: ChipProps): React.JSX.Element;
export interface ChipButtonProps extends ChipLook, Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, "className"> {
}
/** A chip you can press: a ready choice such as a match or a preset. */
export declare function ChipButton({ tone, mono, className, type, ...button }: ChipButtonProps): React.JSX.Element;
export {};
