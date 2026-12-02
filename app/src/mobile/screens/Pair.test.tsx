// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { ApiError, api } from "../../api";
import { setLanguage } from "../../i18n";
import { getToken } from "../auth";
import { Pair } from "./Pair";

beforeEach(() => {
  setLanguage("en");
  localStorage.clear();
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const type = (label: RegExp, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });

describe("Pair", () => {
  it("needs a 6-digit code and a name", () => {
    render(<Pair onPaired={() => {}} />);
    const btn = screen.getByRole("button", { name: "Pair" }) as HTMLButtonElement;
    expect(btn.disabled).toBe(true);
    type(/^Code/, "12a3456");
    expect((screen.getByLabelText(/^Code/) as HTMLInputElement).value).toBe("123456");
    expect(btn.disabled).toBe(false);
  });

  it("redeems the code, stores the token and reports", async () => {
    const pair = vi.spyOn(api, "pair").mockResolvedValue({ device_id: "d1", token: "dlh_new" });
    const done = vi.fn();
    render(<Pair onPaired={done} />);
    type(/^Code/, "123456");
    type(/^Phone name/, "  Pixel  ");
    fireEvent.click(screen.getByRole("button", { name: "Pair" }));
    await waitFor(() => expect(done).toHaveBeenCalled());
    expect(pair).toHaveBeenCalledWith({ code: "123456", name: "Pixel", lang: "en" });
    expect(getToken()).toBe("dlh_new");
  });

  it("with a QR secret asks only for the name and sends the secret", async () => {
    const pair = vi.spyOn(api, "pair").mockResolvedValue({ device_id: "d1", token: "dlh_q" });
    render(<Pair secret="s3cret" onPaired={() => {}} />);
    expect(screen.queryByLabelText(/^Code/)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Pair" }));
    await waitFor(() => expect(pair).toHaveBeenCalled());
    expect(pair.mock.calls[0][0]).toMatchObject({ secret: "s3cret" });
    expect(pair.mock.calls[0][0]).not.toHaveProperty("code");
  });

  it.each([
    [401, /wrong or expired/i],
    [429, /too many/i],
    [400, /check the code/i],
    [500, /could not pair/i],
  ])("shows an error for %s and keeps no token", async (status, msg) => {
    vi.spyOn(api, "pair").mockRejectedValue(new ApiError("x", status));
    const done = vi.fn();
    render(<Pair onPaired={done} />);
    type(/^Code/, "123456");
    fireEvent.click(screen.getByRole("button", { name: "Pair" }));
    expect((await screen.findByRole("alert")).textContent).toMatch(msg);
    expect(done).not.toHaveBeenCalled();
    expect(getToken()).toBeNull();
  });

  it("after a failed QR redeem the code input appears", async () => {
    vi.spyOn(api, "pair").mockRejectedValue(new ApiError("x", 401));
    render(<Pair secret="s3cret" onPaired={() => {}} />);
    expect(screen.queryByLabelText(/^Code/)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Pair" }));
    await screen.findByRole("alert");
    type(/^Code/, "123456");
    expect((screen.getByLabelText(/^Code/) as HTMLInputElement).value).toBe("123456");
  });
});
