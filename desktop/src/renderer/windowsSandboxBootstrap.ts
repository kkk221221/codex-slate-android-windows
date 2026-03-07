import type { CodexDesktopApi } from "../shared/appserver";

const WINDOWS_SANDBOX_SETUP_TIMEOUT_MS = 15_000;

export interface WindowsSandboxBootstrapResult {
  status: "skipped" | "ready" | "fallback";
  error: string | null;
}

interface WindowsSandboxBootstrapOptions {
  timeoutMs?: number;
  userAgent?: string;
  windowType?: string | null;
}

function parseBootstrapError(error: unknown): string {
  if (error instanceof Error) {
    return error.message;
  }
  if (typeof error === "string") {
    return error;
  }
  try {
    return JSON.stringify(error);
  } catch (_error) {
    return String(error);
  }
}

function isWindowsDesktopSession(userAgent: string, windowType: string | null): boolean {
  return /Windows/i.test(userAgent) && windowType !== "browser";
}

export async function bootstrapWindowsSandbox(
  codex: Pick<CodexDesktopApi, "request" | "onNotification">,
  options: WindowsSandboxBootstrapOptions = {},
): Promise<WindowsSandboxBootstrapResult> {
  const userAgent = options.userAgent ?? globalThis.navigator?.userAgent ?? "";
  const windowType = options.windowType ?? (globalThis.window as { codexWindowType?: string } | undefined)?.codexWindowType ?? null;
  if (!isWindowsDesktopSession(userAgent, windowType)) {
    return { status: "skipped", error: null };
  }

  const timeoutMs = options.timeoutMs ?? WINDOWS_SANDBOX_SETUP_TIMEOUT_MS;

  return new Promise<WindowsSandboxBootstrapResult>((resolve) => {
    let settled = false;
    let timeoutHandle: ReturnType<typeof setTimeout> | null = null;
    let unsubscribe: () => void = () => undefined;

    const finish = (result: WindowsSandboxBootstrapResult) => {
      if (settled) {
        return;
      }
      settled = true;
      if (timeoutHandle) {
        clearTimeout(timeoutHandle);
      }
      unsubscribe();
      resolve(result);
    };

    unsubscribe = codex.onNotification((notification) => {
      if (notification.method !== "windowsSandbox/setupCompleted") {
        return;
      }
      if (notification.params.mode !== "unelevated") {
        return;
      }
      if (notification.params.success) {
        finish({ status: "ready", error: null });
        return;
      }
      finish({
        status: "fallback",
        error: notification.params.error ?? "Windows sandbox setup failed.",
      });
    });

    timeoutHandle = setTimeout(() => {
      finish({
        status: "fallback",
        error: "Timed out waiting for Windows sandbox setup to complete.",
      });
    }, timeoutMs);

    void codex
      .request("windowsSandbox/setupStart", { mode: "unelevated" })
      .then((response) => {
        if (response.started) {
          return;
        }
        finish({
          status: "fallback",
          error: "Windows sandbox setup did not start.",
        });
      })
      .catch((error) => {
        finish({
          status: "fallback",
          error: parseBootstrapError(error),
        });
      });
  });
}
