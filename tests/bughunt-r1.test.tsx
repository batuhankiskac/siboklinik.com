// Regression tests for bug hunt round 1 (see .bughunt/ledger.md).
import { readdirSync } from "node:fs";
import { join, relative } from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";

type Any = any; // eslint-disable-line @typescript-eslint/no-explicit-any

const h = vi.hoisted(() => ({
  requireAdmin: vi.fn(),
  getAdminDb: vi.fn(),
  getAdminStorage: vi.fn(),
  cached: new Map<string, unknown>(),
}));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/auth", () => ({ requireAdmin: h.requireAdmin }));
vi.mock("@/lib/firebase-admin", () => ({
  getAdminDb: h.getAdminDb,
  getAdminStorage: h.getAdminStorage,
}));
vi.mock("firebase-admin/firestore", () => ({
  FieldValue: { serverTimestamp: () => "SERVER_TS" },
}));
vi.mock("next/navigation", async (orig) => ({
  ...(await orig<typeof import("next/navigation")>()),
  redirect: vi.fn((url: string) => {
    throw new Error(`NEXT_REDIRECT:${url}`);
  }),
}));
// Data cache fake: the first value is kept until the test ends (like a stale entry).
vi.mock("next/cache", () => ({
  updateTag: vi.fn(),
  unstable_cache: (fn: () => Promise<unknown>, keys: string[]) => async () => {
    const key = keys.join("/");
    if (!h.cached.has(key)) h.cached.set(key, await fn());
    return h.cached.get(key);
  },
}));

const ADMIN_DIR = join(__dirname, "../src/app/admin");
const adminPages = readdirSync(ADMIN_DIR, { recursive: true, encoding: "utf8" })
  .filter((file) => file.endsWith("page.tsx"))
  .map((file) => relative(ADMIN_DIR, join(ADMIN_DIR, file)));

function firestore(store: Record<string, Record<string, unknown>>) {
  const docs = (col: string) =>
    Object.entries(store)
      .filter(([path]) => path.startsWith(`${col}/`))
      .map(([path, data]) => ({ id: path.split("/")[1], exists: true, data: () => data }));
  const query = (rows: () => Any[]): Any => ({
    get: async () => ({ docs: rows(), empty: rows().length === 0, size: rows().length }),
    limit: (n: number) => query(() => rows().slice(0, n)),
    select: () => query(rows),
    where: (field: string, _op: string, value: unknown) =>
      query(() => rows().filter((row) => row.data()[field] === value)),
  });
  return {
    collection: (col: string) => ({
      ...query(() => docs(col)),
      doc: (id: string) => ({
        path: `${col}/${id}`,
        get: async () => {
          const data = store[`${col}/${id}`];
          return { id, exists: data !== undefined, data: () => data };
        },
      }),
    }),
    runTransaction: async (work: (tx: Any) => unknown) =>
      work({
        get: (ref: Any) => ref.get(),
        delete: (ref: Any) => {
          delete store[ref.path];
        },
      }),
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  h.cached.clear();
  h.requireAdmin.mockResolvedValue({ uid: "admin", admin: true });
});

describe("BH-01 every admin page checks the session itself", () => {
  it("finds the admin pages", () => {
    expect(adminPages.length).toBeGreaterThan(10);
  });

  it.each(adminPages)("%s", async (file) => {
    const denied = new Error("NEXT_REDIRECT:/login");
    h.requireAdmin.mockRejectedValue(denied);
    const read = vi.fn(() => {
      throw new Error("data read before the session check");
    });
    h.getAdminDb.mockImplementation(read);

    const { default: Page } = (await import(join(ADMIN_DIR, file))) as Any;
    await expect(
      (async () => Page({ params: Promise.resolve({ id: "a1" }) }))(),
    ).rejects.toBe(denied);
    expect(read).not.toHaveBeenCalled();
  });
});

describe("BH-02 a failed admin request keeps the form on screen", () => {
  it("returns an error state when the request itself fails", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const { guardAction } = await import("@/lib/guard-action");
    const action = guardAction<{ error?: string }>(async () => {
      throw new TypeError("Failed to fetch");
    });
    await expect(action({}, new FormData())).resolves.toEqual({
      error: expect.stringContaining("tekrar deneyin"),
    });
    log.mockRestore();
  });

  it("still lets Next.js redirects through", async () => {
    const { guardAction } = await import("@/lib/guard-action");
    const redirect = Object.assign(new Error("NEXT_REDIRECT"), {
      digest: "NEXT_REDIRECT;push;/admin/makaleler;307;",
    });
    const action = guardAction<{ error?: string }>(async () => {
      throw redirect;
    });
    await expect(action({}, new FormData())).rejects.toBe(redirect);
  });
});

