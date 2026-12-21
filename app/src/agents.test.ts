import { describe, expect, it } from "vitest";
import { agentOf, taskAgent, usageSegments } from "./agents";
import type { Task } from "./api";

describe("agentOf", () => {
  it("knows Claude, with a fixed glyph", () => {
    expect(agentOf("claude")).toEqual({ id: "claude", name: "Claude", glyph: "✳" });
  });
  it("absent or empty is Claude", () => {
    expect(agentOf(undefined).id).toBe("claude");
    expect(agentOf("").id).toBe("claude");
  });
  it("an unknown id gets its capitalised name and a monogram", () => {
    expect(agentOf("agy")).toEqual({ id: "agy", name: "Agy", glyph: "A" });
  });
  it("a given name wins over the id", () => {
    expect(agentOf("agy", "Antigravity")).toEqual({ id: "agy", name: "Antigravity", glyph: "A" });
  });
});

describe("taskAgent", () => {
  const t = (over: Partial<Task>) => ({ key: "A-1", kind: "normal", ...over }) as Task;
  it("reads task.agent, absent is Claude", () => {
    expect(taskAgent(t({}))?.id).toBe("claude");
    expect(taskAgent(t({ agent: "agy" }))?.id).toBe("agy");
  });
  it("a parent task has none", () => {
    expect(taskAgent(t({ kind: "parent_task" }))).toBeNull();
  });
});

describe("usageSegments", () => {
  const w = { five_hour: { used_percentage: 5 } };
  it("keeps the agents with windows, first of a repeated id", () => {
    const got = usageSegments([
      { agent: "claude", label: "Claude", windows: w },
      { agent: "agy", label: "Antigravity", windows: null },
      { agent: "claude", label: "Dup", windows: { five_hour: { used_percentage: 9 } } },
    ]);
    expect(got.map((a) => a.agent)).toEqual(["claude"]);
    expect(got[0].label).toBe("Claude");
  });
  it("is empty for null", () => {
    expect(usageSegments(null)).toEqual([]);
  });
});
