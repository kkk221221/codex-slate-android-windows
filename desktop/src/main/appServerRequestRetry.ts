function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function isServerOverloadedError(error: unknown): boolean {
  if (error instanceof Error) {
    return error.message.includes("Server overloaded; retry later.");
  }
  return typeof error === "string" && error.includes("Server overloaded; retry later.");
}

export async function retryOnServerOverloaded<T>(
  operation: () => Promise<T>,
  options?: {
    attempts?: number;
    initialDelayMs?: number;
    maxDelayMs?: number;
  },
): Promise<T> {
  const attempts = Math.max(1, options?.attempts ?? 4);
  const maxDelayMs = Math.max(0, options?.maxDelayMs ?? 1_500);
  let delayMs = Math.max(0, options?.initialDelayMs ?? 250);

  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    try {
      return await operation();
    } catch (error) {
      if (!isServerOverloadedError(error) || attempt >= attempts) {
        throw error;
      }
      await sleep(delayMs);
      delayMs = Math.min(maxDelayMs, Math.max(delayMs * 2, delayMs + 100));
    }
  }

  throw new Error("retryOnServerOverloaded exhausted without returning or throwing");
}
