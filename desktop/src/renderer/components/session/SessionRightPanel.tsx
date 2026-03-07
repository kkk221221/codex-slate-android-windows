import type { AppState, SessionPanelTab, ToolEventEntry } from "../../../logic";
import type { TurnPlanStep } from "../../../protocol/v2/TurnPlanStep";
import { SessionIcon } from "./SessionIcon";
import { toolEventLifecycleIcon, toolEventLifecycleLabel, toolEventLifecycleTone, toolEventUpdatedAt } from "./toolEventPresentation";
import { formatToolDisplayTitle } from "./toolTitleDisplay";

interface SessionRightPanelProps {
  open: boolean;
  tab: SessionPanelTab;
  toolEvents: ToolEventEntry[];
  planSteps: AppState["session"]["turnPlanSteps"];
  turnDiff: string;
  onSelectTab: (tab: SessionPanelTab) => void;
}

function PanelTabs({
  tab,
  toolEventCount,
  planCount,
  hasDiff,
  onSelectTab,
}: {
  tab: SessionPanelTab;
  toolEventCount: number;
  planCount: number;
  hasDiff: boolean;
  onSelectTab: (tab: SessionPanelTab) => void;
}) {
  const items: Array<{
    id: SessionPanelTab;
    label: string;
    count: number | null;
  }> = [
    { id: "toolEvents", label: "Tools", count: toolEventCount > 0 ? toolEventCount : null },
    { id: "plan", label: "Plan", count: planCount > 0 ? planCount : null },
    { id: "diff", label: "Diff", count: hasDiff ? null : 0 },
  ];

  return (
    <div className="rp-doc-tabs">
      {items.map((item) => (
        <button
          key={item.id}
          type="button"
          className={`rp-doc-tab${tab === item.id ? " rp-doc-tab--active" : ""}`}
          onClick={() => onSelectTab(item.id)}
        >
          <span>{item.label}</span>
          {item.count !== null ? <span className="rp-doc-tab__count">{item.count}</span> : null}
        </button>
      ))}
    </div>
  );
}