describe("BH-03 admin edit forms never start from cached content", () => {
  it("shows the current service text after an out-of-band update", async () => {
    const store = { "services/s1": { title: "Eski", description: "Eski metin", slug: "s1" } };
    h.getAdminDb.mockReturnValue(firestore(store));
    const { getServices } = await import("@/lib/content");
    await getServices(); // fills the public cache
    store["services/s1"] = { title: "Yeni", description: "Yeni metin", slug: "s1" };

    const { default: EditPage } = (await import(
      join(ADMIN_DIR, "hizmetler/duzenle/[id]/page.tsx")
    )) as Any;
    const element = await EditPage({ params: Promise.resolve({ id: "s1" }) });
    expect(element.props.children.props.service.description).toBe("Yeni metin");

    const { default: ListPage } = (await import(join(ADMIN_DIR, "hizmetler/page.tsx"))) as Any;
    expect((await ListPage()).props.items[0].title).toBe("Yeni");
  });

  it("lists current videos", async () => {
    const store: Record<string, Record<string, unknown>> = {};
    h.getAdminDb.mockReturnValue(firestore(store));
    const { getVideos } = await import("@/lib/content");
    await getVideos();
    store["videos/v1"] = { title: "Video", youtubeId: "dQw4w9WgXcQ" };
    const { default: ListPage } = (await import(join(ADMIN_DIR, "videolar/page.tsx"))) as Any;
    expect((await ListPage()).props.items).toHaveLength(1);
  });
});

describe("BH-04 / BH-05 deleting content", () => {
  const IMAGE =
    "https://firebasestorage.googleapis.com/v0/b/bucket/o/articles%2Fa.webp?alt=media&token=t";

  it("BH-04 reports success when the document is gone but Storage has no bucket", async () => {
    const store = { "articles/a1": { title: "A", imageUrl: null } };
    h.getAdminDb.mockReturnValue(firestore(store));
    h.getAdminStorage.mockReturnValue({
      bucket: () => {
        throw new Error("Bucket name not specified or invalid.");
      },
    });
    const { deleteContent } = await import("@/lib/content-admin");
    const { articleCollection } = await import("@/lib/content-collections");
    await expect(deleteContent(articleCollection, "a1")).resolves.toEqual({});
    expect(store).not.toHaveProperty("articles/a1");
  });

  it("BH-05 keeps an image that another document still shows", async () => {
    const remove = vi.fn(async () => undefined);
    h.getAdminStorage.mockReturnValue({
      bucket: () => ({ name: "bucket", file: () => ({ delete: remove }) }),
    });
    const store = {
      "articles/rejected": { title: "A", status: "rejected", imageUrl: IMAGE, revisedAs: "live" },
      "articles/live": { title: "A", imageUrl: IMAGE, revisionOf: "rejected" },
    };
    h.getAdminDb.mockReturnValue(firestore(store));
    const { deleteContent } = await import("@/lib/content-admin");
    const { articleCollection } = await import("@/lib/content-collections");

    await expect(deleteContent(articleCollection, "rejected")).resolves.toEqual({});
    expect(remove).not.toHaveBeenCalled();
    await expect(deleteContent(articleCollection, "live")).resolves.toEqual({});
    expect(remove).toHaveBeenCalledTimes(1);
  });

  it("BH-33 keeps an image that an old document shows through its `image` field", async () => {
    const remove = vi.fn(async () => undefined);
    h.getAdminStorage.mockReturnValue({
      bucket: () => ({ name: "bucket", file: () => ({ delete: remove }) }),
    });
    h.getAdminDb.mockReturnValue(
      firestore({
        "articles/old": { title: "A", image: IMAGE },
        "articles/new": { title: "B", imageUrl: IMAGE },
      }),
    );
    const { deleteContent } = await import("@/lib/content-admin");
    const { articleCollection } = await import("@/lib/content-collections");
    await expect(deleteContent(articleCollection, "new")).resolves.toEqual({});
    expect(remove).not.toHaveBeenCalled();
  });
});
