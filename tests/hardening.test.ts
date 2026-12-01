import { afterEach, describe, expect, it, vi } from "vitest";
import { HiggsfieldClient } from "@/lib/higgsfield/client";
import { safeNext } from "@/lib/safe-next";
import { A, validArgs } from "@/lib/action-args";
import { z } from "zod";

describe("Higgsfield client stays on the API host", () => {
  afterEach(() => vi.unstubAllGlobals());
  it.each(["https://evil.example/steal", "//evil.example/steal", "http://169.254.169.254/latest"])("refuses %s without sending the key", async (endpoint) => {
    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);
    const client = new HiggsfieldClient({ id: "id", secret: "secret" }, "https://api.higgsfield.ai");
    await expect(client.estimate(endpoint, {})).rejects.toThrow();
    // Protocol-relative paths are folded back onto the API host, never elsewhere.
    for (const call of fetchSpy.mock.calls) expect(new URL(String(call[0])).origin).toBe("https://api.higgsfield.ai");
  });
});

describe("safeNext", () => {
  it.each(["//evil.example", "/\\evil.example", "https://evil.example", "/ok\u0000x", ""])("rejects %j", (v) => expect(safeNext(v)).toBe("/studio"));
  it("keeps same-site paths", () => expect(safeNext("/library?x=1")).toBe("/library?x=1"));
});

describe("server action arguments", () => {
  const flag = z.tuple([A.id, z.enum(["enabled", "featured"]), A.bool]);
  it("rejects unexpected fields and types", () => {
    expect(validArgs(flag, ["soul-2", "enabled", true])).toBe(true);
    expect(validArgs(flag, ["soul-2", "endpoint", "https://evil.example"])).toBe(false);
    expect(validArgs(flag, ["soul-2", "enabled", "yes"])).toBe(false);
    expect(validArgs(z.tuple([A.id, z.object({ name: A.text(80).optional() }).strict()]), ["t1", { name: "x", organizationId: "other" }])).toBe(false);
  });
});
