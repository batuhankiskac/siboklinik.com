// Daily statistics document: views, entry pages and hours stay bounded.
import { beforeEach, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ set: vi.fn(), get: vi.fn(), pages: new Set<string>() }));
vi.mock("server-only", () => ({}));
vi.mock("firebase-admin/firestore", () => ({ FieldValue: { increment: (n: number) => n } }));
vi.mock("@/lib/firebase-admin", () => ({
  getAdminDb: () => ({
    collection: () => ({ doc: () => ({ set: mocks.set, get: mocks.get }) }),
  }),
}));
vi.mock("@/lib/public-paths", () => ({
  isPublicPath: async (path: string) => mocks.pages.has(path),
}));

import { recordContactEvent } from "@/lib/contact-stats-server";

const record = async (payload: Parameters<typeof recordContactEvent>[0], at = "2026-12-22T12:00:00Z") => {
  mocks.set.mockClear();
  await recordContactEvent(payload, new Date(at));
  return mocks.set.mock.lastCall?.[0];
};

beforeEach(() => {
  mocks.pages = new Set(["/", "/iletisim", "/makaleler/a"]);
  mocks.get.mockResolvedValue({ data: () => undefined });
});

it("counts a view per real page, without totals or campaign", async () => {
  expect(await record({ event: "view", source: "ads", campaign: "5", path: "/makaleler/a" })).toEqual({
    date: "2026-12-22",
    views: { "%2Fmakaleler%2Fa": 1 },
  });
});

it("writes nothing for a view of an unknown address", async () => {
  expect(await record({ event: "view", source: "direct", path: "/uydurma" })).toBeUndefined();
});

it("stores the entry page with its source and the Istanbul hour", async () => {
  const data = await record(
    { event: "landing", source: "organic", path: "/makaleler/a" },
    "2026-12-22T21:30:00Z",
  );
  expect(data.entries).toEqual({ "%2Fmakaleler%2Fa": { organic: 1 } });
  expect(data.hours).toEqual({ "00": { landing: 1 } });
});

it("credits a click to a real entry page and drops an unknown one", async () => {
  const ok = await record({ event: "phone", source: "ads", path: "/iletisim", entry: "/makaleler/a" });
  expect(ok.entries).toEqual({ "%2Fmakaleler%2Fa": { phone: 1 } });
  const unknown = await record({ event: "phone", source: "ads", path: "/iletisim", entry: "/x" });
  expect(unknown).not.toHaveProperty("entries");
  expect(unknown.pages).toEqual({ "%2Filetisim": { phone: 1 } });
});

it("an old click without an entry page is still counted", async () => {
  const data = await record({ event: "whatsapp", source: "ads", path: "/iletisim" });
  expect(data.totals).toEqual({ "ads.whatsapp": 1 });
  expect(data).not.toHaveProperty("entries");
});
