import type { ClientInfo } from "../protocol/ClientInfo";
import type { ClientNotification } from "../protocol/ClientNotification";
import type { ClientRequest } from "../protocol/ClientRequest";
import type { InitializeCapabilities } from "../protocol/InitializeCapabilities";
import type { InitializeResponse } from "../protocol/InitializeResponse";
import type { ServerNotification } from "../protocol/ServerNotification";
import type { ThreadStartResponse } from "../protocol/v2/ThreadStartResponse";
import type { TurnStartResponse } from "../protocol/v2/TurnStartResponse";

export type AppServerMethod = ClientRequest["method"];
export type RequestParams<M extends AppServerMethod> = Extract<
  ClientRequest,
  { method: M }
>["params"];

export type RequestResult<M extends AppServerMethod> = M extends "initialize"
  ? InitializeResponse
  : M extends "thread/start"
    ? ThreadStartResponse
    : M extends "turn/start"
      ? TurnStartResponse
      : unknown;

export type AppServerNotification = ServerNotification;

export interface InitializeClientInfo {
  name: ClientInfo["name"];
  title: ClientInfo["title"];
  version: ClientInfo["version"];
}

export interface InitializeOptions {
  capabilities?: InitializeCapabilities;
}

export interface CodexDesktopApi {
  initialize: (
    clientInfo: InitializeClientInfo,
    options?: InitializeOptions,
  ) => Promise<InitializeResponse>;
  request: <M extends AppServerMethod>(
    method: M,
    params: RequestParams<M>,
  ) => Promise<RequestResult<M>>;
  onNotification: (
    fn: (notification: AppServerNotification) => void,
  ) => () => void;
}

export const INITIALIZED_NOTIFICATION: ClientNotification = {
  method: "initialized",
};