function formatEventTime(timestamp: number): string {
  return new Intl.DateTimeFormat("en-US", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(timestamp);
}

function eventTone(event: ToolEventEntry): "busy" | "ok" | "warn" | "err" | "neutral" {
  if (event.kind === "itemStarted" || event.kind === "itemCompleted") {
    return toolEventLifecycleTone(event);
  }
  if (event.kind === "mcpProgress") {
    return "busy";
  }
  return "neutral";
}

function eventBadgeLabel(event: ToolEventEntry): string {
  switch (event.kind) {
    case "itemStarted":
    case "itemCompleted":
      return toolEventLifecycleLabel(event);
    case "commandOutput":
      return "Output";
    case "fileOutput":
      return "File";
    case "terminalInput":
      return "Input";
    case "mcpProgress":
      return "Progress";
    case "planDelta":
      return "Plan";
    default:
      return event.kind;
  }
}

function eventIcon(event: ToolEventEntry): Parameters<typeof SessionIcon>[0]["name"] {
  switch (event.kind) {
    case "commandOutput":
    case "terminalInput":
      return "terminal";
    case "fileOutput":
      return "file-text";
    case "mcpProgress":
      return "plug";
    case "planDelta":
      return "notebook-pen";
    default:
      return event.title.startsWith("web search:") ? "search" : "wrench";
  }
}

function ToolEventsPanel({ toolEvents }: { toolEvents: ToolEventEntry[] }) {
  const recentEvents = toolEvents.slice(-25).reverse();

  return (
    <div className="right-panel__surface right-panel__surface--browser">
      <div className="rp-doc-header">
        <div className="rp-doc-title">
          <div className="rp-doc-title__main">Tool events</div>
          <div className="rp-doc-title__sub">{toolEvents.length} events</div>
        </div>
      </div>
      <div className="rp-doc-editor">
        <div className="rp-doc-editor__pad">
          {toolEvents.length === 0 ? <div className="muted">No tool events yet.</div> : null}
          {recentEvents.map((event) => {
            const titleDisplay = formatToolDisplayTitle(event.title);
            const lifecycleIcon = toolEventLifecycleIcon(event);
            const badgeLabel = eventBadgeLabel(event);
            return (
              <div key={event.id} className="rp-event-row">
                <div className="rp-event-row__header">
                  <div className="rp-event-row__title-group">
                    <SessionIcon name={eventIcon(event)} size={14} className="rp-event-row__icon" />
                    <span className={`rp-event-row__title${titleDisplay.mono ? " is-mono" : ""}`}>{titleDisplay.text}</span>
                  </div>
                  <div className="rp-event-row__meta">
                    {lifecycleIcon ? (
                      <span
                        className={`rp-status-icon rp-status-icon--${eventTone(event)}`}
                        aria-label={badgeLabel}
                        title={badgeLabel}
                      >
                        <SessionIcon name={lifecycleIcon} size={13} />
                      </span>
                    ) : (
                      <span className={`rp-badge rp-badge--${eventTone(event)}`}>{badgeLabel}</span>
                    )}
                    <span className="rp-event-row__time">{formatEventTime(toolEventUpdatedAt(event))}</span>
                  </div>
                </div>
                {event.detail.trim() ? (
                  <div className={`rp-event-row__detail${event.kind === "commandOutput" || event.kind === "fileOutput" ? " is-mono" : ""}`}>
                    {event.detail}
                  </div>
                ) : null}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

function planStatusTone(status: TurnPlanStep["status"]): "pending" | "busy" | "ok" {
  switch (status) {
    case "completed":
      return "ok";
    case "inProgress":
      return "busy";
    default:
      return "pending";
  }
}

function planStatusLabel(status: TurnPlanStep["status"]): string {
  switch (status) {
    case "completed":
      return "Done";
    case "inProgress":
      return "In progress";
    default:
      return "Pending";
  }
}

function PlanPanel({ planSteps }: { planSteps: AppState["session"]["turnPlanSteps"] }) {
  const completedCount = planSteps.filter((step) => step.status === "completed").length;

  return (
    <div className="right-panel__surface right-panel__surface--doc">
      <div className="rp-doc-header">
        <div className="rp-doc-title">
          <div className="rp-doc-title__main">Execution plan</div>
          <div className="rp-doc-title__sub">
            {planSteps.length > 0 ? `${completedCount}/${planSteps.length} complete` : "No plan received yet"}
          </div>
        </div>
      </div>
      <div className="rp-doc-editor">
        <div className="rp-doc-editor__pad">
          {planSteps.length === 0 ? <div className="muted">No plan received yet.</div> : null}
          {planSteps.map((step, index) => (
            <div key={`${index}-${step.step}`} className={`rp-plan-row rp-plan-row--${step.status}`}>
              <span className={`rp-plan-row__icon rp-plan-row__icon--${planStatusTone(step.status)}`} aria-hidden="true" />
              <div className="rp-plan-row__body">
                <div className="rp-plan-row__title">{step.step || `Step ${index + 1}`}</div>
                <div className="rp-plan-row__status">{planStatusLabel(step.status)}</div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

function DiffPanel({ turnDiff }: { turnDiff: string }) {
  const lines = turnDiff.split("\n");
  const added = lines.filter((line) => line.startsWith("+") && !line.startsWith("+++")).length;
  const removed = lines.filter((line) => line.startsWith("-") && !line.startsWith("---")).length;

  return (
    <div className="right-panel__surface right-panel__surface--doc">
      <div className="rp-doc-header">
        <div className="rp-doc-title">
          <div className="rp-doc-title__main">Diff</div>
          <div className="rp-doc-title__sub">{turnDiff.trim() ? "Latest turn diff" : "No diff yet"}</div>
        </div>
        {turnDiff.trim() ? (
          <div className="rp-doc-actions">
            <span className="rp-diff-stat rp-diff-stat--add">+{added}</span>
            <span className="rp-diff-stat rp-diff-stat--remove">-{removed}</span>
          </div>
        ) : null}
      </div>
      <div className="rp-doc-editor">
        <div className="rp-doc-editor__pad">
          {turnDiff.trim() ? (
            <div className="rp-diff">
              {lines.map((line, index) => {
                const className =
                  line.startsWith("+") && !line.startsWith("+++")
                    ? "rp-diff__line rp-diff__line--add"
                    : line.startsWith("-") && !line.startsWith("---")
                      ? "rp-diff__line rp-diff__line--remove"
                      : line.startsWith("@@")
                        ? "rp-diff__line rp-diff__line--meta"
                        : "rp-diff__line";
                return (
                  <div key={`diff-${index}`} className={className}>
                    {line || " "}
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="muted">No diff received yet.</div>
          )}
        </div>
      </div>
    </div>
  );
}

export function SessionRightPanel({
  open,
  tab,
  toolEvents,
  planSteps,
  turnDiff,
  onSelectTab,
}: SessionRightPanelProps) {
  if (!open) {
    return null;
  }

  return (
    <aside className="right-panel">
      <PanelTabs
        tab={tab}
        toolEventCount={toolEvents.length}
        planCount={planSteps.length}
        hasDiff={turnDiff.trim().length > 0}
        onSelectTab={onSelectTab}
      />
      {tab === "toolEvents" ? <ToolEventsPanel toolEvents={toolEvents} /> : null}
      {tab === "plan" ? <PlanPanel planSteps={planSteps} /> : null}
      {tab === "diff" ? <DiffPanel turnDiff={turnDiff} /> : null}
    </aside>
  );
}
