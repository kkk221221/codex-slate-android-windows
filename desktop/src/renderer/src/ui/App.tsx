import React, { useEffect, useMemo, useState } from "react";
import type { ThreadStartParams } from "../../../protocol/v2/ThreadStartParams";
import type { TurnStartParams } from "../../../protocol/v2/TurnStartParams";
import type { UserInput } from "../../../protocol/v2/UserInput";
import type {
  CodexDesktopApi,
  InitializeClientInfo,
} from "../../../shared/appserver";

declare global {
  interface Window {
    codex: CodexDesktopApi;
  }
}

type LogLine = { t: number; kind: "sys" | "evt" | "err"; text: string };

export function App() {
  const [ready, setReady] = useState(false);
  const [log, setLog] = useState<LogLine[]>([]);
  const [prompt, setPrompt] = useState("explain this codebase to me");

  const push = (kind: LogLine["kind"], text: string) =>
    setLog((prev) => [...prev, { t: Date.now(), kind, text }]);

  useEffect(() => {
    const off = window.codex.onNotification((n) => {
      push("evt", `${n.method}`);
    });
    return off;
  }, []);

  const clientInfo = useMemo<InitializeClientInfo>(
    () => ({ name: "codex-full-desktop", title: "codex-full", version: "0.1.0" }),
    [],
  );

  async function initialize() {
    try {
      push("sys", "initialize -> initialized");
      await window.codex.initialize(clientInfo);
      setReady(true);
    } catch (e: unknown) {
      push("err", `initialize failed: ${JSON.stringify(e)}`);
    }
  }

  async function runTurn() {
    try {
      push("sys", "thread/start (ephemeral)");
      const threadStartParams: ThreadStartParams = {
        ephemeral: true,
        experimentalRawEvents: false,
        persistExtendedHistory: false,
      };
      const threadStart = await window.codex.request("thread/start", threadStartParams);
      const threadId = threadStart?.thread?.id;
      if (!threadId) throw new Error("thread/start missing thread.id");
      push("sys", `turn/start: ${threadId}`);
      const input: UserInput = {
        type: "text",
        text: prompt,
        text_elements: [],
      };
      const turnStartParams: TurnStartParams = {
        threadId,
        input: [input],
      };
      await window.codex.request("turn/start", turnStartParams);
    } catch (e: unknown) {
      const message = e instanceof Error ? e.message : JSON.stringify(e);
      push("err", `turn failed: ${message}`);
    }
  }

  return (
    <div className="shell">
      <header className="top">
        <div className="brand">
          <div className="sigil" aria-hidden />
          <div className="title">
            <div className="kicker">codex-full</div>
            <div className="h1">Desktop Scaffold</div>
          </div>
        </div>
        <div className="actions">
          <button className="btn" onClick={initialize} disabled={ready}>
            {ready ? "Initialized" : "Initialize"}
          </button>
          <button className="btn btnPrimary" onClick={runTurn} disabled={!ready}>
            Run Turn
          </button>
        </div>
      </header>

      <main className="main">
        <section className="panel">
          <div className="panelHead">Prompt</div>
          <textarea
            className="prompt"
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            spellCheck={false}
          />
          <div className="hint">
            Uses `codex app-server` over stdio JSONL. This is an MVP scaffold.
          </div>
        </section>

        <section className="panel">
          <div className="panelHead">Events</div>
          <div className="log" role="log" aria-live="polite">
            {log.map((l) => (
              <div key={l.t + l.kind + l.text} className={`line line-${l.kind}`}>
                <span className="ts">{new Date(l.t).toLocaleTimeString()}</span>
                <span className="msg">{l.text}</span>
              </div>
            ))}
          </div>
        </section>
      </main>
    </div>
  );
}
