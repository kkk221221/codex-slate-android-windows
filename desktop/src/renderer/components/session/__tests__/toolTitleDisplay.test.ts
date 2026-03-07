import { describe, expect, it } from "vitest";
import { describeCommandInvocation, formatToolDisplayTitle } from "../toolTitleDisplay";

describe("toolTitleDisplay", () => {
  it("unwraps PowerShell command invocations to the inner command", () => {
    const display = describeCommandInvocation(
      "\"C:\\WINDOWS\\System32\\WindowsPowerShell\\v1.0\\powershell.exe\" -Command 'Get-Content -Raw about_codex.html'",
    );

    expect(display.displayCommand).toBe("Get-Content -Raw about_codex.html");
    expect(display.shell).toBe("powershell");
    expect(display.wrapped).toBe(true);
  });

  it("unwraps cmd.exe and bash command wrappers", () => {
    expect(describeCommandInvocation("cmd.exe /d /s /c \"type package.json\"").displayCommand).toBe("type package.json");
    expect(describeCommandInvocation("bash -lc 'cat package.json'").displayCommand).toBe("cat package.json");
  });

  it("keeps encoded PowerShell commands raw instead of guessing", () => {
    const display = describeCommandInvocation("pwsh -EncodedCommand ZABpAHIA");

    expect(display.displayCommand).toBe("pwsh -EncodedCommand ZABpAHIA");
    expect(display.wrapped).toBe(false);
  });

  it("formats command tool titles with the simplified display command", () => {
    const display = formatToolDisplayTitle(
      "command: \"C:\\WINDOWS\\System32\\WindowsPowerShell\\v1.0\\powershell.exe\" -Command 'Get-Content -Raw about_codex_retry2.html'",
    );

    expect(display).toEqual({
      text: "Get-Content -Raw about_codex_retry2.html",
      mono: true,
    });
  });
});
