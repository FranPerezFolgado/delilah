// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { setLanguage } from "../i18n";
import { ReadOnlyBanner } from "./ReadOnlyBanner";

beforeEach(() => setLanguage("es"));
afterEach(cleanup);

it("says the session is read-only and offers to reopen the phase", () => {
  const onReopen = vi.fn();
  render(<ReadOnlyBanner onReopen={onReopen} />);
  screen.getByText(/solo lectura/i);
  fireEvent.click(screen.getByRole("button", { name: "Reabrir fase" }));
  expect(onReopen).toHaveBeenCalledTimes(1);
});

it("shows the reopen error and disables the button while busy", () => {
  render(<ReadOnlyBanner onReopen={() => {}} busy error="falló" />);
  screen.getByText("falló");
  expect((screen.getByRole("button", { name: "Reabrir fase" }) as HTMLButtonElement).disabled).toBe(true);
});

it("has no reopen action without a handler", () => {
  render(<ReadOnlyBanner />);
  screen.getByText(/solo lectura/i);
  expect(screen.queryByRole("button")).toBeNull();
});
