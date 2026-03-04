import type { FunctionCallOutputInput } from "./types";

type ApprovalDecision = "approve" | "reject" | "unknown";

const APPROVE_PATTERNS = [/\byes\b/i, /\bapprove\b/i, /\bcontinue\b/i, /\bproceed\b/i, /\bok\b/i];
const REJECT_PATTERNS = [/\bno\b/i, /\breject\b/i, /\bstop\b/i, /\bcancel\b/i, /\bdeny\b/i];

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function collectSignals(
  value: unknown,
  signals: { strings: string[]; booleans: boolean[] },
  depth: number,
) {
  if (depth > 6) {
    return;
  }
  if (typeof value === "string") {
    signals.strings.push(value);
    return;
  }
  if (typeof value === "boolean") {
    signals.booleans.push(value);
    return;
  }
  if (typeof value === "number") {
    signals.strings.push(String(value));
    return;
  }
  if (Array.isArray(value)) {
    for (const item of value) {
      collectSignals(item, signals, depth + 1);
    }
    return;
  }
  if (isRecord(value)) {
    for (const nested of Object.values(value)) {
      collectSignals(nested, signals, depth + 1);
    }
  }
}

function hasPatternMatch(values: readonly string[], patterns: readonly RegExp[]): boolean {
  return values.some((value) => patterns.some((pattern) => pattern.test(value)));
}

export function decideFallbackApproval(output: unknown): ApprovalDecision {
  const signals = { strings: [] as string[], booleans: [] as boolean[] };
  collectSignals(output, signals, 0);

  if (signals.booleans.includes(false)) {
    return "reject";
  }
  if (hasPatternMatch(signals.strings, REJECT_PATTERNS)) {
    return "reject";
  }
  if (signals.booleans.includes(true)) {
    return "approve";
  }
  if (hasPatternMatch(signals.strings, APPROVE_PATTERNS)) {
    return "approve";
  }
  return "unknown";
}

function toFunctionCallOutputInput(value: unknown): FunctionCallOutputInput | null {
  if (!isRecord(value)) {
    return null;
  }
  if (value.type !== "function_call_output") {
    return null;
  }
  if (typeof value.call_id !== "string" || value.call_id.length === 0) {
    return null;
  }
  return {
    type: "function_call_output",
    call_id: value.call_id,
    output: value.output,
  };
}

export function findFunctionCallOutputInput(input: unknown): FunctionCallOutputInput | null {
  if (Array.isArray(input)) {
    for (const item of input) {
      const parsed = toFunctionCallOutputInput(item);
      if (parsed !== null) {
        return parsed;
      }
    }
    return null;
  }
  return toFunctionCallOutputInput(input);
}
