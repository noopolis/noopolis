import * as React from "react";
export interface SectionProps {
    title: string;
    action?: React.ReactNode;
    children: React.ReactNode;
    className?: string;
    label?: string;
}
export declare function Section({ title, action, children, className, label }: SectionProps): React.JSX.Element;
export declare const Stack: ({ children, className }: {
    children: React.ReactNode;
    className?: string;
}) => React.JSX.Element;
