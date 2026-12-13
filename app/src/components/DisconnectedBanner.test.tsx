// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { setLanguage } from "../i18n";
import { DisconnectedBanner } from "./DisconnectedBanner";

beforeEach(() => setLanguage("es"));
afterEach(cleanup);

it("says it is retrying, how to start it, and retries on click", () => {
  const onRetry = vi.fn();
  render(<DisconnectedBanner lastOk={null} onRetry={onRetry} onClose={() => {}} />);
  expect(screen.getByRole("alert").textContent).toContain("Sin conexión con delilahd · reintentando…");
  expect(screen.getByRole("alert").textContent).toContain("delilahd");
  expect(document.body.textContent).not.toContain("Datos de");
  fireEvent.click(screen.getByRole("button", { name: "Reintentar ahora" }));
  expect(onRetry).toHaveBeenCalled();
});
it("shows how old the data is", () => {
  render(<DisconnectedBanner lastOk={Date.now() - 4 * 60_000} onRetry={() => {}} onClose={() => {}} />);
  expect(screen.getByRole("alert").textContent).toMatch(/Datos de hace 4 min/);
});
it("has the shared close button and calls onClose", () => {
  const onClose = vi.fn();
  render(<DisconnectedBanner lastOk={null} onRetry={() => {}} onClose={onClose} />);
  const x = screen.getByRole("button", { name: "Cerrar" });
  expect(x.classList.contains("ntc-x")).toBe(true);
  fireEvent.click(x);
  expect(onClose).toHaveBeenCalledTimes(1);
});
it("marks the state with the error shape, not only colour", () => {
  render(<DisconnectedBanner lastOk={null} onRetry={() => {}} onClose={() => {}} />);
  expect(document.querySelector(".dcb-dot")!.className).toBe("sdot dot dcb-dot err");
});
