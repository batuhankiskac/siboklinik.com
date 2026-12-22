// Regression tests for bug hunt round 2 (see .bughunt/ledger.md).
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

type Any = any; // eslint-disable-line @typescript-eslint/no-explicit-any
type Store = Record<string, Record<string, unknown>>;

const h = vi.hoisted(() => ({ getAdminDb: vi.fn() }));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/firebase-admin", () => ({
  getAdminDb: h.getAdminDb,
  getAdminStorage: () => null,
}));
vi.mock("firebase-admin/firestore", () => ({
  FieldValue: { serverTimestamp: () => "SERVER_TS" },
}));
vi.mock("next/cache", () => ({
  updateTag: vi.fn(),
  unstable_cache: (fn: () => Promise<unknown>) => fn,
}));

const ts = (iso: string) => ({ toDate: () => new Date(iso) });

function firestore(store: Store): Any {
  const rows = (col: string) =>
    Object.entries(store)
      .filter(([path]) => path.startsWith(`${col}/`))
      .map(([path, data]) => ({ id: path.split("/")[1], exists: true, data: () => data }));
  const query = (load: () => Any[]): Any => ({
    get: async () => ({ docs: load(), empty: load().length === 0, size: load().length }),
    limit: (n: number) => query(() => load().slice(0, n)),
    select: () => query(load),
    where: (field: string, _op: string, value: unknown) =>
      query(() => load().filter((row) => row.data()[field] === value)),
  });
  return {
    collection: (col: string) => ({
      ...query(() => rows(col)),
      doc: (id: string) => ({
        path: `${col}/${id}`,
        get: async () => {
          const data = store[`${col}/${id}`];
          return { id, exists: data !== undefined, data: () => data };
        },
      }),
    }),
    runTransaction: async (work: (tx: Any) => unknown) => {
      let wrote = false;
      return work({
        get: (ref: Any) => {
          if (wrote) throw new Error("Firestore transactions require all reads before writes");
          return ref.get();
        },
        update: (ref: Any, data: Record<string, unknown>) => {
          wrote = true;
          store[ref.path] = { ...store[ref.path], ...data };
        },
        delete: (ref: Any) => {
          wrote = true;
          delete store[ref.path];
        },
      });
    },
  };
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe("BH-06 a failed services read is not a 404", () => {
  const broken = { collection: () => ({ get: async () => Promise.reject(new Error("unavailable")) }) };

  it("throws for a service that is only stored in Firestore", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    h.getAdminDb.mockReturnValue(broken);
    const { resolveServiceParam } = await import("@/lib/content");
    await expect(resolveServiceParam("yeni-hizmet")).rejects.toThrow("unavailable");
    // The static fallback list still answers for the services it contains.
    await expect(resolveServiceParam("sibo-nefes-testi")).resolves.toMatchObject({
      redirectTo: null,
    });
    log.mockRestore();
  });

  it("still returns null for an unknown service when the read worked", async () => {
    h.getAdminDb.mockReturnValue(
      firestore({ "services/s1": { title: "A", description: "B", slug: "a" } }),
    );
    const { resolveServiceParam } = await import("@/lib/content");
    await expect(resolveServiceParam("yok")).resolves.toBeNull();
  });
});

