import type { SessionActivityCard } from "../../../logic";
import type { ModelReroutedNotification } from "../../../protocol/v2/ModelReroutedNotification";
import {
  EMBEDDED_BROWSER_TOOL_NAME,
  formatEmbeddedBrowserAction,
} from "../../../shared/embeddedBrowserTool";
import {
  DangerousOpenExternalAutoCard,
  ChatGptAuthRefreshAutoCard,
  DynamicToolCallCompletedCard,
  DynamicToolCallInProgressCard,
} from "./ToolCallCards";
import { ModelReroutedCard } from "./SystemCards";

function toolActivityBaseLabel(activity: Extract<SessionActivityCard, { kind: "dynamicTool" }>): string {
  if (activity.tool === EMBEDDED_BROWSER_TOOL_NAME && activity.action) {
    return `Embedded browser: ${formatEmbeddedBrowserAction(activity.action)}`;
  }
  return `Dynamic tool: ${activity.tool}`;
}

interface SessionRuntimeCardsProps {
  currentThreadId: string | null;
  currentTurnId: string | null;
  modelReroutes: ModelReroutedNotification[];
  activityCards: SessionActivityCard[];
  onDismissActivity: (activityId: string) => void;
  onDismissModelReroute: (threadId: string, turnId: string) => void;
  onStopTurn?: () => void;
}

function toolActivityTitle(activity: Extract<SessionActivityCard, { kind: "dynamicTool" }>): string {
  if (activity.outputText?.startsWith("Unsupported dynamic tool:")) {
    return "Unsupported dynamic tool";
  }
  if (activity.outputText?.includes("cancelled by user")) {
    return `${toolActivityBaseLabel(activity)} cancelled`;
  }
  if (activity.outputText?.includes("declined by user")) {
    return `${toolActivityBaseLabel(activity)} declined`;
  }
  if (activity.success === false) {
    return `${toolActivityBaseLabel(activity)} failed`;
  }
  return toolActivityBaseLabel(activity);
}

function toolActivitySubtitle(activity: Extract<SessionActivityCard, { kind: "dynamicTool" }>): string {
  const detailParts = [`tool: ${activity.tool}`];
  if (activity.action) {
    detailParts.push(`action: ${activity.action}`);
  }
  detailParts.push(`callId: ${activity.callId}`);
  if (activity.status === "inProgress") {
    detailParts.push("status: inProgress");
    return detailParts.join(" | ");
  }
  const successLabel = activity.success === null ? "unknown" : activity.success ? "true" : "false";
  detailParts.push(`success: ${successLabel}`);
  return detailParts.join(" | ");
}

export function SessionRuntimeCards({
  currentThreadId,
  currentTurnId,
  modelReroutes,
  activityCards,
  onDismissActivity,
  onDismissModelReroute,
  onStopTurn,
}: SessionRuntimeCardsProps) {
  const visibleReroutes = modelReroutes
    .filter((item) => currentThreadId === null || item.threadId === currentThreadId)
    .slice(-2)
    .reverse();
  const visibleActivities = activityCards
    .filter((item) => item.threadId === null || item.threadId === currentThreadId)
    .slice(-5)
    .reverse();

  if (visibleReroutes.length === 0 && visibleActivities.length === 0) {
    return null;
  }

  return (
    <section className="session-runtime-cards">
      {visibleReroutes.map((item) => {
        const canStop = currentThreadId === item.threadId && currentTurnId === item.turnId && Boolean(onStopTurn);
        return (
          <ModelReroutedCard
            key={`reroute-${item.threadId}-${item.turnId}`}
            fromModel={item.fromModel}
            toModel={item.toModel}
            reason={item.reason}
            onStop={canStop ? onStopTurn : undefined}
            onContinue={
              canStop
                ? () => onDismissModelReroute(item.threadId, item.turnId)
                : undefined
            }
            onDismiss={
              canStop
                ? undefined
                : () => onDismissModelReroute(item.threadId, item.turnId)
            }
          />
        );
      })}

      {visibleActivities.map((activity) => {
        if (activity.kind === "chatgptAuthRefresh") {
          return (
            <ChatGptAuthRefreshAutoCard
              key={activity.id}
              chatgptAccountId={activity.chatgptAccountId}
              planType={activity.planType}
              detail={activity.detail}
              status={activity.status}
              onDone={() => onDismissActivity(activity.id)}
            />
          );
        }

        if (activity.status === "inProgress") {
          return (
            <DynamicToolCallInProgressCard
              key={activity.id}
              title={toolActivityBaseLabel(activity)}
              subtitle={toolActivitySubtitle(activity)}
              args={activity.argumentsText}
            />
          );
        }

        if (
          (activity.tool === "desktop.openExternal" ||
            (activity.tool === EMBEDDED_BROWSER_TOOL_NAME && activity.action === "open_external")) &&
          activity.success !== false &&
          activity.url
        ) {
          return (
            <DangerousOpenExternalAutoCard
              key={activity.id}
              url={activity.url}
              source={
                activity.tool === EMBEDDED_BROWSER_TOOL_NAME
                  ? "embedded_browser.open_external"
                  : "desktop.openExternal"
              }
              onDone={() => onDismissActivity(activity.id)}
            />
          );
        }

        return (
          <DynamicToolCallCompletedCard
            key={activity.id}
            title={toolActivityTitle(activity)}
            subtitle={toolActivitySubtitle(activity)}
            output={activity.outputText ?? "No output."}
            images={activity.outputImages}
            onDone={() => onDismissActivity(activity.id)}
          />
        );
      })}
    </section>
  );
}
