import "@testing-library/jest-dom/vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import type { BrowserHostState } from "../../../../shared/browserHost";
import { SessionRightPanel } from "../SessionRightPanel";

function buildBrowserState(): BrowserHostState {
  return {
    visible: true,
    controlMode: "assistant",
    activeTabId: "tab-1",
    tabs: [
      {
        id: "tab-1",
        title: "Example Domain",
        url: "https://example.com/",
        loading: false,
        canGoBack: false,
        canGoForward: false,
        faviconUrl: null,
      },
      {
        id: "tab-2",
        title: "Checkout",
        url: "https://example.com/checkout",
        loading: true,
        canGoBack: true,
        canGoForward: false,
        faviconUrl: null,
      },
    ],
  };
}

function buildProps() {
  return {
    open: true as const,
    browserState: buildBrowserState(),
    planSteps: [
      { step: "Open login page", status: "completed" as const },
      { step: "Wait for verification code", status: "inProgress" as const },
    ],
    onCreateTab: vi.fn(),
    onActivateTab: vi.fn(),
    onCloseTab: vi.fn(),
    onNavigate: vi.fn(),
    onGoBack: vi.fn(),
    onGoForward: vi.fn(),
    onReload: vi.fn(),
    onOpenExternal: vi.fn(),
    onSetControlMode: vi.fn(),
  };
}

