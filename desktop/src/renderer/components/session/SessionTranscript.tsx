import { useMemo, useState, type ReactNode } from "react";
import type { AgentRegistryEntry, PlanProposalEntry, ToolEventEntry, TranscriptEntry } from "../../../logic";
import type { ThreadItem } from "../../../protocol/v2/ThreadItem";
import {
  EMBEDDED_BROWSER_TOOL_NAME,
  formatEmbeddedBrowserAction,
  readEmbeddedBrowserAction,
} from "../../../shared/embeddedBrowserTool";
import { MarkdownRenderer } from "../shared/MarkdownRenderer";
import { SessionIcon } from "./SessionIcon";
import { toolEventLifecycleIcon, toolEventLifecycleLabel, toolEventLifecycleTone, toolEventUpdatedAt } from "./toolEventPresentation";
import { describeCommandInvocation, formatToolDisplayTitle } from "./toolTitleDisplay";

interface SessionTranscriptProps {
  transcript: TranscriptEntry[];
  liveAssistantMarkdown: string;
  error: string | null;
  gitError: string | null;
  activeTurnId?: string | null;
  running?: boolean;
  toolEvents?: ToolEventEntry[];
  toolItems?: ThreadItem[];
  agentsRegistry?: Record<string, AgentRegistryEntry>;
  suppressEmptyState?: boolean;
  onUsePromptSuggestion?: (prompt: string) => void;
  workspaceLabel?: string | null;
  workspacePath?: string | null;
  turnPlanExplanation?: string | null;
  turnPlanDelta?: string;
  planProposalsByTurnId?: Record<string, PlanProposalEntry>;
  onApprovePlanExecution?: () => void;
  children?: ReactNode;
}

type TranscriptBlock = {
  id: string;
  entries: TranscriptEntry[];
};

