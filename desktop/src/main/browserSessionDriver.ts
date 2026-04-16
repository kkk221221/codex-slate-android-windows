import type {
  BrowserSessionActionResult,
  BrowserSessionCommand,
  BrowserSessionCommandResult,
  BrowserSessionInteractiveElement,
  BrowserSessionSnapshot,
  BrowserSessionWaitResult,
} from "../shared/browserSession";
import type { BrowserHostWebContents } from "./browserHost";

const CDP_VERSION = "1.3";
const DEFAULT_WAIT_TIMEOUT_MS = 10_000;
const DEFAULT_ELEMENT_LIMIT = 40;

function trimText(value: unknown, limit: number): string {
  if (typeof value !== "string") {
    return "";
  }
  const normalized = value.replace(/\s+/g, " ").trim();
  if (normalized.length <= limit) {
    return normalized;
  }
  return `${normalized.slice(0, Math.max(0, limit - 3))}...`;
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

interface RuntimeEvaluateResponse {
  result?: {
    value?: unknown;
  };
  exceptionDetails?: {
    text?: string;
  };
}

export class DesktopCdpBrowserSessionDriver {
  private readonly getActiveWebContents: () => BrowserHostWebContents | null;

  constructor(getActiveWebContents: () => BrowserHostWebContents | null) {
    this.getActiveWebContents = getActiveWebContents;
  }

  async run(command: BrowserSessionCommand): Promise<BrowserSessionCommandResult> {
    switch (command.type) {
      case "snapshot":
        return await this.snapshot(command.includeHtml === true, command.includeScreenshot === true);
      case "listInteractiveElements":
        return await this.listInteractiveElements(command.limit);
      case "click":
        return await this.click(command.selector);
      case "type":
        return await this.type(command.selector, command.text, command.clear !== false, command.submit === true);
      case "pressKey":
        return await this.pressKey(command.key);
      case "waitFor":
        return await this.waitFor(command.selector ?? null, command.text ?? null, command.timeoutMs);
      case "scroll":
        return await this.scroll(command.selector ?? null, command.x, command.y);
      default:
        throw new Error(`Unsupported browser session command: ${String((command as { type?: unknown }).type)}`);
    }
  }

  private getTarget(): BrowserHostWebContents {
    const target = this.getActiveWebContents();
    if (!target || target.isDestroyed()) {
      throw new Error("No active browser tab is available");
    }
    return target;
  }

  private ensureDebugger(target: BrowserHostWebContents) {
    const bridge = target.debugger;
    if (!bridge) {
      throw new Error("Browser debugger is unavailable for the active tab");
    }
    if (!bridge.isAttached()) {
      bridge.attach(CDP_VERSION);
    }
    return bridge;
  }

  private async evaluateValue<T>(expression: string): Promise<T> {
    const target = this.getTarget();
    const bridge = this.ensureDebugger(target);
    const response = (await bridge.sendCommand("Runtime.evaluate", {
      expression,
      returnByValue: true,
      awaitPromise: true,
    })) as RuntimeEvaluateResponse;
    if (response.exceptionDetails) {
      throw new Error(response.exceptionDetails.text || "Browser session evaluation failed");
    }
    return (response.result?.value as T) ?? (undefined as T);
  }

  private async captureScreenshotDataUrl(): Promise<string | null> {
    const target = this.getTarget();
    const bridge = this.ensureDebugger(target);
    const response = asRecord(await bridge.sendCommand("Page.captureScreenshot", { format: "png" }));
    const data = typeof response?.data === "string" ? response.data : null;
    return data ? `data:image/png;base64,${data}` : null;
  }

  private async readActionResult(): Promise<BrowserSessionActionResult> {
    const value = await this.evaluateValue<{ url?: unknown; title?: unknown }>(`(() => ({
      url: window.location.href,
      title: document.title || window.location.href,
    }))()`);
    return {
      ok: true,
      url: typeof value?.url === "string" ? value.url : "",
      title: typeof value?.title === "string" ? value.title : "",
    };
  }

  private async snapshot(includeHtml: boolean, includeScreenshot: boolean): Promise<BrowserSessionSnapshot> {
    const snapshot = await this.evaluateValue<{
      url?: unknown;
      title?: unknown;
      readyState?: unknown;
      textExcerpt?: unknown;
      htmlExcerpt?: unknown;
    }>(`(() => {
      const body = document.body;
      return {
        url: window.location.href,
        title: document.title || window.location.href,
        readyState: document.readyState,
        textExcerpt: body ? (body.innerText || "").slice(0, 4000) : "",
        htmlExcerpt: ${includeHtml ? "document.documentElement.outerHTML.slice(0, 8000)" : "null"},
      };
    })()`);
    return {
      url: typeof snapshot?.url === "string" ? snapshot.url : "",
      title: typeof snapshot?.title === "string" ? snapshot.title : "",
      readyState: typeof snapshot?.readyState === "string" ? snapshot.readyState : "unknown",
      textExcerpt: trimText(snapshot?.textExcerpt, 4000),
      htmlExcerpt: typeof snapshot?.htmlExcerpt === "string" ? snapshot.htmlExcerpt : null,
      screenshotDataUrl: includeScreenshot ? await this.captureScreenshotDataUrl() : null,
    };
  }

  private async listInteractiveElements(limit?: number): Promise<BrowserSessionInteractiveElement[]> {
    const maxItems = Number.isFinite(limit) ? Math.max(1, Math.min(100, Math.floor(limit as number))) : DEFAULT_ELEMENT_LIMIT;
    const result = await this.evaluateValue<Array<Record<string, unknown>>>(`(() => {
      const candidates = Array.from(document.querySelectorAll('a,button,input,textarea,select,[role="button"],[tabindex]'));
      const buildSelector = (element) => {
        if (element.id) return '#' + CSS.escape(element.id);
        const name = element.getAttribute('name');
        if (name) return element.tagName.toLowerCase() + '[name="' + name.replace(/"/g, '\\\\"') + '"]';
        const dataTestId = element.getAttribute('data-testid');
        if (dataTestId) return element.tagName.toLowerCase() + '[data-testid="' + dataTestId.replace(/"/g, '\\\\"') + '"]';
        const parts = [];
        let node = element;
        while (node && node.nodeType === Node.ELEMENT_NODE && parts.length < 4) {
          let part = node.tagName.toLowerCase();
          const parent = node.parentElement;
          if (parent) {
            const siblings = Array.from(parent.children).filter((child) => child.tagName === node.tagName);
            if (siblings.length > 1) {
              part += ':nth-of-type(' + (siblings.indexOf(node) + 1) + ')';
            }
          }
          parts.unshift(part);
          node = parent;
        }
        return parts.join(' > ');
      };
      return candidates
        .filter((element) => {
          const rect = element.getBoundingClientRect();
          return rect.width > 0 && rect.height > 0;
        })
        .slice(0, ${maxItems})
        .map((element) => ({
          selector: buildSelector(element),
          role: element.getAttribute('role'),
          tagName: element.tagName.toLowerCase(),
          text: (element.innerText || element.getAttribute('aria-label') || element.getAttribute('value') || '').trim().slice(0, 160),
          type: element instanceof HTMLInputElement ? element.type : null,
          href: element instanceof HTMLAnchorElement ? element.href : null,
          disabled: 'disabled' in element ? Boolean(element.disabled) : false,
        }));
    })()`);
    return (Array.isArray(result) ? result : []).map((entry) => ({
      selector: typeof entry.selector === "string" ? entry.selector : "",
      role: typeof entry.role === "string" ? entry.role : null,
      tagName: typeof entry.tagName === "string" ? entry.tagName : "unknown",
      text: trimText(entry.text, 160),
      type: typeof entry.type === "string" ? entry.type : null,
      href: typeof entry.href === "string" ? entry.href : null,
      disabled: entry.disabled === true,
    }));
  }

  private async click(selector: string): Promise<BrowserSessionActionResult> {
    const success = await this.evaluateValue<boolean>(`(() => {
      const element = document.querySelector(${JSON.stringify(selector)});
      if (!(element instanceof HTMLElement)) {
        throw new Error('Element not found for selector: ' + ${JSON.stringify(selector)});
      }
      element.scrollIntoView({ block: 'center', inline: 'center', behavior: 'instant' });
      element.click();
      return true;
    })()`);
    if (!success) {
      throw new Error(`Failed to click selector: ${selector}`);
    }
    return await this.readActionResult();
  }

  private async type(
    selector: string,
    text: string,
    clear: boolean,
    submit: boolean,
  ): Promise<BrowserSessionActionResult> {
    const success = await this.evaluateValue<boolean>(`(() => {
      const element = document.querySelector(${JSON.stringify(selector)});
      if (!(element instanceof HTMLInputElement || element instanceof HTMLTextAreaElement || element instanceof HTMLElement)) {
        throw new Error('Element not found for selector: ' + ${JSON.stringify(selector)});
      }
      element.scrollIntoView({ block: 'center', inline: 'center', behavior: 'instant' });
      element.focus();
      if (element instanceof HTMLInputElement || element instanceof HTMLTextAreaElement) {
        const nextValue = ${clear ? '""' : '(element.value || "")'} + ${JSON.stringify(text)};
        element.value = nextValue;
        element.dispatchEvent(new Event('input', { bubbles: true }));
        element.dispatchEvent(new Event('change', { bubbles: true }));
        if (${submit}) {
          const form = element.form;
          if (form) {
            form.requestSubmit?.();
          } else {
            element.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
            element.dispatchEvent(new KeyboardEvent('keyup', { key: 'Enter', bubbles: true }));
          }
        }
        return true;
      }
      element.textContent = ${JSON.stringify(text)};
      element.dispatchEvent(new Event('input', { bubbles: true }));
      return true;
    })()`);
    if (!success) {
      throw new Error(`Failed to type into selector: ${selector}`);
    }
    return await this.readActionResult();
  }

  private async pressKey(key: string): Promise<BrowserSessionActionResult> {
    const target = this.getTarget();
    const bridge = this.ensureDebugger(target);
    const text = key.length === 1 ? key : undefined;
    await bridge.sendCommand("Input.dispatchKeyEvent", {
      type: "keyDown",
      key,
      text,
      unmodifiedText: text,
    });
    await bridge.sendCommand("Input.dispatchKeyEvent", {
      type: "keyUp",
      key,
      text,
      unmodifiedText: text,
    });
    return await this.readActionResult();
  }

  private async waitFor(
    selector: string | null,
    text: string | null,
    timeoutMs?: number,
  ): Promise<BrowserSessionWaitResult> {
    const deadline =
      Date.now() +
      (Number.isFinite(timeoutMs) ? Math.max(100, Math.floor(timeoutMs as number)) : DEFAULT_WAIT_TIMEOUT_MS);
    while (Date.now() < deadline) {
      const result = await this.evaluateValue<boolean>(`(() => {
        const selectorMatch = ${selector ? `Boolean(document.querySelector(${JSON.stringify(selector)}))` : "true"};
        const textMatch = ${text ? `document.body?.innerText?.includes(${JSON.stringify(text)}) ?? false` : "true"};
        return selectorMatch && textMatch;
      })()`);
      if (result) {
        return {
          matched: true,
          selector,
          text,
        };
      }
      await new Promise((resolve) => setTimeout(resolve, 150));
    }
    return {
      matched: false,
      selector,
      text,
    };
  }

  private async scroll(selector: string | null, x?: number, y?: number): Promise<BrowserSessionActionResult> {
    if (selector) {
      await this.evaluateValue<boolean>(`(() => {
        const element = document.querySelector(${JSON.stringify(selector)});
        if (!(element instanceof HTMLElement)) {
          throw new Error('Element not found for selector: ' + ${JSON.stringify(selector)});
        }
        element.scrollIntoView({ block: 'center', inline: 'center', behavior: 'instant' });
        return true;
      })()`);
      return await this.readActionResult();
    }
    await this.evaluateValue<boolean>(`(() => {
      window.scrollBy(${Number.isFinite(x) ? Math.round(x as number) : 0}, ${Number.isFinite(y) ? Math.round(y as number) : 0});
      return true;
    })()`);
    return await this.readActionResult();
  }
}
