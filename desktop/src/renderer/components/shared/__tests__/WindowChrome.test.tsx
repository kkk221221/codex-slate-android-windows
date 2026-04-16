import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { WindowChrome } from "../WindowChrome";
import type { BrowserHostState } from "../../../../shared/browserHost";
import type { ElectronBridgeApi } from "../../../../shared/window";
import type { DesktopWindowState } from "../../../../shared/windowControls";

function buildBridge(overrides?: Partial<ElectronBridgeApi>): ElectronBridgeApi {
  const emptyBrowserState: BrowserHostState = {
    visible: false,
    controlMode: "assistant",
    activeTabId: null,
    tabs: [],
  };
  return {
    windowType: "electron",
    sendMessageFromView: vi.fn(async () => {}),
    getPathForFile: vi.fn(() => null),
    sendWorkerMessageFromView: vi.fn(async () => {}),
    subscribeToWorkerMessages: vi.fn(() => () => {}),
    showContextMenu: vi.fn(async () => {}),
    triggerSentryTestError: vi.fn(async () => {}),
    getSentryInitOptions: vi.fn(() => ({})),
    getAppSessionId: vi.fn(() => "session"),
    getBuildFlavor: vi.fn(() => "dev"),
    minimizeWindow: vi.fn(async () => {}),
    toggleMaximizeWindow: vi.fn(async () => ({ isMaximized: true })),
    closeWindow: vi.fn(async () => {}),
    getWindowState: vi.fn(async () => ({ isMaximized: false })),
    onWindowStateChange: vi.fn(() => () => {}),
    invokeBrowserHost: vi.fn(async () => emptyBrowserState),
    onBrowserHostStateChange: vi.fn(() => () => {}),
    ...overrides,
  };
}

describe("WindowChrome", () => {
  afterEach(() => {
    cleanup();
    delete (window as Partial<Window>).electronBridge;
  });

  it("wires native window control buttons to the bridge", async () => {
    const bridge = buildBridge();
    window.electronBridge = bridge;

    render(<WindowChrome variant="session" />);

    fireEvent.click(screen.getByLabelText("Minimize window"));
    fireEvent.click(screen.getByLabelText("Maximize window"));
    fireEvent.click(screen.getByLabelText("Close window"));

    await waitFor(() => {
      expect(bridge.minimizeWindow).toHaveBeenCalledTimes(1);
      expect(bridge.toggleMaximizeWindow).toHaveBeenCalledTimes(1);
      expect(bridge.closeWindow).toHaveBeenCalledTimes(1);
    });
  });

  it("reflects maximize state changes from the bridge", async () => {
    const listenerRef: { current: ((state: DesktopWindowState) => void) | null } = { current: null };
    const bridge = buildBridge({
      onWindowStateChange: vi.fn((nextListener) => {
        listenerRef.current = nextListener;
        return () => {
          listenerRef.current = null;
        };
      }),
    });
    window.electronBridge = bridge;

    render(<WindowChrome variant="session" hasRightPanel />);

    await waitFor(() => {
      expect(screen.getByLabelText("Maximize window")).toBeInTheDocument();
    });

    if (listenerRef.current) {
      listenerRef.current({ isMaximized: true });
    }

    await waitFor(() => {
      expect(screen.getByLabelText("Restore window")).toBeInTheDocument();
    });
  });
});
