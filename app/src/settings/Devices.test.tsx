// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, waitFor } from "@testing-library/react";
import { setLanguage } from "../i18n";
import { api, type Device } from "../api";
import { Devices } from "./Devices";
import { encodeQr, reedSolomon } from "./qr";

const phone: Device = {
  id: "d1", name: "iPhone de Ana", created_at: "2026-01-01T10:00:00Z", last_seen_at: null, expires_at: "2026-04-01T10:00:00Z",
};

beforeEach(() => setLanguage("en"));
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("Devices", () => {
  it("lists devices with paired and last seen", async () => {
    vi.spyOn(api, "listDevices").mockResolvedValue([phone, { ...phone, id: "d2", name: "Pixel", last_seen_at: "2026-01-02T10:00:00Z" }]);
    const { findByText, getAllByText } = render(<Devices />);
    await findByText(/iPhone de Ana/);
    expect(getAllByText(/Paired/).length).toBe(2);
    expect(getAllByText(/Not connected yet/).length).toBe(1);
    expect(getAllByText(/Last seen/).length).toBe(1);
  });

  it("revokes only after the confirmation", async () => {
    const list = vi.spyOn(api, "listDevices").mockResolvedValueOnce([phone]).mockResolvedValue([]);
    const revoke = vi.spyOn(api, "revokeDevice").mockResolvedValue(null);
    const { findByText, getByRole, getByText } = render(<Devices />);
    await findByText(/iPhone de Ana/);
    fireEvent.click(getByText("Revoke"));
    expect(revoke).not.toHaveBeenCalled();
    fireEvent.click(getByRole("dialog").querySelector(".btn-danger") as HTMLElement);
    await waitFor(() => expect(revoke).toHaveBeenCalledWith("d1"));
    await waitFor(() => expect(list).toHaveBeenCalledTimes(2));
  });

  it("cancelling the confirmation keeps the device", async () => {
    vi.spyOn(api, "listDevices").mockResolvedValue([phone]);
    const revoke = vi.spyOn(api, "revokeDevice").mockResolvedValue(null);
    const { findByText, getByText, queryByRole } = render(<Devices />);
    await findByText(/iPhone de Ana/);
    fireEvent.click(getByText("Revoke"));
    fireEvent.click(getByText("Cancel"));
    expect(queryByRole("dialog")).toBeNull();
    expect(revoke).not.toHaveBeenCalled();
  });

  it("pairing shows a QR, the code and a 5-minute countdown", async () => {
    vi.spyOn(api, "listDevices").mockResolvedValue([]);
    vi.useFakeTimers({ toFake: ["Date", "setInterval", "clearInterval"] });
    const now = Date.now();
    vi.spyOn(api, "startPairing").mockResolvedValue({
      code: "123456", qr_url: "http://mac.tail.ts.net/m/#s=abcdef", expires_at: new Date(now + 5 * 60_000).toISOString(),
    });
    const { findByText, getByText, getByRole, container } = render(<Devices />);
    fireEvent.click(await findByText("Pair a phone"));
    await findByText("123456");
    expect(getByRole("img").querySelector("path")?.getAttribute("d")).toBeTruthy();
    expect(getByRole("timer").textContent).toContain("5:00");
    act(() => void vi.advanceTimersByTime(61_000));
    await waitFor(() => expect(getByRole("timer").textContent).toContain("3:59"));
    act(() => void vi.advanceTimersByTime(5 * 60_000));
    await findByText("The code has expired.");
    expect(getByText("New code")).toBeTruthy();
    expect(container.textContent).not.toContain("123456");
  });

  it("shows an error when the daemon refuses", async () => {
    vi.spyOn(api, "listDevices").mockRejectedValue(new Error("boom"));
    const { findByText } = render(<Devices />);
    await findByText("boom");
  });
});

describe("qr", () => {
  it("reed-solomon matches the standard's HELLO WORLD example", () => {
    const data = [32, 91, 11, 120, 209, 114, 220, 77, 67, 64, 236, 17, 236, 17, 236, 17];
    expect(reedSolomon(data, 10)).toEqual([196, 35, 39, 119, 235, 215, 231, 226, 93, 23]);
  });

  it("encodes to the right size with finder patterns", () => {
    const m = encodeQr("hello");
    expect(m.length).toBe(21);
    for (const [x, y] of [[0, 0], [14, 0], [0, 14]]) {
      expect(m[y][x]).toBe(true);
      expect(m[y + 3][x + 3]).toBe(true);
      expect(m[y + 1][x + 1]).toBe(false);
    }
    expect(m[13][8]).toBe(true); // the always-dark module
  });

  it("grows with the text and refuses what does not fit", () => {
    expect(encodeQr("x".repeat(100)).length).toBe(17 + 4 * 6);
    expect(encodeQr("x".repeat(213)).length).toBe(17 + 4 * 10);
    expect(() => encodeQr("x".repeat(214))).toThrow();
  });
});
