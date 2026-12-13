// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { api, type Conversation as Conv, type ConversationEntry, type Session } from "../../api";
import { setLanguage } from "../../i18n";
import { LiveContext, type Live } from "../live";
import { Conversation } from "./Conversation";

beforeEach(() => setLanguage("en"));
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const session = { id: "s1", task: "P-1", kind: "claude", primary: true, live: true } as Session;
const claude = (text: string): ConversationEntry => ({ id: "t:1", at: "2026-01-01T10:00:00Z", kind: "claude", text });
const user = (text: string): ConversationEntry => ({ id: "u:1", at: "2026-01-01T09:00:00Z", kind: "user", text, state: "sent", from: "view" });
const conv = (entries: ConversationEntry[]): Conv =>
  ({ entries, cursor: "c", complete: true, transcript: "present", activity: null, needs_terminal: false, runtime: "stream" }) as Conv;

function fakeLive() {
  const cbs = new Set<(t: string) => void>();
  const live = { onEvent: (cb: (t: string) => void) => (cbs.add(cb), () => cbs.delete(cb)) } as unknown as Live;
  return { live, emit: (t: string) => cbs.forEach((cb) => cb(t)) };
}

const setup = (entries: ConversationEntry[], opts: { stale?: boolean; live?: Live } = {}) => {
  vi.spyOn(api, "conversation").mockResolvedValue(conv(entries));
  return render(
    <LiveContext.Provider value={opts.stale ? { kind: "stale", lastSeen: null } : { kind: "connected" }}>
      <Conversation session={session} live={opts.live ?? null} />
    </LiveContext.Provider>,
  );
};

describe("Conversation", () => {
  it("shows the messages in order", async () => {
    setup([user("hello"), claude("hi **there**")]);
    await screen.findByText("hello");
    expect(screen.getByText("there").tagName).toBe("STRONG");
  });

  it("sends a message through the reply route and confirms it", async () => {
    const reply = vi.spyOn(api, "reply").mockResolvedValue(null);
    setup([]);
    await screen.findByLabelText("Message");
    fireEvent.change(screen.getByLabelText("Message"), { target: { value: "do it" } });
    fireEvent.click(screen.getByRole("button", { name: "Send" }));
    await waitFor(() => expect(reply).toHaveBeenCalledWith("s1", "do it"));
    await screen.findByText("Message sent to Delilah");
    expect((screen.getByLabelText("Message") as HTMLTextAreaElement).value).toBe("");
  });

  it("a quick-reply chip sends its text", async () => {
    const reply = vi.spyOn(api, "reply").mockResolvedValue(null);
    setup([]);
    fireEvent.click(await screen.findByRole("button", { name: "Continue" }));
    await waitFor(() => expect(reply).toHaveBeenCalledWith("s1", "Continue"));
  });

  it("a failed send keeps the text and shows the reason", async () => {
    vi.spyOn(api, "reply").mockRejectedValue(new Error("session closed"));
    setup([]);
    fireEvent.change(await screen.findByLabelText("Message"), { target: { value: "x" } });
    fireEvent.click(screen.getByRole("button", { name: "Send" }));
    await screen.findByText("session closed");
    expect((screen.getByLabelText("Message") as HTMLTextAreaElement).value).toBe("x");
  });

  it("stale feed: nothing can be sent", async () => {
    setup([], { stale: true });
    await screen.findByLabelText("Message");
    expect((screen.getByRole("button", { name: "Send" }) as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByRole("button", { name: "Continue" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("reloads on a live event", async () => {
    const { live, emit } = fakeLive();
    setup([claude("one")], { live });
    await screen.findByText("one");
    vi.mocked(api.conversation).mockResolvedValue(conv([claude("two")]));
    act(() => emit("sessions"));
    await screen.findByText("two");
  });

  it("agent content never becomes HTML: tags show as text, links open in a new tab, bad schemes are dead", async () => {
    const text = [
      "<script>window.pwned=1</script>",
      '<img src="x" onerror="window.pwned=2">',
      "[ok](https://example.com/a)",
      "[bad](javascript:alert(1))",
      "![pic](https://evil.example/p.png)",
    ].join("\n\n");
    const { container } = setup([claude(text)]);
    await screen.findByText("ok");
    expect(container.querySelector("script")).toBeNull();
    expect(container.querySelector("img")).toBeNull();
    expect((window as unknown as { pwned?: number }).pwned).toBeUndefined();
    const ok = screen.getByText("ok") as HTMLAnchorElement;
    expect(ok.getAttribute("href")).toBe("https://example.com/a");
    expect(ok.getAttribute("target")).toBe("_blank");
    expect(ok.getAttribute("rel")).toContain("noopener");
    expect(container.querySelectorAll("a").length).toBe(1);
    expect(screen.getByText("bad").tagName).not.toBe("A");
  });
});
