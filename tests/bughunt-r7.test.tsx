// Regression tests for bug hunt round 7 (see .bughunt/ledger.md).
import { existsSync } from "node:fs";
import { join } from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  getAdminAuth: vi.fn(),
  getAdminDb: vi.fn(),
  redirect: vi.fn((url: string) => {
    throw new Error(`NEXT_REDIRECT:${url}`);
  }),
}));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/firebase-admin", () => ({
  getAdminAuth: h.getAdminAuth,
  getAdminDb: h.getAdminDb,
  getAdminStorage: () => null,
}));
vi.mock("next/navigation", () => ({ redirect: h.redirect }));
vi.mock("next/headers", () => ({
  cookies: async () => ({ get: (name: string) => ({ name, value: "cookie" }) }),
}));
vi.mock("next/cache", () => ({ updateTag: vi.fn() }));

import * as actions from "@/app/admin/actions";

beforeEach(() => vi.clearAllMocks());

describe("BH-31 a save without a valid session keeps the typed text", () => {
  // A redirect would replace the form; an error state leaves it on screen.
  const cases = Object.entries(actions).map(
    ([name, action]) => [name, action as (...args: unknown[]) => Promise<unknown>] as const,
  );

  it("covers every admin action", () => {
    expect(cases.length).toBe(11);
  });

  it.each(cases)("%s returns an error and touches no data", async (name, action) => {
    h.getAdminAuth.mockReturnValue({
      verifySessionCookie: vi.fn().mockRejectedValue(new Error("revoked or unreachable")),
    });
    const data = new FormData();
    data.set("id", "a1");
    const args = name.startsWith("update")
      ? ["a1", {}, data]
      : name.startsWith("delete")
        ? ["a1"]
        : [{}, data];
    await expect(action(...args)).resolves.toEqual({
      error: expect.stringContaining("giriş yap"),
    });
    expect(h.redirect).not.toHaveBeenCalled();
    expect(h.getAdminDb).not.toHaveBeenCalled();
  });
});

describe("BH-34 a missing record in the admin panel", () => {
  it("has its own page instead of the public 404 page with cookie consent", () => {
    expect(existsSync(join(__dirname, "../src/app/admin/not-found.tsx"))).toBe(true);
  });
});
