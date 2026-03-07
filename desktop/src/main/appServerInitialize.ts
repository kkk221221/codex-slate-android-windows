import {
  INITIALIZED_NOTIFICATION,
  type InitializeClientInfo,
  type InitializeOptions,
  type RequestResult,
} from "../shared/appserver";

type InitializeResult = RequestResult<"initialize">;
type InitializeRequest = (params: {
  clientInfo: InitializeClientInfo;
  capabilities: NonNullable<InitializeOptions["capabilities"]>;
}) => Promise<InitializeResult>;
type InitializeNotify = (method: typeof INITIALIZED_NOTIFICATION.method) => void;

export function isAlreadyInitializedError(error: unknown): boolean {
  if (error instanceof Error) {
    return error.message.includes("Already initialized");
  }
  return typeof error === "string" && error.includes("Already initialized");
}

function fallbackInitializeResult(clientInfo: InitializeClientInfo): InitializeResult {
  return {
    userAgent: `${clientInfo.name}/${clientInfo.version}`,
  };
}

export function createInitializeHandler(
  requestInitialize: InitializeRequest,
  notifyInitialized: InitializeNotify,
) {
  let initializeResult: InitializeResult | null = null;
  let initializePromise: Promise<InitializeResult> | null = null;

  return async (
    clientInfo: InitializeClientInfo,
    options?: InitializeOptions,
  ): Promise<InitializeResult> => {
    if (initializeResult) {
      return initializeResult;
    }
    if (initializePromise) {
      return await initializePromise;
    }

    initializePromise = (async () => {
      try {
        const result = await requestInitialize({
          clientInfo,
          capabilities: options?.capabilities ?? { experimentalApi: false },
        });
        notifyInitialized(INITIALIZED_NOTIFICATION.method);
        initializeResult = result;
        return result;
      } catch (error) {
        if (!isAlreadyInitializedError(error)) {
          throw error;
        }
        notifyInitialized(INITIALIZED_NOTIFICATION.method);
        initializeResult ??= fallbackInitializeResult(clientInfo);
        return initializeResult;
      } finally {
        if (!initializeResult) {
          initializePromise = null;
        }
      }
    })();

    return await initializePromise;
  };
}
