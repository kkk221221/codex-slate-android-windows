import { act, renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { useDomainSaveHotkey } from "../../ui/settings/useDomainSaveHotkey";

describe("useDomainSaveHotkey", () => {
  it("fires callback on Cmd/Ctrl+S", () => {
    const onSave = vi.fn();

    renderHook(() => useDomainSaveHotkey(onSave, { enabled: true }));

    act(() => {
      const event = new KeyboardEvent("keydown", { key: "s", ctrlKey: true, bubbles: true });
      window.dispatchEvent(event);
    });

    expect(onSave).toHaveBeenCalledTimes(1);
  });

  it("does not fire when disabled", () => {
    const onSave = vi.fn();

    renderHook(() => useDomainSaveHotkey(onSave, { enabled: false }));

    act(() => {
      const event = new KeyboardEvent("keydown", { key: "s", metaKey: true, bubbles: true });
      window.dispatchEvent(event);
    });

    expect(onSave).not.toHaveBeenCalled();
  });
});