describe("SessionRightPanel", () => {
  it("renders a real browser shell with tabs, address bar, viewport slot, and steps", () => {
    const props = buildProps();

    render(<SessionRightPanel {...props} />);

    expect(screen.getByText("Assistant controlling")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /new tab/i })).toBeInTheDocument();
    expect(screen.getByDisplayValue("https://example.com/")).toBeInTheDocument();
    expect(screen.getByLabelText("Address bar")).toBeInTheDocument();
    expect(screen.getByText("Steps")).toBeInTheDocument();
    expect(screen.getByText("Wait for verification code")).toBeInTheDocument();
  });

  it("routes browser actions through callbacks", async () => {
    const user = userEvent.setup();
    const props = buildProps();

    render(<SessionRightPanel {...props} />);

    await user.click(screen.getByRole("button", { name: /new tab/i }));
    await user.click(screen.getByRole("button", { name: /close checkout/i }));
    await user.click(screen.getByRole("button", { name: /open in browser/i }));
    await user.click(screen.getByRole("button", { name: /take control/i }));
    await user.click(screen.getAllByRole("button", { name: /example domain/i })[0]!);

    expect(props.onCreateTab).toHaveBeenCalledWith(null);
    expect(props.onCloseTab).toHaveBeenCalledWith("tab-2");
    expect(props.onOpenExternal).toHaveBeenCalledTimes(1);
    expect(props.onSetControlMode).toHaveBeenCalledWith("user");
    expect(props.onActivateTab).toHaveBeenCalledWith("tab-1");
  });

  it("supports browser keyboard shortcuts", async () => {
    const user = userEvent.setup();
    const props = buildProps();

    render(<SessionRightPanel {...props} />);

    await user.keyboard("{Control>}l{/Control}");
    expect(screen.getByLabelText("Address bar")).toHaveFocus();

    await user.keyboard("{Control>}t{/Control}");
    await user.keyboard("{Control>}w{/Control}");
    fireEvent.keyDown(window, { key: "ArrowLeft", altKey: true });
    fireEvent.keyDown(window, { key: "ArrowRight", altKey: true });
    fireEvent.keyDown(window, { key: "F5" });
    fireEvent.keyDown(window, { key: "Escape" });

    expect(props.onCreateTab).toHaveBeenCalledWith(null);
    expect(props.onCloseTab).toHaveBeenCalledWith("tab-1");
    expect(props.onGoBack).toHaveBeenCalledTimes(1);
    expect(props.onGoForward).toHaveBeenCalledTimes(1);
    expect(props.onReload).toHaveBeenCalledTimes(1);
  });

  it("submits address bar navigation", () => {
    const props = buildProps();

    render(<SessionRightPanel {...props} />);

    const input = screen.getByLabelText("Address bar");
    fireEvent.change(input, { target: { value: "openai.com" } });
    fireEvent.submit(input.closest("form")!);

    expect(props.onNavigate).toHaveBeenCalledWith("openai.com");
  });

  it("does not clobber an in-progress address edit when tab url updates", async () => {
    const user = userEvent.setup();
    const props = buildProps();
    const { rerender } = render(<SessionRightPanel {...props} />);

    const input = screen.getByLabelText("Address bar");
    await user.click(input);
    await user.clear(input);
    await user.type(input, "data:text/html,<title>Smoke</title>");

    rerender(
      <SessionRightPanel
        {...props}
        browserState={{
          ...props.browserState,
          tabs: props.browserState.tabs.map((tab) =>
            tab.id === "tab-1" ? { ...tab, url: "https://example.com/redirect" } : tab,
          ),
        }}
      />,
    );

    expect(screen.getByDisplayValue("data:text/html,<title>Smoke</title>")).toBeInTheDocument();
  });

  it("keeps the panel mounted in the closed state so the close animation can run", () => {
    const props = buildProps();

    render(<SessionRightPanel {...props} open={false} />);

    const panel = screen.getByRole("complementary", { hidden: true });
    expect(panel).toHaveClass("is-closed");
    expect(panel).toHaveAttribute("aria-hidden", "true");
  });

  it("re-publishes a visible viewport after the active tab changes", async () => {
    const props = buildProps();
    const originalBridge = window.electronBridge;
    const originalResizeObserver = globalThis.ResizeObserver;
    const rect = {
      x: 10,
      y: 20,
      width: 300,
      height: 400,
      top: 20,
      left: 10,
      right: 310,
      bottom: 420,
      toJSON: () => ({}),
    } as DOMRect;
    const invokeBrowserHost = vi.fn<(command: unknown) => Promise<BrowserHostState>>(async () => props.browserState);
    const rectSpy = vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(() => rect);

    class ResizeObserverMock {
      private readonly callback: ResizeObserverCallback;

      constructor(callback: ResizeObserverCallback) {
        this.callback = callback;
      }

      observe() {
        this.callback([], this as unknown as ResizeObserver);
      }

      disconnect() {}

      unobserve() {}
    }

    Object.defineProperty(window, "electronBridge", {
      configurable: true,
      value: {
        ...(originalBridge ?? {}),
        invokeBrowserHost,
      },
    });
    Object.defineProperty(globalThis, "ResizeObserver", {
      configurable: true,
      value: ResizeObserverMock,
    });

    try {
      const { rerender, unmount } = render(<SessionRightPanel {...props} />);

      await waitFor(() => {
        expect(invokeBrowserHost).toHaveBeenCalledWith(
          expect.objectContaining({
            type: "setViewport",
            visible: true,
            bounds: expect.objectContaining({ width: 300, height: 400 }),
          }),
        );
      });

      invokeBrowserHost.mockClear();

      rerender(
        <SessionRightPanel
          {...props}
          browserState={{
            ...props.browserState,
            activeTabId: "tab-2",
          }}
        />,
      );

      await waitFor(() => {
        const commands = invokeBrowserHost.mock.calls.map((call) => call[0]);
        expect(commands).toEqual(
          expect.arrayContaining([
            expect.objectContaining({ type: "setViewport", visible: false }),
            expect.objectContaining({
              type: "setViewport",
              visible: true,
              bounds: expect.objectContaining({ width: 300, height: 400 }),
            }),
          ]),
        );
      });

      unmount();
    } finally {
      rectSpy.mockRestore();
      if (originalBridge === undefined) {
        Object.defineProperty(window, "electronBridge", {
          configurable: true,
          value: undefined,
        });
      } else {
        Object.defineProperty(window, "electronBridge", {
          configurable: true,
          value: originalBridge,
        });
      }
      if (originalResizeObserver === undefined) {
        Object.defineProperty(globalThis, "ResizeObserver", {
          configurable: true,
          value: undefined,
        });
      } else {
        Object.defineProperty(globalThis, "ResizeObserver", {
          configurable: true,
          value: originalResizeObserver,
        });
      }
    }
  });
});
