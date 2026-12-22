// Regression tests for bug hunt round 4 (see .bughunt/ledger.md).
import { describe, expect, it, vi } from "vitest";
import { rejectArticle } from "@/lib/article-approval";
import { assignSlugs, isValidSlug, slugify } from "@/lib/slug";

const h = vi.hoisted(() => ({ getAdminDb: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/firebase-admin", () => ({ getAdminDb: h.getAdminDb }));

describe("BH-18 a frozen collision number survives on a full-length slug", () => {
  const title = "a".repeat(39) + " " + "b".repeat(40);

  it("keeps the numbered URL once it is stored", () => {
    const slug = slugify(title);
    expect(slug).toHaveLength(80);
    const numbered = assignSlugs([
      { id: "a", title, createdAt: "2026-01-01" },
      { id: "b", title, createdAt: "2026-02-01" },
    ]).get("b")!;
    expect(numbered).toBe(`${slug}-2`);
    // deleteContent stores this value when article "a" is removed.
    expect(
      assignSlugs([{ id: "b", title, slug: numbered, createdAt: "2026-02-01" }]).get("b"),
    ).toBe(numbered);
  });

  it("still rejects any other over-long slug", () => {
    expect(isValidSlug("a".repeat(81))).toBe(false);
    expect(isValidSlug(`${"a".repeat(81)}-2`)).toBe(false);
    expect(isValidSlug(`${"a".repeat(79)}-word`)).toBe(false);
  });
});

describe("BH-19 a rejection note within the field limit is stored whole", () => {
  it("does not count CRLF line breaks twice", async () => {
    const update = vi.fn();
    const ref = {};
    h.getAdminDb.mockReturnValue({
      collection: () => ({ doc: () => ref }),
      runTransaction: (work: (tx: unknown) => unknown) =>
        work({
          get: async () => ({ exists: true, data: () => ({ status: "pending" }) }),
          update,
        }),
    });
    // 1000 characters as the browser's maxLength counts them.
    const note = "satır\n".repeat(166) + "sona";
    expect(note).toHaveLength(1000);
    await rejectArticle("a", note.replace(/\n/g, "\r\n"));
    expect(update.mock.calls[0][1].reviewNote).toBe(note);
  });
});
