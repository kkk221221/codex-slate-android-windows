import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { AppState } from "../../../logic";
import type { BrowserHostBounds, BrowserHostControlMode, BrowserHostState } from "../../../shared/browserHost";
import { SessionIcon } from "./SessionIcon";

interface SessionRightPanelProps {
  open: boolean;
  browserState: BrowserHostState;
  planSteps: AppState["session"]["turnPlanSteps"];
  onCreateTab: (url?: string | null) => void;
  onActivateTab: (tabId: string) => void;
  onCloseTab: (tabId: string) => void;
  onNavigate: (url: string) => void;
  onGoBack: () => void;
  onGoForward: () => void;
  onReload: () => void;
  onOpenExternal: () => void;
  onSetControlMode: (mode: BrowserHostControlMode) => void;
}

function planStatusTone(status: AppState["session"]["turnPlanSteps"][number]["status"]): "pending" | "busy" | "ok" {
  switch (status) {
    case "completed":
      return "ok";
    case "inProgress":
      return "busy";
    default:
      return "pending";
  }
}

function planStepIcon(status: AppState["session"]["turnPlanSteps"][number]["status"]): Parameters<typeof SessionIcon>[0]["name"] {
  switch (status) {
    case "completed":
      return "check-circle";
    case "inProgress":
      return "loader";
    default:
      return "clock-3";
  }
}

