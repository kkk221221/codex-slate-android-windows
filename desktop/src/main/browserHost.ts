import type { BrowserHostBounds, BrowserHostControlMode, BrowserHostState, BrowserHostTabState } from "../shared/browserHost";

export interface BrowserHostPersistedTabState {
  id: string;
  url: string;
}

export interface BrowserHostPersistedState {
  controlMode: BrowserHostControlMode;
  activeTabId: string | null;
  tabs: BrowserHostPersistedTabState[];
}

export interface BrowserHostWebContents {
  loadURL: (url: string) => Promise<unknown> | unknown;
  getURL: () => string;
  getTitle: () => string;
  canGoBack: () => boolean;
  canGoForward: () => boolean;
  goBack: () => void;
  goForward: () => void;
  reload: () => void;
  focus: () => void;
  isDestroyed: () => boolean;
  on: (event: string, listener: (...args: unknown[]) => void) => void;
  setWindowOpenHandler: (handler: (details: { url: string }) => { action: "allow" | "deny" }) => void;
  debugger?: {
    isAttached: () => boolean;
    attach: (version: string) => void;
    detach: () => void;
    sendCommand: (method: string, params?: Record<string, unknown>) => Promise<unknown>;
  };
  destroy?: () => void;
}

export interface BrowserHostView {
  webContents: BrowserHostWebContents;
  setBounds: (bounds: BrowserHostBounds) => void;
}

export interface BrowserHostAdapter {
  createView: () => BrowserHostView;
  attachView: (view: BrowserHostView) => void;
  detachView: (view: BrowserHostView) => void;
  openExternal: (url: string) => void;
}

interface BrowserTabRecord {
  state: BrowserHostTabState;
  view: BrowserHostView;
}

