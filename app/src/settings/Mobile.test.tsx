// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, waitFor } from "@testing-library/react";
import { setLanguage } from "../i18n";
import { api, type MobileSettings } from "../api";
import { Mobile } from "./Mobile";

const off: MobileSettings = { enabled: false, tailnet_host: "", serve_command: "tailscale serve --bg 7420", last_remote_at: null };
const on: MobileSettings = { ...off, enabled: true, tailnet_host: "mac.tail1234.ts.net", last_remote_at: "2026-01-02T10:00:00Z" };

beforeEach(() => setLanguage("en"));
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("Mobile", () => {
  it("shows the tailnet name, the switch, the command and the last remote request", async () => {
    vi.spyOn(api, "mobile").mockResolvedValue(on);
    const { findByDisplayValue, getByText, getByRole } = render(<Mobile />);
    await findByDisplayValue("mac.tail1234.ts.net");
    expect(getByRole("button", { name: /Mobile access/ }).getAttribute("aria-pressed")).toBe("true");
    expect(getByText("tailscale serve --bg 7420")).toBeTruthy();
    expect(getByText(/Last remote request/)).toBeTruthy();
  });

  it("says there was no remote request yet", async () => {
    vi.spyOn(api, "mobile").mockResolvedValue(off);
    const { findByText } = render(<Mobile />);
    await findByText("No remote request yet");
  });

  it("turns it on with the typed name", async () => {
    vi.spyOn(api, "mobile").mockResolvedValue(off);
    const put = vi.spyOn(api, "setMobile").mockResolvedValue({ ...on, last_remote_at: null });
    const { findByLabelText, getByRole } = render(<Mobile />);
    const input = await findByLabelText("Tailnet name");
    fireEvent.change(input, { target: { value: "mac.tail1234.ts.net" } });
    fireEvent.click(getByRole("button", { name: /Mobile access/ }));
    await waitFor(() => expect(put).toHaveBeenCalledWith({ enabled: true, tailnet_host: "mac.tail1234.ts.net" }));
    await waitFor(() => expect(getByRole("button", { name: /Mobile access/ }).getAttribute("aria-pressed")).toBe("true"));
  });

  it("shows the daemon's refusal and keeps the switch off", async () => {
    vi.spyOn(api, "mobile").mockResolvedValue(off);
    vi.spyOn(api, "setMobile").mockRejectedValue(new Error("not a tailnet name"));
    const { findByLabelText, getByRole, findByText } = render(<Mobile />);
    await findByLabelText("Tailnet name");
    fireEvent.click(getByRole("button", { name: /Mobile access/ }));
    await findByText("not a tailnet name");
    expect(getByRole("button", { name: /Mobile access/ }).getAttribute("aria-pressed")).toBe("false");
  });

  it("renders with a null tailnet name and sends it trimmed when turning on", async () => {
    vi.spyOn(api, "mobile").mockResolvedValue({ ...off, tailnet_host: null });
    const put = vi.spyOn(api, "setMobile").mockResolvedValue({ ...on, last_remote_at: null });
    const { findByLabelText, getByRole } = render(<Mobile />);
    const input = (await findByLabelText("Tailnet name")) as HTMLInputElement;
    expect(input.value).toBe("");
    fireEvent.click(getByRole("button", { name: /Mobile access/ }));
    await waitFor(() => expect(put).toHaveBeenCalledWith({ enabled: true, tailnet_host: "" }));
  });

  it("does not resave on blur when the name is null and the field is empty", async () => {
    vi.spyOn(api, "mobile").mockResolvedValue({ ...off, enabled: true, tailnet_host: null });
    const put = vi.spyOn(api, "setMobile").mockResolvedValue(on);
    const { findByLabelText } = render(<Mobile />);
    fireEvent.blur(await findByLabelText("Tailnet name"));
    expect(put).not.toHaveBeenCalled();
  });

  it("copies the serve command", async () => {
    vi.spyOn(api, "mobile").mockResolvedValue(on);
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    const { findByText } = render(<Mobile />);
    fireEvent.click(await findByText("Copy"));
    expect(writeText).toHaveBeenCalledWith("tailscale serve --bg 7420");
  });
});
