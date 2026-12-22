// Regression tests for bug hunt round 13 (see .bughunt/ledger.md).
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeEach, expect, it, vi } from "vitest";
import { saveContent } from "@/lib/content-admin";
import { articleCollection } from "@/lib/content-collections";

const h = vi.hoisted(() => ({ set: vi.fn(), uploadImage: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ updateTag: vi.fn() }));
vi.mock("next/navigation", async (original) => ({
  ...(await original<typeof import("next/navigation")>()),
  redirect: () => {
    throw new Error("NEXT_REDIRECT");
  },
}));
vi.mock("firebase-admin/firestore", () => ({ FieldValue: { serverTimestamp: () => 0 } }));
vi.mock("@/lib/firebase-admin", () => ({
  getAdminDb: () => ({ collection: () => ({ doc: () => ({ set: h.set }) }) }),
}));
vi.mock("@/lib/uploads", () => ({ uploadImage: h.uploadImage, deleteImage: vi.fn() }));

beforeEach(() => vi.clearAllMocks());

// The declarations of the first rule whose selector list is `selector`.
const rule = (file: string, selector: string) =>
  readFileSync(join(__dirname, "../src", file), "utf8")
    .split("}")
    .map((block) => block.split("{"))
    .find(([names]) => names.replace(/\/\*[\s\S]*?\*\//g, "").trim() === selector)?.[1];

it("BH-49 the approval notice can stick to the top of the window", () => {
  expect(rule("components/admin/ApprovalActions.module.css", ".notice")).toContain(
    "position: sticky",
  );
  // An element with its own overflow would be the sticky element's scroller.
  expect(rule("app/admin/layout.module.css", ".main")).not.toMatch(/overflow/);
});

it("BH-50 the first column of the measurement tables is not split into letters", () => {
  const cell = rule(
    "app/admin/olcum/olcum.module.css",
    ".table th:first-child,\n.table td:first-child",
  );
  expect(cell).not.toMatch(/break-all|anywhere/);
});

it("BH-51 long words in admin lists wrap", () => {
  expect(rule("components/admin/AdminContentList.module.css", ".content")).toContain(
    "overflow-wrap: anywhere",
  );
  expect(rule("components/admin/ArticlePreview.module.css", ".summary")).toContain(
    "overflow-wrap: anywhere",
  );
});

it("BH-52 a chosen empty image file is reported, no chosen file is not", async () => {
  const save = (image: File) => {
    const form = new FormData();
    for (const name of ["title", "summary", "content"]) form.set(name, "A");
    form.set("image", image);
    return saveContent(articleCollection, null, form);
  };
  await expect(save(new File([], "bos.jpg", { type: "image/jpeg" }))).resolves.toEqual({
    error: expect.stringContaining("boş"),
  });
  expect(h.set).not.toHaveBeenCalled();
  // What the server receives from a file input without a choice.
  const none = new File([], "undefined", { type: "application/octet-stream" });
  await expect(save(none)).rejects.toThrow("NEXT_REDIRECT");
  expect(h.set).toHaveBeenCalledTimes(1);
});

it("BH-56 a wide table or code line scrolls inside the approval card", () => {
  expect(rule("app/admin/makaleler/onay/onay.module.css", ".list")).toContain(
    "grid-template-columns: minmax(0, 1fr)",
  );
  expect(rule("components/admin/ArticlePreview.module.css", ".prose pre")).toContain(
    "overflow-x: auto",
  );
});
