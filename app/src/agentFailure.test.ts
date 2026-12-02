import { describe, expect, it } from "vitest";
import type { InboxItem } from "./api";
import { tasksAsks } from "./agentFailure";

const item = (over: Partial<InboxItem>): InboxItem => ({ id: "i", kind: "question", task: "PROJ-1", title: "T", session: null, since: null, ...over }) as InboxItem;

describe("tasksAsks", () => {
  it("keeps the asks, the permissions and the login or timeout notices of the task", () => {
    const ask = item({ id: "a", ask: {} as InboxItem["ask"] });
    const login = item({ id: "l", kind: "question", text: "Antigravity needs login: run `agy` once in a terminal to sign in" });
    const timeout = item({ id: "t", kind: "error", text: "Antigravity: the turn timed out" });
    const other = item({ id: "o", kind: "error", text: "boom" });
    const elsewhere = item({ id: "e", task: "PROJ-2", text: "Antigravity needs login: x" });
    expect(tasksAsks([ask, login, timeout, other, elsewhere], "PROJ-1").map((i) => i.id)).toEqual(["a", "l", "t"]);
  });
});
