import * as React from "react";
export interface ModalProps {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    title: string;
    subtitle?: string | undefined;
    className?: string | undefined;
    footer?: React.ReactNode | undefined;
    children: React.ReactNode;
}
export declare function Modal({ open, onOpenChange, title, subtitle, className, footer, children, }: ModalProps): React.JSX.Element;
