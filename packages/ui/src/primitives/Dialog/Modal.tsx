// Accessible modal dialog built on Base UI Dialog, with a fixed header, scrollable body
// (never clipping content at the bottom edge), and an optional sticky footer.
import * as React from "react";
import { Dialog } from "@base-ui/react/dialog";
import { Icon } from "../../icons/Icon.tsx";

export interface ModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  subtitle?: string | undefined;
  className?: string | undefined;
  footer?: React.ReactNode | undefined;
  children: React.ReactNode;
}

export function Modal({
  open, onOpenChange, title, subtitle, className = "", footer, children,
}: ModalProps): React.JSX.Element {
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Backdrop className="ui-modal-backdrop" />
        <Dialog.Popup className={"ui-modal-popup " + className}>
          <header className="ui-modal-head">
            <div className="ui-modal-titles">
              <Dialog.Title className="ui-modal-title">{title}</Dialog.Title>
              {subtitle && <p className="ui-modal-subtitle">{subtitle}</p>}
            </div>
            <Dialog.Close className="icon-btn ui-modal-close" aria-label={"Close " + title}>
              <Icon name="x" />
            </Dialog.Close>
          </header>
          <div className="ui-modal-body">{children}</div>
          {footer && <footer className="ui-modal-foot">{footer}</footer>}
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
