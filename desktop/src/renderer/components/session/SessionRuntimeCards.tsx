import type { SessionActivityCard } from "../../../logic";
import type { ModelReroutedNotification } from "../../../protocol/v2/ModelReroutedNotification";
import {
  DangerousOpenExternalAutoCard,
  ChatGptAuthRefreshAutoCard,
  DynamicToolCallCompletedCard,
  DynamicToolCallInProgressCard,
} from "./ToolCallCards";
import { ModelReroutedCard } from "./SystemCards";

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
    return "Tool call cancelled";
  }
  if (activity.outputText?.includes("declined by user")) {
    return "Tool call declined";
  }
  return activity.success === false ? "Tool call failed" : "Tool call completed";
}

function toolActivitySubtitle(activity: Extract<SessionActivityCard, { kind: "dynamicTool" }>): string {
  if (activity.status === "inProgress") {
    return `tool: ${activity.tool} | callId: ${activity.callId} | status: inProgress`;
  }
  const successLabel = activity.success === null ? "unknown" : activity.success ? "true" : "false";
  return `tool: ${activity.tool} | callId: ${activity.callId} | success: ${successLabel}`;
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
              tool={activity.tool}
              callId={activity.callId}
              args={activity.argumentsText}
            />
          );
        }

        if (activity.tool === "desktop.openExternal" && activity.success !== false && activity.url) {
          return (
            <DangerousOpenExternalAutoCard
              key={activity.id}
              url={activity.url}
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
            onDone={() => onDismissActivity(activity.id)}
          />
        );
      })}
    </section>
  );
}