function StepsFooter({ planSteps }: { planSteps: AppState["session"]["turnPlanSteps"] }) {
  const visibleSteps = planSteps.slice(0, 4);

  return (
    <div className="rp-steps">
      <div className="rp-steps__header">
        <span>Steps</span>
        <span className="rp-steps__meta">
          <span className="rp-steps__count">{planSteps.length}</span>
          <SessionIcon name="chevron-down" size={12} />
        </span>
      </div>
      <div className="rp-steps__body">
        {visibleSteps.length === 0 ? <div className="muted">No steps yet.</div> : null}
        {visibleSteps.map((step, index) => (
          <div key={`${index}-${step.step}`} className="rp-step">
            <span className={`rp-step__icon rp-step__icon--${planStatusTone(step.status)}`}>
              <SessionIcon
                name={planStepIcon(step.status)}
                size={12}
                className={step.status === "inProgress" ? "rp-doc-btn__icon-spinner" : undefined}
              />
            </span>
            <span className="rp-step__text">{step.step || `Step ${index + 1}`}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

function toViewportBounds(node: HTMLDivElement | null, open: boolean): { bounds: BrowserHostBounds | null; visible: boolean } {
  if (!open || !node) {
    return { bounds: null, visible: false };
  }
  const rect = node.getBoundingClientRect();
  const width = Math.max(0, Math.round(rect.width));
  const height = Math.max(0, Math.round(rect.height));
  if (width === 0 || height === 0) {
    return { bounds: null, visible: false };
  }
  return {
    bounds: {
      x: Math.round(rect.left),
      y: Math.round(rect.top),
      width,
      height,
    },
    visible: true,
  };
}

export function SessionRightPanel({
  open,
  browserState,
  planSteps,
  onCreateTab,
  onActivateTab,
  onCloseTab,
  onNavigate,
  onGoBack,
  onGoForward,
  onReload,
  onOpenExternal,
  onSetControlMode,
}: SessionRightPanelProps) {
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const addressInputRef = useRef<HTMLInputElement | null>(null);
  const lastViewportKeyRef = useRef<string | null>(null);
  const activeTab = useMemo(
    () => browserState.tabs.find((tab) => tab.id === browserState.activeTabId) ?? browserState.tabs[0] ?? null,
    [browserState.activeTabId, browserState.tabs],
  );
  const [addressDraft, setAddressDraft] = useState(activeTab?.url ?? "");
  const [addressFocused, setAddressFocused] = useState(false);

  useEffect(() => {
    setAddressDraft(activeTab?.url ?? "");
  }, [activeTab?.id]);

  useEffect(() => {
    if (!addressFocused) {
      setAddressDraft(activeTab?.url ?? "");
    }
  }, [activeTab?.url, addressFocused]);

  useLayoutEffect(() => {
    if (!window.electronBridge?.invokeBrowserHost) {
      return;
    }
    const node = viewportRef.current;
    let disposed = false;
    let frameId: number | null = null;

    const publishBounds = () => {
      if (disposed) {
        return;
      }
      const next = toViewportBounds(node, open);
      const key = `${next.visible}:${next.bounds?.x ?? -1}:${next.bounds?.y ?? -1}:${next.bounds?.width ?? -1}:${next.bounds?.height ?? -1}`;
      if (lastViewportKeyRef.current === key) {
        return;
      }
      lastViewportKeyRef.current = key;
      void window.electronBridge.invokeBrowserHost({
        type: "setViewport",
        bounds: next.bounds,
        visible: next.visible,
      }).catch(() => {
        // Ignore bridge errors in browser-only dev mode.
      });
    };

    const schedulePublish = () => {
      if (frameId !== null) {
        cancelAnimationFrame(frameId);
      }
      frameId = requestAnimationFrame(() => {
        frameId = null;
        publishBounds();
      });
    };

    publishBounds();

    if (typeof ResizeObserver !== "undefined" && node) {
      const observer = new ResizeObserver(() => {
        schedulePublish();
      });
      observer.observe(node);
      window.addEventListener("resize", schedulePublish);
        return () => {
          disposed = true;
          if (frameId !== null) {
            cancelAnimationFrame(frameId);
          }
          observer.disconnect();
          window.removeEventListener("resize", schedulePublish);
          lastViewportKeyRef.current = null;
          void window.electronBridge.invokeBrowserHost({
            type: "setViewport",
            bounds: null,
            visible: false,
        }).catch(() => {
          // Ignore teardown failures.
        });
      };
    }

    window.addEventListener("resize", schedulePublish);
      return () => {
        disposed = true;
        if (frameId !== null) {
          cancelAnimationFrame(frameId);
        }
        window.removeEventListener("resize", schedulePublish);
        lastViewportKeyRef.current = null;
        void window.electronBridge.invokeBrowserHost({
          type: "setViewport",
          bounds: null,
          visible: false,
      }).catch(() => {
        // Ignore teardown failures.
      });
    };
  }, [open, activeTab?.id]);

  useEffect(() => {
    if (!open) {
      return;
    }

    const focusAddressBar = () => {
      const node = addressInputRef.current;
      if (!node) {
        return;
      }
      node.focus();
      node.select();
    };

    const isEditableTarget = (target: EventTarget | null) => {
      if (!(target instanceof HTMLElement)) {
        return false;
      }
      return (
        target.isContentEditable ||
        target instanceof HTMLInputElement ||
        target instanceof HTMLTextAreaElement ||
        target instanceof HTMLSelectElement
      );
    };

    const onKeyDown = (event: KeyboardEvent) => {
      const key = event.key.toLowerCase();
      const modifier = event.metaKey || event.ctrlKey;
      const editable = isEditableTarget(event.target);

      if (modifier && key === "l") {
        event.preventDefault();
        focusAddressBar();
        return;
      }
      if (modifier && key === "t") {
        event.preventDefault();
        onCreateTab(null);
        return;
      }
      if (modifier && key === "w") {
        if (!activeTab) {
          return;
        }
        event.preventDefault();
        onCloseTab(activeTab.id);
        return;
      }
      if (key === "f5" || (modifier && key === "r")) {
        event.preventDefault();
        onReload();
        return;
      }
      if (event.altKey && key === "arrowleft") {
        event.preventDefault();
        onGoBack();
        return;
      }
      if (event.altKey && key === "arrowright") {
        event.preventDefault();
        onGoForward();
        return;
      }
      if (editable) {
        return;
      }
      if (key === "escape" && browserState.controlMode === "user") {
        event.preventDefault();
        onSetControlMode("assistant");
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    activeTab,
    browserState.controlMode,
    onCloseTab,
    onCreateTab,
    onGoBack,
    onGoForward,
    onReload,
    onSetControlMode,
    open,
  ]);

  return (
    <aside className={`right-panel right-panel--browser-shell${open ? " is-open" : " is-closed"}`} aria-hidden={!open}>
      <div className="right-panel__surface right-panel__surface--browser-shell">
        <div className="rp-drive-row">
          <div className="rp-drive-pill">
            <SessionIcon name={browserState.controlMode === "assistant" ? "sparkles" : "hand"} size={12} />
            <span>{browserState.controlMode === "assistant" ? "Assistant controlling" : "User controlling"}</span>
          </div>
          <div className="rp-drive-actions">
            <button
              type="button"
              className="rp-stop-btn"
              aria-label="Return control to assistant"
              onClick={() => onSetControlMode("assistant")}
            >
              <SessionIcon name="square" size={11} />
            </button>
            <button
              type="button"
              className="rp-take-btn"
              aria-label={browserState.controlMode === "assistant" ? "Take control" : "Keep user control"}
              onClick={() => onSetControlMode("user")}
            >
              <SessionIcon name="hand" size={12} />
              <span>{browserState.controlMode === "assistant" ? "Take control" : "User control"}</span>
            </button>
          </div>
        </div>

        <div className="rp-tabbar">
          <div className="rp-tabs" aria-label="Browser tabs">
            {browserState.tabs.map((tab) => (
              <div
                key={tab.id}
                className={`rp-tab${tab.id === activeTab?.id ? " rp-tab--active" : ""}`}
              >
                <button type="button" className="rp-tab__main" onClick={() => onActivateTab(tab.id)}>
                  {tab.faviconUrl ? (
                    <img src={tab.faviconUrl} alt="" className="rp-favicon-image" />
                  ) : (
                    <span className={`rp-favicon ${tab.id === activeTab?.id ? "rp-favicon--blue" : "rp-favicon--green"}`} />
                  )}
                  <span className="rp-tab__label">{tab.title || tab.url}</span>
                </button>
                <button type="button" className="rp-tab__close" aria-label={`Close ${tab.title || tab.url}`} onClick={() => onCloseTab(tab.id)}>
                  <SessionIcon name="x" size={12} />
                </button>
              </div>
            ))}
            <div className="rp-tabs__spacer" />
            <button type="button" className="rp-tab-plus" aria-label="New tab" onClick={() => onCreateTab(null)}>
              <SessionIcon name="plus" size={13} />
            </button>
          </div>
          <div className="rp-tab-underline">
            <div className="rp-tab-underline__active-gap" />
            <div className="rp-tab-underline__line" />
          </div>
        </div>

        <div className="rp-navbar">
          <button
            type="button"
            className="icon-btn icon-btn--toolbar"
            aria-label="Back"
            onClick={onGoBack}
            disabled={!activeTab?.canGoBack}
          >
            <SessionIcon name="chevron-left" size={14} />
          </button>
          <button
            type="button"
            className="icon-btn icon-btn--toolbar"
            aria-label="Forward"
            onClick={onGoForward}
            disabled={!activeTab?.canGoForward}
          >
            <SessionIcon name="chevron-right" size={14} />
          </button>
          <button type="button" className="icon-btn icon-btn--toolbar" aria-label="Refresh" onClick={onReload}>
            <SessionIcon name={activeTab?.loading ? "loader" : "rotate-cw"} size={14} className={activeTab?.loading ? "rp-doc-btn__icon-spinner" : undefined} />
          </button>
            <form
              className="rp-addr rp-addr--form"
              onSubmit={(event) => {
                event.preventDefault();
                setAddressFocused(false);
                onNavigate(addressDraft);
              }}
            >
            <SessionIcon name={activeTab?.url.startsWith("https://") ? "lock" : "compass"} size={12} />
              <input
                ref={addressInputRef}
                className="rp-addr__input"
                value={addressDraft}
                onChange={(event) => setAddressDraft(event.target.value)}
                onFocus={() => setAddressFocused(true)}
                onBlur={() => setAddressFocused(false)}
                spellCheck={false}
                aria-label="Address bar"
              />
          </form>
          <button type="button" className="icon-btn icon-btn--toolbar" aria-label="Open in browser" onClick={onOpenExternal}>
            <SessionIcon name="external-link" size={14} />
          </button>
        </div>

        <div className="rp-viewport">
          <div className="rp-viewport__body rp-viewport__body--panel rp-viewport__body--browser">
            <div ref={viewportRef} className="rp-browser-host-slot" />
            {!activeTab ? <div className="rp-browser-placeholder">Open a tab to start browsing.</div> : null}
          </div>
        </div>

        <StepsFooter planSteps={planSteps} />
      </div>
    </aside>
  );
}