describe("BH-07 deleting an article never moves another article's URL", () => {
  const urls = async () => {
    const { getArticles } = await import("@/lib/content");
    return Object.fromEntries((await getArticles()).map((a) => [a.id, a.slug]));
  };
  const remove = async (id: string) => {
    const { deleteContent } = await import("@/lib/content-admin");
    const { articleCollection } = await import("@/lib/content-collections");
    return deleteContent(articleCollection, id);
  };

  it("keeps the numbered URLs of articles with the same title", async () => {
    const store: Store = {
      "articles/a": { title: "SIBO Nedir", createdAt: ts("2026-01-01T00:00:00Z") },
      "articles/b": { title: "SIBO Nedir", createdAt: ts("2026-02-01T00:00:00Z") },
      "articles/c": {
        title: "Başka başlık",
        slug: "sibo-nedir",
        status: "scheduled",
        publishAt: ts("2026-03-01T07:00:00Z"),
        createdAt: ts("2025-01-01T00:00:00Z"),
      },
    };
    h.getAdminDb.mockReturnValue(firestore(store));
    expect(await urls()).toEqual({ a: "sibo-nedir", b: "sibo-nedir-2", c: "sibo-nedir-3" });

    await expect(remove("a")).resolves.toEqual({});
    expect(await urls()).toEqual({ b: "sibo-nedir-2", c: "sibo-nedir-3" });
    // Nothing else about the other documents changes (no new modification date).
    expect(store["articles/b"]).not.toHaveProperty("updatedAt");
  });

  it("BH-32 also keeps a URL that would move because of the frozen ones", async () => {
    const at = (month: string) => ts(`2026-${month}-01T00:00:00Z`);
    const store: Store = {
      "articles/a": { title: "SIBO", createdAt: at("01") },
      "articles/b": { title: "SIBO", createdAt: at("02") },
      "articles/d": { title: "SIBO 2", createdAt: at("03") },
      "articles/u": { title: "SIBO", createdAt: at("04") },
    };
    h.getAdminDb.mockReturnValue(firestore(store));
    const { a: removed, ...others } = await urls();
    expect(removed).toBe("sibo");
    await remove("a");
    expect(await urls()).toEqual(others);
  });

  it("writes nothing to other documents when no URL would move", async () => {
    const store: Store = {
      "articles/a": { title: "A", createdAt: ts("2026-01-01T00:00:00Z") },
      "articles/b": { title: "B", createdAt: ts("2026-02-01T00:00:00Z") },
      "articles/p": { title: "A", status: "pending", createdAt: ts("2026-02-01T00:00:00Z") },
    };
    h.getAdminDb.mockReturnValue(firestore(store));
    await remove("a");
    expect(store["articles/b"]).not.toHaveProperty("slug");
    expect(store["articles/p"]).not.toHaveProperty("slug");
  });
});

describe("BH-08 an article never links to a service page that does not exist", () => {
  const render = async (services: Store) => {
    h.getAdminDb.mockReturnValue(
      firestore({
        ...services,
        "articles/a": {
          title: "SIBO ve ferritin",
          summary: "Özet",
          content: "Metin",
          createdAt: ts("2026-01-01T00:00:00Z"),
        },
      }),
    );
    const { default: Page } = (await import("@/app/(site)/makaleler/[id]/page")) as Any;
    return renderToStaticMarkup(
      await Page({ params: Promise.resolve({ id: "sibo-ve-ferritin" }) }),
    );
  };
  const service = (slug: string) => ({ title: slug, description: "x", slug });

  it("links to the topic page while it exists", async () => {
    const html = await render({ "services/k": service("kan-tahlilleri") });
    expect(html).toContain('href="/hizmetler/kan-tahlilleri"');
  });

  it("falls back when the topic page was deleted", async () => {
    const html = await render({ "services/k": service("klinik-degerlendirme") });
    expect(html).not.toContain('href="/hizmetler/kan-tahlilleri"');
    expect(html).toContain('href="/hizmetler/klinik-degerlendirme"');
  });

  it("shows no service box when neither page exists", async () => {
    const html = await render({ "services/k": service("baska") });
    expect(html).not.toContain('href="/hizmetler/');
  });
});

describe("BH-09 a scheduled article is never modified before it was published", () => {
  const doc = {
    title: "Planlı",
    summary: "Özet",
    content: "Metin",
    slug: "planli",
    status: "scheduled",
    createdAt: ts("2026-01-01T00:00:00Z"),
    updatedAt: ts("2026-01-02T00:00:00Z"), // approved
    publishAt: ts("2026-01-10T07:00:00Z"),
  };
  const published = "2026-01-10T07:00:00.000Z";

  it("in the JSON-LD and Open Graph dates", async () => {
    h.getAdminDb.mockReturnValue(firestore({ "articles/a": doc }));
    const mod = (await import("@/app/(site)/makaleler/[id]/page")) as Any;
    const props = { params: Promise.resolve({ id: "planli" }) };
    const html = renderToStaticMarkup(await mod.default(props));
    expect(html).toContain(`"dateModified":"${published}"`);
    expect((await mod.generateMetadata(props)).openGraph.modifiedTime).toBe(published);
  });

  it("in the sitemap, while later edits still count", async () => {
    const edited = "2026-01-20T00:00:00.000Z";
    h.getAdminDb.mockReturnValue(
      firestore({
        "articles/a": doc,
        "articles/b": { ...doc, slug: "duzenlenen", updatedAt: ts(edited) },
      }),
    );
    const { default: sitemap } = await import("@/app/sitemap");
    const entries = await sitemap();
    const lastModified = (slug: string) =>
      entries.find((entry) => entry.url.endsWith(`/makaleler/${slug}`))?.lastModified;
    expect(lastModified("planli")).toBe(published);
    expect(lastModified("duzenlenen")).toBe(edited);
  });
});
