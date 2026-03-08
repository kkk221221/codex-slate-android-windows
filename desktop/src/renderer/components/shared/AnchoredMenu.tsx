import { useEffect, useMemo, useRef, type ReactNode } from "react";
import { createPortal } from "react-dom";

export interface AnchorRect {
  top: number;
  left: number;
  right: number;
  bottom: number;
  width: number;
  height: number;
}

interface AnchoredMenuProps {
  open: boolean;
  anchorRect: AnchorRect | null;
  onClose: () => void;
  width?: number;
  align?: "start" | "center" | "end";
  children: ReactNode;
}

export function AnchoredMenu({
  open,
  anchorRect,
  onClose,
  width = 220,
  align = "end",
  children,
}: AnchoredMenuProps) {
  const surfaceRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) {
      return;
    }
    const onPointerDown = (event: PointerEvent) => {
      const node = surfaceRef.current;
      if (node && event.target instanceof Node && node.contains(event.target)) {
        return;
      }
      onClose();
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        onClose();
      }
    };
    const onViewportChange = () => onClose();
    window.addEventListener("pointerdown", onPointerDown, true);
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("resize", onViewportChange);
    window.addEventListener("scroll", onViewportChange, true);
    return () => {
      window.removeEventListener("pointerdown", onPointerDown, true);
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("resize", onViewportChange);
      window.removeEventListener("scroll", onViewportChange, true);
    };
  }, [onClose, open]);

  const style = useMemo(() => {
    if (!anchorRect || typeof window === "undefined") {
      return null;
    }
    const viewportWidth = window.innerWidth;
    const viewportHeight = window.innerHeight;
    const preferredLeft =
      align === "start"
        ? anchorRect.left
        : align === "center"
          ? anchorRect.left + (anchorRect.width - width) / 2
          : anchorRect.right - width;
    const left = Math.max(8, Math.min(preferredLeft, viewportWidth - width - 8));
    const top = Math.min(anchorRect.bottom + 6, viewportHeight - 8);
    return {
      left,
      top,
      width,
      maxHeight: Math.max(120, viewportHeight - top - 8),
    };
  }, [align, anchorRect, width]);

  if (!open || !anchorRect || !style || typeof document === "undefined") {
    return null;
  }

  return createPortal(
    <div className="anchor-menu" ref={surfaceRef} style={style} role="menu">
      {children}
    </div>,
    document.body,
  );
}
