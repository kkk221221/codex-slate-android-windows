import type { ToolEventEntry } from "../../../logic";

export type ToolEventDisplayTone = "busy" | "ok" | "warn" | "err" | "neutral";
export type ToolEventLifecycleIconName = "check" | "x" | null;

export function toolEventUpdatedAt(event: ToolEventEntry): number {
  return event.lastUpdatedAt ?? event.timestamp;
}

export function toolEventLifecycleLabel(event: ToolEventEntry | null): string {
  if (!event) {
    return "Updates";
  }
  switch (event.itemStatus) {
    case "inProgress":
      return "Running";
    case "completed":
      return "Done";
    case "failed":
      return "Failed";
    case "declined":
      return "Declined";
    default:
      break;
  }
  if (event.kind === "itemStarted") {
    return "Running";
  }
  if (event.kind === "itemCompleted") {
    return "Done";
  }
  return "Updates";
}

export function toolEventLifecycleTone(event: ToolEventEntry | null): ToolEventDisplayTone {
  if (!event) {
    return "neutral";
  }
  switch (event.itemStatus) {
    case "inProgress":
      return "busy";
    case "completed":
      return "ok";
    case "failed":
      return "err";
    case "declined":
      return "warn";
    default:
      break;
  }
  if (event.kind === "itemStarted") {
    return "busy";
  }
  if (event.kind === "itemCompleted") {
    return "ok";
  }
  return "neutral";
}

export function toolEventLifecycleIcon(event: ToolEventEntry | null): ToolEventLifecycleIconName {
  if (!event) {
    return null;
  }
  switch (event.itemStatus) {
    case "completed":
      return "check";
    case "failed":
      return "x";
    default:
      break;
  }
  if (event.kind === "itemCompleted") {
    return "check";
  }
  return null;
}
