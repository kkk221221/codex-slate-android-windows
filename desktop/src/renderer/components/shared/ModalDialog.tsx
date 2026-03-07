import { useEffect, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { SessionIcon } from "../session/SessionIcon";

interface ModalDialogProps {
  open: boolean;
  title: string;
  description?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
  onClose: () => void;
  width?: number;
}

export function ModalDialog({
  open,
  title,
  description,
  children,
  footer,
  onClose,
  width = 520,
}: ModalDialogProps) {
  useEffect(() => {
    if (!open) {
      return;
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose, open]);

  if (!open || typeof document === "undefined") {
    return null;
  }

  return createPortal(
    <div
      className="modal-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) {
          onClose();
        }
      }}
    >
      <div
        className="modal-dialog"
        role="dialog"
        aria-modal="true"
        aria-label={title}
        style={{ width: `min(${width}px, calc(100vw - 32px))` }}
      >
        <div className="modal-dialog__header">
          <div className="modal-dialog__title-wrap">
            <div className="modal-dialog__title">{title}</div>
            {description ? <div className="modal-dialog__description">{description}</div> : null}
          </div>
          <button type="button" className="modal-dialog__close" aria-label="Close dialog" onClick={onClose}>
            <SessionIcon name="x" size={16} />
          </button>
        </div>
        <div className="modal-dialog__body">{children}</div>
        {footer ? <div className="modal-dialog__footer">{footer}</div> : null}
      </div>
    </div>,
    document.body,
  );
}