function formatAgentUpdatedAt(timestamp: number): string {
  return new Intl.DateTimeFormat("en-US", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(timestamp);
}

function formatToolEventUpdatedAt(timestamp: number): string {
  return new Intl.DateTimeFormat("en-US", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(timestamp);
}

function buildTranscriptBlocks(
  transcript: TranscriptEntry[],
  liveAssistantMarkdown: string,
  activeTurnId: string | null,
): TranscriptBlock[] {
  const blocks: TranscriptBlock[] = [];
  let currentEntries: TranscriptEntry[] = [];

  const pushCurrentBlock = () => {
    if (currentEntries.length === 0) {
      return;
    }
    blocks.push({
      id: currentEntries.map((entry) => entry.id).join(":"),
      entries: currentEntries,
    });
    currentEntries = [];
  };

  const appendEntry = (entry: TranscriptEntry) => {
    if (entry.role === "user") {
      pushCurrentBlock();
      currentEntries = [entry];
      return;
    }

    if (currentEntries.length === 0) {
      blocks.push({ id: entry.id, entries: [entry] });
      return;
    }

    currentEntries = [...currentEntries, entry];
  };

  for (const entry of transcript) {
    appendEntry(entry);
  }

  const liveMarkdown = liveAssistantMarkdown.trim();
  if (liveMarkdown) {
    const liveTimestamp = Math.max(Date.now(), (transcript[transcript.length - 1]?.timestamp ?? 0) + 1);
    appendEntry({
      id: "live-assistant",
      timestamp: liveTimestamp,
      role: "assistant",
      markdown: liveMarkdown,
      turnId: activeTurnId,
    });
  }

  pushCurrentBlock();
  return blocks;
}

const WELCOME_SUGGESTIONS = [
  {
    id: "audit",
    icon: "search" as const,
    className: "suggestion-card__icon",
    label: "Audit this workspace for bugs",
    detail: "Trace risky flows, highlight concrete issues, and suggest fixes.",
    prompt: "Audit this workspace for bugs and call out the most important issues.",
  },
  {
    id: "architecture",
    icon: "file-text" as const,
    className: "suggestion-card__icon suggestion-card__icon--blue",
    label: "Explain the architecture",
    detail: "Summarize the important modules, runtime flows, and integration points.",
    prompt: "Explain the architecture of this workspace.",
  },
  {
    id: "refactor",
    icon: "notebook-pen" as const,
    className: "suggestion-card__icon",
    label: "Plan the next refactor",
    detail: "Break down the next cleanup or feature pass into safe execution steps.",
    prompt: "Plan the next refactor for this workspace.",
  },
] as const;

function toolTraceId(event: ToolEventEntry): string {
  return event.traceId ?? `${event.threadId}:${event.turnId}:${event.itemId}`;
}

function toolTracePhase(event: ToolEventEntry): NonNullable<ToolEventEntry["tracePhase"]> {
  if (event.tracePhase) {
    return event.tracePhase;
  }
  if (event.kind === "itemStarted") {
    return "itemStarted";
  }
  if (event.kind === "itemCompleted") {
    return "itemCompleted";
  }
  return "delta";
}

function toolEventUsesMono(event: ToolEventEntry): boolean {
  return event.kind === "commandOutput" || event.kind === "fileOutput" || event.kind === "terminalInput";
}

function toolUpdateLabel(event: ToolEventEntry): string {
  switch (event.kind) {
    case "commandOutput":
      return "Output";
    case "fileOutput":
      return "File output";
    case "terminalInput":
      return "Input";
    case "mcpProgress":
      return "Progress";
    case "planDelta":
      return "Plan delta";
    default:
      return "Update";
  }
}

type ToolTraceGroup = {
  id: string;
  itemId: string | null;
  title: string;
  primaryEvent: ToolEventEntry | null;
  deltaEvents: ToolEventEntry[];
  timestamp: number;
  updatedAt: number;
  icon: Parameters<typeof SessionIcon>[0]["name"];
};

function isCountableToolTrace(trace: ToolTraceGroup): boolean {
  const anchor = trace.primaryEvent ?? trace.deltaEvents[trace.deltaEvents.length - 1] ?? null;
  if (!anchor) {
    return false;
  }

  if (anchor.title === "plan item") {
    return false;
  }

  if (
    anchor.title.startsWith("command:") ||
    anchor.title.startsWith("file change") ||
    anchor.title.startsWith("mcp:") ||
    anchor.title.startsWith("tool:") ||
    anchor.title.startsWith("web search:") ||
    anchor.title.startsWith("collab:")
  ) {
    return true;
  }

  return trace.deltaEvents.some((event) =>
    event.kind === "commandOutput" ||
    event.kind === "fileOutput" ||
    event.kind === "terminalInput" ||
    event.kind === "mcpProgress",
  );
}

function groupToolEventsByTrace(events: ToolEventEntry[]): ToolTraceGroup[] {
  const traces = new Map<string, ToolEventEntry[]>();
  for (const event of events) {
    const id = toolTraceId(event);
    const current = traces.get(id) ?? [];
    current.push(event);
    traces.set(id, current);
  }

  return Array.from(traces.entries())
    .map(([id, traceEvents]) => {
      const sorted = [...traceEvents].sort((left, right) => left.timestamp - right.timestamp);
      const primaryEvent =
        [...sorted].reverse().find((event) => toolTracePhase(event) !== "delta") ?? null;
      const deltaEvents = sorted.filter((event) => toolTracePhase(event) === "delta");
      const fallbackEvent = sorted[sorted.length - 1] ?? null;
      const anchorEvent = primaryEvent ?? fallbackEvent;

      return {
        id,
        itemId: anchorEvent?.itemId ?? null,
        title: anchorEvent?.title || "Tool activity",
        primaryEvent,
        deltaEvents,
        timestamp: anchorEvent?.timestamp ?? 0,
        updatedAt: anchorEvent ? toolEventUpdatedAt(anchorEvent) : 0,
        icon: anchorEvent ? toolEventIcon(anchorEvent) : "wrench",
      };
    })
    .sort((left, right) => right.timestamp - left.timestamp);
}

function compactToolTraceLine(trace: ToolTraceGroup): { text: string; mono: boolean } {
  return formatToolDisplayTitle(trace.title);
}

function shouldKeepTraceInline(trace: ToolTraceGroup): boolean {
  return trace.title.startsWith("file change");
}

type TranscriptSegment = {
  id: string;
  entry: TranscriptEntry;
  traces: ToolTraceGroup[];
};

function buildTranscriptSegments(entries: TranscriptEntry[], traces: ToolTraceGroup[]): TranscriptSegment[] {
  const segments = entries
    .filter((entry) => entry.role !== "user")
    .map<TranscriptSegment>((entry) => ({
      id: entry.id,
      entry,
      traces: [],
    }));

  if (segments.length === 0) {
    return [];
  }

  let segmentIndex = 0;
  for (const trace of traces) {
    while (
      segmentIndex < segments.length - 1 &&
      trace.timestamp >= segments[segmentIndex + 1]!.entry.timestamp
    ) {
      segmentIndex += 1;
    }
    segments[segmentIndex]!.traces.push(trace);
  }

  return segments;
}

type ToolDetailSection = {
  label: string;
  value?: string;
  images?: string[];
  mono?: boolean;
};

function formatDuration(durationMs: number | null): string {
  if (durationMs == null) {
    return "";
  }
  if (durationMs < 1000) {
    return `${durationMs} ms`;
  }
  const seconds = durationMs / 1000;
  return `${seconds >= 10 ? seconds.toFixed(0) : seconds.toFixed(1)} s`;
}

function formatJsonDetail(value: unknown): string {
  try {
    return JSON.stringify(value, null, 2);
  } catch (_error) {
    return String(value);
  }
}

function pushDetailSection(
  sections: ToolDetailSection[],
  label: string,
  value: string | null | undefined,
  mono = false,
) {
  const text = value?.trim() ?? "";
  if (!text) {
    return;
  }
  sections.push({ label, value: text, mono });
}

function pushImageDetailSection(sections: ToolDetailSection[], label: string, images: string[]) {
  const filtered = images.filter((image) => image.trim().length > 0);
  if (filtered.length === 0) {
    return;
  }
  sections.push({ label, images: filtered });
}

function formatPatchChangeLabel(
  change: Extract<ThreadItem, { type: "fileChange" }>["changes"][number],
): string {
  switch (change.kind.type) {
    case "add":
      return "Added file";
    case "delete":
      return "Deleted file";
    case "update":
      return change.kind.move_path ? "Moved file" : "Updated file";
    default:
      return "Changed file";
  }
}

function formatPatchChangeValue(
  change: Extract<ThreadItem, { type: "fileChange" }>["changes"][number],
): string {
  if (change.kind.type === "update" && change.kind.move_path) {
    return `${change.kind.move_path} -> ${change.path}${change.diff.trim() ? `\n\n${change.diff}` : ""}`;
  }
  return change.diff.trim() ? `${change.path}\n\n${change.diff}` : change.path;
}

function formatWebSearchAction(action: Extract<ThreadItem, { type: "webSearch" }>["action"]): string {
  if (!action) {
    return "";
  }
  switch (action.type) {
    case "search":
      return action.queries?.length ? action.queries.join("\n") : action.query ?? "";
    case "openPage":
      return action.url ?? "";
    case "findInPage":
      return [action.url ?? "", action.pattern ?? ""].filter(Boolean).join("\n");
    default:
      return "Other";
  }
}

function formatDynamicToolTextContent(
  contentItems: Extract<ThreadItem, { type: "dynamicToolCall" }>["contentItems"],
): string {
  if (!contentItems || contentItems.length === 0) {
    return "";
  }
  return contentItems
    .filter((item): item is Extract<NonNullable<typeof contentItems>[number], { type: "inputText" }> => item.type === "inputText")
    .map((item) => item.text)
    .filter((value) => value.trim().length > 0)
    .join("\n\n");
}

function collectDynamicToolImages(
  contentItems: Extract<ThreadItem, { type: "dynamicToolCall" }>["contentItems"],
): string[] {
  if (!contentItems || contentItems.length === 0) {
    return [];
  }
  return contentItems
    .filter((item): item is Extract<NonNullable<typeof contentItems>[number], { type: "inputImage" }> => item.type === "inputImage")
    .map((item) => item.imageUrl)
    .filter((value) => value.trim().length > 0);
}

function formatCollabAgents(
  agentsStates: Extract<ThreadItem, { type: "collabAgentToolCall" }>["agentsStates"],
): string {
  return Object.entries(agentsStates)
    .filter(([, state]) => Boolean(state))
    .map(([threadId, state]) => `${threadId}: ${state?.status ?? "unknown"}${state?.message ? ` (${state.message})` : ""}`)
    .join("\n");
}

function buildDeltaDetailSections(
  deltaEvents: ToolEventEntry[],
  options?: {
    hideCommandOutput?: boolean;
    hideFileOutput?: boolean;
    hideProgress?: boolean;
  },
): ToolDetailSection[] {
  return deltaEvents.flatMap((event) => {
    if (options?.hideCommandOutput && event.kind === "commandOutput") {
      return [];
    }
    if (options?.hideFileOutput && event.kind === "fileOutput") {
      return [];
    }
    if (options?.hideProgress && event.kind === "mcpProgress") {
      return [];
    }
    const detail = event.detail.trim();
    if (!detail) {
      return [];
    }
    return [
      {
        label: toolUpdateLabel(event),
        value: detail,
        mono: toolEventUsesMono(event),
      },
    ];
  });
}

function buildStructuredToolDetailSections(trace: ToolTraceGroup, item: ThreadItem | null): ToolDetailSection[] {
  if (!item) {
    const fallbackSections: ToolDetailSection[] = [];
    if (trace.title.startsWith("command:")) {
      const commandDisplay = describeCommandInvocation(trace.title.replace(/^command:\s*/, ""));
      pushDetailSection(fallbackSections, "Command", commandDisplay.displayCommand, true);
      pushDetailSection(fallbackSections, "Shell", commandDisplay.shell ?? "");
      if (commandDisplay.wrapped) {
        pushDetailSection(fallbackSections, "Raw invocation", commandDisplay.rawCommand, true);
      }
    }
    pushDetailSection(
      fallbackSections,
      "Details",
      trace.primaryEvent?.detail ?? "",
      trace.title.startsWith("command:"),
    );
    return [...fallbackSections, ...buildDeltaDetailSections(trace.deltaEvents)];
  }

  const sections: ToolDetailSection[] = [];
  switch (item.type) {
    case "commandExecution": {
      const commandDisplay = describeCommandInvocation(item.command);
      pushDetailSection(sections, "Command", commandDisplay.displayCommand, true);
      pushDetailSection(sections, "Shell", commandDisplay.shell ?? "");
      if (commandDisplay.wrapped) {
        pushDetailSection(sections, "Raw invocation", commandDisplay.rawCommand, true);
      }
      pushDetailSection(sections, "Directory", item.cwd, true);
      if (item.exitCode != null) {
        pushDetailSection(sections, "Exit code", String(item.exitCode));
      }
      pushDetailSection(sections, "Duration", formatDuration(item.durationMs));
      pushDetailSection(sections, "Output", item.aggregatedOutput ?? "", true);
      return [
        ...sections,
        ...buildDeltaDetailSections(trace.deltaEvents, {
          hideCommandOutput: item.status !== "inProgress" && Boolean(item.aggregatedOutput?.trim()),
        }),
      ];
    }
    case "fileChange":
      for (const change of item.changes) {
        pushDetailSection(sections, formatPatchChangeLabel(change), formatPatchChangeValue(change), true);
      }
      return [
        ...sections,
        ...buildDeltaDetailSections(trace.deltaEvents, {
          hideFileOutput: item.status !== "inProgress" && item.changes.length > 0,
        }),
      ];
    case "mcpToolCall":
      pushDetailSection(sections, "Server", item.server);
      pushDetailSection(sections, "Tool", item.tool);
      pushDetailSection(sections, "Arguments", formatJsonDetail(item.arguments), true);
      if (item.error) {
        pushDetailSection(sections, "Error", formatJsonDetail(item.error), true);
      } else if (item.result) {
        pushDetailSection(sections, "Result", formatJsonDetail(item.result), true);
      }
      pushDetailSection(sections, "Duration", formatDuration(item.durationMs));
      return [
        ...sections,
        ...buildDeltaDetailSections(trace.deltaEvents, {
          hideProgress: item.status !== "inProgress" && (Boolean(item.result) || Boolean(item.error)),
        }),
      ];
    case "dynamicToolCall":
      pushDetailSection(sections, "Tool", item.tool);
      if (item.tool === EMBEDDED_BROWSER_TOOL_NAME) {
        const args = item.arguments && typeof item.arguments === "object" && !Array.isArray(item.arguments)
          ? (item.arguments as Record<string, unknown>)
          : null;
        const action = readEmbeddedBrowserAction(args?.action ?? null);
        if (action) {
          pushDetailSection(sections, "Action", formatEmbeddedBrowserAction(action));
        }
      }
      pushDetailSection(sections, "Arguments", formatJsonDetail(item.arguments), true);
      pushDetailSection(sections, "Output", formatDynamicToolTextContent(item.contentItems));
      pushImageDetailSection(sections, "Images", collectDynamicToolImages(item.contentItems));
      if (item.success != null) {
        pushDetailSection(sections, "Success", item.success ? "true" : "false");
      }
      pushDetailSection(sections, "Duration", formatDuration(item.durationMs));
      return sections;
    case "webSearch":
      pushDetailSection(sections, "Query", item.query);
      pushDetailSection(sections, "Action", formatWebSearchAction(item.action));
      return sections;
    case "collabAgentToolCall":
      pushDetailSection(sections, "Tool", item.tool);
      pushDetailSection(sections, "Sender", item.senderThreadId, true);
      pushDetailSection(sections, "Receivers", item.receiverThreadIds.join(", "), true);
      pushDetailSection(sections, "Prompt", item.prompt ?? "");
      pushDetailSection(sections, "Agents", formatCollabAgents(item.agentsStates));
      return sections;
    default:
      return [...sections, ...buildDeltaDetailSections(trace.deltaEvents)];
  }
}

function InlineThinkingRow() {
  return (
    <div className="turn-activity__row turn-activity__row--thinking">
      <SessionIcon name="brain" size={14} className="turn-activity__icon turn-activity__icon--thinking" />
      <div className="turn-activity__main">
        <div className="turn-activity__headline">Thinking...</div>
      </div>
      <div className="turn-activity__meta" />
    </div>
  );
}

function toolEventIcon(event: ToolEventEntry): Parameters<typeof SessionIcon>[0]["name"] {
  if (event.title.startsWith("command:")) {
    return "terminal";
  }
  if (event.title.startsWith("web search:")) {
    return "search";
  }
  if (event.title.startsWith("mcp:")) {
    return "plug";
  }
  if (event.title.startsWith("collab:")) {
    return "network";
  }
  if (event.title.startsWith("file change")) {
    return "file-text";
  }
  return "wrench";
}

function ToolTraceSummaryLine({
  trace,
}: {
  trace: ToolTraceGroup;
}) {
  const line = compactToolTraceLine(trace);
  const statusTone = toolEventLifecycleTone(trace.primaryEvent);
  const statusLabel = toolEventLifecycleLabel(trace.primaryEvent);
  const statusIcon = toolEventLifecycleIcon(trace.primaryEvent);

  return (
    <div className="turn-activity">
      <div className="turn-activity__entry">
        <div className="turn-activity__row">
          <SessionIcon name={trace.icon} size={14} className="turn-activity__icon" />
          <div className="turn-activity__main">
            <div className={`turn-activity__text${line.mono ? " turn-activity__text--mono" : ""}`}>{line.text}</div>
          </div>
          <div className="turn-activity__meta">
            {statusIcon ? (
              <span
                className={`turn-activity__status-icon turn-activity__status-icon--${statusTone}`}
                aria-label={statusLabel}
                title={statusLabel}
              >
                <SessionIcon name={statusIcon} size={13} />
              </span>
            ) : (
              <span className={`turn-activity__status turn-activity__status--${statusTone}`}>{statusLabel}</span>
            )}
            <span className="turn-activity__time">{formatToolEventUpdatedAt(trace.updatedAt)}</span>
          </div>
        </div>
      </div>
    </div>
  );
}

function ToolTraceRow({
  trace,
  toolItem,
  expanded,
  onToggle,
}: {
  trace: ToolTraceGroup;
  toolItem: ThreadItem | null;
  expanded: boolean;
  onToggle: () => void;
}) {
  const line = compactToolTraceLine(trace);
  const detailSections = buildStructuredToolDetailSections(trace, toolItem);
  const expandable = detailSections.length > 0;
  const statusTone = toolEventLifecycleTone(trace.primaryEvent);
  const statusLabel = toolEventLifecycleLabel(trace.primaryEvent);
  const statusIcon = toolEventLifecycleIcon(trace.primaryEvent);
  const rowContent = (
    <>
      <SessionIcon name={trace.icon} size={14} className="turn-activity__icon" />
      <div className="turn-activity__main">
        <div className={`turn-activity__text${line.mono ? " turn-activity__text--mono" : ""}`}>{line.text}</div>
      </div>
      <div className="turn-activity__meta">
        {statusIcon ? (
          <span
            className={`turn-activity__status-icon turn-activity__status-icon--${statusTone}`}
            aria-label={statusLabel}
            title={statusLabel}
          >
            <SessionIcon name={statusIcon} size={13} />
          </span>
        ) : (
          <span className={`turn-activity__status turn-activity__status--${statusTone}`}>{statusLabel}</span>
        )}
        <span className="turn-activity__time">{formatToolEventUpdatedAt(trace.updatedAt)}</span>
        {expandable ? (
          <SessionIcon
            name="chevron-right"
            size={14}
            className={`turn-activity__toggle${expanded ? " is-expanded" : ""}`}
          />
        ) : null}
      </div>
    </>
  );

  return (
    <div className="turn-activity">
      <div className={`turn-activity__entry${expanded ? " is-expanded" : ""}`}>
        {expandable ? (
          <button
            type="button"
            className="turn-activity__row turn-activity__row--button"
            aria-expanded={expanded ? "true" : "false"}
            onClick={onToggle}
          >
            {rowContent}
          </button>
        ) : (
          <div className="turn-activity__row">{rowContent}</div>
        )}
        {expandable && expanded ? (
          <div className="turn-activity__details">
            <div className="turn-activity__details-list">
              {detailSections.map((section, index) => (
                <div key={`${trace.id}-detail-${index}`} className="turn-activity__details-item">
                  <div className="tool-trace__update-label">{section.label}</div>
                  {section.images?.length ? (
                    <div className="tool-trace__image-list">
                      {section.images.map((imageUrl, imageIndex) => (
                        <img
                          key={`${trace.id}-detail-${index}-image-${imageIndex}`}
                          src={imageUrl}
                          alt={`${section.label} ${imageIndex + 1}`}
                          className="tool-trace__image"
                        />
                      ))}
                    </div>
                  ) : (
                    <div className={`tool-trace__update-detail${section.mono ? " is-mono" : ""}`}>{section.value}</div>
                  )}
                </div>
              ))}
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
}

function AssistantSegment({
  segment,
  toolItemsById,
  running,
  latestVisibleTrace,
  expanded,
  expandedTraceId,
  onToggleSegment,
  onToggleTrace,
  linkBasePath,
  planProposalMarkdown,
  planProposalExplanation,
  onApprovePlanExecution,
}: {
  segment: TranscriptSegment;
  toolItemsById: Map<string, ThreadItem>;
  running: boolean;
  latestVisibleTrace: ToolTraceGroup | null;
  expanded: boolean;
  expandedTraceId: string | null;
  onToggleSegment: () => void;
  onToggleTrace: (traceId: string) => void;
  linkBasePath: string | null;
  planProposalMarkdown: string;
  planProposalExplanation: string | null;
  onApprovePlanExecution?: () => void;
}) {
  const inlineTraces = segment.traces.filter((trace) => shouldKeepTraceInline(trace));
  const collapsibleTraces = segment.traces.filter((trace) => !shouldKeepTraceInline(trace));
  const hasCollapsibleTools = collapsibleTraces.length > 0;
  const latestTrace =
    running && !expanded && latestVisibleTrace && !shouldKeepTraceInline(latestVisibleTrace)
      ? latestVisibleTrace
      : null;

  return (
    <div className="transcript-segment">
      <div className={`transcript-msg transcript-msg--${segment.entry.role}`}>
        <MarkdownRenderer
          markdown={segment.entry.markdown}
          className="transcript-msg__content"
          linkBasePath={linkBasePath}
        />
      </div>
      {hasCollapsibleTools ? (
        <div className="transcript-segment__footer">
          <button
            type="button"
            className={`transcript-segment__toggle${expanded ? " is-expanded" : ""}`}
            aria-expanded={expanded ? "true" : "false"}
            aria-label={expanded ? "Hide tool activity for this response" : "Show tool activity for this response"}
            onClick={onToggleSegment}
          >
            <SessionIcon name="chevron-right" size={14} className="transcript-segment__toggle-icon" />
          </button>
        </div>
      ) : null}
      {inlineTraces.length > 0 ? (
        <div className="transcript-segment__tools transcript-segment__tools--inline">
          {inlineTraces.map((trace) => (
            <ToolTraceRow
              key={trace.id}
              trace={trace}
              toolItem={trace.itemId ? (toolItemsById.get(trace.itemId) ?? null) : null}
              expanded={expandedTraceId === trace.id}
              onToggle={() => onToggleTrace(trace.id)}
            />
          ))}
        </div>
      ) : null}
      {latestTrace ? <ToolTraceSummaryLine trace={latestTrace} /> : null}
      {expanded && hasCollapsibleTools ? (
        <div className="transcript-segment__tools">
          {collapsibleTraces.map((trace) => (
            <ToolTraceRow
              key={trace.id}
              trace={trace}
              toolItem={trace.itemId ? (toolItemsById.get(trace.itemId) ?? null) : null}
              expanded={expandedTraceId === trace.id}
              onToggle={() => onToggleTrace(trace.id)}
            />
          ))}
        </div>
      ) : null}
      {planProposalMarkdown ? (
        <PlanProposalCard
          markdown={planProposalMarkdown}
          explanation={planProposalExplanation}
          linkBasePath={linkBasePath}
          onApprovePlanExecution={onApprovePlanExecution}
        />
      ) : null}
    </div>
  );
}

function PlanProposalCard({
  markdown,
  explanation,
  linkBasePath,
  onApprovePlanExecution,
}: {
  markdown: string;
  explanation: string | null;
  linkBasePath: string | null;
  onApprovePlanExecution?: () => void;
}) {
  return (
    <section className="plan-proposal-card" aria-label="Proposed plan">
      <div className="plan-proposal-card__eyebrow">Proposed plan</div>
      {explanation ? <p className="plan-proposal-card__explanation">{explanation}</p> : null}
      <MarkdownRenderer markdown={markdown} className="plan-proposal-card__body" linkBasePath={linkBasePath} />
      {onApprovePlanExecution ? (
        <div className="plan-proposal-card__actions">
          <button
            type="button"
            className="secondary-btn secondary-btn--primary"
            onClick={onApprovePlanExecution}
          >
            Approve and execute
          </button>
        </div>
      ) : null}
    </section>
  );
}

function TranscriptTurnBlock({
  block,
  toolEvents,
  toolItems,
  running,
  agentsRegistry,
  linkBasePath,
  planProposal,
  onApprovePlanExecution,
}: {
  block: TranscriptBlock;
  toolEvents: ToolEventEntry[];
  toolItems: ThreadItem[];
  running: boolean;
  agentsRegistry: Record<string, AgentRegistryEntry>;
  linkBasePath: string | null;
  planProposal: PlanProposalEntry | null;
  onApprovePlanExecution?: () => void;
}) {
  const [expandedTraceId, setExpandedTraceId] = useState<string | null>(null);
  const [expandedSegmentIds, setExpandedSegmentIds] = useState<Record<string, boolean>>({});
  const toolItemsById = useMemo(() => new Map(toolItems.map((item) => [item.id, item])), [toolItems]);
  const traces = useMemo(
    () =>
      groupToolEventsByTrace(toolEvents)
        .filter((trace) => isCountableToolTrace(trace))
        .sort((left, right) => left.timestamp - right.timestamp),
    [toolEvents],
  );
  const userEntries = useMemo(
    () => block.entries.filter((entry) => entry.role === "user"),
    [block.entries],
  );
  const segments = useMemo(() => buildTranscriptSegments(block.entries, traces), [block.entries, traces]);
  const lastAssistantSegmentIndex = useMemo(() => {
    for (let index = segments.length - 1; index >= 0; index -= 1) {
      if (segments[index]?.entry.role === "assistant") {
        return index;
      }
    }
    return -1;
  }, [segments]);
  const hasVisibleAssistantText = block.entries.some(
    (entry) => entry.role === "assistant" && entry.markdown.trim().length > 0,
  );
  const latestTurnTrace = running ? (traces[traces.length - 1] ?? null) : null;
  const latestLiveTrace = running && segments.length === 0 && traces.length > 0 ? (traces[traces.length - 1] ?? null) : null;
  const shouldShowThinking = running && !hasVisibleAssistantText && traces.length === 0;

  return (
    <div className="transcript-turn">
      {userEntries.map((entry) => (
        <div key={entry.id} className={`transcript-msg transcript-msg--${entry.role}`}>
          <MarkdownRenderer markdown={entry.markdown} className="transcript-msg__content" linkBasePath={linkBasePath} />
        </div>
      ))}
      {segments.map((segment, index) => (
        <AssistantSegment
          key={segment.id}
          segment={segment}
          toolItemsById={toolItemsById}
          running={running && index === segments.length - 1}
          latestVisibleTrace={running && index === segments.length - 1 ? latestTurnTrace : null}
          expanded={Boolean(expandedSegmentIds[segment.id])}
          expandedTraceId={expandedTraceId}
          onToggleSegment={() =>
            setExpandedSegmentIds((current) => ({
              ...current,
              [segment.id]: !current[segment.id],
            }))
          }
          onToggleTrace={(traceId) => setExpandedTraceId((value) => (value === traceId ? null : traceId))}
          linkBasePath={linkBasePath}
          planProposalMarkdown={index === lastAssistantSegmentIndex ? (planProposal?.markdown ?? "") : ""}
          planProposalExplanation={index === lastAssistantSegmentIndex ? (planProposal?.explanation ?? null) : null}
          onApprovePlanExecution={index === lastAssistantSegmentIndex ? onApprovePlanExecution : undefined}
        />
      ))}
      {lastAssistantSegmentIndex === -1 && planProposal?.markdown ? (
        <PlanProposalCard
          markdown={planProposal.markdown}
          explanation={planProposal.explanation}
          linkBasePath={linkBasePath}
          onApprovePlanExecution={onApprovePlanExecution}
        />
      ) : null}
      {latestLiveTrace ? <ToolTraceSummaryLine trace={latestLiveTrace} /> : null}
      {shouldShowThinking ? (
        <div className="turn-activity">
          <InlineThinkingRow />
        </div>
      ) : null}
      {running && Object.keys(agentsRegistry).length > 0 ? (
        <CollaborationHubCard agentsRegistry={agentsRegistry} />
      ) : null}
    </div>
  );
}

function CollaborationHubCard({ agentsRegistry }: { agentsRegistry: Record<string, AgentRegistryEntry> }) {
  const [detailsOpen, setDetailsOpen] = useState(false);
  const agents = Object.values(agentsRegistry).sort((left, right) => right.lastUpdatedAt - left.lastUpdatedAt);
  if (agents.length === 0) {
    return null;
  }

  const activeAgents = agents.filter(
    (agent) =>
      agent.lastStatus === "pendingInit" ||
      agent.lastStatus === "running" ||
      agent.lastCallStatus === "inProgress",
  );
  const completedAgents = agents.filter(
    (agent) => agent.lastStatus === "completed" || agent.lastCallStatus === "completed",
  );
  const errorAgents = agents.filter(
    (agent) => agent.lastStatus === "errored" || agent.lastCallStatus === "failed",
  );

  const renderAgentRow = (agent: AgentRegistryEntry) => {
    const busy = agent.lastCallStatus === "inProgress" || agent.lastStatus === "running";
    const failed = agent.lastCallStatus === "failed" || agent.lastStatus === "errored";
    const statusIcon = busy ? "loader" : failed ? "circle-x" : "circle-check";
    const statusClass = busy
      ? "collab-agent-row__status--busy"
      : failed
        ? "collab-agent-row__status--err"
        : "collab-agent-row__status--ok";
    const message = agent.lastMessage?.trim() || `${agent.lastTool} (${agent.lastCallStatus})`;
    const updatedLabel = `Updated ${formatAgentUpdatedAt(agent.lastUpdatedAt)}`;

    return (
      <div key={agent.threadId} className="collab-agent-row">
        <SessionIcon name={statusIcon} size={14} className={`collab-agent-row__status ${statusClass}`} />
        <div className="collab-agent-row__main">
          <div className="collab-agent-row__name">{agent.threadId}</div>
          <div className="collab-agent-row__msg">{message}</div>
          <div className="collab-agent-row__meta">
            {agent.lastStatus}  |  {updatedLabel}
          </div>
          {detailsOpen ? (
            <div className="collab-agent-row__details">
              <div className="collab-agent-row__detail-grid">
                <div className="collab-agent-row__detail">
                  <span className="collab-agent-row__detail-label">Last tool</span>
                  <span className="collab-agent-row__detail-value">{agent.lastTool}</span>
                </div>
                <div className="collab-agent-row__detail">
                  <span className="collab-agent-row__detail-label">Call status</span>
                  <span className="collab-agent-row__detail-value">{agent.lastCallStatus}</span>
                </div>
                <div className="collab-agent-row__detail">
                  <span className="collab-agent-row__detail-label">Parent</span>
                  <span className="collab-agent-row__detail-value">{agent.parentThreadId ?? "--"}</span>
                </div>
                <div className="collab-agent-row__detail">
                  <span className="collab-agent-row__detail-label">Failures</span>
                  <span className="collab-agent-row__detail-value">{agent.failureCount}</span>
                </div>
                <div className="collab-agent-row__detail collab-agent-row__detail--wide">
                  <span className="collab-agent-row__detail-label">Observed by</span>
                  <span className="collab-agent-row__detail-value">
                    {agent.observedByThreadIds.length > 0 ? agent.observedByThreadIds.join(", ") : "--"}
                  </span>
                </div>
                <div className="collab-agent-row__detail collab-agent-row__detail--wide">
                  <span className="collab-agent-row__detail-label">Turn / item</span>
                  <span className="collab-agent-row__detail-value">{agent.turnId} / {agent.itemId}</span>
                </div>
              </div>
              {agent.lastPrompt?.trim() ? (
                <div className="collab-agent-row__prompt">
                  <div className="collab-agent-row__detail-label">Prompt</div>
                  <div className="collab-agent-row__prompt-value">{agent.lastPrompt}</div>
                </div>
              ) : null}
            </div>
          ) : null}
        </div>
      </div>
    );
  };

  const sections = [
    { id: "active", title: "Active", rows: activeAgents },
    { id: "completed", title: "Completed", rows: completedAgents },
    { id: "errors", title: "Errors", rows: errorAgents },
  ].filter((section) => section.rows.length > 0);

  return (
    <div className="collab-hub">
      <div className="collab-hub__header">
        <div className="collab-hub__header-left">
          <SessionIcon name="network" size={14} className="collab-hub__icon" />
          <span className="collab-hub__title">Collaboration Hub</span>
          <span className="collab-hub__badge">{agents.length} Agents</span>
        </div>
        <div className="collab-hub__header-right">
          {activeAgents.length > 0 ? <span className="collab-pill collab-pill--running">Running {activeAgents.length}</span> : null}
          {completedAgents.length > 0 ? <span className="collab-pill collab-pill--done">Done {completedAgents.length}</span> : null}
          {errorAgents.length > 0 ? <span className="collab-pill collab-pill--errors">Errors {errorAgents.length}</span> : null}
          <button
            type="button"
            className="collab-hub__toggle"
            aria-expanded={detailsOpen ? "true" : "false"}
            onClick={() => setDetailsOpen((value) => !value)}
          >
            <span className="collab-hub__toggle-label">{detailsOpen ? "Hide details" : "Show details"}</span>
            <SessionIcon name="chevron-right" size={14} className={`collab-hub__chev${detailsOpen ? " is-expanded" : ""}`} />
          </button>
        </div>
      </div>
      <div className="collab-hub__body">
        {sections.map((section) => (
          <div key={section.id} className="collab-group">
            <div className="collab-group__header">
              <span className="collab-group__title">{section.title}</span>
              <span className="collab-group__count">{section.rows.length}</span>
            </div>
            {section.rows.map(renderAgentRow)}
          </div>
        ))}
      </div>
    </div>
  );
}

export function SessionTranscript({
  transcript,
  liveAssistantMarkdown,
  error,
  gitError,
  activeTurnId = null,
  running = false,
  toolEvents = [],
  toolItems = [],
  agentsRegistry = {},
  suppressEmptyState = false,
  onUsePromptSuggestion,
  workspaceLabel = null,
  workspacePath = null,
  turnPlanExplanation = null,
  turnPlanDelta = "",
  planProposalsByTurnId = {},
  onApprovePlanExecution,
  children,
}: SessionTranscriptProps) {
  const transcriptBlocks = useMemo(
    () => buildTranscriptBlocks(transcript, liveAssistantMarkdown, activeTurnId),
    [activeTurnId, liveAssistantMarkdown, transcript],
  );
  const trimmedPlanDelta = turnPlanDelta.trim();
  const normalizedPlanExplanation = turnPlanExplanation?.trim() ? turnPlanExplanation.trim() : null;
  const latestAssistantTurnId = useMemo(() => {
    for (let index = transcriptBlocks.length - 1; index >= 0; index -= 1) {
      const block = transcriptBlocks[index];
      if (!block) {
        continue;
      }
      for (let entryIndex = block.entries.length - 1; entryIndex >= 0; entryIndex -= 1) {
        const entry = block.entries[entryIndex];
        if (entry?.role === "assistant" && entry.turnId) {
          return entry.turnId;
        }
      }
    }
    return null;
  }, [transcriptBlocks]);
  const singletonPlanTurnId = activeTurnId ?? latestAssistantTurnId;
  const effectivePlanProposalsByTurnId = useMemo(() => {
    const next = { ...planProposalsByTurnId };
    if (singletonPlanTurnId && (trimmedPlanDelta || normalizedPlanExplanation)) {
      next[singletonPlanTurnId] = {
        turnId: singletonPlanTurnId,
        explanation: normalizedPlanExplanation,
        markdown: trimmedPlanDelta,
      };
    }
    return next;
  }, [normalizedPlanExplanation, planProposalsByTurnId, singletonPlanTurnId, trimmedPlanDelta]);
  const toolEventsByTurn = useMemo(() => {
    const next = new Map<string, ToolEventEntry[]>();
    for (const event of toolEvents) {
      const current = next.get(event.turnId) ?? [];
      current.push(event);
      next.set(event.turnId, current);
    }
    return next;
  }, [toolEvents]);
  const runningToolEvents = useMemo(() => {
    if (!activeTurnId) {
      return [];
    }
    return toolEventsByTurn.get(activeTurnId) ?? [];
  }, [activeTurnId, toolEventsByTurn]);

  if (transcript.length === 0 && !liveAssistantMarkdown && !suppressEmptyState) {
    return (
      <section className="session-transcript session-transcript--welcome">
        {error ? <p className="error">{error}</p> : null}
        {gitError ? <p className="error">{gitError}</p> : null}
        <div className="welcome">
          <SessionIcon name="sparkles" size={48} className="welcome__icon" />
          <div className="welcome__title-row">
            <div className="welcome__eyebrow">Workspace ready</div>
            <div className="welcome__title">Start a new Codex task</div>
            <div className="welcome__subtitle-row">{workspaceLabel ?? "Current workspace"}</div>
            {workspacePath ? <div className="welcome__path">{workspacePath}</div> : null}
            <p className="welcome__body">
              Ask a question, steer a change, or pick one of the starters below. Use <code>@</code> to bring files into the prompt and switch between <strong>Code</strong> and <strong>Plan</strong> when needed.
            </p>
          </div>
        </div>
        <div className="suggestions">
          <div className="suggestions__header">Suggested starts</div>
          <div className="suggestions__cards">
            {WELCOME_SUGGESTIONS.map((suggestion) => (
              <button
                key={suggestion.id}
                type="button"
                className="suggestion-card suggestion-card--button"
                onClick={() => onUsePromptSuggestion?.(suggestion.prompt)}
              >
                <SessionIcon name={suggestion.icon} size={24} className={suggestion.className} />
                <span className="suggestion-card__label">{suggestion.label}</span>
                <span className="suggestion-card__detail">{suggestion.detail}</span>
              </button>
            ))}
          </div>
        </div>
        {children}
      </section>
    );
  }

  return (
    <section className={`session-transcript${running ? " session-transcript--running" : ""}`}>
      {error ? <p className="error">{error}</p> : null}
      {gitError ? <p className="error">{gitError}</p> : null}
      {transcriptBlocks.map((block, blockIndex) => (
        (() => {
          const blockTurnId =
            block.entries[block.entries.length - 1]?.turnId ??
            (running && blockIndex === transcriptBlocks.length - 1 ? activeTurnId : null);
          const isActiveBlock = running && blockIndex === transcriptBlocks.length - 1 && blockTurnId === activeTurnId;
          const blockEvents = blockTurnId
            ? (isActiveBlock ? runningToolEvents : (toolEventsByTurn.get(blockTurnId) ?? []))
            : [];

          return (
            <TranscriptTurnBlock
              key={block.id}
              block={block}
              toolEvents={blockEvents}
              toolItems={toolItems}
              running={isActiveBlock}
              agentsRegistry={isActiveBlock ? agentsRegistry : {}}
              linkBasePath={workspacePath}
              planProposal={blockTurnId ? (effectivePlanProposalsByTurnId[blockTurnId] ?? null) : null}
              onApprovePlanExecution={blockTurnId === singletonPlanTurnId ? onApprovePlanExecution : undefined}
            />
          );
        })()
      ))}

      {running && transcriptBlocks.length === 0 ? (
        <TranscriptTurnBlock
          block={{ id: "live-turn", entries: [] }}
          toolEvents={runningToolEvents}
          toolItems={toolItems}
          running
          agentsRegistry={agentsRegistry}
          linkBasePath={workspacePath}
          planProposal={singletonPlanTurnId ? (effectivePlanProposalsByTurnId[singletonPlanTurnId] ?? null) : null}
          onApprovePlanExecution={singletonPlanTurnId ? onApprovePlanExecution : undefined}
        />
      ) : null}
      {children}
    </section>
  );
}
