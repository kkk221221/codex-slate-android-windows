import { useEffect, useState } from "react";
import { SessionIcon } from "../session/SessionIcon";
import type { DesktopWindowState } from "../../../shared/windowControls";

interface WindowChromeProps {
  variant: "session" | "settings";
  hasRightPanel?: boolean;
}

function readInitialWindowState(): DesktopWindowState {
  return { isMaximized: false };
}

export function WindowChrome({ variant, hasRightPanel = false }: WindowChromeProps) {
  const [windowState, setWindowState] = useState<DesktopWindowState>(readInitialWindowState);

  useEffect(() => {
    const bridge = window.electronBridge;
    if (!bridge?.getWindowState) {
      return;
    }
    let cancelled = false;
    void bridge.getWindowState().then((nextState) => {
      if (!cancelled) {
        setWindowState(nextState);
      }
    });
    const unsubscribe = bridge.onWindowStateChange?.((nextState) => {
      setWindowState(nextState);
    });
    return () => {
      cancelled = true;
      unsubscribe?.();
    };
  }, []);

  const toggleMaximize = () => {
    const nextStatePromise = window.electronBridge?.toggleMaximizeWindow?.();
    if (!nextStatePromise) {
      return;
    }
    void nextStatePromise
      .then((nextState) => {
        if (nextState) {
          setWindowState(nextState);
        }
      })
      .catch(() => {});
  };

  const chromeClassName =
    variant === "session"
      ? `window-chrome window-chrome--session${hasRightPanel ? " has-right-panel" : ""}`
      : "window-chrome window-chrome--settings";

  return (
    <div className={chromeClassName}>
      {variant === "session" ? (
        <>
          <div
            className="window-chrome__segment window-chrome__segment--sidebar"
            aria-hidden="true"
            onDoubleClick={toggleMaximize}
          />
          <div
            className="window-chrome__segment window-chrome__segment--main"
            aria-hidden="true"
            onDoubleClick={toggleMaximize}
          />
          {hasRightPanel ? (
            <div
              className="window-chrome__segment window-chrome__segment--panel"
              aria-hidden="true"
              onDoubleClick={toggleMaximize}
            />
          ) : null}
        </>
      ) : (
        <div
          className="window-chrome__segment window-chrome__segment--settings"
          aria-hidden="true"
          onDoubleClick={toggleMaximize}
        />
      )}

      <div className="window-chrome__controls" role="toolbar" aria-label="Window controls">
        <button
          type="button"
          className="window-chrome__control-btn"
          aria-label="Minimize window"
          onClick={() => {
            const minimizePromise = window.electronBridge?.minimizeWindow?.();
            if (minimizePromise) {
              void minimizePromise.catch(() => {});
            }
          }}
        >
          <SessionIcon name="minus" size={15} className="window-chrome__control-icon window-chrome__control-icon--minus" />
        </button>
        <button
          type="button"
          className="window-chrome__control-btn"
          aria-label={windowState.isMaximized ? "Restore window" : "Maximize window"}
          onClick={toggleMaximize}
        >
          <SessionIcon
            name={windowState.isMaximized ? "layers" : "square"}
            size={12}
            className="window-chrome__control-icon window-chrome__control-icon--maximize"
          />
        </button>
        <button
          type="button"
          className="window-chrome__control-btn window-chrome__control-btn--close"
          aria-label="Close window"
          onClick={() => {
            const closePromise = window.electronBridge?.closeWindow?.();
            if (closePromise) {
              void closePromise.catch(() => {});
            }
          }}
        >
          <SessionIcon name="x" size={17} className="window-chrome__control-icon window-chrome__control-icon--close" />
        </button>
      </div>
    </div>
  );
}
