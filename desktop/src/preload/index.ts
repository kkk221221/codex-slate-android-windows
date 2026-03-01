import { contextBridge, ipcRenderer } from "electron";
import type {
  AppServerMethod,
  CodexDesktopApi,
  InitializeClientInfo,
  InitializeOptions,
  RequestParams,
  RequestResult,
} from "../shared/appserver";

const api: CodexDesktopApi = {
  initialize: (clientInfo: InitializeClientInfo, options?: InitializeOptions) =>
    ipcRenderer.invoke("appserver:initialize", clientInfo, options),
  request: <M extends AppServerMethod>(method: M, params: RequestParams<M>) =>
    ipcRenderer.invoke("appserver:request", method, params) as Promise<RequestResult<M>>,
  onNotification: (fn) => {
    const handler = (_evt: unknown, payload: unknown) => fn(payload as never);
    ipcRenderer.on("appserver:notification", handler);
    return () => ipcRenderer.removeListener("appserver:notification", handler);
  },
};

contextBridge.exposeInMainWorld("codex", api);

export {};
