// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { hashOf, parseHash, type Route } from "./router";

describe("parseHash", () => {
  it.each<[string, Route]>([
    ["#/inbox", { name: "inbox" }],
    ["#/inbox/question:P-1:3f", { name: "inbox", id: "question:P-1:3f" }],
    ["#/tasks", { name: "tasks" }],
    ["#/task/PROJ-12", { name: "task", key: "PROJ-12" }],
    ["#/new", { name: "new" }],
    ["#/more", { name: "more" }],
    ["#/pair", { name: "pair" }],
    ["#/notices", { name: "notices" }],
    ["#/face-id", { name: "face-id" }],
  ])("%s", (hash, route) => expect(parseHash(hash)).toEqual(route));

  it("falls back to the inbox for empty, unknown or malformed fragments", () => {
    for (const h of ["", "#", "#/", "#/nope", "#/task", "#/tasks/x", "#/inbox/a/b", "#pair=abc"]) {
      expect(parseHash(h)).toEqual({ name: "inbox" });
    }
  });

  it("round-trips through hashOf", () => {
    const routes: Route[] = [{ name: "inbox" }, { name: "inbox", id: "a/b:c" }, { name: "task", key: "P-1" }, { name: "pair" }];
    for (const r of routes) expect(parseHash(hashOf(r))).toEqual(r);
  });
});
