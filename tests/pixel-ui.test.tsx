import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PixelButton, PixelChoiceTile, PixelDialog, PixelPanel } from "@/src/components/pixel-ui";

afterEach(cleanup);

describe("pixel UI primitives", () => {
  it("renders panel HUD labels and dialog semantics", () => {
    render(<><PixelPanel hudTitle="MISSION" hudMeta="01 / 03">内容</PixelPanel><PixelDialog labelledBy="dialog-title" hudTitle="CHECK" hudMeta="READY" actions={<PixelButton variant="primary">确认</PixelButton>}><h2 id="dialog-title">条件确认</h2></PixelDialog></>);
    expect(screen.getByText("MISSION")).toBeInTheDocument();
    expect(screen.getByText("01 / 03")).toBeInTheDocument();
    expect(screen.getByRole("dialog", { name: "条件确认" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "确认" })).toHaveClass("btn-primary");
  });

  it("supports selected, disabled and pressed button states", () => {
    const click = vi.fn();
    render(<><PixelChoiceTile selected onClick={click}>已选择</PixelChoiceTile><PixelButton variant="danger" disabled>清空</PixelButton></>);
    const selected = screen.getByRole("button", { name: "已选择" });
    expect(selected).toHaveClass("option-card", "selected");
    expect(selected).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(selected);
    expect(click).toHaveBeenCalledOnce();
    expect(screen.getByRole("button", { name: "清空" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "清空" })).toHaveClass("btn-danger");
  });

  it("locks page scroll, traps focus and supports Escape close", async () => {
    const close = vi.fn();
    const trigger = document.createElement("button");
    trigger.textContent = "打开弹窗";
    document.body.append(trigger);
    trigger.focus();
    const { unmount } = render(<PixelDialog labelledBy="focus-title" hudTitle="CHECK" hudMeta="KEYBOARD" onClose={close} actions={<><PixelButton>返回</PixelButton><PixelButton variant="primary">确认</PixelButton></>}><h2 id="focus-title">键盘检查</h2></PixelDialog>);

    expect(document.body.style.overflow).toBe("hidden");
    await waitFor(() => expect(screen.getByRole("button", { name: "返回" })).toHaveFocus());
    screen.getByRole("button", { name: "确认" }).focus();
    fireEvent.keyDown(document, { key: "Tab" });
    expect(screen.getByRole("button", { name: "返回" })).toHaveFocus();
    fireEvent.keyDown(document, { key: "Escape" });
    expect(close).toHaveBeenCalledOnce();

    unmount();
    expect(document.body.style.overflow).toBe("");
    expect(trigger).toHaveFocus();
    trigger.remove();
  });
});