function normalizeUrl(input: string | null | undefined): string {
  const trimmed = (input ?? "").trim();
  if (!trimmed) {
    return "https://example.com/";
  }
  if (/^(?:localhost|127(?:\.\d{1,3}){3}|\[[A-F0-9:.]+\])(?::\d+)?(?:[/?#]|$)/i.test(trimmed)) {
    return `http://${trimmed}`;
  }
  if (/^[a-z][a-z0-9+.-]*:/i.test(trimmed)) {
    return trimmed;
  }
  return `https://${trimmed}`;
}

function makeTabId() {
  return `browser-tab-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function makeEmptyTabState(id: string, normalizedUrl: string): BrowserHostTabState {
  return {
    id,
    title: normalizedUrl,
    url: normalizedUrl,
    loading: false,
    canGoBack: false,
    canGoForward: false,
    faviconUrl: null,
  };
}

export class BrowserHostManager {
  private readonly adapter: BrowserHostAdapter;
  private readonly emitState: (state: BrowserHostState) => void;
  private readonly tabs = new Map<string, BrowserTabRecord>();
  private activeTabId: string | null = null;
  private attachedTabId: string | null = null;
  private viewportBounds: BrowserHostBounds | null = null;
  private visible = false;
  private controlMode: BrowserHostControlMode = "assistant";

  constructor(adapter: BrowserHostAdapter, emitState: (state: BrowserHostState) => void) {
    this.adapter = adapter;
    this.emitState = emitState;
  }

  getState(): BrowserHostState {
    return {
      visible: this.visible,
      controlMode: this.controlMode,
      activeTabId: this.activeTabId,
      tabs: Array.from(this.tabs.values()).map((record) => ({ ...record.state })),
    };
  }

  getPersistedState(): BrowserHostPersistedState {
    return {
      controlMode: this.controlMode,
      activeTabId: this.activeTabId,
      tabs: Array.from(this.tabs.values()).map((record) => ({
        id: record.state.id,
        url: record.state.url,
      })),
    };
  }

  setViewport(bounds: BrowserHostBounds | null, visible: boolean) {
    this.viewportBounds = bounds;
    this.visible = visible && bounds !== null && bounds.width > 0 && bounds.height > 0;
    if (!this.activeTabId && this.visible) {
      this.createTab();
    }
    this.syncAttachedView();
    this.emit();
  }

  setControlMode(mode: BrowserHostControlMode) {
    this.controlMode = mode;
    if (mode === "user") {
      this.getActiveRecord()?.view.webContents.focus();
    }
    this.emit();
  }

  createTab(url?: string | null, activate = true) {
    const normalizedUrl = normalizeUrl(url);
    const state = this.createTabRecord(normalizedUrl);
    if (activate) {
      this.activeTabId = state.id;
    }
    this.syncAttachedView();
    this.emit();
    return state.id;
  }

  restoreSession(snapshot: BrowserHostPersistedState | null | undefined) {
    for (const record of this.tabs.values()) {
      if (this.attachedTabId === record.state.id) {
        this.adapter.detachView(record.view);
      }
      record.view.webContents.destroy?.();
    }
    this.tabs.clear();
    this.activeTabId = null;
    this.attachedTabId = null;

    if (!snapshot) {
      this.controlMode = "assistant";
      this.emit();
      return;
    }

    this.controlMode = snapshot.controlMode;
    for (const persistedTab of snapshot.tabs) {
      const state = this.createTabRecord(persistedTab.url, persistedTab.id);
      if (snapshot.activeTabId === state.id) {
        this.activeTabId = state.id;
      }
    }
    if (!this.activeTabId) {
      this.activeTabId = this.tabs.keys().next().value ?? null;
    }
    this.syncAttachedView();
    this.emit();
  }

  private createTabRecord(url: string, id = makeTabId()) {
    const view = this.adapter.createView();
    const state = makeEmptyTabState(id, url);
    const record: BrowserTabRecord = { state, view };
    this.tabs.set(state.id, record);
    this.bindView(record);
    void record.view.webContents.loadURL(url);
    return state;
  }

  activateTab(tabId: string) {
    if (!this.tabs.has(tabId)) {
      return;
    }
    this.activeTabId = tabId;
    this.syncAttachedView();
    this.emit();
  }

  closeTab(tabId: string) {
    const record = this.tabs.get(tabId);
    if (!record) {
      return;
    }
    if (this.attachedTabId === tabId) {
      this.adapter.detachView(record.view);
      this.attachedTabId = null;
    }
    this.tabs.delete(tabId);
    record.view.webContents.destroy?.();
    if (this.activeTabId === tabId) {
      this.activeTabId = this.tabs.keys().next().value ?? null;
    }
    if (!this.activeTabId && this.visible) {
      this.createTab();
      return;
    }
    this.syncAttachedView();
    this.emit();
  }

  navigate(url: string) {
    const record = this.ensureActiveRecord();
    if (!record) {
      return;
    }
    const normalizedUrl = normalizeUrl(url);
    record.state.url = normalizedUrl;
    record.state.loading = true;
    void record.view.webContents.loadURL(normalizedUrl);
    this.emit();
  }

  goBack() {
    const record = this.getActiveRecord();
    if (!record?.state.canGoBack) {
      return;
    }
    record.view.webContents.goBack();
  }

  goForward() {
    const record = this.getActiveRecord();
    if (!record?.state.canGoForward) {
      return;
    }
    record.view.webContents.goForward();
  }

  reload() {
    this.getActiveRecord()?.view.webContents.reload();
  }

  getActiveWebContents(): BrowserHostWebContents | null {
    return this.getActiveRecord()?.view.webContents ?? null;
  }

  openExternal() {
    const url = this.getActiveRecord()?.state.url;
    if (!url) {
      return;
    }
    this.adapter.openExternal(url);
  }

  dispose() {
    for (const record of this.tabs.values()) {
      if (this.attachedTabId === record.state.id) {
        this.adapter.detachView(record.view);
      }
      record.view.webContents.destroy?.();
    }
    this.tabs.clear();
    this.activeTabId = null;
    this.attachedTabId = null;
  }

  private bindView(record: BrowserTabRecord) {
    const { view, state } = record;
    const refresh = () => {
      state.url = view.webContents.getURL() || state.url;
      state.title = view.webContents.getTitle() || state.url;
      state.canGoBack = view.webContents.canGoBack();
      state.canGoForward = view.webContents.canGoForward();
      this.emit();
    };
    view.webContents.on("did-start-loading", () => {
      state.loading = true;
      refresh();
    });
    view.webContents.on("did-stop-loading", () => {
      state.loading = false;
      refresh();
    });
    view.webContents.on("page-title-updated", (_event, title) => {
      if (typeof title === "string" && title.trim().length > 0) {
        state.title = title;
      }
      refresh();
    });
    view.webContents.on("did-navigate", (_event, url) => {
      if (typeof url === "string" && url.trim().length > 0) {
        state.url = url;
      }
      refresh();
    });
    view.webContents.on("did-navigate-in-page", (_event, url) => {
      if (typeof url === "string" && url.trim().length > 0) {
        state.url = url;
      }
      refresh();
    });
    view.webContents.on("page-favicon-updated", (_event, favicons) => {
      if (Array.isArray(favicons) && typeof favicons[0] === "string") {
        state.faviconUrl = favicons[0];
      }
      this.emit();
    });
    view.webContents.setWindowOpenHandler(({ url }) => {
      this.createTab(url, true);
      return { action: "deny" };
    });
  }

  private ensureActiveRecord(): BrowserTabRecord | null {
    const existing = this.getActiveRecord();
    if (existing) {
      return existing;
    }
    if (!this.visible) {
      return null;
    }
    const nextId = this.createTab();
    return this.tabs.get(nextId) ?? null;
  }

  private getActiveRecord(): BrowserTabRecord | null {
    if (!this.activeTabId) {
      return null;
    }
    return this.tabs.get(this.activeTabId) ?? null;
  }

  private syncAttachedView() {
    if (!this.visible || !this.viewportBounds || !this.activeTabId) {
      if (this.attachedTabId) {
        const current = this.tabs.get(this.attachedTabId);
        if (current) {
          this.adapter.detachView(current.view);
        }
        this.attachedTabId = null;
      }
      return;
    }

    const next = this.tabs.get(this.activeTabId);
    if (!next) {
      return;
    }

    if (this.attachedTabId && this.attachedTabId !== this.activeTabId) {
      const current = this.tabs.get(this.attachedTabId);
      if (current) {
        this.adapter.detachView(current.view);
      }
      this.attachedTabId = null;
    }

    if (this.attachedTabId !== this.activeTabId) {
      this.adapter.attachView(next.view);
      this.attachedTabId = this.activeTabId;
    }

    next.view.setBounds(this.viewportBounds);
  }

  private emit() {
    this.emitState(this.getState());
  }
}
