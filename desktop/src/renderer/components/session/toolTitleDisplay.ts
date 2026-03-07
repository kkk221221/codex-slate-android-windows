export type ToolTitleDisplay = {
  text: string;
  mono: boolean;
};

export type CommandInvocationDisplay = {
  rawCommand: string;
  displayCommand: string;
  shell: string | null;
  wrapped: boolean;
};

function stripOnePairOfQuotes(value: string): string {
  const trimmed = value.trim();
  if (trimmed.length < 2) {
    return trimmed;
  }
  const first = trimmed[0];
  const last = trimmed[trimmed.length - 1];
  if ((first === '"' && last === '"') || (first === "'" && last === "'")) {
    return trimmed.slice(1, -1).trim();
  }
  return trimmed;
}

function firstToken(command: string): string {
  const trimmed = command.trim();
  const match = /^(?:"([^"]+)"|'([^']+)'|(\S+))/.exec(trimmed);
  return (match?.[1] ?? match?.[2] ?? match?.[3] ?? trimmed).trim();
}

function basenameLower(token: string): string {
  const normalized = stripOnePairOfQuotes(token);
  const parts = normalized.split(/[\\/]/);
  return (parts[parts.length - 1] ?? normalized).toLowerCase();
}

function extractTrailingPayload(command: string, pattern: RegExp): string | null {
  const match = pattern.exec(command);
  if (!match?.[1]) {
    return null;
  }
  return stripOnePairOfQuotes(match[1]);
}

function collapseWhitespace(value: string): string {
  return value.replace(/\s+/g, " ").trim();
}

function stripPowershellWrapper(value: string): string {
  const trimmed = value.trim();
  if (/^&\s*\{[\s\S]*\}$/.test(trimmed)) {
    return trimmed.replace(/^&\s*\{/, "").replace(/\}$/, "").trim();
  }
  return trimmed;
}

export function describeCommandInvocation(rawCommand: string): CommandInvocationDisplay {
  const normalizedRaw = rawCommand.trim();
  const executable = basenameLower(firstToken(normalizedRaw));

  if (/^(powershell|powershell\.exe|pwsh|pwsh\.exe)$/.test(executable)) {
    if (/(?:^|\s)-(?:encodedcommand|enc)\s+/i.test(normalizedRaw)) {
      return {
        rawCommand: normalizedRaw,
        displayCommand: normalizedRaw,
        shell: "powershell",
        wrapped: false,
      };
    }

    const payload = extractTrailingPayload(normalizedRaw, /(?:^|\s)-(?:command|c)\s+([\s\S]+)$/i);
    if (payload) {
      const displayCommand = collapseWhitespace(stripPowershellWrapper(payload));
      return {
        rawCommand: normalizedRaw,
        displayCommand: displayCommand || normalizedRaw,
        shell: "powershell",
        wrapped: displayCommand.length > 0 && displayCommand !== normalizedRaw,
      };
    }
  }

  if (/^(cmd|cmd\.exe)$/.test(executable)) {
    const payload = extractTrailingPayload(normalizedRaw, /(?:^|\s)\/(?:c|k)\s+([\s\S]+)$/i);
    if (payload) {
      const displayCommand = collapseWhitespace(payload);
      return {
        rawCommand: normalizedRaw,
        displayCommand: displayCommand || normalizedRaw,
        shell: "cmd",
        wrapped: displayCommand.length > 0 && displayCommand !== normalizedRaw,
      };
    }
  }

  if (/^(bash|sh|zsh)$/.test(executable)) {
    const payload =
      extractTrailingPayload(normalizedRaw, /(?:^|\s)-(?:lc|c)\s+([\s\S]+)$/i) ??
      extractTrailingPayload(normalizedRaw, /(?:^|\s)--command\s+([\s\S]+)$/i);
    if (payload) {
      const displayCommand = collapseWhitespace(payload);
      return {
        rawCommand: normalizedRaw,
        displayCommand: displayCommand || normalizedRaw,
        shell: executable.replace(/\.exe$/, ""),
        wrapped: displayCommand.length > 0 && displayCommand !== normalizedRaw,
      };
    }
  }

  return {
    rawCommand: normalizedRaw,
    displayCommand: normalizedRaw,
    shell: null,
    wrapped: false,
  };
}

export function formatToolDisplayTitle(rawTitle: string): ToolTitleDisplay {
  const title = rawTitle.trim();

  if (title.startsWith("command:")) {
    return {
      text: describeCommandInvocation(title.replace(/^command:\s*/, "")).displayCommand,
      mono: true,
    };
  }

  if (title.startsWith("mcp:")) {
    return { text: title.replace(/^mcp:\s*/, "MCP "), mono: false };
  }

  if (title.startsWith("tool:")) {
    return { text: title.replace(/^tool:\s*/, "Tool "), mono: false };
  }

  if (title.startsWith("web search:")) {
    return { text: title.replace(/^web search:\s*/, "Web search "), mono: false };
  }

  if (title.startsWith("collab:")) {
    return { text: title.replace(/^collab:\s*/, "Collab "), mono: false };
  }

  if (title.startsWith("file change")) {
    return { text: "File change", mono: false };
  }

  return { text: title || "Tool activity", mono: false };
}
