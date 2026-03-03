import { afterEach, describe, expect, it } from "vitest";
import { isEscapeBackBlockedTarget } from "../../ui/settings/useEscapeBackGuard";

afterEach(() => {
  document.body.innerHTML = "";
});

describe("isEscapeBackBlockedTarget", () => {
  it("blocks escape-back when target is input, textarea or contenteditable", () => {
    const input = document.createElement("input");
    const textarea = document.createElement("textarea");
    const editable = document.createElement("div");
    editable.setAttribute("contenteditable", "true");
    document.body.append(input, textarea, editable);

    expect(isEscapeBackBlockedTarget(input)).toBe(true);
    expect(isEscapeBackBlockedTarget(textarea)).toBe(true);
    expect(isEscapeBackBlockedTarget(editable)).toBe(true);
  });

  it("blocks escape-back inside dialog subtree", () => {
    const dialog = document.createElement("dialog");
    const button = document.createElement("button");
    dialog.appendChild(button);
    document.body.appendChild(dialog);

    expect(isEscapeBackBlockedTarget(button)).toBe(true);
  });

  it("blocks escape-back when active element is editable", () => {
    const input = document.createElement("input");
    document.body.appendChild(input);
    input.focus();

    expect(isEscapeBackBlockedTarget(window)).toBe(true);
  });

  it("allows escape-back for non-whitelisted target", () => {
    const normalDiv = document.createElement("div");
    document.body.appendChild(normalDiv);

    expect(isEscapeBackBlockedTarget(normalDiv)).toBe(false);
  });
});
