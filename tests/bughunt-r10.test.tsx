// Regression tests for bug hunt round 10 (see .bughunt/ledger.md).
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ApprovalActions } from "@/components/admin/ApprovalActions";
import { UnscheduleForm } from "@/components/admin/UnscheduleForm";
import { articleCollection } from "@/lib/content-collections";
import { saveContent } from "@/lib/content-admin";
import { citationParts, cleanCitation } from "@/lib/markdown-media";
import { isPublicPath } from "@/lib/public-paths";
import { slugify } from "@/lib/slug";

type Any = any; // eslint-disable-line @typescript-eslint/no-explicit-any

const h = vi.hoisted(() => ({
  getAdminDb: vi.fn(),
  deleteImage: vi.fn(),
  notify: vi.fn(),
  actions: [] as Any[],
}));
vi.mock("server-only", () => ({}));
vi.mock("react", async (original) => ({
  ...(await original<typeof import("react")>()),
  useActionState: (action: Any, state: Any) => {
    h.actions.push(action);
    return [state, () => {}, false];
  },
}));
vi.mock("next/cache", () => ({ updateTag: vi.fn(), unstable_cache: (fn: Any) => fn }));
vi.mock("next/navigation", async (original) => ({
  ...(await original<typeof import("next/navigation")>()),
  redirect: () => {
    throw new Error("NEXT_REDIRECT");
  },
}));
vi.mock("@/lib/firebase-admin", () => ({ getAdminDb: h.getAdminDb }));
vi.mock("@/lib/uploads", () => ({
  uploadImage: async () => ({ imageUrl: "new-url", imagePath: "new-path" }),
  deleteImage: h.deleteImage,
}));
vi.mock("firebase-admin/firestore", () => ({
  FieldValue: { serverTimestamp: () => "SERVER_TS" },
}));
vi.mock("@/app/admin/actions", () => {
  const fail = async () => {
    throw new TypeError("Failed to fetch");
  };
  return {
    approveArticleAction: fail,
    rejectArticleAction: fail,
    unscheduleArticleAction: fail,
  };
});
vi.mock("@/components/admin/ApprovalNotice", () => ({ useApprovalNotice: () => h.notify }));

beforeEach(() => {
  vi.clearAllMocks();
  h.actions.length = 0;
});

describe("BH-36 replacing the image of an old document", () => {
  const OLD = "old-url";

  async function replaceImage(store: Record<string, Any>) {
    const query = (rows: Any[]): Any => ({
      where: (field: string, _op: string, value: unknown) =>
        query(rows.filter((row) => row.data()[field] === value)),
      limit: (n: number) => query(rows.slice(0, n)),
      get: async () => ({ docs: rows, empty: rows.length === 0 }),
    });
    const rows = () => Object.keys(store).map((id) => ({ id, data: () => store[id] }));
    h.getAdminDb.mockReturnValue({
      collection: () => ({
        where: (...args: [string, string, unknown]) => query(rows()).where(...args),
        doc: (id: string) => ({ id }),
      }),
      runTransaction: (work: Any) =>
        work({
          get: async ({ id }: Any) => ({ exists: id in store, data: () => ({ ...store[id] }) }),
          update: ({ id }: Any, data: Any) => Object.assign(store[id], data),
        }),
    });
    const form = new FormData();
    for (const name of ["title", "summary", "content"]) form.set(name, "A");
    form.set("image", new File(["x"], "n.jpg", { type: "image/jpeg" }));
    await expect(saveContent(articleCollection, "a", form)).rejects.toThrow("NEXT_REDIRECT");
  }

  it.each([{ image: OLD }, { image: OLD, imageUrl: OLD }, { imageUrl: OLD }])(
    "deletes the replaced file of %j",
    async (image) => {
      await replaceImage({ a: { title: "A", ...image } });
      expect(h.deleteImage).toHaveBeenCalledWith(OLD, null);
    },
  );

  it("still keeps a file another document shows", async () => {
    await replaceImage({ a: { title: "A", image: OLD }, b: { title: "B", image: OLD } });
    expect(h.deleteImage).not.toHaveBeenCalled();
  });
});

describe("citation addresses", () => {
  const links = (citation: string) =>
    citationParts(cleanCitation(citation)).filter((part) => part.startsWith("http"));

  it.each([
    ["https://x.com/a<br>Ek bilgi", "https://x.com/a"],
    ['<a href="https://x.com/a">X</a>', "https://x.com/a"],
    ["https://x.com/a</p>", "https://x.com/a"],
    [
      "https://doi.org/10.1175/1520-0469(1963)020<0130:DNF>2.0.CO;2",
      "https://doi.org/10.1175/1520-0469(1963)020<0130:DNF>2.0.CO;2",
    ],
  ])("BH-38 %s", (citation, url) => {
    expect(links(citation)).toEqual([url]);
  });

  it.each([
    ["_Kaynak: https://x.com/a_", "Kaynak: https://x.com/a"],
    ["__https://x.com/a_b__.", "https://x.com/a_b."],
    ["https://x.com/a_", "https://x.com/a_"],
    ["_Dergi_ https://x.com/a_", "Dergi https://x.com/a_"],
    ["_Dergi https://x.com/a_/b", "_Dergi https://x.com/a_/b"],
  ])("BH-39 %s", (citation, text) => {
    expect(cleanCitation(citation)).toBe(text);
  });
});

it("BH-40 a failed call clears the previous success message", async () => {
  renderToStaticMarkup(
    <>
      <ApprovalActions id="a" version="" />
      <UnscheduleForm id="b" />
    </>,
  );
  expect(h.actions).toHaveLength(3);
  for (const action of h.actions) {
    h.notify.mockClear();
    expect(await action({}, new FormData())).toHaveProperty("error");
    expect(h.notify).toHaveBeenLastCalledWith("");
  }
});

describe("behaviour the mutation run showed to be unpinned", () => {
  it.each([
    ["a".repeat(80), "a".repeat(80)],
    ["a".repeat(90), "a".repeat(80)],
    [`${"a".repeat(80)} bcd`, "a".repeat(80)],
    [`${"a".repeat(70)} ${"b".repeat(20)}`, "a".repeat(70)],
    [`${"a".repeat(30)} ${"b".repeat(60)}`, `${"a".repeat(30)}-${"b".repeat(49)}`],
  ])("cuts the title %s at the same place", (title, slug) => {
    expect(slugify(title)).toBe(slug);
  });

  it("does not count an unknown service page", async () => {
    h.getAdminDb.mockReturnValue(null);
    expect(await isPublicPath("/hizmetler/uydurma")).toBe(false);
    expect(await isPublicPath("/hizmetler/sibo-nefes-testi")).toBe(true);
  });
});
